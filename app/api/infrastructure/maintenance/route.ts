import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { MaintenancePriority, MaintenanceStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

function parseMoney(value: unknown): Prisma.Decimal | null | undefined | "INVALID" {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if ((typeof value !== "number" && typeof value !== "string") ||
      !/^\d+(\.\d{1,2})?$/.test(String(value)) || !Number.isFinite(Number(value))) return "INVALID";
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
    const assetId = searchParams.get("assetId");
    if (status && !Object.values(MaintenanceStatus).includes(status as MaintenanceStatus)) return NextResponse.json({ error: "Invalid maintenance status." }, { status: 400 });
    if (priority && !Object.values(MaintenancePriority).includes(priority as MaintenancePriority)) return NextResponse.json({ error: "Invalid maintenance priority." }, { status: 400 });
    if (schoolId) {
      const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { lgaId: true } });
      if (!school) return NextResponse.json({ error: "School was not found." }, { status: 404 });
      if (!canAccessLga(access.user.role, access.user.lgaId, school.lgaId)) return NextResponse.json({ error: "You cannot access maintenance records outside your assigned LGA." }, { status: 403 });
    }
    if (assetId) {
      const asset = await prisma.schoolAsset.findUnique({ where: { id: assetId }, select: { schoolId: true, school: { select: { lgaId: true } } } });
      if (!asset) return NextResponse.json({ error: "Asset was not found." }, { status: 404 });
      if (!canAccessLga(access.user.role, access.user.lgaId, asset.school.lgaId)) return NextResponse.json({ error: "You cannot access maintenance records for an asset outside your assigned LGA." }, { status: 403 });
      if (schoolId && schoolId !== asset.schoolId) return NextResponse.json({ error: "The selected asset does not belong to the selected school." }, { status: 400 });
    }
    const requests = await prisma.infrastructureMaintenanceRequest.findMany({
      where: {
        ...(status ? { status: status as MaintenanceStatus } : {}),
        ...(priority ? { priority: priority as MaintenancePriority } : {}),
        ...(schoolId ? { schoolId } : {}),
        ...(assetId ? { assetId } : {}),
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
    return NextResponse.json({ requests }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Infrastructure maintenance GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve maintenance requests." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid maintenance request is required." }, { status: 400 });
    const input = body as Record<string, unknown>;
    const schoolId = typeof input.schoolId === "string" ? input.schoolId.trim() : "";
    const assetId = typeof input.assetId === "string" && input.assetId.trim() ? input.assetId.trim() : null;
    const projectId = typeof input.projectId === "string" && input.projectId.trim() ? input.projectId.trim() : null;
    const issueCategory = typeof input.issueCategory === "string" ? input.issueCategory.trim() : "";
    const description = typeof input.description === "string" ? input.description.trim() : "";
    const priority = input.priority === undefined ? MaintenancePriority.MEDIUM : input.priority as MaintenancePriority;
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
    const estimatedCost = parseMoney(input.estimatedCost);
    if (estimatedCost === "INVALID") return NextResponse.json({ error: "Estimated cost must be a non-negative amount with no more than two decimal places." }, { status: 400 });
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
    return NextResponse.json({ request: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Infrastructure maintenance POST error:", error);
    return NextResponse.json({ error: "Unable to create maintenance request." }, { status: 500 });
  }
}

