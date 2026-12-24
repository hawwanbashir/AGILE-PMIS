import { NextResponse } from "next/server";
import { FacilityConditionRating, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

export async function GET(request: Request) {
  const access = await authorizeApi("school_assets.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const schoolId = searchParams.get("schoolId");
    const condition = searchParams.get("condition");
    if (condition && !Object.values(FacilityConditionRating).includes(condition as FacilityConditionRating)) return NextResponse.json({ error: "Invalid facility condition rating." }, { status: 400 });
    if (schoolId) {
      const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { lgaId: true } });
      if (!school) return NextResponse.json({ error: "School was not found." }, { status: 404 });
      if (!canAccessLga(access.user.role, access.user.lgaId, school.lgaId)) return NextResponse.json({ error: "You cannot access facility assessments outside your assigned LGA." }, { status: 403 });
    }
    const assessments = await prisma.schoolFacilityAssessment.findMany({
      where: {
        ...(schoolId ? { schoolId } : {}),
        ...(condition ? { conditionRating: condition as FacilityConditionRating } : {}),
        ...(!schoolId && !["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(access.user.role)
          ? { school: { lgaId: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" } } : {}),
      },
      include: { school: { select: { id: true, name: true, schoolCode: true, lgaId: true, lga: { select: { name: true } } } }, assessedBy: { select: { id: true, fullName: true } } },
      orderBy: [{ assessedAt: "desc" }, { createdAt: "desc" }],
      take: 500,
    });
    return NextResponse.json({ assessments }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Facility assessment GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve facility assessments." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await authorizeApi("school_assets.manage");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return NextResponse.json({ error: "A valid facility assessment payload is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const body = payload as Record<string, unknown>;
    const schoolId = typeof body.schoolId === "string" ? body.schoolId.trim() : "";
    const facilityType = typeof body.facilityType === "string" ? body.facilityType.trim() : "";
    const facilityName = typeof body.facilityName === "string" ? body.facilityName.trim() : "";
    const conditionRating = body.conditionRating as FacilityConditionRating;
    const functional = body.functional;
    const quantity = body.quantity === undefined ? 1 : body.quantity;
    if (!schoolId || !facilityType || facilityType.length > 100 || !facilityName || facilityName.length > 200 ||
        !Object.values(FacilityConditionRating).includes(conditionRating) || typeof functional !== "boolean" ||
        typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
      return NextResponse.json({ error: "School, facility type/name, condition, functional status and a positive quantity are required." }, { status: 400 });
    }
    const estimatedCostText = body.estimatedCost === undefined || body.estimatedCost === null || body.estimatedCost === "" ? null : String(body.estimatedCost).trim();
    if (estimatedCostText !== null && !/^\d+(\.\d{1,2})?$/.test(estimatedCostText)) return NextResponse.json({ error: "Estimated cost must be a non-negative amount with no more than two decimal places." }, { status: 400 });
    const estimatedCost = estimatedCostText === null ? null : new Prisma.Decimal(estimatedCostText);
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, lgaId: true } });
    if (!school) return NextResponse.json({ error: "Selected school was not found." }, { status: 404 });
    if (!canAccessLga(access.user.role, access.user.lgaId, school.lgaId)) return NextResponse.json({ error: "You cannot assess facilities outside your assigned LGA." }, { status: 403 });
    const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) || null : null;
    const assessment = await prisma.$transaction(async (tx) => {
      const created = await tx.schoolFacilityAssessment.create({
        data: { schoolId, facilityType, facilityName, conditionRating, functional, quantity, estimatedCost, observation: clean(body.observation, 5000), recommendedAction: clean(body.recommendedAction, 5000), assessedById: access.user.id },
        include: { school: { select: { id: true, name: true, lgaId: true } }, assessedBy: { select: { id: true, fullName: true } } },
      });
      await tx.auditLog.create({ data: { userId: access.user.id, action: "SCHOOL_FACILITY_ASSESSED", entity: "SchoolFacilityAssessment", entityId: created.id, details: { schoolId, facilityType, facilityName, conditionRating, functional } } });
      return created;
    });
    return NextResponse.json({ assessment }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Facility assessment POST error:", error);
    return NextResponse.json({ error: "Unable to record facility assessment." }, { status: 500 });
  }
}
