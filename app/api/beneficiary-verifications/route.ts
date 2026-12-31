import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";
import { beneficiaryVerificationEligibility } from "@/lib/beneficiary-authorization";
const clean = (v: unknown, max = 500) => typeof v === "string" ? v.trim().slice(0, max) : "";
export async function GET(request: Request) {
 const access=await authorizeApi("beneficiaries.read"); if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 const url=new URL(request.url), status=clean(url.searchParams.get("status"),30), beneficiaryId=clean(url.searchParams.get("beneficiaryId"),80);
 try {
  const rows=await prisma.$queryRaw<Array<Record<string,unknown>>>`
   SELECT v."id",v."beneficiaryId",v."verificationType",v."status",v."findings",v."recommendations",v."verifiedAt",v."createdAt",b."beneficiaryCode",b."firstName",b."lastName",b."lgaId",u."fullName" AS "officerName"
   FROM "BeneficiaryVerification" v JOIN "Beneficiary" b ON b."id"=v."beneficiaryId" JOIN "User" u ON u."id"=v."officerId"
   WHERE (${isStateWideRole(access.user.role)?null:access.user.lgaId}::text IS NULL OR b."lgaId"=${isStateWideRole(access.user.role)?null:access.user.lgaId})
   AND (${status||null}::text IS NULL OR v."status"=${status||null})
   AND (${beneficiaryId||null}::text IS NULL OR v."beneficiaryId"=${beneficiaryId||null})
   ORDER BY v."createdAt" DESC LIMIT 500`;
  return NextResponse.json({verifications:rows},{headers:{"Cache-Control":"no-store"}});
 } catch(error){console.error("Beneficiary verification GET error:",error);return NextResponse.json({error:"Unable to retrieve verification records."},{status:500});}
}
export async function POST(request:Request){
 const access=await authorizeApi("beneficiaries.verify");if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 try{
  let payload:unknown;try{payload=await request.json();}catch{return NextResponse.json({error:"Request body must contain valid JSON."},{status:400,headers:{"Cache-Control":"no-store"}});}
  if(!payload||typeof payload!=="object"||Array.isArray(payload))return NextResponse.json({error:"A valid verification object is required."},{status:400,headers:{"Cache-Control":"no-store"}});
  const body=payload as Record<string,unknown>, beneficiaryId=clean(body.beneficiaryId,80), verificationType=clean(body.verificationType,80), status=clean(body.status,20).toUpperCase(), findings=clean(body.findings,2000)||null, recommendations=clean(body.recommendations,2000)||null;
  if(!beneficiaryId||!verificationType||!["VERIFIED","REJECTED"].includes(status))return NextResponse.json({error:"Beneficiary, verification type and a VERIFIED or REJECTED decision are required."},{status:400});
  const id=randomUUID();
  const result=await prisma.$transaction(async tx=>{
   const beneficiary=await tx.$queryRaw<Array<{id:string;lgaId:string;registeredById:string;registrationStatus:string}>>`SELECT "id","lgaId","registeredById","registrationStatus" FROM "Beneficiary" WHERE "id"=${beneficiaryId} FOR UPDATE`;
   if(!beneficiary[0])throw new Error("NOT_FOUND");
   if(!isStateWideRole(access.user.role)&&beneficiary[0].lgaId!==access.user.lgaId)throw new Error("FORBIDDEN");
   const eligibility=beneficiaryVerificationEligibility({registeredById:beneficiary[0].registeredById,verifierId:access.user.id,registrationStatus:beneficiary[0].registrationStatus,verifierRole:access.user.role});
   if(!eligibility.allowed)throw new Error(eligibility.reason);
   const row=await tx.$queryRaw<Array<Record<string,unknown>>>`
    INSERT INTO "BeneficiaryVerification" ("id","beneficiaryId","officerId","verificationType","status","findings","recommendations","verifiedAt","createdAt","updatedAt")
    VALUES (${id},${beneficiaryId},${access.user.id},${verificationType},${status},${findings},${recommendations},NOW(),NOW(),NOW())
    RETURNING "id","beneficiaryId","verificationType","status","verifiedAt"`;
   await tx.$executeRaw`UPDATE "Beneficiary" SET "registrationStatus"=${status},"updatedAt"=NOW() WHERE "id"=${beneficiaryId}`;
   await tx.auditLog.create({data:{userId:access.user.id,action:"BENEFICIARY_VERIFICATION_"+status,entity:"Beneficiary",entityId:beneficiaryId,details:{verificationType,status}}});
   return row[0];
  });
  return NextResponse.json({verification:result},{status:201,headers:{"Cache-Control":"no-store"}});
 }catch(error){
  if(error instanceof Error&&error.message==="NOT_FOUND")return NextResponse.json({error:"Beneficiary not found."},{status:404});
  if(error instanceof Error&&error.message==="FORBIDDEN")return NextResponse.json({error:"You cannot verify a beneficiary outside your assigned LGA."},{status:403});
  if(error instanceof Error&&error.message==="SELF_VERIFICATION")return NextResponse.json({error:"The officer who registered a beneficiary cannot verify that same record."},{status:403});
  if(error instanceof Error&&error.message==="ALREADY_REVIEWED")return NextResponse.json({error:"Only pending beneficiary registrations can be verified or rejected."},{status:409});
  console.error("Beneficiary verification POST error:",error);return NextResponse.json({error:"Unable to save beneficiary verification."},{status:500});
 }
}