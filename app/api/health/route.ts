import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Check the database actually used by this running deployment. This is
    // deliberately read-only and exposes only booleans, never connection data.
    const [columnRows, migrationRows] = await Promise.all([
      prisma.$queryRaw<Array<{ present: boolean }>>`
        SELECT EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'SchoolPopulation'
            AND column_name = 'safetyFenceAvailable'
        ) AS present
      `,
      prisma.$queryRaw<Array<{ present: boolean }>>`
        SELECT CASE
          WHEN to_regclass('public._prisma_migrations') IS NULL THEN false
          ELSE EXISTS (
            SELECT 1
            FROM "_prisma_migrations"
            WHERE migration_name = '20261225000400_add_school_safety_fence'
              AND finished_at IS NOT NULL
              AND rolled_back_at IS NULL
          )
        END AS present
      `,
    ]);

    const checks = {
      database: "connected",
      schoolPopulationSafetyFenceColumn: Boolean(columnRows[0]?.present),
      schoolSafetyFenceMigration: Boolean(migrationRows[0]?.present),
    };
    const ready =
      checks.schoolPopulationSafetyFenceColumn &&
      checks.schoolSafetyFenceMigration;

    return NextResponse.json(
      {
        status: ready ? "ok" : "degraded",
        application: "AGILE-PMIS",
        checks,
        timestamp: new Date().toISOString(),
      },
      {
        status: ready ? 200 : 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch {
    // Avoid returning provider errors or database connection details publicly.
    console.error("AGILE-PMIS readiness check: database/schema unavailable");
    return NextResponse.json(
      {
        status: "degraded",
        application: "AGILE-PMIS",
        checks: { database: "unavailable", schema: "unverified" },
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
