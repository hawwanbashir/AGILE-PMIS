import { NextResponse } from "next/server";
import { VoucherStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";

const stateApprover = (role: string) => role === "SUPER_ADMIN" || role === "STATE_COORDINATOR";

export async function GET() {
  const access = await authorizeApi("finance.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const vouchers = await prisma.paymentVoucher.findMany({
      include: { expenditure: { select: { requestCode: true, title: true } }, createdBy: { select: { fullName: true } }, approvedBy: { select: { fullName: true } } },
      orderBy: { createdAt: "desc" }, take: 500,
    });
    return NextResponse.json({ vouchers });
  } catch (error) {
    console.error("Vouchers GET:", error);
    return NextResponse.json({ error: "Unable to retrieve payment vouchers." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();
    const voucherNumber = typeof body.voucherNumber === "string" ? body.voucherNumber.trim() : "";
    const payeeName = typeof body.payeeName === "string" ? body.payeeName.trim() : "";
    const purpose = typeof body.purpose === "string" ? body.purpose.trim() : "";
    const paymentMethod = typeof body.paymentMethod === "string" ? body.paymentMethod.trim().toUpperCase() : "";
    const amount = Number(body.amount);
    const expenditureId = typeof body.expenditureId === "string" && body.expenditureId ? body.expenditureId : null;
    if (!voucherNumber || voucherNumber.length > 80 || !payeeName || payeeName.length > 200 || !purpose || purpose.length > 2000 || !["BANK_TRANSFER", "CHEQUE", "CASH", "OTHER"].includes(paymentMethod) || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "Provide voucher number, payee, purpose, valid payment method and positive amount." }, { status: 400 });
    }
    const voucher = await prisma.$transaction(async tx => {
      if (expenditureId) {
        const exp = await tx.expenditureRequest.findUnique({ where: { id: expenditureId }, select: { status: true, amountApproved: true } });
        if (!exp || exp.status !== "APPROVED" || amount > Number(exp.amountApproved ?? 0)) throw new Error("EXPENDITURE_NOT_APPROVED");
      }
      const created = await tx.paymentVoucher.create({ data: { voucherNumber, payeeName, purpose, paymentMethod, amount, expenditureId, createdById: access.user.id, status: VoucherStatus.DRAFT } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "PAYMENT_VOUCHER_CREATED", entity: "PaymentVoucher", entityId: created.id, details: { voucherNumber, amount, paymentMethod } } });
      return created;
    });
    return NextResponse.json({ voucher }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "EXPENDITURE_NOT_APPROVED") return NextResponse.json({ error: "Voucher must be linked to an approved expenditure and cannot exceed its approved amount." }, { status: 409 });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "Voucher number already exists." }, { status: 409 });
    console.error("Vouchers POST:", error);
    return NextResponse.json({ error: "Unable to create payment voucher." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();
    const id = typeof body.id === "string" ? body.id : "";
    const action = typeof body.action === "string" ? body.action.toUpperCase() : "";
    if (!id || !["SUBMIT", "APPROVE", "REJECT", "MARK_PAID", "VOID"].includes(action)) return NextResponse.json({ error: "Voucher ID and valid action are required." }, { status: 400 });
    if (["APPROVE", "REJECT", "MARK_PAID", "VOID"].includes(action) && !stateApprover(access.user.role)) return NextResponse.json({ error: "State-level approval authority is required." }, { status: 403 });
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1500) : "";
    const reference = typeof body.paymentReference === "string" ? body.paymentReference.trim().slice(0, 160) : "";
    if (action === "REJECT" && !reason) return NextResponse.json({ error: "A rejection reason is required." }, { status: 400 });
    if (action === "MARK_PAID" && !reference) return NextResponse.json({ error: "A payment reference is required." }, { status: 400 });
    const voucher = await prisma.$transaction(async tx => {
      const current = await tx.paymentVoucher.findUnique({ where: { id } });
      if (!current) throw new Error("NOT_FOUND");
      const next = action === "SUBMIT" ? VoucherStatus.SUBMITTED : action === "APPROVE" ? VoucherStatus.APPROVED : action === "REJECT" ? VoucherStatus.REJECTED : action === "MARK_PAID" ? VoucherStatus.PAID : VoucherStatus.VOID;
      const allowed = (action === "SUBMIT" && current.status === VoucherStatus.DRAFT && current.createdById === access.user.id) ||
        (action === "APPROVE" && current.status === VoucherStatus.SUBMITTED) ||
        (action === "REJECT" && current.status === VoucherStatus.SUBMITTED) ||
        (action === "MARK_PAID" && current.status === VoucherStatus.APPROVED) ||
        (action === "VOID" && ([VoucherStatus.DRAFT, VoucherStatus.SUBMITTED, VoucherStatus.APPROVED] as VoucherStatus[]).includes(current.status));
      if (!allowed) throw new Error("INVALID_STATE");
      const updated = await tx.paymentVoucher.update({ where: { id }, data: { status: next, ...(action === "APPROVE" ? { approvedById: access.user.id } : {}), ...(action === "MARK_PAID" ? { paymentReference: reference, paidAt: new Date() } : {}) } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "PAYMENT_VOUCHER_" + action, entity: "PaymentVoucher", entityId: id, details: { reason: reason || null, paymentReference: reference || null } } });
      return updated;
    });
    return NextResponse.json({ voucher });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: message === "NOT_FOUND" ? "Voucher not found." : "Invalid voucher status transition." }, { status: message === "NOT_FOUND" ? 404 : 409 });
  }
}
