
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

type RouteContext = {
  params: Promise<{ id: string }>;
};

// PATCH: Activate or deactivate an academic year
export async function PATCH(
  request: Request,
  context: RouteContext
) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    if (typeof body.active !== "boolean") {
      return NextResponse.json(
        { error: "A valid active status is required." },
        { status: 400 }
      );
    }

    const existingYear = await prisma.academicYear.findUnique({
      where: { id },
    });

    if (!existingYear) {
      return NextResponse.json(
        { error: "Academic year not found." },
        { status: 404 }
      );
    }

    const updatedYear = await prisma.$transaction(async (tx) => {
      if (body.active === true) {
        await tx.academicYear.updateMany({
          where: { active: true },
          data: { active: false },
        });
      }

      return tx.academicYear.update({
        where: { id },
        data: { active: body.active },
      });
    });

    return NextResponse.json({
      message: body.active
        ? "Academic year activated successfully."
        : "Academic year deactivated successfully.",
      academicYear: updatedYear,
    });
  } catch (error) {
    console.error("Academic year activation error:", error);

    return NextResponse.json(
      { error: "Unable to update academic year status." },
      { status: 500 }
    );
  }
}
