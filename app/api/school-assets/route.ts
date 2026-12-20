import { authorizeApi } from "@/lib/api-authorization";

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { canAccessSchoolLga, schoolLgaFilter } from "@/lib/lga-authorization";
export async function GET(request: NextRequest) {
  const access = await authorizeApi("school_assets.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);

    const schoolId = searchParams.get("schoolId");
    const category = searchParams.get("category");
    const status = searchParams.get("status");
    const search = searchParams.get("search");

    const assets = await prisma.schoolAsset.findMany({
      where: {
        school: { ...schoolLgaFilter(access.user), ...(schoolId ? { id: schoolId } : {}) },
        ...(category ? { category } : {}),
        ...(status ? { status } : {}),
        ...(search
          ? {
              OR: [
                { assetCode: { contains: search, mode: "insensitive" } },
                { assetName: { contains: search, mode: "insensitive" } },
                { category: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        school: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(assets);
  } catch (error) {
    console.error("GET school assets error:", error);
    return NextResponse.json(
      { error: "Unable to retrieve school assets." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();

    const {
      assetCode,
      assetName,
      category,
      description,
      schoolId,
      quantity,
      acquisitionCost,
      acquisitionDate,
      condition,
      status,
      location,
      serialNumber,
      supplier,
      remarks,
    } = body;

    if (
      !assetCode?.trim() ||
      !assetName?.trim() ||
      !category?.trim() ||
      !schoolId
    ) {
      return NextResponse.json(
        { error: "Asset code, name, category and school are required." },
        { status: 400 }
      );
    }

    const parsedQuantity = Number(quantity ?? 1);

    if (
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity < 1
    ) {
      return NextResponse.json(
        { error: "Quantity must be a positive whole number." },
        { status: 400 }
      );
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, lgaId: true },
    });

    if (!school) {
      return NextResponse.json(
        { error: "Selected school was not found." },
        { status: 404 }
      );
    }

    if (!canAccessSchoolLga(access.user, school)) return NextResponse.json({ error: "You cannot register an asset for a school outside your assigned LGA." }, { status: 403 });

    const asset = await prisma.schoolAsset.create({
      data: {
        assetCode: assetCode.trim(),
        assetName: assetName.trim(),
        category: category.trim(),
        description: description || null,
        schoolId,
        quantity: parsedQuantity,
        acquisitionCost:
          acquisitionCost !== "" && acquisitionCost != null
            ? new Prisma.Decimal(acquisitionCost)
            : null,
        acquisitionDate: acquisitionDate
          ? new Date(acquisitionDate)
          : null,
        condition: condition || "GOOD",
        status: status || "ACTIVE",
        location: location || null,
        serialNumber: serialNumber || null,
        supplier: supplier || null,
        remarks: remarks || null,
      },
      include: {
        school: {
          select: {
            id: true,
            name: true,
           
          },
        },
      },
    });

    return NextResponse.json(asset, { status: 201 });
  } catch (error) {
    console.error("POST school asset error:", error);

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "This asset code is already registered." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: "Unable to register school asset." },
      { status: 500 }
    );
  }
}
