import { NextResponse } from "next/server";
import { ProjectStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga, schoolLgaFilter } from "@/lib/lga-authorization";

export async function GET(request: Request) {
  const access = await authorizeApi("projects.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const lgaId = searchParams.get("lgaId");
    const status = searchParams.get("status");
    const where: Record<string, unknown> = {};
    if (lgaId) {
      if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
        return NextResponse.json({ error: "You cannot access projects outside your assigned LGA." }, { status: 403 });
      }
      where.lgaId = lgaId;
    } else if (!["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(access.user.role)) {
      where.lgaId = access.user.lgaId ?? "__NO_ASSIGNED_LGA__";
    }
    if (status) {
      if (!Object.values(ProjectStatus).includes(status as ProjectStatus)) {
        return NextResponse.json({ error: "Invalid project status." }, { status: 400 });
      }
      where.status = status;
    }
    const projects = await prisma.project.findMany({
      where,
      include: { lga: { select: { id: true, name: true } }, school: { select: { id: true, name: true, schoolCode: true } } },
      orderBy: { updatedAt: "desc" },
    });
    return NextResponse.json({ projects });
  } catch (error) {
    console.error("Projects GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve projects." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("projects.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();
    const projectCode = typeof body.projectCode === "string" ? body.projectCode.trim() : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const component = typeof body.component === "string" ? body.component.trim() : "";
    const lgaId = typeof body.lgaId === "string" ? body.lgaId.trim() : "";
    const schoolId = typeof body.schoolId === "string" && body.schoolId.trim() ? body.schoolId.trim() : null;
    if (!projectCode || projectCode.length > 60 || !title || title.length > 200 || !component || component.length > 120 || !lgaId) {
      return NextResponse.json({ error: "Project code, title, component and LGA are required and must be within supported lengths." }, { status: 400 });
    }
    if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
      return NextResponse.json({ error: "You cannot create a project outside your assigned LGA." }, { status: 403 });
    }
    const lga = await prisma.lga.findUnique({ where: { id: lgaId }, select: { id: true } });
    if (!lga) return NextResponse.json({ error: "Selected LGA was not found." }, { status: 400 });
    if (schoolId) {
      const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, lgaId: true } });
      if (!school || school.lgaId !== lgaId) return NextResponse.json({ error: "Selected school must exist in the project's LGA." }, { status: 400 });
    }
    const status = body.status === undefined ? ProjectStatus.PLANNED : body.status as ProjectStatus;
    if (!Object.values(ProjectStatus).includes(status)) return NextResponse.json({ error: "Invalid project status." }, { status: 400 });
    const money = (value: unknown) => {
      if (value === undefined || value === null || value === "") return null;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || Math.abs(Math.round(value * 100) - value * 100) > 1e-7) return NaN;
      return value;
    };
    const approvedBudget = money(body.approvedBudget);
    const contractAmount = money(body.contractAmount);
    if (Number.isNaN(approvedBudget) || Number.isNaN(contractAmount)) return NextResponse.json({ error: "Budget and contract amount must be non-negative amounts with no more than two decimal places." }, { status: 400 });
    if (approvedBudget !== null && contractAmount !== null && contractAmount > approvedBudget) return NextResponse.json({ error: "Contract amount cannot exceed the approved project budget." }, { status: 400 });
    const parseDate = (value: unknown) => value ? new Date(String(value)) : null;
    const startDate = parseDate(body.startDate);
    const expectedCompletion = parseDate(body.expectedCompletion);
    if ((startDate && Number.isNaN(startDate.getTime())) || (expectedCompletion && Number.isNaN(expectedCompletion.getTime()))) {
      return NextResponse.json({ error: "Provide valid project dates." }, { status: 400 });
    }
    if (startDate && expectedCompletion && expectedCompletion < startDate) return NextResponse.json({ error: "Expected completion cannot precede the start date." }, { status: 400 });
    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({ data: {
        projectCode, title, component, lgaId, schoolId, status,
        description: typeof body.description === "string" ? body.description.trim() || null : null,
        approvedBudget, contractAmount, startDate, expectedCompletion,
      }, include: { lga: { select: { id: true, name: true } }, school: { select: { id: true, name: true } } } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "PROJECT_CREATED", entity: "Project", entityId: created.id, details: { projectCode, lgaId, status } } });
      return created;
    });
    return NextResponse.json({ project }, { status: 201 });
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "Project code already exists." }, { status: 409 });
    console.error("Projects POST error:", error);
    return NextResponse.json({ error: "Unable to create project." }, { status: 500 });
  }
}
