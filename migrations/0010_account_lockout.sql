-- Progressive account lockout for /login, paired with IP rate limiting.
-- The worker also creates this table on first use (shared/auth.js), so deploying before applying this migration is safe.
CREATE TABLE IF NOT EXISTS account_lockouts (
  email TEXT PRIMARY KEY,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  lockout_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_lockouts_updated ON account_lockouts(updated_at);
