import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";

const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };
const value = (input: unknown, limit = 3000) =>
  typeof input === "string" ? input.trim().slice(0, limit) : "";
const allowed = (role: string) =>
  role === "SUPER_ADMIN" || role === "SAFEGUARDING_OFFICER";

export async function GET(request: Request) {
  const access = await authorizeApi("safeguarding.read");
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  }
  if (!allowed(access.user.role)) {
    return NextResponse.json({ error: "Confidential safeguarding follow-ups are restricted." }, { status: 403, headers: noStore });
  }

  try {
    const caseId = new URL(request.url).searchParams.get("caseId") || "";
    if (!caseId) {
      return NextResponse.json({ error: "Case ID is required." }, { status: 400, headers: noStore });
    }

    const scope = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      'SELECT "lgaId" FROM "SafeguardingCase" WHERE "id"=$1',
      caseId
    );
    if (!scope[0]) {
      return NextResponse.json({ error: "Case not found." }, { status: 404, headers: noStore });
    }
    if (!canAccessLga(access.user.role, access.user.lgaId, String(scope[0].lgaId))) {
      return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
    }

    const followUps = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      'SELECT "id","caseId","actionType","actionDate","outcome","nextAction","performedById","createdAt" FROM "SafeguardingFollowUp" WHERE "caseId"=$1 ORDER BY "actionDate" DESC',
      caseId
    );
    return NextResponse.json({ followUps }, { headers: noStore });
  } catch {
    // Avoid writing confidential case context or provider exception details to logs.
    console.error("Safeguarding follow-up retrieval failed.");
    return NextResponse.json({ error: "Unable to retrieve follow-ups." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("safeguarding.manage");
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  }
  if (!allowed(access.user.role)) {
    return NextResponse.json({ error: "Only safeguarding officers and super administrators may record follow-ups." }, { status: 403, headers: noStore });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: noStore });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "A valid JSON object is required." }, { status: 400, headers: noStore });
  }

  const input = body as Record<string, unknown>;
  const caseId = value(input.caseId, 80);
  const actionType = value(input.actionType, 40);
  const actionDate = parseStrictDate(input.actionDate);
  const outcome = value(input.outcome, 3000);
  const nextAction = value(input.nextAction, 2000);
  const types = ["SAFETY_CHECK", "REFERRAL", "FOLLOW_UP", "CASE_REVIEW", "CLOSURE"];

  if (!caseId || !types.includes(actionType) || !actionDate || !outcome) {
    return NextResponse.json({ error: "Case, action type, date and outcome are required." }, { status: 400, headers: noStore });
  }

  const id = randomUUID();
  try {
    const rows = await prisma.$transaction(async transaction => {
      const cases = await transaction.$queryRawUnsafe<Array<Record<string, unknown>>>(
        'SELECT "lgaId","status" FROM "SafeguardingCase" WHERE "id"=$1 FOR UPDATE',
        caseId
      );
      if (!cases[0]) throw new Error("NOT_FOUND");
      if (!canAccessLga(access.user.role, access.user.lgaId, String(cases[0].lgaId))) {
        throw new Error("LGA_DENIED");
      }
      if (cases[0].status === "CLOSED") throw new Error("CLOSED");

      const created = await transaction.$queryRawUnsafe<Array<Record<string, unknown>>>(
        'INSERT INTO "SafeguardingFollowUp" ("id","caseId","actionType","actionDate","outcome","nextAction","performedById") VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING "id","caseId","actionType","actionDate","outcome","nextAction","performedById","createdAt"',
        id, caseId, actionType, actionDate, outcome, nextAction || null, access.user.id
      );
      await transaction.auditLog.create({
        data: {
          userId: access.user.id,
          action: "SAFEGUARDING_FOLLOW_UP_RECORDED",
          entity: "SafeguardingCase",
          entityId: caseId,
          details: { actionType },
        },
      });
      return created;
    });

    return NextResponse.json({ followUp: rows[0] }, { status: 201, headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "NOT_FOUND") {
      return NextResponse.json({ error: "Case not found." }, { status: 404, headers: noStore });
    }
    if (message === "LGA_DENIED") {
      return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
    }
    if (message === "CLOSED") {
      return NextResponse.json({ error: "Closed cases cannot receive follow-ups." }, { status: 409, headers: noStore });
    }
    console.error("Safeguarding follow-up registration failed.");
    return NextResponse.json({ error: "Unable to record follow-up." }, { status: 500, headers: noStore });
  }
}
