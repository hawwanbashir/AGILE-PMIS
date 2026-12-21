import { NextResponse } from "next/server";
import { ExpenditureStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";
import { parseMoneyCents, formatMoneyCents } from "@/lib/money-validation";

export async function GET(request: Request) {
  const access = await authorizeApi("finance.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const allocationId = searchParams.get("allocationId");
    const where: Record<string, unknown> = {};
    if (allocationId) where.allocationId = allocationId;
    if (!["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(access.user.role)) {
      where.allocation = { lgaId: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" };
    }
    const requests = await prisma.expenditureRequest.findMany({ where, include: { allocation: { select: { id: true, allocationCode: true, fiscalYear: true, lgaId: true, allocatedAmount: true } }, requestedBy: { select: { id: true, fullName: true } }, reviewedBy: { select: { id: true, fullName: true } } }, orderBy: { createdAt: "desc" }, take: 500 });
    return NextResponse.json({ requests });
  } catch (error) {
    console.error("Expenditure GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve expenditure requests." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
    const payload = body as Record<string, unknown>;
    const requestCode = typeof payload.requestCode === "string" ? payload.requestCode.trim() : "";
    const allocationId = typeof payload.allocationId === "string" ? payload.allocationId : "";
    const title = typeof payload.title === "string" ? payload.title.trim() : "";
    const justification = typeof payload.justification === "string" ? payload.justification.trim() : "";
    const amount = parseMoneyCents(payload.amountRequested);
    if (!requestCode || requestCode.length > 60 || !allocationId || !title || title.length > 200 || !justification || justification.length > 5000 || amount === null || amount <= 0n) return NextResponse.json({ error: "Provide request code, allocation, title, justification and a positive amount." }, { status: 400 });
    const allocation = await prisma.budgetAllocation.findUnique({ where: { id: allocationId }, select: { id: true, lgaId: true, status: true } });
    if (!allocation) return NextResponse.json({ error: "Budget allocation was not found." }, { status: 404 });
    if (allocation.status !== "APPROVED") return NextResponse.json({ error: "Expenditure requests require an approved budget allocation." }, { status: 409 });
    if (allocation.lgaId && !canAccessLga(access.user.role, access.user.lgaId, allocation.lgaId)) return NextResponse.json({ error: "You cannot request expenditure against this allocation." }, { status: 403 });
    const created = await prisma.$transaction(async tx => {
      const item = await tx.expenditureRequest.create({ data: { requestCode, allocationId, title, justification, amountRequested: formatMoneyCents(amount), requestedById: access.user.id, status: "SUBMITTED", submittedAt: new Date() } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "EXPENDITURE_REQUEST_CREATED", entity: "ExpenditureRequest", entityId: item.id, details: { requestCode, allocationId, amountRequested: formatMoneyCents(amount) } } });
      return item;
    });
    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "Request code already exists." }, { status: 409 });
    console.error("Expenditure POST error:", error);
    return NextResponse.json({ error: "Unable to create expenditure request." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  if (access.user.role !== "SUPER_ADMIN" && access.user.role !== "STATE_COORDINATOR") {
    return NextResponse.json({ error: "Only state-level approvers can review expenditure requests." }, { status: 403 });
  }

  const cents = parseMoneyCents;
  const money = formatMoneyCents;

  try {
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
    const payload = body as Record<string, unknown>;
    const id = typeof payload.id === "string" ? payload.id.trim() : "";
    const status = payload.status as ExpenditureStatus;
    const reviewComment = typeof payload.reviewComment === "string" ? payload.reviewComment.trim().slice(0, 2000) : "";
    const approvedInput = payload.amountApproved === undefined ? undefined : cents(payload.amountApproved);
    if (!id || (status !== ExpenditureStatus.APPROVED && status !== ExpenditureStatus.REJECTED)) {
      return NextResponse.json({ error: "Request ID and APPROVED or REJECTED status are required." }, { status: 400 });
    }
    if (payload.amountApproved !== undefined && approvedInput === null) {
      return NextResponse.json({ error: "Approved amount must be a non-negative amount with at most two decimal places." }, { status: 400 });
    }
    if (status === ExpenditureStatus.REJECTED && !reviewComment) {
      return NextResponse.json({ error: "A rejection reason is required." }, { status: 400 });
    }

    const updated = await prisma.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{
        id: string; allocationId: string; requestedById: string; status: string; amountRequested: string;
      }>>`SELECT "id","allocationId","requestedById","status"::text,"amountRequested"::text
          FROM "ExpenditureRequest" WHERE "id"=${id} FOR UPDATE`;
      const existing = locked[0];
      if (!existing) throw new Error("NOT_FOUND");
      if (existing.status !== ExpenditureStatus.SUBMITTED) throw new Error("INVALID_STATE");
      if (existing.requestedById === access.user.id) throw new Error("SELF_REVIEW");

      const allocationRows = await tx.$queryRaw<Array<{ allocatedAmount: string; lgaId: string | null }>>`SELECT "allocatedAmount"::text,"lgaId"
        FROM "BudgetAllocation" WHERE "id"=${existing.allocationId} FOR UPDATE`;
      const allocation = allocationRows[0];
      if (!allocation) throw new Error("ALLOCATION_NOT_FOUND");
      if (allocation.lgaId && !canAccessLga(access.user.role, access.user.lgaId, allocation.lgaId)) throw new Error("FORBIDDEN");

      const requested = cents(existing.amountRequested);
      if (requested === null || requested <= 0n) throw new Error("INVALID_REQUEST_AMOUNT");
      const approved = approvedInput ?? requested;
      if (status === ExpenditureStatus.APPROVED && (approved <= 0n || approved > requested)) throw new Error("INVALID_APPROVED_AMOUNT");

      if (status === ExpenditureStatus.APPROVED) {
        const totals = await tx.expenditureRequest.aggregate({
          where: { allocationId: existing.allocationId, status: { in: [ExpenditureStatus.APPROVED, ExpenditureStatus.PAID] }, id: { not: id } },
          _sum: { amountApproved: true },
        });
        const committed = cents(String(totals._sum.amountApproved ?? "0"));
        const budget = cents(allocation.allocatedAmount);
        if (committed === null || budget === null || committed + approved > budget) throw new Error("BUDGET_EXCEEDED");
      }

      const item = await tx.expenditureRequest.update({
        where: { id },
        data: {
          status, reviewedById: access.user.id, reviewedAt: new Date(),
          reviewComment: reviewComment || null,
          amountApproved: status === ExpenditureStatus.APPROVED ? money(approved) : null,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id, action: "EXPENDITURE_REQUEST_" + status,
          entity: "ExpenditureRequest", entityId: id,
          details: { amountApproved: status === ExpenditureStatus.APPROVED ? money(approved) : null, reviewComment },
        },
      });
      return item;
    });
    return NextResponse.json({ request: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const statusCode = message === "NOT_FOUND" || message === "ALLOCATION_NOT_FOUND" ? 404 :
      message === "FORBIDDEN" || message === "SELF_REVIEW" ? 403 :
      message === "INVALID_STATE" || message === "BUDGET_EXCEEDED" ? 409 :
      message === "INVALID_REQUEST_AMOUNT" || message === "INVALID_APPROVED_AMOUNT" ? 400 : 500;
    const errorText = message === "NOT_FOUND" ? "Expenditure request was not found." :
      message === "ALLOCATION_NOT_FOUND" ? "Budget allocation was not found." :
      message === "FORBIDDEN" ? "You cannot review this request." :
      message === "SELF_REVIEW" ? "The requester cannot approve or reject their own expenditure request." :
      message === "INVALID_STATE" ? "Only submitted expenditure requests can be reviewed." :
      message === "BUDGET_EXCEEDED" ? "Approval would exceed the remaining budget allocation." :
      message === "INVALID_APPROVED_AMOUNT" ? "Approved amount must be positive and cannot exceed the requested amount." :
      message === "INVALID_REQUEST_AMOUNT" ? "The requested amount is invalid." : "Unable to review expenditure request.";
    if (statusCode === 500) console.error("Expenditure PATCH error:", error);
    return NextResponse.json({ error: errorText }, { status: statusCode });
  }
}
