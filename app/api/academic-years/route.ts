import { authorizeApi } from "@/lib/api-authorization";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET: Retrieve all academic years
export async function GET() {
  try {
    const access = await authorizeApi("schools.read");
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const academicYears = await prisma.academicYear.findMany({
      orderBy: { name: "desc" },
    });

    return NextResponse.json(academicYears, {
      headers: { "Cache-Control": "no-store" },
    });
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
  try {
    const access = await authorizeApi("academic_years.manage");
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Request body must contain valid JSON." },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "A valid academic year object is required." },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const name = typeof payload.name === "string" ? payload.name.trim() : "";
    if (!name) {
      return NextResponse.json(
        { error: "Academic year name is required." },
        { status: 400 }
      );
    }

    const parseDate = (value: unknown): Date | null | undefined => {
      if (value === undefined || value === null || value === "") return null;
      if (typeof value !== "string" && typeof value !== "number") return undefined;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? undefined : date;
    };

    const startDate = parseDate(payload.startDate);
    const endDate = parseDate(payload.endDate);
    if (startDate === undefined || endDate === undefined) {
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
      data: { name, startDate, endDate, active: false },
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
