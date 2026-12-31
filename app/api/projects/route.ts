import { NextResponse } from "next/server";
import { ProjectStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const access = await authorizeApi("projects.read");
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
    const { searchParams } = new URL(request.url);
    const lgaId = searchParams.get("lgaId");
    const status = searchParams.get("status");
    const where: Record<string, unknown> = {};
    if (lgaId) {
      if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
        return NextResponse.json({ error: "You cannot access projects outside your assigned LGA." }, { status: 403, headers: noStore });
      }
      where.lgaId = lgaId;
    } else if (!["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(access.user.role)) {
      where.lgaId = access.user.lgaId ?? "__NO_ASSIGNED_LGA__";
    }
    if (status) {
      if (!Object.values(ProjectStatus).includes(status as ProjectStatus)) {
        return NextResponse.json({ error: "Invalid project status." }, { status: 400, headers: noStore });
      }
      where.status = status;
    }
    const projects = await prisma.project.findMany({
      where,
      include: { lga: { select: { id: true, name: true } }, school: { select: { id: true, name: true, schoolCode: true } } },
      orderBy: { updatedAt: "desc" },
    });
    return NextResponse.json({ projects }, { headers: noStore });
  } catch (error) {
    console.error("Projects GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve projects." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: Request) {
  try {
    const access = await authorizeApi("projects.manage");
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: noStore });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid project payload." }, { status: 400, headers: noStore });
    }
    const data = body as Record<string, unknown>;
    const projectCode = typeof data.projectCode === "string" ? data.projectCode.trim() : "";
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const component = typeof data.component === "string" ? data.component.trim() : "";
    const lgaId = typeof data.lgaId === "string" ? data.lgaId.trim() : "";
    const schoolId = typeof data.schoolId === "string" && data.schoolId.trim() ? data.schoolId.trim() : null;
    if (!projectCode || projectCode.length > 60 || !title || title.length > 200 || !component || component.length > 120 || !lgaId || lgaId.length > 80) {
      return NextResponse.json({ error: "Project code, title, component and LGA are required and must be within supported lengths." }, { status: 400, headers: noStore });
    }
    if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
      return NextResponse.json({ error: "You cannot create a project outside your assigned LGA." }, { status: 403, headers: noStore });
    }
    const lga = await prisma.lga.findUnique({ where: { id: lgaId }, select: { id: true } });
    if (!lga) return NextResponse.json({ error: "Selected LGA was not found." }, { status: 400, headers: noStore });
    if (schoolId) {
      const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, lgaId: true } });
      if (!school || school.lgaId !== lgaId) return NextResponse.json({ error: "Selected school must exist in the project's LGA." }, { status: 400, headers: noStore });
    }
    const parseCoordinate = (value: unknown, field: string, min: number, max: number): number | null | undefined => {
      if (value === undefined) return undefined;
      if (value === null || value === "") return null;
      if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
        throw new Error(field + " must be a valid decimal coordinate between " + min + " and " + max + ".");
      }
      return value;
    };
    let latitude: number | null | undefined, longitude: number | null | undefined;
    try {
      latitude = parseCoordinate(data.latitude, "Latitude", -90, 90);
      longitude = parseCoordinate(data.longitude, "Longitude", -180, 180);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid project coordinates." }, { status: 400, headers: noStore });
    }
    if ((latitude === null) !== (longitude === null) || (latitude === undefined) !== (longitude === undefined)) {
      return NextResponse.json({ error: "Provide both project site latitude and longitude, or leave both empty." }, { status: 400, headers: noStore });
    }
    const status = data.status === undefined ? ProjectStatus.PLANNED : data.status;
    if (typeof status !== "string" || !Object.values(ProjectStatus).includes(status as ProjectStatus)) {
      return NextResponse.json({ error: "Invalid project status." }, { status: 400, headers: noStore });
    }
    const money = (value: unknown) => {
      if (value === undefined || value === null || value === "") return null;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || Math.abs(Math.round(value * 100) - value * 100) > 1e-7) return NaN;
      return value;
    };
    const approvedBudget = money(data.approvedBudget);
    const contractAmount = money(data.contractAmount);
    if (Number.isNaN(approvedBudget) || Number.isNaN(contractAmount)) return NextResponse.json({ error: "Budget and contract amount must be non-negative amounts with no more than two decimal places." }, { status: 400, headers: noStore });
    if (approvedBudget !== null && contractAmount !== null && contractAmount > approvedBudget) return NextResponse.json({ error: "Contract amount cannot exceed the approved project budget." }, { status: 400, headers: noStore });
    const parseOptionalDate = (value: unknown) => {
      if (value === undefined || value === null || value === "") return null;
      return parseStrictDate(value);
    };
    const startDate = parseOptionalDate(data.startDate);
    const expectedCompletion = parseOptionalDate(data.expectedCompletion);
    if ((data.startDate !== undefined && data.startDate !== null && data.startDate !== "" && !startDate) ||
        (data.expectedCompletion !== undefined && data.expectedCompletion !== null && data.expectedCompletion !== "" && !expectedCompletion)) {
      return NextResponse.json({ error: "Provide valid project dates in YYYY-MM-DD or timezone-qualified ISO format." }, { status: 400, headers: noStore });
    }
    if (startDate && expectedCompletion && expectedCompletion < startDate) return NextResponse.json({ error: "Expected completion cannot precede the start date." }, { status: 400, headers: noStore });
    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({ data: {
        projectCode, title, component, lgaId, schoolId, status: status as ProjectStatus,
        description: typeof data.description === "string" ? data.description.trim().slice(0, 5000) || null : null,
        approvedBudget, contractAmount, startDate, expectedCompletion, latitude: latitude ?? null, longitude: longitude ?? null,
      }, include: { lga: { select: { id: true, name: true } }, school: { select: { id: true, name: true } } } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "PROJECT_CREATED", entity: "Project", entityId: created.id, details: { projectCode, lgaId, status } } });
      return created;
    });
    return NextResponse.json({ project }, { status: 201, headers: noStore });
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "Project code already exists." }, { status: 409, headers: noStore });
    console.error("Projects POST error:", error);
    return NextResponse.json({ error: "Unable to create project." }, { status: 500, headers: noStore });
  }
}
