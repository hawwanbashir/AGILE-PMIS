import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const api = readFileSync(resolve(process.cwd(), "app/api/users/route.ts"), "utf8");
const page = readFileSync(resolve(process.cwd(), "app/users/page.tsx"), "utf8");

test("only Super Admin can create officer accounts and assign system roles", () => {
  assert.match(api, /access\.user\.role!==["']SUPER_ADMIN["'].*Only a Super Admin can create officer accounts/s);
  assert.match(api, /body\.role!==undefined&&access\.user\.role!==["']SUPER_ADMIN["']/);
  assert.match(api, /body\.lgaId!==undefined&&access\.user\.role!==["']SUPER_ADMIN["']/);
});

test("officer role assignment enforces LGA scope for scoped roles", () => {
  assert.match(api, /LGA_SCOPED_ROLES\.includes\(role\)&&!lgaId/);
  assert.match(api, /LGA_SCOPED_ROLES\.includes\(data\.role\?\?existing\.role\)&&!\(data\.lgaId\?\?existing\.lgaId\)/);
  assert.match(api, /Selected LGA was not found/);
});

test("role and LGA assignment controls are only rendered for Super Admin", () => {
  assert.match(page, /isSuperAdmin&&<form onSubmit=\{create\}/);
  assert.match(page, /isSuperAdmin\?<select disabled=\{busy\} value=\{u\.role\}/);
  assert.match(page, /isSuperAdmin\?<select disabled=\{busy\} aria-label=\{"LGA scope for "\+u\.fullName\}/);
});

test("Super Admin cannot change their own system role", () => {
  assert.match(api, /id===access\.user\.id&&body\.role!==undefined/);
});

test("module permissions are persisted, enforced and assignable only by Super Admin", () => {
  const schema = readFileSync(resolve(process.cwd(), "prisma/schema.prisma"), "utf8");
  const authorization = readFileSync(resolve(process.cwd(), "lib/api-authorization.ts"), "utf8");
  assert.match(schema, /permissionOverrides\s+String\[\]/);
  assert.match(api, /body\.permissionOverrides!==undefined/);
  assert.match(api, /Only a Super Admin can assign module permissions/);
  assert.match(authorization, /hasUserOverride/);
});

test("module permission overrides reject values outside the canonical permission registry", () => {
  assert.match(api, /PERMISSIONS\.includes\(p as Permission\)/);
  assert.doesNotMatch(api, /const allowed=new Set/);
});
