import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const access = await authorizeApi("academic_years.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await context.params;
    const body = await request.json();
    if (!body || typeof body !== "object" || typeof body.active !== "boolean") {
      return NextResponse.json({ error: "A valid active status is required." }, { status: 400 });
    }
    const updatedYear = await prisma.$transaction(async (tx) => {
      // Serialize active-year switches so concurrent requests cannot leave two years active.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(719204222)`;
      const current = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "AcademicYear" WHERE "id" = ${id} FOR UPDATE
      `;
      if (!current[0]) throw new Error("NOT_FOUND");
      if (body.active) {
        await tx.academicYear.updateMany({ where: { active: true }, data: { active: false } });
      }
      const year = await tx.academicYear.update({ where: { id }, data: { active: body.active } });
      await tx.auditLog.create({
        data: { userId: access.user.id, action: body.active ? "ACADEMIC_YEAR_ACTIVATED" : "ACADEMIC_YEAR_DEACTIVATED", entity: "AcademicYear", entityId: id, details: { active: body.active } },
      });
      return year;
    });
    return NextResponse.json({
      message: body.active ? "Academic year activated successfully." : "Academic year deactivated successfully.",
      academicYear: updatedYear,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") return NextResponse.json({ error: "Academic year not found." }, { status: 404 });
    console.error("Academic year activation error:", error);
    return NextResponse.json({ error: "Unable to update academic year status." }, { status: 500 });
  }
}
