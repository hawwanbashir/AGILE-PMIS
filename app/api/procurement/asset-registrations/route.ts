import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
import {authorizeApi} from "@/lib/api-authorization";
import {canAccessLga,isStateWideRole} from "@/lib/lga-authorization";
const s=(v:unknown,n=500)=>typeof v==="string"?v.trim().slice(0,n):"";

export async function GET(){
 const a=await authorizeApi("procurement.read");
 if(!a.ok)return NextResponse.json({error:a.error},{status:a.status});
 try{
  const scope=isStateWideRole(a.user.role)?null:a.user.lgaId||"__NONE__";
  const rows=await prisma.$queryRaw<Array<Record<string,unknown>>>`SELECT g."id" AS "receiptId",g."receiptNumber",g."receivedDate",g."description",g."quantityReceived",g."condition",c."contractNumber",s."name" AS "supplierName",r."lgaId",l."name" AS "lgaName",p."id" AS "registrationId",p."assetId",a."assetCode",a."assetName",sch."name" AS "schoolName" FROM "GoodsReceipt" g JOIN "ProcurementContract" c ON c."id"=g."contractId" JOIN "Supplier" s ON s."id"=c."supplierId" JOIN "ProcurementRequisition" r ON r."id"=c."requisitionId" JOIN "Lga" l ON l."id"=r."lgaId" LEFT JOIN "ProcurementAssetRegistration" p ON p."receiptId"=g."id" LEFT JOIN "SchoolAsset" a ON a."id"=p."assetId" LEFT JOIN "School" sch ON sch."id"=a."schoolId" WHERE (${scope}::text IS NULL OR r."lgaId"=${scope}) ORDER BY g."receivedDate" DESC LIMIT 1000`;
  const schools=await prisma.school.findMany({where:scope?{lgaId:scope}:undefined,select:{id:true,name:true,lgaId:true},orderBy:{name:"asc"},take:5000});\n  return NextResponse.json({receipts:rows,schools});
 }catch(e){console.error(e);return NextResponse.json({error:"Unable to retrieve receipt-to-asset records."},{status:500});}
}

export async function POST(req:Request){
 const a=await authorizeApi("procurement.manage");
 if(!a.ok)return NextResponse.json({error:a.error},{status:a.status});
 try{
  const b=await req.json(),receiptId=s(b.receiptId,80),schoolId=s(b.schoolId,80),assetCode=s(b.assetCode,80),assetName=s(b.assetName,200),category=s(b.category,100),location=s(b.location,200)||null,serialNumber=s(b.serialNumber,120)||null,condition=s(b.assetCondition,40).toUpperCase()||"GOOD",quantity=Number(b.quantity);
  if(!receiptId||!schoolId||!assetCode||!assetName||!category||!Number.isInteger(quantity)||quantity<1||!["EXCELLENT","GOOD","FAIR","POOR","CRITICAL"].includes(condition))return NextResponse.json({error:"Receipt, school, asset code, name, category, whole-number quantity and valid condition are required."},{status:400});
  const id=randomUUID();
  const result=await prisma.$transaction(async tx=>{
   const receipts=await tx.$queryRaw<Array<{id:string;condition:string;quantityReceived:string;lgaId:string;supplierName:string;description:string;receivedDate:Date}>>`SELECT g."id",g."condition",g."quantityReceived"::text AS "quantityReceived",r."lgaId",s."name" AS "supplierName",g."description",g."receivedDate" FROM "GoodsReceipt" g JOIN "ProcurementContract" c ON c."id"=g."contractId" JOIN "ProcurementRequisition" r ON r."id"=c."requisitionId" JOIN "Supplier" s ON s."id"=c."supplierId" WHERE g."id"=${receiptId} FOR UPDATE OF g`;
   const receipt=receipts[0];if(!receipt)throw new Error("RECEIPT_NOT_FOUND");
   if(!canAccessLga(a.user.role,a.user.lgaId,receipt.lgaId))throw new Error("FORBIDDEN");
   if(!["ACCEPTED","PARTIAL"].includes(receipt.condition))throw new Error("RECEIPT_NOT_ACCEPTED");
   if(!Number.isInteger(Number(receipt.quantityReceived))||quantity!==Number(receipt.quantityReceived))throw new Error("QUANTITY_MISMATCH");
   const school=await tx.school.findUnique({where:{id:schoolId},select:{id:true,lgaId:true}});
   if(!school)throw new Error("SCHOOL_NOT_FOUND");
   if(school.lgaId!==receipt.lgaId)throw new Error("SCHOOL_LGA_MISMATCH");
   const duplicate=await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "ProcurementAssetRegistration" WHERE "receiptId"=${receiptId}`;
   if(duplicate[0])throw new Error("ALREADY_REGISTERED");
   const asset=await tx.schoolAsset.create({data:{assetCode,assetName,category,description:receipt.description,schoolId,quantity,acquisitionDate:receipt.receivedDate,condition,status:"ACTIVE",location,serialNumber,supplier:receipt.supplierName,remarks:"Registered from goods receipt "+receiptId}});
   await tx.$executeRaw`INSERT INTO "ProcurementAssetRegistration" ("id","receiptId","assetId","registeredById","createdAt") VALUES (${id},${receiptId},${asset.id},${a.user.id},NOW())`;
   await tx.auditLog.create({data:{userId:a.user.id,action:"PROCUREMENT_RECEIPT_REGISTERED_AS_ASSET",entity:"SchoolAsset",entityId:asset.id,details:{receiptId,schoolId,quantity}}});
   return asset;
  });
  return NextResponse.json({asset:result},{status:201});
 }catch(e){
  const m=e instanceof Error?e.message:"";
  const errors:Record<string,string>={RECEIPT_NOT_FOUND:"Goods receipt not found.",FORBIDDEN:"LGA access denied.",RECEIPT_NOT_ACCEPTED:"Only accepted or partially accepted receipts can be registered as assets.",QUANTITY_MISMATCH:"Asset quantity must match the whole-number quantity on the receipt.",SCHOOL_NOT_FOUND:"Selected school not found.",SCHOOL_LGA_MISMATCH:"The selected school must be in the same LGA as the procurement requisition.",ALREADY_REGISTERED:"This goods receipt has already been registered as an asset."};
  const status=m==="RECEIPT_NOT_FOUND"||m==="SCHOOL_NOT_FOUND"?404:m==="FORBIDDEN"||m==="SCHOOL_LGA_MISMATCH"?403:m==="ALREADY_REGISTERED"?409:400;
  if(!errors[m])console.error(e);
  return NextResponse.json({error:errors[m]||"Unable to register received goods as a school asset; verify the asset code is unique."},{status});
 }
}
