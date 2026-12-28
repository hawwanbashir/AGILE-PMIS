import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const apiRoot = resolve(process.cwd(), "app", "api");
const customOrPublicRoutes = new Set([
  "app/api/health/route.ts",
  "app/api/auth/login/route.ts",
  "app/api/auth/logout/route.ts",
  "app/api/auth/session/route.ts",
  "app/api/auth/bootstrap-admin/route.ts",
  "app/api/staging/bootstrap-admin/route.ts",
  "app/api/mobile/auth/login/route.ts",
  "app/api/mobile/auth/logout/route.ts",
]);

function routeFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) return routeFiles(fullPath);
    return entry.isFile() && entry.name === "route.ts" ? [fullPath] : [];
  });
}

test("every protected API handler enforces route-level authorization", () => {
  const unguarded = routeFiles(apiRoot).flatMap((file) => {
    const path = relative(process.cwd(), file).split(sep).join("/");
    if (customOrPublicRoutes.has(path)) return [];
    const source = readFileSync(file, "utf8");
    const handlers = source
      .split(/(?=export async function )/)
      .filter((block) => block.startsWith("export async function "));
    if (!handlers.length) return [path + " (no exported async route handler)"];
    return handlers
      .filter((handler) => !handler.includes("authorizeApi("))
      .map((handler) => {
        const name = handler.match(/^export async function (\w+)/)?.[1] ?? "unknown";
        return path + " [" + name + "]";
      });
  }).sort();

  assert.deepEqual(
    unguarded,
    [],
    "Every protected HTTP method must call authorizeApi(). Add a route to the explicit exception set only when it has a deliberate, independently verified public/custom-auth design.",
  );
});

test("beneficiary and household list queries fail closed when a scoped user has no LGA", () => {
  for (const path of ["app/api/beneficiaries/route.ts", "app/api/households/route.ts"]) {
    const source = readFileSync(resolve(process.cwd(), path), "utf8");
    assert.match(source, /const scopedLgaId = isStateWideRole\\(access\\.user\\.role\\) \\? null : access\\.user\\.lgaId \\?\\? "__NO_ASSIGNED_LGA__"/);
    assert.match(source, /WHERE \\(\\$\\{scopedLgaId\\}::text IS NULL OR [bh]\\."lgaId" = \\$\\{scopedLgaId\\}\\)/);
  }
});

test("mobile session management is owner-scoped and never returns token hashes", () => {
  const source = readFileSync(join(apiRoot, "mobile", "auth", "sessions", "route.ts"), "utf8");
  assert.match(source, /authorizeApi\("dashboard\.read"\)/);
  assert.match(source, /where:\s*\{\s*userId:\s*access\.user\.id/);
  assert.match(source, /where:\s*\{\s*id:\s*session\.id,\s*userId:\s*access\.user\.id/);
  assert.match(source, /\(\{\s*tokenHash,\s*\.\.\.session\s*\}\)/);
  assert.match(source, /revokedAt:\s*null/);
});
