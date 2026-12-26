import concurrent.futures
import json
import os
import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient

from backend import store
from backend.learning import analyze, generate
from backend.main import app


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.old = os.environ.get("STUDYWELL_DB")
        os.environ["STUDYWELL_DB"] = self.tmp.name + "/app.sqlite3"
        self.addCleanup(self.restore_env)
        self.client = self.enterContext(TestClient(app))
        self.assertFalse(self.client.post("/api/start").json()["authenticated"])
        self.assertEqual(self.register().status_code, 200)

    def restore_env(self):
        if self.old:
            os.environ["STUDYWELL_DB"] = self.old
        else:
            os.environ.pop("STUDYWELL_DB", None)

    def state(self):
        r = self.client.get("/api/workspace")
        self.assertEqual(r.status_code, 200)
        return r.json()

    def register(self):
        return self.client.post(
            "/api/auth/register",
            json={
                "name": "Test Learner",
                "email": "learner@example.org",
                "password": "a long study password",
            },
        )

    def upload(self):
        return self.client.post(
            "/api/materials",
            params={"title": "Biology lecture", "subject": "Biology"},
            content=(store.ROOT / "shared/pdfs/sample-0.pdf").read_bytes(),
            headers={"content-type": "application/pdf"},
        )

    def test_private_study_ai_on_python_backend(self):
        from unittest.mock import patch
        with patch.dict(os.environ, {"AI_MEMORY_KEY": "1f" * 32}):
            source = self.upload().json()
            self.assertEqual(self.client.get("/api/ai/admin").status_code, 403)
            self.assertEqual(self.client.post("/api/ai/memory", json={"enabled": True, "language": "Hindi", "preferences": "Worked examples"}).status_code, 200)
            answer = self.client.post("/api/ai/ask", json={"question": "summarize", "sources": [source["id"]], "engine": "sources", "save": True})
            self.assertEqual(answer.status_code, 200, answer.text)
            result = answer.json()
            self.assertEqual(result["turn"]["sources"][0]["page"], 1)
            self.assertEqual(self.client.get("/api/ai/chats/"+result["id"]).json()["turns"][0],result["turn"])
            self.client.post("/api/ai/memory",json={"enabled":False})
            self.assertEqual(self.client.get("/api/ai/chats").json(), [])

    def test_study_plans_maintenance_and_owner_recovery(self):
        state = self.client.get("/api/study/plans").json()
        self.assertEqual(state["monthly"],99)
        state.update(maintenance=True,monthly=110)
        self.assertEqual(self.client.post("/api/study/plans",json=state).status_code,403)
        from unittest.mock import patch
        with store.connect() as db:
            owner_id = db.execute("SELECT id FROM users WHERE email IS NOT NULL").fetchone()[0]
        with patch.dict(os.environ,{"STUDYWELL_ADMIN_IDS":owner_id}):
            self.assertEqual(self.client.post("/api/study/plans",json=state).status_code,200)
            self.assertEqual(self.client.get("/admin").status_code,200)
        self.assertEqual(self.client.get("/api/workspace").status_code,503)
        state.update(maintenance=False,version=1)
        with patch.dict(os.environ,{"STUDYWELL_ADMIN_IDS":owner_id}):
            self.assertEqual(self.client.post("/api/study/plans",json=state).status_code,200)
        self.assertEqual(self.client.get("/api/workspace").status_code,200)

    def test_mock_recovers_across_requests_on_python(self):
        source = self.upload().json()
        create = self.client.post("/api/ai/mock/start",json={"material":source["id"],"count":5,"minutes":10,"penalty":0.25})
        self.assertEqual(create.status_code,200,create.text)
        first = create.json()
        current = self.client.get("/api/ai/mock/current").json()
        self.assertEqual(first,current)
        data = {"id":first["id"],"version":0,"index":0,"answer":None}
        self.assertEqual(self.client.post("/api/ai/mock/answer",json=data).json()["version"],1)
        self.assertEqual(self.client.post("/api/ai/mock/finish",json={"id":first["id"],"version":1}).json()["result"]["marks"],0)
        self.assertTrue(self.state()["result"][0]["mock"])

    def test_empty_member_workspace_is_idempotent(self):
        state = self.state()
        self.assertEqual(
            (len(state["material"]), len(state["result"]), len(state["exam"])),
            (0, 0, 0),
        )
        self.assertFalse(state["user"]["guest"])
        self.client.post("/api/start")
        self.assertEqual(
            {m["id"] for m in state["result"]},
            {m["id"] for m in self.state()["result"]},
        )
        self.assertEqual(state["material"], [])
        self.assertNotIn("password", state["user"])

    def test_registration_login_logout_and_persistence(self):
        before = self.state()["exam"]
        token = self.client.cookies["sw_session"]
        r = self.client.post(
            "/api/auth/login",
            json={"email": "learner@example.org", "password": "a long study password"},
        )
        self.assertEqual(r.status_code, 200)
        self.assertIn("HttpOnly", r.headers["set-cookie"])
        self.assertIn("SameSite=lax", r.headers["set-cookie"])
        self.assertNotEqual(token, self.client.cookies["sw_session"])
        self.assertFalse(self.state()["user"]["guest"])
        self.client.post("/api/auth/logout", json={})
        self.assertEqual(self.client.get("/api/workspace").status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/auth/login",
                json={"email": "learner@example.org", "password": "wrong"},
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                "/api/auth/login",
                json={
                    "email": "LEARNER@example.org",
                    "password": "a long study password",
                },
            ).status_code,
            200,
        )
        self.assertEqual(before, self.state()["exam"])
        with store.connect() as db:
            self.assertNotIn(
                "a long study password",
                db.execute(
                    "SELECT password FROM users WHERE email IS NOT NULL"
                ).fetchone()[0],
            )

    def test_validation_and_unique_email(self):
        self.assertEqual(
            self.client.post(
                "/api/auth/register",
                json={"name": "Test", "email": "a@b.org", "password": "short"},
            ).status_code,
            422,
        )
        self.register()
        self.client.post("/api/auth/logout", json={})
        self.assertEqual(self.register().status_code, 409)

    def test_private_workspace_access(self):
        student = self.client.post(
            "/api/items/student",
            json={"name": "Ada", "email": "ada@example.org", "course": "Algebra"},
        ).json()
        material = self.upload().json()
        with TestClient(app) as other:
            self.assertEqual(other.get("/api/workspace").status_code, 401)
            other.post("/api/start")
            other.post(
                "/api/auth/register",
                json={
                    "name": "Other",
                    "email": "other@example.org",
                    "password": "another learner password",
                },
            )
            self.assertEqual(other.get("/api/workspace").json()["student"], [])
            self.assertEqual(
                other.delete("/api/items/student/" + student["id"]).status_code, 404
            )
            self.assertEqual(
                other.get("/api/materials/" + material["id"] + "/file").status_code, 404
            )

    def test_upload_analyze_download_delete(self):
        raw = (store.ROOT / "shared/pdfs/sample-0.pdf").read_bytes()
        r = self.upload()
        self.assertEqual(r.status_code, 200, r.text)
        rid = r.json()["id"]
        m = self.client.get("/api/materials/" + rid).json()
        self.assertEqual(m["pages"], 1)
        self.assertTrue(m["keywords"])
        self.assertGreater(len(m["summary"]), 20)
        self.assertEqual(
            self.client.get("/api/materials/" + rid + "/file").content, raw
        )
        self.assertEqual(len(self.state()["material"]), 1)
        self.assertEqual(
            self.client.delete("/api/items/material/" + rid).status_code, 200
        )
        self.assertEqual(
            self.client.get("/api/materials/" + rid + "/file").status_code, 404
        )

    def test_invalid_pdf_and_oversized_file(self):
        for content, code in [
            (b"not a document", 422),
            (b"%PDF-this is truncated", 422),
            (b"0" * (8 * 1024**2 + 1), 413),
        ]:
            response = self.client.post(
                "/api/materials?title=Notes&subject=History", content=content
            )
            self.assertEqual(response.status_code, code)
        self.assertEqual(len(self.state()["material"]), 0)

    def test_student_and_exam_lifecycle(self):
        for kind, entry, key in [
            (
                "student",
                {"name": "Sam Lee", "email": "sam@example.org", "course": "Physics"},
                "course",
            ),
            (
                "exam",
                {
                    "title": "Waves",
                    "subject": "Physics",
                    "date": "2027-01-12",
                    "time": "13:30",
                },
                "title",
            ),
        ]:
            r = self.client.post("/api/items/" + kind, json=entry)
            self.assertEqual(r.status_code, 200)
            path = "/api/items/" + kind + "/" + r.json()["id"]
            entry[key] = "Optics"
            self.assertEqual(self.client.put(path, json=entry).json()[key], "Optics")
            self.assertEqual(self.client.delete(path).status_code, 200)
            self.assertEqual(self.client.put(path, json=entry).status_code, 404)

    def test_clear_only_sample_content(self):
        uploaded = self.upload().json()
        student = self.client.post(
            "/api/items/student",
            json={"name": "Jo", "email": "jo@example.org", "course": "Art"},
        ).json()
        self.assertEqual(
            self.client.post("/api/sample/clear", json={}).status_code, 422
        )
        self.assertEqual(
            self.client.post("/api/sample/clear", json={"confirmed": True}).status_code,
            200,
        )
        state = self.state()
        self.assertEqual([x["id"] for x in state["material"]], [uploaded["id"]])
        self.assertEqual([x["id"] for x in state["student"]], [student["id"]])
        self.assertEqual(state["result"], [])
        self.assertEqual(state["exam"], [])

    def test_invalid_exam(self):
        r = self.client.post(
            "/api/items/exam",
            json={
                "title": "Math",
                "subject": "Math",
                "date": "2027-02-30",
                "time": "25:01",
            },
        )
        self.assertEqual(r.status_code, 422)

    def test_exam_rejects_material_for_another_subject(self):
        material = self.upload().json()
        response = self.client.post("/api/items/exam", json={
            "title": "Math exam", "subject": "Mathematics", "date": "2027-05-12",
            "time": "09:00", "materialId": material["id"],
        })
        self.assertEqual(response.status_code, 422)
        self.assertIn("selected exam subject", response.json()["detail"])

    def test_generate_score_and_replay(self):
        rid = self.upload().json()["id"]
        q = self.client.post(
            "/api/quizzes",
            json={"materialId": rid, "count": 5, "difficulty": "Advanced"},
        ).json()
        self.assertEqual(len(q["questions"]), 5)
        self.assertTrue(
            all(
                set(x) == {"prompt", "options"} and len(set(x["options"])) == 4
                for x in q["questions"]
            )
        )
        path = "/api/quizzes/" + q["id"] + "/submit"
        self.assertEqual(self.client.post(path, json={"answers": []}).status_code, 422)
        result = self.client.post(path, json={"answers": [0] * 5}).json()
        self.assertEqual(
            result["score"],
            20 * sum(x["correct"] == x["selected"] for x in result["review"]),
        )
        self.assertEqual(
            self.client.post(path, json={"answers": [1] * 5}).json(), result
        )
        self.assertEqual(len(self.state()["result"]), 1)

    def test_concurrent_submission_once(self):
        q = self.client.post(
            "/api/quizzes",
            json={
                "materialId": self.upload().json()["id"],
                "count": 3,
                "difficulty": "Foundational",
            },
        ).json()
        path = "/api/quizzes/" + q["id"] + "/submit"
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            outcomes = list(
                pool.map(
                    lambda _: self.client.post(
                        path, json={"answers": [0, 1, 2]}
                    ).json(),
                    range(4),
                )
            )
        self.assertTrue(all(v == outcomes[0] for v in outcomes))
        self.assertEqual(len(self.state()["result"]), 1)

    def test_browser_security_headers_and_origin(self):
        self.assertEqual(
            self.client.post(
                "/api/start", headers={"Origin": "https://different.example"}
            ).status_code,
            403,
        )
        r = self.client.get("/api/workspace")
        self.assertEqual(r.headers["x-content-type-options"], "nosniff")
        self.assertIn("default-src 'self'", r.headers["content-security-policy"])
        self.assertIn("no-store", r.headers["cache-control"])

    def test_expired_session(self):
        with store.connect() as db:
            db.execute("UPDATE sessions SET expires=0")
        self.assertEqual(self.client.get("/api/workspace").status_code, 401)

    def test_auth_rate_limit(self):
        for _ in range(25):
            self.client.post(
                "/api/auth/login", json={"email": "invalid", "password": ""}
            )
        self.assertEqual(self.client.post("/api/auth/login", json={}).status_code, 429)

    def test_grounding_and_short_sources(self):
        text = store.SAMPLES[0]["text"]
        data, _, _ = analyze(text)
        self.assertGreater(data["words"], 40)
        for q in generate(text, 10, "Advanced"):
            self.assertIn(q["explanation"], text)
            self.assertIn(q["options"][q["correct"]], q["explanation"].lower())
        with self.assertRaises(ValueError):
            generate("abc", 5, "Foundational")

    def test_frontend_and_font_assets(self):
        for path in [
            "/",
            "/assets/app.js",
            "/assets/app.css",
            "/assets/dm-sans.woff2",
            "/study-desk.webp",
            "/favicon.svg",
        ]:
            self.assertEqual(self.client.get(path).status_code, 200, path)
        self.assertEqual(self.client.get("/api/health").json(), {"status": "ok"})
