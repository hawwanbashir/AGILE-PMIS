import { NextRequest, NextResponse } from "next/server";
import { AssetDisposalRequestType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { schoolLgaFilter } from "@/lib/lga-authorization";

const clean = (value: unknown, max = 1000) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function GET() {
  const access = await authorizeApi("school_assets.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const requests = await prisma.schoolAssetDisposalRequest.findMany({
      where: { asset: { school: { ...schoolLgaFilter(access.user) } } },
      include: {
        asset: { select: { id: true, assetCode: true, assetName: true, status: true, school: { select: { id: true, name: true } } } },
        requestedBy: { select: { id: true, fullName: true } },
        reviewedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { requestedAt: "desc" },
      take: 500,
    });
    return NextResponse.json(requests);
  } catch (error) {
    console.error("GET asset retirement/disposal requests error:", error);
    return NextResponse.json({ error: "Unable to retrieve asset lifecycle requests." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    const assetId = clean(body.assetId, 80);
    const reason = clean(body.reason);
    const evidenceNote = clean(body.evidenceNote) || null;
    const requestType = clean(body.requestType, 20);
    if (!assetId || !reason || !["RETIRE", "DISPOSE"].includes(requestType)) {
      return NextResponse.json({ error: "Asset, valid request type and reason are required." }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const asset = await tx.schoolAsset.findUnique({
        where: { id: assetId },
        include: { school: { select: { id: true, lgaId: true } } },
      });
      if (!asset) return { error: "Asset was not found.", status: 404 as const };
      if (!schoolLgaFilter(access.user).schoolId && access.user.role !== "SUPER_ADMIN" && access.user.role !== "STATE_COORDINATOR") {
        // LGA-scoped users are checked against the asset's school below.
      }
      const lgaFilter = schoolLgaFilter(access.user);
      if (lgaFilter.lgaId && asset.school.lgaId !== lgaFilter.lgaId) return { error: "You cannot manage assets outside your assigned LGA.", status: 403 as const };
      if (requestType === "RETIRE" && ["RETIRED", "DISPOSED"].includes(asset.status)) return { error: "This asset is already retired or disposed.", status: 409 as const };
      if (requestType === "DISPOSE" && asset.status !== "RETIRED") return { error: "An asset must be formally retired before disposal can be requested.", status: 409 as const };
      const pending = await tx.schoolAssetDisposalRequest.findFirst({ where: { assetId, status: "SUBMITTED" } });
      if (pending) return { error: "A lifecycle request for this asset is already awaiting review.", status: 409 as const };

      const created = await tx.schoolAssetDisposalRequest.create({
        data: { assetId, requestType: requestType as AssetDisposalRequestType, reason, evidenceNote, requestedById: access.user.id },
        include: { asset: { select: { assetCode: true, assetName: true, school: { select: { name: true } } } }, requestedBy: { select: { fullName: true } } },
      });
      await tx.auditLog.create({
        data: { userId: access.user.id, action: "SCHOOL_ASSET_LIFECYCLE_REQUESTED", entity: "SchoolAsset", entityId: assetId, details: { requestId: created.id, requestType, reason } },
      });
      return { created };
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result.created, { status: 201 });
  } catch (error) {
    console.error("POST asset lifecycle request error:", error);
    return NextResponse.json({ error: "Unable to submit asset lifecycle request." }, { status: 500 });
  }
}
