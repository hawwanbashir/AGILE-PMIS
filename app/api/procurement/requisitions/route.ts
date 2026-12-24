import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga, isStateWideRole } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";
import { parseMoneyCents, formatMoneyCents } from "@/lib/money-validation";
import { canReviewProcurementRequisition } from "@/lib/procurement-validation";

const textValue = (value: unknown, max = 500) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? body as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const access = await authorizeApi("procurement.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });

  try {
    const lgaId = new URL(request.url).searchParams.get("lgaId");
    if (lgaId && !canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
      return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
    }
    const scope = lgaId || (!isStateWideRole(access.user.role) ? access.user.lgaId || "__NONE__" : null);
    const requisitions = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT r.*, l."name" AS "lgaName"
      FROM "ProcurementRequisition" r
      LEFT JOIN "Lga" l ON l."id" = r."lgaId"
      WHERE (${scope}::text IS NULL OR r."lgaId" = ${scope})
      ORDER BY r."createdAt" DESC
      LIMIT 1000
    `;
    return NextResponse.json({ requisitions }, { headers: noStore });
  } catch {
    console.error("Procurement requisition retrieval failed.");
    return NextResponse.json({ error: "Unable to retrieve requisitions." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("procurement.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "Request body must be a valid JSON object." }, { status: 400, headers: noStore });

  const number = textValue(body.requisitionNumber, 60);
  const lgaId = textValue(body.lgaId, 80);
  const title = textValue(body.title, 200);
  const specification = textValue(body.specification, 3000);
  const quantity = typeof body.quantity === "number" || typeof body.quantity === "string"
    ? Number(body.quantity) : Number.NaN;
  const amountCents = parseMoneyCents(body.estimatedAmount);
  const requiredBy = body.requiredBy ? parseStrictDate(body.requiredBy) : null;

  if (!number || !lgaId || !title || !specification || !Number.isSafeInteger(quantity) ||
      quantity <= 0 || amountCents === null || amountCents <= 0n || (body.requiredBy && !requiredBy)) {
    return NextResponse.json({
      error: "Complete all required requisition fields with a positive whole quantity and positive amount.",
    }, { status: 400, headers: noStore });
  }
  if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
    return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
  }

  const id = randomUUID();
  try {
    const requisition = await prisma.$transaction(async transaction => {
      const rows = await transaction.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "ProcurementRequisition"
          ("id", "requisitionNumber", "planId", "projectId", "lgaId", "title",
           "specification", "quantity", "estimatedAmount", "requiredBy",
           "requestedById", "createdAt", "updatedAt")
        VALUES
          (${id}, ${number}, ${textValue(body.planId, 80) || null},
           ${textValue(body.projectId, 80) || null}, ${lgaId}, ${title},
           ${specification}, ${quantity}, ${formatMoneyCents(amountCents)},
           ${requiredBy}, ${access.user.id}, NOW(), NOW())
        RETURNING *
      `;
      await transaction.auditLog.create({
        data: {
          userId: access.user.id,
          action: "PROCUREMENT_REQUISITION_CREATED",
          entity: "ProcurementRequisition",
          entityId: id,
          details: { requisitionNumber: number, lgaId, estimatedAmount: formatMoneyCents(amountCents) },
        },
      });
      return rows[0];
    });
    return NextResponse.json({ requisition }, { status: 201, headers: noStore });
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code) : "";
    console.error("Procurement requisition creation failed.");
    return NextResponse.json({
      error: code === "P2002"
        ? "A requisition with this number already exists."
        : "Unable to create requisition. Check the selected project and workplan.",
    }, { status: code === "P2002" ? 409 : 500, headers: noStore });
  }
}

export async function PATCH(request: Request) {
  const access = await authorizeApi("procurement.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "Request body must be a valid JSON object." }, { status: 400, headers: noStore });

  const id = textValue(body.id, 80);
  const status = textValue(body.status, 20).toUpperCase();
  const comment = textValue(body.reviewComment, 1000) || null;
  if (!id || !["SUBMITTED", "APPROVED", "REJECTED", "CANCELLED"].includes(status)) {
    return NextResponse.json({ error: "Invalid requisition transition." }, { status: 400, headers: noStore });
  }
  if (["REJECTED", "CANCELLED"].includes(status) && !comment) {
    return NextResponse.json({ error: "A reason is required." }, { status: 400, headers: noStore });
  }

  try {
    const requisition = await prisma.$transaction(async transaction => {
      const current = await transaction.$queryRaw<Array<{id:string;lgaId:string;status:string;requestedById:string}>>`
        SELECT "id", "lgaId", "status", "requestedById"
        FROM "ProcurementRequisition" WHERE "id" = ${id} FOR UPDATE
      `;
      if (!current[0]) throw new Error("NOT_FOUND");
      if (!canAccessLga(access.user.role, access.user.lgaId, current[0].lgaId)) throw new Error("FORBIDDEN");
      if (status === "APPROVED" && !["SUPER_ADMIN", "STATE_COORDINATOR"].includes(access.user.role)) throw new Error("APPROVER_ONLY");
      if (["APPROVED", "REJECTED"].includes(status) &&
          !canReviewProcurementRequisition(current[0].requestedById, access.user.id)) throw new Error("SELF_REVIEW");
      const valid =
        (status === "SUBMITTED" && current[0].status === "DRAFT") ||
        (status === "APPROVED" && current[0].status === "SUBMITTED") ||
        (status === "REJECTED" && current[0].status === "SUBMITTED") ||
        (status === "CANCELLED" && ["DRAFT", "SUBMITTED", "APPROVED"].includes(current[0].status));
      if (!valid) throw new Error("INVALID_STATE");

      const updated = await transaction.$queryRaw<Array<Record<string, unknown>>>`
        UPDATE "ProcurementRequisition"
        SET "status" = ${status},
          "reviewedById" = CASE WHEN ${status} IN ('APPROVED', 'REJECTED') THEN ${access.user.id} ELSE "reviewedById" END,
          "reviewComment" = ${comment}, "updatedAt" = NOW()
        WHERE "id" = ${id} RETURNING *
      `;
      await transaction.auditLog.create({
        data: {
          userId: access.user.id,
          action: "PROCUREMENT_REQUISITION_" + status,
          entity: "ProcurementRequisition",
          entityId: id,
          details: { comment },
        },
      });
      return updated[0];
    });
    return NextResponse.json({ requisition }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const statusCode = message === "NOT_FOUND" ? 404 :
      ["FORBIDDEN", "APPROVER_ONLY", "SELF_REVIEW"].includes(message) ? 403 :
      message === "INVALID_STATE" ? 409 : 500;
    console.error("Procurement requisition update failed.");
    const errors: Record<string, string> = {
      NOT_FOUND: "Requisition not found.",
      FORBIDDEN: "LGA access denied.",
      APPROVER_ONLY: "State-level approval is required.",
      SELF_REVIEW: "The requester cannot approve or reject their own requisition.",
      INVALID_STATE: "Invalid status transition.",
    };
    return NextResponse.json({ error: errors[message] || "Unable to update requisition." }, { status: statusCode, headers: noStore });
  }
}
