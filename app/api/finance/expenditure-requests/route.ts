import { NextResponse } from "next/server";
import { ExpenditureStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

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
    const body = await request.json();
    const requestCode = typeof body.requestCode === "string" ? body.requestCode.trim() : "";
    const allocationId = typeof body.allocationId === "string" ? body.allocationId : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const justification = typeof body.justification === "string" ? body.justification.trim() : "";
    const amount = Number(body.amountRequested);
    if (!requestCode || requestCode.length > 60 || !allocationId || !title || title.length > 200 || !justification || justification.length > 5000 || !Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Provide request code, allocation, title, justification and a positive amount." }, { status: 400 });
    const allocation = await prisma.budgetAllocation.findUnique({ where: { id: allocationId }, select: { id: true, lgaId: true, status: true } });
    if (!allocation) return NextResponse.json({ error: "Budget allocation was not found." }, { status: 404 });
    if (allocation.status !== "APPROVED") return NextResponse.json({ error: "Expenditure requests require an approved budget allocation." }, { status: 409 });
    if (allocation.lgaId && !canAccessLga(access.user.role, access.user.lgaId, allocation.lgaId)) return NextResponse.json({ error: "You cannot request expenditure against this allocation." }, { status: 403 });
    const created = await prisma.$transaction(async tx => {
      const item = await tx.expenditureRequest.create({ data: { requestCode, allocationId, title, justification, amountRequested: amount, requestedById: access.user.id, status: "SUBMITTED", submittedAt: new Date() } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "EXPENDITURE_REQUEST_CREATED", entity: "ExpenditureRequest", entityId: item.id, details: { requestCode, allocationId, amountRequested: amount } } });
      return item;
    });
    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "Request code already exists." }, { status: 409 });
    console.error("Expenditure POST error:", error);
    return NextResponse.json({ error: "Unable to create expenditure request." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    if (access.user.role !== "SUPER_ADMIN" && access.user.role !== "STATE_COORDINATOR") return NextResponse.json({ error: "Only state-level approvers can review expenditure requests." }, { status: 403 });
    const body = await request.json();
    const id = typeof body.id === "string" ? body.id : "";
    const status = body.status as ExpenditureStatus;
    const reviewComment = typeof body.reviewComment === "string" ? body.reviewComment.trim() : "";
    const amountApproved = body.amountApproved === undefined ? undefined : Number(body.amountApproved);
    if (!id || (status !== ExpenditureStatus.APPROVED && status !== ExpenditureStatus.REJECTED)) return NextResponse.json({ error: "Request ID and APPROVED or REJECTED status are required." }, { status: 400 });
    const existing = await prisma.expenditureRequest.findUnique({ where: { id }, include: { allocation: { select: { allocatedAmount: true, lgaId: true } } } });
    if (!existing) return NextResponse.json({ error: "Expenditure request was not found." }, { status: 404 });
    if (existing.status !== ExpenditureStatus.SUBMITTED) return NextResponse.json({ error: "Only draft or submitted requests can be reviewed." }, { status: 409 });
    if (existing.allocation.lgaId && !canAccessLga(access.user.role, access.user.lgaId, existing.allocation.lgaId)) return NextResponse.json({ error: "You cannot review this request." }, { status: 403 });
    if (status === ExpenditureStatus.REJECTED && !reviewComment) return NextResponse.json({ error: "A rejection reason is required." }, { status: 400 });
    const approved = amountApproved ?? Number(existing.amountRequested);
    if (status === ExpenditureStatus.APPROVED && (!Number.isFinite(approved) || approved <= 0 || approved > Number(existing.amountRequested))) return NextResponse.json({ error: "Approved amount must be positive and cannot exceed the requested amount." }, { status: 400 });
    if (status === ExpenditureStatus.APPROVED) {
      const totals = await prisma.expenditureRequest.aggregate({ where: { allocationId: existing.allocationId, status: { in: [ExpenditureStatus.APPROVED, ExpenditureStatus.PAID] }, id: { not: id } }, _sum: { amountApproved: true } });
      const committed = Number(totals._sum.amountApproved ?? 0);
      if (committed + approved > Number(existing.allocation.allocatedAmount)) return NextResponse.json({ error: "Approval would exceed the remaining budget allocation." }, { status: 409 });
    }
    const updated = await prisma.$transaction(async tx => {
      const item = await tx.expenditureRequest.update({ where: { id }, data: { status, reviewedById: access.user.id, reviewedAt: new Date(), reviewComment: reviewComment || null, amountApproved: status === ExpenditureStatus.APPROVED ? approved : null } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "EXPENDITURE_REQUEST_" + status, entity: "ExpenditureRequest", entityId: id, details: { amountApproved: status === ExpenditureStatus.APPROVED ? approved : null, reviewComment } } });
      return item;
    });
    return NextResponse.json({ request: updated });
  } catch (error) {
    console.error("Expenditure PATCH error:", error);
    return NextResponse.json({ error: "Unable to review expenditure request." }, { status: 500 });
  }
}
