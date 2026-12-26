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
