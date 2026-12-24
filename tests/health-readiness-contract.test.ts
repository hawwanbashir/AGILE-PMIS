import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("health endpoint performs a live database readiness query", () => {
  const route = source("app/api/health/route.ts");
  assert.match(route, /export async function GET\(\)/);
  assert.match(route, /prisma\.\$queryRaw`SELECT 1`/);
  assert.match(route, /runtime = "nodejs"/);
  assert.match(route, /dynamic = "force-dynamic"/);
});

test("health endpoint reports database failure with 503 and no-store", () => {
  const route = source("app/api/health/route.ts");
  assert.match(route, /status: "degraded"/);
  assert.match(route, /database = "unavailable"/);
  assert.match(route, /status: 503/);
  assert.match(route, /"Cache-Control": "no-store"/);
});

test("health endpoint returns only operational status and does not expose exception details", () => {
  const route = source("app/api/health/route.ts");
  assert.match(route, /status: "ok"/);
  assert.match(route, /application: "AGILE-PMIS"/);
  assert.doesNotMatch(route, /console\.error\([^\n]*,\s*error\s*\)/);
  assert.doesNotMatch(route, /error\.message|error\.stack|DATABASE_URL|DIRECT_URL|AUTH_SECRET/);
});
