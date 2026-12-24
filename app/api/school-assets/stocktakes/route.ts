import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga, isStateWideRole } from "@/lib/lga-authorization";

const clean = (v: unknown, max = 500) => typeof v === "string" ? v.trim().slice(0, max) : "";

export async function GET(request: NextRequest) {
  const access = await authorizeApi("school_assets.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  try {
    const stocktakes = await prisma.schoolAssetStocktake.findMany({
      where: {
        ...(id ? { id } : {}),
        ...(isStateWideRole(access.user.role) ? {} : { lgaId: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" }),
      },
      include: {
        lga: { select: { id: true, name: true } },
        createdBy: { select: { id: true, fullName: true } },
        reviewedBy: { select: { id: true, fullName: true } },
        lines: { include: { asset: { select: { id: true, assetCode: true, assetName: true, category: true, quantity: true, school: { select: { id: true, name: true, lgaId: true } } } } }, orderBy: { asset: { assetCode: "asc" } } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    const visible = stocktakes.filter(s => canAccessLga(access.user.role, access.user.lgaId, s.lgaId));
    return NextResponse.json(id ? visible[0] ?? null : visible, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET asset stocktakes error:", error);
    return NextResponse.json({ error: "Unable to retrieve asset stocktakes." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: NextRequest) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let payload: unknown;
    try { payload = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } }); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return NextResponse.json({ error: "Invalid stocktake payload." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const body = payload as Record<string, unknown>;
    const lgaId = clean(body.lgaId, 80), title = clean(body.title, 180);
    if (!lgaId || !title) return NextResponse.json({ error: "A title and LGA are required." }, { status: 400 });
    if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) return NextResponse.json({ error: "You cannot create a stocktake outside your assigned LGA." }, { status: 403 });
    const lga = await prisma.lga.findUnique({ where: { id: lgaId }, select: { id: true } });
    if (!lga) return NextResponse.json({ error: "Selected LGA was not found." }, { status: 404 });
    const assets = await prisma.schoolAsset.findMany({ where: { school: { lgaId } }, select: { id: true, quantity: true } });
    if (!assets.length) return NextResponse.json({ error: "No registered school assets were found in this LGA." }, { status: 409 });
    const reference = "STK-" + Date.now().toString(36).toUpperCase();
    const stocktake = await prisma.$transaction(async tx => {
      const created = await tx.schoolAssetStocktake.create({
      data: {
        reference, title, lgaId, notes: clean(body.notes, 2000) || null, createdById: access.user.id,
        status: "IN_PROGRESS",
        lines: { create: assets.map(asset => ({ assetId: asset.id, expectedQuantity: asset.quantity })) },
      },
      include: { lga: { select: { id: true, name: true } }, lines: true },
      });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "SCHOOL_ASSET_STOCKTAKE_CREATED", entity: "SchoolAssetStocktake", entityId: created.id, details: { reference, lgaId, assetLines: assets.length } } });
      return created;
    });
    return NextResponse.json(stocktake, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("POST asset stocktake error:", error);
    return NextResponse.json({ error: "Unable to create asset stocktake." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export async function PATCH(request: NextRequest) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let payload: unknown;
    try { payload = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } }); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return NextResponse.json({ error: "Invalid stocktake action." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const body = payload as Record<string, unknown>;
    const stocktakeId = clean(body.stocktakeId, 80), action = clean(body.action, 30);
    if (!stocktakeId) return NextResponse.json({ error: "Stocktake ID is required." }, { status: 400 });
    const result = await prisma.$transaction(async tx => {
      const stocktake = await tx.schoolAssetStocktake.findUnique({ where: { id: stocktakeId } });
      if (!stocktake) return { error: "Stocktake not found.", status: 404 as const };
      if (!canAccessLga(access.user.role, access.user.lgaId, stocktake.lgaId)) return { error: "You cannot access this LGA stocktake.", status: 403 as const };
      if (action === "COUNT_LINE") {
        if (stocktake.status !== "IN_PROGRESS") return { error: "Only an in-progress stocktake can be counted.", status: 409 as const };
        const lineId = clean(body.lineId, 80), counted = Number(body.countedQuantity);
        if (!lineId || !Number.isInteger(counted) || counted < 0) return { error: "A line ID and non-negative whole-number count are required.", status: 400 as const };
        const line = await tx.schoolAssetStocktakeLine.findFirst({ where: { id: lineId, stocktakeId } });
        if (!line) return { error: "Stocktake line not found.", status: 404 as const };
        await tx.schoolAssetStocktakeLine.update({ where: { id: lineId }, data: { countedQuantity: counted, variance: counted - line.expectedQuantity, conditionNote: clean(body.conditionNote, 1000) || null, evidenceReference: clean(body.evidenceReference, 500) || null, countedById: access.user.id, countedAt: new Date() } });
      } else if (action === "SUBMIT") {
        if (stocktake.status !== "IN_PROGRESS") return { error: "Only an in-progress stocktake can be submitted.", status: 409 as const };
        const remaining = await tx.schoolAssetStocktakeLine.count({ where: { stocktakeId, countedQuantity: null } });
        if (remaining) return { error: remaining + " asset lines still need a physical count.", status: 409 as const };
        await tx.schoolAssetStocktake.update({ where: { id: stocktakeId }, data: { status: "SUBMITTED", submittedAt: new Date() } });
      } else if (action === "APPROVE" || action === "REJECT") {
        if (access.user.role !== "SUPER_ADMIN" && access.user.role !== "STATE_COORDINATOR") return { error: "Only a state-level authorized reviewer can approve or reject a stocktake.", status: 403 as const };
        if (stocktake.status !== "SUBMITTED") return { error: "Only a submitted stocktake can be reviewed.", status: 409 as const };
        if (stocktake.createdById === access.user.id) return { error: "The stocktake creator cannot review their own stocktake.", status: 403 as const };
        await tx.schoolAssetStocktake.update({ where: { id: stocktakeId }, data: { status: action === "APPROVE" ? "APPROVED" : "REJECTED", reviewedById: access.user.id, reviewedAt: new Date(), reviewNote: clean(body.reviewNote, 2000) || null } });
      } else return { error: "Unsupported stocktake action.", status: 400 as const };
      await tx.auditLog.create({ data: { userId: access.user.id, action: "SCHOOL_ASSET_STOCKTAKE_" + action, entity: "SchoolAssetStocktake", entityId: stocktakeId, details: { action } } });
      return { ok: true as const };
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("PATCH asset stocktake error:", error);
    return NextResponse.json({ error: "Unable to update asset stocktake." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
