import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";

const str=(v:unknown,max=300)=>typeof v==="string"?v.trim().slice(0,max):"";
export async function GET(request:Request){
 const cacheHeaders={"Cache-Control":"no-store"};
 const access=await authorizeApi("workplans.read");if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 const url=new URL(request.url),status=str(url.searchParams.get("status"),30),fiscalYear=Number(url.searchParams.get("fiscalYear"));
 try{
  const rows=await prisma.$queryRaw<Array<Record<string,unknown>>>`
   SELECT w."id",w."workplanCode",w."title",w."description",w."type",w."status",w."startYear",w."endYear",w."fiscalYear",w."totalBudget",w."fundingSource",w."department",w."responsibleId",w."createdAt",w."updatedAt",
    (SELECT COUNT(*)::int FROM "WorkplanActivity" a WHERE a."workplanId"=w."id") AS "activityCount",
    (SELECT COALESCE(AVG(a."physicalProgress"),0) FROM "WorkplanActivity" a WHERE a."workplanId"=w."id") AS "averageProgress"
   FROM "Workplan" w
   WHERE (${isStateWideRole(access.user.role)} OR EXISTS (SELECT 1 FROM "WorkplanActivity" a WHERE a."workplanId"=w."id" AND a."lgaId"=${access.user.lgaId}))
    AND (${status||null}::text IS NULL OR w."status"::text=${status||null})
    AND (${Number.isInteger(fiscalYear)&&fiscalYear>1900?fiscalYear:null}::int IS NULL OR w."fiscalYear"=${Number.isInteger(fiscalYear)&&fiscalYear>1900?fiscalYear:null})
   ORDER BY w."updatedAt" DESC LIMIT 500`;
  return NextResponse.json({workplans:rows},{headers:cacheHeaders});
 }catch(error){console.error("Workplans GET error:",error);return NextResponse.json({error:"Unable to retrieve workplans."},{status:500});}
}
export async function POST(request:Request){
 const access=await authorizeApi("workplans.manage");if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 try{
  let payload:unknown;try{payload=await request.json();}catch{return NextResponse.json({error:"Request body must contain valid JSON."},{status:400,headers:{"Cache-Control":"no-store"}});}
  if(!payload||typeof payload!=="object"||Array.isArray(payload))return NextResponse.json({error:"A valid workplan object is required."},{status:400,headers:{"Cache-Control":"no-store"}});
  const body=payload as Record<string,unknown>,workplanCode=str(body.workplanCode,60),title=str(body.title,200),description=str(body.description,3000)||null,type=str(body.type,30).toUpperCase(),status="DRAFT";
  const startYear=Number(body.startYear),endYear=Number(body.endYear),fiscalYear=body.fiscalYear==null||body.fiscalYear===""?null:Number(body.fiscalYear),totalBudget=body.totalBudget==null||body.totalBudget===""?null:Number(body.totalBudget);
  if(!workplanCode||!title||!["ANNUAL","STRATEGIC"].includes(type)||!Number.isInteger(startYear)||!Number.isInteger(endYear)||startYear<2000||endYear<startYear||endYear>2200)return NextResponse.json({error:"Provide a unique code, title, valid workplan type and valid start/end years."},{status:400});
  if(fiscalYear!==null&&(!Number.isInteger(fiscalYear)||fiscalYear<2000||fiscalYear>2200))return NextResponse.json({error:"Fiscal year is invalid."},{status:400});
  if(totalBudget!==null&&(!Number.isFinite(totalBudget)||totalBudget<0||!/^\\d+(?:\\.\\d{1,2})?$/.test(String(body.totalBudget).trim())))return NextResponse.json({error:"Total budget must be a non-negative number."},{status:400});
  const id=randomUUID();
  const row=await prisma.$transaction(async tx=>{
   const created=await tx.$queryRaw<Array<Record<string,unknown>>>`
    INSERT INTO "Workplan" ("id","workplanCode","title","description","type","status","startYear","endYear","fiscalYear","totalBudget","fundingSource","department","responsibleId","createdById","createdAt","updatedAt")
    VALUES (${id},${workplanCode},${title},${description},${type}::"WorkplanType",${status}::"WorkplanStatus",${startYear},${endYear},${fiscalYear},${totalBudget},${str(body.fundingSource,160)||null},${str(body.department,160)||null},${str(body.responsibleId,80)||null},${access.user.id},NOW(),NOW())
    RETURNING "id","workplanCode","title","type","status","startYear","endYear","fiscalYear","totalBudget"`;
   await tx.auditLog.create({data:{userId:access.user.id,action:"WORKPLAN_CREATED",entity:"Workplan",entityId:id,details:{workplanCode,type,startYear,endYear}}});
   return created[0];
  });
  return NextResponse.json({workplan:row},{status:201,headers:{"Cache-Control":"no-store"}});
 }catch(error){
  if(typeof error==="object"&&error!==null&&"code" in error&&error.code==="P2010")return NextResponse.json({error:"Workplan code may already exist or a referenced user is invalid."},{status:409,headers:{"Cache-Control":"no-store"}});
  console.error("Workplans POST error:",error);return NextResponse.json({error:"Unable to create workplan."},{status:500});
 }
}