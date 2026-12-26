# Studywell

> Public source export of the existing Studywell Exam Workspace. Deployment-specific identifiers, live account data and the university-hosted PDF are not included. This is a source release, not a claim of active adoption or program eligibility.

Studywell is a personal student-management and exam-preparation workspace. It includes a React dashboard, a Python FastAPI service, durable SQLite storage, and source-grounded quiz generation. A separate adapter lets the same React application run on the private Sites hosting platform.

[Studywell AI release checklist and verification](docs/continuation.md) · [Model and OCR configuration](docs/studywell-ai.md)

## Start the application

The downloadable release includes the compiled React interface. Use Linux with Python 3.12 for the API and its resource-limited PDF reader.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/serve.py
```

Open **http://127.0.0.1:8000**, create an account, and choose a study username, education level, course, institution, and passing year. New accounts start empty. Charts use actual completed quizzes. Prior example results are excluded from performance.

When working from a source checkout, build the client first with Node.js 24 and npm.

```sh
npm ci
npm run build
```

## Using the workspace

| Area | What you can do |
| --- | --- |
| Overview | Start a quiz, upload a PDF, inspect seven-day or thirty-day score trends, and open upcoming exams. Hover, tap, or focus a chart point to read its score. |
| Study materials | Upload a PDF, filter by subject, search titles, inspect an extractive summary and key concepts, download the original, or delete a document. |
| Quiz studio | Choose material, difficulty, and a limit of three, five, or ten questions. Answer each question, move between questions, submit, and review the source evidence. |
| Performance | Inspect overall averages, quiz counts, current and longest streaks, date ranges, and per-subject scores. A chart bucket averages all attempts completed in its interval. |
| Exam planner | Add, edit, and remove exams with a subject, date, and time. Filter upcoming and past exams. The bell shows exams due within seven days. |
| Classes | Students join invitation-only classes. Teachers create classes, publish uploaded notes/syllabuses, and mark present, absent, late, or excused attendance. |
| Students | Create, edit, search, and remove private roster records with contact email and course or class. The roster belongs to the workspace owner. |
| Settings | Manage the signed-in account and appearance. Use My profile to edit course, username, and sharing choices. |

The search control and **Ctrl/Cmd + K** open the document finder. The mobile menu exposes all workspace sections. Theme preference remains on the device. A student profile is a roster record. Authentication is a separate account function.

## Learning and collaboration

- **Uploads** accept multiple PDFs, PNGs, or JPEGs. Choose Notes, Syllabus, or Question paper and enter a subject. Text-based documents take the fast extraction path. Scans can use local English, Hindi, Marathi, Gujarati or Tamil OCR. Sources with insufficient prose remain available for visual study. Photos are saved as single-page PDFs.
- **Exam planner** accepts recurring weekday/time/duration slots and optional preparation material per exam. The rolling two-week plan fits sessions before each exam, considers earlier scores, and rotates theory, practical work and recall. Matched syllabuses supply topic prompts.
- **Studywell AI** searches the selected material for supporting passages, shows its summary and source-page images, creates source-grounded question-and-answer cards and memory chains, and generates original practice quizzes. Generated practice is labelled separately from uploaded past papers. Electrical-resistance material also opens an interactive Ohm’s-law example. The extractive assistant runs without a model key.
- **Course syllabuses** includes 55 verified course and level selections. It also searches a directory of 10,272 institutions across 201 countries and territories. Selecting a known course triggers an official-source import. For a listed institution with another course, discovery follows a small number of public academic links on the institution’s own site. Website availability, academic year, and format determine coverage. Learners can upload their own syllabus for any school or course.
- **Study circle** supports private invitation codes, an inbox for friend requests, individual material grants, revocable download access, and an active-presence study timer. The timer heartbeats only while the tab is visible and recently active, caps delayed heartbeats, and stops when the page is hidden. It measures presence in Studywell; it cannot prove understanding. Friends see completed hours only when enabled. The worldwide leaderboard includes opted-in usernames with completed study time. Removing a connection revokes future downloads. A recipient can retain a copy they have already downloaded.
- **Teacher workspace** is selected in the account profile. Teacher status is self-declared, and students should join only classes run by teachers they know. A class code gives explicit access; teachers see only joined students, students see only their own attendance, and published file access is checked on every download.
- **Sign-in** uses platform authentication on Sites, which supports a Google account through ChatGPT. Native email/password works immediately. To enable direct Google sign-in for a self-hosted installation, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and the HTTPS `STUDYWELL_ORIGIN`. Register `<origin>/api/google/callback` as a Google OAuth web-client redirect URI. Native Google sign-in uses state, PKCE, a verified email and the provider subject identifier.

Institution directory attribution and license are in [the directory license](docs/UNIVERSITY-DIRECTORY-LICENSE.txt). The directory is sourced from [Hipo’s university domains project](https://github.com/Hipo/university-domains-list). Course entries and exact official links are in [the catalog](shared/catalog.json).

## Quiz generation

The default engine operates entirely on the server. It ranks concepts with weighted TextRank over a word co-occurrence graph, identifies source sentences, and constructs multiple-choice recall questions from those sentences. Foundational questions favor topic terms. Advanced questions use graph-ranked terms. Choose a short quiz or all available questions from the source. Answers are graded on the server and the review cites the original sentence.

The native Python service also supports a locally hosted Ollama language model. Start an Ollama server with an installed instruction model and configure these variables before launching Studywell.

```sh
export STUDYWELL_OLLAMA_URL=http://127.0.0.1:11434
export STUDYWELL_OLLAMA_MODEL=llama3.2
python scripts/serve.py
```

When enabled, the API sends up to 12,000 characters of the selected material to that operator-configured endpoint. The service requests structured multiple-choice questions and validates the answer index, distinct choices, lengths, and verbatim supporting quotation. If the model is unavailable or returns invalid data, the local extractive engine supplies the quiz. No model download, external key, or hosted inference service is required for the default experience.

PDF analysis supports text-based PDFs up to 8 MiB, 150 pages, and 180,000 extracted characters. Encrypted PDFs must be unlocked first. Image-only PDFs automatically use English OCR on the uploading device. Keep the page open while it reads each page. The server stores the original PDF alongside the recognized text. Clear scans work best. Concept extraction is optimized for English prose.

## Architecture and storage

| Path | Responsibility |
| --- | --- |
| `src/` | React components, responsive layouts, theme tokens, chart, workflows, and fetch client |
| `backend/main.py` | FastAPI routes, authentication, authorization, upload validation, scoring, and static delivery |
| `backend/store.py` | SQLite lifecycle, account-owned records, sessions, and workspace data |
| `backend/learning.py`, `backend/model.py` | Local NLP and optional language-model integration |
| `backend/pdf_reader.py` | Resource-limited PDF text extraction subprocess |
| `shared/` | SQLite initialization, sample material text, and downloadable sample PDFs |
| `edge/`, `drizzle/` | Sites Worker adapter, hosted question generation, and D1 schema migration |
| `scripts/` | Production build, server startup, and performance benchmark |
| `tests/` | API, model validation, concurrency, dashboard, hosted adapter, and React integration tests |

One origin serves the UI and API. The Python deployment stores accounts in `users`, hashed session identifiers in `sessions`, owned JSON records in `records`, original PDF bytes in `documents`, and authentication/upload rate counters in `limits`. The composite record primary key includes workspace owner, collection, and identifier. File writes and metadata updates commit together. A submitted quiz and its result share an identifier so retries return the stored grade.

The Sites version uses a JavaScript Worker adapter because the hosting runtime executes Worker ES modules. D1 supplies SQLite storage, R2 holds uploaded files, and the platform authenticates signed-in users. Verified platform identity is hashed into a per-user storage key. The hosted adapter uses the extractive question generator. The Python/SQLite service is the self-hosted deployment and runs independently of Sites.

## Configuration

| Variable | Default | Use |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Native HTTP listen interface |
| `PORT` | `8000` | Native HTTP port |
| `STUDYWELL_DB` | `data/studywell.sqlite3` | Durable native database file |
| `STUDYWELL_ORIGIN` | Same host as the request | Canonical HTTPS origin used for browser-origin validation |
| `STUDYWELL_SECURE_COOKIE` | `auto` | Set to `1` behind a TLS reverse proxy |
| `STUDYWELL_OLLAMA_URL` | Unset | Optional operator-controlled inference server |
| `STUDYWELL_OLLAMA_MODEL` | Unset | Installed model name for structured quiz generation |

Production deployment, backup and recovery, and HTTP endpoints are covered in [Operations](docs/OPERATIONS.md). [Security and performance](docs/ASSESSMENT.md) describes the controls, measurements, and verification boundaries.

## Tests

With Python dependencies installed and the active virtual environment selected, run these commands from the project root.

```sh
npm ci
npm run build
python -m unittest discover -s tests -v
npm test
python scripts/benchmark.py
```

The Python suite creates disposable SQLite databases and invokes the actual PDF parser. JavaScript tests exercise the production React and Worker bundles, real SQLite queries through a D1-compatible test interface, and an in-memory object store. Tests download, analyze, generate, answer, and grade a quiz without contacting a third-party model. The optional Ollama transport is tested with a mocked response.

Student profiles use one institution search and one branch or stream field. Diploma, undergraduate and postgraduate students select a current semester in Settings. Course syllabuses matches the saved institution, stream or branch, and academic period. For other directory institutions, the official-site search requires the requested course and period on an academic link. Unindexed subjects can be added by uploading the official syllabus.

University of Mumbai EXTC semester III–IV NEP 2025–26 materials are linked through the official course catalog. The public source export does not redistribute the original university PDF; the application can retrieve the official source, or learners can upload their own authorized copy.

### Academic profiles, resources and support

First name and surname are private profile fields. The account type is fixed on first profile save. Students at affiliated colleges can enter the awarding university and select the semester. The Mumbai first-year catalog includes verified semester tables from the university’s revised NEP 2024–25 engineering documents. Tables identify elective groups where the university offers alternatives. Other institutions use the academic directory and official-source discovery. Successful source downloads are retained by institution, course and period in R2 (hosted) or SQLite (Python). A changed official document URL creates a separate catalog cache entry.

Course syllabuses includes downloadable original practice sheets, links to the official documents and Mumbai’s university past-paper archive. Studywell AI can export notes and source-based Q&A for imported or uploaded materials. Generated questions are practice questions. Historical papers must come from an actual exam archive.

Settings includes Contact us, ticket status and the semester resource shortcut. Administrators can open the support inbox and resolve tickets. Set STUDYWELL_ADMIN_IDS server-side to comma-separated authenticated account IDs (Sites identity on the hosted app, local user ID on Python). Never assign administrator access by a public username or a self-selected teacher role.

### Owner dashboard and updates

The site owner opens /admin for platform totals, 7/30/90-day quiz and attendance reports, class and course directories, support and audience-specific announcements. The hosted route and report endpoints both check the authenticated identity. Counts come from stored records. Quiz reports exclude sample history. Site reports show aggregate learning outcomes. The signed-in user is the only recipient of their attendance and marks alerts. Class file publication alerts current members, and teachers receive join and absence-note updates.

SQLite triggers record new activity within the originating write. The bell lists the latest 100 updates, refreshes when opened and polls visible sessions every 45 seconds. Read state persists across devices. Existing exam reminders and friend requests remain actionable. The first release of the activity inbox starts recording events when migration 0005 is applied. Terms are public at /terms.html.

## Studywell AI

Students open **Studywell AI** from their signed-in workspace. Source search, recall cards, revision sheets, slide exports and adaptive quizzes run without a model provider. The owner manages the model gateway from the direct admin address. See the [integration report and provider setup](docs/studywell-ai.md).
