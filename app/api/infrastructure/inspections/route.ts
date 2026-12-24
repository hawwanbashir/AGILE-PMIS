import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";

const RATINGS = ["EXCELLENT", "GOOD", "FAIR", "POOR", "CRITICAL"] as const;

export async function GET(request: Request) {
  const access = await authorizeApi("projects.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: { "Cache-Control": "no-store" } });
  try {
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId");
    const lgaId = searchParams.get("lgaId");
    if (lgaId && !canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
      return NextResponse.json({ error: "You cannot access inspections outside your assigned LGA." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }
    if (projectId) {
      const project = await prisma.project.findUnique({ where: { id: projectId }, select: { lgaId: true } });
      if (!project) return NextResponse.json({ error: "Project was not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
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
    return NextResponse.json({ inspections }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Infrastructure inspection GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve infrastructure inspections." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("monitoring.submit");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid inspection payload is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const input = body as Record<string, unknown>;
    const projectId = typeof input.projectId === "string" ? input.projectId.trim() : "";
    const progressPercent = input.progressPercent;
    const qualityRating = typeof input.qualityRating === "string" && RATINGS.includes(input.qualityRating as typeof RATINGS[number]) ? input.qualityRating as typeof RATINGS[number] : null;
    const inspectionDate = input.inspectionDate === undefined || input.inspectionDate === null || input.inspectionDate === "" ? new Date() : parseStrictDate(input.inspectionDate);
    const safetyCompliant = input.safetyCompliant;
    if (!projectId || typeof progressPercent !== "number" || !Number.isInteger(progressPercent) || progressPercent < 0 || progressPercent > 100 ||
        qualityRating === null || typeof safetyCompliant !== "boolean" || !inspectionDate) {
      return NextResponse.json({ error: "Project, valid inspection date, progress, quality rating and safety status are required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, lgaId: true } });
    if (!project) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, project.lgaId)) return NextResponse.json({ error: "You cannot inspect a project outside your assigned LGA." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) || null : null;
    const inspection = await prisma.$transaction(async (tx) => {
      const created = await tx.infrastructureInspection.create({
        data: {
          projectId, inspectionDate, progressPercent, qualityRating,
          safetyCompliant,
          materialsQuality: clean(input.materialsQuality, 5000),
          workmanship: clean(input.workmanship, 5000),
          defects: clean(input.defects, 5000),
          correctiveActions: clean(input.correctiveActions, 5000),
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
    return NextResponse.json({ inspection }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Infrastructure inspection POST error:", error);
    return NextResponse.json({ error: "Unable to submit infrastructure inspection." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

