-- Badges and awards. Rule badges are awarded automatically; "manual" badges are given by staff.
CREATE TABLE IF NOT EXISTS badges (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'star',          -- star, flame, bolt, check, book, trophy, target, rocket, crown, heart
  color TEXT NOT NULL DEFAULT '#c0141f',
  rule TEXT NOT NULL DEFAULT 'manual' CHECK (rule IN ('manual','lessons_done','streak_days','quiz_perfect','assignments','assignments_passed','courses_done','course_done')),
  threshold INTEGER NOT NULL DEFAULT 1,
  course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE, -- only for rule course_done
  active INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_badges (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_code TEXT NOT NULL REFERENCES badges(code) ON DELETE CASCADE,
  awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
  awarded_by INTEGER,                         -- staff user id for manual awards
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, badge_code)
);
CREATE INDEX IF NOT EXISTS idx_user_badges_badge ON user_badges(badge_code, awarded_at);

-- Opt-in public profile that shows a learner's badges and certificates.
ALTER TABLE users ADD COLUMN profile_public INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN profile_code TEXT NOT NULL DEFAULT '';

INSERT OR IGNORE INTO badges (code, name, description, icon, color, rule, threshold, position) VALUES
  ('first-step',   'First step',        'Completed your first lesson.',                       'rocket', '#c0141f', 'lessons_done',       1, 1),
  ('on-a-roll',    'On a roll',         'Studied 3 days in a row.',                            'flame',  '#e0631b', 'streak_days',        3, 2),
  ('seven-days',   'Seven-day streak',  'Studied 7 days in a row.',                            'flame',  '#b3261e', 'streak_days',        7, 3),
  ('quiz-ace',     'Quiz ace',          'Scored 100% on a module quiz.',                       'target', '#16794c', 'quiz_perfect',       1, 4),
  ('sharp-mind',   'Sharp mind',        'Scored 100% on 5 module quizzes.',                    'bolt',   '#0f6b8f', 'quiz_perfect',       5, 5),
  ('doer',         'Doer',              'Submitted your first assignment.',                    'check',  '#6b4fa0', 'assignments',        1, 6),
  ('top-marks',    'Top marks',         'Had an assignment reviewed and passed.',              'star',   '#b8860b', 'assignments_passed', 1, 7),
  ('finisher',     'Course finisher',   'Completed a full course and earned a certificate.',   'trophy', '#c0141f', 'courses_done',       1, 8),
  ('lifelong',     'Lifelong learner',  'Completed 3 courses.',                                'book',   '#0a0b10', 'courses_done',       3, 9),
  ('founding',     'Founding learner',  'Joined the founding cohort of Zionstand Academy.',    'crown',  '#b8860b', 'manual',             1, 20);

INSERT OR IGNORE INTO badges (code, name, description, icon, color, rule, threshold, course_id, position)
  SELECT 'ai-literate', 'AI literate', 'Completed AI Literacy in 7 Days.', 'heart', '#c0141f', 'course_done', 1, id, 10 FROM courses WHERE slug = 'ai-literacy-in-7-days';
