import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("health endpoint performs live database and schema readiness queries", () => {
  const route = source("app/api/health/route.ts");
  assert.match(route, /export async function GET\(\)/);
  assert.match(route, /prisma\.\$queryRaw/);
  assert.match(route, /information_schema\.columns/);
  assert.match(route, /safetyFenceAvailable/);
  assert.match(route, /20261225000400_add_school_safety_fence/);
  assert.match(route, /runtime = "nodejs"/);
  assert.match(route, /dynamic = "force-dynamic"/);
});

test("health endpoint reports database or schema failure with 503 and no-store", () => {
  const route = source("app/api/health/route.ts");
  assert.match(route, /status: "degraded"/);
  assert.match(route, /database: "unavailable"/);
  assert.match(route, /status: 503/);
  assert.match(route, /"Cache-Control": "no-store"/);
  assert.match(route, /schoolPopulationSafetyFenceColumn/);
  assert.match(route, /schoolSafetyFenceMigration/);
});

test("health endpoint returns only safe operational diagnostics", () => {
  const route = source("app/api/health/route.ts");
  assert.match(route, /status: ready \? "ok" : "degraded"/);
  assert.match(route, /application: "AGILE-PMIS"/);
  assert.match(route, /databaseTarget: safeDatabaseTarget\(\)/);
  assert.doesNotMatch(route, /console\.error\([^\n]*,\s*error\s*\)/);
  assert.doesNotMatch(route, /error\.message|error\.stack|DIRECT_URL|AUTH_SECRET/);
  assert.doesNotMatch(route, /JSON\.stringify\(process\.env\)|process\.env\s*\}/);
  assert.match(route, /const url = new URL\(raw\)/);
  assert.doesNotMatch(route, /url\.password|url\.searchParams|raw\s*[,}]/);
});
