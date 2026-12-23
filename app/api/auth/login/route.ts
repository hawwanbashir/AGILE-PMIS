import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  createSessionToken,
  sessionCookieName,
  sessionDurationSeconds,
} from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: noStore }
    );
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Enter a valid email address and password." },
      { status: 400, headers: noStore }
    );
  }

  try {
    const input = body as Record<string, unknown>;
    const email =
      typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const password = typeof input.password === "string" ? input.password : "";

    if (!email || !password || email.length > 254 || password.length > 128) {
      return NextResponse.json(
        { error: "Enter a valid email address and password." },
        { status: 400, headers: noStore }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        fullName: true,
        email: true,
        passwordHash: true,
        role: true,
        lgaId: true,
        active: true,
      },
    });

    // Use the same response for unknown users and incorrect passwords.
    if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401, headers: noStore }
      );
    }

    const token = await createSessionToken({
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      lgaId: user.lgaId,
    });

    const response = NextResponse.json(
      {
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          role: user.role,
          lgaId: user.lgaId,
        },
      },
      { headers: noStore }
    );

    response.cookies.set(sessionCookieName, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: sessionDurationSeconds,
    });

    return response;
  } catch {
    // Do not write exception objects to deployment logs: database errors can
    // contain connection metadata. Keep the client response generic as well.
    console.error("AGILE-PMIS login failed due to an internal server error.");
    return NextResponse.json(
      { error: "Unable to sign in at this time." },
      { status: 500, headers: noStore }
    );
  }
}
