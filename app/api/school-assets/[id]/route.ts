import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

type RouteContext = { params: Promise<{ id: string }> };
const clean = (value: unknown, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const access = await authorizeApi("school_assets.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await params;
    const asset = await prisma.schoolAsset.findUnique({
      where: { id },
      include: { school: { select: { id: true, name: true, schoolCode: true, lgaId: true } } },
    });
    if (!asset) return NextResponse.json({ error: "School asset not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, asset.school.lgaId)) {
      return NextResponse.json({ error: "You cannot access assets outside your assigned LGA." }, { status: 403 });
    }
    return NextResponse.json(asset, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET school asset details error:", error);
    return NextResponse.json({ error: "Unable to retrieve school asset details." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await params;
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "A valid school asset update is required." }, { status: 400 });
    }
    const assetCode = clean(body.assetCode, 80);
    const assetName = clean(body.assetName, 200);
    const category = clean(body.category, 100);
    const schoolId = clean(body.schoolId, 80);
    const quantity = Number(body.quantity);
    if (!assetCode || !assetName || !category || !schoolId) {
      return NextResponse.json({ error: "Asset code, name, category and school are required." }, { status: 400 });
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) {
      return NextResponse.json({ error: "Quantity must be a positive whole number." }, { status: 400 });
    }
    const costText = body.acquisitionCost === "" || body.acquisitionCost == null ? null : String(body.acquisitionCost).trim();
    if (costText !== null && (!/^\d+(\.\d{1,2})?$/.test(costText) || !Number.isFinite(Number(costText)))) {
      return NextResponse.json({ error: "Acquisition cost must be a non-negative amount with no more than two decimal places." }, { status: 400 });
    }
    const acquisitionDate = body.acquisitionDate ? new Date(String(body.acquisitionDate)) : null;
    if (acquisitionDate && Number.isNaN(acquisitionDate.getTime())) {
      return NextResponse.json({ error: "Acquisition date is invalid." }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.$queryRaw<Array<{ id: string; lgaId: string }>>`
        SELECT a."id", s."lgaId"
        FROM "SchoolAsset" a JOIN "School" s ON s."id" = a."schoolId"
        WHERE a."id" = ${id}
        FOR UPDATE OF a
      `;
      if (!existing[0]) throw new Error("NOT_FOUND");
      if (!canAccessLga(access.user.role, access.user.lgaId, existing[0].lgaId)) throw new Error("FORBIDDEN");
      const targetSchool = await tx.school.findUnique({ where: { id: schoolId }, select: { id: true, lgaId: true } });
      if (!targetSchool) throw new Error("SCHOOL_NOT_FOUND");
      if (!canAccessLga(access.user.role, access.user.lgaId, targetSchool.lgaId)) throw new Error("TARGET_LGA_FORBIDDEN");
      const asset = await tx.schoolAsset.update({
        where: { id },
        data: {
          assetCode, assetName, category,
          description: clean(body.description, 3000) || null,
          schoolId, quantity,
          acquisitionCost: costText === null ? null : new Prisma.Decimal(costText),
          acquisitionDate,
          condition: clean(body.condition, 40) || "GOOD",
          status: clean(body.status, 40) || "ACTIVE",
          location: clean(body.location, 200) || null,
          serialNumber: clean(body.serialNumber, 120) || null,
          supplier: clean(body.supplier, 200) || null,
          remarks: clean(body.remarks, 3000) || null,
        },
        include: { school: { select: { id: true, name: true, schoolCode: true, lgaId: true } } },
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id,
          action: "SCHOOL_ASSET_UPDATED",
          entity: "SchoolAsset",
          entityId: id,
          details: { changedFields: ["assetCode", "assetName", "category", "schoolId", "quantity", "acquisitionCost", "acquisitionDate", "condition", "status"] },
        },
      });
      return asset;
    });
    return NextResponse.json(updated);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "NOT_FOUND") return NextResponse.json({ error: "School asset not found." }, { status: 404 });
    if (message === "FORBIDDEN" || message === "TARGET_LGA_FORBIDDEN") return NextResponse.json({ error: "You cannot manage assets outside your assigned LGA." }, { status: 403 });
    if (message === "SCHOOL_NOT_FOUND") return NextResponse.json({ error: "Selected school was not found." }, { status: 404 });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "This asset code is already registered." }, { status: 409 });
    }
    console.error("PUT school asset error:", error);
    return NextResponse.json({ error: "Unable to update school asset." }, { status: 500 });
  }
}
