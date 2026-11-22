
import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const prisma =
  globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

// PATCH: Edit class details or activate/deactivate a class
export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    const existingClass = await prisma.schoolClass.findUnique({
      where: { id },
    });

    if (!existingClass) {
      return NextResponse.json(
        { message: "School class not found." },
        { status: 404 }
      );
    }

    const data: {
      className?: string;
      level?: string | null;
      sortOrder?: number;
      active?: boolean;
    } = {};

    if (body.className !== undefined) {
      if (
        typeof body.className !== "string" ||
        !body.className.trim()
      ) {
        return NextResponse.json(
          { message: "Class name cannot be empty." },
          { status: 400 }
        );
      }

      data.className = body.className.trim();
    }

    if (body.level !== undefined) {
      if (
        body.level !== null &&
        typeof body.level !== "string"
      ) {
        return NextResponse.json(
          { message: "Invalid education level." },
          { status: 400 }
        );
      }

      data.level =
        typeof body.level === "string"
          ? body.level.trim() || null
          : null;
    }

    if (body.sortOrder !== undefined) {
      if (
        !Number.isInteger(body.sortOrder) ||
        body.sortOrder < 0
      ) {
        return NextResponse.json(
          { message: "Sort order must be a non-negative integer." },
          { status: 400 }
        );
      }

      data.sortOrder = body.sortOrder;
    }

    if (body.active !== undefined) {
      if (typeof body.active !== "boolean") {
        return NextResponse.json(
          { message: "Active status must be true or false." },
          { status: 400 }
        );
      }

      data.active = body.active;
    }

    const updatedClass = await prisma.schoolClass.update({
      where: { id },
      data,
    });

    return NextResponse.json({
      message: "School class updated successfully.",
      schoolClass: updatedClass,
    });
  } catch (error) {
    console.error("PATCH school class error:", error);

    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { message: "That class name already exists for this school." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { message: "Unable to update school class." },
      { status: 500 }
    );
  }
}
