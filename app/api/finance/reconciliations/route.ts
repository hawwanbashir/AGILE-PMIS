import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canViewFullBankAccountNumber, maskBankAccountNumber } from "@/lib/bank-account-visibility";
import { parseStrictDate } from "@/lib/date-validation";
import { parseMoneyCents, formatMoneyCents } from "@/lib/money-validation";

const s = (value: unknown, max = 1000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const parseBalanceCents = (value: unknown): bigint | null => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  if (!/^-?(?:0|[1-9]\\d{0,11})(?:\\.\\d{1,2})?$/.test(raw)) return null;
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [whole, fraction = ""] = unsigned.split(".");
  const cents = BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
  return negative ? -cents : cents;
};
const formatBalanceCents = (value: bigint): string => {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
};

export async function GET(req: Request) {
  const access = await authorizeApi("finance.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const id = new URL(req.url).searchParams.get("bankAccountId");
    const rows = await prisma.bankReconciliation.findMany({
      where: id ? { bankAccountId: id } : undefined,
      include: {
        bankAccount: { select: { bankName: true, accountName: true, accountNumber: true } },
        preparedBy: { select: { fullName: true } },
        reviewedBy: { select: { fullName: true } },
      },
      orderBy: { statementEnd: "desc" },
      take: 500,
    });
    return NextResponse.json({ reconciliations: rows.map(row => ({
      ...row,
      bankAccount: {
        ...row.bankAccount,
        accountNumber: canViewFullBankAccountNumber(access.user.role)
          ? row.bankAccount.accountNumber
          : maskBankAccountNumber(row.bankAccount.accountNumber),
      },
    })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Bank reconciliation GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve reconciliations." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "A valid JSON object is required." }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    const bankAccountId = s(input.bankAccountId, 80);
    const start = parseStrictDate(input.statementStart);
    const end = parseStrictDate(input.statementEnd);
    const statement = parseBalanceCents(input.statementClosingBalance);
    const book = parseBalanceCents(input.bookClosingBalance);
    if (!bankAccountId || !start || !end || end < start || statement === null || book === null) {
      return NextResponse.json({ error: "Select a bank account, valid statement dates and valid closing balances with no more than two decimal places." }, { status: 400 });
    }

    const row = await prisma.$transaction(async tx => {
      const account = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "FinanceBankAccount"
        WHERE "id" = ${bankAccountId} AND "active" = TRUE
        FOR UPDATE
      `;
      if (!account[0]) throw new Error("ACCOUNT_NOT_FOUND");
      const duplicate = await tx.bankReconciliation.findFirst({
        where: { bankAccountId, statementStart: start, statementEnd: end },
        select: { id: true },
      });
      if (duplicate) throw new Error("PERIOD_EXISTS");
      const difference = statement - book;
      const created = await tx.bankReconciliation.create({
        data: {
          bankAccountId, statementStart: start, statementEnd: end,
          statementClosingBalance: formatBalanceCents(statement),
          bookClosingBalance: formatBalanceCents(book),
          difference: formatBalanceCents(difference),
          preparedById: access.user.id, status: "DRAFT",
        },
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id, action: "BANK_RECONCILIATION_CREATED",
          entity: "BankReconciliation", entityId: created.id,
          details: { bankAccountId, statementEnd: end.toISOString(), difference: formatMoneyCents(difference) },
        },
      });
      return created;
    });
    return NextResponse.json({ reconciliation: row }, { status: 201 });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({
      error: message === "ACCOUNT_NOT_FOUND" ? "Active bank account not found." :
        message === "PERIOD_EXISTS" ? "A reconciliation already exists for this account and period." :
        "Unable to create reconciliation.",
    }, { status: message === "ACCOUNT_NOT_FOUND" ? 404 : message === "PERIOD_EXISTS" ? 409 : 500 });
  }
}

export async function PATCH(req: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "A valid JSON object is required." }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    const id = s(input.id, 80);
    const action = s(input.action, 20).toUpperCase();
    const note = s(input.reviewNote, 1500) || null;
    if (!id || !["SUBMIT", "RECONCILE", "DISPUTE"].includes(action)) {
      return NextResponse.json({ error: "Choose a valid reconciliation action." }, { status: 400 });
    }
    if (["RECONCILE", "DISPUTE"].includes(action) && !["SUPER_ADMIN", "STATE_COORDINATOR"].includes(access.user.role)) {
      return NextResponse.json({ error: "State-level review authority is required." }, { status: 403 });
    }
    if (action === "DISPUTE" && !note) {
      return NextResponse.json({ error: "A review note is required when disputing a reconciliation." }, { status: 400 });
    }
    const row = await prisma.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{ id: string; preparedById: string; status: string; difference: string }>>`
        SELECT "id", "preparedById", "status"::text AS "status", "difference"::text AS "difference"
        FROM "BankReconciliation" WHERE "id" = ${id} FOR UPDATE
      `;
      const current = locked[0];
      if (!current) throw new Error("NOT_FOUND");
      const expected = action === "SUBMIT" ? "DRAFT" : "IN_REVIEW";
      if (current.status !== expected) throw new Error("INVALID_STATE");
      if (action === "SUBMIT" && current.preparedById !== access.user.id &&
          !["SUPER_ADMIN", "STATE_COORDINATOR"].includes(access.user.role)) throw new Error("OWNER_ONLY");
      if (["RECONCILE", "DISPUTE"].includes(action) && current.preparedById === access.user.id) throw new Error("SELF_REVIEW");
      const difference = parseBalanceCents(current.difference);
      if (difference === null) throw new Error("INVALID_DIFFERENCE");
      if (action === "RECONCILE" && difference !== 0n) throw new Error("DIFFERENCE_REMAINS");
      const status = action === "SUBMIT" ? "IN_REVIEW" : action === "RECONCILE" ? "RECONCILED" : "DISPUTED";
      const updated = await tx.bankReconciliation.update({
        where: { id },
        data: {
          status,
          reviewedById: action === "SUBMIT" ? undefined : access.user.id,
          reviewNote: note,
          reconciledAt: action === "RECONCILE" ? new Date() : null,
        },
      });
      await tx.auditLog.create({
        data: { userId: access.user.id, action: "BANK_RECONCILIATION_" + status, entity: "BankReconciliation", entityId: id, details: { reviewNote: note } },
      });
      return updated;
    });
    return NextResponse.json({ reconciliation: row });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
    const message = error instanceof Error ? error.message : "";
    const status = message === "NOT_FOUND" ? 404 :
      message === "OWNER_ONLY" || message === "SELF_REVIEW" ? 403 :
      message === "DIFFERENCE_REMAINS" || message === "INVALID_STATE" ? 409 : 500;
    const errorText = message === "NOT_FOUND" ? "Reconciliation not found." :
      message === "OWNER_ONLY" ? "Only the preparer or state reviewer may submit this reconciliation." :
      message === "SELF_REVIEW" ? "The preparer cannot review their own reconciliation." :
      message === "DIFFERENCE_REMAINS" ? "A reconciliation with an outstanding balance difference must be disputed, not marked reconciled." :
      "Invalid reconciliation state transition.";
    if (status === 500) console.error("Bank reconciliation PATCH error:", error);
    return NextResponse.json({ error: errorText }, { status });
  }
}
