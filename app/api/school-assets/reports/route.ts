import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { isStateWideRole, schoolLgaFilter } from "@/lib/lga-authorization";

export async function GET() {
  const access = await authorizeApi("school_assets.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const assets = await prisma.schoolAsset.findMany({
      where: { school: { ...schoolLgaFilter(access.user) } },
      include: { school: { select: { id: true, name: true, schoolCode: true, lga: { select: { id: true, name: true } } } } },
      orderBy: [{ school: { name: "asc" } }, { assetName: "asc" }],
      take: 5000,
    });
    const byCategory = new Map<string, { records: number; quantity: number; value: number }>();
    const byStatus = new Map<string, number>();
    const byCondition = new Map<string, number>();
    const bySchool = new Map<string, { schoolId: string; schoolName: string; lgaName: string; records: number; quantity: number; value: number }>();
    let totalQuantity = 0;
    let totalValue = 0;
    let valuedRecords = 0;
    let unvaluedRecords = 0;

    for (const asset of assets) {
      const quantity = Math.max(0, asset.quantity);
      const unitCost = asset.acquisitionCost === null ? null : Number(asset.acquisitionCost);
      const value = unitCost === null ? 0 : unitCost * quantity;
      totalQuantity += quantity;
      totalValue += value;
      if (unitCost === null) unvaluedRecords++; else valuedRecords++;

      const category = byCategory.get(asset.category) ?? { records: 0, quantity: 0, value: 0 };
      category.records++; category.quantity += quantity; category.value += value;
      byCategory.set(asset.category, category);
      byStatus.set(asset.status, (byStatus.get(asset.status) ?? 0) + 1);
      byCondition.set(asset.condition, (byCondition.get(asset.condition) ?? 0) + 1);

      const school = bySchool.get(asset.schoolId) ?? {
        schoolId: asset.schoolId, schoolName: asset.school.name, lgaName: asset.school.lga.name,
        records: 0, quantity: 0, value: 0,
      };
      school.records++; school.quantity += quantity; school.value += value;
      bySchool.set(asset.schoolId, school);
    }

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      scope: isStateWideRole(access.user.role) ? "STATE_WIDE" : "ASSIGNED_LGA",
      recordsReturned: assets.length,
      isTruncated: assets.length === 5000,
      summary: {
        assetRecords: assets.length, totalQuantity, totalAcquisitionValue: Number(totalValue.toFixed(2)),
        valuedRecords, unvaluedRecords,
        activeRecords: assets.filter(a => a.status === "ACTIVE").length,
        underMaintenanceRecords: assets.filter(a => a.status === "UNDER MAINTENANCE").length,
        retiredRecords: assets.filter(a => a.status === "RETIRED").length,
        disposedRecords: assets.filter(a => a.status === "DISPOSED").length,
      },
      byCategory: Array.from(byCategory, ([category, data]) => ({ category, ...data })).sort((a,b) => b.value-a.value),
      byStatus: Array.from(byStatus, ([status, records]) => ({ status, records })).sort((a,b) => b.records-a.records),
      byCondition: Array.from(byCondition, ([condition, records]) => ({ condition, records })).sort((a,b) => b.records-a.records),
      bySchool: Array.from(bySchool.values()).sort((a,b) => b.value-a.value),
    });
  } catch (error) {
    console.error("School asset reporting error:", error);
    return NextResponse.json({ error: "Unable to generate school asset inventory report." }, { status: 500 });
  }
}
