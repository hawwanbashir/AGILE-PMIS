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
    const qualityRating = typeof body.qualityRating === "string" && RATINGS.includes(body.qualityRating as typeof RATINGS[number]) ? body.qualityRating : null;
    const inspectionDate = body.inspectionDate ? new Date(String(body.inspectionDate)) : new Date();
    const safetyCompliant = body.safetyCompliant;
    if (!projectId || typeof progressPercent !== "number" || !Number.isInteger(progressPercent) || progressPercent < 0 || progressPercent > 100 ||
        qualityRating === null || typeof safetyCompliant !== "boolean" || Number.isNaN(inspectionDate.getTime())) {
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

