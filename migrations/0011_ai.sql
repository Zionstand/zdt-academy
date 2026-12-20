-- AI helpers (src/ai.js): advisory assignment feedback, per-lesson practice quizzes, personalised nudge lines.
-- Additive only: two new columns with defaults and four new tables.
ALTER TABLE modules ADD COLUMN rubric_md TEXT NOT NULL DEFAULT '';   -- optional marking guide for AI feedback
ALTER TABLE users ADD COLUMN ai_consent_at TEXT;                    -- when the learner agreed to send their text to the AI provider

-- One row per AI call. 'pending' rows hold an upper-bound cost while the call runs, so the spending cap holds under load.
CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  feature TEXT NOT NULL CHECK (feature IN ('feedback','quiz','nudge')),
  model TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ok','failed','refused')),
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_time ON ai_usage(created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user ON ai_usage(user_id, feature, created_at);

-- AI practice feedback on a submission. Advisory only: it never changes submissions.status.
CREATE TABLE IF NOT EXISTS ai_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body_hash TEXT NOT NULL DEFAULT '',   -- which version of the answer this was about
  result_json TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_feedback_sub ON ai_feedback(submission_id, id);

-- Generated practice quizzes. Never count toward quizzes passed or certificates.
CREATE TABLE IF NOT EXISTS ai_practice (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  questions_json TEXT NOT NULL,
  answers_json TEXT NOT NULL DEFAULT '',
  score INTEGER,
  total INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  answered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ai_practice_user ON ai_practice(user_id, lesson_id, id);

-- Small key/value settings changed from the admin (the AI pause switch).
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
