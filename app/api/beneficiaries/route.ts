import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";
import { parseStrictDate } from "@/lib/date-validation";

const text = (value: unknown, max = 160) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function GET(request: Request) {
  const access = await authorizeApi("beneficiaries.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const url = new URL(request.url);
  const status = text(url.searchParams.get("status"), 30);
  const lgaId = text(url.searchParams.get("lgaId"), 80);
  const search = text(url.searchParams.get("search"), 100);
  const scopedLgaId = isStateWideRole(access.user.role) ? null : access.user.lgaId ?? "__NO_ASSIGNED_LGA__";
  if (lgaId && !isStateWideRole(access.user.role) && lgaId !== access.user.lgaId) {
    return NextResponse.json({ error: "You cannot access beneficiaries outside your assigned LGA." }, { status: 403 });
  }

  try {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT b."id", b."beneficiaryCode", b."firstName", b."middleName", b."lastName",
        b."gender", b."dateOfBirth", b."phone", b."ward", b."community",
        b."vulnerabilityCategory", b."beneficiaryCategory", b."nin", b."entryPoint", b."maritalStatus",
        b."ward", b."interventionType", b."registrationStatus", b."householdId", b."lgaId", b."createdAt", l."name" AS "lgaName",
        h."householdCode", h."headName"
      FROM "Beneficiary" b
      JOIN "Lga" l ON l."id" = b."lgaId"
      LEFT JOIN "Household" h ON h."id" = b."householdId"
      WHERE (${scopedLgaId}::text IS NULL OR b."lgaId" = ${scopedLgaId})
        AND (${lgaId || null}::text IS NULL OR b."lgaId" = ${lgaId || null})
        AND (${status || null}::text IS NULL OR b."registrationStatus" = ${status || null})
        AND (${search || null}::text IS NULL OR
          concat_ws(' ', b."firstName", b."middleName", b."lastName", b."beneficiaryCode", b."phone") ILIKE '%' || ${search || null} || '%')
      ORDER BY b."createdAt" DESC
      LIMIT 500
    `;
    return NextResponse.json({ beneficiaries: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Beneficiary GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve beneficiary records." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("beneficiaries.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "A valid beneficiary object is required." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const firstName = text(body.firstName, 80);
  const middleName = text(body.middleName, 80) || null;
  const lastName = text(body.lastName, 80);
  const gender = text(body.gender, 20).toUpperCase();
  const lgaId = text(body.lgaId, 80);
  const interventionType = text(body.interventionType, 80);
  const beneficiaryCode = text(body.beneficiaryCode, 40).toUpperCase();
  const householdId = text(body.householdId, 80) || null;
  const dateOfBirthInput = text(body.dateOfBirth, 40);
  const dateOfBirth = dateOfBirthInput ? parseStrictDate(dateOfBirthInput) : null;
  const phone = text(body.phone, 30) || null;
  const ward = text(body.ward, 100) || null;
  const community = text(body.community, 100) || null;
  const address = text(body.address, 240) || null;
  const vulnerabilityCategory = text(body.vulnerabilityCategory, 100) || null;
  const beneficiaryCategory = text(body.beneficiaryCategory, 40) || "GENERAL";
  const nin = text(body.nin, 11) || null;
  const entryPoint = text(body.entryPoint, 40) || null;
  const maritalStatus = text(body.maritalStatus, 20) || "UNSPECIFIED";
  const photoData = text(body.photoData, 2_800_000) || null;
  if (!["GENERAL", "ADOLESCENT_YOUNG_WOMAN"].includes(beneficiaryCategory)) return NextResponse.json({ error: "Select a valid beneficiary category." }, { status: 400 });
  if (nin && !/^\d{11}$/.test(nin)) return NextResponse.json({ error: "NIN must contain exactly 11 digits." }, { status: 400 });
  if (entryPoint && !["JSS1", "SS1"].includes(entryPoint)) return NextResponse.json({ error: "Entry point must be JSS1 or SS1." }, { status: 400 });
  if (!["UNSPECIFIED", "SINGLE", "MARRIED", "DIVORCED", "WIDOWED", "SEPARATED"].includes(maritalStatus)) return NextResponse.json({ error: "Select a valid marital status." }, { status: 400 });
  if (photoData && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(photoData)) return NextResponse.json({ error: "Upload a valid JPG, PNG or WebP photo." }, { status: 400 });

  if (!firstName || !lastName || !lgaId || !interventionType || !beneficiaryCode) {
    return NextResponse.json({ error: "First name, last name, beneficiary code, intervention type and LGA are required." }, { status: 400 });
  }
  if (![ "FEMALE", "MALE", "OTHER", "UNSPECIFIED" ].includes(gender)) {
    return NextResponse.json({ error: "Select a valid gender value." }, { status: 400 });
  }
  if (!isStateWideRole(access.user.role) && lgaId !== access.user.lgaId) {
    return NextResponse.json({ error: "You cannot register a beneficiary outside your assigned LGA." }, { status: 403 });
  }
  if (dateOfBirthInput && (!dateOfBirth || dateOfBirth.getTime() > Date.now())) {
    return NextResponse.json({ error: "Date of birth must be a valid date that is not in the future." }, { status: 400 });
  }

  const id = randomUUID();
  try {
    const created = await prisma.$transaction(async (tx) => {
      const lga = await tx.lga.findUnique({ where: { id: lgaId }, select: { id: true } });
      if (!lga) throw new Error("INVALID_LGA");
      if (householdId) {
        const household = await tx.$queryRaw<Array<{ id: string; lgaId: string }>>`
          SELECT "id", "lgaId" FROM "Household" WHERE "id" = ${householdId} LIMIT 1
        `;
        if (!household[0] || household[0].lgaId !== lgaId) throw new Error("INVALID_HOUSEHOLD");
      }
      const result = await tx.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "Beneficiary" (
          "id", "beneficiaryCode", "firstName", "middleName", "lastName", "gender",
          "dateOfBirth", "phone", "ward", "community", "address", "vulnerabilityCategory",
          "beneficiaryCategory", "nin", "entryPoint", "maritalStatus", "photoData",
          "interventionType", "registrationStatus", "householdId", "lgaId", "registeredById",
          "createdAt", "updatedAt"
        ) VALUES (
          ${id}, ${beneficiaryCode}, ${firstName}, ${middleName}, ${lastName}, ${gender},
          ${dateOfBirth}, ${phone}, ${ward}, ${community},
          ${address}, ${vulnerabilityCategory}, ${beneficiaryCategory}, ${nin},
          ${entryPoint}, ${maritalStatus}, ${photoData}, ${interventionType}, 'PENDING',
          ${householdId}, ${lgaId}, ${access.user.id}, NOW(), NOW()
        ) RETURNING "id", "beneficiaryCode", "firstName", "middleName", "lastName",
          "gender", "registrationStatus", "interventionType", "lgaId", "createdAt"
      `;
      await tx.auditLog.create({
        data: {
          userId: access.user.id,
          action: "BENEFICIARY_REGISTERED",
          entity: "Beneficiary",
          entityId: id,
          details: { beneficiaryCode, lgaId, interventionType },
        },
      });
      return result[0];
    });
    return NextResponse.json({ beneficiary: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_LGA") {
      return NextResponse.json({ error: "The selected LGA was not found." }, { status: 400 });
    }
    if (error instanceof Error && error.message === "INVALID_HOUSEHOLD") {
      return NextResponse.json({ error: "The selected household does not exist in the selected LGA." }, { status: 400 });
    }
    const dbError = error as { code?: unknown; meta?: { code?: unknown; message?: unknown }; message?: unknown };
    const databaseCode = String(dbError?.meta?.code ?? dbError?.code ?? "");
    const databaseMessage = String(dbError?.meta?.message ?? dbError?.message ?? "");
    if (databaseCode === "P2002" || (databaseCode === "23505" && /beneficiaryCode/i.test(databaseMessage))) {
      return NextResponse.json({ error: "This beneficiary code is already registered. Please use a unique code." }, { status: 409 });
    }
    console.error("Beneficiary POST error:", error);
    return NextResponse.json({ error: "Unable to register beneficiary because of a database error. Please contact the system administrator if the problem persists." }, { status: 500 });
  }
}
