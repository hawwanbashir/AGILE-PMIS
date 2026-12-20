import { authorizeApi } from "@/lib/api-authorization";

import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { canAccessSchoolLga } from "@/lib/lga-authorization";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const prisma =
  globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// GET: Retrieve classes belonging to a school
export async function GET(request: NextRequest) {
  const access = await authorizeApi("schools.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const schoolId = searchParams.get("schoolId");

    if (!schoolId) {
      return NextResponse.json(
        { message: "School ID is required." },
        { status: 400 }
      );
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, lgaId: true } });
    if (!school) return NextResponse.json({ message: "Selected school was not found." }, { status: 404 });
    if (!canAccessSchoolLga(access.user, school)) return NextResponse.json({ error: "You cannot access a school outside your assigned LGA." }, { status: 403 });

    const classes = await prisma.schoolClass.findMany({
      where: { schoolId },
      orderBy: [{ sortOrder: "asc" }, { className: "asc" }],
    });

    return NextResponse.json({ classes });
  } catch (error) {
    console.error("GET school classes error:", error);
    return NextResponse.json(
      { message: "Unable to retrieve school classes." },
      { status: 500 }
    );
  }
}

// POST: Create a class for a school
export async function POST(request: NextRequest) {
  const access = await authorizeApi("schools.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();

    const schoolId =
      typeof body.schoolId === "string" ? body.schoolId.trim() : "";
    const className =
      typeof body.className === "string" ? body.className.trim() : "";
    const level =
      typeof body.level === "string" ? body.level.trim() : null;
    const sortOrder = body.sortOrder ?? 0;

    if (!schoolId || !className) {
      return NextResponse.json(
        { message: "School and class name are required." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(sortOrder) ||
      sortOrder < 0
    ) {
      return NextResponse.json(
        { message: "Sort order must be a non-negative integer." },
        { status: 400 }
      );
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, lgaId: true },
    });

    if (!school) {
      return NextResponse.json(
        { message: "Selected school was not found." },
        { status: 404 }
      );
    }

    if (!canAccessSchoolLga(access.user, school)) return NextResponse.json({ error: "You cannot create a class for a school outside your assigned LGA." }, { status: 403 });

    const existingClass = await prisma.schoolClass.findUnique({
      where: {
        schoolId_className: {
          schoolId,
          className,
        },
      },
    });

    if (existingClass) {
      return NextResponse.json(
        { message: "This class already exists for the selected school." },
        { status: 409 }
      );
    }

    const schoolClass = await prisma.schoolClass.create({
      data: {
        schoolId,
        className,
        level: level || null,
        sortOrder,
      },
    });

    return NextResponse.json(
      {
        message: "School class created successfully.",
        schoolClass,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST school class error:", error);
    return NextResponse.json(
      { message: "Unable to create school class." },
      { status: 500 }
    );
  }
}
