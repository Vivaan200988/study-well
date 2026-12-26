CREATE TABLE IF NOT EXISTS account_erasure (id TEXT PRIMARY KEY,owner TEXT UNIQUE NOT NULL,stage TEXT NOT NULL CHECK(stage IN ('pending','processing','files','closed')),requested INTEGER NOT NULL DEFAULT(unixepoch()));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS erasure_files (request TEXT NOT NULL,object_key TEXT NOT NULL,PRIMARY KEY(request,object_key));
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS guard_erased_entries BEFORE INSERT ON entries WHEN EXISTS(SELECT 1 FROM account_erasure WHERE owner=NEW.owner AND stage!='pending') BEGIN SELECT RAISE(ABORT,'Account closed'); END;
