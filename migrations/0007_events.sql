-- Event calendar: webinars, workshops, trainings, conferences, mentorship sessions, community and cohort sessions.
-- Additive only: two new tables, nothing existing changes.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'webinar' CHECK (type IN ('webinar','workshop','training','conference','mentorship','community','cohort')),
  summary TEXT NOT NULL DEFAULT '',
  description_md TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,                     -- UTC ISO, e.g. 2027-01-16T10:00:00Z (11:00 WAT)
  ends_at TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT 'Online',     -- "Online (Zoom)" or a venue address
  join_url TEXT NOT NULL DEFAULT '',           -- shown only to people who registered
  register_url TEXT NOT NULL DEFAULT '',       -- optional outside registration page; replaces the on-site form
  capacity INTEGER NOT NULL DEFAULT 0,         -- 0 = no limit
  price_ngn INTEGER NOT NULL DEFAULT 0,        -- 0 = free
  audience TEXT NOT NULL DEFAULT 'public' CHECK (audience IN ('public','learners')),
  host TEXT NOT NULL DEFAULT '',
  cover TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_start ON events(status, starts_at);

CREATE TABLE IF NOT EXISTS event_signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',             -- ?src= tracking tag
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (event_id, email)
);
CREATE INDEX IF NOT EXISTS idx_event_signups_event ON event_signups(event_id, created_at);
