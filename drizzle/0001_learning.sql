CREATE TABLE learners (owner TEXT PRIMARY KEY, handle TEXT NOT NULL COLLATE NOCASE UNIQUE, code TEXT NOT NULL UNIQUE, level TEXT NOT NULL, course TEXT NOT NULL, institution TEXT NOT NULL, graduation INTEGER NOT NULL, ranked INTEGER NOT NULL DEFAULT 0, hours_visible INTEGER NOT NULL DEFAULT 0, seconds INTEGER NOT NULL DEFAULT 0, started INTEGER);
--> statement-breakpoint
CREATE TABLE connections (sender TEXT NOT NULL, recipient TEXT NOT NULL, accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(sender,recipient));
--> statement-breakpoint
CREATE UNIQUE INDEX connections_pair ON connections(min(sender,recipient),max(sender,recipient));
--> statement-breakpoint
CREATE TABLE gifts (id TEXT PRIMARY KEY, sender TEXT NOT NULL, recipient TEXT NOT NULL, material TEXT NOT NULL, UNIQUE(sender,recipient,material));
--> statement-breakpoint
CREATE TABLE availability (id TEXT PRIMARY KEY, owner TEXT NOT NULL, weekday INTEGER NOT NULL, clock TEXT NOT NULL, minutes INTEGER NOT NULL, UNIQUE(owner,weekday,clock));
