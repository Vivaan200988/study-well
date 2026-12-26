ALTER TABLE learners ADD COLUMN first_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE learners ADD COLUMN surname TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS support_requests(id TEXT PRIMARY KEY,owner TEXT NOT NULL,message TEXT NOT NULL,created INTEGER NOT NULL DEFAULT(unixepoch()),resolved INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
ALTER TABLE learners ADD COLUMN university TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS semester_subjects(owner TEXT NOT NULL,institution TEXT NOT NULL,university TEXT NOT NULL,level TEXT NOT NULL,course TEXT NOT NULL,subjects TEXT NOT NULL,PRIMARY KEY(owner,institution,university,level,course));
