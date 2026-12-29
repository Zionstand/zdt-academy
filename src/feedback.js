// Course feedback. A new certificate opens after a quick rating (stars plus one tap); a written comment is optional.
// Ratings are only ever shown to admins. A comment appears on the course page when the learner ticked the consent
// box AND an admin approved it. Certificates issued before migration 0013 never ask for a rating.
import { esc, redirect } from "../shared/html.js";
import { render, csrf, pageArgs, pager } from "./ui.js";
import { notFound, audit } from "./student.js";

const int = (v, d = 0) => { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : d; };
const COMMENT_MAX = 1000;
const NOW_MS = "strftime('%Y-%m-%d %H:%M:%f','now')";
export const HELPED = { videos: "The videos", lessons: "The written lessons", tasks: "The practical tasks", quizzes: "The quizzes", format: "The short format", nothing: "Nothing in particular" };
const STARS = ["Poor", "Fair", "Good", "Very good", "Excellent"];
const nameOf = (learnerName) => (String(learnerName || "").includes("@") ? "" : String(learnerName || "").trim()); // some accounts have an email in place of a name

// ---------- learner ----------
export const feedbackOf = (env, userId, courseId) => env.DB.prepare("SELECT * FROM course_feedback WHERE user_id = ? AND course_id = ?").bind(userId, courseId).first();

// v = saved row or the values just posted; button = the submit label.
export function feedbackForm(ctx, cert, v, button) {
  const name = nameOf(cert.learner_name);
  const stars = STARS.map((l, i) => `<label class="fb-star"><input type="radio" name="rating" value="${i + 1}" required${v && v.rating === i + 1 ? " checked" : ""}><span aria-hidden="true">&#9733;</span><span class="vh">${i + 1} out of 5, ${l}</span></label>`).join("");
  const chips = Object.entries(HELPED).map(([k, l]) => `<label class="fb-chip"><input type="radio" name="helped" value="${k}" required${v && v.helped === k ? " checked" : ""}><span>${l}</span></label>`).join("");
  return `<form method="post" action="/certificates/${esc(cert.code)}/feedback" class="fb">${csrf(ctx.session)}<fieldset><legend>How would you rate the course?</legend><div class="fb-stars">${stars}</div><p class="small muted fb-ends"><span>Poor</span><span>Excellent</span></p></fieldset><fieldset><legend>What helped you most?</legend><div class="fb-chips">${chips}</div></fieldset><label for="fbc">Anything you want to add? (optional)</label><textarea id="fbc" name="comment" maxlength="${COMMENT_MAX}" placeholder="What changed for you, or what should we improve?">${esc(v ? v.comment : "")}</textarea><label class="fb-ok"><input type="checkbox" name="show_name" value="1"${v && v.show_name ? " checked" : ""}><span>You may show this comment on the course page${name ? ` with my name, ${esc(name)}` : ""}. (optional)</span></label><p class="small muted">Your rating is only seen by the Academy team.</p><p><button class="btn" type="submit">${button}</button></p></form>`;
}

// What the owner sees in place of a new certificate until they rate the course.
export function ratingStep(ctx, cert, draft) {
  return `<section class="section"><div class="wrap fb-wrap"><span class="eyebrow">Course completed</span><h1>Your certificate is ready</h1><p class="muted">Two quick questions about ${esc(cert.course_title)}, about 20 seconds. Your certificate opens straight after, whatever rating you give.</p>${draft ? `<div class="flash err" role="alert">${esc(draft.error)}</div>` : ""}<div class="card">${feedbackForm(ctx, cert, draft, "Open my certificate")}</div></div></section>`;
}

// What anyone else sees at the link of a certificate its owner has not opened yet: still proof that it is genuine.
export function verifiedOnly(ctx, cert, date) {
  return `<section class="section"><div class="wrap fb-wrap"><span class="eyebrow">Certificate check</span><h1>This certificate is genuine</h1><div class="card"><dl class="fb-facts"><div><dt>Learner</dt><dd>${esc(cert.learner_name)}</dd></div><div><dt>Course completed</dt><dd>${esc(cert.course_title)}</dd></div><div><dt>Issued</dt><dd>${esc(date)}</dd></div><div><dt>Certificate</dt><dd>${esc(cert.code)}</dd></div></dl></div>${ctx.session ? "" : `<p class="fb-mine"><b>Is this yours?</b> Log in to open the full certificate, print it and add it to LinkedIn.</p><p><a class="btn" href="/login?next=${encodeURIComponent(`/certificates/${cert.code}`)}">Log in to open it</a></p>`}</div></section>`;
}

// On an opened certificate: change the feedback, take a comment down, or (older certificates) leave feedback for the first time.
export function feedbackPanel(ctx, cert, fb, draft) {
  const state = !fb ? "" : { private: "", pending: "Your comment is waiting for the Academy team to read it.", approved: "Your comment is on the course page. Untick the box and save to take it down.", hidden: "Your comment is not on the course page." }[fb.status];
  return `<details class="card noprint fb-more"${draft ? " open" : ""}><summary>${fb ? "Change your feedback" : "Rate this course"}</summary>${state ? `<p class="small muted">${state}</p>` : ""}${draft ? `<div class="flash err" role="alert">${esc(draft.error)}</div>` : ""}${feedbackForm(ctx, cert, draft || fb, fb ? "Save feedback" : "Send feedback")}</details>`;
}

// Saves the form. Returns a redirect, or null plus the draft (via onError) so typed text is not lost.
export async function feedbackPost(env, ctx, code, f, onError) {
  const cert = await env.DB.prepare("SELECT * FROM certificates WHERE code = ? AND user_id = ?").bind(code, ctx.session.user.id).first();
  if (!cert) return notFound(ctx);
  const rating = int(f.get("rating")), helped = String(f.get("helped") || "");
  const comment = String(f.get("comment") || "").replace(/\r\n/g, "\n").trim().slice(0, COMMENT_MAX);
  const okRating = rating >= 1 && rating <= 5, okHelped = Object.hasOwn(HELPED, helped);
  if (!okRating || !okHelped) return onError({ rating, helped, comment, show_name: f.get("show_name") ? 1 : 0, error: !okRating ? "Choose a star rating first." : "Choose what helped you most." });
  const show = comment && f.get("show_name") ? 1 : 0;
  // Unchanged text keeps the admin's decision. New text, or consent given again, goes back to waiting. No consent = private at once.
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO course_feedback (user_id, course_id, rating, helped, comment, show_name, display_name, status, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, CASE WHEN ?6 = 1 THEN 'pending' ELSE 'private' END, ${NOW_MS})
      ON CONFLICT(user_id, course_id) DO UPDATE SET
        status = CASE WHEN excluded.show_name = 0 THEN 'private' WHEN course_feedback.show_name = 1 AND course_feedback.comment = excluded.comment AND course_feedback.status IN ('approved','hidden') THEN course_feedback.status ELSE 'pending' END,
        rating = excluded.rating, helped = excluded.helped, comment = excluded.comment, show_name = excluded.show_name, display_name = excluded.display_name, updated_at = excluded.updated_at`).bind(cert.user_id, cert.course_id, rating, helped, comment, show, nameOf(cert.learner_name)),
    env.DB.prepare("UPDATE certificates SET needs_rating = 0 WHERE code = ?").bind(code),
  ]);
  return redirect(`/certificates/${code}?ok=${encodeURIComponent(cert.needs_rating ? "Thank you. Here is your certificate." : "Thank you. Your feedback is saved.")}`);
}

// ---------- course page ----------
export async function courseComments(env, courseId) {
  const { results } = await env.DB.prepare("SELECT comment, display_name FROM course_feedback WHERE course_id = ? AND status = 'approved' AND show_name = 1 AND comment != '' ORDER BY updated_at DESC LIMIT 6").bind(courseId).all();
  if (!results.length) return "";
  return `<section class="cd-said" aria-labelledby="said-h"><p class="micro cd-k">Learner comments</p><h2 id="said-h">From people who finished</h2><ul>${results.map((r) => `<li><blockquote>${esc(r.comment).replace(/\n+/g, "<br>")}</blockquote><p class="small"><b>${esc(r.display_name || "Academy learner")}</b></p></li>`).join("")}</ul><p class="small muted">A selection chosen by the Academy team, shown with each learner's permission.</p></section>`;
}

// ---------- admin ----------
export const waitingCount = async (env) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM course_feedback WHERE status = 'pending'").first())?.n || 0;

const TABS = { pending: ["Waiting for you", "f.status = 'pending'"], approved: ["On the course page", "f.status = 'approved'"], low: ["1 and 2 stars", "f.rating <= 2"], all: ["All feedback", "1 = 1"] };
const LABEL = { private: "Private", pending: "Waiting", approved: "On the course page", hidden: "Not shown" };

export async function adminFeedback(env, ctx, url) {
  const show = Object.hasOwn(TABS, url.searchParams.get("show") || "") ? url.searchParams.get("show") : "pending";
  const pa = pageArgs(url), where = TABS[show][1];
  const [sums, helped, total, rows] = await Promise.all([
    env.DB.prepare("SELECT c.id, c.title, COUNT(*) AS n, AVG(f.rating) AS avg, SUM(f.rating <= 2) AS low, SUM(f.comment != '') AS comments FROM course_feedback f JOIN courses c ON c.id = f.course_id GROUP BY c.id ORDER BY n DESC").all(),
    env.DB.prepare("SELECT course_id, helped, COUNT(*) AS n FROM course_feedback GROUP BY course_id, helped ORDER BY n DESC").all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM course_feedback f WHERE ${where}`).first(),
    env.DB.prepare(`SELECT f.*, u.name, u.email, c.title AS course_title FROM course_feedback f JOIN users u ON u.id = f.user_id JOIN courses c ON c.id = f.course_id WHERE ${where} ORDER BY f.updated_at DESC, f.id DESC LIMIT ${pa.per} OFFSET ${pa.offset}`).all(),
  ]);
  const top = (cid) => helped.results.filter((h) => h.course_id === cid).slice(0, 3).map((h) => `${esc(HELPED[h.helped] || h.helped)} (${h.n})`).join(", ");
  const summary = sums.results.length ? `<div style="overflow-x:auto;margin-bottom:26px"><table><tr><th>Course</th><th>Ratings</th><th>Average</th><th>1 and 2 stars</th><th>Comments</th><th>Helped most</th></tr>${sums.results.map((s) => `<tr><td><b>${esc(s.title)}</b></td><td>${s.n}</td><td>${Number(s.avg).toFixed(1)} of 5</td><td>${s.low}</td><td>${s.comments}</td><td class="small">${top(s.id)}</td></tr>`).join("")}</table></div>` : "";
  const tabs = Object.entries(TABS).map(([k, [l]]) => `<a class="btn ${k === show ? "" : "sec"} sm" href="/admin/feedback?show=${k}"${k === show ? ' aria-current="page"' : ""}>${l}</a>`).join("");
  const act = (r) => {
    if (!r.comment) return "";
    if (!r.show_name) return '<p class="small muted" style="margin-top:12px">The learner did not agree to show this comment, so it stays private.</p>';
    const b = (to, label, cls) => `<button class="btn ${cls} sm" type="submit" name="to" value="${to}">${label}</button>`;
    return `<form method="post" action="/admin/feedback/save" class="row" style="margin-top:14px">${csrf(ctx.session)}<input type="hidden" name="id" value="${r.id}"><input type="hidden" name="v" value="${esc(r.updated_at)}"><input type="hidden" name="show" value="${show}">${r.status !== "approved" ? b("approved", "Show on course page", "") : ""}${r.status !== "hidden" ? b("hidden", r.status === "approved" ? "Take down" : "Do not show", "sec") : ""}</form>`;
  };
  const items = rows.results.map((r) => `<div class="card" style="margin-bottom:14px"><div class="row sb"><div><b>${esc(r.name)}</b> <span class="small muted">${esc(r.email)}</span><div class="small muted">${esc(r.course_title)} &middot; ${esc(r.updated_at.slice(0, 16))}</div></div><span class="pill">${LABEL[r.status]}</span></div><p style="margin-top:10px"><span class="fb-given" role="img" aria-label="${r.rating} out of 5 stars">${"&#9733;".repeat(r.rating)}<i>${"&#9733;".repeat(5 - r.rating)}</i></span> <span class="small muted">Helped most: ${esc(HELPED[r.helped] || r.helped)}</span></p>${r.comment ? `<p style="margin-top:8px;white-space:pre-line;overflow-wrap:anywhere">${esc(r.comment)}</p>` : ""}${act(r)}</div>`).join("");
  const empty = { pending: "No comments are waiting.", approved: "No comments are on a course page yet.", low: "No low ratings.", all: "No feedback yet. It arrives when learners open a new certificate." }[show];
  const pages = pager("/admin/feedback", { ...pa, q: "" }, total.n).replaceAll("/admin/feedback?", `/admin/feedback?show=${show}&amp;`);
  const body = `<section class="section"><div class="wrap"><h1 style="font-size:2rem;margin-bottom:6px">Feedback</h1><p class="muted" style="margin-bottom:18px">Learners rate a course before a new certificate opens. Ratings stay private. A comment goes on the course page only if the learner agreed and you approve it.</p>${summary}<div class="row" style="margin-bottom:18px">${tabs}</div>${items || `<p class="muted">${empty}</p>`}${rows.results.length ? pages : ""}</div></section>`;
  return render({ ...ctx, title: "Feedback | Academy", robots: "noindex", body });
}

export async function adminFeedbackSave(env, ctx, f) {
  const id = int(f.get("id")), to = f.get("to") === "approved" ? "approved" : "hidden";
  const show = Object.hasOwn(TABS, String(f.get("show") || "")) ? f.get("show") : "pending";
  // updated_at must match the page the admin was looking at, so a comment edited since then is never approved unread.
  const r = await env.DB.prepare("UPDATE course_feedback SET status = ? WHERE id = ? AND updated_at = ? AND show_name = 1 AND comment != ''").bind(to, id, String(f.get("v") || "")).run();
  const back = (k, t) => redirect(`/admin/feedback?show=${show}&${k}=${encodeURIComponent(t)}`);
  if (!r.meta?.changes) return back("err", "The learner changed this feedback after you opened the page. Please read it again.");
  await audit(env, ctx.session.user.id, "feedback_" + to, String(id));
  return back("ok", to === "approved" ? "The comment is on the course page." : "The comment is not shown.");
}
