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

test("every API route has route-level authorization or an explicit public/custom-auth exception", () => {
  const unguarded = routeFiles(apiRoot)
    .map((file) => ({
      path: relative(process.cwd(), file).split(sep).join("/"),
      source: readFileSync(file, "utf8"),
    }))
    .filter(({ path, source }) => !customOrPublicRoutes.has(path) && !source.includes("authorizeApi("))
    .map(({ path }) => path)
    .sort();

  assert.deepEqual(
    unguarded,
    [],
    "Add authorizeApi() to protected API routes. Add a route to the explicit exception set only when it has a deliberate, independently verified public/custom-auth design.",
  );
});
