-- Sign-up form: optional WhatsApp number and the consent tickbox (17 Dec 2026). Additive only.
-- Apply remotely BEFORE merging the code that writes these columns.
ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT '';   -- WhatsApp number given at sign-up, '' = not given
ALTER TABLE users ADD COLUMN consent_at TEXT;                  -- when they ticked the terms/privacy/emails box (NULL = older account or staff)
ALTER TABLE event_signups ADD COLUMN consent_at TEXT;          -- when they ticked the box on an event registration form (NULL = before 17 Dec 2026)
