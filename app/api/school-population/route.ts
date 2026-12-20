import { authorizeApi } from "@/lib/api-authorization";

import { NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { canAccessSchoolLga } from "@/lib/lga-authorization";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const prisma =
  globalForPrisma.prisma ??
  new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export async function GET(request: Request) {
  const access = await authorizeApi("school_population.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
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

    return NextResponse.json(population);
  } catch (error) {
    console.error("Population retrieval error:", error);

    return NextResponse.json(
      { error: "Unable to retrieve school population." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("school_population.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();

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
    } = body;

    if (!schoolId || !academicYearId) {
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
        (value) =>
          !Number.isInteger(value) ||
          value < 0
      )
    ) {
      return NextResponse.json(
        { error: "All population figures must be non-negative whole numbers." },
        { status: 400 }
      );
    }

    if (
      functionalClassrooms + damagedClassrooms >
      totalClassrooms
    ) {
      return NextResponse.json(
        { error: "Functional and damaged classrooms cannot exceed total classrooms." },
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

    const totalStudents = maleStudents + femaleStudents;
    const totalTeachers = maleTeachers + femaleTeachers;

    const population = await prisma.schoolPopulation.upsert({
      where: {
        schoolId_academicYearId: {
          schoolId,
          academicYearId,
        },
      },
      update: {
        maleStudents,
        femaleStudents,
        totalStudents,
        maleTeachers,
        femaleTeachers,
        qualifiedTeachers,
        unqualifiedTeachers,
        totalTeachers,
        totalClassrooms,
        functionalClassrooms,
        damagedClassrooms,
        waterAvailable,
        electricityAvailable,
        toiletsAvailable,
      },
      create: {
        schoolId,
        academicYearId,
        maleStudents,
        femaleStudents,
        totalStudents,
        maleTeachers,
        femaleTeachers,
        qualifiedTeachers,
        unqualifiedTeachers,
        totalTeachers,
        totalClassrooms,
        functionalClassrooms,
        damagedClassrooms,
        waterAvailable,
        electricityAvailable,
        toiletsAvailable,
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
      { status: 200 }
    );
  } catch (error) {
    console.error("Population saving error:", error);

    return NextResponse.json(
      { error: "Unable to save school population." },
      { status: 500 }
    );
  }
}
