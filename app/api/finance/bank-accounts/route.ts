import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canViewFullBankAccountNumber, maskBankAccountNumber } from "@/lib/bank-account-visibility";

const text = (value: unknown, max = 200) => typeof value === "string" ? value.trim() : "";
const parseSignedCents = (value: unknown): bigint | null => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  if (!/^-?(?:0|[1-9]\\d{0,15})(?:\\.\\d{1,2})?$/.test(raw)) return null;
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [whole, fraction = ""] = unsigned.split(".");
  const amount = BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
  return negative ? -amount : amount;
};
const formatCents = (value: bigint) => {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
};
const safeAccount = (row: { accountNumber: string }, role: string) => ({
  ...row,
  accountNumber: canViewFullBankAccountNumber(role) ? row.accountNumber : maskBankAccountNumber(row.accountNumber),
});

export async function GET() {
  const access = await authorizeApi("finance.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const rows = await prisma.financeBankAccount.findMany({
      where: { active: true },
      select: { id: true, accountName: true, bankName: true, accountNumber: true, currency: true, openingBalance: true, active: true, createdAt: true },
      orderBy: { bankName: "asc" },
    });
    return NextResponse.json({ bankAccounts: rows.map(row => safeAccount(row, access.user.role)) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Bank accounts GET:", error);
    return NextResponse.json({ error: "Unable to retrieve bank accounts." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
    const input = body as Record<string, unknown>;
    const accountName = text(input.accountName, 200);
    const bankName = text(input.bankName, 200);
    const accountNumber = text(input.accountNumber, 34);
    const currency = input.currency === undefined || input.currency === "" ? "NGN" : text(input.currency, 3).toUpperCase();
    const openingCents = parseSignedCents(input.openingBalance ?? "0");
    if (!accountName || accountName.length > 200 || !bankName || bankName.length > 200 ||
        !/^[A-Za-z0-9][A-Za-z0-9 -]{2,33}$/.test(accountNumber) ||
        !/^[A-Z]{3}$/.test(currency) || openingCents === null) {
      return NextResponse.json({ error: "Provide a valid account name, bank, account number, three-letter currency and opening balance with at most two decimal places." }, { status: 400 });
    }
    const created = await prisma.$transaction(async tx => {
      const row = await tx.financeBankAccount.create({
        data: { accountName, bankName, accountNumber, currency, openingBalance: formatCents(openingCents) },
        select: { id: true, accountName: true, bankName: true, accountNumber: true, currency: true, openingBalance: true, active: true, createdAt: true },
      });
      await tx.auditLog.create({
        data: { userId: access.user.id, action: "FINANCE_BANK_ACCOUNT_CREATED", entity: "FinanceBankAccount", entityId: row.id, details: { bankName, accountName, currency } },
      });
      return row;
    });
    return NextResponse.json({ bankAccount: safeAccount(created, access.user.role) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "A bank account with these details already exists." }, { status: 409 });
    }
    console.error("Bank accounts POST:", error);
    return NextResponse.json({ error: "Unable to create bank account." }, { status: 500 });
  }
}
