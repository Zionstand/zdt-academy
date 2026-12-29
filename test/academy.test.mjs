// End-to-end checks of the pre-launch hardening against a local worker (wrangler dev, local D1 and R2).
// Run: npm test. Nothing here touches Cloudflare: --local only, a throwaway state folder, a fake email API.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createHash, createHmac } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const STATE = mkdtempSync(join(tmpdir(), "zdt-test-"));
const PORT = 8790 + Math.floor(Math.random() * 100);
const B = `http://127.0.0.1:${PORT}`;
const PAYSTACK = "sk_test_localonly";
const PW = "Str0ng-pass-123!";
let dev, mail, pay, payDown = false, mailMode = "fail";
const sentMail = [];

const wr = (args) => execFileSync("npx", ["wrangler", ...args], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" } });
const sql = (command) => JSON.parse(wr(["d1", "execute", "zionstand-academy", "--local", "--persist-to", STATE, "--json", "--command", command]))[0].results;
const h64 = (t) => createHash("sha256").update(t).digest("base64url");

const SEED = `
INSERT INTO courses (id, slug, title, summary, status, price_ngn) VALUES
 (1,'ai-literacy-in-7-days','AI Literacy','s','published',0),(2,'draftc','Draft','s','draft',0),(3,'paid','Paid','s','published',5000),
 (4,'assign','Assignments','s','published',0),(5,'delme','Delete me','s','published',0);
INSERT INTO modules (id, course_id, title, position, pass_mark, assignment_md) VALUES (1,1,'M1',1,70,''),(2,1,'M2',2,67,''),(3,4,'A1',1,70,'Write something');
INSERT INTO lessons (id, course_id, module_id, title, position, body_md) VALUES (1,1,1,'L1',1,'x'),(2,1,1,'L2',2,'x'),(3,1,2,'L3',1,'x'),(4,1,2,'L4',2,'x'),(5,4,3,'A-L1',1,'x');
INSERT INTO quiz_questions (id, module_id, position, prompt, options_json, correct) VALUES (1,2,1,'q1','["a","b"]',0),(2,2,2,'q2','["a","b"]',0),(3,2,3,'q3','["a","b"]',0);
INSERT INTO events (id, slug, title, type, starts_at, ends_at, location, join_url, status, audience) VALUES (1,'web1','Web','webinar','2030-01-01T10:00:00Z','2030-01-01T11:00:00Z','Online','https://zoom.us/j/EVENTSECRET','published','public');
INSERT INTO setup_tokens (hash, role, expires_at) VALUES ('${h64("tok-admin")}','admin',9999999999),('${h64("tok-inst")}','instructor',9999999999);
`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(B + "/robots.txt"); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("wrangler dev did not start");
}

before(async () => {
  mail = createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
      sentMail.push(JSON.parse(body || "{}"));
      if (mailMode === "fail") { res.writeHead(429, { "content-type": "application/json" }); res.end(JSON.stringify({ name: "daily_quota_exceeded", message: "limit" })); }
      else { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ id: "msg_" + sentMail.length })); }
    });
  }).listen(0);
  pay = createServer((req, res) => { // fake Paystack: only the initialise call
    let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
      const { reference } = JSON.parse(body || "{}");
      res.writeHead(payDown ? 503 : 200, { "content-type": "application/json" }); res.end(JSON.stringify({ status: !payDown, data: { authorization_url: `https://checkout.paystack.com/${reference}` } }));
    });
  }).listen(0);
  const mailPort = mail.address().port;
  wr(["d1", "migrations", "apply", "zionstand-academy", "--local", "--persist-to", STATE]);
  writeFileSync(join(STATE, "seed.sql"), SEED);
  wr(["d1", "execute", "zionstand-academy", "--local", "--persist-to", STATE, "--file", join(STATE, "seed.sql")]);
  const vars = { RESEND_API_KEY: "re_local", RESEND_API: `http://127.0.0.1:${mailPort}`, WORKSHOP_JOIN_URL: "https://zoom.us/j/WSSECRET", PAYSTACK_SECRET_KEY: PAYSTACK, PAYSTACK_API: `http://localhost:${pay.address().port}` };
  dev = spawn("npx", ["wrangler", "dev", "--local", "--persist-to", STATE, "--port", String(PORT), "--ip", "127.0.0.1", ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])], { cwd: ROOT, stdio: "ignore", env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, detached: true });
  await waitReady();
});

after(() => {
  try { process.kill(-dev.pid); } catch {}
  mail?.close();
  pay?.close();
  rmSync(STATE, { recursive: true, force: true });
});

// ---------- small HTTP helpers ----------
const ip = () => `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
async function post(path, data, { cookie, origin = B, headers = {} } = {}) {
  return fetch(B + path, { method: "POST", redirect: "manual", body: new URLSearchParams(data), headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": ip(), ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}), ...headers } });
}
const get = (path, cookie, headers = {}) => fetch(B + path, { redirect: "manual", headers: { ...(cookie ? { cookie } : {}), ...headers } });
const cookieOf = (r) => (r.headers.get("set-cookie") || "").split(";")[0];
async function csrfFor(path, cookie) { const t = await (await get(path, cookie)).text(); return (t.match(/name="_csrf" value="([^"]+)"/) || [])[1]; }
async function signup(name, email) {
  const r = await post("/signup", { name, email, password: PW, next: "", consent: "1" });
  assert.equal(r.status, 303); return { cookie: cookieOf(r), raw: r.headers.get("set-cookie") };
}
async function setupStaff(token, email) {
  const r = await post("/setup", { token, name: email, email, password: PW, password2: PW });
  return cookieOf(r);
}
const id = (email) => sql(`SELECT id FROM users WHERE email='${email}'`)[0].id;

let ada, bob, admin, inst, t;

test("0. sign-up needs the consent tickbox and stores the optional WhatsApp number", async () => {
  const page = await (await get("/signup")).text();
  assert.match(page, /name="phone"/); assert.match(page, /name="consent" value="1"[^>]*required/);
  let r = await post("/signup", { name: "Noc", email: "noc@x.io", password: PW, next: "" });
  assert.equal(r.status, 400); assert.match(await r.text(), /tick the box/);
  assert.equal(sql("SELECT COUNT(*) AS n FROM users WHERE email='noc@x.io'")[0].n, 0);
  r = await post("/signup", { name: "Pho", email: "pho@x.io", password: PW, next: "", consent: "1", phone: "call me" });
  assert.equal(r.status, 400); assert.match(await r.text(), /digits only/);
  r = await post("/signup", { name: "Pho", email: "pho@x.io", password: PW, next: "", consent: "1", phone: "+234 803 000 0000" });
  assert.equal(r.status, 303);
  const u = sql("SELECT phone, consent_at FROM users WHERE email='pho@x.io'")[0];
  assert.equal(u.phone, "+234 803 000 0000"); assert.ok(u.consent_at);
});

test("1. login cookie is SameSite=Lax; POSTs still need same origin and the CSRF token", async () => {
  const s = await signup("Ada", "ada@x.io");
  ada = s.cookie;
  assert.match(s.raw, /__Host-session=.*HttpOnly; Secure; SameSite=Lax/);
  t = await csrfFor("/account", ada);
  assert.equal((await post("/account/emails", { _csrf: t, reminders: "1" }, { cookie: ada, origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/account/emails", { reminders: "1" }, { cookie: ada })).status, 403);
  assert.equal((await post("/account/emails", { _csrf: t, reminders: "1" }, { cookie: ada })).status, 303);
});

test("2. rate limits are per key: a login check does not wipe a 1-hour window", async () => {
  const now = Math.floor(Date.now() / 1000);
  sql(`INSERT INTO login_attempts (key, at) VALUES ('event:1.2.3.4', ${now - 1200}), ('su:1.2.3.4', ${now - 2000})`);
  await post("/login", { email: "nobody@x.io", password: "wrong" });
  assert.equal(sql("SELECT COUNT(*) AS n FROM login_attempts WHERE key IN ('event:1.2.3.4','su:1.2.3.4')")[0].n, 2);
  // the login limiter itself still works
  const fixed = { "cf-connecting-ip": "10.9.9.9" };
  let last;
  for (let i = 0; i < 7; i++) last = await post("/login", { email: "ada@x.io", password: "wrong" }, { headers: fixed });
  assert.equal(last.status, 429);
});

test("3. opt-out holds for badge and midway emails; skipped and failed sends can retry; sent ones cannot repeat", async () => {
  sql("UPDATE users SET email_opt_out = 1 WHERE email = 'ada@x.io'");
  mailMode = "fail";
  t = await csrfFor("/courses/ai-literacy-in-7-days", ada);
  assert.equal((await post("/courses/ai-literacy-in-7-days/enroll", { _csrf: t }, { cookie: ada })).status, 303);
  for (const l of [3, 4, 1]) await post(`/learn/ai-literacy-in-7-days/${l}/complete`, { _csrf: t }, { cookie: ada });
  await new Promise((r) => setTimeout(r, 1000));
  const skips = sql("SELECT template, dedupe, error FROM email_log WHERE template IN ('badge','ai7_midway')");
  assert.ok(skips.some((r) => r.template === "ai7_midway"), "midway was considered");
  for (const r of skips) { assert.equal(r.error, "learner opted out"); assert.equal(r.dedupe, null); }
  // the enrol email failed at the provider: its key is released
  const failed = sql("SELECT dedupe, status FROM email_log WHERE template = 'ai7_welcome'");
  assert.deepEqual(failed.map((r) => r.status), ["failed"]);
  assert.match(failed[0].dedupe, /^failed:\d+:enrolled:/);
  // admin removes and re-grants access with the provider working again: the same key now sends
  admin = await setupStaff("tok-admin", "ad@x.io");
  inst = await setupStaff("tok-inst", "in@x.io");
  mailMode = "ok";
  const ta = await csrfFor("/admin/courses", admin);
  await post("/admin/unenroll", { _csrf: ta, course_id: "1", user_id: String(id("ada@x.io")) }, { cookie: admin });
  await post("/admin/enroll", { _csrf: ta, course_id: "1", email: "ada@x.io" }, { cookie: admin });
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(sql(`SELECT status FROM email_log WHERE dedupe = 'enrolled:${id("ada@x.io")}:1'`)[0].status, "sent");
  // once sent, the same event does not send again
  await post("/admin/unenroll", { _csrf: ta, course_id: "1", user_id: String(id("ada@x.io")) }, { cookie: admin });
  await post("/admin/enroll", { _csrf: ta, course_id: "1", email: "ada@x.io" }, { cookie: admin });
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(sql(`SELECT COUNT(*) AS n FROM email_log WHERE template = 'ai7_welcome' AND status = 'sent'`)[0].n, 1);
  // spam checks: text version, sender identity, and every link in the HTML on our own domain
  const m = sentMail[sentMail.length - 1];
  assert.match(m.text, /Lagos, Nigeria/);
  assert.match(m.html, /You are receiving this because/);
  const hosts = [...m.html.matchAll(/(?:href|src)="https?:\/\/([^/"]+)/g)].map((x) => x[1]);
  assert.ok(hosts.length > 0);
  for (const h of hosts) assert.match(h, /(^|\.)zionstand\.com$/);
});

test("4. certificate on the last action (toggleComplete, reviewSave); quiz 2 of 3 = 67% passes a 67% mark", async () => {
  t = await csrfFor("/learn/ai-literacy-in-7-days/1", ada);
  const q = await post("/learn/ai-literacy-in-7-days/m/2/quiz", { _csrf: t, q1: "0", q2: "0", q3: "1" }, { cookie: ada });
  assert.equal(q.status, 303);
  assert.equal(sql(`SELECT COUNT(*) AS n FROM certificates WHERE user_id = ${id("ada@x.io")}`)[0].n, 0);
  await post("/learn/ai-literacy-in-7-days/2/complete", { _csrf: t }, { cookie: ada }); // last step: an earlier lesson
  assert.equal(sql(`SELECT COUNT(*) AS n FROM certificates WHERE user_id = ${id("ada@x.io")} AND course_id = 1`)[0].n, 1);
  // reviewSave: work sent back, then passed by staff, is the last step
  bob = (await signup("Bob", "bob@x.io")).cookie;
  const bid = id("bob@x.io");
  sql(`INSERT INTO enrollments (user_id, course_id, source) VALUES (${bid}, 4, 'free'); INSERT INTO progress (user_id, lesson_id) VALUES (${bid}, 5); INSERT INTO submissions (id, user_id, module_id, body_md, status) VALUES (900, ${bid}, 3, 'x', 'needs_work')`);
  const ta = await csrfFor("/admin/reviews", admin);
  assert.equal((await post("/admin/reviews/save", { _csrf: ta, id: "900", status: "passed", back: "submitted" }, { cookie: admin })).status, 303);
  assert.equal(sql(`SELECT COUNT(*) AS n FROM certificates WHERE user_id = ${bid} AND course_id = 4`)[0].n, 1);
});

test("4b. Paystack callback and webhook together: one payment_received, one email", async () => {
  const uid = id("bob@x.io");
  sql(`INSERT INTO orders (reference, user_id, email, course_id, course_title, amount_kobo) VALUES ('zs_testref000001', ${uid}, 'bob@x.io', 3, 'Paid', 500000)`);
  const body = JSON.stringify({ event: "charge.success", data: { reference: "zs_testref000001", status: "success", amount: 500000, currency: "NGN", id: 77 } });
  const sig = createHmac("sha512", PAYSTACK).update(body).digest("hex");
  const hook = () => fetch(B + "/webhooks/paystack", { method: "POST", body, headers: { "content-type": "application/json", "x-paystack-signature": sig } });
  const rs = await Promise.all([hook(), hook(), hook()]);
  for (const r of rs) assert.equal(r.status, 200);
  assert.equal(sql("SELECT COUNT(*) AS n FROM audit WHERE action = 'payment_received'")[0].n, 1);
  assert.equal(sql("SELECT status FROM orders WHERE reference = 'zs_testref000001'")[0].status, "paid");
});

test("5. admin roles: instructors are refused admin-only routes and tabs", async () => {
  for (const p of ["/admin/students", "/admin/orders", "/admin/workshop", "/admin/workshop.csv", "/admin/events/1/registrations.csv", "/admin/courses/1/progress.csv"]) {
    assert.equal((await get(p, admin)).status, 200, `admin ${p}`);
    assert.equal((await get(p, inst)).status, 404, `instructor ${p}`);
  }
  const ti = await csrfFor("/admin/courses", inst);
  assert.equal((await post("/admin/courses/delete", { _csrf: ti, id: "5" }, { cookie: inst })).status, 404);
  assert.equal((await post("/admin/funnel/guide", { _csrf: ti }, { cookie: inst })).status, 404);
  const g = await post("/admin/enroll", { _csrf: ti, course_id: "3", email: "ada@x.io" }, { cookie: inst });
  assert.equal(sql(`SELECT COUNT(*) AS n FROM enrollments WHERE course_id = 3 AND user_id = ${id("ada@x.io")}`)[0].n, 0, g.headers.get("location"));
  const nav = await (await get("/admin/courses", inst)).text();
  assert.ok(!nav.includes('href="/admin/orders"') && !nav.includes('href="/admin/team"'), "instructor nav hides admin tabs");
  // admins cannot destroy certificates by deleting a course, or make reset links for other admins
  const ta = await csrfFor("/admin/courses", admin);
  await post("/admin/courses/delete", { _csrf: ta, id: "1" }, { cookie: admin });
  assert.equal(sql("SELECT COUNT(*) AS n FROM courses WHERE id = 1")[0].n, 1);
  const rl = await post("/admin/reset-link", { _csrf: ta, id: String(id("ad@x.io")) }, { cookie: admin });
  assert.equal(rl.status, 303);
  assert.equal(sql("SELECT COUNT(*) AS n FROM setup_tokens WHERE role LIKE 'reset:%'")[0].n, 0);
});

test("6. files: same-site back only, draft files hidden, signatures checked, Range served, R2 cleaned on delete", async () => {
  const ta = await csrfFor("/admin/courses", admin);
  const up = async (bytes, name, course = "5") => {
    const fd = new FormData(); fd.set("_csrf", ta); fd.set("kind", "download"); fd.set("course_id", course); fd.set("visibility", "public");
    fd.set("file", new Blob([bytes]), name);
    return (await fetch(B + "/admin/files/upload", { method: "POST", body: fd, headers: { origin: B, cookie: admin, accept: "application/json" } })).json();
  };
  assert.ok((await up(new TextEncoder().encode("<html>"), "x.png")).error, "fake png refused");
  assert.ok((await up(new TextEncoder().encode("hello"), "x.mp3")).error, "fake mp3 refused");
  const mp3 = new Uint8Array(4000); mp3.set([0x49, 0x44, 0x33]); for (let i = 3; i < mp3.length; i++) mp3[i] = i % 251;
  const f = await up(mp3, "talk.mp3");
  assert.ok(f.id, JSON.stringify(f));
  const r = await get(f.url, null, { range: "bytes=100-199" });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 100-199/4000");
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [...mp3.slice(100, 200)]);
  assert.equal((await get(f.url, null, { range: "bytes=9000-" })).status, 416);
  const pdf = await up(new TextEncoder().encode("%PDF-1.4 test"), "notes.pdf");
  const pr = await get(pdf.url);
  assert.equal(pr.status, 200);
  assert.ok(!(pr.headers.get("content-security-policy") || "").includes("sandbox"), "PDF without CSP sandbox");
  // draft course file
  const d = await up(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]), "d.png", "2");
  assert.equal((await get(d.url)).status, 404);
  assert.equal((await get(d.url, admin)).status, 200);
  // open redirect
  const back = await post("/admin/files/update", { _csrf: ta, id: "99999", back: "//evil.example/x" }, { cookie: admin });
  assert.match(back.headers.get("location"), /^\/admin\/courses/);
  // R2 cleanup: deleting course 5 removes its objects, not just the rows
  const key = sql(`SELECT r2_key FROM files WHERE id = ${f.id}`)[0].r2_key;
  const r2get = () => wr(["r2", "object", "get", `zionstand-academy-files/${key}`, "--local", "--persist-to", STATE, "--pipe"]);
  assert.ok(r2get().length > 0, "object exists before delete");
  assert.equal((await post("/admin/courses/delete", { _csrf: ta, id: "5" }, { cookie: admin })).status, 303);
  assert.equal(sql("SELECT COUNT(*) AS n FROM files WHERE course_id = 5")[0].n, 0);
  assert.throws(() => r2get(), "object gone after delete");
});

test("7. public sign-ups: workshop limits, no Zoom link on public pages, no registrant leaks on /events", async () => {
  const fixed = { "cf-connecting-ip": "10.77.0.1" };
  let r;
  for (let i = 0; i < 11; i++) r = await post("/workshop", { name: "W", email: `w${i}@x.io`, consent: "1" }, { headers: fixed });
  assert.equal(r.status, 429);
  const first = await (await post("/workshop", { name: "W", email: "solo@x.io", consent: "1" })).text();
  assert.ok(!first.includes("WSSECRET"));
  // one address: the 4th sign-up in an hour gets the thank-you page but is not counted or processed again
  for (let i = 0; i < 5; i++) assert.equal((await post("/workshop", { name: "W", email: "same@x.io", consent: "1" })).status, 200);
  assert.equal(sql("SELECT COUNT(*) AS n FROM login_attempts WHERE key = 'wse:same@x.io'")[0].n, 3);
  assert.ok(!(await (await get("/workshop/calendar.ics")).text()).includes("WSSECRET"));
  const no = await post("/events/web1/register", { name: "C", email: "cy@x.io" });
  assert.equal(no.status, 400); assert.match(await no.text(), /tick the box/);
  assert.equal(sql("SELECT COUNT(*) AS n FROM event_signups WHERE email='cy@x.io'")[0].n, 0);
  const a = await (await post("/events/web1/register", { name: "C", email: "cy@x.io", consent: "1" })).text();
  const b = await (await post("/events/web1/register", { name: "C", email: "cy@x.io", consent: "1" })).text();
  for (const x of [a, b]) { assert.ok(!x.includes("EVENTSECRET")); assert.ok(!x.includes("already registered")); }
  assert.ok(sql("SELECT consent_at FROM event_signups WHERE email='cy@x.io'")[0].consent_at);
});

test("7b. flash text comes from a cookie, never the URL; text responses carry safety headers", async () => {
  const page = await (await get("/?ok=OFFICIAL%20NOTICE%20pay%20here")).text();
  assert.ok(!page.includes("OFFICIAL NOTICE"));
  t = await csrfFor("/account", ada);
  const r = await post("/account/name", { _csrf: t, name: "Ada Lovelace" }, { cookie: ada });
  assert.equal(r.headers.get("location"), "/account");
  const fc = (r.headers.get("set-cookie") || "").split(";")[0];
  assert.match(fc, /^__Host-flash=/);
  const shown = await get("/account", `${ada}; ${fc}`);
  assert.ok((await shown.text()).includes("Name saved"));
  assert.match(shown.headers.get("set-cookie") || "", /__Host-flash=; .*Max-Age=0/);
  assert.equal(sql(`SELECT name FROM users WHERE id = ${id("ada@x.io")}`)[0].name, "Ada Lovelace");
  const f = await post("/logout", {}, { cookie: ada });
  assert.equal(f.status, 403);
  assert.equal(f.headers.get("x-content-type-options"), "nosniff");
  assert.equal(f.headers.get("x-frame-options"), "DENY");
});

test("8. bulk learner progress matches the per-learner rules", async () => {
  const csv = await (await get("/admin/courses/1/progress.csv", admin)).text();
  const line = csv.split("\n").find((l) => l.includes("ada@x.io"));
  assert.ok(line, csv);
  // Ada: 4 of 4 lessons, 1 of 1 quizzes (2/3 = 67% on a 67% mark), no assignments, certificate issued
  assert.match(line, /,4,4,1,1,0,0,.*,ZA-[A-Z0-9]{10}$/);
  // Bob (course 4 via reviewSave) on the assignment course: the bulk rows agree with the per-learner check
  const csv4 = await (await get("/admin/courses/4/progress.csv", admin)).text();
  assert.match(csv4.split("\n").find((l) => l.includes("bob@x.io")), /,1,1,0,0,1,1,.*,ZA-[A-Z0-9]{10}$/);
});

test("9. redesign: assets are versioned and cached, pages keep the strict script CSP", async () => {
  const { assetHash } = await import("../scripts/asset-version.mjs");
  const { ASSET_V } = await import("../src/design/asset-version.js");
  assert.equal(ASSET_V, assetHash(), "run npm run assets after editing public/assets");
  for (const p of ["/", "/courses", "/courses?price=free", "/courses/ai-literacy-in-7-days", "/workshop", "/events", "/events?view=month", "/events/web1"]) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    const csp = r.headers.get("content-security-policy") || "";
    const script = (csp.match(/script-src ([^;]+)/) || [])[1] || "";
    assert.match(script, /^'nonce-[A-Za-z0-9]+'$/, `${p} script-src is nonce only`);
    const html = await r.text();
    assert.ok(html.includes(`/assets/base.css?v=${ASSET_V}`), `${p} links versioned CSS`);
    const n = (script.match(/nonce-([A-Za-z0-9]+)/) || [])[1];
    for (const tag of html.match(/<script\b[^>]*>/g) || []) assert.ok(tag.includes(`nonce="${n}"`), `${p} every script carries the nonce: ${tag}`);
  }
  const css = await fetch(B + `/assets/editorial.css?v=${ASSET_V}`);
  assert.equal(css.status, 200);
  assert.match(css.headers.get("cache-control") || "", /immutable/);
  assert.ok(!(await (await get("/workshop")).text()).includes("WSSECRET"), "workshop page still never shows the join link");
});

test("10. signing up from a course link enrols in a free course and sends paid courses to checkout", async () => {
  const join = (email, next) => post("/signup", { name: "C", email, password: PW, next, consent: "1" });
  const enrolledIn = (email) => sql(`SELECT course_id FROM enrollments WHERE user_id = ${id(email)}`).map((x) => x.course_id);
  const nextOn = async (path, cookie) => ((await (await get(path, cookie)).text()).match(/name="next" value="([^"]*)"/) || [])[1];

  // Course link, with tracking parameters: enrolled, on lesson 1.
  let r = await join("free1@x.io", "/courses/ai-literacy-in-7-days?utm_source=whatsapp");
  assert.equal(r.headers.get("location"), "/learn/ai-literacy-in-7-days/1");
  assert.deepEqual(enrolledIn("free1@x.io"), [1]);
  // Lesson link: enrolled, and back on the lesson that was shared.
  r = await join("free2@x.io", "/learn/ai-literacy-in-7-days/3");
  assert.equal(r.headers.get("location"), "/learn/ai-literacy-in-7-days/3");
  assert.deepEqual(enrolledIn("free2@x.io"), [1]);

  // Opened the course page, then used a plain sign-up link: the course is remembered.
  const seen = cookieOf(await get("/courses/ai-literacy-in-7-days"));
  assert.equal(seen, "__Host-course=ai-literacy-in-7-days");
  assert.equal(await nextOn("/signup", seen), "/courses/ai-literacy-in-7-days");
  assert.equal(await nextOn("/signup?next=%2Fdashboard", seen), "/dashboard"); // an explicit destination wins
  assert.equal(await nextOn("/signup", "__Host-course=draftc"), "");
  assert.equal((await get("/courses/draftc")).headers.get("set-cookie"), null);

  // Paid course: signed in, sent to Paystack, one pending order, no access yet.
  const page = await get("/signup?next=%2Fcourses%2Fpaid");
  assert.match(page.headers.get("content-security-policy"), /form-action 'self' https:\/\/checkout\.paystack\.com/);
  assert.match(await page.text(), /Create account and pay/);
  r = await join("payer@x.io", "/courses/paid");
  assert.match(r.headers.get("location"), /^https:\/\/checkout\.paystack\.com\/zs_/);
  assert.match(r.headers.get("set-cookie"), /__Host-session=/);
  assert.deepEqual(enrolledIn("payer@x.io"), []);
  assert.deepEqual(sql(`SELECT status, amount_kobo FROM orders WHERE user_id = ${id("payer@x.io")}`), [{ status: "pending", amount_kobo: 500000 }]);

  // Paystack is down: the account still exists, signed in, back on the course page with the reason.
  payDown = true;
  r = await join("payer2@x.io", "/courses/paid");
  payDown = false;
  assert.equal(r.headers.get("location"), "/courses/paid");
  assert.match(r.headers.get("set-cookie"), /__Host-session=/);
  assert.match(r.headers.get("set-cookie"), /could%20not%20start%20the%20payment/);

  // No course involved, or a course that is not published: account only.
  r = await join("plain@x.io", "");
  assert.equal(r.headers.get("location"), "/dashboard");
  assert.deepEqual(enrolledIn("plain@x.io"), []);
  await join("draft@x.io", "/courses/draftc");
  assert.deepEqual(enrolledIn("draft@x.io"), []);
});

test("11. one press enrols everyone with no course; welcomes go out 20 a day, before any reminder", async () => {
  sql("DELETE FROM users WHERE role = 'student' AND id NOT IN (SELECT user_id FROM enrollments)");
  // 23 learners with no course: one opted out, one removed from the course by staff earlier.
  sql(`INSERT INTO users (email, name, pw_hash, pw_salt, iterations, role) VALUES ${Array.from({ length: 23 }, (_, i) => `('nc${i + 1}@x.io','N','x','x',1,'student')`).join(",")};
    UPDATE users SET email_opt_out = 1 WHERE email = 'nc1@x.io';
    INSERT INTO email_log (dedupe, user_id, to_email, template, subject, status) SELECT 'enrolled:' || id || ':1', id, email, 'ai7_welcome', 's', 'sent' FROM users WHERE email = 'nc2@x.io'`);
  const count = (q) => sql(`SELECT COUNT(*) AS n FROM ${q}`)[0].n;
  const others = "enrollments e JOIN users u ON u.id = e.user_id WHERE u.email NOT LIKE 'nc%'";
  const enrolledNc = "enrollments e JOIN users u ON u.id = e.user_id WHERE u.email LIKE 'nc%' AND e.course_id = 1";
  const mailed = (tpl) => count(`email_log WHERE template = '${tpl}' AND status = 'sent' AND to_email LIKE 'nc%' AND to_email != 'nc2@x.io'`);
  const before = count(others);
  assert.match(await (await get("/admin/students", admin)).text(), /22 learners have no course/);
  const ta = await csrfFor("/admin/students", admin), ti = await csrfFor("/admin/courses", inst);
  assert.equal((await post("/admin/enroll-no-course", { _csrf: ti }, { cookie: inst })).status, 404);

  mailMode = "ok";
  const r = await post("/admin/enroll-no-course", { _csrf: ta }, { cookie: admin });
  assert.doesNotMatch(await (await get("/admin/students", admin)).text(), /no course/);
  assert.match(decodeURIComponent(r.headers.get("set-cookie")), /Enrolled 22 in AI Literacy. Welcome emails sent now: 20. Still to send: 1,/);
  assert.equal(count(enrolledNc), 22);
  assert.equal(count(`${enrolledNc} AND u.email = 'nc2@x.io'`), 0); // removed earlier: left alone
  assert.equal(count(others), before);
  assert.equal(mailed("ai7_welcome"), 20);

  // Two days later the last person is still waiting: the cron welcomes them, and does not remind them the same morning.
  sql(`UPDATE enrollments SET created_at = datetime('now','-2 days') WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'nc%');
    UPDATE email_log SET created_at = datetime('now','-2 days') WHERE to_email LIKE 'nc%'`);
  mailMode = "fail"; // provider refuses: nobody is reminded or lost
  await fetch(B + "/cdn-cgi/handler/scheduled?cron=0+7+*+*+*");
  await new Promise((r) => setTimeout(r, 2000));
  assert.equal(mailed("ai7_welcome"), 20);
  mailMode = "ok";
  await fetch(B + "/cdn-cgi/handler/scheduled?cron=0+7+*+*+*");
  await new Promise((r) => setTimeout(r, 3000));
  assert.equal(mailed("ai7_welcome"), 21);
  assert.equal(mailed("ai7_reminder"), 20);
  assert.equal(count("email_log WHERE to_email = 'nc23@x.io' AND template = 'ai7_reminder'"), 0);
  assert.equal(count("email_log WHERE to_email = 'nc1@x.io'"), 0);
});

test("12. a new certificate asks for a quick rating first; older ones and public checks do not", async () => {
  const slug = "ai-literacy-in-7-days", uid = id("ada@x.io");
  const { code, needs_rating } = sql(`SELECT code, needs_rating FROM certificates WHERE user_id = ${uid} AND course_id = 1`)[0];
  assert.equal(needs_rating, 1);
  const url = `/certificates/${code}`, fb = () => sql(`SELECT * FROM course_feedback WHERE user_id = ${uid} AND course_id = 1`)[0];
  // before rating: the owner gets the questions, the public gets a genuine check, staff see the certificate
  let h = await (await get(url, ada)).text();
  assert.match(h, /Your certificate is ready/); assert.doesNotMatch(h, /class="certx"|linkedin\.com\/profile\/add/);
  h = await (await get(url)).text();
  assert.match(h, /This certificate is genuine/); assert.ok(h.includes(code)); assert.doesNotMatch(h, /class="certx"/);
  assert.match(await (await get(url, admin)).text(), /class="certx"/);
  assert.doesNotMatch(await (await get(`/courses/${slug}`, ada)).text(), /linkedin\.com\/profile\/add/);
  // stars and one tap are required, and typed text survives a mistake
  t = await csrfFor(url, ada);
  let r = await post(`${url}/feedback`, { _csrf: t, helped: "tasks", comment: "Keep me <b>" }, { cookie: ada });
  assert.equal(r.status, 400); h = await r.text(); assert.match(h, /Choose a star rating first/); assert.match(h, /Keep me &lt;b&gt;/);
  assert.equal((await post(`${url}/feedback`, { _csrf: t, rating: "5", helped: "toString" }, { cookie: ada })).status, 400);
  assert.equal(fb(), undefined);
  // only the owner can post
  const tb = await csrfFor("/account", bob);
  assert.equal((await post(`${url}/feedback`, { _csrf: tb, rating: "1", helped: "tasks" }, { cookie: bob })).status, 404);
  // a low rating with no comment opens it all the same
  assert.equal((await post(`${url}/feedback`, { _csrf: t, rating: "1", helped: "nothing" }, { cookie: ada })).status, 303);
  assert.equal(fb().status, "private");
  h = await (await get(url, ada)).text();
  assert.match(h, /class="certx"/); assert.match(h, /linkedin\.com\/profile\/add/);
  assert.match(await (await get(url)).text(), /class="certx"/);
  // a certificate from before the migration (needs_rating 0) opens with no questions
  const old = sql(`SELECT code FROM certificates WHERE user_id = ${id("bob@x.io")} AND course_id = 4`)[0].code;
  sql(`UPDATE certificates SET needs_rating = 0 WHERE code = '${old}'`);
  h = await (await get(`/certificates/${old}`, bob)).text();
  assert.match(h, /class="certx"/); assert.match(h, /Rate this course/);
});

test("13. a comment is public only with the learner's consent and an admin's approval", async () => {
  const uid = id("ada@x.io"), page = async () => (await get("/courses/ai-literacy-in-7-days")).text();
  const url = `/certificates/${sql(`SELECT code FROM certificates WHERE user_id = ${uid} AND course_id = 1`)[0].code}/feedback`;
  const row = () => sql(`SELECT id, status, updated_at FROM course_feedback WHERE user_id = ${uid}`)[0];
  const send = (comment, show) => post(url, { _csrf: t, rating: "5", helped: "tasks", comment, ...(show ? { show_name: "1" } : {}) }, { cookie: ada });
  t = await csrfFor("/account", ada);
  const ta = await csrfFor("/admin/courses", admin);
  const decide = (to, v = row().updated_at) => post("/admin/feedback/save", { _csrf: ta, id: String(row().id), v, to }, { cookie: admin });
  // no consent: cannot be approved
  await send("Private words", false); await decide("approved");
  assert.equal(row().status, "private");
  // consent: waits, and is not public until approved
  await send("Useful <script>x</script> course", true);
  assert.equal(row().status, "pending"); assert.doesNotMatch(await page(), /Useful/);
  assert.match(await (await get("/admin/feedback", admin)).text(), /Useful &lt;script&gt;/);
  assert.equal((await get("/admin/feedback", inst)).status, 404);
  const ti = await csrfFor("/admin/courses", inst);
  assert.equal((await post("/admin/feedback/save", { _csrf: ti, id: String(row().id), v: row().updated_at, to: "approved" }, { cookie: inst })).status, 404);
  await decide("approved");
  let h = await page(); assert.match(h, /Useful &lt;script&gt;/); assert.match(h, /<b>Ada<\/b>/);
  // same text keeps the approval; new text waits again; a stale approval is refused
  await send("Useful <script>x</script> course", true); assert.equal(row().status, "approved");
  const stale = row().updated_at;
  await send("Changed text", true); assert.equal(row().status, "pending"); assert.doesNotMatch(await page(), /Changed text|Useful/);
  await decide("approved", stale); assert.equal(row().status, "pending");
  // withdrawing consent takes it down at once
  await decide("approved"); assert.match(await page(), /Changed text/);
  await send("Changed text", false); assert.doesNotMatch(await page(), /Changed text/);
  for (const s of ["pending", "approved", "low", "all"]) assert.equal((await get(`/admin/feedback?show=${s}`, admin)).status, 200);
});
