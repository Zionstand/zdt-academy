// Module checkpoints (quiz and assignment), course completion, certificates, and the admin progress and review pages.
import { MARK, guillocheFrame, seal } from "./design/art.js";
import { esc, redirect } from "../shared/html.js";
import { renderMarkdown } from "../shared/markdown.js";
import { render, csrf } from "./ui.js";
import { notFound, audit, enrolled, curriculum } from "./student.js";
import { sendTemplate, siteUrl } from "./mail.js";
import { isPlanCourse, sendPlanComplete } from "./nudges.js";
import { checkBadges, badgeNote } from "./badges.js";
import { linkedinButtons, certUrl } from "./linkedin.js";
import { feedbackPanel as aiFeedbackPanel, latestFeedback, feedbackHtml, versionHash } from "./aitutor.js";
import { feedbackOf, ratingStep, verifiedOnly, feedbackPanel, feedbackPost } from "./feedback.js";

const int = (v, d = 0) => { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : d; };
const back = (path, ok, err) => redirect(`${path}${path.includes("?") ? "&" : "?"}${ok ? "ok=" + encodeURIComponent(ok) : "err=" + encodeURIComponent(err)}`);
const wrap = (inner) => `<section class="section"><div class="wrap">${inner}</div></section>`;
const pctOf = (a, b) => (b ? Math.round((a / b) * 100) : 0);

// ---------- quiz text format ----------
// One question per block, blocks separated by a blank line:
//   ? Question text
//   - wrong option
//   * correct option
//   > Explanation shown after answering (optional)
export function parseQuiz(text) {
  const blocks = String(text || "").replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const out = [];
  for (const [i, b] of blocks.entries()) {
    const q = { prompt: "", options: [], correct: -1, explanation: "" };
    for (const raw of b.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const tag = line[0], val = line.slice(1).trim();
      if (tag === "?") q.prompt = (q.prompt ? q.prompt + " " : "") + val;
      else if (tag === "-" || tag === "*") { if (tag === "*") { if (q.correct >= 0) return { error: `Question ${i + 1} has more than one correct answer (*).` }; q.correct = q.options.length; } q.options.push(val); }
      else if (tag === ">") q.explanation = (q.explanation ? q.explanation + " " : "") + val;
      else return { error: `Question ${i + 1}: every line must start with ?, -, * or >.` };
    }
    if (!q.prompt) return { error: `Question ${i + 1} has no question line (?).` };
    if (q.options.length < 2 || q.options.length > 8) return { error: `Question ${i + 1} needs 2 to 8 options.` };
    if (q.correct < 0) return { error: `Question ${i + 1} has no correct answer. Mark it with *.` };
    if (q.prompt.length > 1000 || q.options.some((o) => !o || o.length > 400) || q.explanation.length > 1500) return { error: `Question ${i + 1} is too long or has an empty option.` };
    out.push(q);
  }
  if (out.length > 50) return { error: "A quiz can have at most 50 questions." };
  return { questions: out };
}

export const quizToText = (qs) => qs.map((q) => [`? ${q.prompt}`, ...JSON.parse(q.options_json).map((o, i) => `${i === q.correct ? "*" : "-"} ${o}`), ...(q.explanation ? [`> ${q.explanation}`] : [])].join("\n")).join("\n\n");

const loadQuiz = async (env, moduleId) => (await env.DB.prepare("SELECT * FROM quiz_questions WHERE module_id = ? ORDER BY position, id").bind(moduleId).all()).results;

// ---------- progress model ----------
// Status of one learner in one course. A course is complete when every lesson is done, every quiz is passed
// and every assignment has been submitted and not sent back for more work.
export async function courseStatus(env, userId, courseId) {
  const [mods, lessons, done, best, subs] = await Promise.all([
    env.DB.prepare("SELECT m.id, m.title, m.pass_mark, m.assignment_md != '' AS has_assign, (SELECT COUNT(*) FROM quiz_questions q WHERE q.module_id = m.id) AS qn FROM modules m WHERE m.course_id = ? ORDER BY m.position, m.id").bind(courseId).all(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM lessons WHERE course_id = ?").bind(courseId).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = ? AND l.course_id = ?").bind(userId, courseId).first(),
    env.DB.prepare("SELECT a.module_id, MAX(CAST(ROUND(a.score * 100.0 / a.total) AS INTEGER)) AS best FROM quiz_attempts a JOIN modules m ON m.id = a.module_id WHERE a.user_id = ? AND m.course_id = ? AND a.total > 0 GROUP BY a.module_id").bind(userId, courseId).all(),
    env.DB.prepare("SELECT s.module_id, s.status FROM submissions s JOIN modules m ON m.id = s.module_id WHERE s.user_id = ? AND m.course_id = ?").bind(userId, courseId).all(),
  ]);
  return statusFrom(mods.results, lessons.n, done.n, best.results, subs.results);
}

// The same rules as courseStatus, from rows already loaded (used per learner by courseStatus, in bulk by learnerRows).
function statusFrom(mods, lessonsN, doneN, bestRows, subRows) {
  const lessons = { n: lessonsN }, done = { n: doneN };
  const bestBy = new Map(bestRows.map((r) => [r.module_id, r.best]));
  const subBy = new Map(subRows.map((r) => [r.module_id, r.status]));
  const modules = mods.map((m) => {
    const b = bestBy.has(m.id) ? bestBy.get(m.id) : null;
    const quizOk = !m.qn || (b !== null && b >= m.pass_mark);
    const sub = subBy.get(m.id) || "";
    const assignOk = !m.has_assign || sub === "submitted" || sub === "passed";
    return { ...m, best: b, quizOk, sub, assignOk, checkpoint: !!(m.qn || m.has_assign), ok: quizOk && assignOk };
  });
  const quizzes = modules.filter((m) => m.qn), assigns = modules.filter((m) => m.has_assign);
  const complete = lessons.n > 0 && done.n >= lessons.n && modules.every((m) => m.ok);
  return { modules, lessonsTotal: lessons.n, lessonsDone: done.n, quizzes: quizzes.length, quizzesPassed: quizzes.filter((m) => m.quizOk).length, assigns: assigns.length, assignsIn: assigns.filter((m) => m.assignOk).length, complete };
}

const newCode = () => { const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", b = crypto.getRandomValues(new Uint8Array(10)); return "ZA-" + Array.from(b, (x) => a[x % a.length]).join(""); };

// Issue a certificate once a learner completes a course. Safe to call repeatedly.
export async function certificateFor(env, user, course) {
  const have = await env.DB.prepare("SELECT code, issued_at, needs_rating FROM certificates WHERE user_id = ? AND course_id = ?").bind(user.id, course.id).first();
  if (have) return have;
  const st = await courseStatus(env, user.id, course.id);
  if (!st.complete) return null;
  const ins = await env.DB.prepare("INSERT OR IGNORE INTO certificates (code, user_id, course_id, learner_name, course_title, needs_rating) VALUES (?, ?, ?, ?, ?, 1)").bind(newCode(), user.id, course.id, user.name || user.email, course.title).run();
  const cert = await env.DB.prepare("SELECT code, issued_at, needs_rating FROM certificates WHERE user_id = ? AND course_id = ?").bind(user.id, course.id).first();
  if (ins.meta?.changes && cert) {
    await audit(env, user.id, "certificate_issued", course.title);
    if (isPlanCourse(env, course.slug)) await sendPlanComplete(env, user, course, cert);
    else await sendTemplate(env, "certificate", user, { course: course.title, code: cert.code, link: `${siteUrl(env)}/certificates/${cert.code}` }, { dedupe: `certificate:${cert.code}` });
    await checkBadges(env, user);
  }
  return cert;
}

// ---------- learner: module checkpoint ----------
async function loadCheckpoint(env, ctx, slug, moduleId) {
  const c = await env.DB.prepare("SELECT * FROM courses WHERE slug = ?").bind(slug).first();
  const isStaff = ctx.session && ctx.session.user.role !== "student";
  if (!c || (c.status !== "published" && !isStaff)) return null;
  const m = await env.DB.prepare("SELECT * FROM modules WHERE id = ? AND course_id = ?").bind(moduleId, c.id).first();
  if (!m || !(await enrolled(env, ctx.session, c.id))) return null;
  return { c, m };
}

export async function checkpointPage(env, ctx, slug, moduleId, url) {
  const x = await loadCheckpoint(env, ctx, slug, moduleId);
  if (!x) return ctx.session ? notFound(ctx) : redirect(`/login?next=${encodeURIComponent(url.pathname)}`);
  const { c, m } = x, uid = ctx.session.user.id;
  const [qs, last, sub, st] = await Promise.all([
    loadQuiz(env, m.id),
    env.DB.prepare("SELECT * FROM quiz_attempts WHERE user_id = ? AND module_id = ? ORDER BY id DESC LIMIT 1").bind(uid, m.id).first(),
    env.DB.prepare("SELECT * FROM submissions WHERE user_id = ? AND module_id = ?").bind(uid, m.id).first(),
    courseStatus(env, uid, c.id),
  ]);
  const ms = st.modules.find((y) => y.id === m.id) || {};
  const review = url.searchParams.get("r") === "1" && last ? JSON.parse(last.answers_json || "{}") : null;

  let quiz = "";
  if (qs.length) {
    const head = `<div class="row sb"><h2 style="font-size:1.4rem">Quiz</h2><span class="small muted">${qs.length} question${qs.length === 1 ? "" : "s"} &middot; pass mark ${m.pass_mark}%${ms.best !== null && ms.best !== undefined ? ` &middot; your best ${ms.best}%` : ""}</span></div>`;
    if (review) {
      const pct = pctOf(last.score, last.total), passed = pct >= m.pass_mark;
      quiz = `${head}<div class="flash ${passed ? "ok" : "err"}" role="status" style="margin-top:12px">You scored ${last.score} of ${last.total} (${pct}%). ${passed ? "Passed." : `You need ${m.pass_mark}% to pass. Review the answers below and try again.`}</div>${qs.map((q, i) => {
        const opts = JSON.parse(q.options_json), a = review[q.id];
        return `<div class="card" style="margin:12px 0"><p><b>${i + 1}. ${esc(q.prompt)}</b></p><ul style="list-style:none;padding:0;margin:8px 0">${opts.map((o, j) => `<li style="padding:4px 0">${j === q.correct ? "&#10003;" : a === j ? "&#10007;" : "&nbsp;&nbsp;"} <span style="${j === q.correct ? "font-weight:600;color:var(--ok)" : a === j ? "color:var(--bad)" : ""}">${esc(o)}</span>${a === j ? ' <span class="small muted">(your answer)</span>' : ""}</li>`).join("")}</ul>${q.explanation ? `<p class="small muted">${esc(q.explanation)}</p>` : ""}</div>`;
      }).join("")}<p><a class="btn sec" href="/learn/${esc(slug)}/m/${m.id}">Take the quiz again</a></p>`;
    } else {
      quiz = `${head}<form method="post" action="/learn/${esc(slug)}/m/${m.id}/quiz" style="margin-top:12px">${csrf(ctx.session)}${qs.map((q, i) => `<fieldset class="card" style="margin:12px 0;border:1px solid #d8d3c8"><legend style="font-weight:600;padding:0 6px">${i + 1}. ${esc(q.prompt)}</legend>${JSON.parse(q.options_json).map((o, j) => `<label style="display:flex;gap:10px;align-items:flex-start;font-weight:400;margin:8px 0"><input type="radio" name="q${q.id}" value="${j}" required style="width:auto;margin-top:5px"> <span>${esc(o)}</span></label>`).join("")}</fieldset>`).join("")}<button class="btn" type="submit">Submit answers</button></form>`;
    }
  }

  let assign = "";
  if (m.assignment_md) {
    const status = sub ? { submitted: ["Submitted. Thank you.", "ok"], needs_work: ["Sent back for more work. See the feedback and resubmit.", "err"], passed: ["Reviewed and passed.", "ok"] }[sub.status] : null;
    assign = `<h2 style="font-size:1.4rem;margin-top:36px">Assignment</h2><div class="prose card" style="margin:12px 0">${renderMarkdown(m.assignment_md)}</div>${status ? `<div class="flash ${status[1]}" role="status">${status[0]}</div>` : ""}${sub && sub.feedback_md ? `<div class="card" style="margin-bottom:12px"><p class="small muted" style="margin-bottom:6px">Feedback from your instructor</p><div class="prose">${renderMarkdown(sub.feedback_md)}</div></div>` : ""}<form method="post" action="/learn/${esc(slug)}/m/${m.id}/assignment">${csrf(ctx.session)}<label for="ab">Your answer</label><textarea id="ab" name="body_md" maxlength="20000" placeholder="Write your answer, or describe what you did and what you learned.">${esc(sub ? sub.body_md : "")}</textarea><label for="al">Link to your work (optional: Google Doc, Drive, video, website)</label><input id="al" type="url" name="link" value="${esc(sub ? sub.link : "")}" placeholder="https://"><p style="margin-top:14px"><button class="btn" type="submit">${sub ? "Update submission" : "Submit assignment"}</button></p></form>${await aiFeedbackPanel(env, ctx, slug, m, sub).catch((e) => { console.error("AI panel skipped", e?.message); return ""; })}`;
  }

  const mods = st.modules, idx = mods.findIndex((y) => y.id === m.id), nextMod = mods[idx + 1];
  const nextLesson = nextMod ? await env.DB.prepare("SELECT id FROM lessons WHERE module_id = ? ORDER BY position, id LIMIT 1").bind(nextMod.id).first() : null;
  const cert = st.complete ? await certificateFor(env, ctx.session.user, c) : null;
  const done = ms.ok ? `<div class="flash ok" role="status">Module checkpoint complete.</div>` : "";
  const nav = cert ? `<span class="row" style="gap:8px;flex-wrap:wrap"><a class="btn" href="/certificates/${esc(cert.code)}">${cert.needs_rating ? "Get" : "View"} your certificate</a>${cert.needs_rating ? "" : ` ${linkedinButtons(env, { ...cert, course_title: c.title }, { compact: true })}`}</span>` : nextLesson ? `<a class="btn ${ms.ok ? "" : "sec"}" href="/learn/${esc(slug)}/${nextLesson.id}">Next module &rarr;</a>` : `<a class="btn sec" href="/courses/${esc(slug)}">Back to course</a>`;
  const body = wrap(`<div style="max-width:780px"><p class="small"><a href="/courses/${esc(slug)}">&larr; ${esc(c.title)}</a></p><span class="eyebrow" style="display:block;margin-top:14px">Module checkpoint</span><h1 style="font-size:clamp(1.6rem,3.4vw,2.3rem);margin:6px 0 20px">${esc(m.title)}</h1>${done}${quiz}${assign}<div class="row sb" style="margin-top:32px;padding-top:18px;border-top:1px solid #d8d3c8"><span class="small muted">Course progress: ${st.lessonsDone}/${st.lessonsTotal} lessons, ${st.quizzesPassed}/${st.quizzes} quizzes, ${st.assignsIn}/${st.assigns} assignments</span>${nav}</div></div>`);
  return render({ ...ctx, title: `Checkpoint: ${m.title} | ${c.title}`, robots: "noindex", body });
}

export async function quizPost(env, ctx, slug, moduleId, f) {
  const x = await loadCheckpoint(env, ctx, slug, moduleId);
  if (!x) return notFound(ctx);
  const qs = await loadQuiz(env, x.m.id);
  if (!qs.length) return redirect(`/learn/${slug}/m/${x.m.id}`);
  const answers = {};
  let score = 0;
  for (const q of qs) { const a = int(f.get(`q${q.id}`), -1); answers[q.id] = a; if (a === q.correct) score++; }
  await env.DB.prepare("INSERT INTO quiz_attempts (user_id, module_id, score, total, answers_json) VALUES (?, ?, ?, ?, ?)").bind(ctx.session.user.id, x.m.id, score, qs.length, JSON.stringify(answers)).run();
  await certificateFor(env, ctx.session.user, x.c); // issue on the day the course is finished, not on a later visit
  const note = badgeNote(await checkBadges(env, ctx.session.user));
  return redirect(`/learn/${slug}/m/${x.m.id}?r=1${note ? `&ok=${encodeURIComponent(note)}` : ""}`);
}

export async function assignmentPost(env, ctx, slug, moduleId, f) {
  const x = await loadCheckpoint(env, ctx, slug, moduleId);
  if (!x || !x.m.assignment_md) return notFound(ctx);
  const here = `/learn/${slug}/m/${x.m.id}`;
  const body = String(f.get("body_md") || "").trim().slice(0, 20000), link = String(f.get("link") || "").trim().slice(0, 500);
  if (!body && !link) return back(here, "", "Write an answer or add a link to your work.");
  if (link && !/^https:\/\/\S+$/.test(link)) return back(here, "", "The link must start with https://");
  await env.DB.prepare("INSERT INTO submissions (user_id, module_id, body_md, link) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, module_id) DO UPDATE SET body_md = excluded.body_md, link = excluded.link, status = CASE WHEN submissions.status = 'passed' THEN 'passed' ELSE 'submitted' END, updated_at = datetime('now')").bind(ctx.session.user.id, x.m.id, body, link).run();
  await certificateFor(env, ctx.session.user, x.c);
  const note = badgeNote(await checkBadges(env, ctx.session.user));
  return back(here, `Assignment submitted.${note ? " " + note : ""}`);
}

// ---------- certificates (public, so employers can verify) ----------
// needs_rating = 1: the owner rates the course first (src/feedback.js); anyone else still gets a plain "genuine" check.
export async function certificateFeedbackPost(env, ctx, code, f, url) {
  return feedbackPost(env, ctx, code, f, (draft) => certificatePage(env, ctx, code, url, draft));
}

export async function certificatePage(env, ctx, code, url, draft = null) {
  const cert = await env.DB.prepare("SELECT ce.*, c.slug FROM certificates ce JOIN courses c ON c.id = ce.course_id WHERE ce.code = ?").bind(code).first();
  if (!cert) return notFound(ctx);
  const date = new Date(cert.issued_at.replace(" ", "T") + "Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const mine = !!(ctx.session && ctx.session.user.id === cert.user_id), link = certUrl(env, cert.code);
  const staff = !!ctx.session && ctx.session.user.role !== "student";
  if (cert.needs_rating && (mine || !staff)) return render({ ...ctx, status: draft ? 400 : 200, title: `Certificate: ${cert.course_title} | Zionstand Academy`, robots: "noindex", body: mine ? ratingStep(ctx, cert, draft) : verifiedOnly(ctx, cert, date) });
  const feedback = mine ? feedbackPanel(ctx, cert, await feedbackOf(env, cert.user_id, cert.course_id), draft) : "";
  const body = `<section class="section certpage"><div class="wrap certwrap"><article class="certx" data-tilt aria-label="Certificate ${esc(cert.code)}">${guillocheFrame()}<div class="certx-top"><span class="certx-brand">${MARK(18)}<b>Zionstand</b><span>Academy</span></span><span class="certx-k">Certificate of completion</span></div><div class="certx-body"><p class="certx-s">This certifies that</p><h1 class="certx-name">${esc(cert.learner_name)}</h1><p class="certx-s">has successfully completed</p><h2 class="certx-course">${esc(cert.course_title)}</h2></div><dl class="certx-foot"><div><dt>Issued</dt><dd>${esc(date)}</dd></div><div><dt>Certificate</dt><dd>${esc(cert.code)}</dd></div><div><dt>Verify at</dt><dd>${esc(url.origin.replace(/^https?:\/\//, ""))}/certificates/${esc(cert.code)}</dd></div><div class="certx-seal">${seal(104)}</div></dl></article>${mine ? `<div class="card noprint certx-share"><h2>Show it on LinkedIn</h2><p class="muted">Add this certificate to the Licenses and certifications part of your LinkedIn profile in one click. The course, issuer, date, number and check link are filled in for you.</p><p class="row certx-btns">${linkedinButtons(env, cert)} <button class="btn sec" type="button" id="cp" data-u="${esc(link)}">Copy link</button></p></div>` : ""}<p class="noprint certx-btns certx-actions"><button class="btn sec" type="button" id="pr">Print or save as PDF</button> <a class="btn sec" href="/courses/${esc(cert.slug)}">About this course</a></p>${feedback}</div></section>`;
  return render({ ...ctx, status: draft ? 400 : 200, title: `Certificate: ${cert.course_title} | Zionstand Academy`, robots: "noindex", body, og: { title: `${cert.learner_name} completed ${cert.course_title}`, desc: `Certificate ${cert.code}, issued by Zionstand Academy on ${date}. Check it is genuine at this link.`, url: link }, script: "var b=document.getElementById('pr');if(b)b.addEventListener('click',function(){window.print()});var c=document.getElementById('cp');if(c)c.addEventListener('click',function(){navigator.clipboard.writeText(c.dataset.u).then(function(){c.textContent='Link copied'})});" });
}

// ---------- admin ----------
export async function moduleCheckpointEditor(env, ctx, subnav, id) {
  const m = await env.DB.prepare("SELECT m.*, c.title AS course_title FROM modules m JOIN courses c ON c.id = m.course_id WHERE m.id = ?").bind(id).first();
  if (!m) return null;
  const qs = await loadQuiz(env, id);
  const sample = "? What should you do before sending an AI-written email?\n- Send it right away\n* Read and edit it\n- Ask the AI if it is correct\n> You own the output. Always read and edit before sending.";
  const body = wrap(`${subnav("/admin/courses")}<p class="small"><a href="/admin/courses/${m.course_id}">&larr; ${esc(m.course_title)}</a></p><h1 style="font-size:1.7rem;margin:10px 0 4px">Checkpoint: ${esc(m.title)}</h1><p class="muted">Learners see this after the module's lessons. Leave both boxes empty for no checkpoint.</p>
<form method="post" action="/admin/modules/checkpoint">${csrf(ctx.session)}<input type="hidden" name="id" value="${m.id}">
<label for="as">Assignment (Markdown)</label><textarea id="as" name="assignment_md" style="min-height:140px">${esc(m.assignment_md)}</textarea>
<label for="rb">Marking guide for AI practice feedback (optional)</label><p class="small muted">What a good answer includes, one point per line. Learners can ask the AI for practice feedback against it; it never marks them passed. Up to 6,000 characters. Left empty, the AI works from the assignment text.</p><textarea id="rb" name="rubric_md" maxlength="6000" style="min-height:100px" placeholder="- Names a real task from their own work&#10;- Shows the prompt they used&#10;- Says what they checked or changed in the AI output">${esc(m.rubric_md || "")}</textarea>
<div class="grid g2"><div><label for="pm">Quiz pass mark (%)</label><input id="pm" type="number" name="pass_mark" min="0" max="100" value="${m.pass_mark}"></div><div></div></div>
<label for="qz">Quiz questions (${qs.length})</label><p class="small muted">One question per block, with a blank line between questions. <span class="mono">?</span> question, <span class="mono">-</span> wrong option, <span class="mono">*</span> correct option, <span class="mono">&gt;</span> explanation shown after answering. Saving replaces all questions.</p><textarea id="qz" name="quiz" class="md" placeholder="${esc(sample)}">${esc(quizToText(qs))}</textarea>
<p style="margin-top:16px"><button class="btn" type="submit">Save checkpoint</button></p></form>`);
  return render({ ...ctx, title: "Checkpoint | Academy", robots: "noindex", body });
}

export async function moduleCheckpointSave(env, ctx, f) {
  const id = int(f.get("id")), here = `/admin/modules/${id}`;
  const m = await env.DB.prepare("SELECT id FROM modules WHERE id = ?").bind(id).first();
  if (!m) return notFound(ctx);
  const parsed = parseQuiz(f.get("quiz"));
  if (parsed.error) return back(here, "", parsed.error + " Nothing was saved.");
  // A form from before the marking guide existed has no rubric_md field: keep the saved guide then.
  const hasRubric = f.has("rubric_md");
  const rubric = String(f.get("rubric_md") || "").replace(/\r\n?/g, "\n").trim();
  if (rubric.length > 6000) return back(here, "", `The marking guide is ${rubric.length} characters; the limit is 6,000. Nothing was saved.`);
  const stmts = [
    env.DB.prepare("UPDATE modules SET assignment_md = ?, rubric_md = CASE WHEN ? THEN ? ELSE rubric_md END, pass_mark = ? WHERE id = ?").bind(String(f.get("assignment_md") || "").trim().slice(0, 20000), hasRubric ? 1 : 0, rubric, Math.min(100, Math.max(0, int(f.get("pass_mark"), 70))), id),
    env.DB.prepare("DELETE FROM quiz_questions WHERE module_id = ?").bind(id),
    ...parsed.questions.map((q, i) => env.DB.prepare("INSERT INTO quiz_questions (module_id, position, prompt, options_json, correct, explanation) VALUES (?, ?, ?, ?, ?, ?)").bind(id, i + 1, q.prompt, JSON.stringify(q.options), q.correct, q.explanation)),
  ];
  await env.DB.batch(stmts);
  await audit(env, ctx.session.user.id, "checkpoint_saved", `module ${id}: ${parsed.questions.length} questions`);
  return back(here, `Saved. ${parsed.questions.length} question${parsed.questions.length === 1 ? "" : "s"}.`);
}

async function learnerRows(env, courseId) {
  const { results: people } = await env.DB.prepare(
    `SELECT u.id, u.name, u.email, e.created_at AS enrolled_at, e.source,
      (SELECT MAX(at) FROM (SELECT MAX(p.completed_at) AS at FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = u.id AND l.course_id = e.course_id
        UNION ALL SELECT MAX(a.created_at) FROM quiz_attempts a JOIN modules m ON m.id = a.module_id WHERE a.user_id = u.id AND m.course_id = e.course_id
        UNION ALL SELECT MAX(s.updated_at) FROM submissions s JOIN modules m ON m.id = s.module_id WHERE s.user_id = u.id AND m.course_id = e.course_id)) AS last_at,
      (SELECT code FROM certificates ce WHERE ce.user_id = u.id AND ce.course_id = e.course_id) AS cert
     FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.course_id = ? ORDER BY e.created_at DESC LIMIT 1000`,
  ).bind(courseId).all();
  // Four grouped queries for every learner at once, instead of five queries per learner.
  const [mods, lessons, done, best, subs] = await Promise.all([
    env.DB.prepare("SELECT m.id, m.title, m.pass_mark, m.assignment_md != '' AS has_assign, (SELECT COUNT(*) FROM quiz_questions q WHERE q.module_id = m.id) AS qn FROM modules m WHERE m.course_id = ? ORDER BY m.position, m.id").bind(courseId).all(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM lessons WHERE course_id = ?").bind(courseId).first(),
    env.DB.prepare("SELECT p.user_id, COUNT(*) AS n FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE l.course_id = ? GROUP BY p.user_id").bind(courseId).all(),
    env.DB.prepare("SELECT a.user_id, a.module_id, MAX(CAST(ROUND(a.score * 100.0 / a.total) AS INTEGER)) AS best FROM quiz_attempts a JOIN modules m ON m.id = a.module_id WHERE m.course_id = ? AND a.total > 0 GROUP BY a.user_id, a.module_id").bind(courseId).all(),
    env.DB.prepare("SELECT s.user_id, s.module_id, s.status FROM submissions s JOIN modules m ON m.id = s.module_id WHERE m.course_id = ?").bind(courseId).all(),
  ]);
  const doneBy = new Map(done.results.map((r) => [r.user_id, r.n]));
  const group = (rows) => { const g = new Map(); for (const r of rows) { if (!g.has(r.user_id)) g.set(r.user_id, []); g.get(r.user_id).push(r); } return g; };
  const bestBy = group(best.results), subBy = group(subs.results);
  return people.map((p) => ({ ...p, st: statusFrom(mods.results, lessons.n, doneBy.get(p.id) || 0, bestBy.get(p.id) || [], subBy.get(p.id) || []) }));
}

export async function progressIndex(env, ctx, subnav) {
  const { results } = await env.DB.prepare("SELECT c.id, c.title, c.status, (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS learners, (SELECT COUNT(*) FROM certificates ce WHERE ce.course_id = c.id) AS completed, (SELECT COUNT(DISTINCT p.user_id) FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE l.course_id = c.id) AS started FROM courses c ORDER BY c.position, c.id").all();
  return render({ ...ctx, title: "Progress | Academy", robots: "noindex", body: wrap(`${subnav("/admin/progress")}<h1 style="font-size:2rem;margin-bottom:6px">Learner progress</h1><p class="muted" style="margin-bottom:16px">Open a course to see each learner's lessons, quiz scores, assignments and certificate. See where learners stop on the <a href="/admin/funnel">completion funnel</a>.</p><table><tr><th>Course</th><th>Learners</th><th>Started</th><th>Completed</th><th>Completion rate</th></tr>${results.map((c) => `<tr><td><a href="/admin/courses/${c.id}/progress"><b>${esc(c.title)}</b></a>${c.status !== "published" ? ' <span class="pill">draft</span>' : ""}</td><td>${c.learners}</td><td>${c.started}</td><td>${c.completed}</td><td>${pctOf(c.completed, c.learners)}%</td></tr>`).join("") || '<tr><td colspan="5" class="muted">No courses yet.</td></tr>'}</table>`) });
}

const fmt = (s) => (s ? esc(String(s).slice(0, 16).replace("T", " ")) : '<span class="muted">never</span>');

export async function courseProgress(env, ctx, subnav, courseId) {
  const c = await env.DB.prepare("SELECT id, title FROM courses WHERE id = ?").bind(courseId).first();
  if (!c) return null;
  const admin = ctx.session.user.role === "admin";
  const rows = await learnerRows(env, courseId);
  const started = rows.filter((r) => r.st.lessonsDone > 0).length, completed = rows.filter((r) => r.cert).length;
  const avg = rows.length ? Math.round(rows.reduce((s, r) => s + pctOf(r.st.lessonsDone, r.st.lessonsTotal), 0) / rows.length) : 0;
  const cards = [[rows.length, "Learners"], [started, "Started"], [completed, "Completed"], [avg + "%", "Average lessons done"]].map(([n, l]) => `<div class="card"><b style="font:600 1.8rem var(--head);display:block">${n}</b>${l}</div>`).join("");
  const table = `<table><tr><th>Learner</th><th>Lessons</th><th>Quizzes passed</th><th>Assignments in</th><th>Last active</th><th>Certificate</th></tr>${rows.map((r) => { const p = pctOf(r.st.lessonsDone, r.st.lessonsTotal); return `<tr><td>${esc(r.name)}<div class="small muted">${admin ? `${esc(r.email)} &middot; ` : ""}enrolled ${esc(r.enrolled_at.slice(0, 10))} (${esc(r.source)})</div></td><td style="min-width:140px"><div class="bar" style="margin:6px 0 4px"><i style="width:${p}%"></i></div><span class="small">${r.st.lessonsDone}/${r.st.lessonsTotal} &middot; ${p}%</span></td><td>${r.st.quizzesPassed}/${r.st.quizzes}<div class="small muted">${r.st.modules.filter((m) => m.qn).map((m) => (m.best === null ? "&ndash;" : m.best + "%")).join(" ")}</div></td><td>${r.st.assignsIn}/${r.st.assigns}${r.st.modules.some((m) => m.sub === "needs_work") ? ' <span class="pill paid">needs work</span>' : ""}</td><td class="small">${fmt(r.last_at)}</td><td>${r.cert ? `<a href="/certificates/${esc(r.cert)}" class="small">${esc(r.cert)}</a>` : '<span class="muted small">not yet</span>'}</td></tr>`; }).join("") || '<tr><td colspan="6" class="muted">No learners yet.</td></tr>'}</table>`;
  return render({ ...ctx, title: `Progress: ${c.title} | Academy`, robots: "noindex", body: wrap(`${subnav("/admin/progress")}<p class="small"><a href="/admin/progress">&larr; All courses</a></p><div class="row sb" style="margin:10px 0 4px"><h1 style="font-size:1.8rem">${esc(c.title)}</h1><span class="row" style="gap:8px"><a class="btn sec sm" href="/admin/funnel?course=${c.id}">Completion funnel</a>${admin ? `<a class="btn sec sm" href="/admin/courses/${c.id}/progress.csv">Download CSV</a>` : ""}</span></div><div class="grid g2" style="margin:18px 0">${cards}</div>${table}`) });
}

const csvCell = (v) => { const s = String(v ?? ""); return /^[=+\-@]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function courseProgressCsv(env, courseId) {
  const c = await env.DB.prepare("SELECT id, slug FROM courses WHERE id = ?").bind(courseId).first();
  if (!c) return new Response("Not found", { status: 404 });
  const rows = await learnerRows(env, courseId);
  const lines = [["name", "email", "enrolled", "source", "lessons_done", "lessons_total", "quizzes_passed", "quizzes_total", "assignments_in", "assignments_total", "last_active", "certificate"].join(",")];
  for (const r of rows) lines.push([r.name, r.email, r.enrolled_at, r.source, r.st.lessonsDone, r.st.lessonsTotal, r.st.quizzesPassed, r.st.quizzes, r.st.assignsIn, r.st.assigns, r.last_at || "", r.cert || ""].map(csvCell).join(","));
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="progress-${c.slug}.csv"`, "cache-control": "no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" } });
}

export async function reviewQueue(env, ctx, subnav, url) {
  const show = ["submitted", "needs_work", "passed"].includes(url.searchParams.get("status")) ? url.searchParams.get("status") : "submitted";
  const admin = ctx.session.user.role === "admin";
  const { results } = await env.DB.prepare("SELECT s.*, u.name, u.email, m.title AS module_title, m.assignment_md, m.rubric_md, c.title AS course_title FROM submissions s JOIN users u ON u.id = s.user_id JOIN modules m ON m.id = s.module_id JOIN courses c ON c.id = m.course_id WHERE s.status = ? ORDER BY s.updated_at ASC LIMIT 100").bind(show).all();
  const tabs = [["submitted", "Waiting for review"], ["needs_work", "Sent back"], ["passed", "Passed"]].map(([k, l]) => `<a class="btn ${k === show ? "" : "sec"} sm" href="/admin/reviews?status=${k}">${l}</a>`).join("");
  const notes = new Map();
  for (const s of results) { const h = await versionHash(s, s); const fb = await latestFeedback(env, s.id, h).catch(() => null); if (fb) notes.set(s.id, { fb, stale: fb.body_hash !== h }); }
  const items = results.map((s) => `<div class="card" style="margin-bottom:16px"><div class="row sb"><div><b>${esc(s.name)}</b>${admin ? ` <span class="small muted">${esc(s.email)}</span>` : ""}<div class="small muted">${esc(s.course_title)} &middot; ${esc(s.module_title)} &middot; updated ${esc(s.updated_at.slice(0, 16))}</div></div></div><details style="margin:10px 0"><summary class="small">Assignment brief</summary><div class="prose small">${renderMarkdown(s.assignment_md)}</div></details><div class="prose" style="background:#faf8f4;border-radius:0;padding:12px 16px">${s.body_md ? renderMarkdown(s.body_md, { allowImages: false }) : '<p class="muted">No written answer.</p>'}${s.link ? `<p><a href="${esc(s.link)}" target="_blank" rel="noopener nofollow">${esc(s.link)}</a></p>` : ""}</div>${notes.has(s.id) ? `<details style="margin-top:10px"><summary class="small">AI practice notes the learner asked for (advisory)</summary>${feedbackHtml(notes.get(s.id).fb, { staff: true, stale: notes.get(s.id).stale })}</details>` : ""}<form method="post" action="/admin/reviews/save" style="margin-top:12px">${csrf(ctx.session)}<input type="hidden" name="id" value="${s.id}"><input type="hidden" name="back" value="${show}"><label for="fb${s.id}">Feedback for the learner (optional)</label><textarea id="fb${s.id}" name="feedback_md" style="min-height:80px">${esc(s.feedback_md)}</textarea><div class="row" style="margin-top:10px"><button class="btn sm" type="submit" name="status" value="passed">Mark passed</button><button class="btn bad sm" type="submit" name="status" value="needs_work">Send back for more work</button></div></form></div>`).join("");
  return render({ ...ctx, title: "Reviews | Academy", robots: "noindex", body: wrap(`${subnav("/admin/reviews")}<h1 style="font-size:2rem;margin-bottom:6px">Assignment reviews</h1><p class="muted" style="margin-bottom:14px">Submitted assignments count toward completion straight away. Send one back only if it needs more work; that holds the learner's certificate until they resubmit.</p><div class="row" style="margin-bottom:18px">${tabs}</div>${items || '<p class="muted">Nothing here.</p>'}`) });
}

export async function reviewSave(env, ctx, f) {
  const id = int(f.get("id")), status = f.get("status") === "needs_work" ? "needs_work" : "passed";
  const show = ["submitted", "needs_work", "passed"].includes(f.get("back")) ? f.get("back") : "submitted";
  const feedback = String(f.get("feedback_md") || "").trim().slice(0, 10000);
  await env.DB.prepare("UPDATE submissions SET status = ?, feedback_md = ?, reviewed_at = datetime('now') WHERE id = ?").bind(status, feedback, id).run();
  await audit(env, ctx.session.user.id, "submission_reviewed", `${id}: ${status}`);
  const s = await env.DB.prepare("SELECT s.module_id, u.id, u.email, u.name, m.title AS module_title, c.id AS course_id, c.title AS course_title, c.slug FROM submissions s JOIN users u ON u.id = s.user_id JOIN modules m ON m.id = s.module_id JOIN courses c ON c.id = m.course_id WHERE s.id = ?").bind(id).first();
  if (s) {
    const p = sendTemplate(env, "assignment_feedback", { id: s.id, email: s.email, name: s.name }, { course: s.course_title, module: s.module_title, result: status === "passed" ? "Passed" : "Needs a little more work", feedback: feedback ? `Feedback from your instructor:\n\n${feedback}` : "", link: `${siteUrl(env)}/learn/${s.slug}/m/${s.module_id}` });
    if (ctx.wait) ctx.wait(p); else await p;
    if (status === "passed") {
      // Passing a piece of work that was sent back can be the last step: issue the certificate now.
      await certificateFor(env, { id: s.id, email: s.email, name: s.name }, { id: s.course_id, title: s.course_title, slug: s.slug });
      await checkBadges(env, { id: s.id, email: s.email, name: s.name });
    }
  }
  return back(`/admin/reviews?status=${show}`, status === "passed" ? "Marked as passed." : "Sent back with your feedback.");
}

export async function adminCounts(env) {
  return env.DB.prepare("SELECT (SELECT COUNT(*) FROM submissions WHERE status = 'submitted') AS waiting, (SELECT COUNT(*) FROM certificates) AS certs").first();
}
