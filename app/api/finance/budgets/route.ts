import { NextResponse } from "next/server";
import { BudgetAllocationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga, isStateWideRole } from "@/lib/lga-authorization";
import { parseMoneyCents, formatMoneyCents } from "@/lib/money-validation";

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
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid JSON object is required." }, { status: 400 });
    const input = body as Record<string, unknown>;
    const allocationCode = typeof input.allocationCode === "string" ? input.allocationCode.trim() : "";
    const component = typeof input.component === "string" ? input.component.trim() : "";
    const fiscalYear = Number(input.fiscalYear);
    const amount = parseMoneyCents(input.allocatedAmount);
    const lgaId = typeof input.lgaId === "string" && input.lgaId.trim() ? input.lgaId.trim() : null;
    if (!allocationCode || allocationCode.length > 60 || !component || component.length > 120 || !Number.isInteger(fiscalYear) || fiscalYear < 2000 || fiscalYear > 2200 || amount === null || amount <= 0n) return NextResponse.json({ error: "Provide a valid code, component, fiscal year and positive allocation amount." }, { status: 400 });
    if (lgaId && !canAccessLga(access.user.role, access.user.lgaId, lgaId)) return NextResponse.json({ error: "You cannot create an allocation outside your assigned LGA." }, { status: 403 });
    if (lgaId && !await prisma.lga.findUnique({ where: { id: lgaId }, select: { id: true } })) return NextResponse.json({ error: "Selected LGA was not found." }, { status: 400 });
    if (!lgaId && !isStateWideRole(access.user.role)) return NextResponse.json({ error: "An LGA assignment is required for your role." }, { status: 400 });
    const allocation = await prisma.$transaction(async tx => {
      const created = await tx.budgetAllocation.create({ data: { allocationCode, fiscalYear, component, description: typeof input.description === "string" ? input.description.trim() || null : null, lgaId, allocatedAmount: formatMoneyCents(amount), createdById: access.user.id } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "BUDGET_ALLOCATION_CREATED", entity: "BudgetAllocation", entityId: created.id, details: { allocationCode, fiscalYear, lgaId, allocatedAmount: formatMoneyCents(amount) } } });
      return created;
    });
    return NextResponse.json({ allocation }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "Allocation code already exists." }, { status: 409 });
    console.error("Finance budgets POST error:", error);
    return NextResponse.json({ error: "Unable to create budget allocation." }, { status: 500 });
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
    const status = input.status as BudgetAllocationStatus;
    if (!id || !Object.values(BudgetAllocationStatus).includes(status)) {
      return NextResponse.json({ error: "Allocation ID and valid status are required." }, { status: 400 });
    }
    const stateApprover = access.user.role === "SUPER_ADMIN" || access.user.role === "STATE_COORDINATOR";
    if (["APPROVED", "REJECTED", "CLOSED"].includes(status) && !stateApprover) {
      return NextResponse.json({ error: "Only state-level approvers can review or close budget allocations." }, { status: 403 });
    }

    const updated = await prisma.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{ id: string; lgaId: string | null; status: string; createdById: string }>>`SELECT "id","lgaId","status"::text,"createdById"
        FROM "BudgetAllocation" WHERE "id"=${id} FOR UPDATE`;
      const existing = locked[0];
      if (!existing) throw new Error("NOT_FOUND");
      if (existing.lgaId && !canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) throw new Error("FORBIDDEN");
      const allowed = status === "SUBMITTED" ? existing.status === "DRAFT" :
        (status === "APPROVED" || status === "REJECTED") ? existing.status === "SUBMITTED" :
        status === "CLOSED" ? (existing.status === "SUBMITTED" || existing.status === "APPROVED") : false;
      if (!allowed) throw new Error("INVALID_STATE");
      if (["APPROVED", "REJECTED"].includes(status) && existing.createdById === access.user.id) throw new Error("SELF_REVIEW");

      const item = await tx.budgetAllocation.update({
        where: { id },
        data: { status, ...(status === "APPROVED" ? { approvedById: access.user.id, approvedAt: new Date() } : {}) },
      });
      await tx.auditLog.create({
        data: { userId: access.user.id, action: "BUDGET_ALLOCATION_" + status, entity: "BudgetAllocation", entityId: id, details: {} },
      });
      return item;
    });
    return NextResponse.json({ allocation: updated });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
    const message = error instanceof Error ? error.message : "";
    const statusCode = message === "NOT_FOUND" ? 404 : message === "FORBIDDEN" || message === "SELF_REVIEW" ? 403 : message === "INVALID_STATE" ? 409 : 500;
    const errorText = message === "NOT_FOUND" ? "Allocation not found." :
      message === "FORBIDDEN" ? "You cannot update this allocation." :
      message === "SELF_REVIEW" ? "The allocation creator cannot approve or reject their own allocation." :
      message === "INVALID_STATE" ? "This budget allocation status transition is not allowed." : "Unable to update budget allocation.";
    if (statusCode === 500) console.error("Finance budgets PATCH error:", error);
    return NextResponse.json({ error: errorText }, { status: statusCode });
  }
}
