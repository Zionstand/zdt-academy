-- Learner emails: editable templates, a send log (also used to avoid duplicates) and per-learner opt-out.
ALTER TABLE users ADD COLUMN email_opt_out INTEGER NOT NULL DEFAULT 0; -- 1 = no reminders or announcements (account emails still go)
ALTER TABLE users ADD COLUMN email_token TEXT NOT NULL DEFAULT '';     -- random, for one-click unsubscribe links

CREATE TABLE IF NOT EXISTS email_templates (
  key TEXT PRIMARY KEY,                 -- welcome, enrolled, next_lesson, ...
  subject TEXT NOT NULL,
  body_md TEXT NOT NULL,
  cta TEXT NOT NULL DEFAULT '',          -- button label; empty = no button
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS email_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dedupe TEXT UNIQUE,                    -- e.g. welcome:12. A second send with the same key is skipped.
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  to_email TEXT NOT NULL,
  template TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent','failed','skipped')),
  provider_id TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_email_log_user ON email_log(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_email_log_created ON email_log(created_at);
