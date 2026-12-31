import { NextResponse } from "next/server";
import { ProjectStatus, VisitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeApi } from "@/lib/api-authorization";
import { hasPermission } from "@/lib/authorization";
import { schoolLgaFilter } from "@/lib/lga-authorization";

const noStore = { "Cache-Control": "no-store" };

// Only the 14 official Zamfara LGAs belong in the state-wide overview.
// Staging-only synthetic LGA fixtures remain in the database for linked test
// records, but must not appear as real programme LGAs in dashboard reporting.
const officialZamfaraLgaNames = [
  "Anka", "Bakura", "Birnin Magaji", "Bukkuyum", "Bungudu", "Gummi", "Gusau",
  "Kaura Namoda", "Maradun", "Maru", "Shinkafi", "Talata Mafara", "Tsafe", "Zurmi",
];

export async function GET(request: Request) {
  try {
    // Keep authentication/database lookups inside the guarded block. A schema
    // mismatch here previously escaped the route handler and returned an empty 500.
    const access = await authorizeApi("dashboard.read");
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers: noStore });
    const user = access.user;
    const stateWide = ["SUPER_ADMIN", "STATE_COORDINATOR", "AUDITOR", "EXECUTIVE_VIEWER"].includes(user.role);
    const scopedLgaId = stateWide ? null : user.lgaId ?? "__NO_ASSIGNED_LGA__";
    const scopedSchoolWhere = schoolLgaFilter(user);
    const scopedProjectWhere = stateWide ? {} : { lgaId: scopedLgaId! };
    const canReadSchools = hasPermission(user.role, "schools.read");
    const canReadProjects = hasPermission(user.role, "projects.read");
    const canReadBeneficiaries = hasPermission(user.role, "beneficiaries.read");
    const canReadMonitoring = hasPermission(user.role, "monitoring.read");

    const lgaWhere = {
      name: { in: officialZamfaraLgaNames },
      ...(stateWide ? {} : { id: user.lgaId ?? "__NO_ASSIGNED_LGA__" }),
    };
    const lgaCountSelect = {
      ...(canReadSchools ? { schools: true } : {}),
      ...(canReadProjects ? { projects: true } : {}),
    };

    const [schools, projects, activeProjects, beneficiaries, pendingVisits, projectStatusRows, lgaRows] = await Promise.all([
      canReadSchools ? prisma.school.count({ where: scopedSchoolWhere }) : Promise.resolve(null),
      canReadProjects ? prisma.project.count({ where: scopedProjectWhere }) : Promise.resolve(null),
      canReadProjects ? prisma.project.count({ where: { ...scopedProjectWhere, status: ProjectStatus.ONGOING } }) : Promise.resolve(null),
      // The current Prisma schema has no Beneficiary model/table. Keep this
      // metric unavailable until beneficiary records are represented by a
      // supported, migrated data model; querying a non-existent table causes
      // the entire dashboard summary request to fail.
      Promise.resolve(null),
      canReadMonitoring ? prisma.monitoringVisit.count({ where: { ...scopedProjectWhere, status: VisitStatus.SUBMITTED } }) : Promise.resolve(null),
      canReadProjects
        ? prisma.project.groupBy({ by: ["status"], where: scopedProjectWhere, _count: { _all: true } })
        : Promise.resolve([]),
      canReadSchools || canReadProjects
        ? prisma.lga.findMany({
            where: lgaWhere,
            orderBy: { name: "asc" },
            select: {
              name: true,
              _count: { select: lgaCountSelect },
            },
          })
        : Promise.resolve([]),
    ]);

    const projectStatusCounts = Object.fromEntries(
      projectStatusRows.map(row => [row.status, row._count._all]),
    );
    const lgaBreakdown = lgaRows.map(row => ({
      name: row.name,
      schools: canReadSchools ? row._count.schools : null,
      projects: canReadProjects ? row._count.projects : null,
    }));

    return NextResponse.json({
      scope: stateWide ? "state" : "assigned_lga",
      metrics: { schools, projects, activeProjects, beneficiaries, pendingVisits },
      projectStatusCounts,
      lgaBreakdown,
      generatedAt: new Date().toISOString(),
    }, { headers: noStore });
  } catch (error) {
    const diagnostic = error instanceof Error ? error.message : "Unknown dashboard service error";
    console.error("Dashboard summary retrieval failed:", error);
    return NextResponse.json({
      error: "Unable to retrieve dashboard summary.",
      diagnostic: new URL(request.url).hostname === "agilemis-staging.netlify.app" ? diagnostic : undefined,
      requestId: crypto.randomUUID(),
    }, { status: 500, headers: noStore });
  }
}
