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
CREATE TRIGGER IF NOT EXISTS ai_vectors_cleanup AFTER DELETE ON entries WHEN OLD.kind='material' BEGIN DELETE FROM ai_vectors WHERE owner=OLD.owner AND material=OLD.id; END;
