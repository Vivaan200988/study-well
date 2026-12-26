import asyncio
import hashlib
import hmac
import json
import os
import re
import secrets
import subprocess
import sys
import time
from contextlib import asynccontextmanager, closing
from datetime import date, datetime, timezone
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request, Query
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

from . import store, community, google_login, syllabus, discover, classes
from .learning import analyze, generate
from .model import model_questions

AI_PLANS = json.loads((store.ROOT / "shared/ai-plans.json").read_text())
EMAIL = re.compile(r"^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$")


@asynccontextmanager
async def lifespan(app):
    store.init()
    app.state.pdf_slots = asyncio.Semaphore(2)
    app.state.ai_slots = asyncio.Semaphore(8)
    yield


app = FastAPI(
    title="Studywell",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.middleware("http")
async def protect(request, call_next):
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD", "OPTIONS") and origin:
        expected = os.getenv("STUDYWELL_ORIGIN")
        if (expected and origin != expected) or (
            not expected and urlsplit(origin).netloc != request.headers.get("host")
        ):
            return JSONResponse(
                {"detail": "Request origin did not match this workspace."},
                status_code=403,
            )
    path = request.url.path
    if path.startswith("/api/") and path not in {"/api/auth/login","/api/auth/logout","/api/google/login","/api/google/callback","/api/health","/api/start"}:
        with closing(store.connect()) as db:
            paused = db.execute("SELECT message FROM study_operations WHERE maintenance=1").fetchone()
            if paused:
                user = store.current(db,request)
                if not user or user["id"] not in os.getenv("STUDYWELL_ADMIN_IDS","").split(","):
                    return JSONResponse({"detail":paused["message"],"maintenance":True}, status_code=503,headers={"Cache-Control":"private, no-store"})
    response = await call_next(request)
    response.headers.update(
        {
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
            "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
        }
    )
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
    return response


def fail(status, msg):
    raise HTTPException(status, msg)


def field(data, key, limit=100, required=True):
    value = data.get(key, "")
    if (
        not isinstance(value, str)
        or len(value) > limit
        or (required and not value.strip())
    ):
        fail(422, f"Enter a valid {key} (up to {limit} characters).")
    return value.strip()


async def body(request, limit):
    chunks = bytearray()
    async for part in request.stream():
        if len(chunks) + len(part) > limit:
            fail(413, "This file or request exceeds the size limit.")
        chunks.extend(part)
    return bytes(chunks)


async def json_body(request, maximum=16384):
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        fail(415, "Send this request as JSON.")
    try:
        data = json.loads(await body(request, maximum))
    except (ValueError, UnicodeDecodeError):
        fail(422, "Invalid JSON.")
    if not isinstance(data, dict):
        fail(422, "Use a JSON object.")
    return data


def owner(db, request):
    user = store.current(db, request)
    if not user or not user["email"]:
        fail(401, "Please sign in to open your workspace.")
    if db.execute("SELECT 1 FROM account_erasure WHERE owner=? AND stage!='pending'",(user["id"],)).fetchone(): fail(403,"This Studywell account is closed.")
    if user["id"] not in os.getenv("STUDYWELL_ADMIN_IDS","").split(",") and db.execute("SELECT 1 FROM account_controls WHERE owner=? AND suspended=1",(user["id"],)).fetchone(): fail(403,"Account suspended. Contact your site administrator.")
    return user


def record(db, who, kind, rid):
    value = store.get(db, who, kind, rid)
    if not value:
        fail(404, "This item could not be found.")
    return value


def cap(db, who, kind, maximum):
    if (
        db.execute(
            "SELECT count(*) FROM records WHERE owner=? AND kind=?", (who, kind)
        ).fetchone()[0]
        >= maximum
    ):
        fail(409, "Workspace limit reached. Remove an older item first.")


def rate(db, request, route, maximum):
    now = int(time.time())
    key = store.token_hash(
        f"{route}:{request.client.host if request.client else 'local'}"
    )
    db.execute("DELETE FROM limits WHERE until_at<=?", (now,))
    db.execute(
        "INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=hits+1",
        (key, now + 600),
    )
    hits = db.execute("SELECT hits FROM limits WHERE key=?", (key,)).fetchone()[0]
    db.commit()
    if hits > maximum:
        fail(429, "Too many requests. Try again in ten minutes.")


def session(db, request, user):
    now = int(time.time())
    token = secrets.token_urlsafe(32)
    db.execute(
        "DELETE FROM sessions WHERE expires<=? OR token=?",
        (now, store.token_hash(request.cookies.get("sw_session", ""))),
    )
    db.execute(
        "INSERT INTO sessions VALUES(?,?,?)",
        (store.token_hash(token), user, now + 86400 * 14),
    )
    response = JSONResponse({"ok": True})
    secure = os.getenv("STUDYWELL_SECURE_COOKIE", "auto")
    response.set_cookie(
        "sw_session",
        token,
        max_age=86400 * 14,
        httponly=True,
        samesite="lax",
        secure=secure == "1" or (secure == "auto" and request.url.scheme == "https"),
        path="/",
    )
    return response


def hash_pw(password, salt):
    return hashlib.scrypt(
        password.encode(), salt=salt, n=32768, r=8, p=1, maxmem=64 * 1024 * 1024
    ).hex()


@app.post("/api/start")
def start(request: Request):
    with closing(store.connect()) as db:
        u = store.current(db, request)
        return {
            "authenticated": bool(u and u["email"]),
            "hosted": False,
            "google": google_login.enabled(),
        }


@app.get("/api/google/login")
def google_begin():
    return google_login.begin()


@app.get("/api/google/callback")
async def google_finish(request: Request):
    return await google_login.finish(request, session)


@app.get("/api/institutions")
async def institutions(request: Request, q: str = "", local: bool = False):
    with closing(store.connect()) as db:
        owner(db, request)
    return discover.local_search(q[:150]) if local else await discover.search(q[:150])


@app.get("/api/discover/{index}")
async def find_course(index: str, course: str, request: Request, period: str = ""):
    with closing(store.connect()) as db:
        owner(db, request)
    normalized_index = int(index) if index.isdigit() else index
    key=json.dumps([normalized_index,course.strip().casefold(),period])
    return await cached_syllabus(key,lambda:discover.discover(normalized_index,course,period))

async def cached_syllabus(key,load):
    with closing(store.connect()) as db:
        row = db.execute("SELECT * FROM syllabus_cache WHERE key=?", (key,)).fetchone()
        if row:
            return Response(row["body"],media_type=row["mime"],headers={"X-Studywell-Source":row["source"]})
    result=await load()
    if isinstance(result, FileResponse): return result
    response=JSONResponse(result) if isinstance(result,dict) else result
    with closing(store.connect()) as db, db:
        db.execute("INSERT OR REPLACE INTO syllabus_cache VALUES(?,?,?,?)",(key,response.body,response.media_type,response.headers.get("X-Studywell-Source","")))
    return response


@app.get("/api/syllabus/{index}")
async def syllabus_source(index: int, request: Request):
    with closing(store.connect()) as db:
        owner(db, request)
    catalog=json.loads((store.ROOT / "shared/catalog.json").read_text())
    if not 0<=index<len(catalog): fail(404,"Unknown course.")
    return await cached_syllabus(catalog[index]["url"].split("#")[0],lambda:syllabus.fetch_source(index))


@app.get("/api/community")
def learning_state(request: Request):
    with closing(store.connect()) as db:
        who = owner(db, request)["id"]
        return community.community(db, who, None, None, who in os.getenv("STUDYWELL_ADMIN_IDS","").split(","))


@app.get("/api/community/activity")
def user_activity(request: Request):
    with closing(store.connect()) as db:
        return community.community(db,owner(db,request)["id"],"activity",{})

@app.get("/api/community/inbox")
def support_inbox(request: Request):
    with closing(store.connect()) as db:
        who = owner(db, request)["id"]
        return community.community(db, who, "inbox", {}, who in os.getenv("STUDYWELL_ADMIN_IDS","").split(","))

@app.post("/api/community/{action}")
async def learning_action(action: str, request: Request):
    data = await json_body(request)
    with closing(store.connect()) as db, db:
        who = owner(db, request)["id"]
        return community.community(db, who, action, data, who in os.getenv("STUDYWELL_ADMIN_IDS","").split(","))

@app.get("/api/classes")
def class_state(request: Request):
    with closing(store.connect()) as db:
        return classes.classes(db, owner(db, request)["id"], None, {})

@app.post("/api/classes/{action}")
async def class_action(action: str, request: Request):
    data = await json_body(request)
    with closing(store.connect()) as db, db:
        return classes.classes(db, owner(db, request)["id"], action, data)


@app.post("/api/auth/{action}")
async def auth(action: str, request: Request):
    data = await json_body(request)

    def run():
        with closing(store.connect()) as db, db:
            if action == "logout":
                db.execute(
                    "DELETE FROM sessions WHERE token=?",
                    (store.token_hash(request.cookies.get("sw_session", "")),),
                )
                response = JSONResponse({"ok": True})
                response.delete_cookie("sw_session", path="/")
                return response
            if action not in ("register", "login"):
                fail(404, "Unknown action.")
            rate(db, request, "auth", 25)
            email = field(data, "email", 254).lower()
            password = data.get("password")
            if (
                not EMAIL.fullmatch(email)
                or not isinstance(password, str)
                or not 1 <= len(password) <= 256
            ):
                fail(422, "Enter a valid email and password.")
            if action == "register":
                name = field(data, "name", 60)
                if len(password) < 12:
                    fail(422, "Use a password with at least 12 characters.")
                salt = secrets.token_bytes(16)
                encoded = salt.hex() + ":" + hash_pw(password, salt)
                db.execute("BEGIN IMMEDIATE")
                if db.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
                    fail(409, "An account already uses that email.")
                guest = store.current(db, request)
                if guest and guest["email"]:
                    fail(409, "Sign out before creating another account.")
                who = guest["id"] if guest else store.uid()
                if guest:
                    db.execute(
                        "UPDATE users SET name=?,email=?,password=? WHERE id=?",
                        (name, email, encoded, who),
                    )
                    db.execute("DELETE FROM sessions WHERE owner=?", (who,))
                else:
                    db.execute(
                        "INSERT INTO users VALUES(?,?,?,?,?)",
                        (who, name, email, encoded, int(time.time())),
                    )
            else:
                user = db.execute(
                    "SELECT * FROM users WHERE email=?", (email,)
                ).fetchone()
                salt, expected = (
                    user["password"]
                    if user and user["password"]
                    else "00" * 16 + ":" + "00" * 64
                ).split(":")
                if (
                    not hmac.compare_digest(
                        hash_pw(password, bytes.fromhex(salt)), expected
                    )
                    or not user
                    or not user["password"]
                ):
                    fail(401, "Email or password is incorrect.")
                who = user["id"]
            return session(db, request, who)

    return await run_in_threadpool(run)


@app.get("/api/workspace")
def workspace(request: Request):
    with closing(store.connect()) as db:
        return store.state(db, owner(db, request))


def read_pdf(raw):
    try:
        process = subprocess.run(
            [sys.executable, str(store.ROOT / "backend/pdf_reader.py")],
            input=raw,
            capture_output=True,
            timeout=10,
        )
        parsed = json.loads(process.stdout)
    except (subprocess.TimeoutExpired, ValueError):
        fail(422, "This PDF is too complex to analyze safely. Try a smaller document.")
    if "error" in parsed:
        fail(422, parsed["error"])
    return parsed


@app.post("/api/materials")
async def upload(request: Request, title: str, subject: str, purpose: str = "Notes"):
    if purpose not in ("Notes", "Syllabus", "Question paper"):
        fail(422, "Invalid material type.")
    title = field({"title": title}, "title", 120)
    subject = field({"subject": subject}, "subject", 50)
    with closing(store.connect()) as db:
        who = owner(db, request)["id"]
        rate(db, request, "pdf", 40)
        settings = db.execute("SELECT settings FROM ai_settings WHERE id=1").fetchone()
        plans = json.loads(settings[0]).get("plans", AI_PLANS) if settings else AI_PLANS
        paid = db.execute("SELECT 1 FROM premium_access WHERE owner=? AND expires>=date('now')",(who,)).fetchone()
        maximum = plans["premium" if paid else "free"]["uploadMB"] * 1024**2
    async with request.app.state.pdf_slots:
        scanned = request.headers.get("content-type") == "application/vnd.studywell.ocr"
        raw = await body(request, maximum + (720004 if scanned else 0))
        recognized = ""
        if scanned:
            size = int.from_bytes(raw[:4], "big")
            if size > 720000 or 4 + size >= len(raw):
                fail(422, "Invalid scan.")
            recognized = raw[4 : 4 + size].decode("utf8", errors="replace")
            raw = raw[4 + size :]
            if len(raw) > maximum or len(recognized) > 180000:
                fail(413, "Scan exceeds upload limit.")
        if not raw.startswith(b"%PDF-"):
            fail(422, "Choose a valid PDF document.")
        parsed = await run_in_threadpool(read_pdf, raw)
        native_pages = parsed["text"].split("\f")
        if len(parsed["text"].strip()) < 50 or any(len(p.strip()) < 30 for p in native_pages):
            if not scanned:
                fail(422, "This PDF needs on-device text recognition.")
            recovered = recognized.split("\f")
            if len(recovered) == parsed["pages"]:
                parsed["text"] = "\f".join(p if len(p.strip()) >= 30 else (r.strip() or p) for p,r in zip(native_pages,recovered))
            elif len(parsed["text"].strip()) < 50 and recognized.strip():
                parsed["text"] = recognized
            if len(parsed["text"]) > 180000:
                fail(413, "Recognized document exceeds the text limit.")
        parsed["pageMapped"] = len(parsed["text"].split("\f")) == parsed["pages"]
        parsed["unreadablePages"] = [i+1 for i,p in enumerate(parsed["text"].split("\f")) if not p.strip()] if parsed["pageMapped"] else []
        try:
            info, _, _ = await run_in_threadpool(analyze, parsed["text"])
        except ValueError as e:
            if not scanned:
                fail(422, str(e))
            info = dict(
                summary="Open the source image to read this material. There was too little readable prose to generate an explanation.",
                words=len(parsed["text"].split()),
                keywords=[],
                imageOnly=True,
            )
        if purpose == "Syllabus":
            headings = [
                s.strip()
                for s in parsed["text"].splitlines()
                if re.match(
                    r"^(unit|module|chapter)\s+[\divx]+[.:\-\s]", s.strip(), re.I
                )
                and len(s) < 150
            ]
            info["topics"] = list(dict.fromkeys(headings + info["keywords"]))[:24]
    with closing(store.connect()) as db, db:
        owner(db, request)
        db.execute("BEGIN IMMEDIATE")
        cap(db, who, "material", 100)
        usage = db.execute(
            "SELECT coalesce(sum(length(content)),0) FROM documents WHERE owner=?",
            (who,),
        ).fetchone()[0]
        if usage + len(raw) > 64 * 1024**2:
            fail(409, "Your 64 MB document storage is full.")
        rid = store.uid()
        db.execute("INSERT INTO documents VALUES(?,?,?)", (who, rid, raw))
        return store.material_public(
            store.save(
                db,
                who,
                "material",
                {
                    "id": rid,
                    "title": title,
                    "purpose": purpose,
                    "subject": subject,
                    "created": date.today().isoformat(),
                    **parsed,
                    **info,
                },
            )
        )


@app.get("/api/materials/{rid}")
def material(rid: str, request: Request):
    with closing(store.connect()) as db:
        m = record(db, owner(db, request)["id"], "material", rid)
        return m


@app.get("/api/materials/{rid}/file")
def download(rid: str, request: Request, share: str = "", class_: str = Query("", alias="class")):
    with closing(store.connect()) as db:
        who = owner(db, request)["id"]
        if share:
            grant = db.execute(community.SQL["gift"], (share, who)).fetchone()
            if not grant or grant["material"] != rid:
                fail(404, "Shared material unavailable.")
            who = grant["sender"]
        if class_:
            grant = db.execute("SELECT cm.teacher,cm.material FROM class_materials cm JOIN class_members m ON m.class_id=cm.class_id WHERE cm.id=? AND m.student=?", (class_, who)).fetchone()
            if not grant or grant["material"] != rid:
                fail(404, "Class resource unavailable.")
            who = grant["teacher"]
        m = record(db, who, "material", rid)
        row = db.execute(
            "SELECT content FROM documents WHERE owner=? AND id=?", (who, rid)
        ).fetchone()
        if row:
            return Response(
                bytes(row[0]),
                media_type="application/pdf",
                headers={
                    "Content-Disposition": 'inline; filename="study-material.pdf"' if request.query_params.get("view")=="1" else 'attachment; filename="study-material.pdf"'
                },
            )
        if re.fullmatch("sample-[0-7]", rid):
            return FileResponse(
                store.ROOT / f"shared/pdfs/{rid}.pdf",
                media_type="application/pdf",
                filename=m["title"] + ".pdf",
            )
        fail(404, "File not found.")


@app.get("/api/results/{rid}")
def result_detail(rid: str, request: Request):
    with closing(store.connect()) as db:
        return record(db, owner(db, request)["id"], "result", rid)


@app.post("/api/quizzes")
async def quiz(request: Request):
    data = await json_body(request)
    with closing(store.connect()) as db, db:
        who = owner(db, request)["id"]
        count = data.get("count")
        difficulty = data.get("difficulty")
        if (
            type(count) != int
            or count not in (0, 3, 5, 10)
            or difficulty not in ("Foundational", "Advanced", "Adaptive")
        ):
            fail(422, "Choose a valid question count and level.")
        m = record(db, who, "material", field(data, "materialId", 60))
        count = count or 500
        adaptive = difficulty == "Adaptive"
        previous = []
        if adaptive:
            previous = [json.loads(r[0]) for r in db.execute(
                "SELECT value FROM records WHERE owner=? AND kind='result' AND json_extract(value,'$.materialId')=? ORDER BY rowid DESC LIMIT 3", (who,m["id"]))]
            difficulty = "Advanced" if previous and previous[0]["score"] >= 80 else "Foundational"
        questions = None if adaptive else await model_questions(m["text"], count, difficulty)
        engine = "Local language model" if questions else "Extractive NLP"
        try:
            if questions is None:
                questions = await run_in_threadpool(
                    generate, m["text"], 500 if adaptive else count, difficulty
                )
            if adaptive:
                rank = {q["explanation"]: 2 if q["correct"] == q["selected"] else 0 for r in reversed(previous) for q in r["review"]}
                questions.sort(key=lambda q: rank.get(q["explanation"],1))
                questions = questions[:count]
        except ValueError as e:
            fail(422, str(e))
        db.execute(
            "DELETE FROM records WHERE owner=? AND kind='quiz' AND id IN (SELECT id FROM records WHERE owner=? AND kind='quiz' ORDER BY rowid DESC LIMIT -1 OFFSET 19)",
            (who, who),
        )
        q = store.save(
            db,
            who,
            "quiz",
            {
                "id": store.uid(),
                "title": m["title"],
                "materialId": m["id"],
                "difficulty": difficulty,
                "subject": m["subject"],
                "engine": engine,
                "questions": questions,
            },
        )
        return {
            **q,
            "questions": [
                {k: v for k, v in a.items() if k in ("prompt", "options")}
                for a in questions
            ],
        }


@app.post("/api/quizzes/{rid}/submit")
async def submit(rid: str, request: Request):
    data = await json_body(request)
    with closing(store.connect()) as db, db:
        who = owner(db, request)["id"]
        db.execute("BEGIN IMMEDIATE")
        old = store.get(db, who, "result", rid)
        if old:
            return old
        q = record(db, who, "quiz", rid)
        answers = data.get("answers")
        if (
            not isinstance(answers, list)
            or len(answers) != len(q["questions"])
            or any(type(a) != int or not 0 <= a < 4 for a in answers)
        ):
            fail(422, "Answer every question before submitting.")
        correct = sum(a == e["correct"] for a, e in zip(answers, q["questions"]))
        total = len(answers)
        result = store.save(
            db,
            who,
            "result",
            {
                "id": rid,
                "title": q["title"],
                "materialId": q.get("materialId"),
                "subject": q["subject"],
                "score": round(100 * correct / total),
                "correctCount": correct,
                "total": total,
                "created": datetime.now(timezone.utc).isoformat(),
                "review": [
                    {**item, "selected": a} for item, a in zip(q["questions"], answers)
                ],
            },
        )
        db.execute(
            "DELETE FROM records WHERE owner=? AND kind='quiz' AND id=?", (who, rid)
        )
        return result


@app.api_route("/api/items/{kind}", methods=["POST"])
@app.api_route("/api/items/{kind}/{rid}", methods=["PUT", "DELETE"])
async def items(kind: str, request: Request, rid: str = ""):
    if kind not in ("exam", "student", "material") or (
        kind == "material" and request.method != "DELETE"
    ):
        fail(404, "Unknown collection.")
    with closing(store.connect()) as db, db:
        who = owner(db, request)["id"]
        data = await json_body(request) if request.method != "DELETE" else {}
        db.execute("BEGIN IMMEDIATE")
        if rid:
            record(db, who, kind, rid)
        if request.method == "DELETE":
            db.execute(
                "DELETE FROM records WHERE owner=? AND kind=? AND id=?",
                (who, kind, rid),
            )
            if kind == "material":
                db.execute("DELETE FROM documents WHERE owner=? AND id=?", (who, rid))
            return {"ok": True}
        if not rid:
            cap(db, who, kind, 500)
        entry = {"id": rid or store.uid()}
        if kind == "exam":
            for key in ("totalMarks","passMarks","targetMarks"):
                value = data.get(key)
                if value is None:
                    continue
                maximum = 10000 if key == "totalMarks" else entry.get("totalMarks",-1)
                if type(value) is not int or not (int(key == "totalMarks") <= value <= maximum):
                    fail(422, "Check the total, passing and target marks.")
                entry[key] = value
            if entry.get("targetMarks",10000) < entry.get("passMarks",0):
                fail(422, "Target marks must meet the passing mark.")
            for key, n in [("title", 100), ("subject", 50), ("date", 10), ("time", 5)]:
                entry[key] = field(data, key, n)
            if data.get("materialId"):
                material = record(db, who, "material", field(data, "materialId", 64))
                normalize = lambda value: " ".join(str(value or "").casefold().split())
                if normalize(material.get("subject")) != normalize(entry["subject"]):
                    fail(422, "Choose preparation material for the selected exam subject.")
                entry["materialId"] = material["id"]
            try:
                entry["date"] = date.fromisoformat(entry["date"]).isoformat()
                entry["time"] = datetime.strptime(entry["time"], "%H:%M").strftime(
                    "%H:%M"
                )
            except ValueError:
                fail(422, "Choose a valid date and time.")
        else:
            entry.update(
                name=field(data, "name", 60),
                email=field(data, "email", 254),
                course=field(data, "course", 80),
            )
            if not EMAIL.fullmatch(entry["email"]):
                fail(422, "Enter a valid email address.")
        return store.save(db, who, kind, entry)


@app.post("/api/sample/clear")
async def clear_samples(request: Request):
    data = await json_body(request)
    if data.get("confirmed") is not True:
        fail(422, "Confirm removal of sample content.")
    with closing(store.connect()) as db, db:
        who = owner(db, request)["id"]
        db.execute(
            "DELETE FROM records WHERE owner=? AND json_extract(value,'$.sample')=1",
            (who,),
        )
    return {"ok": True}


@app.get("/api/health")
def health():
    with closing(store.connect()) as db:
        db.execute("SELECT 1 FROM users LIMIT 1")
    return {"status": "ok"}


@app.get("/admin")
def owner_dashboard(request: Request):
    with closing(store.connect()) as db:
        user = store.current(db, request)
        if not user or not user["email"]:
            return Response(status_code=302,headers={"Location":"/","Cache-Control":"private, no-store"})
        if user["id"] not in os.getenv("STUDYWELL_ADMIN_IDS","").split(","):
            fail(403,"Site owner access required.")
    return FileResponse(store.ROOT/"dist/client/index.html",headers={"Cache-Control":"private, no-store"})

@app.api_route("/api/study/{action:path}", methods=["GET", "POST"])
@app.api_route("/api/ai/{action:path}", methods=["GET", "POST", "DELETE"])
async def assistant(action: str, request: Request):
    with closing(store.connect()) as db:
        who = owner(db, request)["id"]
        path = db.execute("PRAGMA database_list").fetchone()[2]
    data = await json_body(request, 1024000 if action == "vision" else 16384) if request.method == "POST" else {}
    if request.url.path.startswith("/api/study/"):
        action = "study/" + action
    invocation = {"owner": who, "admin": who in os.getenv("STUDYWELL_ADMIN_IDS", "").split(","),
                  "path": path, "action": action, "method": request.method, "data": data}
    if request.app.state.ai_slots.locked():
        fail(503, "The assistant is busy. Try again shortly.")
    if action == "ask" and data.get("stream") is True and data.get("engine") == "model":
        async def events():
            async with request.app.state.ai_slots:
                proc = None
                try:
                    proc = await asyncio.create_subprocess_exec(
                        "node", str(store.ROOT / "backend/ai-runner.mjs"), stdin=asyncio.subprocess.PIPE,
                        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
                    proc.stdin.write(json.dumps(invocation).encode())
                    await proc.stdin.drain()
                    proc.stdin.close()
                    while chunk := await asyncio.wait_for(proc.stdout.read(8192), 110):
                        yield chunk
                    if await proc.wait():
                        yield b'{"error":"Assistant service unavailable."}\n'
                except (OSError, asyncio.TimeoutError):
                    yield b'{"error":"Assistant service unavailable."}\n'
                finally:
                    if proc and proc.returncode is None:
                        proc.kill()
                        await proc.wait()
        return StreamingResponse(events(), media_type="application/x-ndjson")
    async with request.app.state.ai_slots:
        try:
            proc = await asyncio.create_subprocess_exec(
                "node", str(store.ROOT / "backend/ai-runner.mjs"), stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        except FileNotFoundError:
            fail(503, "The server needs Node.js 24 to run Studywell AI.")
        try:
            out, _ = await asyncio.wait_for(proc.communicate(json.dumps(invocation).encode()), 115)
        except asyncio.TimeoutError:
            fail(504, "The assistant timed out.")
        finally:
            if proc.returncode is None:
                proc.kill()
                await proc.wait()
        if proc.returncode:
            fail(503, "The assistant is temporarily unavailable.")
        status, payload = json.loads(out)
        return JSONResponse(payload, status_code=status)


app.mount(
    "/",
    StaticFiles(directory=str(store.ROOT / "dist/client"), html=True, check_dir=False),
    name="frontend",
)
