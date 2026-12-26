ALTER TABLE learners ADD role TEXT NOT NULL DEFAULT 'student';
--> statement-breakpoint
ALTER TABLE learners ADD last_seen INTEGER;
--> statement-breakpoint
CREATE TABLE classrooms (id TEXT PRIMARY KEY, teacher TEXT NOT NULL, name TEXT NOT NULL, subject TEXT NOT NULL, join_code TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE class_members (class_id TEXT NOT NULL, student TEXT NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY(class_id,student));
--> statement-breakpoint
CREATE TABLE attendance (class_id TEXT NOT NULL, student TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL, teacher TEXT NOT NULL, marked INTEGER NOT NULL, PRIMARY KEY(class_id,student,day));
--> statement-breakpoint
CREATE TABLE class_materials (id TEXT PRIMARY KEY, class_id TEXT NOT NULL, material TEXT NOT NULL, teacher TEXT NOT NULL, added INTEGER NOT NULL, UNIQUE(class_id,material));
--> statement-breakpoint
CREATE INDEX class_members_student ON class_members(student);
--> statement-breakpoint
CREATE INDEX attendance_student ON attendance(student,day);
