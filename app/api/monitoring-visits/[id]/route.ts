import { NextResponse } from "next/server";
import { VisitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const access = await authorizeApi("monitoring.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  const visit = await prisma.monitoringVisit.findUnique({ where: { id }, include: { officer: { select: { id: true, fullName: true } }, school: true, project: true } });
  if (!visit) return NextResponse.json({ error: "Monitoring visit was not found." }, { status: 404 });
  if (!canAccessLga(access.user.role, access.user.lgaId, visit.lgaId)) return NextResponse.json({ error: "You cannot access this visit." }, { status: 403 });
  return NextResponse.json({ visit });
}

export async function PATCH(request: Request, context: Context) {
  const access = await authorizeApi("monitoring.review");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await context.params;
    const existing = await prisma.monitoringVisit.findUnique({ where: { id }, select: { id: true, lgaId: true, status: true } });
    if (!existing) return NextResponse.json({ error: "Monitoring visit was not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return NextResponse.json({ error: "You cannot review this visit." }, { status: 403 });
    if (existing.status !== VisitStatus.SUBMITTED) return NextResponse.json({ error: "Only submitted visits can be reviewed." }, { status: 409 });
    const body = await request.json();
    if (body.status !== VisitStatus.REVIEWED && body.status !== VisitStatus.REJECTED) return NextResponse.json({ error: "Review status must be REVIEWED or REJECTED." }, { status: 400 });
    const recommendations = typeof body.recommendations === "string" ? body.recommendations.trim() : "";
    if (body.status === VisitStatus.REJECTED && !recommendations) return NextResponse.json({ error: "Provide review feedback when rejecting a visit." }, { status: 400 });
    const visit = await prisma.$transaction(async (tx) => {
      const updated = await tx.monitoringVisit.update({ where: { id }, data: { status: body.status, ...(recommendations ? { recommendations } : {}) }, include: { officer: { select: { id: true, fullName: true } }, school: { select: { id: true, name: true } }, project: { select: { id: true, title: true } } } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: body.status === VisitStatus.REVIEWED ? "MONITORING_VISIT_REVIEWED" : "MONITORING_VISIT_REJECTED", entity: "MonitoringVisit", entityId: id, details: { recommendations } } });
      return updated;
    });
    return NextResponse.json({ visit });
  } catch (error) {
    console.error("Monitoring visit review error:", error);
    return NextResponse.json({ error: "Unable to review monitoring visit." }, { status: 500 });
  }
}
