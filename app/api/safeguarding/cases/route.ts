import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";

const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };
const value = (input: unknown, limit = 5000) =>
  typeof input === "string" ? input.trim().slice(0, limit) : "";
const privateRole = (role: string) =>
  role === "SUPER_ADMIN" || role === "SAFEGUARDING_OFFICER";

export async function GET(request: Request) {
  const access = await authorizeApi("safeguarding.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  if (!privateRole(access.user.role)) {
    return NextResponse.json({
      error: "Safeguarding case details are restricted to safeguarding officers and super administrators.",
    }, { status: 403, headers: noStore });
  }

  try {
    const params = new URL(request.url).searchParams;
    const status = value(params.get("status"), 40);
    const lgaId = value(params.get("lgaId"), 80);
    if (lgaId && !canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
      return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
    }
    const scope = access.user.role === "SUPER_ADMIN" ? lgaId || null : access.user.lgaId;
    if (access.user.role !== "SUPER_ADMIN" && !scope) {
      return NextResponse.json({ error: "Your account must be assigned to an LGA." }, { status: 403, headers: noStore });
    }

    const cases = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT c."id", c."caseCode", c."category", c."riskLevel", c."status",
        c."lgaId", l."name" AS "lgaName", c."schoolId", c."incidentDate",
        c."reportedAt", c."consentStatus", c."confidentialSummary",
        c."immediateSafetyAction", c."reportedById", c."assignedToId",
        c."createdAt", c."updatedAt"
      FROM "SafeguardingCase" c
      JOIN "Lga" l ON l."id" = c."lgaId"
      WHERE (${scope}::text IS NULL OR c."lgaId" = ${scope})
        AND (${status || null}::text IS NULL OR c."status" = ${status || null})
      ORDER BY c."reportedAt" DESC
      LIMIT 500
    `;
    return NextResponse.json({ cases }, { headers: noStore });
  } catch {
    console.error("Safeguarding case retrieval failed.");
    return NextResponse.json({ error: "Unable to retrieve safeguarding cases." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("safeguarding.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  if (!privateRole(access.user.role)) {
    return NextResponse.json({
      error: "Only safeguarding officers and super administrators may register confidential cases.",
    }, { status: 403, headers: noStore });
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
  const caseCode = value(input.caseCode, 60);
  const category = value(input.category, 40);
  const riskLevel = value(input.riskLevel, 20) || "MEDIUM";
  const lgaId = value(input.lgaId, 80);
  const schoolId = value(input.schoolId, 80) || null;
  const consentStatus = value(input.consentStatus, 30);
  const summary = value(input.confidentialSummary, 5000);
  const safety = value(input.immediateSafetyAction, 3000);
  const incidentDate = input.incidentDate ? parseStrictDate(input.incidentDate) : null;
  const categories = ["GBV", "CHILD_PROTECTION", "EXPLOITATION_ABUSE", "HARASSMENT", "FRAUD_CORRUPTION", "RETALIATION", "OTHER"];
  const risks = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
  const consents = ["OBTAINED", "DECLINED", "NOT_REQUIRED", "PENDING"];

  if (!caseCode || !lgaId || !categories.includes(category) || !risks.includes(riskLevel) ||
      !consents.includes(consentStatus) || !summary) {
    return NextResponse.json({
      error: "Provide case code, category, risk, LGA, consent status and confidential summary.",
    }, { status: 400, headers: noStore });
  }
  if (input.incidentDate && !incidentDate) {
    return NextResponse.json({ error: "Incident date is invalid." }, { status: 400, headers: noStore });
  }
  if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
    return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
  }

  const id = randomUUID();
  try {
    const created = await prisma.$transaction(async transaction => {
      if (schoolId) {
        const school = await transaction.school.findUnique({ where: { id: schoolId }, select: { lgaId: true } });
        if (!school || school.lgaId !== lgaId) throw new Error("SCHOOL_LGA_MISMATCH");
      }
      const rows = await transaction.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "SafeguardingCase"
          ("id", "caseCode", "category", "riskLevel", "lgaId", "schoolId",
           "incidentDate", "consentStatus", "confidentialSummary",
           "immediateSafetyAction", "reportedById", "createdAt", "updatedAt")
        VALUES
          (${id}, ${caseCode}, ${category}, ${riskLevel}, ${lgaId}, ${schoolId},
           ${incidentDate}, ${consentStatus}, ${summary}, ${safety || null},
           ${access.user.id}, NOW(), NOW())
        RETURNING "id", "caseCode", "category", "riskLevel", "status",
          "lgaId", "schoolId", "reportedAt", "consentStatus"
      `;
      await transaction.auditLog.create({
        data: {
          userId: access.user.id,
          action: "SAFEGUARDING_CASE_REGISTERED",
          entity: "SafeguardingCase",
          entityId: id,
          details: { category, riskLevel, lgaId },
        },
      });
      return rows[0];
    });
    return NextResponse.json({ case: created }, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof Error && error.message === "SCHOOL_LGA_MISMATCH") {
      return NextResponse.json({
        error: "The selected school does not belong to the selected LGA.",
      }, { status: 400, headers: noStore });
    }
    const databaseError = error as { code?: unknown; meta?: { code?: unknown } };
    const code = String(databaseError?.code ?? databaseError?.meta?.code ?? "");
    if (code === "P2002" || code === "23505") {
      return NextResponse.json({
        error: "A safeguarding case with this case code already exists.",
      }, { status: 409, headers: noStore });
    }
    console.error("Safeguarding case registration failed.");
    return NextResponse.json({ error: "Unable to register safeguarding case." }, { status: 500, headers: noStore });
  }
}
