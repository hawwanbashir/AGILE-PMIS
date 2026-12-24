import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga, isStateWideRole } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";
import { parseMoneyCents, formatMoneyCents } from "@/lib/money-validation";

const value = (input: unknown, limit = 500) =>
  typeof input === "string" ? input.trim().slice(0, limit) : "";
const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? body as Record<string, unknown> : null;
  } catch { return null; }
}

export async function GET(request: Request) {
  const access = await authorizeApi("procurement.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  try {
    const params = new URL(request.url).searchParams;
    const requisitionId = params.get("requisitionId");
    const requestedLga = params.get("lgaId");
    if (requestedLga && !canAccessLga(access.user.role, access.user.lgaId, requestedLga)) {
      return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
    }
    const scope = requestedLga || (isStateWideRole(access.user.role) ? null : access.user.lgaId || "__NONE__");
    const quotations = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT q.*, s."name" AS "supplierName", r."lgaId"
      FROM "ProcurementQuotation" q
      JOIN "Supplier" s ON s."id" = q."supplierId"
      JOIN "ProcurementRequisition" r ON r."id" = q."requisitionId"
      WHERE (${scope}::text IS NULL OR r."lgaId" = ${scope})
        AND (${requisitionId}::text IS NULL OR q."requisitionId" = ${requisitionId})
      ORDER BY q."createdAt" DESC
      LIMIT 1000
    `;
    return NextResponse.json({ quotations }, { headers: noStore });
  } catch {
    console.error("Procurement quotation retrieval failed.");
    return NextResponse.json({ error: "Unable to retrieve quotations." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("procurement.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "Request body must be a valid JSON object." }, { status: 400, headers: noStore });

  const requisitionId = value(body.requisitionId, 80);
  const supplierId = value(body.supplierId, 80);
  const reference = value(body.quotationReference, 100);
  const amountCents = parseMoneyCents(body.quotedAmount);
  const validUntil = body.validUntil ? parseStrictDate(body.validUntil) : null;
  if (!requisitionId || !supplierId || !reference || amountCents === null ||
      amountCents <= 0n || (body.validUntil && !validUntil)) {
    return NextResponse.json({
      error: "Requisition, supplier, quotation reference and positive amount are required.",
    }, { status: 400, headers: noStore });
  }

  const id = randomUUID();
  try {
    const quotation = await prisma.$transaction(async transaction => {
      const requisitions = await transaction.$queryRaw<Array<{lgaId:string;status:string}>>`
        SELECT "lgaId", "status" FROM "ProcurementRequisition"
        WHERE "id" = ${requisitionId} FOR UPDATE
      `;
      if (!requisitions[0]) throw new Error("NOT_FOUND");
      if (!canAccessLga(access.user.role, access.user.lgaId, requisitions[0].lgaId)) throw new Error("FORBIDDEN");
      if (requisitions[0].status !== "APPROVED") throw new Error("REQUISITION_NOT_APPROVED");
      const suppliers = await transaction.$queryRaw<Array<{id:string}>>`
        SELECT "id" FROM "Supplier" WHERE "id" = ${supplierId} AND "active" = TRUE
      `;
      if (!suppliers[0]) throw new Error("SUPPLIER_NOT_ACTIVE");

      const inserted = await transaction.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "ProcurementQuotation"
          ("id", "requisitionId", "supplierId", "quotationReference", "quotedAmount",
           "validUntil", "createdAt", "updatedAt")
        VALUES
          (${id}, ${requisitionId}, ${supplierId}, ${reference},
           ${formatMoneyCents(amountCents)}, ${validUntil}, NOW(), NOW())
        RETURNING *
      `;
      await transaction.auditLog.create({
        data: {
          userId: access.user.id,
          action: "PROCUREMENT_QUOTATION_CREATED",
          entity: "ProcurementQuotation",
          entityId: id,
          details: { requisitionId, supplierId, amount: formatMoneyCents(amountCents) },
        },
      });
      return inserted[0];
    });
    return NextResponse.json({ quotation }, { status: 201, headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const code = typeof error === "object" && error !== null && "code" in error
      ? String((error as {code?:unknown}).code) : "";
    const statuses: Record<string, number> = {
      NOT_FOUND: 404, FORBIDDEN: 403, REQUISITION_NOT_APPROVED: 409, SUPPLIER_NOT_ACTIVE: 400,
    };
    const errors: Record<string, string> = {
      NOT_FOUND: "Requisition not found.",
      FORBIDDEN: "LGA access denied.",
      REQUISITION_NOT_APPROVED: "Quotations require an approved requisition.",
      SUPPLIER_NOT_ACTIVE: "Supplier is missing or inactive.",
    };
    console.error("Procurement quotation creation failed.");
    return NextResponse.json({
      error: errors[message] || (code === "P2002"
        ? "A quotation with this reference already exists."
        : "Unable to create quotation."),
    }, { status: statuses[message] || (code === "P2002" ? 409 : 500), headers: noStore });
  }
}

export async function PATCH(request: Request) {
  const access = await authorizeApi("procurement.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "Request body must be a valid JSON object." }, { status: 400, headers: noStore });

  const id = value(body.id, 80);
  const evaluated = body.evaluated === true;
  const selected = body.selected === true;
  const score = body.technicalScore === null || body.technicalScore === undefined || body.technicalScore === ""
    ? null : typeof body.technicalScore === "number" || typeof body.technicalScore === "string"
      ? Number(body.technicalScore) : Number.NaN;
  const note = value(body.evaluationNote, 1500) || null;
  if (
    !id ||
    (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) ||
    (selected && !evaluated) ||
    (evaluated && (score === null || !note || note.length < 10))
  ) {
    return NextResponse.json({
      error: "A completed evaluation requires a score from 0 to 100 and a documented evaluation note of at least 10 characters.",
    }, { status: 400, headers: noStore });
  }
  if (!["SUPER_ADMIN", "STATE_COORDINATOR", "PROCUREMENT_OFFICER"].includes(access.user.role)) {
    return NextResponse.json({ error: "Procurement evaluation access required." }, { status: 403, headers: noStore });
  }

  try {
    const quotation = await prisma.$transaction(async transaction => {
      const rows = await transaction.$queryRaw<Array<{id:string;requisitionId:string;lgaId:string;status:string}>>`
        SELECT q."id", q."requisitionId", r."lgaId", r."status"
        FROM "ProcurementQuotation" q
        JOIN "ProcurementRequisition" r ON r."id" = q."requisitionId"
        WHERE q."id" = ${id}
        FOR UPDATE OF q, r
      `;
      if (!rows[0]) throw new Error("NOT_FOUND");
      if (!canAccessLga(access.user.role, access.user.lgaId, rows[0].lgaId)) throw new Error("FORBIDDEN");
      if (rows[0].status !== "APPROVED") throw new Error("REQUISITION_NOT_APPROVED");

      if (selected) {
        await transaction.$executeRaw`
          UPDATE "ProcurementQuotation" SET "selected" = FALSE, "updatedAt" = NOW()
          WHERE "requisitionId" = ${rows[0].requisitionId}
        `;
      }
      const updated = await transaction.$queryRaw<Array<Record<string, unknown>>>`
        UPDATE "ProcurementQuotation"
        SET "evaluated" = ${evaluated}, "selected" = ${selected},
            "technicalScore" = ${score}, "evaluationNote" = ${note}, "updatedAt" = NOW()
        WHERE "id" = ${id} RETURNING *
      `;
      await transaction.auditLog.create({
        data: {
          userId: access.user.id,
          action: "PROCUREMENT_QUOTATION_EVALUATED",
          entity: "ProcurementQuotation",
          entityId: id,
          details: { evaluated, selected, score, evaluationNote: note },
        },
      });
      return updated[0];
    });
    return NextResponse.json({ quotation }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status = message === "NOT_FOUND" ? 404 :
      message === "FORBIDDEN" ? 403 :
      message === "REQUISITION_NOT_APPROVED" ? 409 : 500;
    const errors: Record<string, string> = {
      NOT_FOUND: "Quotation not found.",
      FORBIDDEN: "LGA access denied.",
      REQUISITION_NOT_APPROVED: "Requisition is not approved.",
    };
    console.error("Procurement quotation evaluation failed.");
    return NextResponse.json({ error: errors[message] || "Unable to evaluate quotation." }, { status, headers: noStore });
  }
}
