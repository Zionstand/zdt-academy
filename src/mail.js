// Learner emails. One send() for every email, through Cloudflare Email Service (the EMAIL binding) or Resend
// (RESEND_API_KEY). Templates have defaults here and can be edited by admins (email_templates overrides).
// Every send is logged in email_log; a dedupe key makes a repeat of the same event a no-op.
import { esc } from "../shared/html.js";
import { renderMarkdown } from "../shared/markdown.js";
import { randomToken, timingSafeEqual } from "../shared/auth.js";
import { reminderKey, reminderExtras } from "./nudges.js";
import { aiAvailable, aiConfig } from "./ai.js";
import { nudgeLine } from "./aitutor.js";

export const siteUrl = (env) => (env.SITE_URL || "https://academy.zionstand.com").replace(/\/+$/, "");

export function mailMode(env) {
  if (!env.MAIL_FROM) return "off";
  if (env.EMAIL && typeof env.EMAIL.send === "function") return "cloudflare";
  if (env.RESEND_API_KEY) return "resend";
  return "off";
}

// kind: "account" emails always go; "reminder" emails respect the learner's opt-out and carry an unsubscribe link.
export const TEMPLATES = {
  welcome: {
    label: "Welcome", when: "Right after someone creates an account.", kind: "account",
    subject: "Welcome to Zionstand Academy, {{first_name}}",
    cta: "Browse courses",
    body: "Hi {{first_name}},\n\nWelcome to Zionstand Academy. Your account is ready.\n\nStart with **AI Literacy in 7 Days**. It is free, each lesson takes about 10 minutes, and you can go at your own pace.\n\nWe will send you a short reminder when your next lesson is waiting. You can turn reminders off at any time from your account page.",
    vars: ["first_name", "name", "link"],
  },
  enrolled: {
    label: "Enrolled in a course", when: "When a learner enrols in a free course or an admin grants access.", kind: "account",
    subject: "You are in: {{course}}",
    cta: "Start the first lesson",
    body: "Hi {{first_name}},\n\nYou are now enrolled in **{{course}}**. Every lesson is open, so you can start right away.\n\nA good pace is one lesson a day. Each module ends with a short quiz and a task, and you get a certificate when you finish.",
    vars: ["first_name", "name", "course", "link"],
  },
  payment: {
    label: "Payment received", when: "When a course payment is confirmed by Paystack.", kind: "account",
    subject: "Payment received: {{course}}",
    cta: "Start learning",
    body: "Hi {{first_name}},\n\nThank you. We have received your payment of **{{amount}}** for **{{course}}** (reference {{reference}}).\n\nYour access is active now and does not expire.",
    vars: ["first_name", "name", "course", "amount", "reference", "link"],
  },
  next_lesson: {
    label: "Next lesson reminder", when: "Each morning (8:00 Lagos time), to learners who have not studied for about a day. Never more than one a day, never twice for the same lesson.", kind: "reminder",
    subject: "Your next lesson: {{lesson}}",
    cta: "Continue learning",
    body: "Hi {{first_name}},\n\nYour next step in **{{course}}** is **{{lesson}}**. It takes about {{minutes}} minutes. So far you have completed {{done}} of {{total}} lessons.\n\nTen minutes today keeps the habit going.",
    vars: ["first_name", "name", "course", "lesson", "minutes", "done", "total", "percent", "link"],
  },
  comeback: {
    label: "Come back reminder", when: "Each morning, once, to learners who have not studied for 7 days.", kind: "reminder",
    subject: "{{first_name}}, your place in {{course}} is saved",
    cta: "Pick up where you left off",
    body: "Hi {{first_name}},\n\nIt has been a week since you last studied **{{course}}**. Your progress is saved: {{done}} of {{total}} lessons done.\n\nYour next step is **{{lesson}}**. Start with that one lesson. It takes about {{minutes}} minutes.",
    vars: ["first_name", "name", "course", "lesson", "minutes", "done", "total", "percent", "link"],
  },
  assignment_feedback: {
    label: "Assignment reviewed", when: "When an instructor marks an assignment as passed or sends it back.", kind: "account",
    subject: "Your assignment for {{module}}: {{result}}",
    cta: "See the feedback",
    body: "Hi {{first_name}},\n\nYour instructor has reviewed your assignment for **{{module}}** in **{{course}}**.\n\nResult: **{{result}}**\n\n{{feedback}}",
    vars: ["first_name", "name", "course", "module", "result", "feedback", "link"],
  },
  certificate: {
    label: "Course completed", when: "When a learner completes a course and their certificate is issued.", kind: "account",
    subject: "Congratulations, you completed {{course}}",
    cta: "View your certificate",
    body: "Hi {{first_name}},\n\nYou have completed **{{course}}**. Well done.\n\nYour certificate number is **{{code}}**. Anyone can check it at the link below. Log in and answer two quick questions about the course to open it, then press **Add to LinkedIn profile** to put it on your LinkedIn in one click, or print it for your CV.",
    vars: ["first_name", "name", "course", "code", "link"],
  },
  password_reset: {
    label: "Password reset", when: "When someone asks to reset their password.", kind: "account",
    subject: "Reset your Zionstand Academy password",
    cta: "Set a new password",
    body: "Hi {{first_name}},\n\nSomeone asked to reset the password for this account. The link works once and expires in 2 hours.\n\nIf it was not you, ignore this email. Your password stays the same.",
    vars: ["first_name", "name", "link"],
  },
  badge: {
    label: "Badge earned", when: "When a learner earns a badge, or staff give one.", kind: "reminder",
    subject: "New badge: {{badge}}",
    cta: "See your badges",
    body: "Hi {{first_name}},\n\nNew on your Zionstand Academy badge shelf: **{{badge}}**.\n\n{{description}}\n\nKeep going. There are more to collect.",
    vars: ["first_name", "name", "badge", "description", "link"],
  },
  event_registered: {
    label: "Event registration", when: "When someone registers for a free event on /events.", kind: "account",
    subject: "You are registered: {{event}}",
    cta: "Join the session",
    body: "Hi {{first_name}},\n\nYou are registered for **{{event}}**.\n\n**When:** {{when}}\n\n**Where:** {{where}}\n\nThe button below takes you straight to the session at start time. Save this email, and add the event to your calendar from the event page so you get a reminder.\n\nSee you there.",
    vars: ["first_name", "name", "event", "when", "where", "link"],
  },
  workshop_registered: {
    label: "Workshop registration", when: "When someone registers for the free workshop on /workshop.", kind: "account",
    subject: "You are in: {{event}}",
    cta: "Add to my calendar",
    body: "Hi {{first_name}},\n\nYour free seat is saved for **{{event}}**.\n\n**When:** {{when}}\n\n**Where:** Online on Zoom. {{join}}\n\n**Bring:** one real task from your week, and a free AI assistant on your phone or laptop (ChatGPT, Claude, Gemini or Meta AI).\n\nPress the button below to add it to your calendar, with reminders a day before and an hour before.\n\nWant a head start? The free course AI Literacy in 7 Days is open now at academy.zionstand.com.\n\nSee you there,\nDavid and Tobi, Zionstand Academy",
    vars: ["first_name", "name", "event", "when", "join", "link"],
  },
  workshop_admin_alert: {
    label: "New workshop sign-up (to the team)", when: "To the team inbox (WORKSHOP_NOTIFY_TO, else MAIL_REPLY_TO) each time someone registers for the workshop.", kind: "account",
    subject: "New workshop sign-up: {{reg_name}} ({{total}} so far)",
    cta: "Open the list",
    body: "New registration for **{{event}}**.\n\n**Name:** {{reg_name}}\n\n**Email:** {{reg_email}}\n\n**WhatsApp:** {{phone}}\n\n**Role:** {{role}}\n\n**Task:** {{task}}\n\n**Came from:** {{source}}\n\nTotal registered so far: **{{total}}**.",
    vars: ["event", "reg_name", "reg_email", "phone", "role", "task", "source", "total", "link"],
  },
  // AI Literacy in 7 Days nudge sequence (see nudges.js). These replace the generic enrolled, next lesson and
  // course completed emails for that one course only.
  ai7_welcome: {
    label: "AI Literacy: welcome and 7-day plan", when: "When someone enrols in AI Literacy in 7 Days. Sent instead of the generic enrolled email.", kind: "account",
    subject: "Your 7-day plan: {{course}}",
    cta: "Start Day 1",
    body: "Hi {{first_name}},\n\nYou are in. **{{course}}** takes about 10 minutes a day. Here is your plan:\n\n{{plan}}\n\nEach day ends with a short quiz and a small task you do with a real AI assistant. Do one day at a time. If you miss a day, pick up the next morning.\n\n{{deadline_line}}\n\nThe course is free to join until {{free_until}}. Start Day 1 now while it is fresh.",
    vars: ["first_name", "name", "course", "plan", "total", "finish_by", "free_until", "deadline_line", "link"],
  },
  ai7_reminder: {
    label: "AI Literacy: reminder after a day away", when: "8:00 Lagos time, to AI Literacy learners who have not studied for about a day. Max one a day, never twice for the same lesson. Sent instead of the generic next lesson reminder.", kind: "reminder",
    subject: "Day {{day}} is waiting: {{lesson}}",
    cta: "Continue the course",
    body: "Hi {{first_name}},\n\nYou have done {{done}} of {{total}} days of **{{course}}**. Next up is **Day {{day}}: {{lesson}}**. It takes about {{minutes}} minutes.\n\n{{deadline_line}}\n\nOne lesson today keeps you on track.",
    vars: ["first_name", "name", "course", "day", "lesson", "minutes", "done", "total", "percent", "deadline_line", "link"],
  },
  ai7_midway: {
    label: "AI Literacy: midway (3 of 7 done)", when: "Right after an AI Literacy learner completes their 3rd lesson. Once per learner.", kind: "reminder",
    subject: "{{done}} of {{total}} done, {{first_name}}. Keep going",
    cta: "Start the next day",
    body: "Hi {{first_name}},\n\nYou have finished **{{done}} of {{total}} days** of {{course}}. The groundwork is done. From here on you put AI to work on your own tasks.\n\nNext up: **{{lesson}}**. {{left}} days to go.\n\n{{deadline_line}}",
    vars: ["first_name", "name", "course", "done", "total", "left", "lesson", "deadline_line", "link"],
  },
  ai7_finish_by: {
    label: "AI Literacy: finish-by reminder", when: "Once, at 8:00 Lagos time in the days before the finish-by date (from 20 to 24 January 2027), to everyone enrolled who has not finished.", kind: "reminder",
    subject: "{{first_name}}, finish by {{finish_by}} for your free guide",
    cta: "Continue the course",
    body: "Hi {{first_name}},\n\nA quick heads-up: learners who finish **{{course}}** by **{{finish_by}}** get the **AI Starter Guide for Working Professionals** (PDF) free, along with their certificate.\n\nYou have done {{done}} of {{total}} days. What is left: {{todo}}. At about 10 minutes a day you can still make it.\n\nYour progress is saved, so pick up exactly where you stopped.",
    vars: ["first_name", "name", "course", "done", "total", "left", "todo", "finish_by", "free_until", "link"],
  },
  ai7_complete: {
    label: "AI Literacy: completed", when: "When an AI Literacy learner earns the certificate. Sent instead of the generic course completed email.", kind: "account",
    subject: "You did it: {{course}} complete",
    cta: "View your certificate",
    body: "Hi {{first_name}},\n\nYou have completed **{{course}}**. Well done.\n\nYour certificate number is **{{code}}**. Open it with the button below, answer two quick questions about the course, then press **Add to LinkedIn profile** to show it on your LinkedIn in one click. A short post about what you learned, tagging Zionstand Academy, helps others find the course too.\n\n{{guide}}\n\n**What next?** You now know what AI is good at and how to ask it well. **{{next_course}}** is the next step: short lessons on using AI for your real work, from emails and reports to spreadsheets and research. [See {{next_course}}]({{next_link}})",
    vars: ["first_name", "name", "course", "code", "guide", "next_course", "next_link", "link"],
  },
  announcement: {
    label: "Message to learners", when: "Sent by an admin from the Emails page. The subject and text are written each time.", kind: "reminder",
    subject: "{{subject}}", cta: "", body: "{{message}}", vars: ["first_name", "name", "course"], fixed: true,
  },
};

// Text that goes into Markdown must not be able to add links or formatting.
const plain = (v) => String(v ?? "").replace(/[\[\]()<>*_`#|\\]/g, "").replace(/\s+/g, " ").trim();
export const fill = (s, vars, raw = new Set()) => String(s || "").replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k) => (k in vars ? (raw.has(k) ? String(vars[k] ?? "") : plain(vars[k])) : ""));
export const firstName = (name, email) => plain(String(name || "").split(/\s+/)[0] || String(email || "").split("@")[0]);

export async function loadTemplate(env, key) {
  const d = TEMPLATES[key];
  if (!d) return null;
  const row = await env.DB.prepare("SELECT * FROM email_templates WHERE key = ?").bind(key).first().catch(() => null);
  return row ? { ...d, subject: row.subject, body: row.body_md, cta: row.cta, enabled: !!row.enabled, edited: row.updated_at } : { ...d, enabled: true, edited: "" };
}

// Email shell in the academy brand: warm paper, ink header with the red edge, square red button.
// No remote fonts, images or tracking: every URL in our own markup stays on zionstand.com, which spam filters check.
// Devices with the brand fonts installed use them; everyone else gets Helvetica/Arial.
const EF = { head: "Manrope,'Helvetica Neue',Helvetica,Arial,sans-serif", body: "'DM Sans','Helvetica Neue',Helvetica,Arial,sans-serif" };
function layout({ html, cta, link, footer }) {
  const btn = cta && link ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 6px"><tr><td style="background:#cf2634"><a href="${esc(link)}" style="display:inline-block;padding:14px 24px;color:#ffffff;font:700 15px/1 ${EF.body};text-decoration:none">${esc(cta)} &rarr;</a></td></tr></table><p style="font:12px/1.5 ${EF.body};color:#65635c;margin:10px 0 0">Or open this link: <a href="${esc(link)}" style="color:#cf2634;word-break:break-all">${esc(link)}</a></p>` : "";
  const body = html.replace(/<p>/g, '<p style="margin:0 0 14px">').replace(/<a /g, '<a style="color:#cf2634" ').replace(/<h([1-3])>/g, `<h$1 style="font:800 22px/1.15 ${EF.head};letter-spacing:-.02em;color:#151512;margin:0 0 12px">`);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Zionstand Academy</title></head><body style="margin:0;padding:0;background:#f4f1ea"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td style="background:#151512;border-left:6px solid #cf2634;padding:18px 26px;font:800 17px/1 ${EF.head};letter-spacing:-.04em;color:#ffffff">Zionstand <span style="font:700 10px/1 ${EF.body};letter-spacing:.2em;text-transform:uppercase;color:#f18b8e;padding-left:6px">ACADEMY</span></td></tr><tr><td style="background:#fffdf8;border:1px solid #d8d3c8;border-top:0;padding:30px 26px;font:16px/1.6 ${EF.body};color:#151512">${body}${btn}</td></tr><tr><td style="padding:16px 8px;font:12px/1.6 ${EF.body};color:#65635c;text-align:center">${footer}</td></tr></table></td></tr></table></body></html>`;
}

const toText = (md) => String(md || "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");

async function unsubLink(env, user) {
  if (!user || !user.id) return "";
  let t = user.email_token;
  if (!t) {
    t = randomToken(18);
    await env.DB.prepare("UPDATE users SET email_token = ? WHERE id = ? AND email_token = ''").bind(t, user.id).run();
    const r = await env.DB.prepare("SELECT email_token FROM users WHERE id = ?").bind(user.id).first();
    t = r ? r.email_token : t;
  }
  return `${siteUrl(env)}/email/off?u=${user.id}&t=${encodeURIComponent(t)}`;
}

// Build the message without sending it (used for previews and tests too).
export async function compose(env, key, user, vars = {}, tpl = null) {
  const t = tpl || (await loadTemplate(env, key));
  const v = { name: user?.name || "", first_name: firstName(user?.name, user?.email), ...vars };
  const raw = new Set(["link", "message", "feedback", "plan", "deadline_line", "guide", "next_link"]); // built by code, never from learner input
  const subject = fill(t.subject, v).slice(0, 200) || "Zionstand Academy";
  // An AI-written personal line (reminders only) goes after the greeting, unless the template places {{personal}} itself.
  const tb = String(t.body || "");
  const body = !v.personal || /\{\{\s*personal\s*\}\}/.test(tb) ? tb : tb.includes("\n\n") ? tb.replace(/^(.*?\n\n)/s, "$1{{personal}}\n\n") : `${tb}\n\n{{personal}}`;
  const md = fill(body, v, raw);
  const off = t.kind === "reminder" ? await unsubLink(env, user) : "";
  // Say who we are and why this arrived: people who recognise a sender are less likely to report it as spam.
  const why = off ? "You get these because you are learning with us." : "You are receiving this because this address was used on Zionstand Academy.";
  const footer = `Zionstand Academy, Lagos, Nigeria &middot; <a href="${esc(siteUrl(env))}" style="color:#65635c">${esc(siteUrl(env).replace(/^https:\/\//, ""))}</a><br>${why}${off ? ` <a href="${esc(off)}" style="color:#65635c">Stop reminders</a> or change it on your <a href="${esc(siteUrl(env))}/account" style="color:#65635c">account page</a>.` : ""}`;
  const html = layout({ html: renderMarkdown(md), cta: t.cta, link: v.link, footer });
  const text = `${toText(md)}${t.cta && v.link ? `\n\n${t.cta}: ${v.link}` : ""}\n\nZionstand Academy, Lagos, Nigeria, ${siteUrl(env)}\n${why}${off ? `\nStop reminders: ${off}` : ""}`;
  return { subject, html, text, off, kind: t.kind, enabled: t.enabled };
}

async function deliver(env, to, msg) {
  const mode = mailMode(env);
  const fromName = env.MAIL_FROM_NAME || "Zionstand Academy";
  const headers = msg.off ? { "List-Unsubscribe": `<${msg.off}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {};
  const replyTo = env.MAIL_REPLY_TO || undefined;
  if (mode === "cloudflare") {
    const r = await env.EMAIL.send({ to, from: { email: env.MAIL_FROM, name: fromName }, subject: msg.subject, html: msg.html, text: msg.text, ...(replyTo ? { replyTo } : {}), ...(msg.off ? { headers } : {}) });
    return String(r?.messageId || "");
  }
  if (mode === "resend") {
    const res = await fetch(`${(env.RESEND_API || "https://api.resend.com").replace(/\/+$/, "")}/emails`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: `${fromName} <${env.MAIL_FROM}>`, to: [to], subject: msg.subject, html: msg.html, text: msg.text, ...(replyTo ? { reply_to: replyTo } : {}), ...(msg.off ? { headers } : {}) }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(d.message || `Resend HTTP ${res.status}`); e.code = d.name || `HTTP_${res.status}`; throw e; }
    return String(d.id || "");
  }
  const e = new Error("Email is not set up"); e.code = "OFF"; throw e;
}

// Send one templated email to one user. Never throws: failures are logged and returned.
// opts: { dedupe, force (ignore opt-out, used for admin tests), tpl (unsaved template for a test) }
export async function sendTemplate(env, key, user, vars = {}, opts = {}) {
  try {
    if (!user || !user.email) return "skipped";
    // Callers often pass the session user, which has no email settings. Load them so opt-out always holds.
    if (user.id && (user.email_opt_out === undefined || user.email_token === undefined)) {
      const r = await env.DB.prepare("SELECT email_opt_out, email_token FROM users WHERE id = ?").bind(user.id).first();
      if (r) user = { ...user, email_opt_out: r.email_opt_out, email_token: r.email_token };
    }
    const msg = await compose(env, key, user, vars, opts.tpl || null);
    const log = (status, pid = "", err = "", dedupe = opts.dedupe) => env.DB.prepare("INSERT INTO email_log (dedupe, user_id, to_email, template, subject, status, provider_id, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(dedupe) DO NOTHING").bind(dedupe || null, user.id || null, user.email, key, msg.subject, status, pid, String(err).slice(0, 300)).run();
    if (opts.dedupe && (await env.DB.prepare("SELECT 1 FROM email_log WHERE dedupe = ?").bind(opts.dedupe).first())) return "duplicate";
    // A skip is logged without the dedupe key, so the email can still go once the reason is gone.
    if (!msg.enabled && !opts.force) { await log("skipped", "", "template turned off", null); return "skipped"; }
    if (msg.kind === "reminder" && user.email_opt_out && !opts.force) { await log("skipped", "", "learner opted out", null); return "skipped"; }
    if (mailMode(env) === "off") { await log("skipped", "", "email not set up", null); return "skipped"; }
    // Claim the dedupe key before sending, so two requests at once cannot both send.
    if (opts.dedupe) {
      const claim = await env.DB.prepare("INSERT INTO email_log (dedupe, user_id, to_email, template, subject, status) VALUES (?, ?, ?, ?, ?, 'skipped') ON CONFLICT(dedupe) DO NOTHING").bind(opts.dedupe, user.id || null, user.email, key, msg.subject).run();
      if (!claim.meta.changes) return "duplicate";
    }
    // A failed send releases its dedupe key (renamed to failed:...), so the next trigger or cron run can try again.
    const finish = (status, pid, err) => (opts.dedupe
      ? env.DB.prepare("UPDATE email_log SET status = ?, provider_id = ?, error = ?, created_at = datetime('now'), dedupe = CASE WHEN ? = 'failed' THEN 'failed:' || id || ':' || dedupe ELSE dedupe END WHERE dedupe = ?").bind(status, pid, String(err).slice(0, 300), status, opts.dedupe).run()
      : log(status, pid, err));
    try {
      const pid = await deliver(env, user.email, msg);
      await finish("sent", pid, "");
      return "sent";
    } catch (e) {
      console.error("email failed", key, e?.code, e?.message);
      await finish("failed", "", `${e?.code || ""} ${e?.message || e}`.trim());
      return "failed";
    }
  } catch (e) {
    console.error("email error", key, e?.stack || e?.message);
    return "failed";
  }
}

// Run work after the response when the platform allows it.
export const later = (ctx, p) => { if (ctx && ctx.wait) ctx.wait(p); else return p; };

// ---------- daily reminders (cron) ----------
const parseUtc = (s) => Date.parse(String(s || "").replace(" ", "T") + "Z");

export async function dailyReminders(env, { now = Date.now(), limit = 300 } = {}) {
  if (mailMode(env) === "off") return { sent: 0, reason: "email not set up" };
  const { results } = await env.DB.prepare(`
    SELECT e.user_id, e.course_id, e.source, e.created_at AS enrolled_at, u.email, u.name, u.email_token, u.email_opt_out, c.slug, c.title,
      (SELECT MAX(p.completed_at) FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = e.user_id AND l.course_id = e.course_id) AS last_lesson,
      (SELECT MAX(a.created_at) FROM quiz_attempts a JOIN modules m ON m.id = a.module_id WHERE a.user_id = e.user_id AND m.course_id = e.course_id) AS last_quiz,
      (SELECT MAX(s.updated_at) FROM submissions s JOIN modules m ON m.id = s.module_id WHERE s.user_id = e.user_id AND m.course_id = e.course_id) AS last_sub,
      (SELECT x.created_at FROM email_log x WHERE x.dedupe = 'enrolled:' || e.user_id || ':' || e.course_id) AS welcomed_at
    FROM enrollments e JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id
    WHERE c.status = 'published' AND u.email_opt_out = 0
      AND NOT EXISTS (SELECT 1 FROM certificates ce WHERE ce.user_id = e.user_id AND ce.course_id = e.course_id)
      AND e.created_at > datetime('now', '-60 days')
    ORDER BY e.created_at DESC LIMIT 2000`).all();
  const recent = new Set((await env.DB.prepare("SELECT DISTINCT user_id FROM email_log WHERE template IN ('next_lesson','comeback','ai7_reminder','ai7_finish_by','ai7_midway') AND status = 'sent' AND created_at > datetime('now', '-20 hours')").all()).results.map((r) => r.user_id));
  let sent = 0, checked = 0, fails = 0, aiLines = 0;
  const ai = aiConfig(env).nudges && (await aiAvailable(env).catch(() => false));
  const aiMax = aiConfig(env).nudgesPerRun, aiUntil = Date.now() + 4 * 60e3; // AI lines only in the first 4 minutes of a run
  for (const r of results) {
    if (sent >= limit) break;
    if (fails >= 3) break; // the provider is refusing (for example a daily limit): stop, tomorrow's run retries
    if (recent.has(r.user_id)) continue;
    // Enrolled by staff and still waiting for the welcome email (nudges.js welcomePass): no reminder before the welcome.
    if (r.source === "granted" && !r.welcomed_at && !r.last_lesson && reminderKey(env, r.slug)) continue;
    const last = Math.max(...[r.enrolled_at, r.welcomed_at, r.last_lesson, r.last_quiz, r.last_sub].map(parseUtc).filter(Number.isFinite));
    const hours = (now - last) / 36e5;
    let key = hours >= 20 && hours < 6 * 24 ? "next_lesson" : hours >= 7 * 24 && hours < 30 * 24 ? "comeback" : "";
    if (!key) continue;
    const planKey = key === "next_lesson" ? reminderKey(env, r.slug) : "";
    checked++;
    const step = await nextStep(env, r.user_id, r.course_id, r.slug);
    if (!step) continue;
    const user = { id: r.user_id, email: r.email, name: r.name, email_token: r.email_token, email_opt_out: r.email_opt_out };
    const vars = { course: r.title, lesson: step.title, minutes: step.minutes, percent: step.percent, done: step.done, total: step.total, link: step.link };
    const dedupe = `${key}:${r.user_id}:${r.course_id}:${step.ref}`;
    // Fresh state for this learner, read just before their email (the batch was selected earlier, and AI calls
    // for learners ahead of them take seconds): still opted in, still enrolled in a published course.
    const current = async () => env.DB.prepare(`SELECT u.email_opt_out FROM users u JOIN enrollments e ON e.user_id = u.id
      JOIN courses c ON c.id = e.course_id WHERE u.id = ? AND e.course_id = ? AND c.status = 'published'`).bind(r.user_id, r.course_id).first();
    let fresh;
    try { fresh = await current(); } catch (e) { console.error("reminder skipped, recheck failed", e?.message); continue; }
    if (!fresh || fresh.email_opt_out) continue;
    // A personal line from the AI, written from progress numbers only. Any failure or limit: the email goes without it.
    // Only for an email that will really go: template on, not already sent.
    if (ai && aiLines < aiMax && Date.now() < aiUntil) {
      try {
        const tk = planKey || key;
        // Checked fresh for every learner (no caching; a failed read skips the line).
        const ok = await env.DB.prepare(`SELECT
            COALESCE((SELECT enabled FROM email_templates WHERE key = ?), 1) AS tpl_on,
            EXISTS (SELECT 1 FROM email_log WHERE dedupe = ?) AS done`).bind(tk, dedupe).first();
        if (TEMPLATES[tk] && ok && ok.tpl_on === 1 && !ok.done) {
          const q = await env.DB.prepare("SELECT a.score, a.total, m.pass_mark FROM quiz_attempts a JOIN modules m ON m.id = a.module_id WHERE a.user_id = ? AND m.course_id = ? AND a.total > 0 ORDER BY a.id DESC LIMIT 1").bind(r.user_id, r.course_id).first();
          aiLines++;
          vars.personal = await nudgeLine(env, { kind: key, course: r.title, lesson: step.title, minutes: step.minutes, done: step.done, total: step.total, daysAway: Math.max(1, Math.round(hours / 24)), quiz: q ? { pct: Math.round((q.score / q.total) * 100), pass: q.pass_mark } : null });
        }
      } catch (e) { console.error("nudge line skipped", e?.message); vars.personal = ""; }
      // The AI call takes seconds: read again, and skip the email if the learner opted out or left meanwhile.
      let after;
      try { after = await current(); } catch (e) { console.error("reminder skipped, recheck failed", e?.message); continue; }
      if (!after || after.email_opt_out) continue;
    }
    // The plan course gets its own wording; the dedupe key stays next_lesson so switching never double-sends.
    const res = await sendTemplate(env, planKey || key, user, planKey ? { ...vars, ...reminderExtras(env, step) } : vars, { dedupe });
    if (res === "sent") { sent++; fails = 0; recent.add(r.user_id); } else if (res === "failed") fails++;
  }
  return { sent, checked, aiLines, stopped: fails >= 3 };
}

// The learner's next lesson, or the checkpoint they still owe once every lesson is done.
async function nextStep(env, userId, courseId, slug) {
  const { results } = await env.DB.prepare(`SELECT l.id, l.title, l.duration_min, l.module_id,
      EXISTS (SELECT 1 FROM progress p WHERE p.user_id = ? AND p.lesson_id = l.id) AS done
    FROM lessons l JOIN modules m ON m.id = l.module_id WHERE l.course_id = ? ORDER BY m.position, m.id, l.position, l.id`).bind(userId, courseId).all();
  if (!results.length) return null;
  const doneN = results.filter((l) => l.done).length, total = results.length, percent = Math.round((doneN / total) * 100);
  const base = siteUrl(env);
  const l = results.find((x) => !x.done);
  if (l) return { ref: `l${l.id}`, title: l.title, minutes: l.duration_min || 10, percent, done: doneN, total, link: `${base}/learn/${slug}/${l.id}` };
  const m = await env.DB.prepare(`SELECT m.id, m.title FROM modules m WHERE m.course_id = ? AND (
      (EXISTS (SELECT 1 FROM quiz_questions q WHERE q.module_id = m.id) AND COALESCE((SELECT MAX(CAST(ROUND(a.score * 100.0 / a.total) AS INTEGER)) FROM quiz_attempts a WHERE a.user_id = ? AND a.module_id = m.id AND a.total > 0), -1) < m.pass_mark)
      OR (m.assignment_md != '' AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.user_id = ? AND s.module_id = m.id AND s.status IN ('submitted','passed'))))
    ORDER BY m.position, m.id LIMIT 1`).bind(courseId, userId, userId).first();
  if (!m) return null;
  return { ref: `m${m.id}`, title: `the quiz and task for ${m.title}`, minutes: 10, percent, done: doneN, total, link: `${base}/learn/${slug}/m/${m.id}` };
}

// ---------- unsubscribe ----------
export async function optOutUser(env, id, token) {
  const u = await env.DB.prepare("SELECT id, email, email_token FROM users WHERE id = ?").bind(Number(id) || 0).first();
  if (!u || !u.email_token || !token || !timingSafeEqual(String(token), u.email_token)) return null;
  await env.DB.prepare("UPDATE users SET email_opt_out = 1 WHERE id = ?").bind(u.id).run();
  return u;
}
