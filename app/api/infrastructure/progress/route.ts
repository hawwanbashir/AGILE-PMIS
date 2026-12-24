import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

export async function GET(request: Request) {
  const access = await authorizeApi("projects.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId");
    const lgaId = searchParams.get("lgaId");
    if (lgaId && !canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
      return NextResponse.json({ error: "You cannot access infrastructure records outside your assigned LGA." }, { status: 403 });
    }
    if (projectId) {
      const project = await prisma.project.findUnique({ where: { id: projectId }, select: { lgaId: true } });
      if (!project) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
      if (!canAccessLga(access.user.role, access.user.lgaId, project.lgaId)) {
        return NextResponse.json({ error: "You cannot access this project's progress records." }, { status: 403 });
      }
    }
    const updates = await prisma.infrastructureProgressUpdate.findMany({
      where: {
        ...(projectId ? { projectId } : {}),
        ...(lgaId ? { project: { lgaId } } : {}),
        ...(!projectId && !lgaId && !["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(access.user.role)
          ? { project: { lgaId: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" } }
          : {}),
      },
      include: {
        project: { select: { id: true, projectCode: true, title: true, lgaId: true, lga: { select: { name: true } } } },
        submittedBy: { select: { id: true, fullName: true } },
      },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      take: 300,
    });
    return NextResponse.json({ updates });
  } catch (error) {
    console.error("Infrastructure progress GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve infrastructure progress updates." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("projects.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "A valid progress update payload is required." }, { status: 400 });
    }
    const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
    const workCompleted = typeof body.workCompleted === "string" ? body.workCompleted.trim() : "";
    const progressPercent = body.progressPercent;
    if (!projectId || !workCompleted || workCompleted.length > 10000 ||
        typeof progressPercent !== "number" || !Number.isInteger(progressPercent) || progressPercent < 0 || progressPercent > 100) {
      return NextResponse.json({ error: "Project, completed work and a progress percentage between 0 and 100 are required." }, { status: 400 });
    }
    const reportDate = body.reportDate ? new Date(String(body.reportDate)) : new Date();
    if (Number.isNaN(reportDate.getTime())) return NextResponse.json({ error: "Report date is invalid." }, { status: 400 });

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, lgaId: true, approvedBudget: true, contractAmount: true },
    });
    if (!project) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, project.lgaId)) {
      return NextResponse.json({ error: "You cannot update a project outside your assigned LGA." }, { status: 403 });
    }

    let expenditureToDate: Prisma.Decimal | null = null;
    if (body.expenditureToDate !== undefined && body.expenditureToDate !== null && body.expenditureToDate !== "") {
      const value = body.expenditureToDate;
      if ((typeof value !== "number" && typeof value !== "string") || !/^[0-9]+(\.[0-9]{1,2})?$/.test(String(value)) || !Number.isFinite(Number(value))) {
        return NextResponse.json({ error: "Cumulative expenditure must be a non-negative amount with no more than two decimal places." }, { status: 400 });
      }
      expenditureToDate = new Prisma.Decimal(String(value));
      const ceiling = project.contractAmount ?? project.approvedBudget;
      if (ceiling !== null && expenditureToDate.greaterThan(ceiling)) {
        return NextResponse.json({ error: "Cumulative expenditure cannot exceed the project's contract amount or approved budget." }, { status: 400 });
      }
    }

    const optionalText = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) || null : null;
    const update = await prisma.$transaction(async (tx) => {
      const created = await tx.infrastructureProgressUpdate.create({
        data: {
          projectId,
          reportDate,
          progressPercent,
          milestone: optionalText(body.milestone, 200),
          workCompleted,
          issues: optionalText(body.issues, 5000),
          nextSteps: optionalText(body.nextSteps, 5000),
          contractorName: optionalText(body.contractorName, 200),
          expenditureToDate,
          submittedById: access.user.id,
        },
        include: {
          project: { select: { id: true, projectCode: true, title: true, lgaId: true } },
          submittedBy: { select: { id: true, fullName: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id,
          action: "INFRASTRUCTURE_PROGRESS_RECORDED",
          entity: "InfrastructureProgressUpdate",
          entityId: created.id,
          details: { projectId, progressPercent, reportDate: reportDate.toISOString() },
        },
      });
      return created;
    });
    return NextResponse.json({ update }, { status: 201 });
  } catch (error) {
    console.error("Infrastructure progress POST error:", error);
    return NextResponse.json({ error: "Unable to record infrastructure progress." }, { status: 500 });
  }
}
