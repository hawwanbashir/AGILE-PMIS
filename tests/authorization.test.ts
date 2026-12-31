import test from "node:test";
import assert from "node:assert/strict";
import { UserRole } from "@prisma/client";
import { hasPermission, isIndependentReviewer } from "../lib/authorization";
import { parseMobileBearerToken } from "../lib/mobile-bearer-token";
import { isValidFiscalYearFilter, parseObservationDate } from "../lib/indicator-validation";
import { canTransitionSafeguardingCase } from "../lib/safeguarding-validation";
import { parseStrictDate } from "../lib/date-validation";
import { parseMoneyCents, formatMoneyCents } from "../lib/money-validation";
import { canViewFullBankAccountNumber, maskBankAccountNumber } from "../lib/bank-account-visibility";
import { canReviewProcurementRequisition } from "../lib/procurement-validation";
import { beneficiaryVerificationEligibility } from "../lib/beneficiary-authorization";
import {
  canAccessLga,
  canAccessSchoolLga,
  isStateWideRole,
  schoolLgaFilter,
} from "../lib/lga-authorization";

test("mobile bearer tokens parse valid authorization headers and reject malformed headers", () => {
  assert.equal(parseMobileBearerToken("Bearer abc123"), "abc123");
  assert.equal(parseMobileBearerToken("bearer abc123"), "abc123");
  assert.equal(parseMobileBearerToken(null), null);
  assert.equal(parseMobileBearerToken(""), null);
  assert.equal(parseMobileBearerToken("Basic abc123"), null);
  assert.equal(parseMobileBearerToken("Bearer abc123 extra"), null);
  assert.equal(parseMobileBearerToken("Bearer " + "a".repeat(257)), null);
});

test("state-wide roles can access any LGA", () => {
  for (const role of [UserRole.SUPER_ADMIN, UserRole.STATE_COORDINATOR, UserRole.AUDITOR, UserRole.EXECUTIVE_VIEWER]) {
    assert.equal(canAccessLga(role, null, "lga-zamfara-01"), true);
    assert.equal(isStateWideRole(role), true);
  }
});

test("LGA-scoped roles can only access their assigned LGA", () => {
  assert.equal(canAccessLga(UserRole.LGA_OFFICER, "lga-01", "lga-01"), true);
  assert.equal(canAccessLga(UserRole.LGA_OFFICER, "lga-01", "lga-02"), false);
  assert.equal(canAccessLga(UserRole.LGA_OFFICER, null, "lga-01"), false);
  assert.equal(isStateWideRole(UserRole.LGA_OFFICER), false);
});

test("school LGA filters fail closed for users without an assigned LGA", () => {
  assert.deepEqual(schoolLgaFilter({ role: UserRole.LGA_OFFICER, lgaId: "lga-01" }), { lgaId: "lga-01" });
  assert.deepEqual(schoolLgaFilter({ role: UserRole.FIELD_OFFICER, lgaId: null }), { lgaId: "__NO_ASSIGNED_LGA__" });
  assert.deepEqual(schoolLgaFilter({ role: UserRole.STATE_COORDINATOR, lgaId: null }), {});
});

test("school access rejects missing schools and enforces LGA boundaries", () => {
  const user = { role: UserRole.LGA_OFFICER, lgaId: "lga-01" };
  assert.equal(canAccessSchoolLga(user, { lgaId: "lga-01" }), true);
  assert.equal(canAccessSchoolLga(user, { lgaId: "lga-02" }), false);
  assert.equal(canAccessSchoolLga(user, null), false);
  assert.equal(canAccessSchoolLga(user, undefined), false);
});

test("safeguarding permissions are limited by role", () => {
  assert.equal(hasPermission(UserRole.SAFEGUARDING_OFFICER, "safeguarding.read"), true);
  assert.equal(hasPermission(UserRole.SAFEGUARDING_OFFICER, "safeguarding.manage"), true);
  assert.equal(hasPermission(UserRole.STATE_COORDINATOR, "safeguarding.read"), true);
  assert.equal(hasPermission(UserRole.STATE_COORDINATOR, "safeguarding.manage"), false);
  assert.equal(hasPermission(UserRole.AUDITOR, "safeguarding.read"), true);
  assert.equal(hasPermission(UserRole.AUDITOR, "safeguarding.manage"), false);
  assert.equal(hasPermission(UserRole.FIELD_OFFICER, "safeguarding.read"), false);
});

test("finance and procurement permissions follow least privilege", () => {
  assert.equal(hasPermission(UserRole.FINANCE_OFFICER, "finance.manage"), true);
  assert.equal(hasPermission(UserRole.FINANCE_OFFICER, "procurement.manage"), false);
  assert.equal(hasPermission(UserRole.PROCUREMENT_OFFICER, "procurement.manage"), true);
  assert.equal(hasPermission(UserRole.PROCUREMENT_OFFICER, "finance.manage"), false);
});

test("beneficiary verification enforces separation of duties for non-admin users", () => {
  assert.deepEqual(beneficiaryVerificationEligibility({
    registeredById: "officer-1", verifierId: "officer-1", registrationStatus: "PENDING", verifierRole: "LGA_OFFICER",
  }), { allowed: false, reason: "SELF_VERIFICATION" });
  assert.deepEqual(beneficiaryVerificationEligibility({
    registeredById: "officer-1", verifierId: "officer-2", registrationStatus: "VERIFIED", verifierRole: "LGA_OFFICER",
  }), { allowed: false, reason: "ALREADY_REVIEWED" });
  assert.deepEqual(beneficiaryVerificationEligibility({
    registeredById: "officer-1", verifierId: "officer-2", registrationStatus: "PENDING", verifierRole: "LGA_OFFICER",
  }), { allowed: true });
});

test("Super Admin can verify own and previously reviewed beneficiary records", () => {
  assert.deepEqual(beneficiaryVerificationEligibility({
    registeredById: "super-admin-1", verifierId: "super-admin-1", registrationStatus: "PENDING", verifierRole: "SUPER_ADMIN",
  }), { allowed: true });
  assert.deepEqual(beneficiaryVerificationEligibility({
    registeredById: "officer-1", verifierId: "super-admin-1", registrationStatus: "VERIFIED", verifierRole: "SUPER_ADMIN",
  }), { allowed: true });
});

test("record reviewers must be independent from submitters", () => {
  assert.equal(isIndependentReviewer("officer-1", "officer-1"), false);
  assert.equal(isIndependentReviewer("officer-1", "officer-2"), true);
});

test("indicator query fiscal years reject malformed and out-of-range values", () => {
  assert.equal(isValidFiscalYearFilter(null), true);
  assert.equal(isValidFiscalYearFilter("2026"), true);
  assert.equal(isValidFiscalYearFilter("1999"), false);
  assert.equal(isValidFiscalYearFilter("2201"), false);
  assert.equal(isValidFiscalYearFilter("20x6"), false);
  assert.equal(isValidFiscalYearFilter(""), false);
});

test("indicator observations accept real calendar dates only", () => {
  assert.equal(parseObservationDate("2026-12-21")?.toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(parseObservationDate("2026-02-29"), null);
  assert.equal(parseObservationDate("2026-13-01"), null);
  assert.equal(parseObservationDate("2026-12-21T12:00:00Z"), null);
  assert.equal(parseObservationDate(null), null);
});

test("safeguarding cases follow controlled status transitions", () => {
  assert.equal(canTransitionSafeguardingCase("RECEIVED", "TRIAGED"), true);
  assert.equal(canTransitionSafeguardingCase("TRIAGED", "ACTION_IN_PROGRESS"), true);
  assert.equal(canTransitionSafeguardingCase("ACTION_IN_PROGRESS", "REFERRED"), true);
  assert.equal(canTransitionSafeguardingCase("REFERRED", "RESOLVED"), true);
  assert.equal(canTransitionSafeguardingCase("RESOLVED", "CLOSED"), true);
  assert.equal(canTransitionSafeguardingCase("RECEIVED", "CLOSED"), false);
  assert.equal(canTransitionSafeguardingCase("CLOSED", "TRIAGED"), false);
  assert.equal(canTransitionSafeguardingCase("RESOLVED", "ACTION_IN_PROGRESS"), false);
  assert.equal(canTransitionSafeguardingCase("RECEIVED", "UNKNOWN"), false);
});

test("operational dates reject impossible calendar dates and timezone-less timestamps", () => {
  assert.equal(parseStrictDate("2026-12-21")?.toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(parseStrictDate("2024-02-29")?.toISOString(), "2024-02-29T00:00:00.000Z");
  assert.equal(parseStrictDate("2026-02-29"), null);
  assert.equal(parseStrictDate("2026-04-31"), null);
  assert.equal(parseStrictDate("2026-13-01"), null);
  assert.equal(parseStrictDate("2026-12-21T12:30:00Z")?.toISOString(), "2026-12-21T12:30:00.000Z");
  assert.equal(parseStrictDate("2026-12-21T12:30:00"), null);
  assert.equal(parseStrictDate("not-a-date"), null);
  assert.equal(parseStrictDate(null), null);
});

test("financial amounts use exact cents and reject malformed precision", () => {
  assert.equal(parseMoneyCents("125.50"), 12550n);
  assert.equal(parseMoneyCents("125"), 12500n);
  assert.equal(parseMoneyCents(0.01), 1n);
  assert.equal(parseMoneyCents("0.00"), 0n);
  assert.equal(parseMoneyCents("12.345"), null);
  assert.equal(parseMoneyCents("1,000.00"), null);
  assert.equal(parseMoneyCents("-1.00"), null);
  assert.equal(parseMoneyCents("01.00"), null);
  assert.equal(parseMoneyCents("1000000000000.00"), null);
  assert.equal(parseMoneyCents(null), null);
  assert.equal(formatMoneyCents(123456n), "1234.56");
});

test("bank account identifiers are masked outside the operational finance team", () => {
  assert.equal(maskBankAccountNumber("0123456789"), "******6789");
  assert.equal(maskBankAccountNumber("1234"), "****");
  assert.equal(maskBankAccountNumber(""), "");
  assert.equal(canViewFullBankAccountNumber(UserRole.FINANCE_OFFICER), true);
  assert.equal(canViewFullBankAccountNumber(UserRole.STATE_COORDINATOR), true);
  assert.equal(canViewFullBankAccountNumber(UserRole.AUDITOR), false);
  assert.equal(canViewFullBankAccountNumber(UserRole.EXECUTIVE_VIEWER), false);
});

test("procurement requisitions require independent approval and rejection", () => {
  assert.equal(canReviewProcurementRequisition("requester-1", "reviewer-2"), true);
  assert.equal(canReviewProcurementRequisition("requester-1", "requester-1"), false);
  assert.equal(canReviewProcurementRequisition("", "reviewer-2"), false);
  assert.equal(canReviewProcurementRequisition("requester-1", ""), false);
});


import { validateSupplierInput } from "../lib/supplier-validation";

test("supplier registration validates required fields, lengths and optional email", () => {
  assert.deepEqual(validateSupplierInput({ supplierCode: "SUP-01", name: "Supplier One" }), {
    ok: true,
    value: {
      supplierCode: "SUP-01", name: "Supplier One", registrationNumber: null,
      email: null, phone: null, address: null, category: null,
    },
  });
  assert.equal(validateSupplierInput(null).ok, false);
  assert.equal(validateSupplierInput({ supplierCode: "", name: "Supplier" }).ok, false);
  assert.equal(validateSupplierInput({ supplierCode: "SUP-01", name: "Supplier", email: "not-an-email" }).ok, false);
  assert.equal(validateSupplierInput({ supplierCode: "S".repeat(61), name: "Supplier" }).ok, false);
  assert.equal(validateSupplierInput({ supplierCode: "SUP-01", name: "Supplier", phone: 123 }).ok, false);
  assert.equal(validateSupplierInput({ supplierCode: "SUP-01", name: "Supplier", email: "procurement@example.org" }).ok, true);
});
