import { NextResponse } from "next/server";
import { VisitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { isIndependentReviewer } from "@/lib/authorization";

const noStore = { "Cache-Control": "no-store" };

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const access = await authorizeApi("monitoring.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  const { id } = await context.params;
  const visit = await prisma.monitoringVisit.findUnique({ where: { id }, include: { officer: { select: { id: true, fullName: true } }, school: true, project: true } });
  if (!visit) return NextResponse.json({ error: "Monitoring visit was not found." }, { status: 404, headers: noStore });
  if (!canAccessLga(access.user.role, access.user.lgaId, visit.lgaId)) return NextResponse.json({ error: "You cannot access this visit." }, { status: 403, headers: noStore });
  return NextResponse.json({ visit }, { headers: noStore });
}

export async function PATCH(request: Request, context: Context) {
  const access = await authorizeApi("monitoring.review");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  try {
    const { id } = await context.params;
    let payload: unknown;
    try { payload = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: noStore }); }
    const body = payload;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "A valid review payload is required." }, { status: 400, headers: noStore });
    }
    const input = body as Record<string, unknown>;
    if (input.status !== VisitStatus.REVIEWED && input.status !== VisitStatus.REJECTED) {
      return NextResponse.json({ error: "Review status must be REVIEWED or REJECTED." }, { status: 400, headers: noStore });
    }
    const reviewStatus = input.status as VisitStatus;
    const recommendations = typeof input.recommendations === "string" ? input.recommendations.trim() : "";
    if (recommendations.length > 10000) {
      return NextResponse.json({ error: "Review feedback must not exceed 10,000 characters." }, { status: 400, headers: noStore });
    }
    if (input.status === VisitStatus.REJECTED && !recommendations) {
      return NextResponse.json({ error: "Provide review feedback when rejecting a visit." }, { status: 400, headers: noStore });
    }

    const result = await prisma.$transaction(async (tx) => {
      // Serialize review transitions so concurrent reviewers cannot both
      // act on the same previously-submitted state.
      const locked = await tx.$queryRaw<Array<{ id: string; lgaId: string; status: VisitStatus; officerId: string }>>`
        SELECT "id", "lgaId", "status", "officerId"
        FROM "MonitoringVisit"
        WHERE "id" = ${id}
        FOR UPDATE
      `;
      const existing = locked[0];
      if (!existing) return { error: "NOT_FOUND" as const };
      if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return { error: "FORBIDDEN" as const };
      if (!isIndependentReviewer(existing.officerId, access.user.id)) return { error: "SELF_REVIEW" as const };
      if (existing.status !== VisitStatus.SUBMITTED) return { error: "INVALID_STATE" as const };

      const updated = await tx.monitoringVisit.update({
        where: { id },
        data: { status: reviewStatus, ...(recommendations ? { recommendations } : {}) },
        include: {
          officer: { select: { id: true, fullName: true } },
          school: { select: { id: true, name: true } },
          project: { select: { id: true, title: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id,
          action: reviewStatus === VisitStatus.REVIEWED ? "MONITORING_VISIT_REVIEWED" : "MONITORING_VISIT_REJECTED",
          entity: "MonitoringVisit",
          entityId: id,
          details: { recommendations },
        },
      });
      return { visit: updated };
    });

    if ("error" in result) {
      if (result.error === "NOT_FOUND") return NextResponse.json({ error: "Monitoring visit was not found." }, { status: 404, headers: noStore });
      if (result.error === "FORBIDDEN") return NextResponse.json({ error: "You cannot review this visit." }, { status: 403, headers: noStore });
      if (result.error === "SELF_REVIEW") return NextResponse.json({ error: "The officer who submitted a monitoring visit cannot review their own submission." }, { status: 403, headers: noStore });
      return NextResponse.json({ error: "Only submitted visits can be reviewed." }, { status: 409, headers: noStore });
    }
    return NextResponse.json({ visit: result.visit }, { headers: noStore });
  } catch (error) {
    console.error("Monitoring visit review error:", error);
    return NextResponse.json({ error: "Unable to review monitoring visit." }, { status: 500, headers: noStore });
  }
}
