import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessSchoolLga } from "@/lib/lga-authorization";

const noStore = { "Cache-Control": "no-store" };
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function GET(request: NextRequest) {
  const access = await authorizeApi("schools.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });

  try {
    const schoolId = new URL(request.url).searchParams.get("schoolId")?.trim();
    if (!schoolId) return NextResponse.json({ error: "School ID is required." }, { status: 400, headers: noStore });

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, lgaId: true },
    });
    if (!school) return NextResponse.json({ error: "Selected school was not found." }, { status: 404, headers: noStore });
    if (!canAccessSchoolLga(access.user, school)) {
      return NextResponse.json({ error: "You cannot access a school outside your assigned LGA." }, { status: 403, headers: noStore });
    }

    const classes = await prisma.schoolClass.findMany({
      where: { schoolId },
      orderBy: [{ sortOrder: "asc" }, { className: "asc" }],
    });
    return NextResponse.json({ classes }, { headers: noStore });
  } catch (error) {
    console.error("GET school classes error:", error);
    return NextResponse.json({ error: "Unable to retrieve school classes." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: NextRequest) {
  const access = await authorizeApi("schools.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });

  try {
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: noStore });
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return NextResponse.json({ error: "A valid school class object is required." }, { status: 400, headers: noStore });
    }

    const body = payload as Record<string, unknown>;
    const schoolId = clean(body.schoolId, 80);
    const className = clean(body.className, 100);
    const level = clean(body.level, 80) || null;
    const sortOrder = body.sortOrder === undefined ? 0 : body.sortOrder;

    if (!schoolId || !className) {
      return NextResponse.json({ error: "School and class name are required." }, { status: 400, headers: noStore });
    }
    if (typeof sortOrder !== "number" || !Number.isSafeInteger(sortOrder) || sortOrder < 0) {
      return NextResponse.json({ error: "Sort order must be a non-negative whole number." }, { status: 400, headers: noStore });
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, lgaId: true },
    });
    if (!school) return NextResponse.json({ error: "Selected school was not found." }, { status: 404, headers: noStore });
    if (!canAccessSchoolLga(access.user, school)) {
      return NextResponse.json({ error: "You cannot create a class for a school outside your assigned LGA." }, { status: 403, headers: noStore });
    }

    const schoolClass = await prisma.$transaction(async (tx) => {
      const created = await tx.schoolClass.create({
        data: { schoolId, className, level, sortOrder },
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id,
          action: "SCHOOL_CLASS_CREATED",
          entity: "SchoolClass",
          entityId: created.id,
          details: { schoolId, className, level, sortOrder },
        },
      });
      return created;
    });

    return NextResponse.json(
      { message: "School class created successfully.", schoolClass },
      { status: 201, headers: noStore },
    );
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "This class already exists for the selected school." }, { status: 409, headers: noStore });
    }
    console.error("POST school class error:", error);
    return NextResponse.json({ error: "Unable to create school class." }, { status: 500, headers: noStore });
  }
}
