import { NextResponse } from "next/server";
import { VoucherStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isIndependentReviewer } from "@/lib/authorization";
import { isStateWideRole } from "@/lib/lga-authorization";

const stateApprover = (role: string) => role === "SUPER_ADMIN" || role === "STATE_COORDINATOR";
const cents = (value: unknown): bigint | null => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
};
const money = (value: bigint) => `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;

export async function GET() {
  const access = await authorizeApi("finance.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const vouchers = await prisma.paymentVoucher.findMany({
      where: isStateWideRole(access.user.role) ? undefined : { expenditure: { allocation: { lgaId: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" } } },
      include: { expenditure: { select: { requestCode: true, title: true } }, createdBy: { select: { fullName: true } }, approvedBy: { select: { fullName: true } } },
      orderBy: { createdAt: "desc" }, take: 500,
    });
    return NextResponse.json({ vouchers }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Vouchers GET:", error);
    return NextResponse.json({ error: "Unable to retrieve payment vouchers." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid JSON object is required." }, { status: 400 });
    const input = body as Record<string, unknown>;
    const voucherNumber = typeof input.voucherNumber === "string" ? input.voucherNumber.trim().slice(0, 80) : "";
    const payeeName = typeof input.payeeName === "string" ? input.payeeName.trim().slice(0, 200) : "";
    const purpose = typeof input.purpose === "string" ? input.purpose.trim().slice(0, 2000) : "";
    const paymentMethod = typeof input.paymentMethod === "string" ? input.paymentMethod.trim().toUpperCase() : "";
    const amount = cents(input.amount);
    const expenditureId = typeof input.expenditureId === "string" && input.expenditureId.trim() ? input.expenditureId.trim() : null;
    if ((!isStateWideRole(access.user.role) && !expenditureId) || !voucherNumber || !payeeName || !purpose ||
        !["BANK_TRANSFER", "CHEQUE", "CASH", "OTHER"].includes(paymentMethod) ||
        amount === null || amount <= 0n) {
      return NextResponse.json({ error: "Provide voucher number, payee, purpose, valid payment method and a positive amount with at most 2 decimal places." }, { status: 400 });
    }

    const voucher = await prisma.$transaction(async tx => {
      if (expenditureId) {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "ExpenditureRequest" WHERE "id" = ${expenditureId} FOR UPDATE
        `;
        if (!locked.length) throw new Error("EXPENDITURE_NOT_FOUND");
        const exp = await tx.expenditureRequest.findUnique({ where: { id: expenditureId }, select: { status: true, amountApproved: true, allocation: { select: { lgaId: true } } } });
        if (!exp || exp.status !== "APPROVED" || exp.amountApproved === null) throw new Error("EXPENDITURE_NOT_APPROVED");
        if (!isStateWideRole(access.user.role) && exp.allocation.lgaId !== access.user.lgaId) throw new Error("FORBIDDEN");
        const approved = cents(String(exp.amountApproved));
        const existing = await tx.$queryRaw<Array<{ total: string }>>`
          SELECT COALESCE(SUM("amount"), 0)::text AS "total"
          FROM "PaymentVoucher" WHERE "expenditureId" = ${expenditureId} AND "status" <> 'VOID'
        `;
        const used = cents(existing[0]?.total ?? "0");
        if (approved === null || used === null || used + amount > approved) throw new Error("EXPENDITURE_LIMIT");
      }
      const created = await tx.paymentVoucher.create({
        data: { voucherNumber, payeeName, purpose, paymentMethod, amount: money(amount), expenditureId, createdById: access.user.id, status: VoucherStatus.DRAFT },
      });
      await tx.auditLog.create({
        data: { userId: access.user.id, action: "PAYMENT_VOUCHER_CREATED", entity: "PaymentVoucher", entityId: created.id,
          details: { voucherNumber, amount: money(amount), paymentMethod, expenditureId } },
      });
      return created;
    });
    return NextResponse.json({ voucher }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
    const message = error instanceof Error ? error.message : "";
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You cannot create a voucher for an expenditure outside your assigned LGA." }, { status: 403 });
    if (message === "EXPENDITURE_NOT_FOUND") return NextResponse.json({ error: "Linked expenditure request not found." }, { status: 404 });
    if (message === "EXPENDITURE_NOT_APPROVED") return NextResponse.json({ error: "Voucher must be linked to an approved expenditure request." }, { status: 409 });
    if (message === "EXPENDITURE_LIMIT") return NextResponse.json({ error: "Voucher amount exceeds the remaining approved expenditure balance." }, { status: 409 });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "Voucher number already exists." }, { status: 409 });
    console.error("Vouchers POST:", error);
    return NextResponse.json({ error: "Unable to create payment voucher." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid JSON object is required." }, { status: 400 });
    const input = body as Record<string, unknown>;
    const id = typeof input.id === "string" ? input.id.trim() : "";
    const action = typeof input.action === "string" ? input.action.toUpperCase() : "";
    if (!id || !["SUBMIT", "APPROVE", "REJECT", "MARK_PAID", "VOID"].includes(action)) return NextResponse.json({ error: "Voucher ID and valid action are required." }, { status: 400 });
    if (["APPROVE", "REJECT", "MARK_PAID", "VOID"].includes(action) && !stateApprover(access.user.role)) return NextResponse.json({ error: "State-level approval authority is required." }, { status: 403 });
    const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 1500) : "";
    const reference = typeof input.paymentReference === "string" ? input.paymentReference.trim().slice(0, 160) : "";
    if ((action === "REJECT" || action === "VOID") && !reason) return NextResponse.json({ error: action === "REJECT" ? "A rejection reason is required." : "A reason is required to void a voucher." }, { status: 400 });
    if (action === "MARK_PAID" && !reference) return NextResponse.json({ error: "A payment reference is required." }, { status: 400 });

    const voucher = await prisma.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: string; createdById: string; lgaId: string | null }>>`
        SELECT p."id", p."status"::text, p."createdById", b."lgaId" FROM "PaymentVoucher" p LEFT JOIN "ExpenditureRequest" e ON e."id" = p."expenditureId" LEFT JOIN "BudgetAllocation" b ON b."id" = e."allocationId" WHERE p."id" = ${id} FOR UPDATE OF p
      `;
      const current = locked[0];
      if (!current) throw new Error("NOT_FOUND");
      if (!isStateWideRole(access.user.role) && current.lgaId !== access.user.lgaId) throw new Error("FORBIDDEN");
      if (["APPROVE", "REJECT"].includes(action) && !isIndependentReviewer(current.createdById, access.user.id)) throw new Error("SELF_APPROVAL");
      const next = action === "SUBMIT" ? VoucherStatus.SUBMITTED : action === "APPROVE" ? VoucherStatus.APPROVED :
        action === "REJECT" ? VoucherStatus.REJECTED : action === "MARK_PAID" ? VoucherStatus.PAID : VoucherStatus.VOID;
      const allowed =
        (action === "SUBMIT" && current.status === VoucherStatus.DRAFT && current.createdById === access.user.id) ||
        (action === "APPROVE" && current.status === VoucherStatus.SUBMITTED) ||
        (action === "REJECT" && current.status === VoucherStatus.SUBMITTED) ||
        (action === "MARK_PAID" && current.status === VoucherStatus.APPROVED) ||
        (action === "VOID" && ([VoucherStatus.DRAFT, VoucherStatus.SUBMITTED, VoucherStatus.APPROVED] as VoucherStatus[]).includes(current.status as VoucherStatus));
      if (!allowed) throw new Error("INVALID_STATE");
      const updated = await tx.paymentVoucher.update({
        where: { id },
        data: { status: next, ...(action === "APPROVE" ? { approvedById: access.user.id } : {}),
          ...(action === "MARK_PAID" ? { paymentReference: reference, paidAt: new Date() } : {}) },
      });
      await tx.auditLog.create({
        data: { userId: access.user.id, action: "PAYMENT_VOUCHER_" + action, entity: "PaymentVoucher", entityId: id,
          details: { reason: reason || null, paymentReference: reference || null } },
      });
      return updated;
    });
    return NextResponse.json({ voucher }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
    const message = error instanceof Error ? error.message : "";
    const status = message === "NOT_FOUND" ? 404 : message === "SELF_APPROVAL" || message === "FORBIDDEN" ? 403 : message === "INVALID_STATE" ? 409 : 500;
    return NextResponse.json({ error: message === "NOT_FOUND" ? "Voucher not found." :
      message === "SELF_APPROVAL" ? "The voucher creator cannot approve or reject their own voucher." :
      message === "FORBIDDEN" ? "You cannot access a voucher outside your assigned LGA." :
      message === "INVALID_STATE" ? "Invalid voucher status transition." : "Unable to update payment voucher." }, { status });
  }
}
