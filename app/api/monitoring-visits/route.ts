import { NextResponse } from "next/server";
import { VisitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";

export async function GET(request: Request) {
  const access = await authorizeApi("monitoring.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const requestedLga = searchParams.get("lgaId");
    if (requestedLga && !canAccessLga(access.user.role, access.user.lgaId, requestedLga)) return NextResponse.json({ error: "You cannot access visits outside your assigned LGA." }, { status: 403 });
    const where: Record<string, unknown> = {};
    if (requestedLga) where.lgaId = requestedLga;
    else if (!["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(access.user.role)) where.lgaId = access.user.lgaId ?? "__NO_ASSIGNED_LGA__";
    const status = searchParams.get("status");
    if (status) {
      if (!Object.values(VisitStatus).includes(status as VisitStatus)) return NextResponse.json({ error: "Invalid visit status." }, { status: 400 });
      where.status = status;
    }
    const visits = await prisma.monitoringVisit.findMany({ where, include: { officer: { select: { id: true, fullName: true } }, school: { select: { id: true, name: true } }, project: { select: { id: true, title: true, projectCode: true } } }, orderBy: { visitDate: "desc" }, take: 200 });
    return NextResponse.json({ visits }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Monitoring visits GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve monitoring visits." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("monitoring.submit");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let payload: unknown;
    try { payload = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } }); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return NextResponse.json({ error: "A valid monitoring visit object is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const body = payload as Record<string, unknown>;
    const findings = typeof body.findings === "string" ? body.findings.trim() : "";
    const lgaId = typeof body.lgaId === "string" ? body.lgaId.trim() : "";
    const schoolId = typeof body.schoolId === "string" && body.schoolId.trim() ? body.schoolId.trim() : null;
    const projectId = typeof body.projectId === "string" && body.projectId.trim() ? body.projectId.trim() : null;
    const visitDate = body.visitDate === undefined || body.visitDate === null || body.visitDate === "" ? new Date() : parseStrictDate(body.visitDate);
    if (!findings || findings.length > 10000 || !lgaId || !visitDate) return NextResponse.json({ error: "A valid visit date, LGA and findings are required." }, { status: 400 });
    if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) return NextResponse.json({ error: "You cannot submit a visit outside your assigned LGA." }, { status: 403 });
    const lga = await prisma.lga.findUnique({ where: { id: lgaId }, select: { id: true } });
    if (!lga) return NextResponse.json({ error: "Selected LGA was not found." }, { status: 400 });
    if (schoolId) {
      const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { lgaId: true } });
      if (!school || school.lgaId !== lgaId) return NextResponse.json({ error: "Selected school must belong to the visit LGA." }, { status: 400 });
    }
    if (projectId) {
      const project = await prisma.project.findUnique({ where: { id: projectId }, select: { lgaId: true } });
      if (!project || project.lgaId !== lgaId) return NextResponse.json({ error: "Selected project must belong to the visit LGA." }, { status: 400 });
    }
    if (!schoolId && !projectId) return NextResponse.json({ error: "A monitoring visit must be linked to a school or project." }, { status: 400 });
    const coordinate = (value: unknown) => value === undefined || value === null || value === "" ? null : typeof value === "number" && Number.isFinite(value) ? value : NaN;
    const latitude = coordinate(body.latitude);
    const longitude = coordinate(body.longitude);
    if (Number.isNaN(latitude) || Number.isNaN(longitude) || (latitude !== null && (latitude < -90 || latitude > 90)) || (longitude !== null && (longitude < -180 || longitude > 180))) return NextResponse.json({ error: "Coordinates are invalid." }, { status: 400 });
    const visit = await prisma.$transaction(async (tx) => {
      const created = await tx.monitoringVisit.create({ data: {
        visitDate, lgaId, schoolId, projectId, officerId: access.user.id,
        findings, recommendations: typeof body.recommendations === "string" ? body.recommendations.trim() || null : null,
        latitude, longitude, status: VisitStatus.SUBMITTED,
      }, include: { officer: { select: { id: true, fullName: true } }, school: { select: { id: true, name: true } }, project: { select: { id: true, title: true } } } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "MONITORING_VISIT_SUBMITTED", entity: "MonitoringVisit", entityId: created.id, details: { lgaId, schoolId, projectId } } });
      return created;
    });
    return NextResponse.json({ visit }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Monitoring visits POST error:", error);
    return NextResponse.json({ error: "Unable to submit monitoring visit." }, { status: 500 });
  }
}
