
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{ id: string }>;
};

// GET: Retrieve one school asset
export async function GET(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;

    const asset = await prisma.schoolAsset.findUnique({
      where: { id },
      include: {
        school: {
          select: {
         id: true,
          name: true,
          schoolCode: true,
            
          },
        },
      },
    });

    if (!asset) {
      return NextResponse.json(
        { error: "School asset not found." },
        { status: 404 }
      );
    }

    return NextResponse.json(asset);
  } catch (error) {
    console.error("GET school asset details error:", error);

    return NextResponse.json(
      { error: "Unable to retrieve school asset details." },
      { status: 500 }
    );
  }
}

// PUT: Update an existing school asset
export async function PUT(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;
    const body = await request.json();

    const existingAsset = await prisma.schoolAsset.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existingAsset) {
      return NextResponse.json(
        { error: "School asset not found." },
        { status: 404 }
      );
    }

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

    const parsedQuantity = Number(quantity);

    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      return NextResponse.json(
        { error: "Quantity must be a positive whole number." },
        { status: 400 }
      );
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true },
    });

    if (!school) {
      return NextResponse.json(
        { error: "Selected school was not found." },
        { status: 404 }
      );
    }

    const asset = await prisma.schoolAsset.update({
      where: { id },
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
            schoolCode: true,
          },
        },
      },
    });

    return NextResponse.json(asset);
  } catch (error) {
    console.error("PUT school asset error:", error);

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
      { error: "Unable to update school asset." },
      { status: 500 }
    );
  }
}
