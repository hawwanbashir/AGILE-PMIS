import { authorizeApi } from "@/lib/api-authorization";

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSchoolLga } from "@/lib/lga-authorization";

export async function GET(request: Request) {
  try {
    const access = await authorizeApi("school_population.read");
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const { searchParams } = new URL(request.url);
    const schoolId = searchParams.get("schoolId");
    const academicYearId = searchParams.get("academicYearId");

    if (!schoolId || !academicYearId) {
      return NextResponse.json(
        { error: "School and academic year are required." },
        { status: 400 }
      );
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { lgaId: true } });
    if (!school) return NextResponse.json({ error: "Selected school was not found." }, { status: 404 });
    if (!canAccessSchoolLga(access.user, school)) return NextResponse.json({ error: "You cannot access a school outside your assigned LGA." }, { status: 403 });

    const population = await prisma.schoolPopulation.findUnique({
      where: {
        schoolId_academicYearId: {
          schoolId,
          academicYearId,
        },
      },
      include: {
        classEnrollments: true,
      },
    });

    return NextResponse.json(population, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Population retrieval error:", error);

    return NextResponse.json(
      { error: "Unable to retrieve school population." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const access = await authorizeApi("school_population.manage");
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid school population object is required." }, { status: 400 });

    const payload = body as Record<string, unknown>;
    const {
      schoolId,
      academicYearId,
      maleStudents = 0,
      femaleStudents = 0,
      maleTeachers = 0,
      femaleTeachers = 0,
      qualifiedTeachers = 0,
      unqualifiedTeachers = 0,
      totalClassrooms = 0,
      functionalClassrooms = 0,
      damagedClassrooms = 0,
      waterAvailable = false,
      electricityAvailable = false,
      toiletsAvailable = false,
      safetyFenceAvailable = false,
    } = payload;

    if (typeof schoolId !== "string" || !schoolId.trim() || typeof academicYearId !== "string" || !academicYearId.trim()) {
      return NextResponse.json(
        { error: "School and academic year are required." },
        { status: 400 }
      );
    }

    const numericValues = [
      maleStudents,
      femaleStudents,
      maleTeachers,
      femaleTeachers,
      qualifiedTeachers,
      unqualifiedTeachers,
      totalClassrooms,
      functionalClassrooms,
      damagedClassrooms,
    ];

    if (
      numericValues.some(
        (value) => typeof value !== "number" || !Number.isSafeInteger(value) || value < 0
      ) ||
      [waterAvailable, electricityAvailable, toiletsAvailable, safetyFenceAvailable].some(value => typeof value !== "boolean")
    ) {
      return NextResponse.json(
        { error: "All population figures must be non-negative whole numbers." },
        { status: 400 }
      );
    }

    if (
      (functionalClassrooms as number) + (damagedClassrooms as number) > (totalClassrooms as number) ||
      (qualifiedTeachers as number) + (unqualifiedTeachers as number) > (maleTeachers as number) + (femaleTeachers as number)
    ) {
      return NextResponse.json(
        { error: "Functional and damaged classrooms cannot exceed total classrooms, and qualified plus unqualified teachers cannot exceed total teachers." },
        { status: 400 }
      );
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
    });

    if (!school) {
      return NextResponse.json(
        { error: "Selected school was not found." },
        { status: 404 }
      );
    }

    if (!canAccessSchoolLga(access.user, school)) return NextResponse.json({ error: "You cannot update a school outside your assigned LGA." }, { status: 403 });

    const academicYear = await prisma.academicYear.findUnique({
      where: { id: academicYearId },
    });

    if (!academicYear) {
      return NextResponse.json(
        { error: "Selected academic year was not found." },
        { status: 404 }
      );
    }

    const totalStudents = (maleStudents as number) + (femaleStudents as number);
    const totalTeachers = (maleTeachers as number) + (femaleTeachers as number);

    const population = await prisma.schoolPopulation.upsert({
      where: {
        schoolId_academicYearId: {
          schoolId,
          academicYearId,
        },
      },
      update: {
        maleStudents: maleStudents as number,
        femaleStudents: femaleStudents as number,
        totalStudents,
        maleTeachers: maleTeachers as number,
        femaleTeachers: femaleTeachers as number,
        qualifiedTeachers: qualifiedTeachers as number,
        unqualifiedTeachers: unqualifiedTeachers as number,
        totalTeachers,
        totalClassrooms: totalClassrooms as number,
        functionalClassrooms: functionalClassrooms as number,
        damagedClassrooms: damagedClassrooms as number,
        waterAvailable: waterAvailable as boolean,
        electricityAvailable: electricityAvailable as boolean,
        toiletsAvailable: toiletsAvailable as boolean,
        safetyFenceAvailable: safetyFenceAvailable as boolean,
      },
      create: {
        schoolId,
        academicYearId,
        maleStudents: maleStudents as number,
        femaleStudents: femaleStudents as number,
        totalStudents,
        maleTeachers: maleTeachers as number,
        femaleTeachers: femaleTeachers as number,
        qualifiedTeachers: qualifiedTeachers as number,
        unqualifiedTeachers: unqualifiedTeachers as number,
        totalTeachers,
        totalClassrooms: totalClassrooms as number,
        functionalClassrooms: functionalClassrooms as number,
        damagedClassrooms: damagedClassrooms as number,
        waterAvailable: waterAvailable as boolean,
        electricityAvailable: electricityAvailable as boolean,
        toiletsAvailable: toiletsAvailable as boolean,
        safetyFenceAvailable: safetyFenceAvailable as boolean,
      },
      include: {
        classEnrollments: true,
      },
    });

    return NextResponse.json(
      {
        message: "School population saved successfully.",
        population,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Population saving error:", error);

    return NextResponse.json(
      { error: "Unable to save school population." },
      { status: 500 }
    );
  }
}
