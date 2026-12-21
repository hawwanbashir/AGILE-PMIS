# AGILEMIS — AGILE Programme Management Information System

AGILEMIS is the Zamfara State programme management information system codebase. The web application uses Next.js, TypeScript, Prisma and PostgreSQL (Neon-compatible). The repository's `staging` branch is the integration target for reviewed development work.

## Implemented web modules

The current staging codebase includes the following web/API workflows:

- **Identity and access:** session-based sign-in, role permissions, active-user checks, LGA-scoped access controls, audit events and secure first-administrator bootstrap.
- **Geography and schools:** Zamfara LGA register, school register, academic years, school population and class enrolment.
- **Programme delivery:** projects, workplans, monitoring visits and programme indicators, targets, observations and performance reporting.
- **Infrastructure:** project progress, inspections, facility assessments, maintenance requests and infrastructure performance reports.
- **School assets:** inventory and valuation, condition inspections, movements, maintenance/disposal workflows and physical stocktake with independent review.
- **Finance:** budget allocations, expenditure requests, payment vouchers, double-entry ledger journals and bank reconciliation.
- **Procurement:** requisitions, supplier quotations, contracts, goods receipts and procurement-to-asset registration.
- **Safeguarding:** restricted case intake and status management, follow-up recording and restricted follow-up history.
- **Reporting:** school, infrastructure, asset and verified M&E performance reports.

A module being present in the repository does not by itself mean that it has completed user acceptance testing or is approved for live programme use.

## Technology and requirements

- Node.js 22 LTS and npm
- Next.js 15 / React 19 / TypeScript
- Prisma 6 and PostgreSQL (Neon)
- GitHub Actions for staging verification
- Netlify deployment configuration
- **Mobile field client:** Expo / React Native sign-in, secure device token storage, school monitoring visits and role-scoped asset inspections; see [mobile/README.md](mobile/README.md). Offline caching and native store-ready builds remain release-readiness items.

## Local development

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Configure a **development or staging** PostgreSQL database. Put the pooled connection string in `DATABASE_URL` and the direct connection string in `DIRECT_URL`. Copy `.env.example` to `.env` and set the required secrets locally. Never commit `.env`.

3. Generate the Prisma client and apply migrations only to the intended non-production database:

   ```bash
   npx prisma generate
   npx prisma migrate deploy
   npm run db:seed
   ```

4. Run checks and the application:

   ```bash
   npm test
   npm run build
   npm run dev
   ```

5. Check application and database readiness at `/api/health`.

## First administrator

Read [docs/secure-first-admin-bootstrap.md](docs/secure-first-admin-bootstrap.md) before initializing an empty staging database. The bootstrap token and `AUTH_SECRET` must be generated and configured as deployment secrets, never committed or shared. Remove the bootstrap token after the first administrator is created.

## Staging and production boundaries

- Development changes are reviewed and merged through pull requests into `staging`.
- CI validates the Prisma schema, generates the Prisma client, runs authorization/LGA tests and builds the Next.js application.
- A successful CI build does **not** apply database migrations, validate a live deployment, or constitute operational acceptance.
- Do not point staging at the production database.
- Production deployment and production migrations require an explicit release approval, verified backups and a reviewed migration/rollback plan.

## Release-readiness gates still required

Before real programme or beneficiary data is entered, complete and record:

1. Staging environment configuration and a secure administrator bootstrap.
2. Migration rehearsal against a disposable/staging database, followed by backup and restore verification.
3. Role-by-role and LGA-by-LGA access testing using representative accounts.
4. End-to-end user acceptance tests for programme, finance, procurement, asset, M&E and safeguarding workflows.
5. Privacy and safeguarding review, retention rules, incident response and audit-log review.
6. Accessibility, performance, browser/device and export/report validation.
7. Android/iOS development-build testing on real devices, mobile field-user acceptance and operational device-session procedures. Secure offline synchronization is optional and must not be enabled until a minimal-data encryption, conflict, retention and purge design is approved.
8. Complete the [staging acceptance checklist](docs/staging-acceptance-checklist.md) and obtain documented programme, finance, safeguarding and operational sign-off.
9. Operational sign-off, monitoring, support ownership and an approved production release plan.

## Important

The repository is actively developed. Do not treat the current staging branch as a production-ready service until all release-readiness gates above are completed and signed off.
