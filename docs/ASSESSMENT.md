# Security and performance assessment

## Verified controls

| Area | Control and verification |
| --- | --- |
| Authentication | Salted scrypt with N=32768, r=8, p=1, a random 16-byte salt, and constant-time comparison. Unknown accounts take the password-hashing path as well. Tests cover sign-in failures, email uniqueness, registration, sign-out, and session expiry. |
| Session handling | Native sessions use 32-byte random tokens, server-side SHA-256 digests, HttpOnly and SameSite=Lax cookies, rotation on sign-in or promotion, and a 14-day expiry. Secure cookie mode can be enforced behind HTTPS. |
| Workspace isolation | Every record and file operation binds both owner and identifier. Tests use two independent clients to confirm that student records and PDFs belong to their owner. |
| Classroom authorization | Only a teacher profile can create a class. Students opt in with a class code. Attendance writes require class ownership, student reads return only that student’s rows, and class downloads re-check active membership. Teacher status is clearly labelled self-declared. |
| Active-time integrity | Study time is added by bounded server heartbeats. The browser sends heartbeats only while visible and recently active, stops on page hide, and delayed requests can add at most 70 seconds. This verifies app presence, not learning or attention. |
| Input and browser controls | Parameterized SQL, field and body limits, same-origin mutation checks, content-security policy, no-sniff responses, and private no-store API responses. React renders document text and user input as text nodes. |
| File handling | The native service checks the PDF signature, limits bytes and pages, and runs parsing in a child process with a 384 MiB address-space cap, CPU limit, and ten-second wall timeout. Non-text, unreadable, or encrypted documents produce actionable errors. Downloads use attachment disposition. |
| Capacity | Per workspace, uploads are limited to 100 documents and 64 MiB of originals. Exams and students are limited to 500 per collection. Up to 20 unfinished quizzes are retained. Authentication, new sample workspaces, and uploads have separate native IP-based limits. |
| Grading integrity | The server keeps answers private until submission. The native implementation uses an immediate SQLite transaction. Submitting one quiz from four concurrent requests produced one result. The hosted adapter uses an atomic D1 batch and a unique owner/collection/quiz key. |
| Model integration | The default engine performs local extraction. Optional model output is validated before persistence, including an exact supporting quotation. The endpoint comes from operator configuration. Quiz requests cannot select an arbitrary network destination or execute tools. |

The automated review covers application behavior and dependency advisories. Independent penetration testing, infrastructure configuration review, and institution-specific privacy compliance have not been performed. Protect operator access, database files, uploaded materials, and backups according to your enrollment and retention policies. Restoring a backup or deleting accounts is an operator action.

On November 24, 2026, pip-audit returned zero known vulnerabilities for the resolved Python runtime dependencies. npm audit --omit=dev returned zero advisories for the JavaScript production dependency tree. These advisory checks are point-in-time results.

## Measured performance

A repeatable in-process benchmark used FastAPI's test client, SQLite on local disk, a newly registered account and one uploaded reference, and a one-page text PDF. Measurements include request parsing, application logic, database operations, and response construction. Network latency, TLS, and concurrent production load are outside these measurements.

| Operation | Requests | Median | 95th percentile |
| --- | ---: | ---: | ---: |
| Dashboard API | 100 | 2.4 ms | 3.6 ms |
| Generate five questions | 30 | 5.8 ms | 7.7 ms |
| Upload and analyze a one-page PDF | 10 | 103.1 ms | 118.3 ms |

The dashboard query uses the indexed owner/collection prefix of the records primary key. SQLite removes source text, summaries, keywords, and answer reviews from the overview response. Detail endpoints load these fields on demand. The measured overview response was approximately 1.6 KB after the ten extra uploads. The minified browser JavaScript was about 89 KB gzipped, the CSS about 7 KB gzipped, and the generated WebP illustration about 151 KB. Fonts are served locally.

Run `python scripts/benchmark.py` on the deployment hardware to reproduce the measurements. PDF complexity, document length, inference-server latency, and quiz-history size affect timings. Test expected peak concurrency on the chosen instance before setting service-level targets.

## Verification scope

The Python tests cover the full native HTTP request lifecycle, source-grounded generation, grading, persistence, authentication, ownership, and file limits. The JavaScript tests run the compiled UI in a DOM harness and the actual hosted Worker against SQLite-backed test bindings. The hosted PDF test parses and downloads a real PDF. The dashboard tests include time ranges, streak gaps, and empty data.

The deployment reached its ChatGPT sign-in screen in Chrome. A live service check created an isolated workspace, uploaded and analyzed a PDF, compared the downloaded file byte for byte, graded a three-question quiz, and removed the test upload. The hosted SQLite database contains the profiles and entries tables. The managed native preview could not bind its assigned loopback port. The DOM workflow tests verify interactivity. The Dockerfile is supplied for deployment. The application and its build were tested directly on Linux.

The learner release adds tests for account-gated APIs, invitation acceptance, revocable file shares, visibility of study hours, opt-in ranks, overlapping time slots, Google OAuth state, directory search, and real OCR of an image-only electronics exercise. The live official-source check retrieved a CBSE physics syllabus and a University of Mumbai EXTC PDF.
