# AGILEMIS release-gate evidence — 2026-12-24

This record captures repository, CI and Neon evidence collected for the AGILEMIS staging release gates. It does not grant production approval. The production branch and production application were not promoted or modified.

## 1. Dependency audit

- GitHub workflow: **AGILEMIS dependency security audit**, run #2.
- Run ID: `51485937513`.
- Commit: `7481aa0a463fdde6d7de1f5f4d0e621f6852c170`.
- Result: workflow succeeded; `npm ci`, `npm audit --json`, report preservation and artifact upload all completed.
- Artifact: `agilemis-npm-audit` (14-day retention from 2026-12-24).
- Findings: 8 total — 7 high, 1 moderate, 0 critical.
- Affected package entries: `@prisma/config`, `deepmerge-ts`, `dompurify`, `effect`, `next`, `postcss`, `prisma`, `xlsx`.

### Remediation disposition

- `dompurify`: audit reports a compatible fix is available; update the dependency tree and rerun the full suite before considering resolved.
- `postcss`: vulnerable transitive dependency under Next.js; patched range is at least 8.5.23 according to the captured advisory report. Validate a compatible override/Next.js patch in an isolated branch.
- `xlsx`: audit reports no fix available for the current dependency. Treat imported workbooks as untrusted, validate file size/type and parsing boundaries, and evaluate replacing the package or a maintained distribution. Do not claim fixed by a forced override.
- `prisma` / `@prisma/config` / `deepmerge-ts` / `effect`: npm's proposed fix is Prisma 8.0.1, a major upgrade from the current Prisma 6.19 line. Do not apply automatically; schedule a dedicated Prisma major-version compatibility branch with schema, migration, client-generation and integration tests.
- `next`: npm's proposed fix is Next.js 16.5.3, a major upgrade from the current Next.js 15.5 line. Keep separate from routine patches and run a dedicated framework upgrade branch.

**Security status:** audit executed; vulnerabilities remain open until an updated audit artifact shows the findings are cleared or formally risk-accepted.

## 2. Live staging database connectivity

Neon project: `AGILE-PMIS` (`summer-band-20630501`).
Staging branch: `br-solitary-field-bajrftux` (`staging`).

Read-only connectivity query succeeded on 2026-12-24:
```sql
SELECT 1 AS readiness,
       current_database() AS database_name,
       current_timestamp AS checked_at,
       current_setting('server_version') AS postgres_version;
```

Observed result: readiness `1`, database `neondb`, PostgreSQL `18.7`.

This verifies direct Neon database connectivity. It does **not** verify the deployed Next.js application's `/api/health` route or prove that the Netlify deployment is using this exact staging branch.

## 3. Migration rehearsal and rollback

- Staging `_prisma_migrations` contains 8 records; all have `finished_at` set, no `rolled_back_at`, and one applied step.
- A disposable migration rehearsal created a temporary test table and inserted a marker row. The row was read back successfully.
- The migration was then discarded with `apply_changes=false`; the temporary branch was deleted. No test schema change was applied to the parent database.
- This is a successful disposable migration apply/read/discard rehearsal, not a rollback of a production-like AGILEMIS application migration. A full rehearsal must use the exact next Prisma migration against a staging clone and verify application compatibility before and after rollback/restore.

## 4. Backup and restore

- An existing manual snapshot named `AGILEMIS-before-environment-setup-2026-12-20` was available.
- A restore rehearsal created a separate Neon branch `agilemis-restore-rehearsal-2026-12-24`.
- Restored branch became ready; `SELECT 1` succeeded on PostgreSQL 18.7 and 26 tables were visible.
- The restore rehearsal branch was not finalized over staging or production.
- A new snapshot of the current staging branch was rejected because Neon snapshots are not supported directly on this non-root branch. A new root snapshot attempt was rejected because the project snapshot limit was exceeded.

**Backup status:** historical snapshot restoration is verified; a fresh current-staging backup and restore are still outstanding. Resolve the Neon snapshot quota and capture a fresh approved backup before release.

## 5. Mobile device testing

Repository contract checks do not substitute for device testing. Physical Android and iOS installation, login, session expiry/revocation, monitoring submission, asset inspection, network interruption and secure-storage checks remain pending. Record device model, OS version, build ID, tester, date and test evidence in the acceptance record.

## 6. Field-user acceptance

Field-user acceptance remains pending. Designated programme representatives must execute the staging checklist with synthetic data and record role/LGA scope, outcomes, defects and sign-off. Finance and Procurement dashboard summaries remain excluded from dashboard summaries; their modules still require their own functional acceptance.

## 7. Production release approval

Production release remains **NOT APPROVED**. Required evidence includes:
- resolved or formally accepted dependency findings;
- fresh backup and successful restore rehearsal;
- migration rehearsal for the release candidate;
- live application health verification;
- role/LGA and module acceptance;
- Android/iOS device testing;
- field-user and safeguarding/privacy sign-off;
- named technical and programme release approvals.

No production deployment, production database migration or production data change is authorized by this evidence record.


---

## 8. Post-remediation update — 2026-12-24

This section supersedes the earlier dependency status above for the latest staging commit. The earlier audit results are retained as historical evidence.

### Dependency remediation and latest verification

- Remediation PR: [#167](https://github.com/hawwanbashir/AGILE-PMIS/pull/167), merged to `staging`.
- Merge commit: `103ce3a0d76c2f6284bee76d3ad836a8b3d83cd7`.
- Next.js updated to `15.5.31`; Prisma and `@prisma/client` remain on `6.19.3` to avoid an untested major migration.
- Replaced the vulnerable `xlsx` dependency with `exceljs-community@5.3.0`; the School Analytics export retains Summary, Schools, LGA Ranking and Class Enrolment worksheets.
- Added tested dependency overrides for `deepmerge-ts`, `effect`, `minimatch` and `postcss`.
- A clean isolated checkout passed `npm ci`, 47 contract tests, Prisma schema validation, Next.js production build and `npm audit --audit-level=low` with zero reported vulnerabilities.
- GitHub staging verification run #390 (ID `51491854436`) passed; dependency audit run #6 (ID `51491854547`) passed with zero vulnerabilities.

### Live staging smoke test

After the merge, the deployed staging host `https://agilemis-staging.netlify.app` was checked:

- `/` redirected to the login page and returned HTTP 200.
- `/login` returned HTTP 200.
- `/api/health` returned HTTP 200 with application status `ok` and database status `connected`.
- `/api/lgas` and `/api/schools` returned HTTP 401 without a session, as expected for protected endpoints.

These checks verify public login availability and health/database connectivity. They do not constitute authenticated role-by-role workflow acceptance. The Netlify PR preview for PR #167 returned database-unavailable 503 because that preview environment did not have the required database environment configured; the merged staging deployment health check succeeded.

### Remaining release gates

The following remain open and must not be marked complete based on CI alone:

1. Authenticated role-by-role and LGA-isolation testing with approved staging test accounts.
2. Full module workflows and programme-owner acceptance using synthetic data.
3. Android and iOS installation and field workflow testing on real devices.
4. Fresh current-staging backup and restore rehearsal. The previous restore rehearsal used a historical snapshot, and the snapshot quota issue remains unresolved.
5. Exact release-candidate migration rehearsal and rollback/restore evidence.
6. Accessibility, performance, support and operational readiness sign-off.

**Production remains NOT APPROVED.** The staging changes above did not modify the production branch or production database. Finance and Procurement remain independent modules; their summaries are excluded from the dashboards as required.


### First-administrator bootstrap gate

The staging repository's bootstrap guide states that staging has no user accounts and that the first `SUPER_ADMIN` must be created through the one-time bootstrap endpoint. This has not been performed in this work session. It requires the deployment owner to configure separate, random `AUTH_SECRET` and `AGILEMIS_BOOTSTRAP_TOKEN` values in the staging deployment environment, then submit the authorized administrator's own name, email and password over a trusted connection. The bootstrap token must be removed immediately after successful creation. No credentials were requested, generated, stored or exposed here; therefore authenticated role-by-role testing remains blocked until the staging administrator is initialized.


### Staging module-access confirmation — user-reported, 2026-12-24

The staging administrator has reported that all top-level header menus and all application modules are functioning when accessed through the staging site. The administrator also confirmed successful sign-in with the existing `SUPER_ADMIN` account and verified the session endpoint returns the authenticated user and role.

**Evidence classification:** user-reported staging smoke/UAT confirmation. This is evidence that the administrator could access and navigate the modules; it is not independent proof that every create, read, update, delete, approval, validation, export, audit-log, permission-boundary or end-to-end business workflow has passed. Those workflow-level checks, including role/LGA isolation and field-user sign-off, remain required before production approval.

The dashboard header still showed a “Sign in” link after authentication in the supplied screenshot. The authenticated session endpoint returned the `SUPER_ADMIN` user, so this is recorded as a presentation/header-state issue to investigate separately; it does not negate the successful session response.

No production deployment or production data change is authorized by this user-reported confirmation.
