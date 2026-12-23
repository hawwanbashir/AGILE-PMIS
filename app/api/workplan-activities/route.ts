import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga, isStateWideRole } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";
const str=(v:unknown,max=300)=>typeof v==="string"?v.trim().slice(0,max):"";
export async function GET(request:Request){
 const access=await authorizeApi("workplans.read");if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 const url=new URL(request.url),workplanId=str(url.searchParams.get("workplanId"),80);
 try{
  const rows=await prisma.$queryRaw<Array<Record<string,unknown>>>`
   SELECT a."id",a."workplanId",a."outputId",a."activityCode",a."title",a."description",a."implementationUnit",a."responsibleUserId",a."lgaId",a."period",a."startDate",a."endDate",a."plannedTarget",a."actualAchievement",a."status",a."physicalProgress",a."estimatedCost",a."actualCost",a."createdAt",a."updatedAt",l."name" AS "lgaName"
   FROM "WorkplanActivity" a LEFT JOIN "Lga" l ON l."id"=a."lgaId"
   WHERE (${isStateWideRole(access.user.role)} OR a."lgaId"=${access.user.lgaId})
    AND (${workplanId||null}::text IS NULL OR a."workplanId"=${workplanId||null})
   ORDER BY a."updatedAt" DESC LIMIT 1000`;
  return NextResponse.json({activities:rows},{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error("Workplan activities GET error:",error);return NextResponse.json({error:"Unable to retrieve workplan activities."},{status:500});}
}
export async function POST(request:Request){
 const access=await authorizeApi("workplans.manage");if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 try{
  let payload:unknown;try{payload=await request.json();}catch{return NextResponse.json({error:"Request body must contain valid JSON."},{status:400,headers:{"Cache-Control":"no-store"}});}
  if(!payload||typeof payload!=="object"||Array.isArray(payload))return NextResponse.json({error:"A valid activity object is required."},{status:400,headers:{"Cache-Control":"no-store"}});
  const body=payload as Record<string,unknown>,workplanId=str(body.workplanId,80),activityCode=str(body.activityCode,60),title=str(body.title,200),lgaId=str(body.lgaId,80),period=str(body.period,20).toUpperCase();
  const physicalProgress=body.physicalProgress===undefined?0:Number(body.physicalProgress),estimatedCost=body.estimatedCost==null||body.estimatedCost===""?null:Number(body.estimatedCost);
  if(!workplanId||!activityCode||!title||!lgaId||!["ANNUAL","Q1","Q2","Q3","Q4"].includes(period))return NextResponse.json({error:"Workplan, activity code, title, LGA and valid period are required."},{status:400});
  if(!canAccessLga(access.user.role,access.user.lgaId,lgaId))return NextResponse.json({error:"You cannot create activities outside your assigned LGA."},{status:403});
  if(!Number.isFinite(physicalProgress)||physicalProgress<0||physicalProgress>100||estimatedCost!==null&&(!Number.isFinite(estimatedCost)||estimatedCost<0||!/^\\d+(?:\\.\\d{1,2})?$/.test(String(body.estimatedCost).trim())))return NextResponse.json({error:"Progress must be 0–100 and estimated cost must be non-negative."},{status:400});
  const startDate=body.startDate?parseStrictDate(body.startDate):null,endDate=body.endDate?parseStrictDate(body.endDate):null;
  if(body.startDate&&!startDate||body.endDate&&!endDate||startDate&&endDate&&endDate<startDate)return NextResponse.json({error:"Activity dates are invalid or out of order."},{status:400});
  const id=randomUUID();
  const row=await prisma.$transaction(async tx=>{
   const plan=await tx.$queryRaw<Array<{id:string;status:string}>>`SELECT "id","status"::text AS "status" FROM "Workplan" WHERE "id"=${workplanId} LIMIT 1`;
   if(!plan[0])throw new Error("PLAN_NOT_FOUND");
   const lga=await tx.lga.findUnique({where:{id:lgaId},select:{id:true}});if(!lga)throw new Error("LGA_NOT_FOUND");
   const created=await tx.$queryRaw<Array<Record<string,unknown>>>`
    INSERT INTO "WorkplanActivity" ("id","workplanId","activityCode","title","description","implementationUnit","responsibleUserId","lgaId","period","startDate","endDate","plannedTarget","status","physicalProgress","estimatedCost","actualCost","createdAt","updatedAt")
    VALUES (${id},${workplanId},${activityCode},${title},${str(body.description,2000)||null},${str(body.implementationUnit,160)||null},${str(body.responsibleUserId,80)||null},${lgaId},${period}::"WorkplanPeriod",${startDate},${endDate},${str(body.plannedTarget,500)||null},'PLANNED'::"WorkplanActivityStatus",${physicalProgress},${estimatedCost},0,NOW(),NOW())
    RETURNING "id","workplanId","activityCode","title","lgaId","period","status","physicalProgress","estimatedCost"`;
   await tx.auditLog.create({data:{userId:access.user.id,action:"WORKPLAN_ACTIVITY_CREATED",entity:"WorkplanActivity",entityId:id,details:{workplanId,activityCode,lgaId}}});
   return created[0];
  });
  return NextResponse.json({activity:row},{status:201,headers:{"Cache-Control":"no-store"}});
 }catch(error){
  if(error instanceof Error&&error.message==="PLAN_NOT_FOUND")return NextResponse.json({error:"Workplan not found."},{status:404,headers:{"Cache-Control":"no-store"}});
  if(error instanceof Error&&error.message==="LGA_NOT_FOUND")return NextResponse.json({error:"Selected LGA not found."},{status:400,headers:{"Cache-Control":"no-store"}});
  console.error("Workplan activities POST error:",error);return NextResponse.json({error:"Unable to create workplan activity."},{status:500});
 }
}