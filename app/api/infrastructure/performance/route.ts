import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { canAccessLga } from "@/lib/lga-authorization";

const STATE_WIDE = ["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"];

export async function GET(request: Request) {
  const access = await authorizeApi("projects.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const { searchParams } = new URL(request.url);
    const requestedLgaId = searchParams.get("lgaId");
    if (requestedLgaId && !canAccessLga(access.user.role, access.user.lgaId, requestedLgaId)) {
      return NextResponse.json({ error: "You cannot access reports outside your assigned LGA." }, { status: 403 });
    }
    const stateWide = STATE_WIDE.includes(access.user.role);
    const lgaId = requestedLgaId || (stateWide ? null : access.user.lgaId);
    const projectWhere = lgaId ? { lgaId } : stateWide ? {} : { lgaId: "__NO_ASSIGNED_LGA__" };
    const schoolWhere = lgaId ? { school: { lgaId } } : stateWide ? {} : { school: { lgaId: "__NO_ASSIGNED_LGA__" } };
    const maintenanceWhere = schoolWhere;
    const [totalProjects, projectStatuses, projects, progressUpdates, inspections, inspectionStatuses, facilityAssessments, facilityConditions, nonFunctionalFacilities, maintenanceRequests, maintenanceStatuses, maintenancePriorities, maintenanceEstimatedCost, maintenanceActualCost] = await Promise.all([
      prisma.project.count({ where: projectWhere }),
      prisma.project.groupBy({ by: ["status"], where: projectWhere, _count: { _all: true } }),
      prisma.project.findMany({
        where: projectWhere,
        select: {
          id: true, projectCode: true, title: true, status: true, approvedBudget: true, contractAmount: true,
          lga: { select: { name: true } },
          infrastructureUpdates: { orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }], take: 1, select: { reportDate: true, progressPercent: true, expenditureToDate: true } },
          infrastructureInspections: { orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }], take: 1, select: { inspectionDate: true, progressPercent: true, qualityRating: true, safetyCompliant: true, status: true } },
        },
        orderBy: [{ updatedAt: "desc" }], take: 500,
      }),
      prisma.infrastructureProgressUpdate.count({ where: { project: projectWhere } }),
      prisma.infrastructureInspection.count({ where: { project: projectWhere } }),
      prisma.infrastructureInspection.groupBy({ by: ["status"], where: { project: projectWhere }, _count: { _all: true } }),
      prisma.schoolFacilityAssessment.count({ where: schoolWhere }),
      prisma.schoolFacilityAssessment.groupBy({ by: ["conditionRating"], where: schoolWhere, _count: { _all: true } }),
      prisma.schoolFacilityAssessment.count({ where: { ...schoolWhere, functional: false } }),
      prisma.infrastructureMaintenanceRequest.count({ where: maintenanceWhere }),
      prisma.infrastructureMaintenanceRequest.groupBy({ by: ["status"], where: maintenanceWhere, _count: { _all: true } }),
      prisma.infrastructureMaintenanceRequest.groupBy({ by: ["priority"], where: maintenanceWhere, _count: { _all: true } }),
      prisma.infrastructureMaintenanceRequest.aggregate({ where: maintenanceWhere, _sum: { estimatedCost: true } }),
      prisma.infrastructureMaintenanceRequest.aggregate({ where: maintenanceWhere, _sum: { actualCost: true } }),
    ]);
    const latestProgress = projects.reduce((sum, item) => sum + (item.infrastructureUpdates[0]?.progressPercent ?? 0), 0);
    const projectsWithProgress = projects.filter(item => item.infrastructureUpdates.length > 0).length;
    return NextResponse.json({
      scope: lgaId ? "LGA" : "STATE", lgaId, generatedAt: new Date().toISOString(),
      summary: { totalProjects, projectsWithProgress, averageLatestProgress: projectsWithProgress ? Math.round(latestProgress / projectsWithProgress) : 0, progressUpdates, inspections, facilityAssessments, nonFunctionalFacilities, maintenanceRequests, maintenanceEstimatedCost: maintenanceEstimatedCost._sum.estimatedCost?.toString() ?? "0", maintenanceActualCost: maintenanceActualCost._sum.actualCost?.toString() ?? "0" },
      projectStatuses: projectStatuses.map(item => ({ status: item.status, count: item._count._all })),
      inspectionStatuses: inspectionStatuses.map(item => ({ status: item.status, count: item._count._all })),
      facilityConditions: facilityConditions.map(item => ({ condition: item.conditionRating, count: item._count._all })),
      maintenanceStatuses: maintenanceStatuses.map(item => ({ status: item.status, count: item._count._all })),
      maintenancePriorities: maintenancePriorities.map(item => ({ priority: item.priority, count: item._count._all })),
      projects: projects.map(item => ({
        id: item.id, projectCode: item.projectCode, title: item.title, status: item.status, lga: item.lga.name,
        approvedBudget: item.approvedBudget?.toString() ?? null, contractAmount: item.contractAmount?.toString() ?? null,
        latestProgress: item.infrastructureUpdates[0] ? { reportDate: item.infrastructureUpdates[0].reportDate, progressPercent: item.infrastructureUpdates[0].progressPercent, expenditureToDate: item.infrastructureUpdates[0].expenditureToDate?.toString() ?? null } : null,
        latestInspection: item.infrastructureInspections[0] ? { inspectionDate: item.infrastructureInspections[0].inspectionDate, progressPercent: item.infrastructureInspections[0].progressPercent, qualityRating: item.infrastructureInspections[0].qualityRating, safetyCompliant: item.infrastructureInspections[0].safetyCompliant, status: item.infrastructureInspections[0].status } : null,
      })),
    });
  } catch (error) {
    console.error("Infrastructure performance report error:", error);
    return NextResponse.json({ error: "Unable to generate infrastructure performance report." }, { status: 500 });
  }
}
