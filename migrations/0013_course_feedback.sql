-- Quick rating before a new certificate is shown, optional comment, admin approval (29 Dec 2026). Additive only.
-- Apply remotely BEFORE merging the code that uses it.
-- 0 = nothing to do. Every certificate that exists when this runs stays at 0, so nobody loses one they already have.
ALTER TABLE certificates ADD COLUMN needs_rating INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS course_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  helped TEXT NOT NULL,                    -- a key of HELPED in src/feedback.js
  comment TEXT NOT NULL DEFAULT '',
  show_name INTEGER NOT NULL DEFAULT 0,    -- 1 = the learner ticked "you may show this comment with my name"
  display_name TEXT NOT NULL DEFAULT '',   -- the name on the certificate, copied so a later rename cannot change an approved comment
  status TEXT NOT NULL DEFAULT 'private' CHECK (status IN ('private','pending','approved','hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL,                -- milliseconds, so an approval only counts for the exact text the admin read
  UNIQUE (user_id, course_id)
);
CREATE INDEX IF NOT EXISTS idx_feedback_course ON course_feedback(course_id, status, updated_at);
CREATE INDEX IF NOT EXISTS idx_feedback_status ON course_feedback(status, updated_at);
