import { authorizeApi } from "@/lib/api-authorization";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const schoolAccess = await authorizeApi("schools.read");
    const access = schoolAccess.ok ? schoolAccess : await authorizeApi("grm.read");
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const zamfaraLgaNames = ["Anka", "Bakura", "Birnin Magaji/Kiyaw", "Bukkuyum", "Bungudu", "Gummi", "Gusau", "Kaura Namoda", "Maradun", "Maru", "Shinkafi", "Talata Mafara", "Tsafe", "Zurmi"];
    const lgas = await prisma.lga.findMany({
      where: {
        name: { in: zamfaraLgaNames },
        ...(access.user.role === "SUPER_ADMIN" || access.user.role === "STATE_COORDINATOR" || access.user.role === "AUDITOR" || access.user.role === "EXECUTIVE_VIEWER" ? {} : { id: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" }),
      },
      orderBy: {
        name: "asc",
      },
      select: {
        id: true,
        name: true,
        code: true,
      },
    });

    return NextResponse.json(lgas);
  } catch (error) {
    console.error("Error loading LGAs:", error);

    return NextResponse.json(
      { error: "Unable to load LGAs" },
      { status: 500 }
    );
  }
}