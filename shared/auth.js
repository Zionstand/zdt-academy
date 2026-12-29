// Shared auth for Zionstand Workers (main-site admin and Academy).
// Works against D1 tables: users, sessions, setup_tokens, login_attempts (see migrations).
// Passwords: PBKDF2-SHA256. Sessions: random token in a host-only cookie, only its SHA-256 is stored.

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (buf) => b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const COOKIE = "__Host-session";
export const SESSION_TTL = 60 * 60 * 24 * 14; // 14 days
export const MIN_PASSWORD = 10;
// Workers WebCrypto caps PBKDF2 at 100,000 iterations.
export const DEFAULT_ITERATIONS = 100000;

export function randomToken(bytes = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(text) {
  return b64url(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
}

export async function hashPassword(password, iterations = DEFAULT_ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, iterations);
  return { hash: b64(hash), salt: b64(salt), iterations };
}

export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function verifyPassword(password, user) {
  const hash = await pbkdf2(password, unb64(user.pw_salt), user.iterations);
  return timingSafeEqual(b64(hash), user.pw_hash);
}

// Burn comparable time when the account does not exist, so response time does not reveal valid emails.
let dummy;
export async function dummyVerify(password) {
  dummy ||= await hashPassword("dummy-password-not-used", DEFAULT_ITERATIONS);
  await verifyPassword(password, { pw_hash: dummy.hash, pw_salt: dummy.salt, iterations: dummy.iterations });
}

const WEAK_PASSWORDS = new Set(["password123", "password1234", "1234567890", "0123456789", "qwerty1234", "qwertyuiop", "admin12345", "letmein123", "welcome123", "iloveyou12", "abcdefghij", "zionstand1", "zionstand123"]);

export function passwordProblem(pw) {
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (pw.length > 200) return "Password is too long.";
  if (/^(.)\1+$/.test(pw)) return "Choose a less repetitive password.";
  const norm = pw.trim().toLowerCase();
  if (WEAK_PASSWORDS.has(norm) || WEAK_PASSWORDS.has(norm.replace(/[^a-z0-9]/g, ""))) return "Choose a less common password.";
  return "";
}

export function parseCookies(request) {
  const out = {};
  for (const part of (request.headers.get("cookie") || "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1);
  }
  return out;
}

export function sessionCookie(token, maxAge = SESSION_TTL) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

// Pass the pw_hash the caller has just checked or saved: the session is then only created while that is still the
// account's password, in one statement, so a password reset that lands first wins. Returns null when it did.
export async function createSession(db, userId, pwHash = null) {
  const token = randomToken(32);
  const csrf = randomToken(18);
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  const r = await db.prepare("INSERT INTO sessions (id, user_id, csrf, expires_at) SELECT ?1, ?2, ?3, ?4 WHERE ?5 IS NULL OR EXISTS (SELECT 1 FROM users WHERE id = ?2 AND pw_hash = ?5)").bind(await sha256(token), userId, csrf, exp, pwHash).run();
  await db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(Math.floor(Date.now() / 1000)).run();
  return r.meta?.changes ? token : null;
}

export async function getSession(db, request) {
  const token = parseCookies(request)[COOKIE];
  if (!token || token.length > 100) return null;
  const row = await db
    .prepare("SELECT s.csrf, s.expires_at, u.id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?")
    .bind(await sha256(token))
    .first();
  if (!row || row.expires_at < Math.floor(Date.now() / 1000)) return null;
  return { csrf: row.csrf, user: { id: row.id, email: row.email, name: row.name, role: row.role } };
}

export async function destroySession(db, request) {
  const token = parseCookies(request)[COOKIE];
  if (token) await db.prepare("DELETE FROM sessions WHERE id = ?").bind(await sha256(token)).run();
}

// State-changing requests must come from our own origin (SameSite=Lax blocks cross-site POSTs; this and the CSRF token are the second and third lines).
export function originOk(request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (origin) return origin === url.origin;
  const ref = request.headers.get("referer");
  if (ref) { try { return new URL(ref).origin === url.origin; } catch { return false; } }
  return false;
}

export function csrfOk(session, form) {
  const sent = typeof form === "string" ? form : form?.get?.("_csrf") || "";
  return !!session && timingSafeEqual(String(sent), session.csrf);
}

// Sliding-window limiter backed by D1. Returns true when the caller is over the limit.
export async function rateLimited(db, key, max = 8, windowSec = 900) {
  const now = Math.floor(Date.now() / 1000);
  // Only prune this key: limiters share the table with different windows (15 min logins, 1 hour sign-ups).
  await db.prepare("DELETE FROM login_attempts WHERE key = ? AND at < ?").bind(key, now - windowSec).run();
  // Rows older than a day belong to no window in use, so they can go for every key.
  await db.prepare("DELETE FROM login_attempts WHERE at < ?").bind(now - 86400).run();
  const r = await db.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at >= ?").bind(key, now - windowSec).first();
  return (r?.n || 0) >= max;
}
export async function recordFailure(db, key) {
  await db.prepare("INSERT INTO login_attempts (key, at) VALUES (?, ?)").bind(key, Math.floor(Date.now() / 1000)).run();
}
export async function clearFailures(db, key) {
  await db.prepare("DELETE FROM login_attempts WHERE key = ?").bind(key).run();
}

// Stateful progressive account lockout (keyed by normalized email to prevent user-enumeration oracles).
export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_BASE_SEC = 900; // 15 min -> 30 min -> 60 min cap
export const LOCKOUT_MAX_SEC = 3600;
const LOCKOUT_DECAY_SEC = 86400;

const LOCKOUT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS account_lockouts (
    email TEXT PRIMARY KEY,
    failed_count INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    lockout_count INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS idx_account_lockouts_updated ON account_lockouts(updated_at)",
];
let lockoutTableReady = false;
async function ensureLockoutTable(db) {
  if (lockoutTableReady) return;
  await db.batch(LOCKOUT_SCHEMA.map((s) => db.prepare(s)));
  lockoutTableReady = true;
}

const lockoutDuration = (count) => Math.min(LOCKOUT_MAX_SEC, LOCKOUT_BASE_SEC * (2 ** Math.max(0, Math.min(count - 1, 4))));

export async function getAccountLockout(db, email) {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return { locked: false, retryAfter: 0, failedCount: 0, lockoutCount: 0 };
  await ensureLockoutTable(db);
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare("SELECT failed_count, locked_until, lockout_count, updated_at FROM account_lockouts WHERE email = ?").bind(key).first();
  if (!row) return { locked: false, retryAfter: 0, failedCount: 0, lockoutCount: 0 };
  if (row.locked_until > now) return { locked: true, retryAfter: row.locked_until - now, failedCount: row.failed_count, lockoutCount: row.lockout_count };
  return { locked: false, retryAfter: 0, failedCount: row.updated_at < now - LOCKOUT_DECAY_SEC ? 0 : row.failed_count, lockoutCount: row.updated_at < now - LOCKOUT_DECAY_SEC ? 0 : row.lockout_count };
}

export async function recordAccountFailure(db, email, threshold = LOCKOUT_THRESHOLD) {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return { locked: false, justLocked: false, retryAfter: 0, failedCount: 0, lockoutCount: 0, durationSec: 0 };
  await ensureLockoutTable(db);
  const now = Math.floor(Date.now() / 1000);
  const cutoff = now - LOCKOUT_DECAY_SEC;
  // Atomic single-statement upsert avoids race conditions under concurrent login bursts and preserves an active lockout.
  // The read and the upsert share one transaction, so only the call that finds no active lock can report justLocked.
  const prior = db.prepare("SELECT locked_until FROM account_lockouts WHERE email = ?").bind(key);
  const upsert = db.prepare(`
    INSERT INTO account_lockouts (email, failed_count, locked_until, lockout_count, updated_at)
    VALUES (?1, CASE WHEN ?4 <= 1 THEN 0 ELSE 1 END, CASE WHEN ?4 <= 1 THEN ?2 + ?5 ELSE 0 END, CASE WHEN ?4 <= 1 THEN 1 ELSE 0 END, ?2)
    ON CONFLICT(email) DO UPDATE SET
      failed_count = CASE
        WHEN account_lockouts.locked_until > ?2 THEN account_lockouts.failed_count
        WHEN (CASE WHEN account_lockouts.locked_until <= ?2 AND account_lockouts.updated_at < ?3 THEN 0 ELSE account_lockouts.failed_count END) + 1 >= ?4 THEN 0
        ELSE (CASE WHEN account_lockouts.locked_until <= ?2 AND account_lockouts.updated_at < ?3 THEN 0 ELSE account_lockouts.failed_count END) + 1
      END,
      lockout_count = CASE
        WHEN account_lockouts.locked_until > ?2 THEN account_lockouts.lockout_count
        WHEN (CASE WHEN account_lockouts.locked_until <= ?2 AND account_lockouts.updated_at < ?3 THEN 0 ELSE account_lockouts.failed_count END) + 1 >= ?4
          THEN (CASE WHEN account_lockouts.locked_until <= ?2 AND account_lockouts.updated_at < ?3 THEN 0 ELSE account_lockouts.lockout_count END) + 1
        ELSE (CASE WHEN account_lockouts.locked_until <= ?2 AND account_lockouts.updated_at < ?3 THEN 0 ELSE account_lockouts.lockout_count END)
      END,
      locked_until = CASE
        WHEN account_lockouts.locked_until > ?2 THEN account_lockouts.locked_until
        WHEN (CASE WHEN account_lockouts.locked_until <= ?2 AND account_lockouts.updated_at < ?3 THEN 0 ELSE account_lockouts.failed_count END) + 1 >= ?4
          THEN ?2 + CASE
            WHEN (CASE WHEN account_lockouts.locked_until <= ?2 AND account_lockouts.updated_at < ?3 THEN 0 ELSE account_lockouts.lockout_count END) + 1 <= 1 THEN ?5
            WHEN (CASE WHEN account_lockouts.locked_until <= ?2 AND account_lockouts.updated_at < ?3 THEN 0 ELSE account_lockouts.lockout_count END) + 1 = 2 THEN ?6
            ELSE ?7
          END
        ELSE 0
      END,
      updated_at = ?2
    RETURNING failed_count, locked_until, lockout_count
  `).bind(key, now, cutoff, threshold, LOCKOUT_BASE_SEC, Math.min(LOCKOUT_MAX_SEC, LOCKOUT_BASE_SEC * 2), LOCKOUT_MAX_SEC);
  const [before, after] = await db.batch([prior, upsert]);
  const row = after.results[0];
  await db.prepare("DELETE FROM account_lockouts WHERE locked_until <= ?1 AND updated_at < ?2").bind(now, cutoff).run();
  const locked = !!row && row.locked_until > now;
  const durationSec = locked ? lockoutDuration(row.lockout_count) : 0;
  const justLocked = locked && !(before.results[0]?.locked_until > now);
  return {
    locked,
    justLocked,
    retryAfter: locked ? row.locked_until - now : 0,
    failedCount: row?.failed_count || 0,
    lockoutCount: row?.lockout_count || 0,
    durationSec,
  };
}

export async function clearAccountLockout(db, email) {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return;
  await ensureLockoutTable(db);
  await db.prepare("DELETE FROM account_lockouts WHERE email = ?").bind(key).run();
}

// Single-use setup links: only the hash of the token is stored.
export async function createSetupToken(db, role = "admin", ttlHours = 24) {
  const token = randomToken(32);
  await db.prepare("INSERT INTO setup_tokens (hash, role, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), role, Math.floor(Date.now() / 1000) + ttlHours * 3600).run();
  return token;
}
export async function findSetupToken(db, token) {
  if (!token || token.length > 100) return null;
  const row = await db.prepare("SELECT hash, role, expires_at, used FROM setup_tokens WHERE hash = ?").bind(await sha256(token)).first();
  if (!row || row.used || row.expires_at < Math.floor(Date.now() / 1000)) return null;
  return row;
}
export async function consumeSetupToken(db, token) {
  const r = await db.prepare("UPDATE setup_tokens SET used = 1 WHERE hash = ? AND used = 0").bind(await sha256(token)).run();
  return (r.meta?.changes || 0) === 1;
}

export const emailOk = (e) => typeof e === "string" && e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

// Normalize IPv6 addresses to their /64 prefix so callers cannot rotate /128 host addresses to bypass IP rate limits.
export function normalizeIp(raw) {
  const ip = String(raw || "").trim().split("%")[0].toLowerCase();
  if (!ip) return "unknown";
  if (!ip.includes(":")) return ip;
  const v4m = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4m) return v4m[1];
  const parts = ip.split("::");
  if (parts.length > 2) return ip;
  const left = parts[0] ? parts[0].split(":").filter(Boolean) : [];
  const right = parts[1] ? parts[1].split(":").filter(Boolean) : [];
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return ip;
  const full = [...left, ...Array(missing).fill("0"), ...right].slice(0, 8);
  return full.slice(0, 4).map((g) => g.padStart(4, "0")).join(":") + "::/64";
}

export const clientIp = (request) => normalizeIp(request.headers.get("cf-connecting-ip"));
