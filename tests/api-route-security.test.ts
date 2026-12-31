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
  for (const [path, alias] of [["app/api/beneficiaries/route.ts", "b"], ["app/api/households/route.ts", "h"]]) {
    const source = readFileSync(resolve(process.cwd(), path), "utf8");
    assert.ok(source.includes('access.user.lgaId ?? "__NO_ASSIGNED_LGA__"'), path + " must fail closed without an assigned LGA");
    assert.ok(source.includes(alias + '."lgaId" = ${scopedLgaId}'), path + " must filter rows by the scoped LGA");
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


test("GRM API returns permitted Zamfara LGA options from its authenticated scope", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/grm/route.ts"), "utf8");
  const page = readFileSync(resolve(process.cwd(), "app/grm/page.tsx"), "utf8");
  assert.match(route, /prisma\.lga\.findMany\(\{ where: lgaOptionsWhere/);
  assert.match(route, /id: access\.user\.lgaId \|\| "__NO_LGA__"/);
  assert.match(route, /name: \{ in: zamfaraLgaNames \}/);
  assert.match(route, /\{ grievances, lgas, report:/);
  assert.match(page, /fetch\("\/api\/grm\/lgas"/, "GRM page must load LGA options from its dedicated authenticated endpoint");
  assert.match(page, /setLgas\(options\.lgas\)/, "GRM page must consume the dedicated LGA options response");
  assert.doesNotMatch(page, /fetch\("\/api\/lgas"/);
});


test("global application shell exposes sign out and calls the logout endpoint", () => {
  const shell = readFileSync(resolve(process.cwd(), "components/AppShell.tsx"), "utf8");
  const logout = readFileSync(resolve(process.cwd(), "app/api/auth/logout/route.ts"), "utf8");
  assert.match(shell, /className="agile-signout"/);
  assert.match(shell, /fetch\("\/api\/auth\/logout", \{ method: "POST"/);
  assert.match(shell, /window\.location\.assign\("\/login"\)/);
  assert.match(logout, /maxAge: 0/);
});


test("GRM LGA options use a dedicated authenticated endpoint independent of the register query", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/grm/lgas/route.ts"), "utf8");
  const page = readFileSync(resolve(process.cwd(), "app/grm/page.tsx"), "utf8");
  assert.match(route, /authorizeApi\("grm.read"\)/);
  assert.match(route, /prisma\.lga\.findMany/);
  assert.match(route, /ZamfaraLgaNames/);
  assert.match(page, /fetch\("\/api\/grm\/lgas"/);
  assert.match(page, /setLgas\(options\.lgas\)/);
});

test("module navigation and direct page rendering follow effective session permissions", () => {
  const session = readFileSync(resolve(process.cwd(), "app/api/auth/session/route.ts"), "utf8");
  const shell = readFileSync(resolve(process.cwd(), "components/AppShell.tsx"), "utf8");
  assert.match(session, /permissions: PERMISSIONS\.filter/);
  assert.match(shell, /permissions\.includes\(required\)/);
  assert.match(shell, /Module access restricted/);
  assert.match(shell, /requiredPagePermission/);
  assert.match(shell, /visibleGroups\.map/);
  assert.match(readFileSync(resolve(process.cwd(), "app/grm/page.tsx"), "utf8"), /permissions\.includes\("grm\.manage"\)/);
});


test("session permissions match API super-admin override semantics and protected pages wait for session", () => {
  const session = readFileSync(resolve(process.cwd(), "app/api/auth/session/route.ts"), "utf8");
  const shell = readFileSync(resolve(process.cwd(), "components/AppShell.tsx"), "utf8");
  const apiAuth = readFileSync(resolve(process.cwd(), "lib/api-authorization.ts"), "utf8");
  assert.match(session, /user\.role === "SUPER_ADMIN" \|\| !user\.permissionOverrides\.includes/);
  assert.match(apiAuth, /user\.role !== "SUPER_ADMIN" && user\.permissionOverrides\.includes/);
  assert.match(shell, /Never render protected page content before the current session permissions are known/);
  assert.match(shell, /if \(!sessionLoaded\) return/);
  assert.match(shell, /window\.location\.replace\("\/login"\)/);
});

test("beneficiary registration migration and API error handling cover the current form fields", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/beneficiaries/route.ts"), "utf8");
  const migration = readFileSync(resolve(process.cwd(), "prisma/migrations/20261230000100_add_beneficiary_registration_fields/migration.sql"), "utf8");
  for (const field of ["beneficiaryCategory", "nin", "entryPoint", "maritalStatus", "photoData"]) {
    assert.ok(migration.includes('"'+field+'"'), "migration must add "+field);
    assert.ok(route.includes('"'+field+'"'), "registration API must persist "+field);
  }
  assert.match(route, /status: 409/);
  assert.match(route, /database error/);
  assert.doesNotMatch(route, /Unable to register beneficiary\. Check that the beneficiary code is unique/);
});


test("beneficiary update and delete routes enforce management permission and protect audit-linked records", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/beneficiaries/[id]/route.ts"), "utf8");
  assert.match(route, /authorizeApi\("beneficiaries\.manage"\)/);
  assert.match(route, /export async function PATCH/);
  assert.match(route, /export async function DELETE/);
  assert.match(route, /isStateWideRole\(access\.user\.role\)/);
  assert.match(route, /BeneficiaryVerification/);
  assert.match(route, /BeneficiarySupport/);
  assert.match(route, /LINKED_RECORDS/);
  assert.match(route, /VERIFIED_RECORD/);
  assert.match(route, /BENEFICIARY_UPDATED/);
  assert.match(route, /BENEFICIARY_DELETED/);
});

test("beneficiary register provides filtered Excel and PDF exports without exporting NIN", () => {
  const page = readFileSync(resolve(process.cwd(), "app/beneficiaries/page.tsx"), "utf8");
  assert.match(page, /Download Excel/);
  assert.match(page, /Download PDF/);
  assert.match(page, /exportExcel\(filtered\)/);
  assert.match(page, /exportPdf\(filtered\)/);
  assert.match(page, /startEdit\(x\)/);
  assert.match(page, /deleteBeneficiary\(x\)/);
  assert.match(page, /exceljs-community/);
  assert.match(page, /jspdf-autotable/);
  assert.doesNotMatch(page.slice(page.indexOf("async function exportExcel"), page.indexOf("function exportPdf")), /nin:/);
});

test("Super Admin beneficiary controls bypass ordinary self-review and deletion safeguards", () => {
  const verification = readFileSync(resolve(process.cwd(), "app/api/beneficiary-verifications/route.ts"), "utf8");
  const beneficiary = readFileSync(resolve(process.cwd(), "app/api/beneficiaries/[id]/route.ts"), "utf8");
  const support = readFileSync(resolve(process.cwd(), "app/api/beneficiary-support/[id]/route.ts"), "utf8");
  const page = readFileSync(resolve(process.cwd(), "app/beneficiaries/page.tsx"), "utf8");
  assert.match(verification, /verifierRole:access\.user\.role/);
  assert.match(beneficiary, /const isSuperAdmin = access\.user\.role === "SUPER_ADMIN"/);
  assert.match(beneficiary, /deletedVerificationCount/);
  assert.match(beneficiary, /deletedSupportCount/);
  assert.match(support, /access\.user\.role !== "SUPER_ADMIN" && !isIndependentReviewer/);
  assert.match(page, /userRole==="SUPER_ADMIN"\|\|x\.registrationStatus==="PENDING"/);
  assert.match(page, /Super Admin can verify any beneficiary/);
});

test("Super Admin can manage a GRM record they originally submitted", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/grm/[id]/route.ts"), "utf8");
  assert.match(route, /access\.user\.role !== "SUPER_ADMIN" && existing\.submittedById === access\.user\.id/);
});


test("school registration validates optional text and geographic coordinates before database writes", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/schools/route.ts"), "utf8");
  assert.match(route, /function optionalText/);
  assert.match(route, /function coordinate/);
  assert.match(route, /Number\.isFinite\(parsed\)/);
  assert.match(route, /parsed < min \|\| parsed > max/);
  assert.match(route, /typeof body !== "object" \|\| Array\.isArray\(body\)/);
  assert.match(route, /canAccessLga\(access\.user\.role, access\.user\.lgaId, lgaId\.value\)/);
  assert.match(route, /action: "SCHOOL_CREATED"/);
  assert.match(route, /await tx\.auditLog\.create/);
});


test("project site coordinates are optional, paired, range-validated and displayed with a map link", () => {
  const page = readFileSync(resolve(process.cwd(), "app/projects/page.tsx"), "utf8");
  const route = readFileSync(resolve(process.cwd(), "app/api/projects/route.ts"), "utf8");
  const detail = readFileSync(resolve(process.cwd(), "app/api/projects/[id]/route.ts"), "utf8");
  const schema = readFileSync(resolve(process.cwd(), "prisma/schema.prisma"), "utf8");
  const migration = readFileSync(resolve(process.cwd(), "prisma/migrations/20261231000100_add_project_site_coordinates/migration.sql"), "utf8");
  assert.match(page, /Project site latitude/);
  assert.match(page, /Project site longitude/);
  assert.match(page, /Open map/);
  assert.match(route, /Latitude", -90, 90/);
  assert.match(route, /Longitude", -180, 180/);
  assert.match(route, /Provide both project site latitude and longitude/);
  assert.match(detail, /body\.latitude/);
  assert.match(detail, /body\.longitude/);
  assert.match(schema, /latitude\s+Float\?/);
  assert.match(schema, /longitude\s+Float\?/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION/);
});
