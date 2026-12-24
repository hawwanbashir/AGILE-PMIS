import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sessionCookieName, verifySessionToken, type SessionUser } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/authorization";
import { parseMobileBearerToken } from "@/lib/mobile-bearer-token";

type AuthorizationResult =
  | { ok: true; user: SessionUser & { role: UserRole; permissionOverrides: string[] } }
  | { ok: false; status: 401 | 403; error: string };

const unauthorized = (error: string): AuthorizationResult => ({ ok: false, status: 401, error });

export async function authorizeApi(permission: Permission): Promise<AuthorizationResult> {
  const requestHeaders = await headers();
  const authorization = requestHeaders.get("authorization");
  let user: {
    id: string; fullName: string; email: string; role: UserRole; lgaId: string | null; active: boolean; permissionOverrides: string[];
  } | null = null;

  if (authorization !== null) {
    const accessToken = parseMobileBearerToken(authorization);
    if (!accessToken) return unauthorized("Mobile access token is invalid.");
    const tokenHash = createHash("sha256").update(accessToken).digest("hex");
    const tokenRecord = await prisma.mobileAccessToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, fullName: true, email: true, role: true, lgaId: true, active: true, permissionOverrides: true } } },
    });
    if (!tokenRecord || tokenRecord.revokedAt || tokenRecord.expiresAt <= new Date()) {
      return unauthorized("Mobile access token is expired or revoked.");
    }
    user = tokenRecord.user;
    if (!user.active) return unauthorized("This account is inactive or unavailable.");

    if (!tokenRecord.lastUsedAt || Date.now() - tokenRecord.lastUsedAt.getTime() > 5 * 60 * 1000) {
      await prisma.mobileAccessToken.update({ where: { id: tokenRecord.id }, data: { lastUsedAt: new Date() } });
    }
  } else {
    const cookieStore = await cookies();
    const token = cookieStore.get(sessionCookieName)?.value;
    if (!token) return unauthorized("Authentication required.");
    const session = await verifySessionToken(token);
    if (!session) return unauthorized("Your session is invalid or has expired.");
    user = await prisma.user.findUnique({
      where: { id: session.id },
      select: { id: true, fullName: true, email: true, role: true, lgaId: true, active: true, permissionOverrides: true },
    });
    if (!user || !user.active) return unauthorized("This account is inactive or unavailable.");
  }

  const hasUserOverride = user.permissionOverrides.includes(permission);
  if (!(hasPermission(user.role, permission) || hasUserOverride) || (user.role !== "SUPER_ADMIN" && user.permissionOverrides.includes(`-${permission}`))) {
    return { ok: false, status: 403, error: "You do not have permission to perform this action." };
  }

  return {
    ok: true,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      lgaId: user.lgaId,
      permissionOverrides: user.permissionOverrides,
    },
  };
}
