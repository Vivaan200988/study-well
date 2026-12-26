import json
import sqlite3
import unittest
from pathlib import Path

from backend.classes import classes


class ClassroomTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        root = Path(__file__).resolve().parents[1]
        self.db.executescript((root / "shared/schema.sql").read_text())
        self.db.execute("ALTER TABLE learners ADD role TEXT NOT NULL DEFAULT 'student'")
        self.db.execute("ALTER TABLE learners ADD last_seen INTEGER")
        for owner, handle, code, role in (
            ("t", "teacher_one", "teachercode", "teacher"),
            ("s", "student_one", "studentcode", "student"),
        ):
            self.db.execute(
                "INSERT INTO learners(owner,handle,code,level,course,institution,graduation,role) VALUES(?,?,?,?,?,?,?,?)",
                (owner, handle, code, "Undergraduate", "Physics", "Example", 2028, role),
            )

    def tearDown(self):
        self.db.close()

    def test_join_and_attendance_are_scoped(self):
        classes(self.db, "t", "create", {"name": "Physics", "subject": "Physics"})
        room = classes(self.db, "t", None, {})["teaching"][0]
        classes(self.db, "s", "join", {"code": room["join_code"]})
        classes(
            self.db,
            "t",
            "attendance",
            {
                "classId": room["id"],
                "studentCode": "studentcode",
                "day": "2026-11-26",
                "status": "present",
            },
        )
        student = classes(self.db, "s", None, {})
        self.assertEqual(student["attendance"][0]["status"], "present")
        self.assertEqual([m["handle"] for m in student["members"]], ["student_one"])


if __name__ == "__main__":
    unittest.main()
