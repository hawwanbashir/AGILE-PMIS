import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("mobile authentication API exposes the expected secure session lifecycle", () => {
  const login = source("app/api/mobile/auth/login/route.ts");
  const profile = source("app/api/mobile/auth/me/route.ts");
  const logout = source("app/api/mobile/auth/logout/route.ts");

  assert.match(login, /export async function POST/);
  assert.match(login, /randomBytes\(32\)/);
  assert.match(login, /createHash\("sha256"\)/);
  assert.match(login, /MAX_ACTIVE_DEVICES = 5/);
  assert.match(login, /expiresAt/);
  assert.match(profile, /authorizeApi\("dashboard\\.read"\)/);
  assert.match(logout, /parseMobileBearerToken/);
  assert.match(logout, /revokedAt:\\s*new Date\(\)/);
});

test("mobile session listing and revocation are owner-scoped and redact errors", () => {
  const sessions = source("app/api/mobile/auth/sessions/route.ts");

  assert.match(sessions, /authorizeApi\("dashboard\\.read"\)/);
  assert.match(sessions, /userId:\\s*access\\.user\\.id/);
  assert.match(sessions, /revokedAt:\\s*null/);
  assert.match(sessions, /tokenHash === currentTokenHash/);
  assert.match(sessions, /\\(\\{\\s*tokenHash,\\s*\\.\\.\\.session\\s*\\}\\)/);
  assert.match(sessions, /MOBILE_ACCESS_TOKEN_REVOKED/);
  assert.match(sessions, /Cache-Control.*no-store/);
  assert.doesNotMatch(sessions, /console\\.error\([^)]*,\\s*error\\)/);
});

test("mobile field APIs retain their role and LGA authorization boundaries", () => {
  const visits = source("app/api/monitoring-visits/route.ts");
  const assets = source("app/api/school-assets/route.ts");
  const inspections = source("app/api/school-assets/inspections/route.ts");

  assert.match(visits, /authorizeApi\("monitoring\\.read"\)/);
  assert.match(visits, /authorizeApi\("monitoring\\.submit"\)/);
  assert.match(visits, /canAccessLga\(/);
  assert.match(assets, /authorizeApi\("school_assets\\.read"\)/);
  assert.match(assets, /authorizeApi\("school_assets\\.manage"\)/);
  assert.match(assets, /schoolLgaFilter\(access\\.user\)/);
  assert.match(inspections, /authorizeApi\("school_assets\\.read"\)/);
  assert.match(inspections, /authorizeApi\("school_assets\\.manage"\)/);
  assert.match(inspections, /canAccessSchoolLga\(/);
});

test("mobile client uses HTTPS, secure token storage and supported field endpoints", () => {
  const app = source("mobile/App.tsx");

  assert.match(app, /expo-secure-store/);
  assert.match(app, /SecureStore\.getItemAsync/);
  assert.match(app, /SecureStore\.setItemAsync/);
  assert.match(app, /SecureStore\.deleteItemAsync/);
  assert.match(app, /API_BASE_URL\.startsWith\("https:\/\/"\)/);
  for (const endpoint of [
    "/api/mobile/auth/login",
    "/api/mobile/auth/me",
    "/api/mobile/auth/logout",
    "/api/mobile/auth/sessions",
    "/api/monitoring-visits",
    "/api/school-assets",
    "/api/school-assets/inspections",
  ]) {
    assert.ok(app.includes(endpoint), `Mobile client is missing the ${endpoint} API contract.`);
  }
  assert.doesNotMatch(app, /AsyncStorage|localStorage|sqlite/i);
});
