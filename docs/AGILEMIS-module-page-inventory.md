# AGILEMIS module and page inventory

This inventory reflects the route pages present in the staging repository tree at the time of this change. A route's presence confirms a page file exists; it does not, by itself, certify that every workflow on that page is complete or accepted.

## Overview
- `/dashboard` — programme overview, displayed immediately after successful login with the shared module navigation sidebar

## Programme Management
- `/projects` — project register
- `/workplans` — workplans and activities

## Infrastructure Management
- `/infrastructure` — infrastructure workspace
- `/infrastructure/inspections` — infrastructure inspections
- `/infrastructure/maintenance` — maintenance and repairs
- `/infrastructure/performance` — infrastructure performance
- `/facility-assessments` — facility assessments
- `/school-assets` — school asset register
- `/school-assets/[id]` — individual asset detail
- `/school-assets/inspections` — asset inspections
- `/school-assets/lifecycle` — asset lifecycle
- `/school-assets/maintenance-history` — asset maintenance history
- `/school-assets/movements` — asset movements
- `/school-assets/reports` — asset reports
- `/school-assets/stocktakes` — asset stocktakes

## School and Education Management
- `/schools` — school directory and registration
- `/school-analytics` — school analytics
- `/school-population` — school population
- `/school-classes` — class enrolment
- `/academic-years` — academic-year management

## Monitoring and Evaluation
- `/monitoring` — monitoring visits and observations
- `/indicators` — programme indicators and targets
- `/indicators/performance` — indicator performance
- `/indicators` — indicator configuration, annual targets, observation submission and verification

## Finance and Procurement
- `/finance` — finance workspace
- `/finance/treasury` — treasury
- `/procurement` — procurement workspace
- `/procurement/asset-registrations` — goods receipt to asset registration

Finance and Procurement remain separate functional areas. Their summaries must not be added to the main programme dashboard.

## Beneficiary Management
- `/beneficiaries` — beneficiary and household management, verification and support workflows

## Grievance Redress Mechanism (GRM)
- `/grm` — grievance registration, workflow, action history and aggregate reporting

## Safeguarding Management
- `/safeguarding` — restricted safeguarding case and follow-up workspace

## Administration
- `/users` — user management

## Known navigation gaps / follow-up
The following capabilities were included in the proposed information architecture but were not confirmed as standalone page routes in the inspected staging tree:
- Programme registration separate from project registration
- GRM assignment and escalation workflow, dedicated SLA trend reporting and formal export templates (initial GRM intake, case workflow, status/category reporting and metadata CSV export are implemented; further workflow requirements need acceptance)
- Dedicated programme indicators/targets configuration separate from M&E indicator page
- Dedicated results verification page
- Dedicated consolidated reports centre
- LGA administration page
- Roles and permissions administration page
- System configuration, notifications, audit log, data import/export and help/documentation pages

Do not create duplicate pages merely to satisfy a label. First confirm whether each capability is already implemented as a tab, workflow, API or shared service within an existing page. Add a dedicated route only where the workflow and authorization requirements justify it.

## Validation rule
For every route, acceptance testing must cover page loading, API success/error states, form validation, authorization, LGA scoping, audit events where applicable, responsive layout and the relevant end-to-end business workflow.
