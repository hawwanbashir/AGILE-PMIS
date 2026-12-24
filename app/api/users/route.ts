import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";

const LGA_SCOPED_ROLES: UserRole[] = ["PROJECT_MANAGER","FINANCE_OFFICER","PROCUREMENT_OFFICER","M_AND_E_OFFICER","SAFEGUARDING_OFFICER","LGA_OFFICER","SCHOOL_HEAD","FIELD_OFFICER"];

export async function GET() {
 const access=await authorizeApi("users.read");
 if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 try {
  const users=await prisma.user.findMany({
   where:isStateWideRole(access.user.role)?{}:{lgaId:access.user.lgaId??"__NO_ASSIGNED_LGA__"},
   select:{id:true,fullName:true,email:true,role:true,lgaId:true,active:true,permissionOverrides:true,createdAt:true,updatedAt:true,lga:{select:{id:true,name:true}}},
   orderBy:{createdAt:"desc"},
  });
  return NextResponse.json({users});
 } catch(error){console.error("Users GET error:",error);return NextResponse.json({error:"Unable to retrieve users."},{status:500});}
}

export async function POST(request:Request) {
 const access=await authorizeApi("users.manage");
 if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 if(access.user.role!=="SUPER_ADMIN")return NextResponse.json({error:"Only a Super Admin can create officer accounts and assign system roles."},{status:403});
 try {
  const body=await request.json();
  const fullName=typeof body.fullName==="string"?body.fullName.trim():"";
  const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
  const password=typeof body.password==="string"?body.password:"";
  const role=body.role as UserRole;
  const lgaId=typeof body.lgaId==="string"&&body.lgaId.trim()?body.lgaId.trim():null;
  if(!fullName||fullName.length>120||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return NextResponse.json({error:"Provide a valid full name and email address."},{status:400});
  if(password.length<12||password.length>128)return NextResponse.json({error:"Password must be between 12 and 128 characters."},{status:400});
  if(!Object.values(UserRole).includes(role))return NextResponse.json({error:"Select a valid system role."},{status:400});
  if(role==="SUPER_ADMIN"&&access.user.role!=="SUPER_ADMIN")return NextResponse.json({error:"Only a super administrator can create another super administrator."},{status:403});
  if(LGA_SCOPED_ROLES.includes(role)&&!lgaId)return NextResponse.json({error:"An LGA assignment is required for this role."},{status:400});
  if(!isStateWideRole(access.user.role)&&lgaId!==access.user.lgaId)return NextResponse.json({error:"You cannot assign a user outside your LGA."},{status:403});
  if(lgaId){const lga=await prisma.lga.findUnique({where:{id:lgaId},select:{id:true}});if(!lga)return NextResponse.json({error:"Selected LGA was not found."},{status:400});}
  const passwordHash=await bcrypt.hash(password,12);
  const user=await prisma.$transaction(async tx=>{
   const created=await tx.user.create({data:{fullName,email,passwordHash,role,lgaId},select:{id:true,fullName:true,email:true,role:true,lgaId:true,active:true,createdAt:true}});
   await tx.auditLog.create({data:{userId:access.user.id,action:"USER_CREATED",entity:"User",entityId:created.id,details:{email:created.email,role:created.role,lgaId:created.lgaId}}});
   return created;
  });
  return NextResponse.json({user},{status:201});
 } catch(error:any){if(error?.code==="P2002")return NextResponse.json({error:"A user with this email already exists."},{status:409});console.error("Users POST error:",error);return NextResponse.json({error:"Unable to create user."},{status:500});}
}

export async function PATCH(request:Request) {
 const access=await authorizeApi("users.manage");
 if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
 try {
  const body=await request.json();
  const id=typeof body.id==="string"?body.id.trim():"";
  if(!id)return NextResponse.json({error:"User ID is required."},{status:400});
  if(id===access.user.id&&body.active===false)return NextResponse.json({error:"You cannot deactivate your own account."},{status:400});
  if(id===access.user.id&&body.role!==undefined)return NextResponse.json({error:"You cannot change your own system role."},{status:400});
  if(body.role!==undefined&&access.user.role!=="SUPER_ADMIN")return NextResponse.json({error:"Only a Super Admin can assign or change officer roles."},{status:403});
  if(body.lgaId!==undefined&&access.user.role!=="SUPER_ADMIN")return NextResponse.json({error:"Only a Super Admin can change an officer LGA scope."},{status:403});
  const existing=await prisma.user.findUnique({where:{id},select:{id:true,role:true,lgaId:true,active:true}});
  if(!existing)return NextResponse.json({error:"User was not found."},{status:404});
  if(!isStateWideRole(access.user.role)&&existing.lgaId!==access.user.lgaId)return NextResponse.json({error:"You cannot manage a user outside your LGA."},{status:403});
  const data:{active?:boolean;role?:UserRole;lgaId?:string|null;fullName?:string;permissionOverrides?:string[]}={};
  if(typeof body.active==="boolean")data.active=body.active;
  if(typeof body.fullName==="string"&&body.fullName.trim())data.fullName=body.fullName.trim().slice(0,120);
  if(body.role!==undefined){
   if(!Object.values(UserRole).includes(body.role as UserRole))return NextResponse.json({error:"Select a valid system role."},{status:400});
   if(body.role==="SUPER_ADMIN"&&access.user.role!=="SUPER_ADMIN")return NextResponse.json({error:"Only a super administrator can assign the super administrator role."},{status:403});
   data.role=body.role as UserRole;
  }
  if(body.permissionOverrides!==undefined){
   if(access.user.role!=="SUPER_ADMIN")return NextResponse.json({error:"Only a Super Admin can assign module permissions."},{status:403});
   if(!Array.isArray(body.permissionOverrides)||body.permissionOverrides.length>32||body.permissionOverrides.some((p:unknown)=>typeof p!=="string"||!/^[a-z_]+\.(read|manage|submit|review|verify)$/.test(p)))return NextResponse.json({error:"Invalid module permission selection."},{status:400});
   const allowed=new Set(["dashboard.read","schools.read","schools.manage","school_population.read","school_population.manage","school_assets.read","school_assets.manage","academic_years.manage","projects.read","projects.manage","workplans.read","workplans.manage","monitoring.read","monitoring.submit","monitoring.review","indicators.read","indicators.manage","finance.read","finance.manage","procurement.read","procurement.manage","safeguarding.read","safeguarding.manage","grm.read","grm.manage","beneficiaries.read","beneficiaries.manage","beneficiaries.verify","users.read","users.manage","audit.read","reports.read"]);
   if(!Array.isArray(body.permissionOverrides)||body.permissionOverrides.length>32||body.permissionOverrides.some((p:unknown)=>typeof p!=="string"||!/^[a-z_]+\.(read|manage|submit|review|verify)$/.test(p)))return NextResponse.json({error:"Invalid module permission selection."},{status:400});
   data.permissionOverrides=[...new Set(body.permissionOverrides as string[])];
  }
  if(body.lgaId!==undefined){
   const nextLgaId=typeof body.lgaId==="string"&&body.lgaId.trim()?body.lgaId.trim():null;
   if(LGA_SCOPED_ROLES.includes(data.role??existing.role)&&!nextLgaId)return NextResponse.json({error:"An LGA assignment is required for this role."},{status:400});
   if(!isStateWideRole(access.user.role)&&nextLgaId!==access.user.lgaId)return NextResponse.json({error:"You cannot assign a user outside your LGA."},{status:403});
   if(nextLgaId){const lga=await prisma.lga.findUnique({where:{id:nextLgaId},select:{id:true}});if(!lga)return NextResponse.json({error:"Selected LGA was not found."},{status:400});}
   data.lgaId=nextLgaId;
  }
  if(LGA_SCOPED_ROLES.includes(data.role??existing.role)&&!(data.lgaId??existing.lgaId))return NextResponse.json({error:"An LGA assignment is required for this role."},{status:400});
  if(Object.keys(data).length===0)return NextResponse.json({error:"No supported changes were supplied."},{status:400});
  const updated=await prisma.$transaction(async tx=>{
   const user=await tx.user.update({where:{id},data,select:{id:true,fullName:true,email:true,role:true,lgaId:true,active:true,updatedAt:true}});
   await tx.auditLog.create({data:{userId:access.user.id,action:"USER_UPDATED",entity:"User",entityId:id,details:{changedFields:Object.keys(data)}}});
   return user;
  });
  return NextResponse.json({user:updated});
 }catch(error){console.error("Users PATCH error:",error);return NextResponse.json({error:"Unable to update user."},{status:500});}
}
