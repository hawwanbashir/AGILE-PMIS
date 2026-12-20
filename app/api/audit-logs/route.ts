import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole } from "@/lib/lga-authorization";

export async function GET(request: Request) {
  const access = await authorizeApi("audit.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const requestedLimit = Number(searchParams.get("limit") ?? 50);
    const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 50;
    const cursor = searchParams.get("cursor");
    const logs = await prisma.auditLog.findMany({
      where: isStateWideRole(access.user.role)
        ? {}
        : { user: { lgaId: access.user.lgaId ?? "__NO_ASSIGNED_LGA__" } },
      take: limit + 1,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true, action: true, entity: true, entityId: true,
        details: true, ipAddress: true, createdAt: true,
        user: { select: { id: true, fullName: true, email: true, role: true, lgaId: true } },
      },
    });
    const hasMore = logs.length > limit;
    const items = hasMore ? logs.slice(0, limit) : logs;
    return NextResponse.json({ logs: items, nextCursor: hasMore ? items[items.length - 1]?.id : null });
  } catch (error) {
    console.error("Audit log GET error:", error);
    return NextResponse.json({ error: "Unable to retrieve audit logs." }, { status: 500 });
  }
}
