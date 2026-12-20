import { UserRole } from "@prisma/client";

const STATE_WIDE_ROLES: readonly UserRole[] = [
  "SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER",
];

export function isStateWideRole(role: string): boolean {
  return STATE_WIDE_ROLES.some((item) => item === role);
}

export function canAccessLga(role: string, userLgaId: string | null, targetLgaId: string): boolean {
  return isStateWideRole(role) || Boolean(userLgaId && userLgaId === targetLgaId);
}

export function schoolLgaFilter(user: { role: string; lgaId: string | null }) {
  return isStateWideRole(user.role) ? {} : { lgaId: user.lgaId ?? "__NO_ASSIGNED_LGA__" };
}

export function canAccessSchoolLga(
  user: { role: string; lgaId: string | null },
  school: { lgaId: string } | null | undefined,
): boolean {
  return Boolean(school && canAccessLga(user.role, user.lgaId, school.lgaId));
}
