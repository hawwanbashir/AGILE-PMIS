import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";
import { isIndependentReviewer } from "@/lib/authorization";
import { parseStrictDate } from "@/lib/date-validation";

const clean = (v: unknown, max = 300) => typeof v === "string" ? v.trim().slice(0, max) : "";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await authorizeApi("beneficiaries.verify");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "A valid support action is required." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const action = clean(body.action, 30).toUpperCase();
  if (!["APPROVE", "REJECT", "DISTRIBUTE"].includes(action)) {
    return NextResponse.json({ error: "Action must be APPROVE, REJECT or DISTRIBUTE." }, { status: 400 });
  }
  const reason = clean(body.reason, 1000) || null;
  if (action === "REJECT" && !reason) {
    return NextResponse.json({ error: "A reason is required when rejecting support." }, { status: 400 });
  }
  const referenceNumber = clean(body.referenceNumber, 100) || null;
  const dateInput = body.distributionDate === undefined || body.distributionDate === null || body.distributionDate === ""
    ? null : clean(body.distributionDate, 40);
  const distributionDate = dateInput === null ? new Date() : parseStrictDate(dateInput);
  if (action === "DISTRIBUTE" && (!referenceNumber || !distributionDate)) {
    return NextResponse.json({ error: "A valid distribution reference and date are required." }, { status: 400 });
  }

  try {
    const { id } = await params;
    const updated = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; status: string; supportType: string; beneficiaryId: string; lgaId: string; recordedById: string }>>`
        SELECT s."id",s."status",s."supportType",s."beneficiaryId",b."lgaId",s."recordedById"
        FROM "BeneficiarySupport" s JOIN "Beneficiary" b ON b."id"=s."beneficiaryId"
        WHERE s."id"=${id} FOR UPDATE OF s
      `;
      const record = rows[0];
      if (!record) throw new Error("NOT_FOUND");
      if (!isStateWideRole(access.user.role) && record.lgaId !== access.user.lgaId) throw new Error("FORBIDDEN");
      if (access.user.role !== "SUPER_ADMIN" && !isIndependentReviewer(record.recordedById, access.user.id)) throw new Error("SELF_REVIEW");
      const next = action === "APPROVE" ? "APPROVED" : action === "REJECT" ? "REJECTED" : "DISTRIBUTED";
      if (record.status !== "PENDING" && !(record.status === "APPROVED" && action === "DISTRIBUTE")) {
        throw new Error("INVALID_STATE");
      }
      if (action === "DISTRIBUTE" && record.status !== "APPROVED") throw new Error("NOT_APPROVED");
      const result = await tx.$queryRaw<Array<Record<string, unknown>>>`
        UPDATE "BeneficiarySupport"
        SET "status"=${next},
            "referenceNumber"=CASE WHEN ${action}='DISTRIBUTE' THEN ${referenceNumber} ELSE "referenceNumber" END,
            "distributionDate"=CASE WHEN ${action}='DISTRIBUTE' THEN ${distributionDate} ELSE "distributionDate" END,
            "description"=CASE WHEN ${action}='REJECT' THEN CONCAT(COALESCE("description",''),CASE WHEN "description" IS NULL OR "description"='' THEN '' ELSE E'\\n' END,'Rejection reason: ',${reason}) ELSE "description" END,
            "updatedAt"=NOW()
        WHERE "id"=${id}
        RETURNING "id","beneficiaryId","supportType","amount","quantity","status","referenceNumber","distributionDate"
      `;
      await tx.auditLog.create({
        data: {
          userId: access.user.id, action: `BENEFICIARY_SUPPORT_${next}`,
          entity: "BeneficiarySupport", entityId: id,
          details: { action, next, reason: action === "REJECT" ? reason : undefined },
        },
      });
      return result[0];
    });
    return NextResponse.json({ supportRecord: updated });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") return NextResponse.json({ error: "Support record not found." }, { status: 404 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "You cannot manage support outside your assigned LGA." }, { status: 403 });
    if (error instanceof Error && error.message === "SELF_REVIEW") return NextResponse.json({ error: "The officer who recorded support cannot approve, reject or distribute that same record." }, { status: 403 });
    if (error instanceof Error && (error.message === "INVALID_STATE" || error.message === "NOT_APPROVED")) return NextResponse.json({ error: "This support record cannot make that status transition." }, { status: 409 });
    console.error("Beneficiary support PATCH error:", error);
    return NextResponse.json({ error: "Unable to update beneficiary support record." }, { status: 500 });
  }
}
