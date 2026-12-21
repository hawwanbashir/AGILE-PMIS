import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { validateSupplierInput } from "@/lib/supplier-validation";

export async function GET() {
  const auth = await authorizeApi("procurement.read");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const suppliers = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT "id", "supplierCode", "name", "registrationNumber", "email",
             "phone", "address", "category", "active", "createdAt"
      FROM "Supplier"
      ORDER BY "name"
      LIMIT 1000
    `;
    return NextResponse.json({ suppliers });
  } catch (error) {
    console.error("Supplier list failed", error);
    return NextResponse.json({ error: "Unable to retrieve suppliers." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await authorizeApi("procurement.manage");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const input = validateSupplierInput(body);
  if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });

  const id = randomUUID();
  try {
    const supplier = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "Supplier"
          ("id", "supplierCode", "name", "registrationNumber", "email", "phone",
           "address", "category", "createdAt", "updatedAt")
        VALUES
          (${id}, ${input.value.supplierCode}, ${input.value.name},
           ${input.value.registrationNumber}, ${input.value.email},
           ${input.value.phone}, ${input.value.address}, ${input.value.category},
           NOW(), NOW())
        RETURNING "id", "supplierCode", "name", "email", "phone", "active"
      `;
      await tx.auditLog.create({
        data: {
          userId: auth.user.id,
          action: "PROCUREMENT_SUPPLIER_CREATED",
          entity: "Supplier",
          entityId: id,
          details: { supplierCode: input.value.supplierCode },
        },
      });
      return rows[0];
    });

    return NextResponse.json({ supplier }, { status: 201 });
  } catch (error) {
    console.error("Supplier creation failed", error);
    const code = (error as { code?: string; meta?: { code?: string } })?.code
      ?? (error as { meta?: { code?: string } })?.meta?.code;
    if (code === "23505" || code === "P2002") {
      return NextResponse.json({ error: "A supplier with this code or registration already exists." }, { status: 409 });
    }
    return NextResponse.json({ error: "Unable to create supplier." }, { status: 500 });
  }
}
