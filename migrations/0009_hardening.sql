-- Pre-launch hardening (13 Dec 2026). Additive only: indexes, no table or column changes.
-- Before applying remotely, check there are no duplicate public profile codes (the unique index would fail):
--   SELECT profile_code, COUNT(*) FROM users WHERE profile_code != '' GROUP BY profile_code HAVING COUNT(*) > 1;

-- Public profile codes must be unique (empty = no public profile yet).
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_profile_code ON users(profile_code) WHERE profile_code != '';

-- Audit log browsing and per-person history.
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit(at);
CREATE INDEX IF NOT EXISTS idx_audit_user_at ON audit(user_id, at);

-- Funnel page, reminder checks and daily cap counts filter email_log by template and status.
CREATE INDEX IF NOT EXISTS idx_email_log_tpl_status ON email_log(template, status, created_at);

-- "Last active" and reminder timing read a learner's latest completed lesson.
CREATE INDEX IF NOT EXISTS idx_progress_user_at ON progress(user_id, completed_at);
