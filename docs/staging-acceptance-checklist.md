# AGILEMIS staging acceptance checklist

**Purpose:** record evidence that AGILEMIS is safe and usable for the intended programme workflows before live programme data is entered. This checklist is for a disposable or staging environment only.

A green CI build confirms schema validation, authorization tests and compilation. It does not replace database migration rehearsal, real-user testing, security review, backup restoration or operational sign-off.

## 1. Environment and recovery

- [ ] Confirm the staging application points only to a staging Neon project/database.
- [ ] Confirm `DATABASE_URL` uses the pooled connection and `DIRECT_URL` uses the direct Neon connection.
- [ ] Confirm `AUTH_SECRET` and the one-time bootstrap token are generated, stored as deployment secrets and not committed.
- [ ] Create the first administrator using the documented bootstrap procedure; remove the bootstrap token afterwards.
- [ ] Apply all pending migrations to a disposable/staging database and record the migration result.
- [ ] Take a staging backup and successfully restore it to a separate test database.
- [ ] Confirm `/api/health` reports database connectivity without exposing credentials or personal data.
- [ ] Verify logs and error pages do not disclose database URLs, tokens, passwords or sensitive beneficiary/safeguarding data.

## 2. Identity, permissions and LGA isolation

Test with representative accounts for Super Admin, State Coordinator, Project Manager, Finance Officer, Procurement Officer, M&E Officer, Safeguarding Officer, LGA Officer, School Head, Field Officer, Auditor and Executive Viewer.

- [ ] Confirm inactive users cannot sign in or continue using an API session.
- [ ] Confirm role permissions match the approved access matrix.
- [ ] Confirm LGA-scoped accounts can read and change only records in their assigned LGA.
- [ ] Attempt cross-LGA reads and writes through both the web UI and direct API requests; confirm denial.
- [ ] Confirm state-wide roles have only their approved state-wide permissions.
- [ ] Confirm API endpoints reject missing, invalid, expired and revoked credentials.
- [ ] Confirm mobile Bearer requests reach route-level authentication and do not require a browser cookie.
- [ ] Confirm logout revokes the mobile token and that the revoked token can no longer access APIs.
- [ ] Confirm audit logs capture important create, update, review, approval, rejection and distribution actions.

## 3. School and programme operations

- [ ] Create and update a school; verify its LGA and school code.
- [ ] Confirm a school cannot be deleted while it has linked programme, population, class, asset, assessment or monitoring records.
- [ ] Create and activate an academic year; confirm only one year is active.
- [ ] Record school population and class enrolment; verify totals and LGA boundaries.
- [ ] Register a project, update its status and budget, and verify date and budget constraints.
- [ ] Create a workplan and activities; submit it for review.
- [ ] Confirm the workplan creator and responsible officer cannot review their own workplan.
- [ ] Submit a monitoring visit and verify that another authorized reviewer can review it, but the submitting officer cannot.
- [ ] Confirm monitoring reports and dashboards reflect the recorded data.

## 4. Infrastructure and school assets

- [ ] Record project progress and submit an infrastructure inspection.
- [ ] Confirm an inspector cannot verify or reject their own inspection.
- [ ] Record facility condition assessments and verify school/LGA association.
- [ ] Create, assign, update and close a maintenance request with resolution notes.
- [ ] Register an asset and verify its school, quantity, value and status.
- [ ] Record an asset inspection, movement and maintenance history.
- [ ] Submit a stocktake, record all physical counts and review the variance.
- [ ] Confirm stocktake approval does not automatically change the asset register quantity.
- [ ] Submit an asset retirement/disposal request and verify independent approval and audit history.

## 5. Finance and procurement

- [ ] Create and approve a budget allocation and verify the fiscal year/LGA scope.
- [ ] Submit expenditure requests and verify approval cannot exceed remaining allocation.
- [ ] Confirm requesters cannot approve or reject their own expenditure requests.
- [ ] Create a payment voucher against an approved expenditure and verify the approved amount limit.
- [ ] Confirm voucher creators cannot approve or reject their own vouchers.
- [ ] Create a balanced double-entry journal; confirm an unbalanced journal is rejected.
- [ ] Confirm journal posting and reversal are restricted to authorized state-level approvers and self-approval is blocked.
- [ ] Register a bank account and prepare a reconciliation.
- [ ] Confirm a reconciliation with a remaining difference cannot be marked reconciled.
- [ ] Create a procurement requisition and collect supplier quotations against the approved requisition.
- [ ] Require each completed quotation evaluation to include a 0–100 score and written justification; verify the selected award is auditable.
- [ ] Confirm only an authorized state-level approver can create a contract for the selected evaluated supplier, with the contract amount matching the selected quotation.
- [ ] Activate the contract and record goods receipts using whole-number quantities; confirm cumulative receipts cannot exceed the requisition quantity.
- [ ] Confirm goods cannot be received against an inactive contract and accepted/partial receipts can be registered once as school assets only in the matching LGA.

## 6. Beneficiary and safeguarding controls

Use synthetic test records only.

- [ ] Register a household and beneficiary with a unique code and valid LGA.
- [ ] Verify a beneficiary using a different authorized officer from the registration officer.
- [ ] Confirm a beneficiary verification decision cannot be repeated once the registration is no longer pending.
- [ ] Record support only for verified beneficiaries and within the correct LGA.
- [ ] Confirm the officer who records support cannot approve, reject or distribute that same support.
- [ ] Verify that beneficiary exports and screens expose only approved fields to authorized roles.
- [ ] Confirm safeguarding case data is restricted to approved safeguarding roles and LGA scope.
- [ ] Record follow-ups and verify only authorized safeguarding staff can read or add them.
- [ ] Confirm no safeguarding or beneficiary sensitive data is cached by the mobile app.

## 7. Mobile and user acceptance

- [ ] Configure `EXPO_PUBLIC_API_URL` to the HTTPS staging host; never place secrets in Expo public variables.
- [ ] Build and install an Android development/preview build on a supported test device.
- [ ] Build and install an iOS development build on a supported test device.
- [ ] Test sign-in, profile loading, token expiry/revocation and sign-out.
- [ ] Submit a school monitoring visit and verify it appears in the web application and audit trail.
- [ ] Test slow/intermittent connectivity and clear error handling.
- [ ] Confirm no beneficiary, safeguarding or authentication secrets are stored in plaintext or cached offline.
- [ ] Obtain field-user feedback on labels, data entry, accessibility and usability.

## 8. Release sign-off

Record the following before production release:

| Area | Evidence / reference | Owner | Status |
|---|---|---|---|
| Environment and migration rehearsal |  |  | Pending |
| Backup and restore test |  |  | Pending |
| Security and role/LGA testing |  |  | Pending |
| Programme and M&E acceptance |  |  | Pending |
| Finance and procurement acceptance |  |  | Pending |
| Safeguarding and privacy review |  |  | Pending |
| Mobile device testing |  |  | Pending |
| Accessibility and performance |  |  | Pending |
| Operational support and monitoring |  |  | Pending |
| Authorized production release |  |  | Pending |

**Release rule:** do not enter live beneficiary data or deploy to production until all required checks are evidenced, outstanding risks are accepted by the responsible programme owners, and the production release is explicitly approved.
