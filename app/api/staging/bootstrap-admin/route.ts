import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_EMAIL = "agileprojectpmis@gmail.com";
const noStore = { "Cache-Control": "no-store" };

function tokenMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  // This endpoint is deliberately inert unless explicitly enabled on the
  // separate staging deployment. Never enable these variables in production.
  if (process.env.AGILEMIS_ENV !== "staging") {
    return NextResponse.json({ error: "Not found." }, { status: 404, headers: noStore });
  }

  const expectedToken = process.env.AGILEMIS_BOOTSTRAP_TOKEN;
  if (!expectedToken || expectedToken.length < 32) {
    return NextResponse.json({ error: "Staging bootstrap is not configured." }, { status: 503, headers: noStore });
  }

  const providedToken = request.headers.get("x-agilemis-bootstrap-token") ?? "";
  if (!tokenMatches(providedToken, expectedToken)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401, headers: noStore });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400, headers: noStore });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: noStore });
  }

  const input = body as Record<string, unknown>;
  const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (email !== ADMIN_EMAIL) {
    return NextResponse.json({ error: "This staging bootstrap is restricted to the approved administrator email." }, { status: 403, headers: noStore });
  }
  if (!fullName || fullName.length > 120 || password.length < 12 || password.length > 128) {
    return NextResponse.json({ error: "Provide a full name and a password between 12 and 128 characters." }, { status: 400, headers: noStore });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.$transaction(async (tx) => {
      const count = await tx.user.count();
      if (count !== 0) throw new Error("STAGING_BOOTSTRAP_ALREADY_USED");
      const created = await tx.user.create({
        data: { fullName, email: ADMIN_EMAIL, passwordHash, role: "SUPER_ADMIN", active: true },
        select: { id: true, fullName: true, email: true, role: true, active: true, createdAt: true },
      });
      await tx.auditLog.create({
        data: {
          action: "STAGING_SUPER_ADMIN_BOOTSTRAPPED",
          entity: "User",
          entityId: created.id,
          details: { email: ADMIN_EMAIL, role: "SUPER_ADMIN", environment: "staging" },
        },
      });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return NextResponse.json({ user }, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof Error && error.message === "STAGING_BOOTSTRAP_ALREADY_USED") {
      return NextResponse.json({ error: "Staging bootstrap is already closed because a user account exists." }, { status: 409, headers: noStore });
    }
    console.error("Staging administrator bootstrap failed.");
    return NextResponse.json({ error: "Unable to provision the staging administrator." }, { status: 500, headers: noStore });
  }
}
