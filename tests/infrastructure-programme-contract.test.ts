import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("Infrastructure progress is permission-checked, LGA-scoped and budget-bounded", () => {
  const api = source("app/api/infrastructure/progress/route.ts");
  assert.match(api, /authorizeApi\("projects\.read"\)/);
  assert.match(api, /authorizeApi\("projects\.manage"\)/);
  assert.match(api, /canAccessLga\(access\.user\.role, access\.user\.lgaId, project\.lgaId\)/);
  assert.match(api, /progressPercent\s*<\s*0\s*\|\|\s*progressPercent\s*>\s*100/);
  assert.match(api, /expenditureToDate\.greaterThan\(ceiling\)/);
  assert.match(api, /INFRASTRUCTURE_PROGRESS_RECORDED/);
});

test("Infrastructure inspections validate strict dates, quality and safety and write audit events", () => {
  const api = source("app/api/infrastructure/inspections/route.ts");
  assert.match(api, /authorizeApi\("projects\.read"\)/);
  assert.match(api, /authorizeApi\("monitoring\.submit"\)/);
  assert.match(api, /parseStrictDate\(input\.inspectionDate\)/);
  assert.match(api, /RATINGS = \["EXCELLENT", "GOOD", "FAIR", "POOR", "CRITICAL"\]/);
  assert.match(api, /typeof safetyCompliant !== "boolean"/);
  assert.match(api, /canAccessLga\(access\.user\.role, access\.user\.lgaId, project\.lgaId\)/);
  assert.match(api, /INFRASTRUCTURE_INSPECTION_SUBMITTED/);
  assert.match(api, /Cache-Control.*no-store/);
});

test("Infrastructure maintenance requests validate school, asset, project and money relationships", () => {
  const api = source("app/api/infrastructure/maintenance/route.ts");
  assert.match(api, /authorizeApi\("school_assets\.read"\)/);
  assert.match(api, /authorizeApi\("school_assets\.manage"\)/);
  assert.match(api, /canAccessLga\(access\.user\.role, access\.user\.lgaId, school\.lgaId\)/);
  assert.match(api, /asset\.schoolId !== schoolId/);
  assert.match(api, /project\.lgaId !== school\.lgaId/);
  assert.match(api, /Estimated cost must be a non-negative amount/);
  assert.match(api, /INFRASTRUCTURE_MAINTENANCE_REQUESTED/);
});

test("Infrastructure performance reports enforce LGA scope and aggregate programme delivery evidence", () => {
  const api = source("app/api/infrastructure/performance/route.ts");
  assert.match(api, /authorizeApi\("projects\.read"\)/);
  assert.match(api, /canAccessLga\(access\.user\.role, access\.user\.lgaId, requestedLgaId\)/);
  assert.match(api, /infrastructureProgressUpdate\.count/);
  assert.match(api, /infrastructureInspection\.count/);
  assert.match(api, /schoolFacilityAssessment\.count/);
  assert.match(api, /infrastructureMaintenanceRequest\.aggregate/);
  assert.match(api, /scope: lgaId \? "LGA" : "STATE"/);
});

test("Project registration validates LGA/school scope, budgets, dates and audit events", () => {
  const api = source("app/api/projects/route.ts");
  assert.match(api, /authorizeApi\("projects\.read"\)/);
  assert.match(api, /authorizeApi\("projects\.manage"\)/);
  assert.match(api, /canAccessLga\(access\.user\.role, access\.user\.lgaId, lgaId\)/);
  assert.match(api, /school\.lgaId !== lgaId/);
  assert.match(api, /contractAmount > approvedBudget/);
  assert.match(api, /expectedCompletion < startDate/);
  assert.match(api, /PROJECT_CREATED/);
});

test("Workplan creation and activity submission validate dates, progress, LGA scope and audit", () => {
  const plan = source("app/api/workplans/route.ts");
  const activity = source("app/api/workplan-activities/route.ts");
  assert.match(plan, /authorizeApi\("workplans\.read"\)/);
  assert.match(plan, /authorizeApi\("workplans\.manage"\)/);
  assert.ok(plan.includes("ANNUAL") && plan.includes("STRATEGIC"));
  assert.match(plan, /startYear\s*<\s*2000\s*\|\|\s*endYear\s*<\s*startYear/);
  assert.match(plan, /WORKPLAN_CREATED/);
  assert.match(activity, /authorizeApi\("workplans\.read"\)/);
  assert.match(activity, /authorizeApi\("workplans\.manage"\)/);
  assert.match(activity, /canAccessLga\(access\.user\.role,access\.user\.lgaId,lgaId\)/);
  assert.match(activity, /physicalProgress\s*<\s*0\s*\|\|\s*physicalProgress\s*>\s*100/);
  assert.match(activity, /endDate\s*<\s*startDate/);
  assert.match(activity, /WORKPLAN_ACTIVITY_CREATED/);
});

test("Workplan approval is state-level, independent and restricted to reviewable states", () => {
  const api = source("app/api/workplan-reviews/route.ts");
  assert.match(api, /authorizeApi\("workplans\.manage"\)/);
  assert.match(api, /\["SUPER_ADMIN","STATE_COORDINATOR"\]/);
  assert.match(api, /isIndependentReviewer\(plan\.createdById,access\.user\.id\)/);
  assert.match(api, /FOR UPDATE/);
  assert.match(api, /\["SUBMITTED","UNDER_REVIEW"\]/);
  assert.match(api, /WORKPLAN_\$\{decision\}/);
});
