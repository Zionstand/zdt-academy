// Free workshop on the academy site: public page + form (/workshop), calendar invite, admin list and CSV.
// One event at a time. To run the next workshop, change EVENT and deploy.
// Registrations live in the academy D1 (table workshop_registrations). The table is created on first use,
// so the page works even before migration 0008 is applied by hand.
import { esc } from "../shared/html.js";
import * as A from "../shared/auth.js";
import { render } from "./ui.js";
import { sendTemplate, siteUrl } from "./mail.js";

export const EVENT = {
  id: "ai-workshop-2027-01",
  title: "Get Real Work Done with AI: the STAND Method",
  // 11:00 to 12:30 Lagos time (WAT, UTC+1)
  start: "20270116T100000Z",
  end: "20270116T113000Z",
  when: "Saturday 16 January 2027, 11:00 to 12:30 WAT",
  where: "Online (Zoom)",
  closesAt: "2027-01-16T11:30:00Z",
};

export const ROLES = ["Employee", "Manager or team lead", "Business owner", "Student or graduate", "Civil servant", "Other"];

const clean = (v, n) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, n);
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const isClosed = () => Date.now() > Date.parse(EVENT.closesAt);

// The Zoom link is only shown when WORKSHOP_JOIN_URL is set (Cloudflare variable or secret). Must be https.
export const joinUrl = (env) => (/^https:\/\/[^\s"'<>]+$/.test(String(env.WORKSHOP_JOIN_URL || "")) ? env.WORKSHOP_JOIN_URL : "");

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS workshop_registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event TEXT NOT NULL,
    email TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT '',
    task TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT '',
    consent_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (event, email))`,
  "CREATE INDEX IF NOT EXISTS idx_workshop_reg_event ON workshop_registrations(event, created_at)",
];
let ready = false;
async function ensureTable(env) {
  if (ready) return;
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  ready = true;
}

// ---------- public page ----------
const LEARN = [
  ["Understand AI", "What AI really is, in plain language, and the free tools already on your phone."],
  ["Prompt with STAND", "Situation, Task, Audience, Needs, Deliverable. Get usable answers the first time."],
  ["Use it live", "Write a STAND prompt for a real task from your own week, during the session."],
  ["Know when not to trust it", "Five trust rules, and what you must never paste into a public AI tool."],
  ["Ten everyday tasks", "Emails, summaries, Excel formulas, minutes, reports and more, shown live."],
  ["Your next 7 days", "Leave with a plan and free access to our course, AI Literacy in 7 Days."],
];
const STAND = [["S", "Situation", "Where you are and what is going on"], ["T", "Task", "Exactly what you want done"], ["A", "Audience", "Who the result is for"], ["N", "Needs", "Tone, length, facts it must use"], ["D", "Deliverable", "The format you want back"]];

const WS_CSS = `<style>.wshero .lhero-card{gap:12px}.wsform .card{padding:26px}.wsform small{font-weight:400;color:var(--muted)}.wscheck{display:flex;gap:10px;align-items:flex-start;font-weight:400;font-size:.9rem}.wscheck input{margin-top:5px;flex:none}.wshp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}.wsdone{max-width:640px;margin:0 auto;text-align:center}.wsdone .row{justify-content:center;margin-top:20px}@media(max-width:860px){.wsform>div:last-child{order:-1}}</style>`;

const srcOf = (url) => clean(url.searchParams.get("src"), 60).replace(/[^a-z0-9_-]/gi, "").toLowerCase();

function formHtml(vals = {}, err = "", src = "") {
  const v = (k) => esc(vals[k] || "");
  return `<form method="post" action="/workshop" class="card" novalidate>
${err ? `<div class="flash err" role="alert">${esc(err)}</div>` : ""}
<h2 style="font-size:1.6rem">Save your free seat</h2>
<p class="muted small" style="margin-top:6px">${esc(EVENT.when)}, online on Zoom. Takes 30 seconds.</p>
<input type="hidden" name="src" value="${esc(src)}">
<div class="wshp" aria-hidden="true"><label for="ws-web">Leave this empty</label><input id="ws-web" type="text" name="website" tabindex="-1" autocomplete="off"></div>
<label for="ws-name">First name</label><input id="ws-name" type="text" name="name" value="${v("name")}" autocomplete="given-name" required maxlength="120">
<label for="ws-email">Email</label><input id="ws-email" type="email" name="email" value="${v("email")}" autocomplete="email" required maxlength="200">
<label for="ws-phone">WhatsApp number <small>(optional, for reminders)</small></label><input id="ws-phone" type="text" name="phone" value="${v("phone")}" inputmode="tel" autocomplete="tel" placeholder="+234 803 000 0000" maxlength="30">
<label for="ws-role">Your role</label><select id="ws-role" name="role"><option value="">Choose one</option>${ROLES.map((r) => `<option${vals.role === r ? " selected" : ""}>${esc(r)}</option>`).join("")}</select>
<label for="ws-task">One task you would like AI to help with <small>(optional)</small></label><textarea id="ws-task" name="task" maxlength="500" style="min-height:80px" placeholder="For example: writing weekly reports for my manager">${v("task")}</textarea>
<label class="wscheck"><input type="checkbox" name="consent" value="1"${vals.consent ? " checked" : ""} required> <span>Email me the joining link, reminders and the replay, plus a short series about the free AI course. I can unsubscribe at any time. See the <a href="/privacy">privacy notice</a>.</span></label>
<p style="margin-top:18px"><button class="btn" type="submit" style="width:100%;justify-content:center">Save my free seat</button></p>
</form>`;
}

function page(ctx, inner, status = 200) {
  return render({
    ...ctx, status,
    title: "Free AI workshop, Sat 16 Jan | Zionstand Academy",
    desc: "Get real work done with AI: the STAND method. A free 90 minute live workshop on Zoom, Saturday 16 January 2027, 11:00 WAT.",
    body: WS_CSS + inner,
  });
}

export function workshopPage(env, ctx, url, vals = {}, err = "", status = 200) {
  const src = vals.src ?? srcOf(url);
  const closed = isClosed();
  const hero = `<section class="hero lhero wshero"><div class="wrap lhero-grid"><div>
<span class="eyebrow" style="color:var(--red-hi)">Free live workshop &middot; Zionstand Academy</span>
<h1>Your AI answers are boring. Let's fix that.</h1>
<p>Get real work done with AI: the STAND method. A free 90 minute live workshop for professionals, business owners and graduates. No coding, no paid tools.</p>
<p style="margin-top:14px;color:#fff"><b>${esc(EVENT.when)}</b><br>Online on Zoom &middot; with David and Tobi</p>
<p style="margin-top:24px">${closed ? `<a class="btn" href="/courses/ai-literacy-in-7-days">Start the free course</a>` : `<a class="btn" href="#register">Save my free seat</a>`}</p>
</div><div class="lhero-card" aria-hidden="true"><span class="mono" style="color:var(--red-hi)">Same tool, better prompt</span>
<div class="chat you">Write an email to my boss about the report.</div><div class="chat ai dim">Dear Sir, I hope this email finds you well. I am writing to inform you about the report...</div>
<div class="chat you"><b>S</b> Report is 2 days late. <b>T</b> Ask for Friday. <b>A</b> My manager. <b>N</b> Short, own it. <b>D</b> 4 lines.</div><div class="chat ai">Hi Kemi, the Q4 report will be late because the sales figures arrived on Tuesday. Can I send it by Friday at noon? I will share a summary tomorrow so you are not waiting blind.</div>
</div></div></section>`;
  const learn = `<section class="section"><div class="wrap"><span class="eyebrow">In 90 minutes</span><h2 style="margin:10px 0 8px">Stop getting bland answers from AI</h2><p class="muted" style="max-width:64ch;margin-bottom:24px">AI tools are free and already on your phone, but most people get generic answers and give up. We will show you the STAND method: five letters that turn a lazy request into a result you can actually use.</p><div class="grid g3">${LEARN.map(([h, p], i) => `<div class="card"><span class="lnum">${i + 1}</span><h3>${esc(h)}</h3><p class="muted" style="margin-top:6px">${esc(p)}</p></div>`).join("")}</div></div></section>`;
  const stand = `<section class="section dark"><div class="wrap split"><div><span class="eyebrow" style="color:var(--red-hi)">The STAND method</span><h2 style="margin:10px 0 12px">Five letters. Better answers.</h2><p style="color:#c3c7d4;max-width:46ch">Works with ChatGPT, Claude, Gemini and Meta AI. You will write your first STAND prompt for a real task during the session.</p></div><ul class="lstand-list">${STAND.map(([l, h, p]) => `<li><span class="lletter">${l}</span><div><b>${h}</b><span>${p}</span></div></li>`).join("")}</ul></div></section>`;
  const reg = closed
    ? `<section class="section" id="register"><div class="wrap wsdone"><h2>Registration has closed</h2><p class="muted" style="margin-top:10px">Missed it? The free course AI Literacy in 7 Days teaches the same method, one short lesson a day.</p><div class="row"><a class="btn" href="/courses/ai-literacy-in-7-days">Start the free course</a></div></div></section>`
    : `<section class="section alt" id="register"><div class="wrap split wsform"><div>
<span class="eyebrow">Free registration</span><h2 style="margin:10px 0 12px">Who it is for</h2>
<ul class="ticks"><li>Employees, managers and civil servants who write, report and plan every week</li><li>Business owners who want to do more with a small team</li><li>Students and graduates getting ready for work</li></ul>
<h3 style="margin:22px 0 6px">What to bring</h3><p class="muted">One real task from your week, and a free AI assistant on your phone or laptop: ChatGPT, Claude, Gemini or Meta AI.</p>
<h3 style="margin:22px 0 6px">Your hosts</h3><p class="muted">David leads Zionstand, a digital transformation company serving organisations on four continents. Co-hosted by Tobi.</p>
<h3 style="margin:22px 0 6px">After the workshop</h3><p class="muted">Enrol free in AI Literacy in 7 Days. Finish it by 24 January and get the AI Starter Guide free.</p>
</div><div>${formHtml(vals, err, src)}</div></div></section>`;
  return page(ctx, hero + learn + stand + reg, status);
}

// The thank-you page never shows the Zoom link: anyone can submit any address, so the link goes only to the inbox.
function thanksPage(env, ctx, name) {
  const join = joinUrl(env);
  return page(ctx, `<section class="section"><div class="wrap wsdone"><span class="eyebrow">You are in</span><h1 style="margin-top:10px">See you on Saturday 16 January, ${esc(name)}.</h1>
<p class="muted" style="margin-top:14px">${esc(EVENT.when)}, online on Zoom. Add it to your calendar now so you get a reminder a day before and an hour before.</p>
<div class="row"><a class="btn" href="/workshop/calendar.ics">Add to my calendar</a></div>
<p class="muted small" style="margin-top:16px">${join ? "Your Zoom joining link is in the confirmation email we just sent. Keep that email." : "We will email your Zoom link before the day."} If it is not in your inbox in a few minutes, check spam or promotions.</p>
<div class="card" style="margin-top:32px;text-align:left"><h3>Want a head start?</h3><p class="muted" style="margin:6px 0 14px">AI Literacy in 7 Days is free. One short lesson a day, and you can start today.</p><a class="btn sec sm" href="/courses/ai-literacy-in-7-days">See the free course</a></div>
</div></section>`);
}

export async function workshopPost(request, env, ctx, url) {
  const f = await request.formData();
  const vals = { name: clean(f.get("name"), 120), email: clean(f.get("email"), 200).toLowerCase(), phone: clean(f.get("phone"), 30), role: ROLES.includes(f.get("role")) ? f.get("role") : "", task: clean(f.get("task"), 500), consent: f.get("consent") === "1", src: clean(f.get("src"), 60).replace(/[^a-z0-9_-]/gi, "").toLowerCase() };
  if (clean(f.get("website"), 10)) return thanksPage(env, ctx, vals.name || "friend"); // honeypot
  if (isClosed()) return workshopPage(env, ctx, url, vals, "", 410);
  // Each sign-up sends two emails and calls the webhook, so cap it per connection.
  const rlKey = `workshop:${A.clientIp(request)}`;
  if (await A.rateLimited(env.DB, rlKey, 10, 3600)) return workshopPage(env, ctx, url, vals, "Too many sign-ups from this connection. Please try again in an hour.", 429);
  await A.recordFailure(env.DB, rlKey);
  const bad = (msg) => workshopPage(env, ctx, url, vals, msg, 400);
  if (!vals.name) return bad("Please enter your first name.");
  if (!emailOk(vals.email)) return bad("Please enter a valid email address.");
  if (vals.phone && !/^\+?[0-9 ()-]{7,30}$/.test(vals.phone)) return bad("Please enter a WhatsApp number with digits only, like +234 803 000 0000, or leave it empty.");
  if (!vals.consent) return bad("Please tick the box so we can send you the joining link and reminders.");
  // The same address can only trigger the emails a few times an hour, whatever connection it comes from.
  const emKey = `wse:${vals.email}`;
  if (await A.rateLimited(env.DB, emKey, 3, 3600)) return thanksPage(env, ctx, vals.name);
  await A.recordFailure(env.DB, emKey);
  await ensureTable(env);
  const at = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO workshop_registrations (event, email, name, phone, role, task, source, consent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(event, email) DO UPDATE SET name=excluded.name,
       phone=CASE WHEN excluded.phone <> '' THEN excluded.phone ELSE workshop_registrations.phone END,
       role=CASE WHEN excluded.role <> '' THEN excluded.role ELSE workshop_registrations.role END,
       task=CASE WHEN excluded.task <> '' THEN excluded.task ELSE workshop_registrations.task END, updated_at=datetime('now')`
  ).bind(EVENT.id, vals.email, vals.name, vals.phone, vals.role, vals.task, vals.src, at).run();
  // Optional: forward to an automation (for example Make or a Google Sheet) that sends confirmation and reminder emails.
  if (env.LEAD_WEBHOOK) {
    const rec = { kind: "workshop", event: EVENT.id, email: vals.email, name: vals.name, phone: vals.phone, role: vals.role, task: vals.task, source: vals.src, at };
    ctx.wait(fetch(env.LEAD_WEBHOOK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(rec) }).catch((e) => console.error("workshop webhook", e?.message)));
  }
  ctx.wait(sendWorkshopEmails(env, vals));
  return thanksPage(env, ctx, vals.name);
}

// Confirmation to the registrant and an alert to the team. Uses the academy mail setup (Resend or Cloudflare);
// does nothing while email is not set up. Each is sent once per person (dedupe keys).
async function sendWorkshopEmails(env, vals) {
  const join = joinUrl(env);
  const base = siteUrl(env);
  await sendTemplate(env, "workshop_registered", { id: null, name: vals.name, email: vals.email },
    { event: EVENT.title, when: EVENT.when, join: join ? `Your joining link: ${join}` : "We will email your joining link before the day.", link: `${base}/workshop/calendar.ics` },
    { dedupe: `workshop:${EVENT.id}:${vals.email}` });
  const to = String(env.WORKSHOP_NOTIFY_TO || env.MAIL_REPLY_TO || "").split(",").map((s) => s.trim()).filter((s) => emailOk(s));
  if (!to.length) return;
  const total = (await env.DB.prepare("SELECT COUNT(*) AS n FROM workshop_registrations WHERE event = ?").bind(EVENT.id).first())?.n || 0;
  for (const addr of to) {
    await sendTemplate(env, "workshop_admin_alert", { id: null, name: "Zionstand team", email: addr },
      { event: EVENT.title, reg_name: vals.name, reg_email: vals.email, phone: vals.phone || "not given", role: vals.role || "not given", task: vals.task || "not given", source: vals.src || "direct", total, link: `${base}/admin/workshop` },
      { dedupe: `workshop-alert:${EVENT.id}:${vals.email}:${addr}` });
  }
}

// ---------- calendar ----------
const icsText = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (line) => {
  const out = []; let cur = "";
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > 74) { out.push(cur); cur = " " + ch; } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n");
};

export function workshopCalendar(env) {
  const join = joinUrl(env);
  // Public file (no sign-up needed), so it never carries the Zoom link: that is in the confirmation email.
  const desc = `Free live workshop from Zionstand Academy, with David and Tobi.\n\n${join ? "Your Zoom joining link is in your confirmation email." : "We will send your joining link before the day."}\n\nBring one real task from your week, and have a free AI assistant (ChatGPT, Claude, Gemini or Meta AI) open on your phone or laptop.\n\nAfter the workshop: the free course AI Literacy in 7 Days at academy.zionstand.com`;
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Zionstand Academy//Workshop//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${EVENT.id}@zionstand.com`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "")}`,
    `DTSTART:${EVENT.start}`, `DTEND:${EVENT.end}`,
    `SUMMARY:${icsText(EVENT.title + " (free workshop)")}`,
    `DESCRIPTION:${icsText(desc)}`,
    `LOCATION:${icsText(EVENT.where)}`,
    `URL:https://academy.zionstand.com/workshop`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Free AI workshop tomorrow at 11:00", "TRIGGER:-P1D", "END:VALARM",
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Free AI workshop starts in 1 hour", "TRIGGER:-PT1H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ];
  return new Response(lines.map(fold).join("\r\n") + "\r\n", {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="zionstand-ai-workshop.ics"', "cache-control": "no-store" },
  });
}

// ---------- admin ----------
async function rows(env) {
  await ensureTable(env);
  const { results } = await env.DB.prepare("SELECT name, email, phone, role, task, source, created_at FROM workshop_registrations WHERE event = ? ORDER BY created_at DESC").bind(EVENT.id).all();
  return results;
}

export async function workshopAdmin(env, ctx, subnav) {
  const list = await rows(env);
  const count = (key) => { const o = {}; for (const r of list) o[r[key] || "Not given"] = (o[r[key] || "Not given"] || 0) + 1; return Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)}: ${n}`).join(" &middot; "); };
  const body = `<section class="section"><div class="wrap">${subnav(ctx.path)}<div class="row sb"><h1 style="font-size:2rem">Workshop registrations</h1><a class="btn" href="/admin/workshop.csv">Download CSV</a></div>
<p class="muted" style="margin-top:6px">${esc(EVENT.title)} &middot; ${esc(EVENT.when)} &middot; public page <a href="/workshop" target="_blank" rel="noopener">/workshop</a></p>
<div class="grid g3" style="margin:16px 0"><div class="card"><b style="font:600 2rem var(--head);display:block">${list.length}</b>registered</div><div class="card"><b style="font:600 2rem var(--head);display:block">${list.filter((r) => r.phone).length}</b>gave a WhatsApp number</div><div class="card small"><b>Where they came from</b><br>${count("source") || "No registrations yet."}<br><br><b>Roles</b><br>${count("role") || "-"}</div></div>
<table><tr><th>Name</th><th>Email</th><th>WhatsApp</th><th>Role</th><th>Task</th><th>Source</th><th>Registered (UTC)</th></tr>${list.slice(0, 500).map((r) => `<tr><td>${esc(r.name)}</td><td class="mono">${esc(r.email)}</td><td class="mono">${esc(r.phone)}</td><td>${esc(r.role)}</td><td class="small">${esc(r.task)}</td><td class="small">${esc(r.source)}</td><td class="small">${esc(r.created_at)}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">No registrations yet.</td></tr>`}</table>
${list.length > 500 ? `<p class="muted small">Showing the newest 500. The CSV has all ${list.length}.</p>` : ""}</div></section>`;
  return render({ ...ctx, title: "Workshop | Academy", robots: "noindex", body });
}

const csvCell = (v) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && !/^\+[0-9 ()-]+$/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

export async function workshopCsv(env) {
  const list = await rows(env);
  const head = ["first_name", "email", "whatsapp", "role", "task", "source", "registered_utc"];
  const body = list.map((r) => [r.name, r.email, r.phone, r.role, r.task, r.source, r.created_at].map(csvCell).join(","));
  return new Response("\uFEFF" + [head.join(","), ...body].join("\r\n") + "\r\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${EVENT.id}-registrations.csv"`, "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}
