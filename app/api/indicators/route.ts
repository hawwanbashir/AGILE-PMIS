import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga, isStateWideRole } from "@/lib/lga-authorization";

const textValue = (value: unknown, maxLength: number): string =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

export async function GET(request: Request) {
  const access = await authorizeApi("indicators.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const lgaId = new URL(request.url).searchParams.get("lgaId");
    if (lgaId && !canAccessLga(access.user.role, access.user.lgaId, lgaId)) {
      return NextResponse.json({ error: "LGA access denied." }, { status: 403 });
    }
    const scope = lgaId || (!isStateWideRole(access.user.role) ? access.user.lgaId || "__NONE__" : null);
    const indicators = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT i."id", i."indicatorCode", i."name", i."definition", i."unit",
        i."component", i."baselineValue", i."active",
        COALESCE(o."observations", 0) AS "observations"
      FROM "ProgramIndicator" i
      LEFT JOIN (
        SELECT "indicatorId", COUNT(*) AS "observations"
        FROM "IndicatorObservation"
        WHERE (${scope}::text IS NULL OR "lgaId" = ${scope})
        GROUP BY "indicatorId"
      ) o ON o."indicatorId" = i."id"
      WHERE i."active" = TRUE
      ORDER BY i."indicatorCode"
    `;
    return NextResponse.json({ indicators });
  } catch (error) {
    console.error("Indicator retrieval failed:", error);
    return NextResponse.json({ error: "Unable to retrieve indicators." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("indicators.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "A valid JSON object is required." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const indicatorCode = textValue(input.indicatorCode, 60);
  const name = textValue(input.name, 200);
  const definition = textValue(input.definition, 3000);
  const unit = textValue(input.unit, 80);
  const component = textValue(input.component, 120);
  const baselineValue =
    input.baselineValue === null || input.baselineValue === undefined || input.baselineValue === ""
      ? null
      : typeof input.baselineValue === "number"
        ? input.baselineValue
        : typeof input.baselineValue === "string" && input.baselineValue.trim() !== ""
          ? Number(input.baselineValue)
          : Number.NaN;

  if (!indicatorCode || !name || !definition || !unit || !component ||
      (baselineValue !== null && (!Number.isFinite(baselineValue) || baselineValue < 0))) {
    return NextResponse.json({
      error: "Indicator code, name, definition, unit and component are required; baseline must be a non-negative number.",
    }, { status: 400 });
  }

  const id = randomUUID();
  try {
    const indicator = await prisma.$transaction(async transaction => {
      const inserted = await transaction.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "ProgramIndicator"
          ("id", "indicatorCode", "name", "definition", "unit", "component",
           "baselineValue", "createdById", "createdAt", "updatedAt")
        VALUES
          (${id}, ${indicatorCode}, ${name}, ${definition}, ${unit}, ${component},
           ${baselineValue}, ${access.user.id}, NOW(), NOW())
        RETURNING *
      `;
      await transaction.auditLog.create({
        data: {
          userId: access.user.id,
          action: "PROGRAM_INDICATOR_CREATED",
          entity: "ProgramIndicator",
          entityId: id,
          details: { indicatorCode },
        },
      });
      return inserted[0];
    });
    return NextResponse.json({ indicator }, { status: 201 });
  } catch (error) {
    console.error("Indicator creation failed.");
    const duplicate = typeof error === "object" && error !== null &&
      "code" in error && (error as { code?: unknown }).code === "P2002";
    return NextResponse.json({
      error: duplicate ? "An indicator with this code already exists." : "Unable to create indicator.",
    }, { status: duplicate ? 409 : 500 });
  }
}
