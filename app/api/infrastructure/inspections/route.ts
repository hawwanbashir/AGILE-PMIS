import { NextResponse } from "next/server";
import { InfrastructureInspectionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

const RATINGS = ["EXCELLENT", "GOOD", "FAIR", "POOR", "CRITICAL"] as const;

export async function GET(request: Request) {
  const access = await authorizeApi("projects.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId");
    const lgaId = searchParams.get("lgaId");
    if (lgaId && !canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
      return NextResponse.json({ error: "You cannot access inspections outside your assigned LGA." }, { status: 403 });
    }
    if (projectId) {
      const project = await prisma.project.findUnique({ where: { id: projectId }, select: { lgaId: true } });
      if (!project) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
      if (!canAccessLga(access.user.role, access.user.lgaId, project.lgaId)) return NextResponse.json({ error: "You cannot access this project's inspections." }, { status: 403 });
    }
    const inspections = await prisma.infrastructureInspection.findMany({
      where: {
        ...(projectId ? { projectId } : {}),
        ...(lgaId ? { project: { lgaId } } : {}),
        ...(!projectId && !lgaId && !["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(access.user.role)
          ? { project: { lgaId: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" } }
          : {}),
      },
      include: {
        project: { select: { id: true, projectCode: true, title: true, lgaId: true, lga: { select: { name: true } } } },
        inspector: { select: { id: true, fullName: true } },
        reviewer: { select: { id: true, fullName: true } },
      },
      orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }],
      take: 300,
    });
    return NextResponse.json({ inspections });
  } catch (error) {
    console.error("Infrastructure inspection GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve infrastructure inspections." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("monitoring.submit");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid inspection payload is required." }, { status: 400 });
    const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
    const progressPercent = body.progressPercent;
    const qualityRating = body.qualityRating;
    const inspectionDate = body.inspectionDate ? new Date(String(body.inspectionDate)) : new Date();
    const safetyCompliant = body.safetyCompliant;
    if (!projectId || !Number.isInteger(progressPercent) || progressPercent < 0 || progressPercent > 100 ||
        !RATINGS.includes(qualityRating) || typeof safetyCompliant !== "boolean" || Number.isNaN(inspectionDate.getTime())) {
      return NextResponse.json({ error: "Project, valid inspection date, progress, quality rating and safety status are required." }, { status: 400 });
    }
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, lgaId: true } });
    if (!project) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, project.lgaId)) return NextResponse.json({ error: "You cannot inspect a project outside your assigned LGA." }, { status: 403 });
    const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) || null : null;
    const inspection = await prisma.$transaction(async (tx) => {
      const created = await tx.infrastructureInspection.create({
        data: {
          projectId, inspectionDate, progressPercent, qualityRating,
          safetyCompliant,
          materialsQuality: clean(body.materialsQuality, 5000),
          workmanship: clean(body.workmanship, 5000),
          defects: clean(body.defects, 5000),
          correctiveActions: clean(body.correctiveActions, 5000),
          inspectorId: access.user.id,
        },
        include: {
          project: { select: { id: true, projectCode: true, title: true, lgaId: true } },
          inspector: { select: { id: true, fullName: true } },
        },
      });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "INFRASTRUCTURE_INSPECTION_SUBMITTED", entity: "InfrastructureInspection", entityId: created.id, details: { projectId, progressPercent, qualityRating, safetyCompliant } } });
      return created;
    });
    return NextResponse.json({ inspection }, { status: 201 });
  } catch (error) {
    console.error("Infrastructure inspection POST error:", error);
    return NextResponse.json({ error: "Unable to submit infrastructure inspection." }, { status: 500 });
  }
}

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const access = await authorizeApi("monitoring.review");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await context.params;
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        (body.status !== InfrastructureInspectionStatus.VERIFIED && body.status !== InfrastructureInspectionStatus.REJECTED)) {
      return NextResponse.json({ error: "Review status must be VERIFIED or REJECTED." }, { status: 400 });
    }
    const reviewNote = typeof body.reviewNote === "string" ? body.reviewNote.trim() : "";
    if (reviewNote.length > 5000 || (body.status === InfrastructureInspectionStatus.REJECTED && !reviewNote)) {
      return NextResponse.json({ error: "Provide review feedback when rejecting an inspection; feedback must not exceed 5,000 characters." }, { status: 400 });
    }
    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; lgaId: string; status: InfrastructureInspectionStatus }>>`
        SELECT i."id", p."lgaId", i."status"
        FROM "InfrastructureInspection" i
        JOIN "Project" p ON p."id" = i."projectId"
        WHERE i."id" = ${id}
        FOR UPDATE OF i
      `;
      const existing = locked[0];
      if (!existing) return { error: "NOT_FOUND" as const };
      if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return { error: "FORBIDDEN" as const };
      if (existing.status !== InfrastructureInspectionStatus.SUBMITTED) return { error: "INVALID_STATE" as const };
      const updated = await tx.infrastructureInspection.update({
        where: { id },
        data: { status: body.status, reviewerId: access.user.id, reviewedAt: new Date(), ...(reviewNote ? { correctiveActions: reviewNote } : {}) },
        include: { project: { select: { id: true, projectCode: true, title: true } }, inspector: { select: { id: true, fullName: true } }, reviewer: { select: { id: true, fullName: true } } },
      });
      await tx.auditLog.create({ data: { userId: access.user.id, action: body.status === InfrastructureInspectionStatus.VERIFIED ? "INFRASTRUCTURE_INSPECTION_VERIFIED" : "INFRASTRUCTURE_INSPECTION_REJECTED", entity: "InfrastructureInspection", entityId: id, details: { reviewNote } } });
      return { inspection: updated };
    });
    if ("error" in result) {
      if (result.error === "NOT_FOUND") return NextResponse.json({ error: "Inspection was not found." }, { status: 404 });
      if (result.error === "FORBIDDEN") return NextResponse.json({ error: "You cannot review an inspection outside your assigned LGA." }, { status: 403 });
      return NextResponse.json({ error: "Only submitted inspections can be reviewed." }, { status: 409 });
    }
    return NextResponse.json({ inspection: result.inspection });
  } catch (error) {
    console.error("Infrastructure inspection PATCH error:", error);
    return NextResponse.json({ error: "Unable to review infrastructure inspection." }, { status: 500 });
  }
}
