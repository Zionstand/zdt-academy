// Learner-facing pages: catalog, course, lesson player, dashboard, auth.
import { esc, redirect } from "../shared/html.js";
import * as A from "../shared/auth.js";
import { renderMarkdown } from "../shared/markdown.js";
import { render, csrf, videoEmbed, ngn, nonce } from "./ui.js";
import { payCta, payFormHosts, payEnabled, checkout } from "./pay.js";
import { certificateFor } from "./learning.js";
import { linkedinButtons } from "./linkedin.js";
import { courseComments } from "./feedback.js";
import { sendTemplate, siteUrl, later, mailMode } from "./mail.js";
import { isPlanCourse, sendPlanWelcome, afterLessonDone, guideEarned } from "./nudges.js";
import { checkBadges, badgeNote, dashboardShelf } from "./badges.js";
import { activityCard } from "./activities.js";
import { lessonDownloads, courseResources } from "./files.js";
import { itemPath, guideReady } from "./guides.js";
import { coverArt } from "./design/components.js";
import { trackCode, CHECK, LOCK } from "./design/art.js";
import { LAUNCH, trackFor, daysLeft } from "./catalog.js";

const isStaff = (s) => !!s && (s.user.role === "admin" || s.user.role === "instructor");
// Only same-site paths (re-checked after URL normalization), with flash query params stripped.
const safeNext = (n) => {
  if (typeof n !== "string" || !/^\/(?![/\\])/.test(n)) return "/dashboard";
  try {
    const u = new URL(n, "https://x.invalid");
    if (u.origin !== "https://x.invalid" || !/^\/(?![/\\])/.test(u.pathname)) return "/dashboard";
    u.searchParams.delete("ok"); u.searchParams.delete("err");
    return u.pathname + u.search + u.hash;
  } catch { return "/dashboard"; }
};
const iters = (env) => Number(env.AUTH_ITERATIONS) || A.DEFAULT_ITERATIONS;
export const audit = (env, uid, action, detail = "") => env.DB.prepare("INSERT INTO audit (user_id, action, detail) VALUES (?, ?, ?)").bind(uid, action, String(detail).slice(0, 300)).run().catch(() => {});
const noCookie = (res) => res;

export async function curriculum(env, courseId) {
  const { results: mods } = await env.DB.prepare("SELECT m.id, m.title, (m.assignment_md != '' OR EXISTS (SELECT 1 FROM quiz_questions q WHERE q.module_id = m.id)) AS checkpoint FROM modules m WHERE m.course_id = ? ORDER BY m.position, m.id").bind(courseId).all();
  const { results: les } = await env.DB.prepare("SELECT id, module_id, title, free_preview, duration_min FROM lessons WHERE course_id = ? ORDER BY position, id").bind(courseId).all();
  return mods.map((m) => ({ ...m, lessons: les.filter((l) => l.module_id === m.id) }));
}

export async function enrolled(env, session, courseId) {
  if (!session) return false;
  if (isStaff(session)) return true;
  return !!(await env.DB.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ?").bind(session.user.id, courseId).first());
}

const courseCover = (c) => `<div class="cover">${coverArt(c)}</div>`;

// ---------- course ----------
export async function coursePage(env, ctx, slug) {
  const c = await env.DB.prepare("SELECT * FROM courses WHERE slug = ?").bind(slug).first();
  if (!c || (c.status !== "published" && !isStaff(ctx.session))) return notFound(ctx);
  if (c.kind === "guide") return redirect(itemPath(c));
  const curr = await curriculum(env, c.id);
  const has = await enrolled(env, ctx.session, c.id);
  const done = new Set();
  if (ctx.session) {
    const { results } = await env.DB.prepare("SELECT p.lesson_id FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = ? AND l.course_id = ?").bind(ctx.session.user.id, c.id).all();
    results.forEach((r) => done.add(r.lesson_id));
  }
  const all = curr.flatMap((m) => m.lessons);
  const next = all.find((l) => !done.has(l.id)) || all[0];
  let cta;
  if (has && next) cta = `<a class="btn block" href="/learn/${esc(c.slug)}/${next.id}">${done.size ? "Continue learning" : "Start course"}</a>`;
  else if (c.price_ngn > 0) cta = payCta(env, ctx, c);
  else if (!ctx.session) cta = `<a class="btn block" href="/signup?next=${encodeURIComponent("/courses/" + c.slug)}">Sign up to start, free</a><p class="rail-x small muted">Already have an account? <a href="/login?next=${encodeURIComponent("/courses/" + c.slug)}">Log in</a></p>`;
  else cta = `<form method="post" action="/courses/${esc(c.slug)}/enroll">${csrf(ctx.session)}<button class="btn block" type="submit">Start course, free</button></form>`;
  const two = (n) => String(n).padStart(2, "0");
  const t = trackFor(c.slug);
  const mins = all.reduce((s, l) => s + (Number(l.duration_min) || 0), 0);
  const syll = curr.map((m, mi) => {
    const mm = m.lessons.reduce((s, l) => s + (Number(l.duration_min) || 0), 0);
    const rows = m.lessons.map((l, li) => {
      const open = has || l.free_preview;
      const title = open ? `<a href="/learn/${esc(c.slug)}/${l.id}">${esc(l.title)}</a>` : `<span>${esc(l.title)}</span>`;
      const tag = done.has(l.id) ? `<span class="ls-done" title="Completed">${CHECK}<span class="vh">Completed</span></span>` : l.free_preview && !has ? `<span class="tag tag--prev">Preview</span>` : !has ? `<span class="ls-lock" title="Enrol to unlock">${LOCK}<span class="vh">Locked</span></span>` : "";
      return `<li class="ls${done.has(l.id) ? " is-done" : ""}"><span class="micro ls-n">${two(mi + 1)}.${two(li + 1)}</span><span class="ls-t">${title}</span>${tag}<span class="micro ls-d">${l.duration_min ? l.duration_min + " min" : ""}</span></li>`;
    }).join("");
    const cp = m.checkpoint ? `<li class="ls ls--cp"><span class="micro ls-n">${two(mi + 1)}.CP</span><span class="ls-t">${has ? `<a href="/learn/${esc(c.slug)}/m/${m.id}">Checkpoint: quiz and assignment</a>` : "<span>Checkpoint: quiz and assignment</span>"}</span>${!has ? `<span class="ls-lock">${LOCK}<span class="vh">Locked</span></span>` : ""}<span class="micro ls-d">Checkpoint</span></li>` : "";
    return `<li class="mod" data-reveal><header class="mod-h"><span class="micro">Module ${two(mi + 1)}</span><h3>${esc(m.title)}</h3><span class="micro">${m.lessons.length} lesson${m.lessons.length === 1 ? "" : "s"}${mm ? ` &middot; ${mm} min` : ""}</span></header><ol class="lessons">${rows}${cp}</ol></li>`;
  }).join("");
  const pct = all.length ? Math.round((done.size / all.length) * 100) : 0;
  const cert = has && ctx.session ? await certificateFor(env, ctx.session.user, c) : null;
  if (cert) cta = `<a class="btn block" href="/certificates/${esc(cert.code)}">${cert.needs_rating ? "Get" : "View"} your certificate</a>${cert.needs_rating ? "" : `<div class="rail-li">${linkedinButtons(env, { ...cert, course_title: c.title }, { compact: true })}</div>`}${isPlanCourse(env, c.slug) && guideEarned(env, cert.issued_at) ? '<p class="rail-x"><a href="/rewards/starter-guide"><b>Download your free AI Starter Guide</b></a></p>' : ""}<p class="rail-x"><a href="/learn/${esc(c.slug)}/${(all[0] || {}).id}">Review the lessons</a></p>`;
  const freeUntil = c.slug === LAUNCH.freeCourse && !(c.price_ngn > 0) && daysLeft(LAUNCH.freeUntil) >= 0;
  const paid = c.price_ngn > 0;
  const trust = [...(paid ? (payEnabled(env) ? ["Secure checkout by Paystack", "Card, bank transfer or USSD"] : ["Enrolment confirmed by our team"]) : ["No payment details needed"]), "Certificate with public verification", "Works on your phone, text and video"];
  const heroCta = !has && !paid && !cert ? `<div class="cd-hero-cta">${ctx.session ? `<form method="post" action="/courses/${esc(c.slug)}/enroll">${csrf(ctx.session)}<button class="btn" type="submit">${freeUntil ? "Start free now" : "Start course, free"}</button></form>` : `<a class="btn" href="/signup?next=${encodeURIComponent("/courses/" + c.slug)}">${freeUntil ? "Start free now" : "Sign up to start, free"}</a>`}<span class="micro">${freeUntil ? `Open now. No start date. Free until ${esc(LAUNCH.freeUntilLabel)}.` : "No payment details needed"}</span></div>` : "";
  const tele = [["Lessons", two(all.length)], ...(mins ? [["Total time", `${mins} min`]] : []), ["Level", c.level || "All levels"], ["Tuition", paid ? ngn(c.price_ngn) : "Free"], ["Certificate", "Included"]];
  const body = `<section class="ch ch--void cd-hero"><div class="stage-grid" aria-hidden="true"></div><div class="wrap cd-hero-in"><div class="cd-copy"><p class="micro crumbs"><a href="/courses">Catalogue</a><span>/</span>${t ? `<a href="/courses#track-${t.id}">${trackCode(t.id)} ${esc(t.title)}</a>` : "<span>Course</span>"}${c.status !== "published" ? `<span class="tag tag--draft">Draft, staff only</span>` : ""}</p>${freeUntil ? `<p class="free-flag"><b>Free</b><span>until ${esc(LAUNCH.freeUntilLabel)}, then paid</span></p>` : ""}<h1 class="t-display">${esc(c.title)}</h1><p class="lead">${esc(c.summary)}</p>${heroCta}</div><div class="cd-cover" data-reveal>${coverArt(c)}</div></div>
<div class="wrap"><dl class="tele-strip">${tele.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></div></section>
<div class="ch ch--paper cd"><div class="wrap cd-grid"><div class="cd-main">${c.description_md ? `<section aria-labelledby="about-h"><p class="micro cd-k">About this course</p><h2 id="about-h" class="vh">About this course</h2><div class="prose">${renderMarkdown(c.description_md)}</div></section>` : ""}
<section class="cd-syll" aria-labelledby="curr-h"><header class="cd-syll-h"><p class="micro cd-k">Curriculum</p><h2 id="curr-h">The syllabus</h2><p class="micro">${curr.length} module${curr.length === 1 ? "" : "s"} &middot; ${all.length} lesson${all.length === 1 ? "" : "s"}${mins ? ` &middot; ${mins} min` : ""}</p></header>${syll ? `<ol class="mods">${syll}</ol>` : '<p class="muted">Lessons are being added.</p>'}</section>${await courseResources(env, c.id, has)}${await courseComments(env, c.id)}</div>
<aside class="rail" aria-label="Enrolment"><div class="rail-in">${has && all.length ? `<div class="rail-prog"><p class="micro">Your progress <b>${pct}%</b></p><div class="bar"><i style="width:${pct}%"></i></div></div>` : !paid ? `<p class="rail-price">Free</p>${freeUntil ? `<p class="micro rail-until">Until ${esc(LAUNCH.freeUntilLabel)}, then paid</p>` : ""}` : ""}${cta}<ul class="trust">${trust.map((x) => `<li>${CHECK}<span>${x}</span></li>`).join("")}</ul>${paid ? `<p class="rail-legal">Before you pay, read our <a href="/refunds">refund policy</a> and <a href="/terms">terms</a>.</p>` : ""}</div></aside></div></div>`;
  return render({ ...ctx, bodyClass: "pg-course", title: `${c.title} | Zionstand Academy`, desc: c.summary, body, robots: c.status === "published" ? "" : "noindex", formHosts: payFormHosts(env) });
}

export async function enroll(env, ctx, slug) {
  const c = await env.DB.prepare("SELECT id, slug, title, price_ngn, kind FROM courses WHERE slug = ? AND status = 'published'").bind(slug).first();
  if (!c) return notFound(ctx);
  if (c.price_ngn > 0) return redirect(itemPath(c));
  if (c.kind === "guide" && !(await guideReady(env, c.id))) return redirect(itemPath(c)); // the page says "Available soon"
  const ins = await env.DB.prepare("INSERT OR IGNORE INTO enrollments (user_id, course_id, source) VALUES (?, ?, 'free')").bind(ctx.session.user.id, c.id).run();
  if (c.kind === "guide") {
    if (ins.meta?.changes) await later(ctx, sendTemplate(env, "guide_ready", ctx.session.user, { guide: c.title, link: siteUrl(env) + itemPath(c) }, { dedupe: `enrolled:${ctx.session.user.id}:${c.id}` }));
    return redirect(itemPath(c));
  }
  const first = await env.DB.prepare("SELECT id FROM lessons WHERE course_id = ? ORDER BY (SELECT position FROM modules m WHERE m.id = lessons.module_id), position, id LIMIT 1").bind(c.id).first();
  if (ins.meta?.changes && isPlanCourse(env, slug)) await later(ctx, sendPlanWelcome(env, ctx.session.user, { id: c.id, title: c.title, slug }));
  else if (ins.meta?.changes) await later(ctx, sendTemplate(env, "enrolled", ctx.session.user, { course: c.title, link: `${siteUrl(env)}${first ? `/learn/${slug}/${first.id}` : `/courses/${slug}`}` }, { dedupe: `enrolled:${ctx.session.user.id}:${c.id}` }));
  return redirect(first ? `/learn/${slug}/${first.id}` : `/courses/${slug}`);
}

// ---------- lesson ----------
export async function lessonPage(env, ctx, slug, lessonId) {
  const c = await env.DB.prepare("SELECT * FROM courses WHERE slug = ?").bind(slug).first();
  if (!c || (c.status !== "published" && !isStaff(ctx.session))) return notFound(ctx);
  const lesson = await env.DB.prepare("SELECT * FROM lessons WHERE id = ? AND course_id = ?").bind(lessonId, c.id).first();
  if (!lesson) return notFound(ctx);
  const has = await enrolled(env, ctx.session, c.id);
  if (!has && !lesson.free_preview) {
    if (!ctx.session) return redirect(`/login?next=${encodeURIComponent(`/learn/${slug}/${lessonId}`)}`);
    return redirect(`/courses/${slug}`);
  }
  const curr = await curriculum(env, c.id);
  const flat = curr.flatMap((m) => m.lessons);
  const i = flat.findIndex((l) => l.id === lesson.id);
  const prev = flat[i - 1], next = flat[i + 1];
  const done = new Set();
  if (ctx.session) {
    const { results } = await env.DB.prepare("SELECT p.lesson_id FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = ? AND l.course_id = ?").bind(ctx.session.user.id, c.id).all();
    results.forEach((r) => done.add(r.lesson_id));
  }
  const side = curr.map((m) => `<h4>${esc(m.title)}</h4>${m.lessons.map((l) => `<a href="/learn/${esc(slug)}/${l.id}" class="${l.id === lesson.id ? "on" : ""}"${l.id === lesson.id ? ' aria-current="page"' : ""}><span class="tick">${done.has(l.id) ? "&#10003;" : ""}</span>${esc(l.title)}</a>`).join("")}${m.checkpoint && has ? `<a href="/learn/${esc(slug)}/m/${m.id}"><span class="tick">&#9998;</span>Checkpoint: quiz and assignment</a>` : ""}`).join("");
  const mod = curr.find((m) => m.id === lesson.module_id);
  const toCheckpoint = has && mod && mod.checkpoint && mod.lessons[mod.lessons.length - 1]?.id === lesson.id;
  const isDone = done.has(lesson.id);
  const complete = has && ctx.session
    ? `<form method="post" action="/learn/${esc(slug)}/${lesson.id}/complete" style="display:inline">${csrf(ctx.session)}<button class="btn ${isDone ? "sec" : ""}" type="submit">${isDone ? "Completed. Undo" : "Mark complete"}</button></form>`
    : `<a class="btn" href="/courses/${esc(slug)}">Enrol to track progress</a>`;
  const body = `<section class="section"><div class="wrap"><p class="small"><a href="/courses/${esc(slug)}">&larr; ${esc(c.title)}</a></p><div class="lesson-layout" style="margin-top:14px"><nav class="syll" aria-label="Course lessons"><details open class="syll-d"><summary>Course lessons</summary>${side}</details></nav><article><h1 style="font-size:clamp(1.6rem,3.4vw,2.4rem);margin-bottom:18px">${esc(lesson.title)}</h1>${videoEmbed(lesson.video_url)}${mod && mod.lessons[0]?.id === lesson.id ? activityCard(slug, curr.indexOf(mod) + 1) : ""}<div class="prose lesson-prose">${renderMarkdown(lesson.body_md)}</div>${await lessonDownloads(env, lesson.id, has)}<div class="row sb" style="margin-top:32px;padding-top:18px;border-top:1px solid #d8d3c8"><div>${prev && (has || prev.free_preview) ? `<a class="btn sec sm" href="/learn/${esc(slug)}/${prev.id}">&larr; Previous</a>` : ""}</div><div class="row">${complete}${toCheckpoint ? `<a class="btn sm" href="/learn/${esc(slug)}/m/${mod.id}">Module checkpoint &rarr;</a>` : next && (has || next.free_preview) ? `<a class="btn sm" href="/learn/${esc(slug)}/${next.id}">Next &rarr;</a>` : ""}</div></div></article></div></div></section>`;
  return render({ ...ctx, title: `${lesson.title} | ${c.title}`, body, desc: c.summary });
}

export async function toggleComplete(env, ctx, slug, lessonId) {
  const l = await env.DB.prepare("SELECT l.id, l.course_id, l.module_id FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ? AND c.slug = ?").bind(lessonId, slug).first();
  if (!l || !(await enrolled(env, ctx.session, l.course_id))) return notFound(ctx);
  const done = await env.DB.prepare("SELECT 1 FROM progress WHERE user_id = ? AND lesson_id = ?").bind(ctx.session.user.id, l.id).first();
  if (done) await env.DB.prepare("DELETE FROM progress WHERE user_id = ? AND lesson_id = ?").bind(ctx.session.user.id, l.id).run();
  else await env.DB.prepare("INSERT OR IGNORE INTO progress (user_id, lesson_id) VALUES (?, ?)").bind(ctx.session.user.id, l.id).run();
  if (!done) {
    await later(ctx, afterLessonDone(env, ctx.session.user, l.course_id, slug).catch((e) => console.error("midway email", e?.message)));
    // Issue the certificate now if this was the last thing left, so issued_at is the day the course was finished.
    const course = await env.DB.prepare("SELECT id, slug, title FROM courses WHERE id = ?").bind(l.course_id).first();
    if (course) await certificateFor(env, ctx.session.user, course);
    const note = badgeNote(await checkBadges(env, ctx.session.user));
    const q = note ? `?ok=${encodeURIComponent(note)}` : "";
    const { results } = await env.DB.prepare("SELECT l2.id FROM lessons l2 WHERE l2.course_id = ? ORDER BY (SELECT position FROM modules m WHERE m.id = l2.module_id), l2.position, l2.id").bind(l.course_id).all();
    const idx = results.findIndex((r) => r.id === l.id);
    const lastInModule = await env.DB.prepare("SELECT id FROM lessons WHERE module_id = ? ORDER BY position DESC, id DESC LIMIT 1").bind(l.module_id).first();
    if (lastInModule && lastInModule.id === l.id && (await env.DB.prepare("SELECT 1 FROM modules m WHERE m.id = ? AND (m.assignment_md != '' OR EXISTS (SELECT 1 FROM quiz_questions q WHERE q.module_id = m.id))").bind(l.module_id).first())) return redirect(`/learn/${slug}/m/${l.module_id}${q}`);
    if (results[idx + 1]) return redirect(`/learn/${slug}/${results[idx + 1].id}${q}`);
    if (q) return redirect(`/learn/${slug}/${l.id}${q}`);
  }
  return redirect(`/learn/${slug}/${l.id}`);
}

// ---------- dashboard ----------
export async function dashboard(env, ctx) {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.slug, c.title, c.summary, c.cover, c.kind,
      (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS total,
      (SELECT COUNT(*) FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = ? AND l.course_id = c.id) AS done,
      (SELECT code FROM certificates ce WHERE ce.user_id = ? AND ce.course_id = c.id) AS cert
     FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE e.user_id = ? AND c.status = 'published' ORDER BY e.created_at DESC`,
  ).bind(ctx.session.user.id, ctx.session.user.id, ctx.session.user.id).all();
  const guides = results.filter((c) => c.kind === "guide"), mine = results.filter((c) => c.kind !== "guide");
  const shelf = guides.length ? `<h2 style="margin:40px 0 16px;font-size:1.6rem">My guides</h2><div class="grid g3">${guides.map((c) => `<a class="card" href="${esc(itemPath(c))}"><h3>${esc(c.title)}</h3><p class="small muted" style="margin-top:10px">Open to download your copy</p></a>`).join("")}</div>` : "";
  const list = mine.length
    ? `<div class="grid g3">${mine.map((c) => { const pct = c.total ? Math.round((c.done / c.total) * 100) : 0; return `<a class="card" href="/courses/${esc(c.slug)}">${courseCover(c)}<h3>${esc(c.title)}</h3><div class="bar" style="margin:14px 0 6px"><i style="width:${pct}%"></i></div><span class="small muted">${c.done} of ${c.total} lessons &middot; ${pct}%${c.cert ? " &middot; certificate earned" : ""}</span></a>`; }).join("")}</div>`
    : `<div class="card" style="text-align:center;padding:40px"><h3>You have not started a course yet</h3><p class="muted" style="margin:8px 0 18px">Pick a course and start learning.</p><a class="btn" href="/">Browse courses</a></div>`;
  return render({ ...ctx, title: "My learning | Zionstand Academy", robots: "noindex", body: `<section class="section"><div class="wrap"><h1 style="font-size:2rem;margin-bottom:6px">My learning</h1><p class="muted" style="margin-bottom:24px">Welcome${ctx.session.user.name ? ", " + esc(ctx.session.user.name) : ""}. <a href="/orders">My payments</a></p>${await dashboardShelf(env, ctx.session.user.id)}${list}${shelf}</div></section>` });
}

// ---------- auth ----------
const box = (inner) => `<div class="authbox"><div class="card">${inner}</div></div>`;

export function loginPage(ctx, { next = "", msg = "", email = "", status = 200, headers = {} } = {}) {
  return render({ ...ctx, status, headers, title: "Log in | Zionstand Academy", robots: "noindex", body: box(`<h1 style="font-size:1.7rem">Log in</h1>${msg ? `<div class="flash err" role="alert" style="margin-top:12px">${esc(msg)}</div>` : ""}<form method="post" action="/login"><input type="hidden" name="next" value="${esc(next)}"><label for="e">Email</label><input id="e" type="email" name="email" value="${esc(email)}" autocomplete="username" required autofocus><label for="p">Password</label><input id="p" type="password" name="password" autocomplete="current-password" required><p style="margin-top:20px"><button class="btn" type="submit">Log in</button></p></form><p class="small muted" style="margin-top:16px">New here? <a href="/signup${next ? "?next=" + encodeURIComponent(next) : ""}">Create a free account</a>. <a href="/forgot">Forgot your password?</a></p>`) });
}

export async function loginPost(request, env, ctx) {
  if (!A.originOk(request)) return new Response("Forbidden", { status: 403 });
  const f = await request.formData();
  const email = String(f.get("email") || "").trim().toLowerCase().slice(0, 200), pw = String(f.get("password") || "").slice(0, 300), next = safeNext(f.get("next"));
  const kIp = "ip:" + A.clientIp(request);
  const validEmail = A.emailOk(email);
  // Enforce IP rate limit (password spraying) and stateful account lockout (distributed brute-force) together.
  const [ipLimited, lock] = await Promise.all([
    A.rateLimited(env.DB, kIp, 15),
    validEmail ? A.getAccountLockout(env.DB, email) : Promise.resolve({ locked: false, retryAfter: 0 }),
  ]);
  if (ipLimited || lock.locked) {
    const retryAfter = Math.max(ipLimited ? 900 : 0, lock.retryAfter || 0, 1);
    return loginPage(ctx, { next, email, msg: "Too many failed sign-in attempts. Please wait and try again, or reset your password.", status: 429, headers: { "retry-after": String(retryAfter) } });
  }
  const u = validEmail ? await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first() : null;
  const ok = u ? await A.verifyPassword(pw, u) : (await A.dummyVerify(pw), false);
  if (!ok) {
    await A.recordFailure(env.DB, kIp);
    const nextLock = validEmail ? await A.recordAccountFailure(env.DB, email) : { locked: false, justLocked: false, retryAfter: 0, lockoutCount: 0, durationSec: 0 };
    if (nextLock.justLocked && u) {
      await audit(env, u.id, "account_locked", `${email} (${nextLock.lockoutCount}x, ${Math.round(nextLock.durationSec / 60)}m)`);
    }
    if (nextLock.locked) {
      return loginPage(ctx, { next, email, msg: "Too many failed sign-in attempts. Please wait and try again, or reset your password.", status: 429, headers: { "retry-after": String(Math.max(1, nextLock.retryAfter)) } });
    }
    return loginPage(ctx, { next, email, msg: "Email or password is not right. Check both and try again.", status: 401 });
  }
  await A.clearAccountLockout(env.DB, email);
  const token = await A.createSession(env.DB, u.id, u.pw_hash);
  if (!token) return loginPage(ctx, { next, email, msg: "Your password was just changed. Log in with the new one.", status: 401 });
  return redirect(next, 303, { "set-cookie": A.sessionCookie(token) });
}

// ---------- which course a sign-up is for ----------
// A course page or lesson opened while logged out is remembered in a cookie for a week, so sign-up still knows the
// course when the visitor gets there another way ("Start free" in the header, the home page, or a visit days later).
export const COURSE_COOKIE = "__Host-course";
const courseCookie = (slug, maxAge) => `${COURSE_COOKIE}=${slug}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
export function rememberCourse(ctx, res, slug) {
  if (ctx.session || res.status === 404) return res;
  const h = new Headers(res.headers);
  h.append("set-cookie", courseCookie(slug, 60 * 60 * 24 * 7));
  return new Response(res.body, { status: res.status, headers: h });
}
// "/courses/<slug>" and "/learn/<slug>/..." and "/guides/<slug>", with or without a query string such as ?utm_source=...
async function courseFromPath(env, path) {
  const m = /^\/(?:courses|learn|guides)\/([a-z0-9-]{1,120})(?:[/?#]|$)/.exec(path || "");
  return m ? env.DB.prepare("SELECT slug, title, price_ngn, kind FROM courses WHERE slug = ? AND status = 'published'").bind(m[1]).first() : null;
}
// A "next" in the link wins. The remembered course only fills in when the link names no destination.
export async function signupGet(request, env, ctx, next) {
  const slug = next ? "" : A.parseCookies(request)[COURSE_COOKIE] || "";
  if (/^[a-z0-9-]{1,120}$/.test(slug) && (await courseFromPath(env, `/courses/${slug}`))) next = `/courses/${slug}`;
  return signupPage(env, ctx, { next });
}

export async function signupPage(env, ctx, { next = "", msg = "", v = {}, status = 200 } = {}) {
  const c = await courseFromPath(env, next);
  const pays = !!c && c.price_ngn > 0, guide = !!c && c.kind === "guide";
  const intro = !c ? "Free courses are open to everyone."
    : `${pays ? `You are ${guide ? "buying" : "joining"} <b>${esc(c.title)}</b> (${ngn(c.price_ngn)}). ${payEnabled(env) ? `Next step: secure payment by Paystack. Read our <a href="/refunds" target="_blank" rel="noopener">refund policy</a> before you pay.` : `Create your account first, then request access on the ${guide ? "guide" : "course"} page.`}` : guide ? `Your free copy of <b>${esc(c.title)}</b> is ready as soon as you have an account.` : `You are joining <b>${esc(c.title)}</b>, free. We enrol you as soon as your account is ready.`} <a href="/signup?next=%2Fdashboard">Just create an account</a>`;
  const button = !c ? "Create account" : !pays ? (guide ? "Create account and download" : "Create account and start") : payEnabled(env) ? "Create account and pay" : "Create account";
  return render({ ...ctx, status, formHosts: pays ? payFormHosts(env) : "", title: "Create your account | Zionstand Academy", robots: "noindex", body: box(`<h1 style="font-size:1.7rem">Create your free account</h1><p class="muted small" style="margin-top:6px">${intro}</p>${msg ? `<div class="flash err" role="alert" style="margin-top:12px">${esc(msg)}</div>` : ""}<form method="post" action="/signup"><input type="hidden" name="next" value="${esc(next)}"><label for="n">Your name</label><input id="n" type="text" name="name" value="${esc(v.name || "")}" autocomplete="name" required><label for="e">Email</label><input id="e" type="email" name="email" value="${esc(v.email || "")}" autocomplete="username" required><label for="ph">WhatsApp number <small class="muted">(optional, for class reminders)</small></label><input id="ph" type="tel" name="phone" value="${esc(v.phone || "")}" inputmode="tel" autocomplete="tel" placeholder="+234 803 000 0000" maxlength="30"><label for="p">Password (10 characters or more)</label><input id="p" type="password" name="password" autocomplete="new-password" minlength="10" required><label class="check"><input type="checkbox" name="consent" value="1"${v.consent ? " checked" : ""} required> <span>I agree to the <a href="/terms" target="_blank" rel="noopener">terms</a> and <a href="/privacy" target="_blank" rel="noopener">privacy notice</a>, and to get emails about my courses. I can turn off reminders at any time in my account.</span></label><input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px"><p style="margin-top:20px"><button class="btn" type="submit">${button}</button></p></form><p class="small muted" style="margin-top:16px">Already registered? <a href="/login${next ? "?next=" + encodeURIComponent(next) : ""}">Log in</a></p>`) });
}

export async function signupPost(request, env, ctx) {
  if (!A.originOk(request)) return new Response("Forbidden", { status: 403 });
  const f = await request.formData();
  const next = safeNext(f.get("next")), name = String(f.get("name") || "").trim().slice(0, 100), email = String(f.get("email") || "").trim().toLowerCase(), pw = String(f.get("password") || "");
  const phone = String(f.get("phone") || "").trim().replace(/\s+/g, " ").slice(0, 30), consent = f.get("consent") === "1";
  const v = { name, email, phone, consent };
  if (f.get("website")) return redirect("/");
  const k = "su:" + A.clientIp(request);
  if (await A.rateLimited(env.DB, k, 6, 3600)) return signupPage(env, ctx, { next, v, msg: "Too many sign-ups from this network. Try again in an hour.", status: 429 });
  if (!name) return signupPage(env, ctx, { next, v, msg: "Enter your name.", status: 400 });
  if (!A.emailOk(email)) return signupPage(env, ctx, { next, v, msg: "Enter a valid email address.", status: 400 });
  const prob = A.passwordProblem(pw);
  if (prob) return signupPage(env, ctx, { next, v, msg: prob, status: 400 });
  if (phone && !/^\+?[0-9 ()-]{7,30}$/.test(phone)) return signupPage(env, ctx, { next, v, msg: "Enter a WhatsApp number with digits only, like +234 803 000 0000, or leave it empty.", status: 400 });
  if (!consent) return signupPage(env, ctx, { next, v, msg: "Please tick the box to agree to the terms and privacy notice.", status: 400 });
  await A.recordFailure(env.DB, k);
  if (await env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first()) return signupPage(env, ctx, { next, v, msg: "That email already has an account. Try logging in.", status: 409 });
  const h = await A.hashPassword(pw, iters(env));
  const r = await env.DB.prepare("INSERT INTO users (email, name, pw_hash, pw_salt, iterations, role, phone, consent_at) VALUES (?, ?, ?, ?, ?, 'student', ?, datetime('now'))").bind(email, name, h.hash, h.salt, h.iterations, phone).run();
  await audit(env, r.meta.last_row_id, "signup", email);
  await later(ctx, sendTemplate(env, "welcome", { id: r.meta.last_row_id, email, name }, { link: `${siteUrl(env)}/` }, { dedupe: `welcome:${r.meta.last_row_id}` }));
  const cookie = A.sessionCookie(await A.createSession(env.DB, r.meta.last_row_id));
  const go = (to) => {
    const res = redirect(to, 303, { "set-cookie": cookie });
    res.headers.append("set-cookie", courseCookie("", 0));
    return res;
  };
  // Signed up for a course: a free one enrols straight away and opens the lesson; a paid one goes on to its checkout
  // and never enrols before payment.
  try {
    const c = await courseFromPath(env, next);
    const as = { ...ctx, session: { user: { id: r.meta.last_row_id, email, name, role: "student" } } };
    if (c && c.price_ngn > 0) return go(payEnabled(env) ? (await checkout(request, env, as, c.slug)).headers.get("location") : `/courses/${c.slug}`);
    if (c) {
      const first = (await enroll(env, as, c.slug)).headers.get("location");
      return go(next.startsWith("/learn/") ? next : first || next);
    }
  } catch (e) {
    console.error("signup course step failed", next, e && e.message); // the account exists: still sign them in
  }
  return go(next);
}

// These pages carry a one-time token in their address, so it must never reach another site. "same-origin" does that and,
// unlike "no-referrer", still lets browsers send the real Origin on the form post, which originOk() needs.
const TOKEN_PAGE = { "referrer-policy": "same-origin" };
export async function setupGet(request, env, ctx, url, reset) {
  const k = `sg:${A.clientIp(request)}`;
  if (await A.rateLimited(env.DB, k, 30, 3600)) return render({ ...ctx, status: 429, title: "Too many attempts", robots: "noindex", headers: TOKEN_PAGE, body: box(`<h1 style="font-size:1.6rem">Too many attempts</h1><p class="muted" style="margin-top:8px">Please try again in an hour.</p>`) });
  await A.recordFailure(env.DB, k);
  const row = await A.findSetupToken(env.DB, url.searchParams.get("token") || "");
  if (!row) return render({ ...ctx, status: 410, title: "Link expired", robots: "noindex", headers: TOKEN_PAGE, body: box(`<h1 style="font-size:1.6rem">This link has expired</h1><p class="muted" style="margin-top:8px">Links work once and last 24 hours. Ask for a new one.</p>`) });
  return setupForm(ctx, url.searchParams.get("token"), reset);
}
function setupForm(ctx, token, reset, msg = "", v = {}) {
  return render({ ...ctx, status: msg ? 400 : 200, title: reset ? "Set a new password" : "Create your account", robots: "noindex", headers: TOKEN_PAGE, body: box(`<h1 style="font-size:1.6rem">${reset ? "Set a new password" : "Create your staff account"}</h1>${msg ? `<div class="flash err" role="alert" style="margin-top:12px">${esc(msg)}</div>` : ""}<form method="post" action="${reset ? "/reset" : "/setup"}"><input type="hidden" name="token" value="${esc(token)}">${reset ? "" : `<label for="n">Your name</label><input id="n" type="text" name="name" value="${esc(v.name || "")}" required><label for="e">Email</label><input id="e" type="email" name="email" value="${esc(v.email || "")}" autocomplete="username" required>`}<label for="p">New password (10 characters or more)</label><input id="p" type="password" name="password" autocomplete="new-password" minlength="10" required><label for="p2">Repeat password</label><input id="p2" type="password" name="password2" autocomplete="new-password" required><p style="margin-top:20px"><button class="btn" type="submit">${reset ? "Save password" : "Create account"}</button></p></form>`) });
}

export async function setupPost(request, env, ctx, reset) {
  if (!A.originOk(request)) return new Response("Forbidden", { status: 403 });
  const f = await request.formData();
  const token = String(f.get("token") || ""), pw = String(f.get("password") || ""), pw2 = String(f.get("password2") || "");
  // Setup and reset links are random, but cap guessing and form spam per connection anyway.
  const k = `${reset ? "rs" : "setup"}:${A.clientIp(request)}`;
  if (await A.rateLimited(env.DB, k, 20, 3600)) return render({ ...ctx, status: 429, title: "Too many attempts", body: box(`<h1 style="font-size:1.6rem">Too many attempts</h1><p class="muted" style="margin-top:8px">Please try again in an hour.</p>`) });
  await A.recordFailure(env.DB, k);
  const row = await A.findSetupToken(env.DB, token);
  if (!row) return render({ ...ctx, status: 410, title: "Link expired", body: box(`<h1 style="font-size:1.6rem">This link has expired</h1>`) });
  const isReset = row.role.startsWith("reset:");
  if (isReset !== reset) return render({ ...ctx, status: 400, title: "Invalid link", body: box(`<h1 style="font-size:1.6rem">This link is not valid here</h1>`) });
  const name = String(f.get("name") || "").trim().slice(0, 100), email = String(f.get("email") || "").trim().toLowerCase(), v = { name, email };
  const prob = A.passwordProblem(pw);
  if (prob) return setupForm(ctx, token, reset, prob, v);
  if (pw !== pw2) return setupForm(ctx, token, reset, "The two passwords do not match.", v);
  if (!reset) {
    if (!name) return setupForm(ctx, token, reset, "Enter your name.", v);
    if (!A.emailOk(email)) return setupForm(ctx, token, reset, "Enter a valid email address.", v);
    if (await env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first()) return setupForm(ctx, token, reset, "An account with that email already exists.", v);
  }
  if (!(await A.consumeSetupToken(env.DB, token))) return render({ ...ctx, status: 410, title: "Link used", body: box(`<h1 style="font-size:1.6rem">This link was already used</h1>`) });
  const h = await A.hashPassword(pw, iters(env));
  let uid;
  if (reset) {
    uid = Number(row.role.slice(6));
    const ru = await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(uid).first();
    await env.DB.prepare("UPDATE users SET pw_hash=?, pw_salt=?, iterations=? WHERE id=?").bind(h.hash, h.salt, h.iterations, uid).run();
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(uid).run();
    if (ru?.email) await A.clearAccountLockout(env.DB, ru.email);
    await audit(env, uid, "password_reset");
  } else {
    const r = await env.DB.prepare("INSERT INTO users (email, name, pw_hash, pw_salt, iterations, role) VALUES (?, ?, ?, ?, ?, ?)").bind(email, name, h.hash, h.salt, h.iterations, row.role === "admin" ? "admin" : "instructor").run();
    uid = r.meta.last_row_id;
    await audit(env, uid, "staff_created", email);
  }
  const session = await A.createSession(env.DB, uid, h.hash);
  if (!session) return redirect("/login?err=" + encodeURIComponent("Your password was changed again. Log in with the newest one."));
  return redirect(reset ? "/dashboard" : "/admin/", 303, { "set-cookie": A.sessionCookie(session) });
}

export async function accountPage(env, ctx, flash) {
  const u = await env.DB.prepare("SELECT email_opt_out FROM users WHERE id = ?").bind(ctx.session.user.id).first();
  const nameForm = `<form method="post" action="/account/name" class="card" style="margin-top:18px">${csrf(ctx.session)}<h2 style="font-size:1.2rem">Your name</h2><p class="small muted" style="margin:6px 0 4px">This is the name printed on certificates you earn from now on. Certificates already issued keep the name they were issued with.</p><label for="nm">Full name</label><input id="nm" type="text" name="name" value="${esc(ctx.session.user.name || "")}" maxlength="100" autocomplete="name" required><p style="margin-top:12px"><button class="btn sec" type="submit">Save name</button></p></form>`;
  const prefs = `<form method="post" action="/account/emails" class="card" style="margin-top:18px">${csrf(ctx.session)}<h2 style="font-size:1.2rem">Emails</h2><p class="small muted" style="margin:6px 0 4px">We always send account emails, such as receipts, password resets and your certificate.</p><label style="display:flex;gap:10px;align-items:flex-start;font-weight:400"><input type="checkbox" name="reminders" value="1" ${u && u.email_opt_out ? "" : "checked"} style="width:auto;margin-top:5px"> <span>Send me lesson reminders and news about my courses</span></label><p style="margin-top:14px"><button class="btn sec" type="submit">Save email settings</button></p></form>`;
  return render({ ...ctx, title: "Account | Zionstand Academy", robots: "noindex", flash, body: `<section class="section"><div class="wrap" style="max-width:520px"><h1 style="font-size:1.8rem">Account</h1><p class="muted">${esc(ctx.session.user.email)}</p>${nameForm}${prefs}<form method="post" action="/account" class="card" style="margin-top:18px"><h2 style="font-size:1.2rem">Change password</h2>${csrf(ctx.session)}<label for="c">Current password</label><input id="c" type="password" name="current" autocomplete="current-password" required><label for="n">New password (10 characters or more)</label><input id="n" type="password" name="password" autocomplete="new-password" minlength="10" required><label for="n2">Repeat new password</label><input id="n2" type="password" name="password2" autocomplete="new-password" required><p style="margin-top:18px"><button class="btn" type="submit">Change password</button></p></form></div></section>` });
}

export async function accountPost(env, ctx, f, request) {
  const u = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(ctx.session.user.id).first();
  const pw = String(f.get("password") || "");
  const err = (m) => redirect(`/account?err=${encodeURIComponent(m)}`);
  // Password guesses from a stolen session are capped like logins.
  const k = `acct:${u.id}`;
  if (await A.rateLimited(env.DB, k, 6)) return err("Too many attempts. Wait 15 minutes and try again.");
  if (!(await A.verifyPassword(String(f.get("current") || ""), u))) { await A.recordFailure(env.DB, k); return err("Current password is not right."); }
  await A.clearFailures(env.DB, k);
  const prob = A.passwordProblem(pw);
  if (prob) return err(prob);
  if (pw !== String(f.get("password2") || "")) return err("The two new passwords do not match.");
  const h = await A.hashPassword(pw, iters(env));
  // Rotate the current session as well as signing out every other session, and record the change in audit.
  // Every step holds only while the password this request checked (then the one it saved) is still current, so a reset
  // that lands part-way through is never overwritten, signed out, or followed by a session from this older request.
  const stale = () => redirect("/login?err=" + encodeURIComponent("Your password was just reset. Log in with the new one."));
  const [saved] = await env.DB.batch([
    env.DB.prepare("UPDATE users SET pw_hash=?, pw_salt=?, iterations=? WHERE id=? AND pw_hash=?").bind(h.hash, h.salt, h.iterations, u.id, u.pw_hash),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND pw_hash = ?2)").bind(u.id, h.hash),
  ]);
  if (!saved.meta?.changes) return stale();
  await audit(env, u.id, "password_changed");
  await A.clearAccountLockout(env.DB, u.email);
  const fresh = await A.createSession(env.DB, u.id, h.hash);
  if (!fresh) return stale();
  return redirect("/account?ok=" + encodeURIComponent("Password changed. Other sessions were signed out."), 303, { "set-cookie": A.sessionCookie(fresh) });
}

export async function namePost(env, ctx, f) {
  const name = String(f.get("name") || "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (!name) return redirect("/account?err=" + encodeURIComponent("Enter your name."));
  await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, ctx.session.user.id).run();
  await audit(env, ctx.session.user.id, "name_changed", name);
  return redirect("/account?ok=" + encodeURIComponent("Name saved. New certificates will use it."));
}

export async function emailPrefsPost(env, ctx, f) {
  await env.DB.prepare("UPDATE users SET email_opt_out = ? WHERE id = ?").bind(f.get("reminders") ? 0 : 1, ctx.session.user.id).run();
  return redirect("/account?ok=" + encodeURIComponent(f.get("reminders") ? "Lesson reminders are on." : "Lesson reminders are off."));
}

// ---------- forgot password (needs email) ----------
export function forgotPage(env, ctx, { msg = "", sent = false, status = 200 } = {}) {
  const off = mailMode(env) === "off";
  const inner = sent
    ? `<h1 style="font-size:1.6rem">Check your email</h1><p class="muted" style="margin-top:8px">If that email has an account, we have sent a link to set a new password. It works once and expires in 2 hours. Check your spam folder too.</p><p style="margin-top:16px"><a href="/login">Back to log in</a></p>`
    : off
      ? `<h1 style="font-size:1.6rem">Forgot your password?</h1><p class="muted" style="margin-top:8px">Email <a href="mailto:info@zionstand.com">info@zionstand.com</a> from the address on your account and we will send you a reset link.</p>`
      : `<h1 style="font-size:1.6rem">Forgot your password?</h1><p class="muted small" style="margin-top:6px">Enter your email and we will send you a link to set a new one.</p>${msg ? `<div class="flash err" role="alert" style="margin-top:12px">${esc(msg)}</div>` : ""}<form method="post" action="/forgot"><label for="e">Email</label><input id="e" type="email" name="email" autocomplete="username" required><p style="margin-top:20px"><button class="btn" type="submit">Send reset link</button></p></form><p class="small muted" style="margin-top:16px"><a href="/login">Back to log in</a></p>`;
  return render({ ...ctx, status, title: "Reset your password | Zionstand Academy", robots: "noindex", body: box(inner) });
}

export async function forgotPost(request, env, ctx) {
  if (!A.originOk(request)) return new Response("Forbidden", { status: 403 });
  const f = await request.formData();
  const email = String(f.get("email") || "").trim().toLowerCase();
  if (mailMode(env) === "off") return forgotPage(env, ctx);
  if (!A.emailOk(email)) return forgotPage(env, ctx, { msg: "Enter a valid email address.", status: 400 });
  const ipKey = "fp:" + A.clientIp(request), mailKey = "fpe:" + email;
  if ((await A.rateLimited(env.DB, ipKey, 5, 3600)) || (await A.rateLimited(env.DB, mailKey, 3, 3600))) return forgotPage(env, ctx, { msg: "Too many requests. Try again in an hour.", status: 429 });
  await A.recordFailure(env.DB, ipKey);
  await A.recordFailure(env.DB, mailKey);
  const u = await env.DB.prepare("SELECT id, email, name FROM users WHERE email = ?").bind(email).first();
  if (u) {
    const token = await A.createSetupToken(env.DB, `reset:${u.id}`, 2);
    await audit(env, u.id, "reset_requested", email);
    await later(ctx, sendTemplate(env, "password_reset", u, { link: `${siteUrl(env)}/reset?token=${token}` }));
  }
  return forgotPage(env, ctx, { sent: true });
}

export function notFound(ctx) {
  return render({ ...ctx, status: 404, title: "Not found | Zionstand Academy", robots: "noindex", body: `<section class="section"><div class="wrap" style="text-align:center"><h1>Page not found</h1><p class="muted" style="margin:10px 0 20px">That page does not exist or is not available to you.</p><a class="btn" href="/">Browse courses</a></div></section>` });
}
