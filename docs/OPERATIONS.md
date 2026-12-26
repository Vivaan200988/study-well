# Operations and API

## Native deployment

Use the provided multi-stage Dockerfile or run the Python service under a Linux process supervisor. The image builds the client with Node and runs the Python API under a non-root user. Persist the data volume across restarts.

```sh
docker build -t studywell .
docker volume create studywell-data
docker run -d --name studywell --restart unless-stopped \
  -p 127.0.0.1:8000:8000 -v studywell-data:/var/lib/studywell \
  -e STUDYWELL_ORIGIN=https://study.example.edu \
  -e STUDYWELL_SECURE_COOKIE=1 studywell
```

Replace the example domain with your own. Terminate HTTPS at a reverse proxy, route the entire origin to the service, preserve the Host header, and allow 8 MiB PDF bodies. Configure a timeout longer than the 45-second model read timeout if using Ollama. Keep proxy access logs free of cookies and query strings containing document titles. Limit upstream concurrency and memory to fit the selected host. Enable encrypted storage and encrypted backups where student records require them.

The service uses SQLite WAL and a ten-second busy timeout. Keep the database, WAL, and shared-memory files on local persistent storage. For multi-instance deployments, coordinate writers through a single service or introduce a database server before scaling horizontally. A single native service can handle multiple web sessions and concurrent submissions.

The app checks database access through `GET /api/health`. A healthy service returns `{"status":"ok"}`. The default HttpOnly session expires after 14 days. Sign-out revokes it immediately. Registered workspaces persist.

## Backup and recovery

The native database contains both original PDFs and their records. Use the SQLite backup API to take a consistent snapshot while the service is running. Keep the output outside the live database directory.

```sh
python - /var/lib/studywell/studywell.sqlite3 /backup/studywell-backup.sqlite3 <<'PY'
import sqlite3, sys
from contextlib import closing
with closing(sqlite3.connect(sys.argv[1])) as source, closing(sqlite3.connect(sys.argv[2])) as dest:
    source.backup(dest)
    assert dest.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
PY
```

To verify recovery, start a separate instance on another port with `STUDYWELL_DB` pointing to a copy of the backup. Sign in, inspect a known record, download a PDF, and submit a practice quiz. For a production restore, first stop all writers, preserve the existing database directory, and restore into a fresh directory. Ensure the service account owns the restored file. Enable a clean cutover only after the isolated recovery check. Stored session rows may be revoked after recovery by deleting them while the service is stopped.

## Endpoints

All API paths begin with `/api`. The native client sends cookies on same-origin requests. JSON mutation bodies require the appropriate content type. The upload endpoint accepts raw PDF bytes and query parameters. Errors return a `detail` message. Common statuses are 401 for missing or expired identity, 403 for origin mismatch, 404 for missing or inaccessible records, 409 for conflicts and quotas, 413 for excess bytes, 422 for invalid input, and 429 for throttling.

| Method      | Path                                      | Data or response                                                                                                                     |
| ----------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| POST        | `/start`                                  | Report authentication and available sign-in methods                                                                                  |
| POST        | `/auth/register`                          | `name, email, password`. Passwords require at least 12 characters. Promotes the current guest workspace when present.                |
| POST        | `/auth/login`                             | `email, password`. Issues a new opaque session cookie.                                                                               |
| POST        | `/auth/logout`                            | Empty JSON object. Revokes the current session.                                                                                      |
| GET         | `/workspace`                              | Safe profile, material metadata, exam and student rows, score history                                                                |
| POST        | `/materials?title=…&subject=…`            | Raw PDF. Returns stored document metadata.                                                                                           |
| GET         | `/materials/{id}`                         | Extractive summary, keywords, word and page counts                                                                                   |
| GET         | `/materials/{id}/file`                    | Original PDF attachment                                                                                                              |
| DELETE      | `/items/material/{id}`                    | Delete a material and its stored PDF                                                                                                 |
| POST        | `/quizzes`                                | `materialId, count, difficulty`. Count is 3, 5, 10, or 0 for all available source questions. Difficulty is Foundational or Advanced. |
| POST        | `/quizzes/{id}/submit`                    | `answers` is an ordered array of zero-based option indices. Returns the persisted score and answer review.                           |
| GET         | `/results/{id}`                           | Score and available answer review                                                                                                    |
| POST        | `/items/student`                          | `name, email, course`                                                                                                                |
| POST        | `/items/exam`                             | `title, subject, date, time`. Use YYYY-MM-DD and 24-hour HH:MM.                                                                      |
| PUT, DELETE | `/items/student/{id}`, `/items/exam/{id}` | Update all editable fields or remove the record                                                                                      |
| POST        | `/sample/clear`                           | `{"confirmed":true}` removes the owner’s unmodified example materials, exams, and historical scores.                                 |
| GET         | `/health`                                 | Database readiness                                                                                                                   |
| GET         | `/community`                              | Profile, friends, invitations, shares, timer, availability, and opt-in ranking                                                       |
| POST        | `/community/{action}`                     | Profile/friend actions plus `start`, `heartbeat`, and `stop` for bounded active time                                                 |
| GET         | `/classes`                                | Classes taught/joined, authorized members, attendance, and resources                                                                 |
| POST        | `/classes/create`                         | Teacher only: `name, subject`                                                                                                        |
| POST        | `/classes/join`                           | Student only: `code`                                                                                                                 |
| POST        | `/classes/attendance`                     | Owning teacher only: `classId, studentCode, day, status`                                                                             |
| POST        | `/classes/publish`                        | Owning teacher only: `classId, material`                                                                                             |
| POST        | `/classes/leave`, `/classes/delete`       | Student leaves or owning teacher deletes a class                                                                                     |

Exam dates are calendar dates and scheduled times are interpreted in the user's planning context. Quiz submissions use UTC timestamps. The dashboard groups results by their recorded date.

## Hosted adapter

The Sites deployable is `dist/server/index.js`, accompanied by the hosting manifest and the D1 migration. Client assets and sample PDFs are embedded in the Worker. D1 records and R2 objects are scoped to the same hashed owner. Platform authentication headers are trusted only behind Sites dispatch. Never expose this adapter behind a proxy that accepts client-supplied identity headers. Native email/password auth endpoints belong to the Python deployment.

## Maintenance

Keep the prebuilt client and server on the same release. Run both test suites after changing a schema or API contract. Build output and local databases are excluded from Git. The release archive includes the compiled client for immediate native startup. Plan schema migrations and test a backup restore before deploying changes to existing data.

## Learning API

Authenticated users read `GET /api/community` for their profile, timetable, invitation state, received shares and opt-in ranking. The write endpoints under `/api/community/` are `profile`, `invite`, `accept`, `unlink`, `share`, `slot`, `drop`, `start`, `heartbeat`, and `stop`. Study time is calculated on the server from bounded heartbeats. Share downloads check recipient, material, and accepted connection on each request.

`GET /api/institutions?q=...` searches the local institution directory. `GET /api/syllabus/{index}` retrieves a catalog entry. `GET /api/discover/{institutionId}?course=...` attempts official-site discovery using bounded HTTPS reads. User-supplied arbitrary destination URLs are excluded. A failed lookup leaves the learner profile saved and offers the upload path.

Hosted storage migrations are in `drizzle/`. Native startup applies idempotent schema initialization. Private uploads, roster emails, education details, and invitation codes are excluded from ranking responses. To let other learners sign in on Sites, the login page must be reachable by the intended audience.

When packaging the hosted Worker manually, keep `.openai/hosting.json`, `dist/`, and `drizzle/` at the archive root. Sites discovers and applies pending D1 migrations from that top-level `drizzle/` directory before it uploads the Worker; a nested `dist/drizzle/` directory is not a migration source.
