import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { MaintenancePriority, MaintenanceStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

function parseMoney(value: unknown): Prisma.Decimal | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if ((typeof value !== "number" && typeof value !== "string") ||
      !/^\\d+(\\.\\d{1,2})?$/.test(String(value)) || !Number.isFinite(Number(value))) return undefined;
  return new Prisma.Decimal(String(value));
}

export async function GET(request: Request) {
  const access = await authorizeApi("school_assets.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");
    const schoolId = searchParams.get("schoolId");
    if (status && !Object.values(MaintenanceStatus).includes(status as MaintenanceStatus)) return NextResponse.json({ error: "Invalid maintenance status." }, { status: 400 });
    if (priority && !Object.values(MaintenancePriority).includes(priority as MaintenancePriority)) return NextResponse.json({ error: "Invalid maintenance priority." }, { status: 400 });
    if (schoolId) {
      const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { lgaId: true } });
      if (!school) return NextResponse.json({ error: "School was not found." }, { status: 404 });
      if (!canAccessLga(access.user.role, access.user.lgaId, school.lgaId)) return NextResponse.json({ error: "You cannot access maintenance records outside your assigned LGA." }, { status: 403 });
    }
    const requests = await prisma.infrastructureMaintenanceRequest.findMany({
      where: {
        ...(status ? { status: status as MaintenanceStatus } : {}),
        ...(priority ? { priority: priority as MaintenancePriority } : {}),
        ...(schoolId ? { schoolId } : {}),
        ...(!schoolId && !["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(access.user.role)
          ? { school: { lgaId: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" } } : {}),
      },
      include: {
        school: { select: { id: true, name: true, schoolCode: true, lgaId: true, lga: { select: { name: true } } } },
        asset: { select: { id: true, assetCode: true, assetName: true } },
        project: { select: { id: true, projectCode: true, title: true } },
        requestedBy: { select: { id: true, fullName: true } },
        assignedTo: { select: { id: true, fullName: true } },
      },
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
      take: 300,
    });
    return NextResponse.json({ requests });
  } catch (error) {
    console.error("Infrastructure maintenance GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve maintenance requests." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid maintenance request is required." }, { status: 400 });
    const schoolId = typeof body.schoolId === "string" ? body.schoolId.trim() : "";
    const assetId = typeof body.assetId === "string" && body.assetId.trim() ? body.assetId.trim() : null;
    const projectId = typeof body.projectId === "string" && body.projectId.trim() ? body.projectId.trim() : null;
    const issueCategory = typeof body.issueCategory === "string" ? body.issueCategory.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const priority = body.priority === undefined ? MaintenancePriority.MEDIUM : body.priority as MaintenancePriority;
    if (!schoolId || !issueCategory || issueCategory.length > 120 || !description || description.length > 10000 ||
        !Object.values(MaintenancePriority).includes(priority)) {
      return NextResponse.json({ error: "School, issue category, description and a valid priority are required." }, { status: 400 });
    }
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, lgaId: true } });
    if (!school) return NextResponse.json({ error: "Selected school was not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, school.lgaId)) return NextResponse.json({ error: "You cannot create a request for a school outside your assigned LGA." }, { status: 403 });
    if (assetId) {
      const asset = await prisma.schoolAsset.findUnique({ where: { id: assetId }, select: { schoolId: true } });
      if (!asset || asset.schoolId !== schoolId) return NextResponse.json({ error: "Selected asset must belong to the selected school." }, { status: 400 });
    }
    if (projectId) {
      const project = await prisma.project.findUnique({ where: { id: projectId }, select: { lgaId: true } });
      if (!project || project.lgaId !== school.lgaId) return NextResponse.json({ error: "Selected project must belong to the school's LGA." }, { status: 400 });
    }
    const estimatedCost = parseMoney(body.estimatedCost, "estimatedCost");
    if (estimatedCost === undefined) return NextResponse.json({ error: "Estimated cost must be a non-negative amount with no more than two decimal places." }, { status: 400 });
    const created = await prisma.$transaction(async (tx) => {
      const item = await tx.infrastructureMaintenanceRequest.create({
        data: {
          requestCode: "IMR-" + randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase(),
          schoolId, assetId, projectId, issueCategory, description, priority,
          estimatedCost: estimatedCost ?? null, requestedById: access.user.id,
        },
        include: {
          school: { select: { id: true, name: true, lgaId: true } },
          asset: { select: { id: true, assetCode: true, assetName: true } },
          project: { select: { id: true, projectCode: true, title: true } },
          requestedBy: { select: { id: true, fullName: true } },
        },
      });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "INFRASTRUCTURE_MAINTENANCE_REQUESTED", entity: "InfrastructureMaintenanceRequest", entityId: item.id, details: { schoolId, assetId, projectId, priority } } });
      return item;
    });
    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    console.error("Infrastructure maintenance POST error:", error);
    return NextResponse.json({ error: "Unable to create maintenance request." }, { status: 500 });
  }
}

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await context.params;
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid maintenance update is required." }, { status: 400 });
    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; lgaId: string; status: MaintenanceStatus }>>`
        SELECT m."id", s."lgaId", m."status"
        FROM "InfrastructureMaintenanceRequest" m
        JOIN "School" s ON s."id" = m."schoolId"
        WHERE m."id" = ${id}
        FOR UPDATE OF m
      `;
      const existing = locked[0];
      if (!existing) return { error: "NOT_FOUND" as const };
      if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return { error: "FORBIDDEN" as const };
      if ([MaintenanceStatus.COMPLETED, MaintenanceStatus.REJECTED, MaintenanceStatus.CANCELLED].includes(existing.status)) return { error: "FINAL_STATE" as const };
      const data: Prisma.InfrastructureMaintenanceRequestUpdateInput = {};
      if (body.status !== undefined) {
        if (!Object.values(MaintenanceStatus).includes(body.status as MaintenanceStatus)) return { error: "INVALID_STATUS" as const };
        data.status = body.status as MaintenanceStatus;
      }
      if (body.assignedToId !== undefined) {
        const assignedToId = typeof body.assignedToId === "string" && body.assignedToId.trim() ? body.assignedToId.trim() : null;
        if (assignedToId) {
          const assignee = await tx.user.findUnique({ where: { id: assignedToId }, select: { id: true, role: true, lgaId: true, active: true } });
          if (!assignee || !assignee.active || !canAccessLga(assignee.role, assignee.lgaId, existing.lgaId)) return { error: "INVALID_ASSIGNEE" as const };
          data.assignedTo = { connect: { id: assignedToId } };
        } else data.assignedTo = { disconnect: true };
      }
      const estimatedCost = parseMoney(body.estimatedCost, "estimatedCost");
      const actualCost = parseMoney(body.actualCost, "actualCost");
      if (estimatedCost === undefined || actualCost === undefined) return { error: "INVALID_COST" as const };
      if (estimatedCost !== undefined) data.estimatedCost = estimatedCost;
      if (actualCost !== undefined) data.actualCost = actualCost;
      if (body.scheduledDate !== undefined) {
        const date = body.scheduledDate ? new Date(String(body.scheduledDate)) : null;
        if (date && Number.isNaN(date.getTime())) return { error: "INVALID_DATE" as const };
        data.scheduledDate = date;
      }
      if (body.resolutionNotes !== undefined) {
        if (typeof body.resolutionNotes !== "string" || body.resolutionNotes.trim().length > 10000) return { error: "INVALID_NOTES" as const };
        data.resolutionNotes = body.resolutionNotes.trim() || null;
      }
      if (data.status === MaintenanceStatus.COMPLETED) {
        if (!data.resolutionNotes && !body.resolutionNotes) return { error: "RESOLUTION_REQUIRED" as const };
        data.resolvedAt = new Date();
      }
      const updated = await tx.infrastructureMaintenanceRequest.update({ where: { id }, data, include: { school: { select: { id: true, name: true, lgaId: true } }, asset: { select: { id: true, assetCode: true, assetName: true } }, project: { select: { id: true, projectCode: true, title: true } }, requestedBy: { select: { id: true, fullName: true } }, assignedTo: { select: { id: true, fullName: true } } } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "INFRASTRUCTURE_MAINTENANCE_UPDATED", entity: "InfrastructureMaintenanceRequest", entityId: id, details: { changedFields: Object.keys(body) } } });
      return { request: updated };
    });
    if ("error" in result) {
      const messages: Record<string, string> = { NOT_FOUND: "Maintenance request was not found.", FORBIDDEN: "You cannot manage this maintenance request.", FINAL_STATE: "Finalized maintenance requests cannot be changed.", INVALID_STATUS: "Invalid maintenance status.", INVALID_ASSIGNEE: "Assignee must be active and authorized for the school's LGA.", INVALID_COST: "Costs must be non-negative amounts with no more than two decimal places.", INVALID_DATE: "Scheduled date is invalid.", INVALID_NOTES: "Resolution notes are invalid.", RESOLUTION_REQUIRED: "Resolution notes are required when completing a request." };
      const code = result.error;
      return NextResponse.json({ error: messages[code] ?? "Invalid maintenance update." }, { status: code === "NOT_FOUND" ? 404 : code === "FORBIDDEN" ? 403 : 400 });
    }
    return NextResponse.json({ request: result.request });
  } catch (error) {
    console.error("Infrastructure maintenance PATCH error:", error);
    return NextResponse.json({ error: "Unable to update maintenance request." }, { status: 500 });
  }
}
