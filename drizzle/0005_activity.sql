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
CREATE TRIGGER IF NOT EXISTS notify_class_upload AFTER INSERT ON class_materials  BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT m.student,'Class file',(SELECT name FROM classrooms WHERE id=NEW.class_id),json_extract(e.value,'$.title'),'classes' FROM class_members m JOIN entries e ON e.owner=NEW.teacher AND e.kind='material' AND e.id=NEW.material WHERE m.class_id=NEW.class_id; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_upload AFTER INSERT ON entries WHEN NEW.kind='material' AND coalesce(json_extract(NEW.value,'$.sample'),0)=0 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.owner,'Upload','Material saved',json_extract(NEW.value,'$.title'),'materials'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_result AFTER INSERT ON entries WHEN NEW.kind='result' AND NEW.id NOT LIKE 'history-%' AND coalesce(json_extract(NEW.value,'$.sample'),0)=0 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.owner,'Quiz','Practice completed',json_extract(NEW.value,'$.title')||' · '||json_extract(NEW.value,'$.score')||'%','performance'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_join AFTER INSERT ON class_members  BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT teacher,'Class membership',name,'A student joined your class','classes' FROM classrooms WHERE id=NEW.class_id; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_share AFTER INSERT ON gifts  BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.recipient,'Shared material','A friend shared a file',json_extract(e.value,'$.title'),'circle' FROM entries e WHERE e.owner=NEW.sender AND e.kind='material' AND e.id=NEW.material; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_accepted AFTER UPDATE ON connections WHEN OLD.accepted=0 AND NEW.accepted=1 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.sender,'Study circle','Friend request accepted',handle,'circle' FROM learners WHERE owner=NEW.recipient; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_resolved AFTER UPDATE ON support_requests WHEN OLD.resolved=0 AND NEW.resolved=1 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.owner,'Support','Request resolved','Your support request has been marked resolved.','settings'; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_friend_request AFTER INSERT ON connections BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) SELECT NEW.recipient,'Study circle','New friend request',handle,'circle' FROM learners WHERE owner=NEW.sender; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notify_exam_added AFTER INSERT ON entries WHEN NEW.kind='exam' AND coalesce(json_extract(NEW.value,'$.sample'),0)=0 BEGIN INSERT INTO activity(recipient,kind,title,detail,destination) VALUES(NEW.owner,'Exam planner','Exam scheduled',json_extract(NEW.value,'$.title') || ' · ' || json_extract(NEW.value,'$.date'),'planner'); END;
