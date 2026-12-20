import { authorizeApi } from "@/lib/api-authorization";

import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { canAccessLga } from "@/lib/lga-authorization";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const prisma =
  globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export async function GET(request: NextRequest) {
  const access = await authorizeApi("school_population.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);

    const academicYearId = searchParams.get("academicYearId");
    const lgaId = searchParams.get("lgaId");
    const schoolId = searchParams.get("schoolId");

    if (lgaId && !canAccessLga(access.user.role, access.user.lgaId, lgaId)) return NextResponse.json({ error: "You cannot access analytics outside your assigned LGA." }, { status: 403 });
    const scopedLgaId = access.user.role === "SUPER_ADMIN" || access.user.role === "STATE_COORDINATOR" || access.user.role === "AUDITOR" || access.user.role === "EXECUTIVE_VIEWER" ? lgaId : access.user.lgaId;
    if (!scopedLgaId && !["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(access.user.role)) return NextResponse.json({ error: "Your account has no assigned LGA." }, { status: 403 });

    const populations = await prisma.schoolPopulation.findMany({
      where: {
        ...(academicYearId ? { academicYearId } : {}),
        ...(schoolId ? { schoolId } : {}),
        ...((scopedLgaId) ? { school: { lgaId: scopedLgaId } } : {}),
      },
      include: {
        school: {
          include: {
            lga: true,
          },
        },
        academicYear: true,
        classEnrollments: true,
      },
      orderBy: {
        school: {
          name: "asc",
        },
      },
    });

    const sum = (field: keyof typeof populations[number]) =>
      populations.reduce(
        (total, item) => total + (Number(item[field]) || 0),
        0
      );

    const totalStudents = sum("totalStudents");
    const maleStudents = sum("maleStudents");
    const femaleStudents = sum("femaleStudents");
    const totalTeachers = sum("totalTeachers");
    const maleTeachers = sum("maleTeachers");
    const femaleTeachers = sum("femaleTeachers");
    const qualifiedTeachers = sum("qualifiedTeachers");
    const unqualifiedTeachers = sum("unqualifiedTeachers");
    const totalClassrooms = sum("totalClassrooms");
    const functionalClassrooms = sum("functionalClassrooms");
    const damagedClassrooms = sum("damagedClassrooms");

    const schoolBreakdown = populations.map((item) => ({
      schoolId: item.schoolId,
      schoolName: item.school.name,
      schoolCode: item.school.schoolCode,
      lga: item.school.lga.name,
      lgaId: item.school.lgaId,
      academicYear: item.academicYear.name,
      academicYearId: item.academicYearId,
      maleStudents: item.maleStudents,
      femaleStudents: item.femaleStudents,
      totalStudents: item.totalStudents,
      maleTeachers: item.maleTeachers,
      femaleTeachers: item.femaleTeachers,
      totalTeachers: item.totalTeachers,
      qualifiedTeachers: item.qualifiedTeachers,
      unqualifiedTeachers: item.unqualifiedTeachers,
      totalClassrooms: item.totalClassrooms,
      functionalClassrooms: item.functionalClassrooms,
      damagedClassrooms: item.damagedClassrooms,
      waterAvailable: item.waterAvailable,
      electricityAvailable: item.electricityAvailable,
      toiletsAvailable: item.toiletsAvailable,
      studentsPerTeacher:
        item.totalTeachers > 0
          ? Number(
              (item.totalStudents / item.totalTeachers).toFixed(1)
            )
          : null,
    }));

   const lgaMap = new Map<string, {
  lgaId: string;
  lga: string;
  schools: number;
  maleStudents: number;
  femaleStudents: number;
  totalStudents: number;
  totalTeachers: number;
  totalClassrooms: number;
  functionalClassrooms: number;
  damagedClassrooms: number;
}>();

    for (const item of populations) {
      const key = item.school.lgaId;

     const current = lgaMap.get(key) || {
  lgaId: key,
  lga: item.school.lga.name,
  schools: 0,
  maleStudents: 0,
  femaleStudents: 0,
  totalStudents: 0,
  totalTeachers: 0,
  totalClassrooms: 0,
  functionalClassrooms: 0,
  damagedClassrooms: 0,
};

      current.schools += 1;
      current.maleStudents += item.maleStudents;
      current.femaleStudents += item.femaleStudents;
      current.totalStudents += item.totalStudents;
      current.totalTeachers += item.totalTeachers;
      current.totalClassrooms += item.totalClassrooms;
      current.functionalClassrooms += item.functionalClassrooms;
      current.damagedClassrooms += item.damagedClassrooms;

      lgaMap.set(key, current);
    }

    const classMap = new Map<string, {
      className: string;
      maleStudents: number;
      femaleStudents: number;
      totalStudents: number;
    }>();

    for (const item of populations) {
      for (const enrolment of item.classEnrollments) {
        const current = classMap.get(enrolment.className) || {
          className: enrolment.className,
          maleStudents: 0,
          femaleStudents: 0,
          totalStudents: 0,
        };

        current.maleStudents += enrolment.maleStudents;
        current.femaleStudents += enrolment.femaleStudents;
        current.totalStudents += enrolment.totalStudents;

        classMap.set(enrolment.className, current);
      }
    }

    const facilitySummary = {
      schoolsWithWater: populations.filter(
        (item) => item.waterAvailable
      ).length,
      schoolsWithoutWater: populations.filter(
        (item) => !item.waterAvailable
      ).length,
      schoolsWithElectricity: populations.filter(
        (item) => item.electricityAvailable
      ).length,
      schoolsWithoutElectricity: populations.filter(
        (item) => !item.electricityAvailable
      ).length,
      schoolsWithToilets: populations.filter(
        (item) => item.toiletsAvailable
      ).length,
      schoolsWithoutToilets: populations.filter(
        (item) => !item.toiletsAvailable
      ).length,
    };

    return NextResponse.json({
      success: true,

      filters: {
        academicYearId,
        lgaId,
        schoolId,
      },

      summary: {
        schoolsCovered: new Set(
          populations.map((item) => item.schoolId)
        ).size,
        totalStudents,
        maleStudents,
        femaleStudents,
        totalTeachers,
        maleTeachers,
        femaleTeachers,
        qualifiedTeachers,
        unqualifiedTeachers,
        totalClassrooms,
        functionalClassrooms,
        damagedClassrooms,
        studentsPerTeacher:
          totalTeachers > 0
            ? Number((totalStudents / totalTeachers).toFixed(1))
            : null,
      },

      facilitySummary,
      schoolBreakdown,
     lgaBreakdown: Array.from(lgaMap.values()).map((item) => ({
  ...item,
  functionalClassroomPercentage:
    item.totalClassrooms > 0
      ? Number(
          ((item.functionalClassrooms / item.totalClassrooms) * 100).toFixed(1)
        )
      : 0,
  damagedClassroomPercentage:
    item.totalClassrooms > 0
      ? Number(
          ((item.damagedClassrooms / item.totalClassrooms) * 100).toFixed(1)
        )
      : 0,
})),
      classBreakdown: Array.from(classMap.values()),
    });
  } catch (error) {
    console.error("School analytics error:", error);

    return NextResponse.json(
      { error: "Unable to generate school analytics." },
      { status: 500 }
    );
  }
}
