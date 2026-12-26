PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS class_grades (class_id TEXT NOT NULL,student TEXT NOT NULL,semester INTEGER NOT NULL,score REAL NOT NULL,total REAL NOT NULL,kt TEXT NOT NULL,PRIMARY KEY(class_id,student,semester),FOREIGN KEY(class_id,student) REFERENCES class_members(class_id,student) ON DELETE CASCADE);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS absence_notes (class_id TEXT NOT NULL,student TEXT NOT NULL,day TEXT NOT NULL,note TEXT NOT NULL,PRIMARY KEY(class_id,student,day),FOREIGN KEY(class_id,student) REFERENCES class_members(class_id,student) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT COLLATE NOCASE UNIQUE,
 password TEXT, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 token TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS records (
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL,
 id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(owner,kind,id)
);
CREATE TABLE IF NOT EXISTS documents (
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL,
 content BLOB NOT NULL, PRIMARY KEY(owner,id)
);
CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, until_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS learners (owner TEXT PRIMARY KEY, handle TEXT NOT NULL COLLATE NOCASE UNIQUE, code TEXT NOT NULL UNIQUE, level TEXT NOT NULL, course TEXT NOT NULL, institution TEXT NOT NULL, graduation INTEGER NOT NULL, ranked INTEGER NOT NULL DEFAULT 0, hours_visible INTEGER NOT NULL DEFAULT 0, seconds INTEGER NOT NULL DEFAULT 0, started INTEGER);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS connections (sender TEXT NOT NULL, recipient TEXT NOT NULL, accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(sender,recipient));
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS connections_pair ON connections(min(sender,recipient),max(sender,recipient));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS gifts (id TEXT PRIMARY KEY, sender TEXT NOT NULL, recipient TEXT NOT NULL, material TEXT NOT NULL, UNIQUE(sender,recipient,material));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS availability (id TEXT PRIMARY KEY, owner TEXT NOT NULL, weekday INTEGER NOT NULL, clock TEXT NOT NULL, minutes INTEGER NOT NULL, UNIQUE(owner,weekday,clock));
CREATE TABLE IF NOT EXISTS google_accounts(subject TEXT PRIMARY KEY,owner TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS classrooms (id TEXT PRIMARY KEY, teacher TEXT NOT NULL, name TEXT NOT NULL, subject TEXT NOT NULL, join_code TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS class_members (class_id TEXT NOT NULL, student TEXT NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY(class_id,student));
CREATE TABLE IF NOT EXISTS attendance (class_id TEXT NOT NULL, student TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL, teacher TEXT NOT NULL, marked INTEGER NOT NULL, PRIMARY KEY(class_id,student,day));
CREATE TABLE IF NOT EXISTS class_materials (id TEXT PRIMARY KEY, class_id TEXT NOT NULL, material TEXT NOT NULL, teacher TEXT NOT NULL, added INTEGER NOT NULL, UNIQUE(class_id,material));
CREATE INDEX IF NOT EXISTS class_members_student ON class_members(student);
CREATE INDEX IF NOT EXISTS attendance_student ON attendance(student,day);

CREATE TABLE IF NOT EXISTS support_requests(id TEXT PRIMARY KEY,owner TEXT NOT NULL,message TEXT NOT NULL,created INTEGER NOT NULL DEFAULT(unixepoch()),resolved INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS syllabus_cache(key TEXT PRIMARY KEY,body BLOB NOT NULL,mime TEXT NOT NULL,source TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS semester_subjects(owner TEXT NOT NULL,institution TEXT NOT NULL,university TEXT NOT NULL,level TEXT NOT NULL,course TEXT NOT NULL,subjects TEXT NOT NULL,PRIMARY KEY(owner,institution,university,level,course));
CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY AUTOINCREMENT,recipient TEXT NOT NULL,kind TEXT NOT NULL,title TEXT NOT NULL,detail TEXT NOT NULL,destination TEXT NOT NULL,created INTEGER NOT NULL DEFAULT(unixepoch()),seen INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS activity_recipient ON activity(recipient,id DESC);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_attendanceinsert AFTER INSERT ON attendance  BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.student,'Attendance',(SELECT name FROM classrooms WHERE id=NEW.class_id),NEW.day || ' · ' || NEW.status,'classes'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_class_gradesinsert AFTER INSERT ON class_grades  BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.student,'Marks',(SELECT name FROM classrooms WHERE id=NEW.class_id),'Semester ' || NEW.semester || ' · ' || NEW.score || '/' || NEW.total || ' · KT ' || NEW.kt,'classes'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_absenceinsert AFTER INSERT ON absence_notes  BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT teacher,'Attendance',name,'A student submitted an absence reason for ' || NEW.day,'classes' FROM classrooms WHERE id=NEW.class_id; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_attendanceupdate AFTER UPDATE ON attendance WHEN OLD.status<>NEW.status BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.student,'Attendance',(SELECT name FROM classrooms WHERE id=NEW.class_id),NEW.day || ' · ' || NEW.status,'classes'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_class_gradesupdate AFTER UPDATE ON class_grades WHEN OLD.score<>NEW.score OR OLD.total<>NEW.total OR OLD.kt<>NEW.kt BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.student,'Marks',(SELECT name FROM classrooms WHERE id=NEW.class_id),'Semester ' || NEW.semester || ' · ' || NEW.score || '/' || NEW.total || ' · KT ' || NEW.kt,'classes'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_absenceupdate AFTER UPDATE ON absence_notes WHEN OLD.note<>NEW.note BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT teacher,'Attendance',name,'A student submitted an absence reason for ' || NEW.day,'classes' FROM classrooms WHERE id=NEW.class_id; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_class_upload AFTER INSERT ON class_materials  BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT m.student,'Class file',(SELECT name FROM classrooms WHERE id=NEW.class_id),json_extract(e.value,'$.title'),'classes' FROM class_members m JOIN records e ON e.owner=NEW.teacher AND e.kind='material' AND e.id=NEW.material WHERE m.class_id=NEW.class_id; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_upload AFTER INSERT ON records WHEN NEW.kind='material' AND coalesce(json_extract(NEW.value,'$.sample'),0)=0 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.owner,'Upload','Material saved',json_extract(NEW.value,'$.title'),'materials'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_result AFTER INSERT ON records WHEN NEW.kind='result' AND NEW.id NOT LIKE 'history-%' AND coalesce(json_extract(NEW.value,'$.sample'),0)=0 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.owner,'Quiz','Practice completed',json_extract(NEW.value,'$.title')||' · '||json_extract(NEW.value,'$.score')||'%','performance'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_join AFTER INSERT ON class_members  BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT teacher,'Class membership',name,'A student joined your class','classes' FROM classrooms WHERE id=NEW.class_id; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_share AFTER INSERT ON gifts  BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.recipient,'Shared material','A friend shared a file',json_extract(e.value,'$.title'),'circle' FROM records e WHERE e.owner=NEW.sender AND e.kind='material' AND e.id=NEW.material; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_accepted AFTER UPDATE ON connections WHEN OLD.accepted=0 AND NEW.accepted=1 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.sender,'Study circle','Friend request accepted',handle,'circle' FROM learners WHERE owner=NEW.recipient; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_resolved AFTER UPDATE ON support_requests WHEN OLD.resolved=0 AND NEW.resolved=1 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.owner,'Support','Request resolved','Your support request has been marked resolved.','settings'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_friend_request AFTER INSERT ON connections BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.recipient,'Study circle','New friend request',handle,'circle' FROM learners WHERE owner=NEW.sender; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_exam_added AFTER INSERT ON records WHEN NEW.kind='exam' AND coalesce(json_extract(NEW.value,'$.sample'),0)=0 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) VALUES(NEW.owner,'Exam planner','Exam scheduled',json_extract(NEW.value,'$.title') || ' · ' || json_extract(NEW.value,'$.date'),'planner'); END;

CREATE TABLE IF NOT EXISTS managed_content(id TEXT PRIMARY KEY,kind TEXT NOT NULL,title TEXT NOT NULL,institution TEXT NOT NULL,course TEXT NOT NULL,level TEXT NOT NULL,subject TEXT NOT NULL,module TEXT NOT NULL,body TEXT NOT NULL,answer TEXT NOT NULL,source TEXT NOT NULL,status TEXT NOT NULL,position INTEGER NOT NULL,version INTEGER NOT NULL,editor TEXT NOT NULL,updated INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS managed_scope ON managed_content(status,institution,course,level);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS account_controls(owner TEXT PRIMARY KEY,suspended INTEGER NOT NULL DEFAULT 0,editor TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS owner_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,created INTEGER NOT NULL DEFAULT(unixepoch()));
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS managed_created AFTER INSERT ON managed_content BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Created '||NEW.status,NEW.id); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS managed_changed AFTER UPDATE ON managed_content BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Updated '||NEW.status,NEW.id); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS account_control_new AFTER INSERT ON account_controls BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,CASE NEW.suspended WHEN 1 THEN 'Suspended' ELSE 'Restored' END,NEW.owner); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS account_control_edit AFTER UPDATE ON account_controls BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,CASE NEW.suspended WHEN 1 THEN 'Suspended' ELSE 'Restored' END,NEW.owner); END;

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS platform_settings(id INTEGER PRIMARY KEY CHECK(id=1),welcome TEXT NOT NULL,contact TEXT NOT NULL,editor TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS support_responses(ticket TEXT PRIMARY KEY,reply TEXT NOT NULL,priority TEXT NOT NULL,editor TEXT NOT NULL,updated INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS content_snapshots(id TEXT PRIMARY KEY,actor TEXT NOT NULL,created INTEGER NOT NULL DEFAULT(unixepoch()),payload TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS log_platform_settings_INSERT AFTER INSERT ON platform_settings BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Updated platform_settings',NEW.id); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS log_platform_settings_UPDATE AFTER UPDATE ON platform_settings BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Updated platform_settings',NEW.id); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS log_support_responses_INSERT AFTER INSERT ON support_responses BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Updated support_responses',NEW.ticket); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS log_support_responses_UPDATE AFTER UPDATE ON support_responses BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Updated support_responses',NEW.ticket); END;

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS revision_completion(owner TEXT NOT NULL,record TEXT NOT NULL,version INTEGER NOT NULL,completed INTEGER NOT NULL DEFAULT(unixepoch()),PRIMARY KEY(owner,record));

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS page_activity(day TEXT NOT NULL,owner TEXT NOT NULL,page TEXT NOT NULL,views INTEGER NOT NULL DEFAULT 1,last_active INTEGER NOT NULL,PRIMARY KEY(day,owner,page));

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS premium_access(owner TEXT PRIMARY KEY,expires TEXT NOT NULL,editor TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sponsor_banner(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL,title TEXT NOT NULL,url TEXT NOT NULL,page TEXT NOT NULL,editor TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS log_premium_access_INSERT AFTER INSERT ON premium_access BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Updated premium_access',NEW.owner); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS log_premium_access_UPDATE AFTER UPDATE ON premium_access BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Updated premium_access',NEW.owner); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS log_sponsor_banner_INSERT AFTER INSERT ON sponsor_banner BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Updated sponsor_banner',NEW.id); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS log_sponsor_banner_UPDATE AFTER UPDATE ON sponsor_banner BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Updated sponsor_banner',NEW.id); END;

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS academic_nodes(id TEXT PRIMARY KEY,parent TEXT REFERENCES academic_nodes(id) ON DELETE RESTRICT,depth INTEGER NOT NULL CHECK(depth BETWEEN 0 AND 7),name TEXT NOT NULL,status TEXT NOT NULL,position INTEGER NOT NULL,version INTEGER NOT NULL,editor TEXT NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS academic_siblings ON academic_nodes(coalesce(parent,''),name COLLATE NOCASE);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS academic_children ON academic_nodes(parent,position);

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS audit_academic_INSERT AFTER INSERT ON academic_nodes BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Academic node '||NEW.status,NEW.id); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS audit_academic_UPDATE AFTER UPDATE ON academic_nodes BEGIN INSERT INTO owner_audit(actor,action,target) VALUES(NEW.editor,'Academic node '||NEW.status,NEW.id); END;

CREATE TABLE IF NOT EXISTS ai_settings (id INTEGER PRIMARY KEY CHECK(id=1), settings TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ai_memory (owner TEXT PRIMARY KEY, language TEXT NOT NULL, preferences TEXT NOT NULL, generation TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ai_chats (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, turns TEXT NOT NULL, version INTEGER NOT NULL, updated INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ai_chat_owner ON ai_chats(owner,updated DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ai_usage (id TEXT PRIMARY KEY,owner TEXT NOT NULL,created INTEGER NOT NULL,provider TEXT NOT NULL,model TEXT NOT NULL,status TEXT NOT NULL,elapsed INTEGER,input_tokens INTEGER,output_tokens INTEGER,cost_usd REAL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ai_usage_owner ON ai_usage(owner,created);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ai_usage_date ON ai_usage(created);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ai_vectors (owner TEXT NOT NULL,material TEXT NOT NULL,terms TEXT NOT NULL,PRIMARY KEY(owner,material));
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS ai_vectors_cleanup AFTER DELETE ON records WHEN OLD.kind='material' BEGIN DELETE FROM ai_vectors WHERE owner=OLD.owner AND material=OLD.id; END;

CREATE TABLE IF NOT EXISTS account_erasure (id TEXT PRIMARY KEY,owner TEXT UNIQUE NOT NULL,stage TEXT NOT NULL CHECK(stage IN ('pending','processing','files','closed')),requested INTEGER NOT NULL DEFAULT(unixepoch()));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS erasure_files (request TEXT NOT NULL,object_key TEXT NOT NULL,PRIMARY KEY(request,object_key));
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS guard_erased_entries BEFORE INSERT ON records WHEN EXISTS(SELECT 1 FROM account_erasure WHERE owner=NEW.owner AND stage!='pending') BEGIN SELECT RAISE(ABORT,'Account closed'); END;

CREATE TABLE IF NOT EXISTS study_operations(id INTEGER PRIMARY KEY CHECK(id=1),monthly INTEGER NOT NULL,yearly INTEGER NOT NULL,maintenance INTEGER NOT NULL,message TEXT NOT NULL,version INTEGER NOT NULL,editor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS subscription_orders(id TEXT PRIMARY KEY,owner TEXT NOT NULL,plan TEXT NOT NULL,interval TEXT NOT NULL,amount INTEGER NOT NULL,currency TEXT NOT NULL DEFAULT 'INR',status TEXT NOT NULL,provider TEXT NOT NULL DEFAULT 'unconfigured',provider_reference TEXT,created INTEGER NOT NULL DEFAULT(unixepoch()),updated INTEGER NOT NULL DEFAULT(unixepoch()),UNIQUE(provider,provider_reference));
CREATE INDEX IF NOT EXISTS subscription_owner_status ON subscription_orders(owner,status,updated);
CREATE TABLE IF NOT EXISTS payment_events(event_id TEXT PRIMARY KEY,provider TEXT NOT NULL,event_type TEXT NOT NULL,received INTEGER NOT NULL DEFAULT(unixepoch()),payload_hash TEXT NOT NULL,processed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS platform_costs(id TEXT PRIMARY KEY,category TEXT NOT NULL,period TEXT NOT NULL,amount INTEGER NOT NULL,currency TEXT NOT NULL DEFAULT 'INR',status TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',editor TEXT NOT NULL,created INTEGER NOT NULL DEFAULT(unixepoch()));
CREATE TABLE IF NOT EXISTS staff_payouts(id TEXT PRIMARY KEY,payee TEXT NOT NULL,role TEXT NOT NULL,category TEXT NOT NULL,period TEXT NOT NULL,gross INTEGER NOT NULL,deductions INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL,reference TEXT NOT NULL DEFAULT '',editor TEXT NOT NULL,created INTEGER NOT NULL DEFAULT(unixepoch()),updated INTEGER NOT NULL DEFAULT(unixepoch()));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS live_sessions(id TEXT PRIMARY KEY,class_id TEXT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,host TEXT NOT NULL,kind TEXT NOT NULL,title TEXT NOT NULL,starts INTEGER NOT NULL,minutes INTEGER NOT NULL,url TEXT NOT NULL,resource TEXT NOT NULL,created INTEGER NOT NULL DEFAULT(unixepoch()));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sessions_class_time ON live_sessions(class_id,starts);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS session_invites(session TEXT NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,student TEXT NOT NULL,PRIMARY KEY(session,student));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS invites_student ON session_invites(student,session);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS class_questions(id TEXT PRIMARY KEY,class_id TEXT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,author TEXT NOT NULL,topic TEXT NOT NULL,body TEXT NOT NULL,reply TEXT NOT NULL DEFAULT '',pinned INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL DEFAULT(unixepoch()));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS question_class_time ON class_questions(class_id,pinned,created);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS clean_study_leave AFTER DELETE ON class_members BEGIN DELETE FROM session_invites WHERE student=OLD.student AND session IN(SELECT id FROM live_sessions WHERE class_id=OLD.class_id); DELETE FROM live_sessions WHERE host=OLD.student AND class_id=OLD.class_id; END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS curriculum_editions(id TEXT PRIMARY KEY,institution TEXT NOT NULL,course TEXT NOT NULL,scheme TEXT NOT NULL,period_type TEXT NOT NULL,periods INTEGER NOT NULL,period INTEGER NOT NULL,source TEXT NOT NULL,outline TEXT NOT NULL,published INTEGER NOT NULL DEFAULT(unixepoch()),editor TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS curriculum_lookup ON curriculum_editions(institution,course,period,published);
