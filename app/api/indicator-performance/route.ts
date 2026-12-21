import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga, isStateWideRole } from "@/lib/lga-authorization";

export async function GET(req: Request) {
  const auth = await authorizeApi("indicators.read");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const params = new URL(req.url).searchParams;
    const rawYear = params.get("fiscalYear");
    const rawLgaId = params.get("lgaId");
    const year = rawYear === null ? new Date().getUTCFullYear() : Number(rawYear);

    if (!Number.isInteger(year) || year < 2000 || year > 2200) {
      return NextResponse.json({ error: "A valid fiscal year is required." }, { status: 400 });
    }
    if (rawLgaId && !canAccessLga(auth.user.role, auth.user.lgaId, rawLgaId)) {
      return NextResponse.json({ error: "LGA access denied." }, { status: 403 });
    }

    const stateWide = isStateWideRole(auth.user.role);
    const scopeLgaId = rawLgaId || (!stateWide ? auth.user.lgaId || "__NONE__" : null);

    const rows = await prisma.$queryRaw<Array<{
      indicatorId: string;
      indicatorCode: string;
      indicatorName: string;
      unit: string | null;
      fiscalYear: number;
      lgaId: string | null;
      lgaName: string | null;
      targetValue: number;
      reportedValue: number;
      observationCount: number;
    }>>`
      SELECT
        t."indicatorId",
        i."indicatorCode",
        i."name" AS "indicatorName",
        i."unit",
        t."fiscalYear",
        t."lgaId",
        l."name" AS "lgaName",
        t."targetValue"::float8 AS "targetValue",
        COALESCE(SUM(o."reportedValue"), 0)::float8 AS "reportedValue",
        COUNT(o."id")::int AS "observationCount"
      FROM "IndicatorTarget" t
      JOIN "ProgramIndicator" i ON i."id" = t."indicatorId"
      LEFT JOIN "Lga" l ON l."id" = t."lgaId"
      LEFT JOIN "IndicatorObservation" o
        ON o."indicatorId" = t."indicatorId"
        AND o."observationDate" >= make_date(t."fiscalYear", 1, 1)
        AND o."observationDate" < make_date(t."fiscalYear" + 1, 1, 1)
        AND (t."lgaId" IS NULL OR o."lgaId" = t."lgaId")
        AND (${scopeLgaId}::text IS NULL OR o."lgaId" = ${scopeLgaId})
      WHERE t."fiscalYear" = ${year}
        AND i."active" = TRUE
        AND (${scopeLgaId}::text IS NULL OR t."lgaId" = ${scopeLgaId})
      GROUP BY t."indicatorId", i."indicatorCode", i."name", i."unit",
        t."fiscalYear", t."lgaId", l."name", t."targetValue"
      ORDER BY i."indicatorCode", l."name" NULLS FIRST
    `;

    const performance = rows.map((row) => ({
      ...row,
      achievementPercent: Number(row.targetValue) > 0
        ? Number(((Number(row.reportedValue) / Number(row.targetValue)) * 100).toFixed(2))
        : null,
      variance: Number((Number(row.reportedValue) - Number(row.targetValue)).toFixed(2)),
      status: Number(row.reportedValue) >= Number(row.targetValue) ? "ON_TARGET" : "BELOW_TARGET",
    }));

    return NextResponse.json({
      fiscalYear: year,
      scope: scopeLgaId ? "LGA" : "STATE",
      performance,
      summary: {
        indicators: performance.length,
        onTarget: performance.filter((item) => item.status === "ON_TARGET").length,
        belowTarget: performance.filter((item) => item.status === "BELOW_TARGET").length,
        observations: performance.reduce((sum, item) => sum + Number(item.observationCount), 0),
      },
    });
  } catch (error) {
    console.error("Indicator performance report failed:", error);
    return NextResponse.json({ error: "Unable to generate indicator performance report." }, { status: 500 });
  }
}
