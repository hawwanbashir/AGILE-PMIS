import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("M&E observations enforce permission, LGA and strict indicator/date/value validation", () => {
  const api = source("app/api/indicator-observations/route.ts");
  const validation = source("lib/indicator-validation.ts");

  assert.match(api, /authorizeApi\("indicators\.read"\)/);
  assert.match(api, /authorizeApi\("indicators\.manage"\)/);
  assert.match(api, /canAccessLga\(a\.user\.role,a\.user\.lgaId,lgaId\)/);
  assert.match(api, /parseObservationDate\(b\.observationDate\)/);
  assert.match(api, /Number\.isFinite\(n\)&&n>=0/);
  assert.match(api, /ProgramIndicator.*active.*TRUE/);
  assert.match(api, /INDICATOR_OBSERVATION_RECORDED/);
  assert.match(api, /Cache-Control.*no-store/);
  assert.match(validation, /parseObservationDate/);
});

test("Safeguarding case API restricts confidential records and validates LGA/school scope", () => {
  const api = source("app/api/safeguarding/cases/route.ts");

  assert.match(api, /authorizeApi\("safeguarding\.read"\)/);
  assert.match(api, /authorizeApi\("safeguarding\.manage"\)/);
  assert.match(api, /role === "SUPER_ADMIN" \|\| role === "SAFEGUARDING_OFFICER"/);
  assert.match(api, /if \(!privateRole\(access\.user\.role\)\)/);
  assert.match(api, /canAccessLga\(access\.user\.role, access\.user\.lgaId, lgaId\)/);
  assert.match(api, /school\.lgaId !== lgaId/);
  assert.match(api, /SCHOOL_LGA_MISMATCH/);
  assert.match(api, /parseStrictDate\(input\.incidentDate\)/);
  assert.match(api, /Cache-Control.*no-store/);
  assert.match(api, /SAFEGUARDING_CASE_REGISTERED/);
});

test("Safeguarding follow-ups enforce confidential role and LGA boundaries with no-store responses", () => {
  const api = source("app/api/safeguarding/follow-ups/route.ts");
  assert.match(api, /authorizeApi\("safeguarding\.read"\)/);
  assert.match(api, /authorizeApi\("safeguarding\.manage"\)/);
  assert.match(api, /canAccessLga\(access\.user\.role, access\.user\.lgaId/);
  assert.match(api, /FOR UPDATE/);
  assert.match(api, /cases\[0\]\.status === "CLOSED"/);
  assert.match(api, /SAFEGUARDING_FOLLOW_UP_RECORDED/);
  assert.match(api, /Cache-Control.*no-store/);
  assert.doesNotMatch(api, /console\.error\(e\)/);
  assert.doesNotMatch(api, /console\.error\(error\)/);
});

test("Safeguarding workflow allows only explicit forward transitions", () => {
  const validation = source("lib/safeguarding-validation.ts");

  assert.match(validation, /RECEIVED: \["TRIAGED"\]/);
  assert.match(validation, /RESOLVED: \["CLOSED"\]/);
  assert.match(validation, /CLOSED: \[\]/);
  assert.match(validation, /transitions\[current\]\?\.includes\(next\)/);
});


test("Safeguarding LGA options use a dedicated authenticated endpoint and enforce assigned-LGA scope", () => {
  const api = source("app/api/safeguarding/lgas/route.ts");
  const page = source("app/safeguarding/page.tsx");
  assert.match(api, /authorizeApi\("safeguarding\.read"\)/);
  assert.match(api, /SAFEGUARDING_OFFICER/);
  assert.match(api, /ZAMFARA_LGA_NAMES/);
  assert.match(api, /access\.user\.lgaId \?\? "__NO_ASSIGNED_LGA__"/);
  assert.match(api, /isStateWideRole\(access\.user\.role\)/);
  assert.match(api, /prisma\.lga\.findMany/);
  assert.match(page, /fetch\("\/api\/safeguarding\/lgas"/);
  assert.match(page, /setLgas\(Array\.isArray\(y\.lgas\) \? y\.lgas : \[\]\)/);
  assert.doesNotMatch(page, /fetch\("\/api\/lgas"/);
});
