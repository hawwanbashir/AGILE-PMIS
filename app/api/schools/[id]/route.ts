import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

type RouteContext = { params: Promise<{ id: string }> };
const clean = (value: unknown, max = 240) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function PUT(request: Request, { params }: RouteContext) {
  const access = await authorizeApi("schools.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await params;
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid school update is required." }, { status: 400 });
    const name = clean(body.name, 200), schoolCode = clean(body.schoolCode, 80), lgaId = clean(body.lgaId, 80);
    if (!name || !schoolCode || !lgaId) return NextResponse.json({ error: "School name, code and LGA are required." }, { status: 400 });
    const existing = await prisma.school.findUnique({ where: { id }, select: { id: true, lgaId: true } });
    if (!existing) return NextResponse.json({ error: "School not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId) || !canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
      return NextResponse.json({ error: "You cannot update schools outside your assigned LGA." }, { status: 403 });
    }
    const lga = await prisma.lga.findUnique({ where: { id: lgaId }, select: { id: true } });
    if (!lga) return NextResponse.json({ error: "Selected LGA was not found." }, { status: 400 });
    const updatedSchool = await prisma.$transaction(async (tx) => {
      const school = await tx.school.update({
        where: { id },
        data: { name, schoolCode, lgaId, community: clean(body.community, 120) || null, schoolType: clean(body.schoolType, 100) || null },
        include: { lga: true },
      });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "SCHOOL_UPDATED", entity: "School", entityId: id, details: { changedFields: ["name", "schoolCode", "lgaId", "community", "schoolType"] } } });
      return school;
    });
    return NextResponse.json(updatedSchool);
  } catch (error) {
    console.error("School update error:", error);
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "This school code already exists." }, { status: 409 });
    return NextResponse.json({ error: "Failed to update school." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const access = await authorizeApi("schools.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await params;
    const existing = await prisma.school.findUnique({
      where: { id }, select: { id: true, lgaId: true, _count: { select: { projects: true, visits: true, populations: true, classes: true, assets: true, facilityAssessments: true, maintenanceRequests: true, assetMovementsFrom: true, assetMovementsTo: true } } },
    });
    if (!existing) return NextResponse.json({ error: "School not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return NextResponse.json({ error: "You cannot delete a school outside your assigned LGA." }, { status: 403 });
    const related = Object.values(existing._count).some((count) => count > 0);
    if (related) return NextResponse.json({ error: "This school has linked programme, class, asset or monitoring records and cannot be deleted. Deactivate or archive it instead." }, { status: 409 });
    await prisma.$transaction(async (tx) => {
      await tx.school.delete({ where: { id } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "SCHOOL_DELETED", entity: "School", entityId: id, details: {} } });
    });
    return NextResponse.json({ message: "School deleted successfully." });
  } catch (error) {
    console.error("School DELETE error:", error);
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2003") return NextResponse.json({ error: "This school has linked records and cannot be deleted." }, { status: 409 });
    return NextResponse.json({ error: "Failed to delete school." }, { status: 500 });
  }
}
