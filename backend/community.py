import json
import re
import sqlite3
import uuid
from .store import ROOT, get
from .discover import CAMPUS
from fastapi import HTTPException

ANNUAL_PROGRAMMES = json.loads((ROOT / "shared/annual-programmes.json").read_text())
SPEC = json.loads((ROOT / "shared/content-spec.json").read_text())
SQL = json.loads((ROOT / "shared/community.json").read_text())


def fail(code, message):
    raise HTTPException(code, message)


def community(db, owner, action, data, admin=False):
    def run(key, *args):
        return db.execute(SQL[key].replace("SOURCE", "records"), args)

    def rows(key, *args):
        return [dict(r) for r in run(key, *args)]

    def string(key, n):
        v = data.get(key)
        if not isinstance(v, str) or not v.strip() or len(v) > n:
            fail(422, "Check " + key + ".")
        return v.strip()

    def number(key, lo, hi):
        v = data.get(key)
        if type(v) != int or not lo <= v <= hi:
            fail(422, "Check " + key + ".")
        return v

    profile = next(iter(rows("profile", owner)), None)
    scope = (
        (
            owner,
            profile["institution"],
            profile["university"],
            profile["level"],
            profile["course"],
        )
        if profile
        else None
    )
    if scope and action == "subjects":
        names = data.get("subjects")
        if (
            not isinstance(names, list)
            or len(names) > 40
            or any(
                not isinstance(n, str) or not n.strip() or len(n) > 100 for n in names
            )
        ):
            fail(422, "Enter up to 40 subject names.")
        run(
            "set_subjects",
            *scope,
            json.dumps(list(dict.fromkeys(n.strip() for n in names))),
        )
        return {"ok": True}
    if action is None:
        return dict(
            profile=profile,
            settings=next(iter(rows("settings")), None),
            hierarchy=rows("tree_student",owner) if profile else [],
            published=rows("published", owner) if profile else [],
            subjects=(
                json.loads(
                    next(iter(rows("subjects", *scope)), {"subjects": "[]"})["subjects"]
                )
                if scope
                else []
            ),
            admin=admin,premium=next(iter(rows("premium",owner)),None),banner=next(iter(rows("active_banner",owner)),None),
            tickets=rows("mine", owner),
            slots=rows("slots", owner),
            friends=rows("friends", owner, owner, owner, owner),
            received=rows("received", owner),
            leaders=rows("leaders", owner),
            hiddenCards=[r["id"] for r in rows("hidden_cards", owner)],
        )
    uid = lambda: uuid.uuid4().hex
    if action in ("tree","save-node","delete-node"):
        if not admin: fail(403,"Owner access required.")
        if action=="tree":return rows("tree_admin")
        if action=="delete-node":result=run("tree_remove",string("id",64),number("version",1,2147483647))
        else:
            name=string("name",150)
            status=data.get("status")
            if status not in ("Draft","Published","Archived"):fail(422,"Invalid status.")
            rank=number("position",0,9999)
            parent=data.get("parent") or ""
            try:
                if data.get("id"):result=run("tree_edit",name,status,rank,owner,string("id",64),number("version",1,2147483647))
                else:result=run("tree_create",uid(),parent,parent,parent,name,status,rank,owner,parent,parent)
            except sqlite3.IntegrityError:fail(409,"Check the parent or duplicate name.")
        if not result.rowcount:fail(409,"Refresh your selection. Delete only archived leaves.")
        return {"ok":True}
    if action in ("premium","save-banner"):
        if not admin: fail(403,"Owner access required.")
        if action=="premium":
            expiry=data.get("expires")
            if not isinstance(expiry,str) or (expiry and not re.fullmatch(r"\d{4}-\d{2}-\d{2}",expiry)):fail(422,"Invalid expiry.")
            if not run("grant_premium",expiry,owner,string("account_id",128)).rowcount:fail(404,"Account unavailable.")
        else:
            url=string("url",500)
            if type(data.get("enabled")) is not bool or not re.fullmatch(r"https://[^\s]+",url) or data.get("page") not in ("overview","materials"):fail(422,"Invalid banner.")
            run("save_banner",data["enabled"],string("title",120),url,data["page"],owner)
        return {"ok":True}
    if action == "practice-card":
        rid = string("id", 128)
        if type(data.get("hidden")) is not bool:
            fail(422, "Choose a practice material.")
        if not get(db, owner, "material", rid):
            fail(404, "Material unavailable.")
        run("hide_card" if data["hidden"] else "show_card", owner, rid)
        return {"ok": True}
    if action=="visit":
        if data.get("page") not in ("overview","materials","studio","performance","planner","students","tutor","syllabuses","circle","leaderboard","classes","profile"):fail(422,"Unknown page.")
        run("visit",owner,data["page"])
        return {"ok":True}
    if action == "revision":
        rid = string("id", 64)
        if type(data.get("done")) is not bool:
            fail(422, "Invalid task.")
        if data["done"]:
            if not run("complete_revision", owner, owner, rid).rowcount:
                fail(404, "Revision task unavailable.")
        else:
            run("undo_revision", owner, rid)
        return {"ok": True}
    if action == "activity":
        return {
            "items": rows("activity", owner),
            "unread": rows("unread", owner)[0]["n"],
        }
    if action == "seen":
        run(
            "seen_one" if data.get("single") is True else "seen",
            owner,
            number("through", 0, 2**53 - 1),
        )
        return {"ok": True}
    if action in (
        "save-settings",
        "reply",
        "snapshots",
        "snapshot",
        "restore-snapshot",
        "download-snapshot",
    ):
        if not admin:
            fail(403, "Owner access required.")
        if action == "snapshots":
            return rows("snapshots")
        if action == "snapshot":
            run("snapshot", uid(), owner)
        elif action == "restore-snapshot":
            rid = string("id", 64)
            if not rows("download_snapshot", rid):
                fail(404, "Snapshot unavailable.")
            return {"records": run("restore_snapshot", owner, rid).rowcount}
        elif action == "download-snapshot":
            record = next(iter(rows("download_snapshot", string("id", 64))), None)
            if not record:
                fail(404, "Snapshot unavailable.")
            return json.loads(record["payload"])
        elif action == "reply":
            if data.get("priority") not in ("Normal", "High", "Urgent"):
                fail(422, "Invalid priority.")
            if not run(
                "reply",
                string("reply", 1500),
                data["priority"],
                owner,
                string("id", 64),
            ).rowcount:
                fail(404, "Ticket unavailable.")
        else:
            for key, cap in (("welcome", 250), ("contact", 150)):
                if not isinstance(data.get(key), str) or len(data[key]) > cap:
                    fail(422, "Check website settings.")
            run(
                "save_settings", data["welcome"].strip(), data["contact"].strip(), owner
            )
        return {"ok": True}
    if action in ("content", "save-content", "submit-content", "control", "audit"):
        if action == "submit-content":
            if (
                not profile
                or profile["role"] != "teacher"
                or data.get("id")
                or data.get("status") != "Pending"
                or data.get("kind")
                not in ("Study material", "Practice question", "Previous year question")
            ):
                fail(403, "Invalid teacher submission.")
        elif not admin:
            fail(403, "Owner access required.")
        if action == "content":
            return rows("manage_list")
        if action == "audit":
            return rows("audit")
        if action == "control":
            if type(data.get("suspended")) is not bool:
                fail(422, "Invalid account status.")
            if not run(
                "control", data["suspended"], owner, string("account_id", 128), owner
            ).rowcount:
                fail(409, "Account unavailable.")
            return {"ok": True}
        if (
            data.get("kind") not in SPEC["kinds"]
            or data.get("status") not in SPEC["statuses"]
        ):
            fail(422, "Invalid content.")
        position = number("position", 0, 9999)
        values = []
        for key, cap in SPEC["limits"].items():
            value = data.get(key)
            if not isinstance(value, str) or len(value) > cap:
                fail(422, "Check " + key + ".")
            values.append(value.strip())
        if (
            not values[0]
            or (data["status"] == "Published" and not data["body"].strip())
            or (
                data["source"]
                and not re.fullmatch(r"https://[^\s]+", data["source"], re.I)
            )
        ):
            fail(422, "Check title, content and HTTPS source.")
        args = (data["kind"], *values, data["status"], position, owner)
        if not data.get("id"):
            run("create_content", uid(), *args)
        elif not run(
            "edit_content", *args, string("id", 64), number("version", 1, 2147483647)
        ).rowcount:
            fail(409, "This record changed. Refresh before editing.")
        return {"ok": True}
    if action in ("report", "announce", "accounts"):
        if not admin:
            fail(403, "Owner access required.")
        if action == "accounts":
            role, query = data.get("role"), data.get("query")
            if (
                role not in ("student", "teacher")
                or not isinstance(query, str)
                or len(query) > 150
            ):
                fail(422, "Check the directory search.")
            return rows("accounts", role, query.strip(), query.strip())
        if action == "announce":
            audience = data.get("audience")
            if audience not in ("student", "teacher", "everyone"):
                fail(422, "Check the audience.")
            filters = []
            for key in ("institution", "course", "level", "handle"):
                v = data.get(key, "")
                if not isinstance(v, str) or len(v) > 150:
                    fail(422, "Invalid audience.")
                filters.extend([v.strip(), v.strip()])
            return {
                "recipients": run(
                    "announce", string("message", 500), audience, audience, *filters
                ).rowcount
            }
        days = data.get("days")
        if days not in (1, 7, 30, 90, 365):
            fail(422, "Choose a valid report period.")
        period = f"-{days-1} days"
        return dict(
            settings=next(iter(rows("settings")), None),
            banner=next(iter(rows("banner")),None),overview=rows("overview")[0],
            performance=rows("performance", period),traffic=rows("traffic",period),popular_pages=rows("popular_pages",period),
            attendance=rows("attendance_report", period),
            courses=rows("enrollments"),
            classes=rows("classrooms"),
            tickets=rows("inbox"),
        )
    if action in ("inbox", "resolve"):
        if not admin:
            fail(403, "Administrator access required.")
        if action == "inbox":
            return rows("inbox")
        run("resolve", string("id", 64))
        return {"ok": True}
    if action == "contact":
        run("ticket", uid(), owner, string("message", 2000))
        return {"ok": True}
    if action == "profile":
        role = data.get("role") or (profile or {}).get("role", "student")
        if role not in ("student", "teacher"):
            fail(422, "Invalid account type.")
        term = re.search(r"· (Semester|Year) (\d+)$",string("level",60))
        if term:
            config = db.execute("SELECT periods,period_type FROM curriculum_editions WHERE institution=? COLLATE NOCASE AND course=? COLLATE NOCASE ORDER BY published DESC,rowid DESC LIMIT 1",(data.get("university") or data.get("institution",""),string("course",120))).fetchone()
            pharmacy = re.search("somaiya|mumbai", str(data.get("institution"))+" "+str(data.get("university")),re.I) and re.search(r"\bb\.?\s*pharm(?:acy)?\b|bachelor of pharmacy",data["course"],re.I)
            def normalize(value):
                return " ".join(value.lower().replace(".", "").split()) if isinstance(value, str) else ""
            def matches(field, names):
                return normalize(data.get(field)) in {normalize(name) for name in names}
            issuer = str(data.get("university") or data.get("institution") or "").strip().casefold()
            if not config and data["level"].split(" · ")[0].strip().casefold() == "undergraduate":
                for programme in ANNUAL_PROGRAMMES:
                    if (issuer in (programme["institution"].casefold(), programme["institutionAlias"].casefold())
                            and data["course"].strip().casefold() in (programme["name"].casefold(), programme["code"].casefold())
                            and (term[1] != "Year" or int(term[2]) > programme["periods"])):
                        fail(422, "Choose a year offered by this programme.")
            campus = (data["level"].split(" · ")[0].lower() == "undergraduate"
                      and matches("institution", [CAMPUS["institution"], *CAMPUS["collegeAliases"]])
                      and matches("course", [CAMPUS["course"], *CAMPUS["courseAliases"]])
                      and (not data.get("university") or matches("university", CAMPUS["awardingInstitutions"])))
            if not config and campus and (term[1] != "Semester" or int(term[2]) > CAMPUS["periods"]):
                fail(422, "Choose a semester offered by this programme.")
            if (config and (config["period_type"]!=term[1] or int(term[2])>config["periods"])) or (not config and pharmacy and (term[1]!="Semester" or int(term[2])>8)) or int(term[2])<1:
                fail(422,"Choose a period offered by this programme.")
        handle = string("handle", 24)
        if not re.fullmatch("[a-zA-Z][a-zA-Z0-9_]{2,23}", handle):
            fail(422, "Choose a username with 3–24 letters, numbers or underscores.")
        gender = data.get("gender", (profile or {}).get("gender", ""))
        accent = data.get("accent", (profile or {}).get("accent", "auto"))
        if gender not in ("", "female", "male", "other") or accent not in ("auto", "rose", "classic"):
            fail(422, "Choose a valid profile preference.")
        try:
            result = run(
                "save",
                owner,
                handle,
                uid()[:16],
                string("level", 60),
                string("course", 120),
                string("institution", 150),
                number("graduation", 1950, 2100),
                data.get("ranked") is True,
                data.get("hours_visible") is True,
                role,
                *(
                    string(k, 80) if data.get(k) else (profile or {}).get(k, "")
                    for k in ("first_name", "surname")
                ),
                string("university", 150) if data.get("university") else "",
            )
            if not result.rowcount:
                fail(409, "Account type is fixed after setup.")
            run("appearance", gender, accent, owner, role)
        except sqlite3.IntegrityError:
            fail(409, "This username is taken.")
        return {"ok": True}
    if not profile:
        fail(409, "Complete your learner profile first.")
    if action in ("invite", "accept", "share", "unlink"):
        code = string("code", 16)
        if action == "invite":
            result = run(action, owner, code, owner, owner)
        if action == "accept":
            result = run(action, code, owner)
        if action == "unlink":
            run("unsharePair", owner, code, owner, code)
            result = run(action, owner, code, owner, code)
        if action == "share":
            mid = string("material", 64)
            if not get(db, owner, "material", mid):
                fail(404, "Material not found.")
            result = run(action, uid(), owner, mid, owner, owner, code)
    elif action == "slot":
        week, clock, mins = (
            number("weekday", 0, 6),
            string("clock", 5),
            number("minutes", 5, 480),
        )
        if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", clock):
            fail(422, "Check the start time.")
        start = int(clock[:2]) * 60 + int(clock[3:])
        if start + mins > 1440:
            fail(422, "Choose a slot ending before midnight.")
        result = run(
            action, uid(), owner, week, clock, mins, owner, week, start + mins, start
        )
    elif action == "drop":
        result = run(action, owner, string("id", 64))
    elif action in ("start", "heartbeat", "stop"):
        result = run(action, owner)
    else:
        fail(404, "Unknown action.")
    if not result.rowcount:
        fail(409, "Check the friend code, time slot, or current state.")
    return {"ok": True}
