import json
from .store import ROOT
REGISTER=json.loads((ROOT/'shared/register.json').read_text())
import re
import time
import uuid
from fastapi import HTTPException

def fail(code, message):
    raise HTTPException(code, message)

def clean(data, key, maximum):
    value = data.get(key)
    if not isinstance(value, str) or not value.strip() or len(value) > maximum:
        fail(422, "Check " + key + ".")
    return value.strip()

def classes(db, owner, action, data):
    profile = db.execute("SELECT role FROM learners WHERE owner=?", (owner,)).fetchone()
    if not profile:
        fail(409, "Complete your profile first.")
    if action is None:
        teaching = [dict(x) for x in db.execute("SELECT id,name,subject,join_code,created FROM classrooms WHERE teacher=? ORDER BY created DESC", (owner,))]
        joined = [dict(x) for x in db.execute("SELECT c.id,c.name,c.subject,coalesce(l.handle,c.name) AS teacher,cm.joined FROM class_members cm JOIN classrooms c ON c.id=cm.class_id LEFT JOIN learners l ON l.owner=c.teacher WHERE cm.student=? ORDER BY cm.joined DESC", (owner,))]
        ids = [x["id"] for x in teaching + joined]
        if not ids:
            return dict(teaching=teaching, joined=joined, members=[], attendance=[], resources=[])
        marks = ",".join("?" for _ in ids)
        members = [dict(x) for x in db.execute(f"SELECT cm.class_id,l.handle,l.code,cm.joined FROM class_members cm JOIN learners l ON l.owner=cm.student WHERE cm.class_id IN ({marks}) AND (cm.student=? OR EXISTS(SELECT 1 FROM classrooms c WHERE c.id=cm.class_id AND c.teacher=?)) ORDER BY l.handle", (*ids, owner, owner))]
        attendance = [dict(x) for x in db.execute(f"SELECT a.class_id,l.handle,l.code,a.day,a.status,a.marked FROM attendance a JOIN learners l ON l.owner=a.student WHERE a.class_id IN ({marks}) AND (a.student=? OR EXISTS(SELECT 1 FROM classrooms c WHERE c.id=a.class_id AND c.teacher=?)) ORDER BY a.day DESC LIMIT 500", (*ids, owner, owner))]
        resources = [dict(x) for x in db.execute(f"SELECT cm.id,cm.class_id,cm.material,json_extract(r.value,'$.title') AS title,json_extract(r.value,'$.purpose') AS purpose FROM class_materials cm JOIN records r ON r.owner=cm.teacher AND r.kind='material' AND r.id=cm.material WHERE cm.class_id IN ({marks}) ORDER BY cm.added DESC", ids)]
        return dict(teaching=teaching, joined=joined, members=members, attendance=attendance, resources=resources, **{k:[dict(r) for r in db.execute(REGISTER[k],(owner,owner))] for k in ('grades','notes')})
    uid = lambda: uuid.uuid4().hex
    if action == "create":
        if profile["role"] != "teacher": fail(403, "Switch your profile to Teacher to create a class.")
        db.execute("INSERT INTO classrooms VALUES(?,?,?,?,?,?)", (uid(), owner, clean(data,"name",80), clean(data,"subject",80), uid()[:8].upper(), int(time.time())))
        return {"ok": True}
    if action == "join":
        if profile["role"] != "student": fail(403, "Only student profiles can join a class.")
        result = db.execute("INSERT OR IGNORE INTO class_members SELECT id,?,? FROM classrooms WHERE join_code=? AND length(join_code)=8", (owner,int(time.time()),clean(data,"code",16).upper()))
        if not result.rowcount: fail(409, "Check the class code or your current membership.")
        return {"ok": True}
    class_id = clean(data,"classId",64)
    owned = db.execute("SELECT 1 FROM classrooms WHERE id=? AND teacher=?", (class_id,owner)).fetchone()
    if action in ("bulk","grade","reason"):
        if action != "reason" and not owned: fail(403,"Only the class teacher can edit the register.")
        if action == "grade":
            score,total,semester,kt=(data.get(k) for k in ("score","total","semester","kt"))
            if type(semester)!=int or not 1<=semester<=20 or type(score) not in (int,float) or type(total) not in (int,float) or not (0<=score<=total and total>0) or kt not in ("None","Live","Dead"): fail(422,"Check marks and semester.")
            params=(semester,score,total,kt,owner,class_id,clean(data,"studentCode",16))
        else:
            day=clean(data,"day",10)
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}",day): fail(422,"Choose a date.")
            params=(day,owner,class_id) if action=="bulk" else (clean(data,"note",300),class_id,owner,day)
        if not db.execute(REGISTER[action],params).rowcount and action!="bulk": fail(404,"Class record unavailable.")
        return {"ok":True}
    if action == "attendance":
        if not owned: fail(403,"Only this class teacher can mark attendance.")
        status, day, code = clean(data,"status",12), clean(data,"day",10), clean(data,"studentCode",16)
        if status not in ("present","absent","bunked","late","excused") or not re.fullmatch(r"\d{4}-\d{2}-\d{2}",day): fail(422,"Check the attendance entry.")
        result=db.execute("INSERT INTO attendance SELECT ?,l.owner,?,?,?,? FROM learners l JOIN class_members m ON m.student=l.owner AND m.class_id=? WHERE l.code=? ON CONFLICT(class_id,student,day) DO UPDATE SET status=excluded.status,marked=excluded.marked",(class_id,day,status,owner,int(time.time()),class_id,code))
        if not result.rowcount: fail(404,"Student is not in this class.")
        return {"ok":True}
    if action == "publish":
        if not owned: fail(403,"Only this class teacher can publish resources.")
        material=clean(data,"material",64)
        if not db.execute("SELECT 1 FROM records WHERE owner=? AND kind='material' AND id=?",(owner,material)).fetchone(): fail(404,"Material not found.")
        db.execute("INSERT OR IGNORE INTO class_materials VALUES(?,?,?,?,?)",(uid(),class_id,material,owner,int(time.time())))
        return {"ok":True}
    if action == "leave":
        db.execute("DELETE FROM attendance WHERE class_id=? AND student=?",(class_id,owner))
        result=db.execute("DELETE FROM class_members WHERE class_id=? AND student=?",(class_id,owner))
        if not result.rowcount: fail(404,"Class membership not found.")
        return {"ok":True}
    if action == "delete":
        if not owned: fail(403,"Only this class teacher can delete the class.")
        for table in ("attendance","class_materials","class_members"): db.execute(f"DELETE FROM {table} WHERE class_id=?",(class_id,))
        db.execute("DELETE FROM classrooms WHERE id=? AND teacher=?",(class_id,owner))
        return {"ok":True}
    fail(404,"Unknown class action.")
