import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { parseStrictDate } from "@/lib/date-validation";

const stateApprover = (role: string) => role === "SUPER_ADMIN" || role === "STATE_COORDINATOR";
const cents = (value: unknown): bigint | null => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  if (!/^(?:0|[1-9]\\d{0,15})(?:\\.\\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
};
const money = (value: bigint) => `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
const jsonObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export async function GET(request: Request) {
  const access = await authorizeApi("finance.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const url = new URL(request.url);
    const journalNumber = url.searchParams.get("journalNumber")?.trim();
    const entries = await prisma.financeLedgerEntry.findMany({
      where: journalNumber ? { journalNumber } : undefined,
      orderBy: [{ transactionDate: "desc" }, { journalNumber: "desc" }, { createdAt: "asc" }],
      take: 1000,
    });
    return NextResponse.json({ entries }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Ledger GET:", error);
    return NextResponse.json({ error: "Unable to retrieve ledger entries." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 }); }
    if (!jsonObject(body)) return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
    const journalNumber = typeof body.journalNumber === "string" ? body.journalNumber.trim() : "";
    const transactionDate = parseStrictDate(body.transactionDate);
    const lines = Array.isArray(body.entries) ? body.entries : [];
    if (!journalNumber || journalNumber.length > 80 || !transactionDate || lines.length < 2 || lines.length > 100) {
      return NextResponse.json({ error: "Provide a journal number, real transaction date and between 2 and 100 journal lines." }, { status: 400 });
    }
    if (lines.some(line => !jsonObject(line))) return NextResponse.json({ error: "Every journal line must be a JSON object." }, { status: 400 });
    const parsed = lines.map(line => ({
      accountCode: typeof line.accountCode === "string" ? line.accountCode.trim() : "",
      accountName: typeof line.accountName === "string" ? line.accountName.trim() : "",
      description: typeof line.description === "string" ? line.description.trim() : "",
      debit: cents(line.debit ?? "0"),
      credit: cents(line.credit ?? "0"),
    }));
    if (parsed.some(line =>
      !line.accountCode || line.accountCode.length > 60 || !line.accountName || line.accountName.length > 200 ||
      !line.description || line.description.length > 1000 || line.debit === null || line.credit === null ||
      (line.debit > 0n && line.credit > 0n) || (line.debit === 0n && line.credit === 0n))) {
      return NextResponse.json({ error: "Each journal line needs valid account details, a description and exactly one positive debit or credit (maximum 2 decimal places)." }, { status: 400 });
    }
    const debit = parsed.reduce((sum, line) => sum + (line.debit ?? 0n), 0n);
    const credit = parsed.reduce((sum, line) => sum + (line.credit ?? 0n), 0n);
    if (debit !== credit || debit <= 0n) return NextResponse.json({ error: "Journal is not balanced: total debits must equal total credits." }, { status: 400 });

    const created = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${journalNumber}))`;
      const exists = await tx.financeLedgerEntry.findFirst({ where: { journalNumber }, select: { id: true } });
      if (exists) throw new Error("JOURNAL_EXISTS");
      const entries = await tx.financeLedgerEntry.createManyAndReturn({
        data: parsed.map(line => ({
          journalNumber, transactionDate, accountCode: line.accountCode, accountName: line.accountName,
          description: line.description, debit: money(line.debit ?? 0n), credit: money(line.credit ?? 0n),
          createdById: access.user.id, status: "DRAFT",
        })),
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id, action: "LEDGER_JOURNAL_CREATED", entity: "FinanceLedgerEntry",
          entityId: entries[0]?.id, details: { journalNumber, lineCount: entries.length, debit: money(debit), credit: money(credit) },
        },
      });
      return entries;
    });
    return NextResponse.json({ entries: created }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "JOURNAL_EXISTS") return NextResponse.json({ error: "Journal number already exists." }, { status: 409 });
    console.error("Ledger POST:", error);
    return NextResponse.json({ error: "Unable to create ledger journal." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  if (!stateApprover(access.user.role)) return NextResponse.json({ error: "Only state-level finance approvers may post or reverse journals." }, { status: 403 });
  try {
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 }); }
    if (!jsonObject(body)) return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
    const journalNumber = typeof body.journalNumber === "string" ? body.journalNumber.trim() : "";
    const action = typeof body.action === "string" ? body.action.trim().toUpperCase() : "";
    if (!journalNumber || journalNumber.length > 80 || !["POST", "REVERSE"].includes(action)) {
      return NextResponse.json({ error: "Journal number and POST or REVERSE action are required." }, { status: 400 });
    }
    const entries = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${journalNumber}))`;
      const rows = await tx.financeLedgerEntry.findMany({ where: { journalNumber }, orderBy: { createdAt: "asc" } });
      if (rows.length < 2) throw new Error("NOT_FOUND");
      if (action === "POST" && rows.some(row => row.createdById === access.user.id)) throw new Error("SELF_APPROVAL");
      if (action === "REVERSE" && rows.some(row => row.postedById === access.user.id)) throw new Error("SELF_REVERSAL");
      const expected = action === "POST" ? "DRAFT" : "POSTED";
      if (rows.some(row => row.status !== expected)) throw new Error("INVALID_STATE");
      const debit = rows.reduce((sum, row) => sum + (cents(String(row.debit)) ?? -1n), 0n);
      const credit = rows.reduce((sum, row) => sum + (cents(String(row.credit)) ?? -1n), 0n);
      if (debit < 0n || credit < 0n || debit !== credit || debit === 0n) throw new Error("UNBALANCED");
      const updated = await tx.financeLedgerEntry.updateMany({
        where: { journalNumber, status: expected },
        data: { status: action === "POST" ? "POSTED" : "REVERSED", ...(action === "POST" ? { postedById: access.user.id, postedAt: new Date() } : {}) },
      });
      if (updated.count !== rows.length) throw new Error("INVALID_STATE");
      await tx.auditLog.create({
        data: {
          userId: access.user.id, action: "LEDGER_JOURNAL_" + action, entity: "FinanceLedgerEntry",
          entityId: rows[0].id, details: { journalNumber, lineCount: rows.length, debit: money(debit), credit: money(credit) },
        },
      });
      return tx.financeLedgerEntry.findMany({ where: { journalNumber }, orderBy: { createdAt: "asc" } });
    });
    return NextResponse.json({ entries });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status = message === "NOT_FOUND" ? 404 : message === "SELF_APPROVAL" || message === "SELF_REVERSAL" ? 403 :
      message === "INVALID_STATE" || message === "UNBALANCED" ? 409 : 500;
    const errorText = message === "NOT_FOUND" ? "Journal not found." : message === "UNBALANCED" ? "Journal is not balanced." :
      message === "SELF_APPROVAL" ? "The journal creator cannot post their own journal." :
      message === "SELF_REVERSAL" ? "The journal poster cannot reverse their own journal." :
      message === "INVALID_STATE" ? "Invalid journal state transition." : "Unable to update ledger journal.";
    if (status === 500) console.error("Ledger PATCH:", error);
    return NextResponse.json({ error: errorText }, { status });
  }
}
