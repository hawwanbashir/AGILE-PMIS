import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let database = "connected";

  try {
    // A lightweight query verifies that the configured database is reachable
    // from the current deployment, not merely that the Next.js process is alive.
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    console.error("AGILE-PMIS readiness check: database unavailable", error);
    database = "unavailable";

    return NextResponse.json(
      {
        status: "degraded",
        application: "AGILE-PMIS",
        checks: { database },
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  return NextResponse.json(
    {
      status: "ok",
      application: "AGILE-PMIS",
      checks: { database },
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
