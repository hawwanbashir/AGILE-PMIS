import { NextResponse } from "next/server";
import { ProjectStatus, VisitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { hasPermission } from "@/lib/authorization";
import { schoolLgaFilter } from "@/lib/lga-authorization";

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  const access = await authorizeApi("dashboard.read");
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });

  try {
    const user = access.user;
    const scopedSchoolWhere = schoolLgaFilter(user);
    const scopedProjectWhere = user.lgaId && !["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(user.role)
      ? { lgaId: user.lgaId } : {};
    const canReadSchools = hasPermission(user.role, "schools.read");
    const canReadProjects = hasPermission(user.role, "projects.read");
    const canReadBeneficiaries = hasPermission(user.role, "beneficiaries.read");
    const canReadMonitoring = hasPermission(user.role, "monitoring.read");

    const [schools, projects, activeProjects, beneficiaries, pendingVisits] = await Promise.all([
      canReadSchools ? prisma.school.count({ where: scopedSchoolWhere }) : Promise.resolve(null),
      canReadProjects ? prisma.project.count({ where: scopedProjectWhere }) : Promise.resolve(null),
      canReadProjects ? prisma.project.count({ where: { ...scopedProjectWhere, status: ProjectStatus.ONGOING } }) : Promise.resolve(null),
      canReadBeneficiaries
        ? prisma.$queryRaw<Array<{ count: bigint }>>`SELECT COUNT(*)::bigint AS count FROM "Beneficiary" WHERE (${scopedProjectWhere && "lgaId" in scopedProjectWhere ? scopedProjectWhere.lgaId : null}::text IS NULL OR "lgaId" = ${scopedProjectWhere && "lgaId" in scopedProjectWhere ? scopedProjectWhere.lgaId : null})`
            .then(rows => Number(rows[0]?.count ?? 0))
        : Promise.resolve(null),
      canReadMonitoring ? prisma.monitoringVisit.count({ where: { ...scopedProjectWhere, status: VisitStatus.SUBMITTED } }) : Promise.resolve(null),
    ]);

    return NextResponse.json({
      scope: user.lgaId && !["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(user.role) ? "assigned_lga" : "state",
      metrics: { schools, projects, activeProjects, beneficiaries, pendingVisits },
      generatedAt: new Date().toISOString(),
    }, { headers: noStore });
  } catch (error) {
    console.error("Dashboard summary retrieval failed:", error);
    return NextResponse.json({ error: "Unable to retrieve dashboard summary." }, { status: 500, headers: noStore });
  }
}
