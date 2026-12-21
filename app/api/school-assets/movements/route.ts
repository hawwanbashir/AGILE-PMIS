import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessSchoolLga, schoolLgaFilter } from "@/lib/lga-authorization";

const clean = (value: unknown, max = 500) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function GET() {
  const access = await authorizeApi("school_assets.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const movements = await prisma.schoolAssetMovement.findMany({
      where: {
        OR: [
          { fromSchool: { ...schoolLgaFilter(access.user) } },
          { toSchool: { ...schoolLgaFilter(access.user) } },
        ],
      },
      include: {
        asset: { select: { id: true, assetCode: true, assetName: true, category: true } },
        fromSchool: { select: { id: true, name: true, lga: { select: { name: true } } } },
        toSchool: { select: { id: true, name: true, lga: { select: { name: true } } } },
        movedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { movedAt: "desc" },
      take: 500,
    });
    return NextResponse.json(movements);
  } catch (error) {
    console.error("GET school asset movements error:", error);
    return NextResponse.json({ error: "Unable to retrieve asset movement history." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid movement payload." }, { status: 400 });
    }

    const assetId = clean(body.assetId, 80);
    const toSchoolId = clean(body.toSchoolId, 80);
    const toLocation = clean(body.toLocation, 200) || null;
    const reason = clean(body.reason, 1000);
    if (!assetId || !toSchoolId || !reason) {
      return NextResponse.json({ error: "Asset, receiving school and movement reason are required." }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const asset = await tx.schoolAsset.findUnique({
        where: { id: assetId },
        include: { school: { select: { id: true, lgaId: true } } },
      });
      if (!asset) return { error: "Asset was not found.", status: 404 as const };

      const targetSchool = await tx.school.findUnique({
        where: { id: toSchoolId },
        select: { id: true, lgaId: true },
      });
      if (!targetSchool) return { error: "Receiving school was not found.", status: 404 as const };
      if (!canAccessSchoolLga(access.user, asset.school) || !canAccessSchoolLga(access.user, targetSchool)) {
        return { error: "You cannot move assets into or out of a school outside your assigned LGA.", status: 403 as const };
      }
      if (asset.schoolId === targetSchool.id) {
        return { error: "The receiving school must be different from the current school. Use the location field for an internal relocation.", status: 400 as const };
      }
      if (asset.status === "RETIRED" || asset.status === "DISPOSED") {
        return { error: "Retired or disposed assets cannot be transferred.", status: 409 as const };
      }

      const movement = await tx.schoolAssetMovement.create({
        data: {
          assetId: asset.id,
          fromSchoolId: asset.schoolId,
          toSchoolId: targetSchool.id,
          fromLocation: asset.location,
          toLocation,
          reason,
          movedById: access.user.id,
        },
        include: {
          asset: { select: { id: true, assetCode: true, assetName: true } },
          fromSchool: { select: { id: true, name: true } },
          toSchool: { select: { id: true, name: true } },
          movedBy: { select: { id: true, fullName: true } },
        },
      });

      await tx.schoolAsset.update({
        where: { id: asset.id },
        data: { schoolId: targetSchool.id, location: toLocation },
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id,
          action: "SCHOOL_ASSET_TRANSFERRED",
          entity: "SchoolAsset",
          entityId: asset.id,
          details: {
            movementId: movement.id,
            assetCode: asset.assetCode,
            fromSchoolId: asset.schoolId,
            toSchoolId: targetSchool.id,
            reason,
          },
        },
      });
      return { movement };
    });

    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result.movement, { status: 201 });
  } catch (error) {
    console.error("POST school asset movement error:", error);
    return NextResponse.json({ error: "Unable to record asset transfer." }, { status: 500 });
  }
}
