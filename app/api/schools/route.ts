import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { schoolLgaFilter, canAccessLga } from "@/lib/lga-authorization";

const noStore = { "Cache-Control": "no-store" };

function optionalText(value: unknown, field: string, maxLength: number) {
  if (value === undefined || value === null || value === "") return { value: null, error: null };
  if (typeof value !== "string") return { value: null, error: `${field} must be text.` };
  const normalized = value.trim();
  if (normalized.length > maxLength) return { value: null, error: `${field} must not exceed ${maxLength} characters.` };
  return { value: normalized || null, error: null };
}

function coordinate(value: unknown, field: string, min: number, max: number) {
  if (value === undefined || value === null || value === "") return { value: null, error: null };
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return { value: null, error: `${field} must be a valid number between ${min} and ${max}.` };
  }
  return { value: parsed, error: null };
}

// GET: Retrieve schools within the signed-in user's permitted LGA scope.
export async function GET() {
  try {
    const access = await authorizeApi("schools.read");
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
    const schools = await prisma.school.findMany({
      where: schoolLgaFilter(access.user),
      include: { lga: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(schools, { headers: noStore });
  } catch (error) {
    console.error("Schools GET error:", error);
    return NextResponse.json({ error: "Failed to retrieve schools." }, { status: 500, headers: noStore });
  }
}

// POST: Register a school after validating all untrusted input and LGA scope.
export async function POST(request: Request) {
  try {
    const access = await authorizeApi("schools.manage");
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400, headers: noStore });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "A valid school object is required." }, { status: 400, headers: noStore });
    }

    const input = body as Record<string, unknown>;
    const name = optionalText(input.name, "School name", 200);
    const schoolCode = optionalText(input.schoolCode, "School code", 60);
    const lgaId = optionalText(input.lgaId, "LGA", 80);
    const community = optionalText(input.community, "Community", 160);
    const schoolType = optionalText(input.schoolType, "School type", 80);
    const latitude = coordinate(input.latitude, "Latitude", -90, 90);
    const longitude = coordinate(input.longitude, "Longitude", -180, 180);

    const invalid = [name, schoolCode, lgaId, community, schoolType, latitude, longitude].find(item => item.error);
    if (invalid?.error) return NextResponse.json({ error: invalid.error }, { status: 400, headers: noStore });
    if (!name.value || !schoolCode.value || !lgaId.value) {
      return NextResponse.json({ error: "School name, school code and LGA are required." }, { status: 400, headers: noStore });
    }

    if (!canAccessLga(access.user.role, access.user.lgaId, lgaId.value)) {
      return NextResponse.json({ error: "You cannot register a school outside your assigned LGA." }, { status: 403, headers: noStore });
    }
    const lga = await prisma.lga.findUnique({ where: { id: lgaId.value }, select: { id: true } });
    if (!lga) return NextResponse.json({ error: "The selected LGA does not exist." }, { status: 400, headers: noStore });

    const school = await prisma.$transaction(async tx => {
      const created = await tx.school.create({
        data: {
          name: name.value!,
          schoolCode: schoolCode.value!,
          lgaId: lgaId.value!,
          community: community.value,
          schoolType: schoolType.value,
          latitude: latitude.value,
          longitude: longitude.value,
        },
        include: { lga: true },
      });
      await tx.auditLog.create({
        data: {
          userId: access.user.id,
          action: "SCHOOL_CREATED",
          entity: "School",
          entityId: created.id,
          details: { schoolCode: created.schoolCode, lgaId: created.lgaId },
        },
      });
      return created;
    });

    return NextResponse.json(school, { status: 201, headers: noStore });
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error) {
      if (error.code === "P2002") return NextResponse.json({ error: "This school code already exists." }, { status: 409, headers: noStore });
      if (error.code === "P2003") return NextResponse.json({ error: "The selected LGA does not exist." }, { status: 400, headers: noStore });
    }
    console.error("Schools POST error:", error);
    return NextResponse.json({ error: "Failed to register school." }, { status: 500, headers: noStore });
  }
}
