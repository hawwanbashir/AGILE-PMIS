import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { schoolLgaFilter } from "@/lib/lga-authorization";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await context.params;
    const body = await request.json();
    const decision = typeof body?.decision === "string" ? body.decision.trim().toUpperCase() : "";
    const reviewNote = typeof body?.reviewNote === "string" ? body.reviewNote.trim().slice(0, 1000) : "";
    if (!["APPROVE", "REJECT"].includes(decision) || reviewNote.length < 3) {
      return NextResponse.json({ error: "A valid decision and review note of at least 3 characters are required." }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const item = await tx.schoolAssetDisposalRequest.findUnique({
        where: { id },
        include: { asset: { include: { school: { select: { id: true, lgaId: true } } } } },
      });
      if (!item) return { error: "Lifecycle request was not found.", status: 404 as const };
      const scope = schoolLgaFilter(access.user);
      if (scope.lgaId && item.asset.school.lgaId !== scope.lgaId) return { error: "You cannot review requests outside your assigned LGA.", status: 403 as const };
      if (item.status !== "SUBMITTED") return { error: "This request has already been reviewed.", status: 409 as const };
      if (item.requestedById === access.user.id) return { error: "The requester cannot approve or reject their own asset lifecycle request.", status: 403 as const };

      if (decision === "APPROVE") {
        if (item.requestType === "RETIRE" && ["RETIRED", "DISPOSED"].includes(item.asset.status)) return { error: "The asset is already retired or disposed.", status: 409 as const };
        if (item.requestType === "DISPOSE" && item.asset.status !== "RETIRED") return { error: "Only a retired asset can be disposed.", status: 409 as const };
      }

      const updated = await tx.schoolAssetDisposalRequest.update({
        where: { id },
        data: { status: decision === "APPROVE" ? "APPROVED" : "REJECTED", reviewedById: access.user.id, reviewedAt: new Date(), reviewNote },
      });
      if (decision === "APPROVE") {
        await tx.schoolAsset.update({
          where: { id: item.assetId },
          data: { status: item.requestType === "RETIRE" ? "RETIRED" : "DISPOSED" },
        });
      }
      await tx.auditLog.create({
        data: { userId: access.user.id, action: decision === "APPROVE" ? "SCHOOL_ASSET_LIFECYCLE_APPROVED" : "SCHOOL_ASSET_LIFECYCLE_REJECTED", entity: "SchoolAsset", entityId: item.assetId, details: { requestId: item.id, requestType: item.requestType, reviewNote } },
      });
      return { updated };
    });

    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result.updated);
  } catch (error) {
    console.error("Review asset lifecycle request error:", error);
    return NextResponse.json({ error: "Unable to review asset lifecycle request." }, { status: 500 });
  }
}
