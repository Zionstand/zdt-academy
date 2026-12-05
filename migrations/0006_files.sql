-- Uploaded files kept in R2 (binding FILES): lesson images, lesson downloads, course resources and course covers.
-- Additive only: nothing existing changes.
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  r2_key TEXT NOT NULL UNIQUE,                 -- random, unguessable object key
  name TEXT NOT NULL,                          -- original file name shown to learners
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size INTEGER NOT NULL DEFAULT 0,             -- bytes
  kind TEXT NOT NULL CHECK (kind IN ('image','download','cover')),
  course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
  lesson_id INTEGER REFERENCES lessons(id) ON DELETE CASCADE,  -- NULL = course-level resource
  visibility TEXT NOT NULL DEFAULT 'enrolled' CHECK (visibility IN ('enrolled','public')),
  title TEXT NOT NULL DEFAULT '',              -- optional label, e.g. "Day 3 worksheet"
  position INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0,
  uploaded_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_files_lesson ON files(lesson_id, kind, position);
CREATE INDEX IF NOT EXISTS idx_files_course ON files(course_id, kind, position);
