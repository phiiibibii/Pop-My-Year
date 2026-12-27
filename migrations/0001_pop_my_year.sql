CREATE TABLE inboxes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  opens_at INTEGER NOT NULL,
  owner_hash TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE letters (
  id TEXT PRIMARY KEY,
  inbox_id TEXT NOT NULL REFERENCES inboxes(id),
  receipt TEXT NOT NULL,
  message TEXT NOT NULL,
  sender TEXT,
  firework TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  opened_at INTEGER,
  UNIQUE (inbox_id, receipt)
);
--> statement-breakpoint
CREATE INDEX letters_by_inbox ON letters (inbox_id, created_at, id);
