import { authorizeApi } from "@/lib/api-authorization";

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { canAccessSchoolLga, schoolLgaFilter } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";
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

    return NextResponse.json(assets, { headers: { "Cache-Control": "no-store" } });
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
    let payload: unknown;
    try { payload = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } }); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return NextResponse.json({ error: "Invalid asset payload." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const body = payload as Record<string, unknown>;
    const text = (value: unknown, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";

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

    const cleanAssetCode = text(assetCode, 80);
    const cleanAssetName = text(assetName, 200);
    const cleanCategory = text(category, 100);
    const cleanSchoolId = text(schoolId, 80);
    if (!cleanAssetCode || !cleanAssetName || !cleanCategory || !cleanSchoolId) {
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

    const costText = acquisitionCost === "" || acquisitionCost == null ? null : String(acquisitionCost).trim();
    const costNumber = costText === null ? null : Number(costText);
    if (costText !== null && (costNumber === null || !Number.isFinite(costNumber) || costNumber < 0 || Math.abs(Math.round(costNumber * 100) - costNumber * 100) > 1e-7)) {
      return NextResponse.json({ error: "Acquisition cost must be a non-negative amount with no more than two decimal places." }, { status: 400 });
    }
    const parsedAcquisitionDate = acquisitionDate ? parseStrictDate(acquisitionDate) : null;
    if (acquisitionDate && !parsedAcquisitionDate) {
      return NextResponse.json({ error: "Acquisition date is invalid." }, { status: 400 });
    }

    const school = await prisma.school.findUnique({
      where: { id: cleanSchoolId },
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
        assetCode: cleanAssetCode,
        assetName: cleanAssetName,
        category: cleanCategory,
        description: text(description, 2000) || null,
        schoolId: cleanSchoolId,
        quantity: parsedQuantity,
        acquisitionCost: costText !== null ? new Prisma.Decimal(costText) : null,
        acquisitionDate: parsedAcquisitionDate,
        condition: text(condition, 40) || "GOOD",
        status: text(status, 40) || "ACTIVE",
        location: text(location, 200) || null,
        serialNumber: text(serialNumber, 120) || null,
        supplier: text(supplier, 200) || null,
        remarks: text(remarks, 2000) || null,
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

    return NextResponse.json(asset, { status: 201, headers: { "Cache-Control": "no-store" } });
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
