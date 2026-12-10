CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'staff')),
  active INTEGER NOT NULL DEFAULT 1,
  last_login_at TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE sessions (
  token TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE territories (
  user_id TEXT NOT NULL,
  province TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, province, district)
);
--> statement-breakpoint
CREATE INDEX territories_user ON territories (user_id);
--> statement-breakpoint
ALTER TABLE business_notes ADD COLUMN province TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_notes ADD COLUMN district TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_notes ADD COLUMN username TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_meetings ADD COLUMN province TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_meetings ADD COLUMN district TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_meetings ADD COLUMN username TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_statuses ADD COLUMN province TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_statuses ADD COLUMN district TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_statuses ADD COLUMN username TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_notes ADD COLUMN place_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_meetings ADD COLUMN place_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_statuses ADD COLUMN place_name TEXT NOT NULL DEFAULT '';
