CREATE TABLE business_statuses (
  owner_id TEXT NOT NULL,
  place_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('rejected', 'callback')),
  PRIMARY KEY (owner_id, place_id)
);
--> statement-breakpoint
CREATE TABLE business_notes (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  place_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX business_notes_owner_created ON business_notes (owner_id, created_at DESC, id DESC);
--> statement-breakpoint
CREATE TABLE business_meetings (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  place_id TEXT NOT NULL,
  meeting_date TEXT NOT NULL,
  meeting_time TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX business_meetings_owner_date ON business_meetings (owner_id, meeting_date, meeting_time, id);
