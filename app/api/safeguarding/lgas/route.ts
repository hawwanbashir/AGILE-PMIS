import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ZAMFARA_LGA_NAMES = [
  "Anka", "Bakura", "Birnin Magaji", "Bukkuyum", "Bungudu", "Gummi", "Gusau",
  "Kaura Namoda", "Maradun", "Maru", "Shinkafi", "Talata Mafara", "Tsafe", "Zurmi",
] as const;

export async function GET() {
  const access = await authorizeApi("safeguarding.read");
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, {
      status: access.status,
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (!["SUPER_ADMIN", "SAFEGUARDING_OFFICER"].includes(access.user.role)) {
    return NextResponse.json({ error: "Safeguarding officer access is required." }, {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const lgas = await prisma.lga.findMany({
      where: {
        name: { in: [...ZAMFARA_LGA_NAMES] },
        ...(isStateWideRole(access.user.role)
          ? {}
          : { id: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" }),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
    return NextResponse.json({ lgas }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Safeguarding LGA options retrieval failed.");
    return NextResponse.json({ error: "Unable to retrieve permitted safeguarding LGAs." }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
