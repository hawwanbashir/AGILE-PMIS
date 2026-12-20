import { NextResponse } from "next/server";
import { BudgetAllocationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga, isStateWideRole } from "@/lib/lga-authorization";

export async function GET(request: Request) {
  const access = await authorizeApi("finance.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const year = searchParams.get("fiscalYear");
    const lgaId = searchParams.get("lgaId");
    const where: Record<string, unknown> = {};
    if (year) {
      const fiscalYear = Number(year);
      if (!Number.isInteger(fiscalYear) || fiscalYear < 2000 || fiscalYear > 2200) return NextResponse.json({ error: "Invalid fiscal year." }, { status: 400 });
      where.fiscalYear = fiscalYear;
    }
    if (lgaId) {
      if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) return NextResponse.json({ error: "You cannot access finance records outside your assigned LGA." }, { status: 403 });
      where.lgaId = lgaId;
    } else if (!isStateWideRole(access.user.role)) where.lgaId = access.user.lgaId ?? "__NO_ASSIGNED_LGA__";
    const allocations = await prisma.budgetAllocation.findMany({ where, include: { lga: { select: { id: true, name: true } }, expenditures: { select: { id: true, amountRequested: true, amountApproved: true, status: true } } }, orderBy: [{ fiscalYear: "desc" }, { createdAt: "desc" }], take: 500 });
    return NextResponse.json({ allocations });
  } catch (error) {
    console.error("Finance budgets GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve budget allocations." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();
    const allocationCode = typeof body.allocationCode === "string" ? body.allocationCode.trim() : "";
    const component = typeof body.component === "string" ? body.component.trim() : "";
    const fiscalYear = Number(body.fiscalYear);
    const amount = Number(body.allocatedAmount);
    const lgaId = typeof body.lgaId === "string" && body.lgaId.trim() ? body.lgaId.trim() : null;
    if (!allocationCode || allocationCode.length > 60 || !component || component.length > 120 || !Number.isInteger(fiscalYear) || fiscalYear < 2000 || fiscalYear > 2200 || !Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Provide a valid code, component, fiscal year and positive allocation amount." }, { status: 400 });
    if (lgaId && !canAccessLga(access.user.role, access.user.lgaId, lgaId)) return NextResponse.json({ error: "You cannot create an allocation outside your assigned LGA." }, { status: 403 });
    if (lgaId && !await prisma.lga.findUnique({ where: { id: lgaId }, select: { id: true } })) return NextResponse.json({ error: "Selected LGA was not found." }, { status: 400 });
    if (!lgaId && !isStateWideRole(access.user.role)) return NextResponse.json({ error: "An LGA assignment is required for your role." }, { status: 400 });
    const allocation = await prisma.$transaction(async tx => {
      const created = await tx.budgetAllocation.create({ data: { allocationCode, fiscalYear, component, description: typeof body.description === "string" ? body.description.trim() || null : null, lgaId, allocatedAmount: amount, createdById: access.user.id } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "BUDGET_ALLOCATION_CREATED", entity: "BudgetAllocation", entityId: created.id, details: { allocationCode, fiscalYear, lgaId, allocatedAmount: amount } } });
      return created;
    });
    return NextResponse.json({ allocation }, { status: 201 });
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "Allocation code already exists." }, { status: 409 });
    console.error("Finance budgets POST error:", error);
    return NextResponse.json({ error: "Unable to create budget allocation." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const access = await authorizeApi("finance.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const body = await request.json();
    const id = typeof body.id === "string" ? body.id : "";
    const status = body.status as BudgetAllocationStatus;
    if (!id || !Object.values(BudgetAllocationStatus).includes(status)) return NextResponse.json({ error: "Allocation ID and valid status are required." }, { status: 400 });
    const existing = await prisma.budgetAllocation.findUnique({ where: { id }, select: { id: true, lgaId: true, status: true } });
    if (!existing) return NextResponse.json({ error: "Allocation not found." }, { status: 404 });
    if (existing.lgaId && !canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) return NextResponse.json({ error: "You cannot update this allocation." }, { status: 403 });
    const approver = access.user.role === "SUPER_ADMIN" || access.user.role === "STATE_COORDINATOR";
    const allowed = status === "SUBMITTED" ? existing.status === "DRAFT" : (status === "APPROVED" || status === "REJECTED" || status === "CLOSED") ? approver && (existing.status === "SUBMITTED" || existing.status === "APPROVED") : false;
    if (!allowed) return NextResponse.json({ error: "This role cannot perform the requested budget status transition." }, { status: 403 });
    const updated = await prisma.$transaction(async tx => {
      const item = await tx.budgetAllocation.update({ where: { id }, data: { status, ...(status === "APPROVED" ? { approvedById: access.user.id, approvedAt: new Date() } : {}) } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "BUDGET_ALLOCATION_" + status, entity: "BudgetAllocation", entityId: id, details: {} } });
      return item;
    });
    return NextResponse.json({ allocation: updated });
  } catch (error) {
    console.error("Finance budgets PATCH error:", error);
    return NextResponse.json({ error: "Unable to update budget allocation." }, { status: 500 });
  }
}
