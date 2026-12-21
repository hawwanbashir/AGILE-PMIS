import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const access = await authorizeApi("schools.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await context.params;
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ message: "A valid class update is required." }, { status: 400 });
    }
    const existing = await prisma.schoolClass.findUnique({
      where: { id }, include: { school: { select: { lgaId: true } } },
    });
    if (!existing) return NextResponse.json({ message: "School class not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, existing.school.lgaId)) {
      return NextResponse.json({ error: "You cannot manage classes outside your assigned LGA." }, { status: 403 });
    }
    const data: { className?: string; level?: string | null; sortOrder?: number; active?: boolean } = {};
    if (body.className !== undefined) {
      if (typeof body.className !== "string" || !body.className.trim() || body.className.trim().length > 100) {
        return NextResponse.json({ message: "Class name must be between 1 and 100 characters." }, { status: 400 });
      }
      data.className = body.className.trim();
    }
    if (body.level !== undefined) {
      if (body.level !== null && typeof body.level !== "string") return NextResponse.json({ message: "Invalid education level." }, { status: 400 });
      data.level = typeof body.level === "string" ? body.level.trim() || null : null;
    }
    if (body.sortOrder !== undefined) {
      if (!Number.isInteger(body.sortOrder) || body.sortOrder < 0) return NextResponse.json({ message: "Sort order must be a non-negative integer." }, { status: 400 });
      data.sortOrder = body.sortOrder;
    }
    if (body.active !== undefined) {
      if (typeof body.active !== "boolean") return NextResponse.json({ message: "Active status must be true or false." }, { status: 400 });
      data.active = body.active;
    }
    if (!Object.keys(data).length) return NextResponse.json({ message: "No supported changes supplied." }, { status: 400 });
    const updatedClass = await prisma.$transaction(async (tx) => {
      const updated = await tx.schoolClass.update({ where: { id }, data });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "SCHOOL_CLASS_UPDATED", entity: "SchoolClass", entityId: id, details: { changedFields: Object.keys(data) } } });
      return updated;
    });
    return NextResponse.json({ message: "School class updated successfully.", schoolClass: updatedClass });
  } catch (error) {
    console.error("PATCH school class error:", error);
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ message: "That class name already exists for this school." }, { status: 409 });
    }
    return NextResponse.json({ message: "Unable to update school class." }, { status: 500 });
  }
}
