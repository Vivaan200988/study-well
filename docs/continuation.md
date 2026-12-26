# Studywell AI release checkpoint · November 29, 2026
## 4 December 2026 · Make selected branch visible in syllabus cards

The screenshot's University of Mumbai Semester I entry is tagged to Information Technology in the catalogue; Mumbai's first-year engineering subjects are shared, so the subject names overlap with other branches. The profile filter returns only the IT-tagged record for an IT profile. The card omitted the branch label, making the matching IT source look like the previous branch. Cards now show their exact branch beside the institution, and a regression test verifies that an IT profile excludes EXTC records. Build, 92 JavaScript tests and 32 Python tests pass.

## 4 December 2026 · Live global institution search fallback

The profile institution picker now searches the bundled 10,275-entry directory first, then falls back to the open Research Organization Registry (ROR) API when the learner types a query without a strong local match. ROR matches are visibly labeled “Global directory” and include the official HTTPS website where ROR provides one. A selected ROR entry can use the existing bounded syllabus discovery flow; official syllabus fetches remain constrained to that institution's HTTPS host. Non-public IP and local host targets are rejected. On the Course syllabuses page, saved local results remain immediate; learners can explicitly search the global directory and choose a match. Unknown schools can still be typed into the profile without being silently treated as verified.

The live fallback is intentionally not described as “all colleges”: ROR focuses on research organizations and its education records do not cover every school, campus, or teaching college. This widens discovery without fabricating records or curricula. ROR data is CC0 and available through its API ([ROR](https://ror.org/about)); live smoke test found University of Kigali (`uok.ac.rw`) absent from the bundled list. Existing exact short-form matches remain local/fast and do not wait on the external service. Build, 91 JavaScript tests, 32 Python tests, and the live ROR smoke test passed.

## 4 December 2026 · Semester-by-semester subject view

The learner syllabus card now separates the saved current-semester subjects from the verified next-semester subjects. Next-semester entries come from the matching published curriculum, verified campus reference, or scoped catalogue. If none exists, the interface says the next semester has not been verified instead of inventing a list. Students can edit and save their current-period list, and it remains scoped to their academic profile. KJSIT R-2025 Semester I and II appear in separate columns. On narrow screens, the columns stack vertically.

The integrated UI test checks the 11 Semester I subjects and 10 Semester II subjects. Build, 87 JavaScript tests and 30 Python tests pass. This cycle continues the global syllabus source work with support for sitemap declarations in robots.txt, conventional sitemaps, sitemap indexes, and official course pages. Coverage still depends on a college publishing readable, accessible source documents.

## 4 December 2026 · Global official-site syllabus discovery

The hosted discovery path now also checks same-domain sitemap files and sitemap indexes, follows a small bounded set of child maps, and prioritizes entries whose URLs mention the requested branch/course and academic content. If such a page has matching course words, curriculum wording, a semester table and readable content, the official page is saved with its source URL. Existing direct KJSIT and VJTI routes remain.

A generic sitemap fixture passes alongside the institute-specific source tests. Build and 86 JavaScript tests pass. Python's existing 30 tests passed immediately before this edge-only sitemap expansion. Sitemaps and academic pages differ across institutions, so discovery still depends on accessible, descriptive official source pages and cannot guarantee an exhaustive world catalogue.

## 4 December 2026 · Repair KJSIT direct syllabus fetch

The KJSIT fallback referenced the normalized course-name tokens before initializing them. That exception was swallowed by fallback handling, so an available official curriculum page still ended with “No matching syllabus.” Moved token extraction before source matching. A KJSIT Computer Engineering fixture confirms that the official semester table is returned and the generic crawler is not invoked. VJTI's official first-year PDF route stays covered.

Build and 85 JavaScript plus 30 Python tests pass. Earlier note identifying the root cause as homepage link discovery was incomplete; initialization order was the immediate defect. [KJSIT curriculum](https://kjsit.somaiya.edu.in/en/programme/computer-engineering/)

This repairs the two mapped examples. It does not constitute coverage for every branch or college. More official curriculum sources must be added as their programmes are verified.

## 4 December 2026 · Direct official syllabus sources for KJSIT and VJTI Computer Engineering

The reported error still appeared because the generic institution crawler did not locate sources whose links/pages were not discoverable from the institution homepage. Added a narrow, course-matched official source route. KJSIT Computer Engineering returns the official programme page, which contains its semester I–VIII curriculum table. VJTI Computer Engineering returns the official B.Tech Computer Engineering and Information Technology first-year syllabus PDF for the 2023–24 batch, which covers semesters I and II. VJTI semester III and later do not use this first-year source. Other courses still use the general official crawler and may need an official source upload.

A fixture verifies the VJTI semester-I request returns a PDF and canonical source URL. Build and all 84 JavaScript tests pass. Python tests are unchanged and passed in the preceding cycle. Official source evidence: [KJSIT Computer Engineering curriculum](https://kjsit.somaiya.edu.in/en/programme/computer-engineering/) · [VJTI first-year CE & IT curriculum, 2023–24](https://vjti.ac.in/wp-content/uploads/2024/05/New-FY-BTech-CE-IT-Syllabus-Semester-I-II_Jan_16_2024.pdf).

Next priority is capture the user's actual selected college, course and semester in a real sign-in smoke to verify the reported screen end-to-end. Add more VJTI branches only with their matching official course documents.

## 4 December 2026 · Save course pages with embedded syllabuses

The official K J Somaiya Institute of Technology Computer Engineering course page publishes its curriculum inside a semester table, not through a separate syllabus PDF link. The old fetcher crawled linked documents only, causing the “No matching syllabus” error. Discovery now checks a page only when its heading matches the requested course and it contains both curriculum wording, a table, and semester labels. It saves the official page text with its URL as provenance. Other course pages retain the existing linked-PDF flow. It does not treat general institution pages as matching syllabuses.

A discovery fixture confirms the embedded semester table is returned with the exact course-page URL. Build and 83 JavaScript plus 30 Python tests pass. VJTI’s official site publishes dedicated scheme/syllabus PDF links by branch and year; this generic discovery improvement does not yet catalogue them. [KJSIT Computer Engineering curriculum](https://kjsit.somaiya.edu.in/en/programme/computer-engineering/) · [VJTI Electronics and Telecommunication syllabuses](https://vjti.ac.in/electronics-engineering/)

Next priority is mapping the specific course-page and downloadable source into validated, cohort-aware subject outlines. A whole-programme page can include all eight semesters, so profile display should still be checked for semester scoping.

## 4 December 2026 · KJSIT and VJTI profile search

Starting from the deployed v34 revision, added official directory entries for K J Somaiya Institute of Technology (KJSIT) and Veermata Jijabai Technological Institute (VJTI). Both short forms return one canonical name, country and institutional host in the student profile lookup. The entries also flow through the hosted and native directory endpoints. Lookup support does not claim that either curriculum has been sourced or verified.

Names and hosts checked against the institute site and Government of Maharashtra CET Cell for KJSIT, and the VJTI official website. Build completed; all 82 JavaScript and 30 Python tests passed, including both alias-to-record assertions. [KJSIT admissions directory](https://fe2026.mahacet.org/StaticPages/frmInstituteSummary?InstituteCode=03209) · [KJSIT official site](https://kjsit.somaiya.edu.in/en/) · [VJTI official site](https://vjti.ac.in/)

Next priority is finding official, cohort-specific curricula for both institutes. Directory lookup only establishes the institution match.

## 4 December 2026 · Annual programme years and saved syllabus outlines

Starting revision 7ec76fc, published as v32. IGNOU and its full university name now resolve to the same directory entry. A BTS undergraduate profile offers three academic years. Students can review selected courses for their year and save their own list. Authoritative owner-published programme structures continue to control the profile picker. Saved syllabus outlines now use explicit year and semester headings, including nested semesters and roman numerals. A document without recognized period headings is labelled as a full outline. This release requires no database migration.

The official programme listing describes a three-year, 96-credit BTS. Its Year 1 entries include TS-1 and TS-2, Year 2 includes TS-4 and TS-5, and Year 3 includes TS-6 and PTS-6. These six selections are the reference shipped here. No effective admission cohort is stated. Research on 4 December used the indexed official HTML. The direct request returned HTTP 503. The programme listing and page 3 of the School Board minutes disagree about the year for TS-3, so it is excluded pending a cohort-specific programme guide. Do not apply this list to BATS or BFTTM. [IGNOU BTS programme](https://www.ignou.ac.in/schools/programme/BTS) · [School Board minutes](https://www.ignou.ac.in/viewFile/MOM/BSOTHSM/SBM-13.pdf)

Verification covered the production build, 80 JavaScript tests and 30 Python tests. An isolated native service and Chromium at 360 and 1440 px verified the two Year 2 suggestions, review/save, persistence after navigation, and a three-page syllabus PDF with a different subject in each year. Only its Year 2 subject appeared. Tests also cover unknown programmes, semester profiles, invalid period submissions, nested headings and documents without explicit periods.

A second reference was added for students who choose the January 2020 prospectus edition. That dated prospectus lists an additional course and language options for Year 1, the foundation science and project courses for Year 2, and TS-3 for Year 3. This clarifies the earlier TS-3 conflict as a difference between published editions. The year 1 TS-1 reader links three 2017 eGyanKosh units. These unit links are sourced from IGNOU’s repository. This reference does not claim those units are the complete BTS curriculum. The selected prospectus is served from its official IGNOU PDF. The app explicitly returns to the general programme overview when the student clears the edition selector.

This cycle also refreshed the optional rose profile accent to a pink and lilac palette in light and dark themes, with matching home hero and active navigation styling. The existing manual theme choice and classic accent remain available.

Tests include the January 2020 edition selector, year-specific TS-3, three TS-1 unit references, search filtering, resetting to the general view, clean materials and unchanged student subjects. The native responsive smoke remains 360 px and 1440 px; the production build and both automated suites pass.

Sources: [IGNOU January 2020 Common Prospectus, p. 45](https://igram.ignou.ac.in/Alerts/Common-Prospectus-Jan2020-E.pdf#page=45) · [TS-1 course collection](https://egyankosh.ac.in/handle/123456789/16350) · [Unit 1](https://www.egyankosh.ac.in/handle/123456789/16584) · [Unit 2](https://egyankosh.ac.in/handle/123456789/16585) · [Unit 3](https://egyankosh.ac.in/handle/123456789/16586)

Next priority is a cohort-dated 2023 BTSOL prospectus and its sources. Keep BTS and BTSOL identifiers separate and allow no inferred programme transfer. Consult the Sites deployment record for this revision before starting the next cycle.

## 4 December 2026 · First-year Applied Physics

Started from the clean deployed v31 source at 7dd33c5. Existing mathematics guides now share the semester card with separately downloadable subject guides. BSC102 has six searchable theory modules with branch-specific page references across 28 verified first-semester University of Mumbai branches. The module list also flows into newly generated semester library sheets. No account or database migration is required. [Source URLs, PDF pages and fingerprints](mumbai-applied-physics.md)

The production build, 77 JavaScript tests and 29 Python tests passed. Chromium checked the Civil Engineering physics guide at 360 and 1440 pixels and downloaded the subject PDF. The Computer Science and Design PDF returned 403 and its alternate hostname returned 503. Next priority is the annual curriculum workflow or another official institution outside this coverage. Read the Sites deployment record for this commit before initiating another release.

## 4 December 2026 · University of Mumbai first-year mathematics

Started from the clean deployed v30 revision 6521bc0. The University of Mumbai's Academic Council records dated 25 March 2026 identify the revised NEP B.E. scheme as applying progressively from academic year 2024–25. Cover page 5 identifies each branch. The official PDFs were retrieved and the numbered module contents compared on 4 December. PDF page numbers below count from one and refer to the first numbered subtopic in each module.

| Official branch syllabus | BSC101 pages for modules 1–6 | BSC201 pages for modules 1–6 | Retrieved PDF SHA-256 |
| --- | --- | --- | --- |
| [Civil Engineering](https://mu.ac.in/admin/upload/circular/416157.3%20%28R-A%29%20B.E%20%28Civil%20Engineering%29%20Revised%20%28Sem%20I%20%26%20II%29%20UG%202024-25%20%28NEP%202020%29.pdf) | 19 / 19 / 19 / 19 / 20 / 20 | 68 / 68 / 68 / 68 / 69 / 69 | b3bfc5d9c479760e9d5b236af6121b72a28c19e3f35d9ae73626f86c25b1c6b2 |
| [Computer Engineering](https://mu.ac.in/admin/upload/circular/985767.9%20%28R-A%29%20B.E%20%28COMPUTER%20Engineering%29%20Revised%20%28Sem%20I%20%26%20II%29%20UG%202024-25%20%28NEP%202020%29.pdf) | 19 / 19 / 19 / 20 / 20 / 20 | 68 / 68 / 68 / 68 / 68 / 69 | d65af7947b6891684aa1ea71cd37c2c14169356c547376a1d377ad9177ac60e0 |
| [Electronics and Telecommunication Engineering](https://mu.ac.in/admin/upload/circular/221487.28%20%28R-A%29%20B.E%20%28Electronics%20and%20Telecommunication%20Engineering%29%20Revised%20%28Sem%20I%20%26%20II%29%20UG%202024-25%20%28NEP%202020%29.pdf) | 18 / 18 / 18 / 19 / 19 / 19 | 67 / 67 / 68 / 68 / 68 / 68 | 6d2fa8e0c6c01ed9f6beb43cbba746fd47ef7c07ca48c1ea0786d7f237b39253 |

The existing semester cards now include twelve concise module summaries across the two mathematics subjects. Search includes module names, codes and topics. Each module opens the correct page in the branch-specific source. The course guide and newly saved library sheets carry the topic outline and PDF page references. This release requires no database migration. Existing uploads remain the student's original copies.

The production build passed 76 JavaScript and 29 Python tests. Regression tests check the six branch/semester records, source-page mappings and semester isolation. Headless Chromium exercised the Civil Semester II flow at 360 and 1440 pixels. The other first-year subjects, independent annual programmes and KJSSE unit-level outlines still need verified coverage. Next priority is a scoped annual curriculum or another dated, first-year module source.

## 4 December 2026 · K J Somaiya first-year Computer Engineering

Started from the published version 29 commit b1cc4a5 on a clean main branch. Indexed the first-year SVU R-2025 table on the Computer Engineering programme page for K J Somaiya School of Engineering, Vidyavihar, Mumbai. The curriculum selector identifies the table as First Year (SVU R-2025). The two table columns list eleven Semester I entries and ten Semester II entries. The programme is four years, with eight semesters. It also lists R-2023 first year and SVU-2020 later years separately. The institutional page identifies the scheme and year of study but gives no admission-batch adoption rule or unit-level teaching outline for this table. The subjects include the two unnamed programme-specific placeholders as labelled by the institution. [Official programme and Curriculum section](https://kjsce.somaiya.edu/en/programme/bachelor-of-technology-computer-engineering/)

Learners can resolve KJSSE/KJSCE in the college field, view the verified table for their current semester, and review the merged list before saving it to their account. The new directory entry is appended to preserve previously issued numeric IDs. An unrelated college, affiliation, branch or level does not inherit these subjects. The two profile APIs reject semester nine and accept semester eight. No database migration or merchant configuration.

The production build and automated suites ran on disposable data. Verification includes matching and conflicting profiles, the undergraduate/annual distinction, selecting the proper semester, saving the reviewed list and opening it at 360 and 1440 pixels. The digital source is an HTML table without printed page numbers. Next priority is a dated institution-issued module syllabus with page-level evidence for a first-year course. Check the existing edition and campus before attaching material. The separate Somaiya BPharm adoption question remains unresolved.

## 4 December 2026 · Request audit and learner workflow fixes

Resumed from version 28 at 93bee65. See [request coverage and remaining work](request-audit.md). Account-scoped preferences use existing private records. No schema migration is required. Quiz Studio can hide and restore materials, including its quiz and mock selectors. Management links directly to the opt-in worldwide leaderboard. Each accumulated timer minute counts as one XP. Gender and colour preferences are private. The two institution fields resolve known aliases on save and the syllabus page can retry discovery for pharmacy courses. Discovery tries the alternate official www host when the first host fails. Independent hosted Overview queries run concurrently.

The final build passed 72 JavaScript and 28 Python tests. A fresh Chromium check at 360 and 1440 pixels verified saved appearance, hiding, reload, restoration, leaderboard navigation and horizontal fit on disposable accounts. The production latency change has not been measured. The next syllabus priority is a verified institution-issued course and cohort outside the existing coverage. Somaiya Mumbai BPharm adoption remains unresolved. Check Sites for the successful deployment corresponding to this source commit before repeating publication.

## December 1 development cycle

## December 2 monetization backend slice

- Added migration 0010 for subscription orders, idempotency-ready payment events, platform cost entries and staff payout records. The records are separate from learner content and use status fields for pending, active, failed, cancelled, refunded and paid workflows.
- Added authenticated `/api/billing/plans` catalog and server-side checkout gate. It reports Free, Plus, Pro Study and Institution offers and returns a clear 503 until a payment provider and checkout URL are configured. No premium entitlement is created by checkout.
- Added an interface test covering plan catalog order and the unconfigured-payment response. The full JavaScript suite now passes 65 tests. Live payment transactions, webhooks, refunds, tax settlement and payouts remain unconfigured and therefore unverified.

- Baseline was deployed version 22. Reviewed React routes, native and hosted API implementations, local SQLite schema, published curriculum coverage, class permissions, AI configuration and existing test suites. The [product roadmap](product-roadmap.md) records priorities and acceptance evidence for the expanded brief.
- Implemented a searchable grouped owner console with a dedicated mobile section selector, light and dark themes, period-filtered completion chart, support inbox access and enrolment breakdown. Counts come from the existing owner API.
- Home and Performance now share a next-task recommendation based on today's study slot, a pending checklist item, the next exam, quiz accuracy and available material. Actions open the associated material, adaptive quiz, checklist or planner. Empty accounts can upload their first material. An unattempted quiz average displays as unmeasured.
- The planner skips a slot that contains a scheduled exam start even when a later exam is available, and identifies the conflicting date and time. Examination end times are not collected and cannot be compared.
- Production build succeeded. 64 JavaScript tests and 27 Python tests passed on disposable databases. The UI tests exercised owner navigation, period selection, a mobile menu toggle, a real recommended quiz through scoring, and owner isolation. The managed preview could not bind its assigned port. Rendered viewport and assistive-technology checks remain pending.
- Next cycle: verified institution-specific syllabuses and cohort matching. Retain explicit source uncertainty where institutional adoption is unclear. Teacher verification and reporting/blocking safeguards are the following priority. Check the latest deployed version before releasing subsequent work.

This release continues the existing Studywell installation from version 16, commit 7a6c5fd. Its source repository and production identity are unchanged. The release's Git history identifies the exact source revision. Confirm the deployed revision in Sites before publishing further changes.

| State | Work and verification |
| --- | --- |
| Verified locally | Mixed-format timed mocks save each submitted answer, resume after refresh, enforce the deadline on the server, apply optional negative marking and record the result once. Current quiz evidence and remaining revision tasks feed the readiness and planning views. |
| Verified locally | Research can retrieve Crossref publication metadata with the student's consent. Relevant published course resources can join private documents as sources. Paper comparison retains source papers and years, reports marks distributions and requires human review for proposed paraphrases. |
| Verified locally | OCR processed actual sample scans in Hindi, Marathi, Gujarati and Tamil. Edited revision sheets can be saved to private materials and downloaded as a PDF or text. Students can download concept diagrams and recall slides. |
| Verified locally | Owner-configurable tier limits, short-lived encrypted response reuse for consenting users, bounded failure retries, account deletion with cancellation and audited approval, blocked account reentry and retryable file cleanup. Tests used disposable data. |
| Provider-dependent | Cloud conversation and image inference need a server-side provider. Adapter tests exercised streams, fallback, consent and usage with controlled transports. Configure a compatible vision model for equation transcription and rubric feedback. Verify outputs using representative course material before relying on estimates. On-device chat additionally requires a browser with the model already installed. |
| Pending | Validate live model answers in the target languages, handwriting and numerical marking, accessibility on physical devices, and performance with production-like traffic. Free-response assessment still needs independent evaluation. Additional work includes full question-authoring and grading formats, broader semantic retrieval, cross-language recall evaluation and remaining legacy administration items. |
| Recovered | The workspace disconnected before deployment. Its changes survived. The complete build, both automated suites and the desktop/mobile browser run were repeated. A browser check initially read the condensed workspace list instead of the material detail and targeted a different text field. After correction it verified the persisted Hindi text in the saved material. |

## Verification record

51 JavaScript tests and 26 Python tests passed. Headless Chromium exercised authenticated chat, page citations, persisted history, Markdown, math, rendered diagrams, multilingual revision-sheet storage and PDF download, slide export/reimport, and the mobile mock lifecycle. Tested viewports were 390 and 1440 pixels. A production dependency audit reported zero known advisories at the time of verification.

A local Worker/SQLite exercise issued 60 authenticated source searches across 20 disposable accounts in three batches. All responses contained a page citation. The median was 8 ms and the 95th percentile was 29 ms. This measures the local adapter with an in-memory database and excludes the production network, object store and external model.

## Resume

1. Check the deployed version and the Git working tree. Continue from this release and preserve production records.
2. Use the existing gateway settings documented in studywell-ai.md. Put any provider secret in the server secret store. Use disposable learner accounts and representative consented test documents for evaluation.
3. Verify desktop and mobile after changes. Run the commands below from the repository root. The browser check needs Chromium, Node 24, Python dependencies, and free loopback ports 18437–18439.

~~~sh
npm ci
npm run build
npm test
python -m unittest discover -s tests -p 'test_*.py'
STUDYWELL_TEST_PYTHON="$(command -v python)" node scripts/verify-study-browser.mjs
~~~

The owner panel remains at the direct path /admin. Existing student and teacher navigation does not advertise it. See [AI configuration](studywell-ai.md) and [administration scope](admin-implementation.md).

## November 29 follow-up release

The user approved use of available project credits and automatic continuation after a reset. The existing automation carries that approval. Preserve the existing Sites project and role boundaries. No purchase or merchant setup is authorized.

- Implemented and exercised on isolated databases: class lectures, invited group study, validated Meet and Teams links, session notifications, links to class resources, teacher-confirmed attendance through the existing register, class questions and pinned teacher answers.
- Implemented: pricing for Free and Plus, monthly/annual INR offers, owner-only reversible maintenance, version-checked updates and audit records. Default prices are ₹0 and ₹99/month or ₹999/year. Payment collection remains disabled.
- Implemented: profile period selection by published course structure, annual programmes, eight semesters for the indexed BPharm case, owner-published curriculum editions with version differences and a syllabus issues inbox. For unavailable local curricula the two official PCI schemes can be explicitly selected and searched. The national index persists through source-site interruptions. It does not certify Somaiya adoption. Source lookup still depends on institute availability and document structure. See [source coverage](pharmacy-curriculum.md).
- Implemented: mistake notebook and exact-answer retries, short study plans, selected-PDF ZIP packs with offline checklists and account-scoped progress imports. Import records a learner's self-reported reading completion. It does not verify time spent studying.
- Updated: sign-in, syllabus layout and owner navigation in both themes. Research and configuration are in [hosting and launch plans](hosting-and-plans.md). Teacher/learner navigation omits the owner dashboard.
- Migration 0009 adds live sessions, invitations, class questions, curriculum editions and owner settings. Dedicated records in existing per-user storage hold scheme choices, saved mistakes and offline completion.
- Verification uses npm test (Worker, SQLite and React DOM) and Python unittest discovery. These checks include signed-out protections, nonmember access, restore from maintenance, stale writes, authentic scheme data and account isolation. New visual layouts have not been verified on physical devices. No third-party call, merchant charge, live maintenance toggle or real-account deletion is part of verification.
- Still pending across the original brief: live provider quality evaluation, institution adoption checks and wider institution-specific sources, tested production disaster recovery, commercial payment/refund/subscription lifecycle and remaining admin functions enumerated in admin-implementation.md. Native embedded conferencing remains a separately costed follow-up to the approved external meeting-link workflow.

Release checks passed 59 JavaScript tests and 27 Python tests. The offline artifact test reopened the ZIP and compared the PDF bytes. The React profile and syllabus test selected the revised PCI scheme, rendered the Python subject's units and verified the saved choice through the authenticated API.
### 2026-12-02 — Studywell visual system refresh

- Updated the shared student-facing visual tokens to the requested navy, royal-blue, mint, lavender and warm-yellow palette.
- Added matching dark-mode tokens and refreshed sidebar navigation, active states and hero secondary actions.
- Preserved routes, API contracts, stored records and existing component selectors.
- Verification: `npm run build`; `npm test` (65/65 passing).
- Next priority: continue page-level UX polish (dashboard, syllabus/library and mobile navigation) while preserving backend behavior.

### 2026-12-02 — hourly reliability check

- Re-ran the full JavaScript suite: 65/65 passing.
- Python unittest discovery emitted its dependency warning but did not complete within the execution window; it was stopped after roughly two minutes with no failure traceback. Re-run in the next cycle before claiming a full cross-language verification.
- No source or production data changes were made in this check.

The next bounded Python run also reached its 120-second timeout (`PYTHON_EXIT:124`) after the same deprecation warning and no test result. JavaScript tests and the production build remain green; investigate the Python test runner's blocking fixture separately.

Isolation follow-up: `test_model.py` (3 tests) and `test_classes.py` (1 test) pass quickly. `test_api.py` and `test_learning_release.py` both stall after importing `fastapi.testclient` and emit only the Starlette/httpx deprecation warning before their 25-second bounds. This narrows the blocker to the FastAPI TestClient-based suites; no application code was changed.

Environment evidence: FastAPI `0.141.1`, Starlette `1.6.0`, and httpx `0.28.1` are installed at runtime; a single API test stalls while entering `TestClient(app)`. Dependency alignment or lifespan/test-client teardown needs a controlled follow-up rather than an unverified production change.

