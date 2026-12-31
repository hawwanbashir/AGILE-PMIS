export type BeneficiaryVerificationEligibility = {
  allowed: boolean;
  reason?: "SELF_VERIFICATION" | "ALREADY_REVIEWED";
};

/**
 * Non-admin users must independently review pending registrations. Super Admin
 * may verify their own or previously reviewed records under system-wide authority.
 */
export function beneficiaryVerificationEligibility(input: {
  registeredById: string;
  verifierId: string;
  registrationStatus: string;
  verifierRole?: string;
}): BeneficiaryVerificationEligibility {
  if (input.verifierRole === "SUPER_ADMIN") return { allowed: true };
  if (input.registeredById === input.verifierId) {
    return { allowed: false, reason: "SELF_VERIFICATION" };
  }
  if (input.registrationStatus !== "PENDING") {
    return { allowed: false, reason: "ALREADY_REVIEWED" };
  }
  return { allowed: true };
}
