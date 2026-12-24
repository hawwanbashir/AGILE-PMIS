import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { parseMobileBearerToken } from "@/lib/mobile-bearer-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  const access = await authorizeApi("dashboard.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });

  const authorization = (await headers()).get("authorization");
  const accessToken = parseMobileBearerToken(authorization);
  const currentTokenHash = accessToken
    ? createHash("sha256").update(accessToken).digest("hex")
    : null;

  try {
    const sessions = await prisma.mobileAccessToken.findMany({
      where: { userId: access.user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        deviceLabel: true,
        createdAt: true,
        expiresAt: true,
        lastUsedAt: true,
        tokenHash: true,
      },
    });

    return NextResponse.json({
      sessions: sessions.map(({ tokenHash, ...session }) => ({
        ...session,
        isCurrent: currentTokenHash !== null && tokenHash === currentTokenHash,
      })),
    }, { headers: noStore });
  } catch {
    // Database/provider errors may contain internal details; never log them here.
    console.error("Mobile session listing failed.");
    return NextResponse.json({ error: "Unable to load mobile sessions." }, { status: 500, headers: noStore });
  }
}

export async function DELETE(request: Request) {
  const access = await authorizeApi("dashboard.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });

  let sessionId = "";
  try {
    const body = await request.json();
    sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  } catch {
    return NextResponse.json({ error: "A valid session ID is required." }, { status: 400, headers: noStore });
  }
  if (!sessionId || sessionId.length > 128) {
    return NextResponse.json({ error: "A valid session ID is required." }, { status: 400, headers: noStore });
  }

  try {
    const session = await prisma.mobileAccessToken.findFirst({
      where: { id: sessionId, userId: access.user.id, revokedAt: null },
      select: { id: true, deviceLabel: true },
    });
    if (!session) {
      return NextResponse.json({ error: "Active session not found." }, { status: 404, headers: noStore });
    }

    const revokedAt = new Date();
    await prisma.$transaction(async transaction => {
      const result = await transaction.mobileAccessToken.updateMany({
        where: { id: session.id, userId: access.user.id, revokedAt: null },
        data: { revokedAt },
      });
      if (result.count) {
        await transaction.auditLog.create({
          data: {
            userId: access.user.id,
            action: "MOBILE_ACCESS_TOKEN_REVOKED",
            entity: "MobileAccessToken",
            entityId: session.id,
            details: { deviceLabel: session.deviceLabel, source: "session-management" },
          },
        });
      }
    });

    return NextResponse.json({ success: true, message: "Selected mobile session revoked." }, { headers: noStore });
  } catch {
    console.error("Mobile session revocation failed.");
    return NextResponse.json({ error: "Unable to revoke the selected mobile session." }, { status: 500, headers: noStore });
  }
}
