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
    const existing = await prisma.project.findUnique({ where: { id }, select: { id: true, lgaId: true, schoolId: true, approvedBudget: true, contractAmount: true, startDate: true, expectedCompletion: true, actualCompletion: true } });
    if (!existing) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return NextResponse.json({ error: "You cannot manage this project." }, { status: 403 });
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid project update payload is required." }, { status: 400 });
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
    const parseMoney = (value: unknown, field: string): number | null | undefined => {
      if (value === undefined) return undefined;
      if (value === null || value === "") return null;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || Math.abs(Math.round(value * 100) - value * 100) > 1e-7) {
        throw new Error(field + " must be a non-negative amount with no more than two decimal places.");
      }
      return value;
    };
    let approvedBudget: number | null;
    let contractAmount: number | null;
    try {
      const nextBudget = parseMoney(body.approvedBudget, "Approved budget");
      const nextContract = parseMoney(body.contractAmount, "Contract amount");
      approvedBudget = nextBudget === undefined ? (existing.approvedBudget === null ? null : Number(existing.approvedBudget)) : nextBudget;
      contractAmount = nextContract === undefined ? (existing.contractAmount === null ? null : Number(existing.contractAmount)) : nextContract;
      if (nextBudget !== undefined) data.approvedBudget = nextBudget;
      if (nextContract !== undefined) data.contractAmount = nextContract;
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid project amounts." }, { status: 400 });
    }
    if (approvedBudget !== null && contractAmount !== null && contractAmount > approvedBudget) {
      return NextResponse.json({ error: "Contract amount cannot exceed the approved project budget." }, { status: 400 });
    }

    const parsedDates: Record<string, Date | null> = {};
    for (const field of ["startDate", "expectedCompletion", "actualCompletion"] as const) {
      if (body[field] !== undefined) {
        const date = body[field] ? new Date(String(body[field])) : null;
        if (date && Number.isNaN(date.getTime())) return NextResponse.json({ error: "Invalid " + field + "." }, { status: 400 });
        parsedDates[field] = date;
        data[field] = date;
      }
    }
    const startDate = parsedDates.startDate === undefined ? existing.startDate : parsedDates.startDate;
    const expectedCompletion = parsedDates.expectedCompletion === undefined ? existing.expectedCompletion : parsedDates.expectedCompletion;
    const actualCompletion = parsedDates.actualCompletion === undefined ? existing.actualCompletion : parsedDates.actualCompletion;
    if (startDate && expectedCompletion && expectedCompletion < startDate) return NextResponse.json({ error: "Expected completion cannot precede the start date." }, { status: 400 });
    if (startDate && actualCompletion && actualCompletion < startDate) return NextResponse.json({ error: "Actual completion cannot precede the start date." }, { status: 400 });
    if (expectedCompletion && actualCompletion && actualCompletion < expectedCompletion) {
      return NextResponse.json({ error: "Actual completion cannot precede the expected completion date." }, { status: 400 });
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
