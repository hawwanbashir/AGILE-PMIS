import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const route = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("ledger journals enforce exact money, balanced lines and duplicate protection", () => {
  const source = route("app/api/finance/ledger/route.ts");

  assert.match(source, /authorizeApi\("finance\.read"\)/);
  assert.match(source, /authorizeApi\("finance\.manage"\)/);
  assert.match(source, /parseStrictDate\(body\.transactionDate\)/);
  assert.match(source, /const cents = \(value: unknown\)/);
  assert.match(source, /\(debit !== credit \|\| debit <= 0n\)/);
  assert.match(source, /pg_advisory_xact_lock/);
  assert.match(source, /JOURNAL_EXISTS/);
  assert.match(source, /status: "DRAFT"/);
  assert.match(source, /LEDGER_JOURNAL_CREATED/);
});

test("ledger posting and reversal require state-level independent approval", () => {
  const source = route("app/api/finance/ledger/route.ts");

  assert.match(source, /const stateApprover = .*SUPER_ADMIN.*STATE_COORDINATOR/);
  assert.match(source, /if \(!stateApprover\(access\.user\.role\)\)/);
  assert.match(source, /row\.createdById === access\.user\.id/);
  assert.match(source, /row\.postedById === access\.user\.id/);
  assert.match(source, /status: action === "POST" \? "POSTED" : "REVERSED"/);
  assert.match(source, /LEDGER_JOURNAL_" \+ action/);
});

test("payment vouchers are tied to approved expenditure and remaining allocation", () => {
  const source = route("app/api/finance/vouchers/route.ts");

  assert.match(source, /authorizeApi\("finance\.read"\)/);
  assert.match(source, /authorizeApi\("finance\.manage"\)/);
  assert.match(source, /isStateWideRole\(access\.user\.role\)/);
  assert.match(source, /FOR UPDATE/);
  assert.match(source, /exp\.status !== "APPROVED"/);
  assert.match(source, /used \+ amount > approved/);
  assert.match(source, /EXPENDITURE_LIMIT/);
  assert.match(source, /isIndependentReviewer\(current\.createdById, access\.user\.id\)/);
  assert.match(source, /PAYMENT_VOUCHER_" \+ action/);
  assert.match(source, /paymentReference: reference/);
});

test("expenditure review prevents self-approval and overspending", () => {
  const source = route("app/api/finance/expenditure-requests/route.ts");

  assert.match(source, /authorizeApi\("finance\.read"\)/);
  assert.match(source, /authorizeApi\("finance\.manage"\)/);
  assert.match(source, /requestedById === access\.user\.id/);
  assert.match(source, /SELF_REVIEW/);
  assert.match(source, /FOR UPDATE/);
  assert.match(source, /committed \+ approved > budget/);
  assert.match(source, /BUDGET_EXCEEDED/);
  assert.match(source, /EXPENDITURE_REQUEST_" \+ status/);
});
