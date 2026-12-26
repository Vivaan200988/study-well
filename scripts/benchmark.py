"""Repeatable in-process API benchmark against an isolated seed database."""

import gzip
import os
import statistics
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from backend.main import app
from backend import store


def measure(label, fn, n):
    elapsed = []
    for _ in range(n):
        start = time.perf_counter()
        response = fn()
        assert response.status_code == 200, response.text
        elapsed.append((time.perf_counter() - start) * 1000)
    elapsed.sort()
    print(
        f"{label}: n={n}, median={statistics.median(elapsed):.1f} ms, p95={elapsed[max(0,int(.95*n+.999)-1)]:.1f} ms"
    )


with tempfile.TemporaryDirectory() as work:
    os.environ["STUDYWELL_DB"] = work + "/bench.sqlite3"
    with TestClient(app) as client:
        client.post(
            "/api/auth/register",
            json={
                "name": "Benchmark",
                "email": "bench@example.org",
                "password": "local benchmark password",
            },
        )
        source = client.post(
            "/api/materials?title=Reference&subject=Biology",
            content=(store.ROOT / "shared/pdfs/sample-0.pdf").read_bytes(),
        ).json()["id"]
        measure("Dashboard", lambda: client.get("/api/workspace"), 100)
        measure(
            "Generate 5 questions",
            lambda: client.post(
                "/api/quizzes",
                json={"materialId": source, "count": 5, "difficulty": "Advanced"},
            ),
            30,
        )
        pdf = (store.ROOT / "shared/pdfs/sample-0.pdf").read_bytes()
        measure(
            "Upload/analyze a one-page PDF",
            lambda: client.post(
                "/api/materials?title=Benchmark&subject=Biology", content=pdf
            ),
            10,
        )
        print("Dashboard JSON bytes:", len(client.get("/api/workspace").content))
    with store.connect() as db:
        print(
            "Workspace query plan:",
            db.execute(
                "EXPLAIN QUERY PLAN SELECT kind,value FROM records WHERE owner=? AND kind IN ('material','exam','student','result')",
                ("example",),
            ).fetchone()[-1],
        )
for name in ["assets/app.js", "assets/app.css", "study-desk.webp"]:
    b = (store.ROOT / "dist/client" / name).read_bytes()
    print(name, len(b), "bytes;", len(gzip.compress(b)), "gzip bytes")
