import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { parseMobileBearerToken } from "@/lib/mobile-bearer-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const authorization = (await headers()).get("authorization") || "";
  const accessToken = parseMobileBearerToken(authorization);
  if (!accessToken) {
    return NextResponse.json({ error: "A valid mobile bearer token is required." }, {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }
  try {
    const tokenHash = createHash("sha256").update(accessToken).digest("hex");
    const token = await prisma.mobileAccessToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, revokedAt: true },
    });
    if (token && !token.revokedAt) {
      await prisma.$transaction(async tx => {
        await tx.mobileAccessToken.update({ where: { id: token.id }, data: { revokedAt: new Date() } });
        await tx.auditLog.create({
          data: { userId: token.userId, action: "MOBILE_ACCESS_TOKEN_REVOKED", entity: "MobileAccessToken", entityId: token.id, details: {} },
        });
      });
    }
    return NextResponse.json({ success: true, message: "Mobile session revoked." }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    console.error("Mobile sign-out failed due to an internal server error.");
    return NextResponse.json({ error: "Unable to revoke this mobile session." }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
