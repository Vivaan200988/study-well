import hashlib
import json
import os
import secrets
import sqlite3
import time
from datetime import date, timedelta
from pathlib import Path

from .learning import analyze

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = json.loads((ROOT / "shared/materials.json").read_text())
SCORES = [
    60,
    80,
    70,
    70,
    80,
    80,
    70,
    80,
    80,
    90,
    80,
    90,
    80,
    90,
    80,
    90,
    90,
    65,
    80,
    70,
    85,
    75,
    90,
    95,
]


def uid():
    return secrets.token_hex(12)


def connect():
    path = Path(os.environ.get("STUDYWELL_DB", ROOT / "data/studywell.sqlite3"))
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA busy_timeout=10000")
    return db


def init():
    with connect() as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript((ROOT / "shared/schema.sql").read_text())
        learner_columns = {
            row["name"] for row in db.execute("PRAGMA table_info(learners)")
        }
        for column in ("first_name", "surname", "university"):
            if column not in learner_columns:
                db.execute(f"ALTER TABLE learners ADD COLUMN {column} TEXT NOT NULL DEFAULT ''")
        if "role" not in learner_columns:
            db.execute(
                "ALTER TABLE learners ADD COLUMN role TEXT NOT NULL DEFAULT 'student'"
            )
        if "last_seen" not in learner_columns:
            db.execute("ALTER TABLE learners ADD COLUMN last_seen INTEGER")


def save(db, owner, kind, record):
    db.execute(
        "INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value",
        (owner, kind, record["id"], json.dumps(record, separators=(",", ":"))),
    )
    return record


def get(db, owner, kind, rid):
    row = db.execute(
        "SELECT value FROM records WHERE owner=? AND kind=? AND id=?",
        (owner, kind, rid),
    ).fetchone()
    return json.loads(row[0]) if row else None


def seed(db, owner):
    today = date.today()
    for i, m in enumerate(SAMPLES):
        data, _, _ = analyze(m["text"])
        save(
            db,
            owner,
            "material",
            {
                **m,
                **data,
                "sample": True,
                "id": f"sample-{i}",
                "pages": 1,
                "created": str(today - timedelta(days=[0, 2, 5, 9, 11, 13, 16, 20][i])),
            },
        )
    for i, score in enumerate(SCORES):
        days = 25 - i if i < 17 else 23 - i
        idx = i % len(SAMPLES)
        save(
            db,
            owner,
            "result",
            {
                "sample": True,
                "id": uid(),
                "title": SAMPLES[idx]["title"],
                "subject": SAMPLES[idx]["subject"],
                "score": score,
                "total": 20,
                "correctCount": score // 5,
                "created": (today - timedelta(days=days)).isoformat() + "T14:00:00Z",
            },
        )
    for i, (title, subject, offset) in enumerate(
        [
            ("Cell Biology", "Biology", 3),
            ("Calculus II", "Mathematics", 6),
            ("Cognitive Psychology", "Psychology", 9),
        ]
    ):
        save(
            db,
            owner,
            "exam",
            {
                "sample": True,
                "id": uid(),
                "title": title,
                "subject": subject,
                "date": str(today + timedelta(days=offset)),
                "time": ["09:00", "13:30", "10:00"][i],
            },
        )


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def current(db, request):
    row = db.execute(
        "SELECT u.* FROM sessions s JOIN users u ON u.id=s.owner WHERE s.token=? AND s.expires>?",
        (token_hash(request.cookies.get("sw_session", "")), int(time.time())),
    ).fetchone()
    return dict(row) if row else None


def material_public(m):
    return {k: v for k, v in m.items() if k not in ("text", "summary", "keywords")}


def state(db, user):
    groups = {"material": [], "exam": [], "student": [], "result": []}
    for row in db.execute(
        "SELECT kind,json_remove(value,'$.text','$.summary','$.keywords','$.review') AS value FROM records WHERE owner=? AND kind IN ('material','result','exam','student')",
        (user["id"],),
    ):
        record = json.loads(row["value"])
        if record.get("sample") or (
            row["kind"] == "result"
            and "T14:00:00Z" in record.get("created", "")
            and record.get("total") == 20
            and not db.execute(
                "SELECT json_type(value,'$.review') FROM records WHERE owner=? AND kind='result' AND id=?",
                (user["id"], record["id"]),
            ).fetchone()[0]
        ):
            continue
        groups[row["kind"]].append(
            material_public(record) if row["kind"] == "material" else record
        )
    return {
        "user": {
            "name": user["name"],
            "email": user["email"],
            "guest": not user["email"],
            "hosted": False,
        },
        **groups,
    }
