import { NextResponse } from "next/server";
import { GrievanceStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };
type Context = { params: Promise<{ id: string }> };
const transitions: Record<GrievanceStatus, GrievanceStatus[]> = {
  RECEIVED: [GrievanceStatus.ACKNOWLEDGED, GrievanceStatus.UNDER_REVIEW, GrievanceStatus.REFERRED, GrievanceStatus.CLOSED],
  ACKNOWLEDGED: [GrievanceStatus.UNDER_REVIEW, GrievanceStatus.ACTION_REQUIRED, GrievanceStatus.REFERRED, GrievanceStatus.RESOLVED, GrievanceStatus.CLOSED],
  UNDER_REVIEW: [GrievanceStatus.ACTION_REQUIRED, GrievanceStatus.REFERRED, GrievanceStatus.RESOLVED, GrievanceStatus.CLOSED],
  ACTION_REQUIRED: [GrievanceStatus.UNDER_REVIEW, GrievanceStatus.REFERRED, GrievanceStatus.RESOLVED, GrievanceStatus.CLOSED],
  REFERRED: [GrievanceStatus.UNDER_REVIEW, GrievanceStatus.ACTION_REQUIRED, GrievanceStatus.RESOLVED, GrievanceStatus.CLOSED],
  RESOLVED: [GrievanceStatus.CLOSED, GrievanceStatus.UNDER_REVIEW],
  CLOSED: [],
};
export async function PATCH(request: Request, context: Context) {
  const access = await authorizeApi("grm.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
  const { id } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Valid JSON is required." }, { status: 400, headers: noStore }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A valid update is required." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const status = typeof input.status === "string" ? input.status as GrievanceStatus : undefined;
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 3000) : "";
  const resolutionNote = typeof input.resolutionNote === "string" ? input.resolutionNote.trim().slice(0, 3000) : "";
  try {
    const result = await prisma.$transaction(async tx => {
      const existing = await tx.grievance.findUnique({ where: { id } });
      if (!existing) throw new Error("NOT_FOUND");
      if (!canAccessLga(access.user.role, access.user.lgaId, existing.lgaId)) throw new Error("LGA_DENIED");
      if (access.user.role !== "SUPER_ADMIN" && existing.submittedById === access.user.id && status) throw new Error("INDEPENDENT_REVIEW_REQUIRED");
      if (!status || !Object.values(GrievanceStatus).includes(status) || !transitions[existing.status].includes(status)) throw new Error("INVALID_TRANSITION");
      if (status === GrievanceStatus.RESOLVED && !resolutionNote) throw new Error("RESOLUTION_REQUIRED");
      const updated = await tx.grievance.update({ where: { id }, data: { status, ...(status === GrievanceStatus.RESOLVED ? { resolvedAt: new Date(), resolvedById: access.user.id, resolutionNote } : status === GrievanceStatus.UNDER_REVIEW ? { resolvedAt: null, resolvedById: null, resolutionNote: null } : {}) } });
      await tx.grievanceAction.create({ data: { grievanceId: id, actionType: status, note: note || (status === GrievanceStatus.RESOLVED ? resolutionNote : "Status updated."), actorId: access.user.id } });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "GRM_STATUS_UPDATED", entity: "Grievance", entityId: id, details: { from: existing.status, to: status } } });
      return updated;
    });
    return NextResponse.json({ grievance: result }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "NOT_FOUND") return NextResponse.json({ error: "GRM record not found." }, { status: 404, headers: noStore });
    if (message === "LGA_DENIED") return NextResponse.json({ error: "LGA access denied." }, { status: 403, headers: noStore });
    if (message === "INDEPENDENT_REVIEW_REQUIRED") return NextResponse.json({ error: "A grievance submitter cannot review or close their own record." }, { status: 403, headers: noStore });
    if (message === "RESOLUTION_REQUIRED") return NextResponse.json({ error: "Enter a resolution note before marking the grievance resolved." }, { status: 400, headers: noStore });
    if (message === "INVALID_TRANSITION") return NextResponse.json({ error: "That grievance status transition is not allowed." }, { status: 409, headers: noStore });
    console.error("GRM status update failed.");
    return NextResponse.json({ error: "Unable to update GRM record." }, { status: 500, headers: noStore });
  }
}
