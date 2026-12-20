import { authorizeApi } from "@/lib/api-authorization";

import { NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const prisma =
  globalForPrisma.prisma ??
  new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// GET: Retrieve all academic years
export async function GET() {
  const access = await authorizeApi("schools.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const academicYears = await prisma.academicYear.findMany({
      orderBy: {
        name: "desc",
      },
    });

    return NextResponse.json(academicYears);
  } catch (error) {
    console.error("Academic year loading error:", error);

    return NextResponse.json(
      { error: "Unable to load academic years." },
      { status: 500 }
    );
  }
}

// POST: Create a new academic year
export async function POST(request: Request) {
  const access = await authorizeApi("academic_years.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();

    const name = String(body.name || "").trim();

    if (!name) {
      return NextResponse.json(
        { error: "Academic year name is required." },
        { status: 400 }
      );
    }

    const startDate = body.startDate
      ? new Date(body.startDate)
      : null;

    const endDate = body.endDate
      ? new Date(body.endDate)
      : null;

    if (
      (startDate && Number.isNaN(startDate.getTime())) ||
      (endDate && Number.isNaN(endDate.getTime()))
    ) {
      return NextResponse.json(
        { error: "Invalid academic year date." },
        { status: 400 }
      );
    }

    if (startDate && endDate && startDate >= endDate) {
      return NextResponse.json(
        { error: "End date must be after start date." },
        { status: 400 }
      );
    }

    const academicYear = await prisma.academicYear.create({
      data: {
        name,
        startDate,
        endDate,
        active: false,
      },
    });

    return NextResponse.json(academicYear, { status: 201 });
  } catch (error) {
    console.error("Academic year creation error:", error);

    return NextResponse.json(
      { error: "Unable to create academic year. Check whether it already exists." },
      { status: 500 }
    );
  }
}
