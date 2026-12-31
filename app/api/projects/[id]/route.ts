import { NextResponse } from "next/server";
import { ProjectStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";

const noStore = { "Cache-Control": "no-store" };

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const access = await authorizeApi("projects.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  const { id } = await context.params;
  const project = await prisma.project.findUnique({ where: { id }, include: { lga: true, school: true, visits: { orderBy: { visitDate: "desc" }, take: 20 } } });
  if (!project) return NextResponse.json({ error: "Project was not found." }, { status: 404, headers: noStore });
  if (!canAccessLga(access.user.role, access.user.lgaId, project.lgaId)) return NextResponse.json({ error: "You cannot access this project." }, { status: 403, headers: noStore });
  return NextResponse.json({ project }, { headers: noStore });
}

export async function PATCH(request: Request, context: Context) {
  const access = await authorizeApi("projects.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  try {
    const { id } = await context.params;
    const existing = await prisma.project.findUnique({ where: { id }, select: { id: true, lgaId: true, schoolId: true, approvedBudget: true, contractAmount: true, startDate: true, expectedCompletion: true, actualCompletion: true, latitude: true, longitude: true } });
    if (!existing) return NextResponse.json({ error: "Project was not found." }, { status: 404, headers: noStore });
    if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return NextResponse.json({ error: "You cannot manage this project." }, { status: 403, headers: noStore });
    let payload: unknown;
    try { payload = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: noStore }); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return NextResponse.json({ error: "A valid project update payload is required." }, { status: 400, headers: noStore });
    const body = payload as Record<string, unknown>;
    const data: Record<string, unknown> = {};
    for (const field of ["title", "component", "description"] as const) {
      if (body[field] !== undefined) {
        if (field === "description" && (body[field] === null || body[field] === "")) data[field] = null;
        else if (typeof body[field] === "string" && body[field].trim()) data[field] = body[field].trim();
        else return NextResponse.json({ error: field + " must be a non-empty string." }, { status: 400, headers: noStore });
      }
    }
    if (body.status !== undefined) {
      if (!Object.values(ProjectStatus).includes(body.status as ProjectStatus)) return NextResponse.json({ error: "Invalid project status." }, { status: 400, headers: noStore });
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
      return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid project amounts." }, { status: 400, headers: noStore });
    }
    if (approvedBudget !== null && contractAmount !== null && contractAmount > approvedBudget) {
      return NextResponse.json({ error: "Contract amount cannot exceed the approved project budget." }, { status: 400, headers: noStore });
    }

    const parseCoordinate = (value: unknown, field: string, min: number, max: number): number | null | undefined => {
      if (value === undefined) return undefined;
      if (value === null || value === "") return null;
      if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error(field + " must be a valid decimal coordinate between " + min + " and " + max + ".");
      return value;
    };
    try {
      const latitude = parseCoordinate(body.latitude, "Latitude", -90, 90);
      const longitude = parseCoordinate(body.longitude, "Longitude", -180, 180);
      if ((latitude === null) !== (longitude === null) || (latitude === undefined) !== (longitude === undefined)) {
        return NextResponse.json({ error: "Provide both project site latitude and longitude, or leave both empty." }, { status: 400, headers: noStore });
      }
      if (latitude !== undefined) data.latitude = latitude;
      if (longitude !== undefined) data.longitude = longitude;
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid project coordinates." }, { status: 400, headers: noStore });
    }

    const parsedDates: Partial<Record<"startDate" | "expectedCompletion" | "actualCompletion", Date | null>> = {};
    for (const field of ["startDate", "expectedCompletion", "actualCompletion"] as const) {
      if (body[field] !== undefined) {
        const date = body[field] === null || body[field] === "" ? null : parseStrictDate(body[field]);
        if (body[field] !== null && body[field] !== "" && !date) return NextResponse.json({ error: "Invalid " + field + ". Use YYYY-MM-DD or a timezone-qualified ISO timestamp." }, { status: 400, headers: noStore });
        parsedDates[field] = date;
        data[field] = date;
      }
    }
    const startDate = parsedDates.startDate === undefined ? existing.startDate : parsedDates.startDate;
    const expectedCompletion = parsedDates.expectedCompletion === undefined ? existing.expectedCompletion : parsedDates.expectedCompletion;
    const actualCompletion = parsedDates.actualCompletion === undefined ? existing.actualCompletion : parsedDates.actualCompletion;
    if (startDate && expectedCompletion && expectedCompletion < startDate) return NextResponse.json({ error: "Expected completion cannot precede the start date." }, { status: 400, headers: noStore });
    if (startDate && actualCompletion && actualCompletion < startDate) return NextResponse.json({ error: "Actual completion cannot precede the start date." }, { status: 400, headers: noStore });
    if (body.schoolId !== undefined) {
      const schoolId = typeof body.schoolId === "string" && body.schoolId.trim() ? body.schoolId.trim() : null;
      if (schoolId) {
        const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { lgaId: true } });
        if (!school || school.lgaId !== existing.lgaId) return NextResponse.json({ error: "Selected school must belong to the project's LGA." }, { status: 400, headers: noStore });
      }
      data.schoolId = schoolId;
    }
    if (!Object.keys(data).length) return NextResponse.json({ error: "No supported changes supplied." }, { status: 400, headers: noStore });
    const project = await prisma.$transaction(async (tx) => {
      const updated = await tx.project.update({ where: { id }, data, include: { lga: { select: { id: true, name: true } }, school: { select: { id: true, name: true } } } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "PROJECT_UPDATED", entity: "Project", entityId: id, details: { changedFields: Object.keys(data) } } });
      return updated;
    });
    return NextResponse.json({ project }, { headers: noStore });
  } catch (error) {
    console.error("Projects PATCH error:", error);
    return NextResponse.json({ error: "Unable to update project." }, { status: 500, headers: noStore });
  }
}
