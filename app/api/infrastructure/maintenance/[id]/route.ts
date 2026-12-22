import { NextResponse } from "next/server";
import { MaintenanceStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";

type Context = { params: Promise<{ id: string }> };

function parseMoney(value: unknown): Prisma.Decimal | null | undefined | "INVALID" {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if ((typeof value !== "number" && typeof value !== "string") || !/^\d+(\.\d{1,2})?$/.test(String(value)) || !Number.isFinite(Number(value))) return "INVALID";
  return new Prisma.Decimal(String(value));
}

export async function PATCH(request: Request, context: Context) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await context.params;
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid maintenance update is required." }, { status: 400 });
    const input = body as Record<string, unknown>;
    if (Object.keys(input).length === 0) return NextResponse.json({ error: "At least one maintenance field must be provided." }, { status: 400 });
    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; lgaId: string; status: MaintenanceStatus; resolutionNotes: string | null }>>`
        SELECT m."id", s."lgaId", m."status", m."resolutionNotes"
        FROM "InfrastructureMaintenanceRequest" m
        JOIN "School" s ON s."id" = m."schoolId"
        WHERE m."id" = ${id}
        FOR UPDATE OF m
      `;
      const existing = locked[0];
      if (!existing) return { error: "NOT_FOUND" as const };
      if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return { error: "FORBIDDEN" as const };
      if (existing.status === MaintenanceStatus.COMPLETED || existing.status === MaintenanceStatus.REJECTED || existing.status === MaintenanceStatus.CANCELLED) return { error: "FINAL_STATE" as const };
      const data: Prisma.InfrastructureMaintenanceRequestUpdateInput = {};
      if (input.status !== undefined) {
        if (!Object.values(MaintenanceStatus).includes(input.status as MaintenanceStatus)) return { error: "INVALID_STATUS" as const };
        const next = input.status as MaintenanceStatus;
        const transitions: Record<MaintenanceStatus, MaintenanceStatus[]> = {
          [MaintenanceStatus.OPEN]: [MaintenanceStatus.TRIAGED, MaintenanceStatus.REJECTED, MaintenanceStatus.CANCELLED],
          [MaintenanceStatus.TRIAGED]: [MaintenanceStatus.APPROVED, MaintenanceStatus.REJECTED, MaintenanceStatus.CANCELLED],
          [MaintenanceStatus.APPROVED]: [MaintenanceStatus.IN_PROGRESS, MaintenanceStatus.CANCELLED],
          [MaintenanceStatus.IN_PROGRESS]: [MaintenanceStatus.COMPLETED, MaintenanceStatus.CANCELLED],
          [MaintenanceStatus.COMPLETED]: [], [MaintenanceStatus.REJECTED]: [], [MaintenanceStatus.CANCELLED]: [],
        };
        if (!transitions[existing.status].includes(next)) return { error: "INVALID_TRANSITION" as const };
        data.status = next;
      }
      if (input.assignedToId !== undefined) {
        const assignedToId = typeof body.assignedToId === "string" && body.assignedToId.trim() ? body.assignedToId.trim() : null;
        if (assignedToId) {
          const assignee = await tx.user.findUnique({ where: { id: assignedToId }, select: { id: true, role: true, lgaId: true, active: true } });
          if (!assignee || !assignee.active || !canAccessLga(assignee.role, assignee.lgaId, existing.lgaId)) return { error: "INVALID_ASSIGNEE" as const };
          data.assignedTo = { connect: { id: assignedToId } };
        } else data.assignedTo = { disconnect: true };
      }
      const estimatedCost = parseMoney(input.estimatedCost);
      const actualCost = parseMoney(input.actualCost);
      if (estimatedCost === "INVALID" || actualCost === "INVALID") return { error: "INVALID_COST" as const };
      if (estimatedCost !== undefined) data.estimatedCost = estimatedCost;
      if (actualCost !== undefined) data.actualCost = actualCost;
      if (input.scheduledDate !== undefined) {
        const date = body.scheduledDate ? new Date(String(body.scheduledDate)) : null;
        if (date && Number.isNaN(date.getTime())) return { error: "INVALID_DATE" as const };
        data.scheduledDate = date;
      }
      if (input.resolutionNotes !== undefined) {
        if (typeof body.resolutionNotes !== "string" || body.resolutionNotes.trim().length > 10000) return { error: "INVALID_NOTES" as const };
        data.resolutionNotes = body.resolutionNotes.trim() || null;
      }
      if (data.status === MaintenanceStatus.COMPLETED) {
        if (!(typeof data.resolutionNotes === "string" && data.resolutionNotes.trim()) && !(typeof existing.resolutionNotes === "string" && existing.resolutionNotes.trim())) return { error: "RESOLUTION_REQUIRED" as const };
        data.resolvedAt = new Date();
      }
      const updated = await tx.infrastructureMaintenanceRequest.update({ where: { id }, data, include: { school: { select: { id: true, name: true, lgaId: true } }, asset: { select: { id: true, assetCode: true, assetName: true } }, project: { select: { id: true, projectCode: true, title: true } }, requestedBy: { select: { id: true, fullName: true } }, assignedTo: { select: { id: true, fullName: true } } } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "INFRASTRUCTURE_MAINTENANCE_UPDATED", entity: "InfrastructureMaintenanceRequest", entityId: id, details: { changedFields: Object.keys(input) } } });
      return { request: updated };
    });
    if ("error" in result) {
      const messages: Record<string, string> = { NOT_FOUND: "Maintenance request was not found.", FORBIDDEN: "You cannot manage this maintenance request.", FINAL_STATE: "Finalized maintenance requests cannot be changed.", INVALID_STATUS: "Invalid maintenance status.", INVALID_TRANSITION: "Maintenance status transition is not allowed.", INVALID_ASSIGNEE: "Assignee must be active and authorized for the school's LGA.", INVALID_COST: "Costs must be non-negative amounts with no more than two decimal places.", INVALID_DATE: "Scheduled date is invalid.", INVALID_NOTES: "Resolution notes are invalid.", RESOLUTION_REQUIRED: "Resolution notes are required when completing a request." };
      const code = result.error ?? "INVALID_UPDATE";
      return NextResponse.json({ error: messages[code] ?? "Invalid maintenance update." }, { status: code === "NOT_FOUND" ? 404 : code === "FORBIDDEN" ? 403 : 400 });
    }
    return NextResponse.json({ request: result.request }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Infrastructure maintenance PATCH error:", error);
    return NextResponse.json({ error: "Unable to update maintenance request." }, { status: 500 });
  }
}

