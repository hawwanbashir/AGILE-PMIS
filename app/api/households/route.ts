import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";

const clean = (value: unknown, max = 160) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function GET(request: Request) {
  const access = await authorizeApi("beneficiaries.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const url = new URL(request.url);
  const lgaId = clean(url.searchParams.get("lgaId"), 80);
  const search = clean(url.searchParams.get("search"), 100);
  if (lgaId && !isStateWideRole(access.user.role) && lgaId !== access.user.lgaId) {
    return NextResponse.json({ error: "You cannot access households outside your assigned LGA." }, { status: 403 });
  }
  try {
    const households = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT h."id", h."householdCode", h."headName", h."phone", h."householdSize",
        h."ward", h."community", h."address", h."monthlyIncome", h."livelihood",
        h."lgaId", h."createdAt", l."name" AS "lgaName",
        (SELECT count(*)::int FROM "Beneficiary" b WHERE b."householdId" = h."id") AS "beneficiaryCount"
      FROM "Household" h JOIN "Lga" l ON l."id" = h."lgaId"
      WHERE (${isStateWideRole(access.user.role) ? null : access.user.lgaId}::text IS NULL
        OR h."lgaId" = ${isStateWideRole(access.user.role) ? null : access.user.lgaId})
        AND (${lgaId || null}::text IS NULL OR h."lgaId" = ${lgaId || null})
        AND (${search || null}::text IS NULL OR concat_ws(' ', h."householdCode", h."headName", h."phone", h."community") ILIKE '%' || ${search || null} || '%')
      ORDER BY h."createdAt" DESC LIMIT 500
    `;
    return NextResponse.json({ households }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Household GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve household records." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("beneficiaries.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let payload: unknown;
    try { payload = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } }); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return NextResponse.json({ error: "A valid household object is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const body = payload as Record<string, unknown>;
    const householdCode = clean(body.householdCode, 40).toUpperCase();
    const headName = clean(body.headName, 120);
    const lgaId = clean(body.lgaId, 80);
    const householdSize = Number(body.householdSize ?? 1);
    if (!householdCode || !headName || !lgaId) {
      return NextResponse.json({ error: "Household code, household head and LGA are required." }, { status: 400 });
    }
    const incomeInput = body.monthlyIncome === "" || body.monthlyIncome == null ? null : body.monthlyIncome;
    const monthlyIncome = incomeInput === null ? null : typeof incomeInput === "number" || typeof incomeInput === "string" ? Number(incomeInput) : NaN;
    if (monthlyIncome !== null && (!Number.isFinite(monthlyIncome) || monthlyIncome < 0 || !/^\\d+(?:\\.\\d{1,2})?$/.test(String(incomeInput).trim()))) return NextResponse.json({ error: "Monthly income must be a non-negative amount with no more than two decimal places." }, { status: 400 });
    if (!Number.isInteger(householdSize) || householdSize < 1 || householdSize > 100) {
      return NextResponse.json({ error: "Household size must be between 1 and 100." }, { status: 400 });
    }
    if (!isStateWideRole(access.user.role) && lgaId !== access.user.lgaId) {
      return NextResponse.json({ error: "You cannot register a household outside your assigned LGA." }, { status: 403 });
    }
    const id = randomUUID();
    const created = await prisma.$transaction(async (tx) => {
      const lga = await tx.lga.findUnique({ where: { id: lgaId }, select: { id: true } });
      if (!lga) throw new Error("INVALID_LGA");
      const rows = await tx.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "Household" ("id", "householdCode", "headName", "phone", "householdSize",
          "ward", "community", "address", "monthlyIncome", "livelihood", "vulnerabilityNotes",
          "lgaId", "createdById", "createdAt", "updatedAt")
        VALUES (${id}, ${householdCode}, ${headName}, ${clean(body.phone, 30) || null},
          ${householdSize}, ${clean(body.ward, 100) || null}, ${clean(body.community, 100) || null},
          ${clean(body.address, 240) || null},
          ${monthlyIncome},
          ${clean(body.livelihood, 100) || null}, ${clean(body.vulnerabilityNotes, 500) || null},
          ${lgaId}, ${access.user.id}, NOW(), NOW())
        RETURNING "id", "householdCode", "headName", "householdSize", "lgaId", "createdAt"
      `;
      await tx.auditLog.create({ data: {
        userId: access.user.id, action: "HOUSEHOLD_REGISTERED", entity: "Household",
        entityId: id, details: { householdCode, lgaId, householdSize },
      }});
      return rows[0];
    });
    return NextResponse.json({ household: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_LGA") {
      return NextResponse.json({ error: "The selected LGA was not found." }, { status: 400 });
    }
    console.error("Household POST error:", error);
    return NextResponse.json({ error: "Unable to register household. Check that the household code is unique and income is valid." }, { status: 500 });
  }
}
