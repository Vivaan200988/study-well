# Studywell administration release

## Route and access

Use /admin directly with the configured site-owner identity. The dashboard is a separate page. Student and teacher navigation contain no admin entry. The API checks the authenticated owner on every management operation. Teachers can submit a resource for review. Only the owner can publish it. Existing student and teacher roles stay locked after onboarding.

## Integrated workflows

| Area | Available in this release |
| --- | --- |
| Accounts | Search students and teachers by username or academic details, export matching directory results, suspend or restore access, grant or end complimentary premium access. The directory shows the latest tracked page activity. The backend enforces suspension on protected educational APIs. |
| Academic hierarchy | Create, rename, order, archive or publish nodes from university through topic. Only archived leaves can be deleted. A draft or archived parent hides its descendants. Published subjects, modules and topics appear under the matching student profile. |
| Publishing | Create and edit academic topics, study resources, practice questions, historical exam questions, revision tasks and timetable notices. Scope publication by institution, course and level, tag subject and module, set display order, review, reject or archive. Version checks prevent stale edits from overwriting newer work. |
| Student view | Course syllabuses displays matching published records, solutions and source links. Students can complete revision tasks. Revising a task requires the new version to be completed. |
| Teacher contributions | The teaching workspace accepts study resources and questions with solutions and sources for owner review. Existing classroom uploads remain available to enrolled members. |
| Paper analysis | Upload PDFs or photos, review extracted question boundaries, enter actual exam years, compare normalized wording across distinct papers, then save a report for review. Source paper and year accompany counts. The analysis uses text matching. |
| Reports | 1-, 7-, 30-, 90- and 365-day quiz and attendance reporting, CSV performance exports, signed-in daily page views and distinct accounts, popular pages, course enrolment and class directories. Page metrics accumulate from deployment. |
| Communication | Announcements target account role and optional institution, course, level and username. Support replies and priorities persist and the submitter can see the reply and resolution. |
| Website settings | Edit student overview text and contact information. Enable an owner-supplied sponsored text link on Overview or Materials. Premium users bypass this placement. |
| Administration | Searchable collapsible navigation, responsive forms, account confirmation dialogs, audit records for publishing, account controls, settings and support responses. Create managed-content snapshots, download JSON and restore as fresh drafts while retaining existing records. |

## Storage and configuration

Migration 0006 adds tables, scoped indexes and transactional audit triggers. It preserves the existing account, file, class and quiz tables. Hosted deployments use the existing Sites identity, D1 and object storage. The Python implementation uses SQLite. Server-side owner configuration is inherited from the existing deployment. The new workflows require no additional paid service or API key. Hosted storage and request quotas still apply. A snapshot contains the managed catalog, not authentication data, private uploads or the entire database.

No payment provider or email delivery service was configured. Complimentary entitlements do not represent a payment. No revenue figures, AI token costs or anonymous visitor estimates are fabricated.

## Verification

Automated tests exercise authorization, role locking, suspension and restoration, audience filtering, version conflicts, publishing, revision completion, catalog appearance in the student interface, ticket replies, snapshot creation and draft restoration, premium banner suppression and source-paper counts. Existing tests exercise registration, class membership, OCR, PDF downloads, quizzes, notifications, privacy and timer activity. Responsive CSS is included; physical-device testing and payment transactions were not performed.

## Earlier administration release scope

This historical release record predates the AI and deletion integrations. See the [current release checklist](continuation.md) for features delivered since this inventory. The complete 28-section specification remains open. Outstanding work includes moving existing hierarchy nodes between parents, account deletion workflows, delegated administrative roles and 2FA, comprehensive account provisioning, question-type-specific marking and CSV import, advanced mock-test authoring, semantic paper comparison and marks distributions. Also pending are AI model and quota controls, handwritten grading, pass-readiness estimates, scheduled email, full binary-file moderation and replacement, PPT/Word import, comprehensive monetization and financial reporting, advanced ad-network integrations, traffic-source and conversion analysis, full database and file restoration, comprehensive audit coverage and expanded branding controls. The current admin workflow publishes timetable notices; students' existing planner and exams remain separate.

Release verification passed 29 JavaScript tests and 24 Python tests. Managed-content restore, teacher submission restrictions, published hierarchy visibility, stale edits, student revision completion, targeted resources, account suspension, direct-route access, support replies, banner entitlements and page-view aggregation were exercised on test databases. Billing, handwritten grading, delegated admin roles and the other pending requirements above were not tested as delivered features.
