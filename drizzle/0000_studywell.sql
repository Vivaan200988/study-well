CREATE TABLE profiles (owner TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE entries (owner TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(owner,kind,id));
