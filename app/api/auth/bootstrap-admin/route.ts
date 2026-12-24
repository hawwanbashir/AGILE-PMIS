import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validToken(received: string, expected: string) {
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const expected = process.env.AGILEMIS_BOOTSTRAP_TOKEN;
  if (!expected || expected.length < 32) {
    return NextResponse.json({ error: "Secure first-admin bootstrap is not enabled." }, { status: 404 });
  }
  const supplied = request.headers.get("x-agilemis-bootstrap-token") || "";
  if (!validToken(supplied, expected)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!fullName || fullName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Provide a valid full name and email address." }, { status: 400 });
    }
    if (password.length < 12 || password.length > 128) {
      return NextResponse.json({ error: "Password must be between 12 and 128 characters." }, { status: 400 });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.$transaction(async (tx) => {
      // Return an integer rather than PostgreSQL's void result so Prisma can deserialize it.
      // The transaction-scoped advisory lock still serializes concurrent bootstrap attempts.
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(719204221)) AS bootstrap_lock`;
      const count = await tx.user.count();
      if (count !== 0) throw new Error("BOOTSTRAP_CLOSED");
      return tx.user.create({
        data: { fullName, email, passwordHash, role: "SUPER_ADMIN", active: true },
        select: { id: true, fullName: true, email: true, role: true, active: true, createdAt: true },
      });
    });
    return NextResponse.json({ user, message: "First administrator created. Remove AGILEMIS_BOOTSTRAP_TOKEN from the deployment environment now." }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "BOOTSTRAP_CLOSED") {
      return NextResponse.json({ error: "Bootstrap is permanently closed because a user already exists." }, { status: 410 });
    }
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }
    console.error("AGILEMIS first-admin bootstrap failed.");
    return NextResponse.json({ error: "Unable to create the first administrator." }, { status: 500 });
  }
}
