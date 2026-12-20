import { authorizeApi } from "@/lib/api-authorization";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const access = await authorizeApi("schools.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const lgas = await prisma.lga.findMany({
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