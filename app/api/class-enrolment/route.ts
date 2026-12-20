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

// GET: Retrieve class enrolment records for a school and academic year
export async function GET(request: NextRequest) {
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

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
    });

    const academicYear = await prisma.academicYear.findUnique({
      where: { id: academicYearId },
    });

    if (!school || !academicYear) {
      return NextResponse.json(
        { error: "School or academic year not found." },
        { status: 404 }
      );
    }

    if (!canAccessSchoolLga(access.user, school)) return NextResponse.json({ error: "You cannot access a school outside your assigned LGA." }, { status: 403 });

    const population = await prisma.schoolPopulation.findUnique({
      where: {
        schoolId_academicYearId: {
          schoolId,
          academicYearId,
        },
      },
    });

    const classes = await prisma.schoolClass.findMany({
      where: {
        schoolId,
        OR: [
          { active: true },
          ...(population
            ? [
                {
                  enrollments: {
                    some: {
                      schoolPopulationId: population.id,
                    },
                  },
                },
              ]
            : []),
        ],
      },
      orderBy: [
        { sortOrder: "asc" },
        { className: "asc" },
      ],
      include: {
        enrollments: population
          ? {
              where: {
                schoolPopulationId: population.id,
              },
            }
          : false,
      },
    });

    const records = classes.map((schoolClass) => {
      const enrolment = schoolClass.enrollments?.[0];

      return {
        schoolClassId: schoolClass.id,
        className: schoolClass.className,
        level: schoolClass.level,
        maleStudents: enrolment?.maleStudents ?? 0,
        femaleStudents: enrolment?.femaleStudents ?? 0,
        totalStudents: enrolment?.totalStudents ?? 0,
      };
    });

    return NextResponse.json({
      success: true,
      populationExists: Boolean(population),
      records,
    });
  } catch (error) {
    console.error("Class enrolment GET error:", error);

    return NextResponse.json(
      { error: "Unable to retrieve class enrolment records." },
      { status: 500 }
    );
  }
}

// POST: Save class-by-class enrolment records
export async function POST(request: NextRequest) {
  const access = await authorizeApi("school_population.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();

    const { schoolId, academicYearId, records } = body;

    if (
      !schoolId ||
      !academicYearId ||
      !Array.isArray(records)
    ) {
      return NextResponse.json(
        { error: "School, academic year and enrolment records are required." },
        { status: 400 }
      );
    }

    if (records.length === 0) {
      return NextResponse.json(
        { error: "Add at least one class enrolment record." },
        { status: 400 }
      );
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
    });

    const academicYear = await prisma.academicYear.findUnique({
      where: { id: academicYearId },
    });

    if (!school || !academicYear) {
      return NextResponse.json(
        { error: "School or academic year not found." },
        { status: 404 }
      );
    }

    if (!canAccessSchoolLga(access.user, school)) return NextResponse.json({ error: "You cannot update a school outside your assigned LGA." }, { status: 403 });

    const population = await prisma.schoolPopulation.findUnique({
      where: {
        schoolId_academicYearId: {
          schoolId,
          academicYearId,
        },
      },
    });

    if (!population) {
      return NextResponse.json(
        {
          error:
            "Please save the school's main population record before entering class enrolment.",
        },
        { status: 409 }
      );
    }

    const classIds = records.map(
      (record: { schoolClassId: string }) => record.schoolClassId
    );

    if (
      classIds.some((id: unknown) => typeof id !== "string" || !id) ||
      new Set(classIds).size !== classIds.length
    ) {
      return NextResponse.json(
        { error: "Each class must be selected only once." },
        { status: 400 }
      );
    }

    const classes = await prisma.schoolClass.findMany({
      where: {
        id: { in: classIds },
        schoolId,
      },
    });

    if (classes.length !== records.length) {
      return NextResponse.json(
        { error: "One or more selected classes do not belong to this school." },
        { status: 400 }
      );
    }

    for (const record of records) {
      const counts = [
        record.maleStudents,
        record.femaleStudents,
      ];

      if (
        counts.some(
          (value: unknown) =>
            !Number.isInteger(value) ||
            (value as number) < 0
        )
      ) {
        return NextResponse.json(
          { error: "Student counts must be non-negative whole numbers." },
          { status: 400 }
        );
      }
    }

    const savedRecords = await prisma.$transaction(async (tx) => {
      const results = [];

      for (const record of records) {
        const schoolClass = classes.find(
          (item) => item.id === record.schoolClassId
        );

        if (!schoolClass) continue;

        const totalStudents =
          record.maleStudents + record.femaleStudents;

        // Find an existing record by its class ID first.
        let existing = await tx.schoolClassEnrollment.findFirst({
          where: {
            schoolPopulationId: population.id,
            schoolClassId: schoolClass.id,
          },
        });

        // Link an older record by class name if one exists.
        if (!existing) {
          existing = await tx.schoolClassEnrollment.findFirst({
            where: {
              schoolPopulationId: population.id,
              className: schoolClass.className,
            },
          });
        }

        if (existing) {
          const updated = await tx.schoolClassEnrollment.update({
            where: { id: existing.id },
            data: {
              schoolClassId: schoolClass.id,
              className: schoolClass.className,
              maleStudents: record.maleStudents,
              femaleStudents: record.femaleStudents,
              totalStudents,
            },
          });

          results.push(updated);
        } else {
          const created = await tx.schoolClassEnrollment.create({
            data: {
              schoolPopulationId: population.id,
              schoolClassId: schoolClass.id,
              className: schoolClass.className,
              maleStudents: record.maleStudents,
              femaleStudents: record.femaleStudents,
              totalStudents,
            },
          });

          results.push(created);
        }
      }

      return results;
    });

    return NextResponse.json({
      success: true,
      message: "Class enrolment records saved successfully.",
      records: savedRecords,
    });
  } catch (error) {
    console.error("Class enrolment POST error:", error);

    return NextResponse.json(
      { error: "Unable to save class enrolment records." },
      { status: 500 }
    );
  }
}
