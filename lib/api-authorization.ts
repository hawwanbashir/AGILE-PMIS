import { cookies } from "next/headers";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sessionCookieName, verifySessionToken, type SessionUser } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/authorization";

type AuthorizationResult =
  | { ok: true; user: SessionUser & { role: UserRole } }
  | { ok: false; status: 401 | 403; error: string };

export async function authorizeApi(permission: Permission): Promise<AuthorizationResult> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) return { ok: false, status: 401, error: "Authentication required." };

  const session = await verifySessionToken(token);
  if (!session) return { ok: false, status: 401, error: "Your session is invalid or has expired." };

  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: { id: true, fullName: true, email: true, role: true, lgaId: true, active: true },
  });

  if (!user || !user.active) {
    return { ok: false, status: 401, error: "This account is inactive or unavailable." };
  }

  if (!hasPermission(user.role, permission)) {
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
    },
  };
}
