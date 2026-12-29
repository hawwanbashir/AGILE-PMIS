import { NextResponse } from "next/server";
import { GrievancePriority, GrievanceStatus } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };
const text = (value: unknown, max = 3000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const stateWide = (role: string) => ["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(role);

export async function GET(request: Request) {
  const access = await authorizeApi("grm.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  const params = new URL(request.url).searchParams;
  const requestedLga = text(params.get("lgaId"), 80);
  if (requestedLga && !canAccessLga(access.user.role, access.user.lgaId, requestedLga)) {
    return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
  }
  const lgaId = stateWide(access.user.role) ? requestedLga || undefined : access.user.lgaId || "__NO_LGA__";
  const zamfaraLgaNames = ["Anka", "Bakura", "Birnin Magaji", "Bukkuyum", "Bungudu", "Gummi", "Gusau", "Kaura Namoda", "Maradun", "Maru", "Shinkafi", "Talata Mafara", "Tsafe", "Zurmi"];
  const lgaOptionsWhere = {
    name: { in: zamfaraLgaNames },
    ...(stateWide(access.user.role) ? {} : { id: access.user.lgaId || "__NO_LGA__" }),
  };
  const status = text(params.get("status"), 30);
  const category = text(params.get("category"), 60);
  if (status && !Object.values(GrievanceStatus).includes(status as GrievanceStatus)) return NextResponse.json({ error: "Invalid status filter." }, { status: 400, headers: noStore });
  try {
    const where = { ...(lgaId ? { lgaId } : {}), ...(status ? { status: status as GrievanceStatus } : {}), ...(category ? { category } : {}) };
    const [grievances, lgas, total, overdue, resolved, open, statusRows, categoryRows] = await Promise.all([
      prisma.grievance.findMany({ where, orderBy: { receivedAt: "desc" }, take: 500, select: { id: true, reference: true, category: true, channel: true, priority: true, status: true, lgaId: true, lga: { select: { name: true } }, summary: true, isAnonymous: true, receivedAt: true, responseDueAt: true, resolvedAt: true, resolutionNote: true, assignedTo: { select: { id: true, fullName: true } }, actions: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, actionType: true, note: true, createdAt: true, actor: { select: { fullName: true } } } } } }),
      prisma.lga.findMany({ where: lgaOptionsWhere, orderBy: { name: "asc" }, select: { id: true, name: true } }),
      prisma.grievance.count({ where }),
      prisma.grievance.count({ where: { ...where, responseDueAt: { lt: new Date() }, status: { notIn: [GrievanceStatus.RESOLVED, GrievanceStatus.CLOSED] } } }),
      prisma.grievance.count({ where: { ...where, status: GrievanceStatus.RESOLVED } }),
      prisma.grievance.count({ where: { ...where, status: { notIn: [GrievanceStatus.RESOLVED, GrievanceStatus.CLOSED] } } }),
      prisma.grievance.groupBy({ by: ["status"], where, _count: { _all: true } }),
      prisma.grievance.groupBy({ by: ["category"], where, _count: { _all: true } }),
    ]);
    return NextResponse.json({ grievances, lgas, report: { total, overdue, resolved, open, byStatus: statusRows.map(x => ({ status: x.status, count: x._count._all })), byCategory: categoryRows.map(x => ({ category: x.category, count: x._count._all })) } }, { headers: noStore });
  } catch {
    console.error("GRM records retrieval failed.");
    return NextResponse.json({ error: "Unable to retrieve GRM records." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("grm.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Valid JSON is required." }, { status: 400, headers: noStore }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid GRM record is required." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const reference = text(input.reference, 60);
  const category = text(input.category, 60);
  const channel = text(input.channel, 40);
  const lgaId = text(input.lgaId, 80);
  const summary = text(input.summary, 3000);
  const priority = text(input.priority, 20) || "MEDIUM";
  const responseDueAt = input.responseDueAt ? new Date(String(input.responseDueAt)) : null;
  const channels = ["IN_PERSON", "PHONE", "SMS", "EMAIL", "HELPDESK", "COMMUNITY_COMMITTEE", "SUGGESTION_BOX", "OTHER"];
  if (!reference || !category || !channel || !channels.includes(channel) || !summary || !lgaId || !Object.values(GrievancePriority).includes(priority as GrievancePriority) || (responseDueAt && Number.isNaN(responseDueAt.getTime()))) {
    return NextResponse.json({ error: "Provide reference, category, valid channel, priority, LGA and summary." }, { status: 400, headers: noStore });
  }
  if (!canAccessLga(access.user.role, access.user.lgaId, lgaId)) return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
  try {
    const grievance = await prisma.$transaction(async tx => {
      const created = await tx.grievance.create({ data: { id: randomUUID(), reference, category, channel, priority: priority as GrievancePriority, lgaId, summary, isAnonymous: input.isAnonymous === true, responseDueAt, submittedById: access.user.id } });
      await tx.grievanceAction.create({ data: { grievanceId: created.id, actionType: "RECEIVED", note: "Grievance registered.", actorId: access.user.id } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "GRM_REGISTERED", entity: "Grievance", entityId: created.id, details: { category, channel, priority, lgaId } } });
      return created;
    });
    return NextResponse.json({ grievance }, { status: 201, headers: noStore });
  } catch (error) {
    const e = error as { code?: string };
    if (e.code === "P2002") return NextResponse.json({ error: "That GRM reference already exists." }, { status: 409, headers: noStore });
    console.error("GRM registration failed.");
    return NextResponse.json({ error: "Unable to register GRM record." }, { status: 500, headers: noStore });
  }
}
