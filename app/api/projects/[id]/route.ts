import { NextResponse } from "next/server";
import { ProjectStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const access = await authorizeApi("projects.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  const project = await prisma.project.findUnique({ where: { id }, include: { lga: true, school: true, visits: { orderBy: { visitDate: "desc" }, take: 20 } } });
  if (!project) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
  if (!canAccessLga(access.user.role, access.user.lgaId, project.lgaId)) return NextResponse.json({ error: "You cannot access this project." }, { status: 403 });
  return NextResponse.json({ project });
}

export async function PATCH(request: Request, context: Context) {
  const access = await authorizeApi("projects.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await context.params;
    const existing = await prisma.project.findUnique({ where: { id }, select: { id: true, lgaId: true, schoolId: true } });
    if (!existing) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return NextResponse.json({ error: "You cannot manage this project." }, { status: 403 });
    const body = await request.json();
    const data: Record<string, unknown> = {};
    for (const field of ["title", "component", "description"] as const) {
      if (body[field] !== undefined) {
        if (field === "description" && (body[field] === null || body[field] === "")) data[field] = null;
        else if (typeof body[field] === "string" && body[field].trim()) data[field] = body[field].trim();
        else return NextResponse.json({ error: field + " must be a non-empty string." }, { status: 400 });
      }
    }
    if (body.status !== undefined) {
      if (!Object.values(ProjectStatus).includes(body.status as ProjectStatus)) return NextResponse.json({ error: "Invalid project status." }, { status: 400 });
      data.status = body.status;
    }
    for (const field of ["approvedBudget", "contractAmount"] as const) {
      if (body[field] !== undefined) {
        const value = body[field];
        if (value === null || value === "") data[field] = null;
        else if (typeof value === "number" && Number.isFinite(value) && value >= 0) data[field] = value;
        else return NextResponse.json({ error: field + " must be a non-negative number." }, { status: 400 });
      }
    }
    for (const field of ["startDate", "expectedCompletion", "actualCompletion"] as const) {
      if (body[field] !== undefined) {
        const date = body[field] ? new Date(String(body[field])) : null;
        if (date && Number.isNaN(date.getTime())) return NextResponse.json({ error: "Invalid " + field + "." }, { status: 400 });
        data[field] = date;
      }
    }
    if (body.schoolId !== undefined) {
      const schoolId = typeof body.schoolId === "string" && body.schoolId.trim() ? body.schoolId.trim() : null;
      if (schoolId) {
        const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { lgaId: true } });
        if (!school || school.lgaId !== existing.lgaId) return NextResponse.json({ error: "Selected school must belong to the project's LGA." }, { status: 400 });
      }
      data.schoolId = schoolId;
    }
    if (!Object.keys(data).length) return NextResponse.json({ error: "No supported changes supplied." }, { status: 400 });
    if (data.startDate instanceof Date && data.expectedCompletion instanceof Date && data.expectedCompletion < data.startDate) return NextResponse.json({ error: "Expected completion cannot precede the start date." }, { status: 400 });
    const project = await prisma.$transaction(async (tx) => {
      const updated = await tx.project.update({ where: { id }, data, include: { lga: { select: { id: true, name: true } }, school: { select: { id: true, name: true } } } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "PROJECT_UPDATED", entity: "Project", entityId: id, details: { changedFields: Object.keys(data) } } });
      return updated;
    });
    return NextResponse.json({ project });
  } catch (error) {
    console.error("Projects PATCH error:", error);
    return NextResponse.json({ error: "Unable to update project." }, { status: 500 });
  }
}
