import { NextResponse } from "next/server";
import { authorizeApi } from "@/lib/api-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const access = await authorizeApi("dashboard.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({
    user: {
      id: access.user.id,
      fullName: access.user.fullName,
      email: access.user.email,
      role: access.user.role,
      lgaId: access.user.lgaId,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
