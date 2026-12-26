CREATE TABLE class_grades (class_id TEXT NOT NULL,student TEXT NOT NULL,semester INTEGER NOT NULL,score REAL NOT NULL,total REAL NOT NULL,kt TEXT NOT NULL,PRIMARY KEY(class_id,student,semester),FOREIGN KEY(class_id,student) REFERENCES class_members(class_id,student) ON DELETE CASCADE);
--> statement-breakpoint
CREATE TABLE absence_notes (class_id TEXT NOT NULL,student TEXT NOT NULL,day TEXT NOT NULL,note TEXT NOT NULL,PRIMARY KEY(class_id,student,day),FOREIGN KEY(class_id,student) REFERENCES class_members(class_id,student) ON DELETE CASCADE);
