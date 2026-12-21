import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ACTIVE_DEVICES = 5;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const deviceLabel = typeof body.deviceLabel === "string" ? body.deviceLabel.trim().slice(0, 80) : "";
    if (!email || email.length > 254 || !password || password.length > 128 || !deviceLabel) {
      return NextResponse.json({ error: "Email, password and device label are required." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, fullName: true, email: true, passwordHash: true, role: true, lgaId: true, active: true },
    });
    if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const accessToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(accessToken).digest("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + TOKEN_LIFETIME_MS);

    await prisma.$transaction(async tx => {
      const active = await tx.mobileAccessToken.findMany({
        where: { userId: user.id, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      const revokeIds = active.slice(MAX_ACTIVE_DEVICES - 1).map(item => item.id);
      if (revokeIds.length) {
        await tx.mobileAccessToken.updateMany({ where: { id: { in: revokeIds } }, data: { revokedAt: now } });
      }
      const record = await tx.mobileAccessToken.create({
        data: { tokenHash, deviceLabel, userId: user.id, expiresAt, lastUsedAt: now },
      });
      await tx.auditLog.create({
        data: { userId: user.id, action: "MOBILE_ACCESS_TOKEN_ISSUED", entity: "MobileAccessToken", entityId: record.id, details: { deviceLabel, expiresAt: expiresAt.toISOString() } },
      });
    });

    const response = NextResponse.json({
      accessToken,
      tokenType: "Bearer",
      expiresAt: expiresAt.toISOString(),
      user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, lgaId: user.lgaId },
    });
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Pragma", "no-cache");
    return response;
  } catch (error) {
    console.error("Mobile sign-in failed:", error);
    return NextResponse.json({ error: "Unable to sign in on this device." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
