// Completion nudges for the free starter course (AI Literacy in 7 Days) and the admin completion funnel.
// The emails are ordinary templates in mail.js (editable in Admin > Emails); this file decides when they go.
//   ai7_welcome    on enrolment, instead of the generic "enrolled" email: the 7-day plan
//   ai7_reminder   cron, about a day without study, instead of "next_lesson" for this course
//   ai7_midway     the moment the learner completes their 3rd lesson
//   ai7_finish_by  cron, once, in the days before the finish-by date, to everyone not finished yet
//   ai7_complete   on the certificate, instead of "certificate": LinkedIn, the free guide, the next course
// No migration: email_log dedupe keys stop repeats, and every number on the funnel page comes from existing tables.
import { esc, redirect } from "../shared/html.js";
import { render, csrf } from "./ui.js";
import { sendTemplate, siteUrl, mailMode } from "./mail.js";
import { storageReady, MAX_BYTES } from "./files.js";
import { audit } from "./student.js";

// Overridable from wrangler vars without a code change.
export const plan = (env) => ({
  slug: env.NUDGE_COURSE_SLUG || "ai-literacy-in-7-days",
  finishBy: env.NUDGE_FINISH_BY || "2027-01-24",        // Lagos date. Finish on or before it to get the guide.
  remindFrom: env.NUDGE_REMIND_FROM || "2027-01-20",    // Lagos date the finish-by email starts going out
  freeUntil: env.NUDGE_FREE_UNTIL || "31 January",      // shown in copy only
  nextSlug: env.NUDGE_NEXT_SLUG || "ai-for-everyday-work",
  midwayAt: 3,
});
export const GUIDE_KEY = "rewards/ai-starter-guide.pdf";
const GUIDE_PATH = "/rewards/starter-guide";

const LAGOS_MS = 3600e3; // UTC+1, no daylight saving
export const lagosDate = (ms) => new Date(ms + LAGOS_MS).toISOString().slice(0, 10);
// The last moment that still counts as "by the finish-by date": 23:59:59 Lagos time.
const deadlineUtc = (p) => Date.parse(`${p.finishBy}T23:59:59+01:00`);
const parseUtc = (s) => Date.parse(String(s || "").replace(" ", "T") + "Z");
const prettyDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const clean = (v) => String(v ?? "").replace(/[\[\]()<>*_`#|\\]/g, "").replace(/\s+/g, " ").trim();

export const isPlanCourse = (env, slug) => !!slug && slug === plan(env).slug;
export const beforeDeadline = (env, ms = Date.now()) => ms <= deadlineUtc(plan(env));
export const guideEarned = (env, issuedAt) => Number.isFinite(parseUtc(issuedAt)) && parseUtc(issuedAt) <= deadlineUtc(plan(env));

async function orderedLessons(env, courseId) {
  return (await env.DB.prepare("SELECT l.id, l.title, l.duration_min FROM lessons l JOIN modules m ON m.id = l.module_id WHERE l.course_id = ? ORDER BY m.position, m.id, l.position, l.id").bind(courseId).all()).results;
}

function deadlineLine(env, now = Date.now()) {
  const p = plan(env);
  return beforeDeadline(env, now) ? `Finish by ${prettyDate(p.finishBy)} and the **AI Starter Guide for Working Professionals** (PDF) is yours free.` : "";
}

// ---------- 1. welcome with the 7-day plan ----------
export async function sendPlanWelcome(env, user, course) {
  const p = plan(env), base = siteUrl(env);
  const lessons = await orderedLessons(env, course.id);
  const planMd = lessons.map((l, i) => `${i + 1}. **Day ${i + 1}:** ${clean(l.title)} (about ${l.duration_min || 10} minutes)`).join("\n");
  const first = lessons[0];
  return sendTemplate(env, "ai7_welcome", user, {
    course: course.title, plan: planMd, total: lessons.length, finish_by: prettyDate(p.finishBy), free_until: p.freeUntil,
    deadline_line: deadlineLine(env),
    link: first ? `${base}/learn/${course.slug}/${first.id}` : `${base}/courses/${course.slug}`,
  }, { dedupe: `enrolled:${user.id}:${course.id}` }); // same key as the generic email, so a learner never gets both
}

// Learners an admin enrolled in the plan course who have had no welcome yet and have not started: a few per run, oldest
// account first. Called when staff enrol everyone without a course, then by the daily cron until none are left.
export const WELCOMES_PER_RUN = 20;
export async function welcomePass(env, { limit = WELCOMES_PER_RUN } = {}) {
  if (mailMode(env) === "off") return { sent: 0, left: 0, reason: "email not set up" };
  const c = await env.DB.prepare("SELECT id, slug, title FROM courses WHERE slug = ? AND status = 'published'").bind(plan(env).slug).first();
  if (!c) return { sent: 0, left: 0, reason: "course not published" };
  const { results } = await env.DB.prepare(`SELECT u.id, u.email, u.name, u.email_token, u.email_opt_out
    FROM enrollments e JOIN users u ON u.id = e.user_id
    WHERE e.course_id = ? AND e.source = 'granted' AND u.role = 'student' AND u.email_opt_out = 0
      AND NOT EXISTS (SELECT 1 FROM email_log x WHERE x.dedupe = 'enrolled:' || e.user_id || ':' || e.course_id)
      AND NOT EXISTS (SELECT 1 FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = e.user_id AND l.course_id = e.course_id)
    ORDER BY u.id`).bind(c.id).all();
  let sent = 0;
  for (const u of results.slice(0, limit)) {
    const r = await sendPlanWelcome(env, u, c);
    if (r === "sent") sent++;
    else if (r !== "duplicate") break; // the provider is refusing or the email is turned off: the next run tries again
  }
  return { sent, left: results.length - sent };
}

// ---------- 2. midway, right after the 3rd lesson ----------
export async function afterLessonDone(env, user, courseId, slug) {
  if (!isPlanCourse(env, slug)) return;
  const p = plan(env);
  const lessons = await orderedLessons(env, courseId);
  const { results } = await env.DB.prepare("SELECT p.lesson_id FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = ? AND l.course_id = ?").bind(user.id, courseId).all();
  const done = new Set(results.map((r) => r.lesson_id));
  if (done.size < p.midwayAt || done.size >= lessons.length) return;
  const next = lessons.find((l) => !done.has(l.id));
  const c = await env.DB.prepare("SELECT title FROM courses WHERE id = ?").bind(courseId).first();
  return sendTemplate(env, "ai7_midway", user, {
    course: c ? c.title : "", done: done.size, total: lessons.length, left: lessons.length - done.size,
    lesson: next ? next.title : "", deadline_line: deadlineLine(env),
    link: next ? `${siteUrl(env)}/learn/${slug}/${next.id}` : `${siteUrl(env)}/courses/${slug}`,
  }, { dedupe: `ai7_midway:${user.id}:${courseId}` });
}

// ---------- 5. completion ----------
export async function sendPlanComplete(env, user, course, cert) {
  const p = plan(env), base = siteUrl(env);
  const next = await env.DB.prepare("SELECT slug, title, status FROM courses WHERE slug = ?").bind(p.nextSlug).first();
  const nextLink = next && next.status === "published" ? `${base}/courses/${next.slug}` : `${base}/courses`;
  const guide = guideEarned(env, cert.issued_at)
    ? `You finished by ${prettyDate(p.finishBy)}, so your free copy of the **AI Starter Guide for Working Professionals** is ready: [download the guide](${base}${GUIDE_PATH}). Sign in with this email to open it.`
    : "";
  return sendTemplate(env, "ai7_complete", user, {
    course: course.title, code: cert.code, link: `${base}/certificates/${cert.code}`,
    guide, next_course: next ? next.title : "AI for Everyday Work", next_link: nextLink,
  }, { dedupe: `certificate:${cert.code}` });
}

// ---------- 3 and 4. daily cron: reminders after a day away, and the finish-by email ----------
// Called from mail.dailyReminders for rows on the plan course. Returns the template key it used, or "".
export function reminderKey(env, slug) { return isPlanCourse(env, slug) ? "ai7_reminder" : ""; }
export function reminderExtras(env, step) {
  return { day: Math.min(step.done + 1, step.total), deadline_line: deadlineLine(env) };
}

export async function finishByPass(env, { now = Date.now(), limit = 300 } = {}) {
  const p = plan(env), today = lagosDate(now);
  if (today < p.remindFrom || today > p.finishBy) return { sent: 0, reason: "outside window" };
  if (mailMode(env) === "off") return { sent: 0, reason: "email not set up" };
  const c = await env.DB.prepare("SELECT id, slug, title FROM courses WHERE slug = ? AND status = 'published'").bind(p.slug).first();
  if (!c) return { sent: 0, reason: "course not published" };
  const lessons = await orderedLessons(env, c.id);
  const { results } = await env.DB.prepare(`SELECT u.id, u.email, u.name, u.email_token, u.email_opt_out,
      (SELECT COUNT(*) FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = u.id AND l.course_id = e.course_id) AS done
    FROM enrollments e JOIN users u ON u.id = e.user_id
    WHERE e.course_id = ? AND u.email_opt_out = 0
      AND NOT EXISTS (SELECT 1 FROM certificates ce WHERE ce.user_id = u.id AND ce.course_id = e.course_id)
      AND NOT EXISTS (SELECT 1 FROM email_log x WHERE x.dedupe = 'ai7_finish_by:' || u.id || ':' || e.course_id)
    ORDER BY e.created_at LIMIT ?`).bind(c.id, limit).all();
  const done = new Set();
  let sent = 0, fails = 0;
  for (const u of results) {
    if (fails >= 3) break; // the provider is refusing (for example a daily limit): stop, tomorrow's run retries
    const prog = (await env.DB.prepare("SELECT p.lesson_id FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = ? AND l.course_id = ?").bind(u.id, c.id).all()).results;
    done.clear(); prog.forEach((r) => done.add(r.lesson_id));
    const next = lessons.find((l) => !done.has(l.id));
    const left = lessons.length - done.size;
    const r = await sendTemplate(env, "ai7_finish_by", u, {
      course: c.title, done: done.size, total: lessons.length, left: left > 0 ? left : 0,
      todo: left > 0 ? `${left} lesson${left === 1 ? "" : "s"} plus the quizzes and short tasks` : "the last quizzes and short tasks",
      finish_by: prettyDate(p.finishBy), free_until: p.freeUntil,
      link: next ? `${siteUrl(env)}/learn/${c.slug}/${next.id}` : `${siteUrl(env)}/courses/${c.slug}`,
    }, { dedupe: `ai7_finish_by:${u.id}:${c.id}` });
    if (r === "sent") { sent++; fails = 0; } else if (r === "failed") fails++;
  }
  return { sent, candidates: results.length, stopped: fails >= 3 };
}

// ---------- the free guide for finishers ----------
export async function guideDownload(env, ctx) {
  if (!ctx.session) return redirect(`/login?next=${encodeURIComponent(GUIDE_PATH)}`);
  const p = plan(env), u = ctx.session.user;
  const staff = u.role === "admin" || u.role === "instructor";
  const cert = await env.DB.prepare("SELECT ce.code, ce.issued_at FROM certificates ce JOIN courses c ON c.id = ce.course_id WHERE ce.user_id = ? AND c.slug = ?").bind(u.id, p.slug).first();
  const page = (h, status = 200) => render({ ...ctx, status, title: "AI Starter Guide | Zionstand Academy", robots: "noindex", body: `<div class="authbox" style="max-width:560px"><div class="card">${h}</div></div>` });
  if (!staff && !(cert && guideEarned(env, cert.issued_at))) {
    return page(cert
      ? `<h1 style="font-size:1.5rem">This offer has closed</h1><p class="muted" style="margin-top:8px">The free guide went to learners who finished by ${esc(prettyDate(p.finishBy))}. Your certificate is still yours: <a href="/certificates/${esc(cert.code)}">view it here</a>.</p>`
      : `<h1 style="font-size:1.5rem">Finish the course to unlock this</h1><p class="muted" style="margin-top:8px">The AI Starter Guide is free for everyone who completes AI Literacy in 7 Days by ${esc(prettyDate(p.finishBy))}.</p><p style="margin-top:16px"><a class="btn" href="/courses/${esc(p.slug)}">Go to the course</a></p>`, 403);
  }
  const obj = storageReady(env) ? await env.FILES.get(GUIDE_KEY) : null;
  if (!obj) return page(`<h1 style="font-size:1.5rem">Your guide is almost ready</h1><p class="muted" style="margin-top:8px">We are uploading the file. Please try this link again later today, or reply to your completion email and we will send it to you.</p>`, 503);
  if (!staff) ctx.wait(audit(env, u.id, "guide_downloaded", p.slug).catch(() => {}));
  return new Response(obj.body, { headers: {
    "content-type": "application/pdf", "content-disposition": "attachment; filename=\"AI-Starter-Guide-for-Working-Professionals.pdf\"",
    "x-content-type-options": "nosniff", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "cache-control": "private, no-store",
  } });
}

export async function guideUpload(request, env, ctx, f) {
  const back = (ok, err) => redirect(`/admin/funnel?${ok ? "ok=" + encodeURIComponent(ok) : "err=" + encodeURIComponent(err)}`);
  if (!storageReady(env)) return back("", "File storage (R2) is not connected.");
  const file = f.get("file");
  if (!file || typeof file === "string" || !file.size) return back("", "Choose the PDF first.");
  if (file.size > MAX_BYTES) return back("", "That file is too big (50 MB max).");
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== "%PDF-") return back("", "That is not a PDF file.");
  await env.FILES.put(GUIDE_KEY, file.stream(), { httpMetadata: { contentType: "application/pdf" } });
  await audit(env, ctx.session.user.id, "guide_uploaded", `${file.name} ${file.size}`);
  return back("Guide uploaded. Finishers can download it now.");
}

// ---------- admin: completion funnel ----------
const wrap = (inner) => `<section class="section"><div class="wrap">${inner.replace(/<table>/g, '<div style="overflow-x:auto"><table>').replace(/<\/table>/g, "</table></div>")}</div></section>`;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const weekStart = (s) => { const d = new Date(parseUtc(s) + LAGOS_MS); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.toISOString().slice(0, 10); };

export async function funnelPage(env, ctx, subnav, url) {
  const p = plan(env);
  const { results: courses } = await env.DB.prepare("SELECT id, slug, title FROM courses WHERE kind = 'course' ORDER BY position, id").all();
  const want = parseInt(url.searchParams.get("course") || "", 10);
  const c = courses.find((x) => x.id === want) || courses.find((x) => x.slug === p.slug) || courses[0];
  const staffToo = url.searchParams.get("staff") === "1";
  const head = `${subnav("/admin/progress")}<p class="small"><a href="/admin/progress">&larr; Progress</a></p><h1 style="font-size:2rem;margin:8px 0 4px">Completion funnel</h1>`;
  if (!c) return render({ ...ctx, title: "Funnel | Academy", robots: "noindex", body: wrap(`${head}<p class="muted">No courses yet.</p>`) });

  const lessons = await orderedLessons(env, c.id);
  const total = lessons.length;
  const { results: rows } = await env.DB.prepare(`SELECT e.user_id, e.created_at,
      (SELECT COUNT(*) FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = e.user_id AND l.course_id = e.course_id) AS done,
      (SELECT issued_at FROM certificates ce WHERE ce.user_id = e.user_id AND ce.course_id = e.course_id) AS cert_at
    FROM enrollments e JOIN users u ON u.id = e.user_id
    WHERE e.course_id = ? ${staffToo ? "" : "AND u.role = 'student'"}`).bind(c.id).all();
  const { results: perLesson } = await env.DB.prepare(`SELECT p.lesson_id, COUNT(*) AS n FROM progress p JOIN enrollments e ON e.user_id = p.user_id AND e.course_id = ? JOIN users u ON u.id = p.user_id
    WHERE p.lesson_id IN (SELECT id FROM lessons WHERE course_id = ?) ${staffToo ? "" : "AND u.role = 'student'"} GROUP BY p.lesson_id`).bind(c.id, c.id).all();
  const byLesson = new Map(perLesson.map((r) => [r.lesson_id, r.n]));

  const day3At = Math.min(3, total || 3);
  const n = { enrolled: rows.length, started: rows.filter((r) => r.done > 0).length, day3: rows.filter((r) => r.done >= day3At).length, allLessons: rows.filter((r) => total && r.done >= total).length, finished: rows.filter((r) => r.cert_at).length };
  const onPlan = c.slug === p.slug;
  const byDeadline = rows.filter((r) => r.cert_at && guideEarned(env, r.cert_at)).length;

  const stage = (label, v, of, note) => `<tr><td><b>${label}</b><div class="small muted">${note}</div></td><td style="min-width:220px"><div class="bar" style="margin:6px 0 4px"><i style="width:${pct(v, n.enrolled)}%"></i></div><span class="small">${v} &middot; ${pct(v, n.enrolled)}% of enrolled</span></td><td class="small">${of === null ? "" : `${pct(v, of)}% of the step before`}</td></tr>`;
  const funnel = `<table><tr><th>Step</th><th>Learners</th><th>Kept</th></tr>
${stage("Enrolled", n.enrolled, null, "Joined the course")}
${stage("Started lesson 1", n.started, n.enrolled, "Completed at least one lesson")}
${stage(`Day ${day3At} survival`, n.day3, n.started, `Completed ${day3At} or more lessons`)}
${stage("All lessons done", n.allLessons, n.day3, `Marked all ${total} lessons complete`)}
${stage("Finished", n.finished, n.allLessons, "Certificate issued (lessons, quizzes and tasks done)")}</table>`;

  const cards = [[n.enrolled, "Enrolled"], [`${pct(n.started, n.enrolled)}%`, "Start rate"], [`${pct(n.day3, n.enrolled)}%`, `Day ${day3At} survival`], [`${pct(n.finished, n.enrolled)}%`, "Finish rate"]]
    .concat(onPlan ? [[byDeadline, `Finished by ${prettyDate(p.finishBy).replace(/^\w+ /, "")} (get the guide)`]] : [])
    .map(([v, l]) => `<div class="card"><b style="font:600 1.8rem var(--head);display:block">${v}</b>${l}</div>`).join("");

  const drop = `<table><tr><th>Lesson</th><th>Learners who completed it</th></tr>${lessons.map((l, i) => { const v = byLesson.get(l.id) || 0; return `<tr><td class="small"><b>${i + 1}.</b> ${esc(l.title)}</td><td style="min-width:220px"><div class="bar" style="margin:6px 0 4px"><i style="width:${pct(v, n.enrolled)}%"></i></div><span class="small">${v} &middot; ${pct(v, n.enrolled)}%</span></td></tr>`; }).join("") || '<tr><td colspan="2" class="muted">No lessons yet.</td></tr>'}</table>`;

  const weeks = new Map();
  for (const r of rows) { const k = weekStart(r.created_at); const w = weeks.get(k) || { e: 0, s: 0, d: 0, f: 0 }; w.e++; if (r.done > 0) w.s++; if (r.done >= day3At) w.d++; if (r.cert_at) w.f++; weeks.set(k, w); }
  const cohort = `<table><tr><th>Week enrolled (from Monday)</th><th>Enrolled</th><th>Started</th><th>Day ${day3At}</th><th>Finished</th></tr>${[...weeks.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 12).map(([k, w]) => `<tr><td>${esc(k)}</td><td>${w.e}</td><td>${w.s} <span class="small muted">${pct(w.s, w.e)}%</span></td><td>${w.d} <span class="small muted">${pct(w.d, w.e)}%</span></td><td>${w.f} <span class="small muted">${pct(w.f, w.e)}%</span></td></tr>`).join("") || '<tr><td colspan="5" class="muted">No enrolments yet.</td></tr>'}</table>`;

  let nudges = "", guideBox = "";
  if (onPlan) {
    // For each nudge sent, did the learner do anything on the course within 48 hours?
    const { results: em } = await env.DB.prepare(`SELECT x.template, x.status, COUNT(*) AS n,
        SUM(CASE WHEN x.status = 'sent' AND (
          EXISTS (SELECT 1 FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = x.user_id AND l.course_id = ? AND p.completed_at > x.created_at AND p.completed_at <= datetime(x.created_at, '+48 hours'))
          OR EXISTS (SELECT 1 FROM quiz_attempts a JOIN modules m ON m.id = a.module_id WHERE a.user_id = x.user_id AND m.course_id = ? AND a.created_at > x.created_at AND a.created_at <= datetime(x.created_at, '+48 hours'))
        ) THEN 1 ELSE 0 END) AS back
      FROM email_log x JOIN users u ON u.id = x.user_id
      WHERE (x.template LIKE 'ai7_%' OR (x.template = 'comeback' AND x.dedupe LIKE 'comeback:%:' || ? || ':%')) ${staffToo ? "" : "AND u.role = 'student'"}
      GROUP BY x.template, x.status`).bind(c.id, c.id, c.id).all();
    const label = { ai7_welcome: "1. Welcome and 7-day plan", ai7_reminder: "2. Reminder after a day away", ai7_midway: "3. Midway (3 of 7 done)", ai7_finish_by: `4. Finish by ${prettyDate(p.finishBy)}`, ai7_complete: "5. Completion", comeback: "Come back (after 7 days away)" };
    const agg = {};
    for (const r of em) { const a = agg[r.template] || (agg[r.template] = { sent: 0, failed: 0, skipped: 0, back: 0 }); a[r.status] = r.n; a.back += r.back || 0; }
    nudges = `<h2 style="font-size:1.4rem;margin:36px 0 6px">Nudge emails</h2><p class="small muted" style="margin-bottom:10px">"Came back" counts learners who completed a lesson or took a quiz within 48 hours of the email. Skipped means email was off, the learner opted out, or the template is turned off. Wording is editable in <a href="/admin/emails">Emails</a>.</p><table><tr><th>Email</th><th>Sent</th><th>Failed</th><th>Skipped</th><th>Came back in 48h</th></tr>${Object.keys(label).map((k) => { const a = agg[k] || { sent: 0, failed: 0, skipped: 0, back: 0 }; return `<tr><td>${k === "comeback" ? esc(label[k]) : `<a href="/admin/emails/${k}">${esc(label[k])}</a>`}</td><td>${a.sent}</td><td>${a.failed}</td><td>${a.skipped}</td><td>${k === "ai7_welcome" || k === "ai7_complete" ? '<span class="muted small">n/a</span>' : `${a.back} <span class="small muted">${pct(a.back, a.sent)}%</span>`}</td></tr>`; }).join("")}</table>`;
    const have = storageReady(env) ? await env.FILES.head(GUIDE_KEY).catch(() => null) : null;
    guideBox = `<h2 style="font-size:1.4rem;margin:36px 0 6px">Free guide for finishers</h2><p class="small muted" style="margin-bottom:10px">Learners who finish by ${esc(prettyDate(p.finishBy))} get a link to <a href="${GUIDE_PATH}">${GUIDE_PATH}</a> in their completion email. Only they (and staff) can open it.</p><form method="post" action="/admin/funnel/guide" enctype="multipart/form-data" class="card">${csrf(ctx.session)}<p style="margin-bottom:10px">${have ? `<span class="pill free">uploaded</span> ${Math.round(have.size / 1024)} KB, ${esc(String(have.uploaded?.toISOString?.() || "").slice(0, 16).replace("T", " "))} UTC` : '<span class="pill paid">not uploaded yet</span> Finishers will see "almost ready" until you upload it.'}</p><label for="gf">${have ? "Replace the PDF" : "Upload the PDF"}</label><input id="gf" type="file" name="file" accept=".pdf,application/pdf" required><p style="margin-top:12px"><button class="btn sm" type="submit">Upload</button></p></form>`;
  }

  const picker = `<form method="get" action="/admin/funnel" class="row" style="margin:14px 0 4px;gap:10px;flex-wrap:wrap"><select name="course" aria-label="Course" style="width:auto">${courses.map((x) => `<option value="${x.id}" ${x.id === c.id ? "selected" : ""}>${esc(x.title)}</option>`).join("")}</select><label style="display:flex;gap:8px;align-items:center;margin:0;font-weight:500"><input type="checkbox" name="staff" value="1" ${staffToo ? "checked" : ""} style="width:auto"> Include staff accounts</label><button class="btn sec sm" type="submit">Show</button></form>`;
  const body = wrap(`${head}<p class="muted">Where learners stop. Staff test accounts are left out unless you tick the box.</p>${picker}<div class="grid g3" style="margin:18px 0">${cards}</div>${funnel}<h2 style="font-size:1.4rem;margin:36px 0 10px">Lesson by lesson</h2>${drop}<h2 style="font-size:1.4rem;margin:36px 0 10px">By week of enrolment</h2>${cohort}${nudges}${guideBox}<p class="small muted" style="margin-top:24px">The academy records completed lessons, not page views, so "started" means a learner marked lesson 1 (or any lesson) complete.</p>`);
  return render({ ...ctx, title: "Completion funnel | Academy", robots: "noindex", body });
}
