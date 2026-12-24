import { UserRole } from "@prisma/client";

export const PERMISSIONS = [
  "dashboard.read",
  "schools.read",
  "schools.manage",
  "school_population.read",
  "school_population.manage",
  "school_assets.read",
  "school_assets.manage",
  "academic_years.manage",
  "projects.read",
  "projects.manage",
  "workplans.read",
  "workplans.manage",
  "monitoring.read",
  "monitoring.submit",
  "monitoring.review",
  "indicators.read",
  "indicators.manage",
  "finance.read",
  "finance.manage",
  "procurement.read",
  "procurement.manage",
  "safeguarding.read",
  "safeguarding.manage",
  "grm.read",
  "grm.manage",
  "beneficiaries.read",
  "beneficiaries.manage",
  "beneficiaries.verify",
  "users.read",
  "users.manage",
  "audit.read",
  "reports.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL_PERMISSIONS: readonly Permission[] = PERMISSIONS;

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  STATE_COORDINATOR: [
    "dashboard.read", "schools.read", "schools.manage",
    "school_population.read", "school_population.manage",
    "school_assets.read", "school_assets.manage", "academic_years.manage",
    "projects.read", "projects.manage", "workplans.read", "workplans.manage", "monitoring.read", "monitoring.review", "indicators.read", "indicators.manage",
    "finance.read", "finance.manage", "procurement.read", "procurement.manage", "safeguarding.read",
    "beneficiaries.read", "beneficiaries.manage", "beneficiaries.verify", "users.read", "users.manage", "audit.read", "reports.read", "grm.read", "grm.manage",
  ],
  PROJECT_MANAGER: [
    "dashboard.read", "schools.read", "school_population.read",
    "school_assets.read", "projects.read", "projects.manage", "workplans.read", "workplans.manage",
    "monitoring.read", "monitoring.review", "procurement.read",
    "reports.read", "grm.read",
  ],
  FINANCE_OFFICER: [
    "dashboard.read", "projects.read", "finance.read", "finance.manage",
    "procurement.read", "reports.read",
  ],
  PROCUREMENT_OFFICER: [
    "dashboard.read", "projects.read", "procurement.read", "procurement.manage",
    "school_assets.read", "reports.read",
  ],
  M_AND_E_OFFICER: [
    "dashboard.read", "schools.read", "school_population.read",
    "school_assets.read", "projects.read", "workplans.read", "monitoring.read",
    "monitoring.submit", "monitoring.review", "indicators.read", "indicators.manage", "beneficiaries.read", "beneficiaries.verify", "reports.read", "grm.read", "grm.manage",
  ],
  SAFEGUARDING_OFFICER: [
    "dashboard.read", "projects.read", "monitoring.read",
    "safeguarding.read", "safeguarding.manage", "grm.read", "grm.manage", "beneficiaries.read", "reports.read",
  ],
  LGA_OFFICER: [
    "dashboard.read", "schools.read", "school_population.read",
    "school_population.manage", "school_assets.read", "school_assets.manage",
    "projects.read", "workplans.read", "monitoring.read", "indicators.read", "monitoring.submit", "beneficiaries.read", "beneficiaries.manage", "beneficiaries.verify", "grm.read", "grm.manage",
    "reports.read",
  ],
  SCHOOL_HEAD: [
    "dashboard.read", "schools.read", "school_population.read",
    "school_population.manage", "school_assets.read", "monitoring.read",
    "monitoring.submit",
  ],
  FIELD_OFFICER: [
    "dashboard.read", "schools.read", "school_assets.read",
    "projects.read", "monitoring.read", "monitoring.submit", "grm.read", "grm.manage",
    "beneficiaries.read", "beneficiaries.manage",
  ],
  AUDITOR: [
    "dashboard.read", "schools.read", "school_population.read",
    "school_assets.read", "projects.read", "monitoring.read",
    "finance.read", "procurement.read", "safeguarding.read",
    "beneficiaries.read", "audit.read", "reports.read", "grm.read",
  ],
  EXECUTIVE_VIEWER: [
    "dashboard.read", "schools.read", "school_population.read",
    "school_assets.read", "projects.read", "monitoring.read",
    "finance.read", "procurement.read", "safeguarding.read",
    "beneficiaries.read", "reports.read", "grm.read",
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

/**
 * LGA-scoped roles may only access records belonging to their assigned LGA.
 * State-level roles are not restricted by an LGA assignment.
 */
export function canAccessLga(
  role: UserRole,
  userLgaId: string | null,
  targetLgaId: string,
): boolean {
  if (role === "SUPER_ADMIN" || role === "STATE_COORDINATOR" || role === "AUDITOR" || role === "EXECUTIVE_VIEWER") {
    return true;
  }
  return Boolean(userLgaId && userLgaId === targetLgaId);
}

/** A submitter must not approve or verify their own record. */
export function isIndependentReviewer(submittedById: string, reviewerId: string): boolean {
  return submittedById !== reviewerId;
}
