import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";

type Context = { params: Promise<{ id: string }> };
const clean = (value: unknown, max = 200) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function PATCH(request: Request, { params }: Context) {
  const access = await authorizeApi("beneficiaries.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return NextResponse.json({ error: "A valid beneficiary update is required." }, { status: 400 });
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const firstName = clean(body.firstName, 80);
  const middleName = clean(body.middleName, 80) || null;
  const lastName = clean(body.lastName, 80);
  const gender = clean(body.gender, 20).toUpperCase();
  const lgaId = clean(body.lgaId, 80);
  const interventionType = clean(body.interventionType, 80);
  const phone = clean(body.phone, 30) || null;
  const ward = clean(body.ward, 100) || null;
  const community = clean(body.community, 100) || null;
  const vulnerabilityCategory = clean(body.vulnerabilityCategory, 100) || null;
  const beneficiaryCategory = clean(body.beneficiaryCategory, 40) || "GENERAL";
  const nin = clean(body.nin, 11) || null;
  const entryPoint = clean(body.entryPoint, 40) || null;
  const maritalStatus = clean(body.maritalStatus, 20) || "UNSPECIFIED";
  const householdId = clean(body.householdId, 80) || null;

  if (!firstName || !lastName || !lgaId || !interventionType) return NextResponse.json({ error: "First name, last name, intervention type and LGA are required." }, { status: 400 });
  if (!["FEMALE", "MALE", "OTHER", "UNSPECIFIED"].includes(gender)) return NextResponse.json({ error: "Select a valid gender value." }, { status: 400 });
  if (!["GENERAL", "ADOLESCENT_YOUNG_WOMAN"].includes(beneficiaryCategory)) return NextResponse.json({ error: "Select a valid beneficiary category." }, { status: 400 });
  if (nin && !/^\d{11}$/.test(nin)) return NextResponse.json({ error: "NIN must contain exactly 11 digits." }, { status: 400 });
  if (entryPoint && !["JSS1", "SS1"].includes(entryPoint)) return NextResponse.json({ error: "Entry point must be JSS1 or SS1." }, { status: 400 });
  if (!["UNSPECIFIED", "SINGLE", "MARRIED", "DIVORCED", "WIDOWED", "SEPARATED"].includes(maritalStatus)) return NextResponse.json({ error: "Select a valid marital status." }, { status: 400 });
  if (!isStateWideRole(access.user.role) && lgaId !== access.user.lgaId) return NextResponse.json({ error: "You cannot move a beneficiary outside your assigned LGA." }, { status: 403 });

  try {
    const { id } = await params;
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.$queryRaw<Array<{ id: string; lgaId: string }>>`SELECT "id","lgaId" FROM "Beneficiary" WHERE "id"=${id} FOR UPDATE`;
      if (!existing[0]) throw new Error("NOT_FOUND");
      if (!isStateWideRole(access.user.role) && existing[0].lgaId !== access.user.lgaId) throw new Error("FORBIDDEN");
      const lga = await tx.lga.findUnique({ where: { id: lgaId }, select: { id: true } });
      if (!lga) throw new Error("INVALID_LGA");
      if (householdId) {
        const homes = await tx.$queryRaw<Array<{ id: string; lgaId: string }>>`SELECT "id","lgaId" FROM "Household" WHERE "id"=${householdId}`;
        if (!homes[0] || homes[0].lgaId !== lgaId) throw new Error("INVALID_HOUSEHOLD");
      }
      const rows = await tx.$queryRaw<Array<Record<string, unknown>>>`
        UPDATE "Beneficiary" SET "firstName"=${firstName},"middleName"=${middleName},"lastName"=${lastName},
          "gender"=${gender},"phone"=${phone},"ward"=${ward},"community"=${community},
          "vulnerabilityCategory"=${vulnerabilityCategory},"beneficiaryCategory"=${beneficiaryCategory},
          "nin"=${nin},"entryPoint"=${entryPoint},"maritalStatus"=${maritalStatus},
          "interventionType"=${interventionType},"householdId"=${householdId},"lgaId"=${lgaId},"updatedAt"=NOW()
        WHERE "id"=${id}
        RETURNING "id","beneficiaryCode","firstName","middleName","lastName","gender","phone","ward","community",
          "vulnerabilityCategory","beneficiaryCategory","nin","entryPoint","maritalStatus","interventionType",
          "registrationStatus","lgaId","householdId"
      `;
      await tx.auditLog.create({ data: { userId: access.user.id, action: "BENEFICIARY_UPDATED", entity: "Beneficiary", entityId: id, details: { changedFields: ["firstName","middleName","lastName","gender","phone","ward","community","vulnerabilityCategory","beneficiaryCategory","nin","entryPoint","maritalStatus","interventionType","householdId","lgaId"] } } });
      return rows[0];
    });
    return NextResponse.json({ beneficiary: result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") return NextResponse.json({ error: "Beneficiary not found." }, { status: 404 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "You cannot update a beneficiary outside your assigned LGA." }, { status: 403 });
    if (error instanceof Error && error.message === "INVALID_LGA") return NextResponse.json({ error: "The selected LGA was not found." }, { status: 400 });
    if (error instanceof Error && error.message === "INVALID_HOUSEHOLD") return NextResponse.json({ error: "The selected household does not exist in the selected LGA." }, { status: 400 });
    const dbError = error as { code?: unknown; meta?: { message?: unknown } };
    if (String(dbError?.code ?? "") === "P2002" || /unique constraint/i.test(String(dbError?.meta?.message ?? ""))) return NextResponse.json({ error: "A conflicting beneficiary value already exists." }, { status: 409 });
    console.error("Beneficiary PATCH error:", error);
    return NextResponse.json({ error: "Unable to update beneficiary." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const access = await authorizeApi("beneficiaries.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { id } = await params;
    await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; lgaId: string; registrationStatus: string }>>`
        SELECT "id","lgaId","registrationStatus" FROM "Beneficiary" WHERE "id"=${id} FOR UPDATE
      `;
      const beneficiary = rows[0];
      if (!beneficiary) throw new Error("NOT_FOUND");
      if (!isStateWideRole(access.user.role) && beneficiary.lgaId !== access.user.lgaId) throw new Error("FORBIDDEN");
      const isSuperAdmin = access.user.role === "SUPER_ADMIN";
      const linked = await tx.$queryRaw<Array<{ verifications: bigint; support: bigint }>>`
        SELECT
          (SELECT COUNT(*) FROM "BeneficiaryVerification" WHERE "beneficiaryId"=${id}) AS "verifications",
          (SELECT COUNT(*) FROM "BeneficiarySupport" WHERE "beneficiaryId"=${id}) AS "support"
      `;
      const verificationCount = Number(linked[0]?.verifications ?? 0);
      const supportCount = Number(linked[0]?.support ?? 0);
      if (!isSuperAdmin && (verificationCount > 0 || supportCount > 0)) throw new Error("LINKED_RECORDS");
      if (!isSuperAdmin && beneficiary.registrationStatus === "VERIFIED") throw new Error("VERIFIED_RECORD");
      // Super Admin may delete any beneficiary. Remove dependent rows in the same
      // transaction and retain the associated audit events plus a deletion summary.
      if (isSuperAdmin) {
        await tx.$executeRaw`DELETE FROM "BeneficiaryVerification" WHERE "beneficiaryId"=${id}`;
        await tx.$executeRaw`DELETE FROM "BeneficiarySupport" WHERE "beneficiaryId"=${id}`;
      }
      await tx.$executeRaw`DELETE FROM "Beneficiary" WHERE "id"=${id}`;
      await tx.auditLog.create({ data: { userId: access.user.id, action: "BENEFICIARY_DELETED", entity: "Beneficiary", entityId: id, details: { registrationStatus: beneficiary.registrationStatus, deletedVerificationCount: isSuperAdmin ? verificationCount : 0, deletedSupportCount: isSuperAdmin ? supportCount : 0, superAdminOverride: isSuperAdmin } } });
    });
    return NextResponse.json({ message: "Beneficiary deleted successfully." });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") return NextResponse.json({ error: "Beneficiary not found." }, { status: 404 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "You cannot delete a beneficiary outside your assigned LGA." }, { status: 403 });
    if (error instanceof Error && error.message === "LINKED_RECORDS") return NextResponse.json({ error: "This beneficiary has verification or support history and cannot be deleted. Keep the audit trail and update the record instead." }, { status: 409 });
    if (error instanceof Error && error.message === "VERIFIED_RECORD") return NextResponse.json({ error: "Verified beneficiary records cannot be deleted. Use the approved correction or deactivation process." }, { status: 409 });
    console.error("Beneficiary DELETE error:", error);
    return NextResponse.json({ error: "Unable to delete beneficiary." }, { status: 500 });
  }
}
