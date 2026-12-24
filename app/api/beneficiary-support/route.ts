import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";
import { formatMoneyCents, parseMoneyCents } from "@/lib/money-validation";

const clean = (v: unknown, max = 500) => typeof v === "string" ? v.trim().slice(0, max) : "";

export async function GET(request: Request) {
  const access = await authorizeApi("beneficiaries.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const url = new URL(request.url);
  const status = clean(url.searchParams.get("status"), 30);
  const supportType = clean(url.searchParams.get("supportType"), 40);
  try {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT s."id",s."beneficiaryId",s."supportType",s."description",s."amount",s."quantity",
        s."distributionDate",s."referenceNumber",s."status",s."createdAt",
        b."beneficiaryCode",b."firstName",b."lastName",b."lgaId"
      FROM "BeneficiarySupport" s JOIN "Beneficiary" b ON b."id"=s."beneficiaryId"
      WHERE (${isStateWideRole(access.user.role) ? null : access.user.lgaId}::text IS NULL
        OR b."lgaId"=${isStateWideRole(access.user.role) ? null : access.user.lgaId})
        AND (${status || null}::text IS NULL OR s."status"=${status || null})
        AND (${supportType || null}::text IS NULL OR s."supportType"=${supportType || null})
      ORDER BY s."createdAt" DESC LIMIT 500
    `;
    return NextResponse.json({ supportRecords: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Beneficiary support GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve beneficiary support records." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("beneficiaries.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "A valid support record is required." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const beneficiaryId = clean(body.beneficiaryId, 80);
  const supportType = clean(body.supportType, 40).toUpperCase();
  const description = clean(body.description, 1000) || null;
  const referenceNumber = clean(body.referenceNumber, 100) || null;
  const amountInput = body.amount === "" || body.amount == null ? null : body.amount;
  const amountCents = amountInput === null ? null : parseMoneyCents(amountInput);
  const quantity = body.quantity === "" || body.quantity == null ? null : Number(body.quantity);
  const distributionDateInput = clean(body.distributionDate, 40);
  const distributionDate = distributionDateInput ? parseStrictDate(distributionDateInput) : null;

  if (!beneficiaryId || !["CASH", "IN_KIND"].includes(supportType)) {
    return NextResponse.json({ error: "Beneficiary and support type CASH or IN_KIND are required." }, { status: 400 });
  }
  if (amountInput !== null && (amountCents === null || amountCents < 0n)) {
    return NextResponse.json({ error: "Amount must be a non-negative value with at most two decimal places." }, { status: 400 });
  }
  if (quantity !== null && (!Number.isSafeInteger(quantity) || quantity < 1)) {
    return NextResponse.json({ error: "Quantity must be a positive whole number." }, { status: 400 });
  }
  if (distributionDateInput && !distributionDate) {
    return NextResponse.json({ error: "Distribution date must be a valid calendar date." }, { status: 400 });
  }
  if (supportType === "CASH" && (amountCents === null || amountCents <= 0n)) {
    return NextResponse.json({ error: "Cash support requires an amount greater than zero." }, { status: 400 });
  }
  if (supportType === "IN_KIND" && (quantity === null || quantity < 1)) {
    return NextResponse.json({ error: "In-kind support requires a positive quantity." }, { status: 400 });
  }

  const id = randomUUID();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const beneficiary = await tx.$queryRaw<Array<{ id: string; lgaId: string; registrationStatus: string }>>`
        SELECT "id","lgaId","registrationStatus" FROM "Beneficiary" WHERE "id"=${beneficiaryId} FOR UPDATE
      `;
      if (!beneficiary[0]) throw new Error("NOT_FOUND");
      if (!isStateWideRole(access.user.role) && beneficiary[0].lgaId !== access.user.lgaId) throw new Error("FORBIDDEN");
      if (beneficiary[0].registrationStatus !== "VERIFIED") throw new Error("NOT_VERIFIED");
      const rows = await tx.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "BeneficiarySupport"
          ("id","beneficiaryId","supportType","description","amount","quantity","distributionDate",
           "referenceNumber","status","recordedById","createdAt","updatedAt")
        VALUES (${id},${beneficiaryId},${supportType},${description},
          ${amountCents === null ? null : formatMoneyCents(amountCents)}::numeric,
          ${quantity},${distributionDate},${referenceNumber},'PENDING',${access.user.id},NOW(),NOW())
        RETURNING "id","beneficiaryId","supportType","amount","quantity","status","createdAt"
      `;
      await tx.auditLog.create({
        data: {
          userId: access.user.id, action: "BENEFICIARY_SUPPORT_RECORDED",
          entity: "BeneficiarySupport", entityId: id,
          details: { beneficiaryId, supportType, amount: amountCents === null ? null : formatMoneyCents(amountCents), quantity },
        },
      });
      return rows[0];
    });
    return NextResponse.json({ supportRecord: result }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") return NextResponse.json({ error: "Beneficiary not found." }, { status: 404 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "You cannot record support outside your assigned LGA." }, { status: 403 });
    if (error instanceof Error && error.message === "NOT_VERIFIED") return NextResponse.json({ error: "Only verified beneficiaries can receive support." }, { status: 409 });
    console.error("Beneficiary support POST error:", error);
    return NextResponse.json({ error: "Unable to record beneficiary support." }, { status: 500 });
  }
}
