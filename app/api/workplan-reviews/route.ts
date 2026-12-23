import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isIndependentReviewer } from "@/lib/authorization";

const clean=(v:unknown,max=1000)=>typeof v==="string"?v.trim().slice(0,max):"";

export async function POST(request:Request){
 const access=await authorizeApi("workplans.manage");
 if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 if(!["SUPER_ADMIN","STATE_COORDINATOR"].includes(access.user.role))return NextResponse.json({error:"Only state-level approvers can review workplans."},{status:403,headers:{"Cache-Control":"no-store"}});
 try{
  let payload:unknown;try{payload=await request.json();}catch{return NextResponse.json({error:"Request body must contain valid JSON."},{status:400,headers:{"Cache-Control":"no-store"}});}
  if(!payload||typeof payload!=="object"||Array.isArray(payload))return NextResponse.json({error:"A valid workplan review object is required."},{status:400,headers:{"Cache-Control":"no-store"}});
  const body=payload as Record<string,unknown>,workplanId=clean(body.workplanId,80),decision=clean(body.decision,30).toUpperCase(),comments=clean(body.comments,1000)||null;
  if(!workplanId||!["APPROVED","RETURNED","REJECTED"].includes(decision))return NextResponse.json({error:"Workplan and a valid review decision are required."},{status:400});
  if(decision!=="APPROVED"&&!comments)return NextResponse.json({error:"Comments are required when returning or rejecting a workplan."},{status:400});
  const result=await prisma.$transaction(async tx=>{
   const plans=await tx.$queryRaw<Array<{id:string;status:string;createdById:string;responsibleId:string|null}>>`SELECT "id","status"::text AS "status","createdById","responsibleId" FROM "Workplan" WHERE "id"=${workplanId} FOR UPDATE`;
   const plan=plans[0];if(!plan)throw new Error("NOT_FOUND");
   if(!isIndependentReviewer(plan.createdById,access.user.id)||(plan.responsibleId&&!isIndependentReviewer(plan.responsibleId,access.user.id)))throw new Error("SELF_REVIEW");
   if(!["SUBMITTED","UNDER_REVIEW"].includes(plan.status))throw new Error("INVALID_STATE");
   const reviewId=randomUUID();
   const review=await tx.$queryRaw<Array<Record<string,unknown>>>`
    INSERT INTO "WorkplanReview" ("id","workplanId","reviewerId","status","comments","reviewedAt","createdAt","updatedAt")
    VALUES (${reviewId},${workplanId},${access.user.id},${decision}::"WorkplanReviewStatus",${comments},NOW(),NOW(),NOW())
    RETURNING "id","workplanId","reviewerId","status","comments","reviewedAt"`;
   await tx.$executeRaw`
    UPDATE "Workplan" SET "status"=${decision}::"WorkplanStatus",
     "approvedAt"=CASE WHEN ${decision}='APPROVED' THEN NOW() ELSE NULL END,
     "updatedAt"=NOW() WHERE "id"=${workplanId}`;
   await tx.auditLog.create({data:{userId:access.user.id,action:`WORKPLAN_${decision}`,entity:"Workplan",entityId:workplanId,details:{decision,reviewId}}});
   return review[0];
  });
  return NextResponse.json({review:result},{headers:{"Cache-Control":"no-store"}});
 }catch(error){
  if(error instanceof Error&&error.message==="NOT_FOUND")return NextResponse.json({error:"Workplan not found."},{status:404,headers:{"Cache-Control":"no-store"}});
  if(error instanceof Error&&error.message==="INVALID_STATE")return NextResponse.json({error:"Only submitted or under-review workplans can be reviewed."},{status:409,headers:{"Cache-Control":"no-store"}});
  if(error instanceof Error&&error.message==="SELF_REVIEW")return NextResponse.json({error:"The workplan creator or responsible officer cannot review their own workplan."},{status:403});
  console.error("Workplan review error:",error);return NextResponse.json({error:"Unable to review workplan."},{status:500});
 }
}
