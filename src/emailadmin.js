// Admin: email setup status, template editor with preview and test send, messages to learners, send log.
import { esc, redirect } from "../shared/html.js";
import { render, csrf } from "./ui.js";
import { audit } from "./student.js";
import { TEMPLATES, loadTemplate, compose, sendTemplate, mailMode, siteUrl, dailyCap, sentToday, bulkBudget } from "./mail.js";

const wrap = (inner) => `<section class="section"><div class="wrap">${inner}</div></section>`;
const back = (path, ok, err) => redirect(`${path}${path.includes("?") ? "&" : "?"}${ok ? "ok=" + encodeURIComponent(ok) : "err=" + encodeURIComponent(err)}`);
const int = (v, d = 0) => { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : d; };
const MODE = { cloudflare: "Cloudflare Email Service", resend: "Resend", off: "Not set up" };

const sampleVars = (env) => ({ course: "AI Literacy in 7 Days", lesson: "The STAND prompt method", minutes: 10, percent: 29, done: 2, total: 7, module: "Day 3: Asking well", result: "Passed", feedback: "Feedback from your instructor:\n\nClear and specific. Next time, add the deadline to the Needs part.", code: "ZA-SAMPLE1234", amount: "₦15,000", reference: "ZA-1234-ABCD", link: `${siteUrl(env)}/`, subject: "A note from Zionstand Academy", message: "Your message appears here.",
  day: 3, left: 4, todo: "4 lessons plus the quizzes and short tasks", finish_by: "Sunday 24 January", free_until: "31 January",
  plan: ["AI in plain language", "Your first conversation with AI", "The STAND prompt method", "When AI gets it wrong", "Protecting your data", "Ten everyday tasks AI does well", "Building the habit"].map((t, i) => `${i + 1}. **Day ${i + 1}:** ${t} (about 10 minutes)`).join("\n"),
  deadline_line: "Finish by Sunday 24 January and the **AI Starter Guide for Working Professionals** (PDF) is yours free.",
  guide: `You finished by Sunday 24 January, so your free copy of the **AI Starter Guide for Working Professionals** is ready: [download the guide](${siteUrl(env)}/rewards/starter-guide). Sign in with this email to open it.`,
  next_course: "AI for Everyday Work", next_link: `${siteUrl(env)}/courses` });

export async function emailsPage(env, ctx, subnav) {
  const mode = mailMode(env);
  const rows = await Promise.all(Object.keys(TEMPLATES).filter((k) => !TEMPLATES[k].fixed).map((k) => loadTemplate(env, k).then((t) => ({ k, t }))));
  const [log, stats, courses] = await Promise.all([
    env.DB.prepare("SELECT l.*, u.name FROM email_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 50").all(),
    env.DB.prepare("SELECT status, COUNT(*) AS n FROM email_log WHERE created_at > datetime('now','-30 days') GROUP BY status").all(),
    env.DB.prepare("SELECT c.id, c.title, (SELECT COUNT(*) FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.course_id = c.id AND u.email_opt_out = 0) AS n FROM courses c ORDER BY c.position, c.id").all(),
  ]);
  const st = Object.fromEntries(stats.results.map((r) => [r.status, r.n]));
  const cap = dailyCap(env), today = cap ? await sentToday(env) : 0;
  const setup = mode === "off"
    ? `<div class="flash err" role="status">Email is not set up yet, so nothing is sent. Every email is still listed below as skipped. To switch it on, set MAIL_FROM and either the EMAIL binding (Cloudflare Email Service) or the RESEND_API_KEY secret. The steps are in EMAIL.md in the zdt-academy repo.</div>`
    : `<div class="flash ok" role="status">Sending through <b>${MODE[mode]}</b> from ${esc(env.MAIL_FROM_NAME || "Zionstand Academy")} &lt;${esc(env.MAIL_FROM)}&gt;. Reminders go out daily at 8:00 Lagos time.</div>`;
  const tpl = `<table><tr><th>Email</th><th>When it is sent</th><th>Status</th></tr>${rows.map(({ k, t }) => `<tr><td><a href="/admin/emails/${k}"><b>${esc(t.label)}</b></a><div class="small muted">${esc(t.subject)}</div></td><td class="small">${esc(t.when)}${t.kind === "reminder" ? ' <span class="pill">learners can opt out</span>' : ""}</td><td><span class="pill ${t.enabled ? "free" : "paid"}">${t.enabled ? "on" : "off"}</span>${t.edited ? '<div class="small muted">edited</div>' : ""}</td></tr>`).join("")}</table>`;
  const announce = `<form method="post" action="/admin/emails/announce" class="card" data-confirm="Send this message to every learner in the chosen course now?">${csrf(ctx.session)}<label for="ac">Send to learners in</label><select id="ac" name="course_id">${courses.results.map((c) => `<option value="${c.id}">${esc(c.title)} (${c.n} learner${c.n === 1 ? "" : "s"})</option>`).join("")}<option value="0">Everyone with an account, enrolled or not</option></select><label for="as">Subject</label><input id="as" type="text" name="subject" maxlength="150" required><label for="am">Message (Markdown). Use {{first_name}} to greet each learner by name.</label><textarea id="am" name="message" maxlength="10000" required>Hi {{first_name}},\n\n</textarea><p class="small muted" style="margin-top:8px">Learners who turned off reminders do not get this. Up to 500 learners per send.</p><p style="margin-top:12px"><button class="btn" type="submit">Send message</button></p></form>`;
  const logT = `<table><tr><th>When (UTC)</th><th>To</th><th>Email</th><th>Status</th></tr>${log.results.map((l) => `<tr><td class="small">${esc(String(l.created_at).slice(0, 16))}</td><td class="small">${esc(l.name || "")} <span class="muted">${esc(l.to_email)}</span></td><td class="small">${esc((TEMPLATES[l.template] || {}).label || l.template)}<div class="muted">${esc(l.subject)}</div></td><td><span class="pill ${l.status === "sent" ? "free" : l.status === "failed" ? "paid" : ""}">${esc(l.status)}</span>${l.error ? `<div class="small muted">${esc(l.error)}</div>` : ""}</td></tr>`).join("") || '<tr><td colspan="4" class="muted">No emails yet.</td></tr>'}</table>`;
  return render({ ...ctx, title: "Emails | Academy", robots: "noindex", body: wrap(`${subnav(ctx.path)}<h1 style="font-size:2rem;margin-bottom:12px">Emails</h1>${setup}<p class="muted small" style="margin-bottom:18px">Last 30 days: ${st.sent || 0} sent, ${st.failed || 0} failed, ${st.skipped || 0} skipped.${cap ? ` Today (UTC): <b>${today} of ${cap}</b> daily limit used. Reminders and messages stop before the limit so sign-ups and receipts still go out.` : ""}</p><h2 style="font-size:1.4rem;margin-bottom:10px">Automatic emails</h2><p class="muted small" style="margin-bottom:12px">Click an email to change its wording, preview it or send yourself a test.</p>${tpl}<h2 style="font-size:1.4rem;margin:36px 0 10px">Message your learners</h2>${announce}<h2 style="font-size:1.4rem;margin:36px 0 10px">Recent emails</h2>${logT}`) });
}

export async function emailEditor(env, ctx, subnav, key) {
  const t = await loadTemplate(env, key);
  if (!t || t.fixed) return null;
  const msg = await compose(env, key, ctx.session.user, sampleVars(env), t);
  const body = wrap(`${subnav("/admin/emails")}<p class="small"><a href="/admin/emails">&larr; Emails</a></p><h1 style="font-size:2rem;margin:8px 0 4px">${esc(t.label)}</h1><p class="muted" style="margin-bottom:18px">${esc(t.when)}</p><div class="split"><form method="post" action="/admin/emails/save" class="card">${csrf(ctx.session)}<input type="hidden" name="key" value="${esc(key)}"><label style="display:flex;gap:10px;align-items:center;font-weight:600;margin-top:0"><input type="checkbox" name="enabled" value="1" ${t.enabled ? "checked" : ""} style="width:auto"> Send this email</label><label for="s">Subject</label><input id="s" type="text" name="subject" value="${esc(t.subject)}" maxlength="200" required><label for="b">Message (Markdown)</label><textarea id="b" name="body_md" class="md" style="min-height:260px" maxlength="10000" required>${esc(t.body)}</textarea><label for="c">Button label (leave empty for no button)</label><input id="c" type="text" name="cta" value="${esc(t.cta)}" maxlength="60"><p class="small muted" style="margin-top:10px">Placeholders you can use: ${t.vars.map((v) => `<code>{{${esc(v)}}}</code>`).join(" ")}. The button always links to the right page.</p><div class="row" style="margin-top:16px"><button class="btn" type="submit" name="action" value="save">Save</button><button class="btn sec" type="submit" name="action" value="test">Send me a test</button>${t.edited ? '<button class="btn sec" type="submit" name="action" value="reset" formnovalidate>Restore default wording</button>' : ""}</div></form><div><p class="small muted" style="margin-bottom:6px">Preview with sample details (saved version). Subject: <b>${esc(msg.subject)}</b></p><iframe title="Email preview" srcdoc="${esc(msg.html)}" style="width:100%;height:640px;border:1px solid #e6e0d6;border-radius:12px;background:#f6f3ee" sandbox></iframe></div></div>`);
  return render({ ...ctx, title: `${t.label} | Emails`, robots: "noindex", body });
}

export async function emailSave(env, ctx, f) {
  const key = String(f.get("key") || "");
  const d = TEMPLATES[key];
  if (!d || d.fixed) return back("/admin/emails", "", "Unknown email.");
  const action = String(f.get("action") || "save");
  if (action === "reset") {
    await env.DB.prepare("DELETE FROM email_templates WHERE key = ?").bind(key).run();
    await audit(env, ctx.session.user.id, "email_template_reset", key);
    return back(`/admin/emails/${key}`, "Default wording restored.");
  }
  const subject = String(f.get("subject") || "").trim().slice(0, 200), body = String(f.get("body_md") || "").trim().slice(0, 10000), cta = String(f.get("cta") || "").trim().slice(0, 60), enabled = f.get("enabled") ? 1 : 0;
  if (!subject || !body) return back(`/admin/emails/${key}`, "", "The subject and message cannot be empty.");
  if (action === "test") {
    const res = await sendTemplate(env, key, ctx.session.user, sampleVars(env), { force: true, tpl: { ...d, subject, body, cta, enabled: true } });
    return res === "sent" ? back(`/admin/emails/${key}`, `Test sent to ${ctx.session.user.email}. Not saved yet.`) : back(`/admin/emails/${key}`, "", mailMode(env) === "off" ? "Email is not set up yet, so the test was not sent." : "The test could not be sent. See Recent emails for the reason.");
  }
  await env.DB.prepare("INSERT INTO email_templates (key, subject, body_md, cta, enabled) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET subject = excluded.subject, body_md = excluded.body_md, cta = excluded.cta, enabled = excluded.enabled, updated_at = datetime('now')").bind(key, subject, body, cta, enabled).run();
  await audit(env, ctx.session.user.id, "email_template_saved", key);
  return back(`/admin/emails/${key}`, "Saved.");
}

export async function announce(env, ctx, f) {
  const courseId = int(f.get("course_id")), subject = String(f.get("subject") || "").trim().slice(0, 150), message = String(f.get("message") || "").trim().slice(0, 10000);
  if (!subject || message.replace(/^Hi \{\{first_name\}\},?/, "").trim().length < 5) return back("/admin/emails", "", "Write a subject and a message.");
  if (mailMode(env) === "off") return back("/admin/emails", "", "Email is not set up yet, so nothing was sent.");
  const q = courseId
    ? env.DB.prepare("SELECT u.id, u.email, u.name, u.email_token, u.email_opt_out, c.title AS course FROM enrollments e JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id WHERE e.course_id = ? AND u.email_opt_out = 0 ORDER BY e.created_at LIMIT 500").bind(courseId)
    : env.DB.prepare("SELECT u.id, u.email, u.name, u.email_token, u.email_opt_out, '' AS course FROM users u WHERE u.email_opt_out = 0 AND u.role = 'student' ORDER BY u.id LIMIT 500");
  const { results } = await q.all();
  if (!results.length) return back("/admin/emails", "", "No learners to send to.");
  const room = await bulkBudget(env);
  if (dailyCap(env) && results.length > room) return back("/admin/emails", "", `This would send ${results.length} emails, but only ${room} more fit under today's limit of ${dailyCap(env)} (some are kept free for sign-ups and receipts). Pick one course, or send tomorrow after 1:00 Lagos time.`);
  const batch = `${Date.now().toString(36)}`;
  const tpl = { ...TEMPLATES.announcement, subject, body: message, enabled: true };
  const job = (async () => { for (const u of results) await sendTemplate(env, "announcement", u, { subject, message, course: u.course }, { tpl, dedupe: `announce:${batch}:${u.id}` }); })();
  if (ctx.wait) ctx.wait(job); else await job;
  await audit(env, ctx.session.user.id, "announcement_sent", `${results.length} learners, course ${courseId}: ${subject}`);
  return back("/admin/emails", `Sending to ${results.length} learner${results.length === 1 ? "" : "s"}. Refresh in a minute to see them under Recent emails.`);
}
