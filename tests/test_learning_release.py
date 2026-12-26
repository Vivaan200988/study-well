import os, tempfile, unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend.main import app
from backend import store


class LearnerTests(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.dict(os.environ, {"STUDYWELL_DB": tmp + "/db.sqlite"}))
        self.a = self.enterContext(TestClient(app))
        self.b = self.enterContext(TestClient(app))
        for c, name in [(self.a, "Rosa"), (self.b, "Sage")]:
            self.assertEqual(c.get("/api/community").status_code, 401)
            self.assertEqual(
                c.post(
                    "/api/auth/register",
                    json={
                        "name": name,
                        "email": name + "@example.org",
                        "password": "a long study password",
                    },
                ).status_code,
                200,
            )
            self.assertEqual(
                c.post(
                    "/api/community/profile",
                    json={
                        "handle": name,
                        "level": "Standard 12",
                        "graduation": 2028,
                        "course": "Physics",
                        "institution": "My own institution",
                    },
                ).status_code,
                200,
            )

    def test_directory_and_private_appearance(self):
        profile = self.a.get("/api/community").json()["profile"]
        profile.update(gender="female", accent="rose")
        self.assertEqual(self.a.post("/api/community/profile", json=profile).status_code, 200)
        saved = self.a.get("/api/community").json()["profile"]
        self.assertEqual((saved["gender"], saved["accent"]), ("female", "rose"))
        other = self.b.get("/api/community").json()["profile"]
        self.assertEqual((other["gender"], other["accent"]), ("", "auto"))
        profile["accent"] = "invalid"
        self.assertEqual(self.a.post("/api/community/profile", json=profile).status_code, 422)
        self.assertEqual(self.a.get("/api/institutions", params={"q": "MU"}).json()[0]["name"], "University of Mumbai")
        self.assertEqual([(x["name"],x["host"]) for x in self.a.get("/api/institutions?q=KJSIT").json()],
                         [("K J Somaiya Institute of Technology","kjsit.somaiya.edu.in")])
        self.assertEqual([(x["name"],x["host"]) for x in self.a.get("/api/institutions?q=VJTI").json()],
                         [("Veermata Jijabai Technological Institute","vjti.ac.in")])
        self.assertEqual(self.a.get("/api/institutions", params={"q": "---"}).json(), [])
        self.assertEqual(self.a.post("/api/community/practice-card", json={"id": "missing", "hidden": True}).status_code, 404)

    def test_bts_profile_uses_years(self):
        profile = self.a.get("/api/community").json()["profile"]
        profile.update(institution="Indira Gandhi National Open University", course="BTS")
        for level, expected in [("Undergraduate · Year 3", 200), ("Undergraduate · Year 4", 422), ("Undergraduate · Semester 3", 422)]:
            profile["level"] = level
            self.assertEqual(self.a.post("/api/community/profile", json=profile).status_code, expected)

    def test_campus_and_course_period_scope(self):
        campus = self.a.get("/api/institutions", params={"q": "KJSSE"}).json()[0]
        self.assertEqual(campus["host"], "kjsce.somaiya.edu")
        profile = self.a.get("/api/community").json()["profile"]
        profile.update(institution=campus["name"], university="Somaiya Vidyavihar",
                       course="Computer Engineering", level="Undergraduate · Semester 9")
        self.assertEqual(self.a.post("/api/community/profile", json=profile).status_code, 422)
        profile["level"] = "Undergraduate · Semester 8"
        self.assertEqual(self.a.post("/api/community/profile", json=profile).status_code, 200)
        profile.update(course="An annual programme", level="Undergraduate · Year 1")
        self.assertEqual(self.a.post("/api/community/profile", json=profile).status_code, 200)

    def test_saved_subject_lists_are_isolated_by_semester(self):
        profile = self.a.get("/api/community").json()["profile"]
        profile.update(
            role="student",
            institution="K J Somaiya School of Engineering",
            university="Somaiya Vidyavihar",
            course="Computer Engineering",
            level="Undergraduate · Semester 1",
        )
        self.assertEqual(self.a.post("/api/community/profile", json=profile).status_code, 200)
        self.assertEqual(self.a.post("/api/community/subjects", json={"subjects": ["Sem 1 only"]}).status_code, 200)
        profile["level"] = "Undergraduate · Semester 2"
        self.assertEqual(self.a.post("/api/community/profile", json=profile).status_code, 200)
        self.assertEqual(self.a.get("/api/community").json()["subjects"], [])
        self.assertEqual(self.a.post("/api/community/subjects", json={"subjects": ["Sem 2 only"]}).status_code, 200)
        profile["level"] = "Undergraduate · Semester 1"
        self.assertEqual(self.a.post("/api/community/profile", json=profile).status_code, 200)
        self.assertEqual(self.a.get("/api/community").json()["subjects"], ["Sem 1 only"])

    def test_owner_page_and_notifications(self):
        with store.connect() as db:
            who = db.execute(
                "select owner from learners where handle='Rosa'"
            ).fetchone()[0]
        with patch.dict(os.environ, {"STUDYWELL_ADMIN_IDS": who}):
            self.assertEqual(self.a.get("/admin").status_code, 200)
            self.assertEqual(self.b.get("/admin").status_code, 403)
            report = self.a.post("/api/community/report", json={"days": 30}).json()
            self.assertEqual(report["overview"]["students"], 2)
            message = {"message": "Check the syllabus", "audience": "student"}
            self.assertEqual(
                self.b.post("/api/community/announce", json=message).status_code, 403
            )
            self.assertEqual(
                self.a.post("/api/community/announce", json=message).json()[
                    "recipients"
                ],
                2,
            )
            feed = self.b.get("/api/community/activity").json()
            self.assertEqual(feed["unread"], 1)
            self.b.post("/api/community/seen", json={"through": feed["items"][0]["id"]})
            self.assertEqual(self.b.get("/api/community/activity").json()["unread"], 0)
            self.assertEqual(self.a.get("/api/community/activity").json()["unread"], 1)

    def test_managed_content_and_support(self):
        with store.connect() as db:
            who = db.execute(
                "SELECT owner FROM learners WHERE handle='Rosa'"
            ).fetchone()[0]
        with patch.dict(os.environ, {"STUDYWELL_ADMIN_IDS": who}):
            record = dict(
                kind="Study material",
                title="Units",
                institution="",
                course="Physics",
                level="",
                subject="",
                module="",
                body="Use SI units.",
                answer="",
                source="",
                status="Published",
                position=1,
            )
            post = lambda c, path, data: c.post("/api/community/" + path, json=data)
            self.assertEqual(post(self.b, "save-content", record).status_code, 403)
            self.assertEqual(post(self.a, "save-content", record).status_code, 200)
            feed = self.b.get("/api/community").json()
            self.assertEqual(feed["published"][0]["title"], "Units")
            self.assertEqual(post(self.a, "snapshot", {}).status_code, 200)
            sid = post(self.a, "snapshots", {}).json()[0]["id"]
            self.assertEqual(
                post(self.a, "restore-snapshot", {"id": sid}).json()["records"], 1
            )
            self.assertEqual(len(self.b.get("/api/community").json()["published"]), 1)
            post(self.b, "contact", {"message": "Check my schedule"})
            ticket = post(self.a, "report", {"days": 365}).json()["tickets"][0]
            self.assertEqual(
                post(
                    self.a,
                    "reply",
                    {
                        "id": ticket["id"],
                        "reply": "Updated schedule",
                        "priority": "High",
                    },
                ).status_code,
                200,
            )
            self.assertEqual(
                self.b.get("/api/community").json()["tickets"][0]["reply"],
                "Updated schedule",
            )

    def test_timetable_and_grants(self):
        slot = {"weekday": 1, "clock": "17:00", "minutes": 45}
        self.assertEqual(self.a.post("/api/community/slot", json=slot).status_code, 200)
        self.assertEqual(
            self.a.post(
                "/api/community/slot", json={**slot, "clock": "17:30"}
            ).status_code,
            409,
        )
        code = lambda c: c.get("/api/community").json()["profile"]["code"]
        bcode, acode = code(self.b), code(self.a)
        raw = (store.ROOT / "shared/pdfs/sample-0.pdf").read_bytes()
        m = self.a.post(
            "/api/materials?title=Notes&subject=Biology&purpose=Syllabus", content=raw
        ).json()
        self.assertTrue(m["topics"])
        self.a.post("/api/community/invite", json={"code": bcode})
        self.assertEqual(
            self.a.post(
                "/api/community/share", json={"code": bcode, "material": m["id"]}
            ).status_code,
            409,
        )
        self.b.post("/api/community/accept", json={"code": acode})
        self.a.post("/api/community/share", json={"code": bcode, "material": m["id"]})
        gift = self.b.get("/api/community").json()["received"][0]
        path = "/api/materials/" + m["id"] + "/file?share=" + gift["id"]
        self.assertEqual(self.b.get(path).content, raw)
        self.b.post("/api/community/unlink", json={"code": acode})
        self.assertEqual(self.b.get(path).status_code, 404)

    def test_institutions_and_google_oauth_state(self):
        self.assertEqual(self.a.get("/api/institutions?q=ignou").json()[0]["name"], "Indira Gandhi National Open University")
        data = self.a.get("/api/institutions?q=Mumbai").json()
        self.assertTrue(any("Mumbai" in x["name"] for x in data))
        with patch.dict(
            os.environ,
            {
                "GOOGLE_CLIENT_ID": "test",
                "GOOGLE_CLIENT_SECRET": "dummy",
                "STUDYWELL_ORIGIN": "https://example.org",
            },
        ):
            r = self.a.get("/api/google/login", follow_redirects=False)
            self.assertIn("code_challenge_method=S256", r.headers["location"])
            self.assertIn("HttpOnly", r.headers["set-cookie"])
            self.assertEqual(
                self.a.get("/api/google/callback?state=wrong&code=test").status_code,
                400,
            )
