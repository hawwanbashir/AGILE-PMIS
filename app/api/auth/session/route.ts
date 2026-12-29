import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sessionCookieName, verifySessionToken } from "@/lib/auth";
import { PERMISSIONS, hasPermission, type Permission } from "@/lib/authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(sessionCookieName)?.value;
  if (!token) {
    return NextResponse.json({ user: null }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }

  const session = await verifySessionToken(token);
  if (!session) {
    const response = NextResponse.json({ user: null }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.delete(sessionCookieName);
    return response;
  }

  // Re-check account status and role so deactivated or changed accounts
  // do not remain valid until the token expires.
  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: { id: true, fullName: true, email: true, role: true, lgaId: true, active: true, permissionOverrides: true },
  });

  if (!user || !user.active) {
    const response = NextResponse.json({ user: null }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.delete(sessionCookieName);
    return response;
  }

  return NextResponse.json(
    { user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, lgaId: user.lgaId, permissions: PERMISSIONS.filter((permission) => (hasPermission(user.role, permission as Permission) || user.permissionOverrides.includes(permission)) && (user.role === "SUPER_ADMIN" || !user.permissionOverrides.includes(`-${permission}`))) } },
    { headers: { "Cache-Control": "no-store" } }
  );
}
