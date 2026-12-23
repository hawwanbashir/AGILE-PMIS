import { NextRequest, NextResponse } from "next/server";
import { AssetInspectionCondition, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessSchoolLga, schoolLgaFilter } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";

const clean = (v: unknown, max = 1000) => typeof v === "string" ? v.trim().slice(0, max) : "";
const conditions = Object.values(AssetInspectionCondition);

export async function GET() {
  const access = await authorizeApi("school_assets.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const records = await prisma.schoolAssetConditionInspection.findMany({
      where: { asset: { school: { ...schoolLgaFilter(access.user) } } },
      include: {
        asset: { select: { id: true, assetCode: true, assetName: true, school: { select: { id: true, name: true, lga: { select: { name: true } } } } } },
        inspectedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { inspectionDate: "desc" },
      take: 500,
    });
    return NextResponse.json(records, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET asset condition inspections error:", error);
    return NextResponse.json({ error: "Unable to retrieve asset inspections." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: NextRequest) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let payload: unknown;
    try { payload = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } }); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return NextResponse.json({ error: "Invalid inspection payload." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const body = payload as Record<string, unknown>;
    const assetId = clean(body.assetId, 80);
    const condition = clean(body.condition, 20);
    const findings = clean(body.findings);
    const locationChecked = clean(body.locationChecked, 200) || null;
    const recommendedAction = clean(body.recommendedAction) || null;
    const functional = body.functional;
    const estimatedRepairCost = body.estimatedRepairCost === "" || body.estimatedRepairCost == null ? null : Number(body.estimatedRepairCost);
    const inspectionDate = body.inspectionDate ? parseStrictDate(body.inspectionDate) : new Date();
    const nextInspectionDate = body.nextInspectionDate ? parseStrictDate(body.nextInspectionDate) : null;

    if (!assetId || !conditions.includes(condition as AssetInspectionCondition) || typeof functional !== "boolean" || findings.length < 5) {
      return NextResponse.json({ error: "Asset, valid condition, functional status and findings of at least 5 characters are required." }, { status: 400 });
    }
    if (!inspectionDate || (body.nextInspectionDate && !nextInspectionDate)) {
      return NextResponse.json({ error: "Inspection dates are invalid." }, { status: 400 });
    }
    if (estimatedRepairCost !== null && (!Number.isFinite(estimatedRepairCost) || estimatedRepairCost < 0 || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(String(body.estimatedRepairCost).trim()))) {
      return NextResponse.json({ error: "Estimated repair cost must be a valid non-negative amount." }, { status: 400 });
    }
    if (nextInspectionDate && nextInspectionDate < inspectionDate) return NextResponse.json({ error: "Next inspection date cannot be before the inspection date." }, { status: 400 });

    const result = await prisma.$transaction(async (tx) => {
      const asset = await tx.schoolAsset.findUnique({ where: { id: assetId }, include: { school: { select: { id: true, lgaId: true } } } });
      if (!asset) return { error: "Asset was not found.", status: 404 as const };
      if (!canAccessSchoolLga(access.user, asset.school)) return { error: "You cannot inspect assets outside your assigned LGA.", status: 403 as const };
      if (["RETIRED", "DISPOSED"].includes(asset.status)) return { error: "Retired or disposed assets cannot receive routine condition inspections.", status: 409 as const };

      const inspection = await tx.schoolAssetConditionInspection.create({
        data: {
          assetId, condition: condition as AssetInspectionCondition, functional,
          inspectionDate, locationChecked, findings, recommendedAction,
          estimatedRepairCost: estimatedRepairCost === null ? null : new Prisma.Decimal(estimatedRepairCost),
          nextInspectionDate, inspectedById: access.user.id,
        },
        include: { asset: { select: { assetCode: true, assetName: true } }, inspectedBy: { select: { fullName: true } } },
      });
      await tx.schoolAsset.update({ where: { id: assetId }, data: { condition } });
      await tx.auditLog.create({
        data: { userId: access.user.id, action: "SCHOOL_ASSET_CONDITION_INSPECTED", entity: "SchoolAsset", entityId: assetId, details: { inspectionId: inspection.id, condition, functional, estimatedRepairCost } },
      });
      return { inspection };
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json(result.inspection, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("POST asset condition inspection error:", error);
    return NextResponse.json({ error: "Unable to record asset condition inspection." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
