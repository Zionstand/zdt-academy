-- Free workshop registrations on the academy site (first event: AI workshop, Sat 16 Jan 2027).
-- The worker also creates this table on first use (src/workshop.js), so applying this by hand is optional.
CREATE TABLE IF NOT EXISTS workshop_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  task TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (event, email)
);
CREATE INDEX IF NOT EXISTS idx_workshop_reg_event ON workshop_registrations(event, created_at);
