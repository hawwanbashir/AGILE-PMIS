import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ZamfaraLgaNames = [
  "Anka", "Bakura", "Birnin Magaji", "Bukkuyum", "Bungudu", "Gummi", "Gusau",
  "Kaura Namoda", "Maradun", "Maru", "Shinkafi", "Talata Mafara", "Tsafe", "Zurmi",
] as const;
const STATE_WIDE_ROLES = ["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"];

export async function GET() {
  const access = await authorizeApi("grm.read");
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, {
      status: access.status,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const lgas = await prisma.lga.findMany({
      where: {
        name: { in: [...ZamfaraLgaNames] },
        ...(STATE_WIDE_ROLES.includes(access.user.role) ? {} : { id: access.user.lgaId || "__NO_ASSIGNED_LGA__" }),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
    return NextResponse.json({ lgas }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("GRM LGA options retrieval failed.");
    return NextResponse.json({ error: "Unable to retrieve permitted LGAs." }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
