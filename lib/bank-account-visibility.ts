/** Keep full bank account identifiers within the operational finance team. */
export function maskBankAccountNumber(value: string): string {
  const normalized = value.trim();
  if (!normalized) return "";
  if (normalized.length <= 4) return "*".repeat(normalized.length);
  return "*".repeat(Math.min(normalized.length - 4, 12)) + normalized.slice(-4);
}

export function canViewFullBankAccountNumber(role: string): boolean {
  return ["SUPER_ADMIN", "STATE_COORDINATOR", "FINANCE_OFFICER"].includes(role);
}
