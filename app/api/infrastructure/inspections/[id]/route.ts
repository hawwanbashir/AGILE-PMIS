import { NextResponse } from "next/server";
import { InfrastructureInspectionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { isIndependentReviewer } from "@/lib/authorization";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const access = await authorizeApi("monitoring.review");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await context.params;
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return NextResponse.json({ error: "A JSON object is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    const body = payload as Record<string, unknown>;
    if (body.status !== InfrastructureInspectionStatus.VERIFIED && body.status !== InfrastructureInspectionStatus.REJECTED) {
      return NextResponse.json({ error: "Review status must be VERIFIED or REJECTED." }, { status: 400 });
    }
    const reviewStatus = body.status as InfrastructureInspectionStatus;
    const reviewNote = typeof body.reviewNote === "string" ? body.reviewNote.trim() : "";
    if (reviewNote.length > 5000 || (body.status === InfrastructureInspectionStatus.REJECTED && !reviewNote)) {
      return NextResponse.json({ error: "Provide review feedback when rejecting an inspection; feedback must not exceed 5,000 characters." }, { status: 400 });
    }
    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; lgaId: string; status: InfrastructureInspectionStatus; inspectorId: string }>>`
        SELECT i."id", p."lgaId", i."status", i."inspectorId"
        FROM "InfrastructureInspection" i
        JOIN "Project" p ON p."id" = i."projectId"
        WHERE i."id" = ${id}
        FOR UPDATE OF i
      `;
      const existing = locked[0];
      if (!existing) return { error: "NOT_FOUND" as const };
      if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return { error: "FORBIDDEN" as const };
      if (!isIndependentReviewer(existing.inspectorId, access.user.id)) return { error: "SELF_REVIEW" as const };
      if (existing.status !== InfrastructureInspectionStatus.SUBMITTED) return { error: "INVALID_STATE" as const };
      const updated = await tx.infrastructureInspection.update({
        where: { id },
        data: { status: reviewStatus, reviewerId: access.user.id, reviewedAt: new Date(), reviewNote: reviewNote || null },
        include: {
          project: { select: { id: true, projectCode: true, title: true } },
          inspector: { select: { id: true, fullName: true } },
          reviewer: { select: { id: true, fullName: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id,
          action: reviewStatus === InfrastructureInspectionStatus.VERIFIED ? "INFRASTRUCTURE_INSPECTION_VERIFIED" : "INFRASTRUCTURE_INSPECTION_REJECTED",
          entity: "InfrastructureInspection",
          entityId: id,
          details: { reviewNote },
        },
      });
      return { inspection: updated };
    });
    if ("error" in result) {
      if (result.error === "NOT_FOUND") return NextResponse.json({ error: "Inspection was not found." }, { status: 404 });
      if (result.error === "FORBIDDEN") return NextResponse.json({ error: "You cannot review an inspection outside your assigned LGA." }, { status: 403 });
      if (result.error === "SELF_REVIEW") return NextResponse.json({ error: "The inspector cannot verify or reject their own inspection." }, { status: 403 });
      return NextResponse.json({ error: "Only submitted inspections can be reviewed." }, { status: 409 });
    }
    return NextResponse.json({ inspection: result.inspection }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Infrastructure inspection PATCH error:", error);
    return NextResponse.json({ error: "Unable to review infrastructure inspection." }, { status: 500 });
  }
}
