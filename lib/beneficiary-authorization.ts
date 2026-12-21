export type BeneficiaryVerificationEligibility = {
  allowed: boolean;
  reason?: "SELF_VERIFICATION" | "ALREADY_REVIEWED";
};

/**
 * A registration must be reviewed by someone other than its creator, and
 * only pending registrations can enter the initial verification decision.
 */
export function beneficiaryVerificationEligibility(input: {
  registeredById: string;
  verifierId: string;
  registrationStatus: string;
}): BeneficiaryVerificationEligibility {
  if (input.registeredById === input.verifierId) {
    return { allowed: false, reason: "SELF_VERIFICATION" };
  }
  if (input.registrationStatus !== "PENDING") {
    return { allowed: false, reason: "ALREADY_REVIEWED" };
  }
  return { allowed: true };
}
