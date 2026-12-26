CREATE TABLE IF NOT EXISTS study_operations(id INTEGER PRIMARY KEY CHECK(id=1),monthly INTEGER NOT NULL,yearly INTEGER NOT NULL,maintenance INTEGER NOT NULL,message TEXT NOT NULL,version INTEGER NOT NULL,editor TEXT NOT NULL);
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
