// Instructor/admin area: courses, modules, lessons, students, access grants, invites.
import { itemPath } from "./guides.js";
import { esc, redirect, jsonResponse, slugify } from "../shared/html.js";
import * as A from "../shared/auth.js";
import { renderMarkdown } from "../shared/markdown.js";
import { render, csrf, ngn, pageArgs, searchBox, pager } from "./ui.js";
import { audit, notFound } from "./student.js";
import { adminOrders, payMode, ensureRefundsTable, REFUNDED_KOBO } from "./pay.js";
import * as L from "./learning.js";
import * as E from "./emailadmin.js";
import * as BG from "./badges.js";
import { sendTemplate, siteUrl } from "./mail.js";
import { workshopAdmin, workshopCsv } from "./workshop.js";
import * as EV from "./events.js";
import * as F from "./files.js";
import * as N from "./nudges.js";
import * as FB from "./feedback.js";

const back = (path, ok, err) => redirect(`${path}?${ok ? "ok=" + encodeURIComponent(ok) : "err=" + encodeURIComponent(err)}`);
const int = (v, d = 0) => { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : d; };
const wrap = (inner) => `<section class="section"><div class="wrap">${inner}</div></section>`;
// The sidebar in ui.js adminShell replaces the old row of pill buttons (admin-only items are hidden from instructors there). Pages still call subnav(), so it returns nothing.
const subnav = () => "";

const PREVIEW_JS = `(function(){var f=document.querySelector('form[data-csrf]'),csrf=f.dataset.csrf,md=document.getElementById('md'),pv=document.getElementById('pv'),t;function go(){clearTimeout(t);t=setTimeout(function(){fetch('/admin/preview',{method:'POST',headers:{'content-type':'application/json','x-csrf':csrf},body:JSON.stringify({md:md.value})}).then(function(r){return r.json()}).then(function(d){pv.innerHTML=d.html}).catch(function(){})},300)}md.addEventListener('input',go);go()})();`;

async function overview(env, ctx) {
  const DB = env.DB;
  await ensureRefundsTable(env);
  const k = await DB.prepare(`SELECT
    (SELECT COUNT(*) FROM users WHERE role='student') AS learners,
    (SELECT COUNT(*) FROM users WHERE role='student' AND created_at >= datetime('now','-7 days')) AS new7,
    (SELECT COUNT(DISTINCT user_id) FROM progress WHERE completed_at >= datetime('now','-7 days')) AS active7,
    (SELECT COALESCE(SUM(amount_kobo - ${REFUNDED_KOBO}),0) FROM orders WHERE status='paid' AND COALESCE(paid_at,created_at) >= strftime('%Y-%m-01','now')) AS rev_kobo,
    (SELECT COUNT(*) FROM orders WHERE status='paid' AND ${REFUNDED_KOBO} < amount_kobo AND COALESCE(paid_at,created_at) >= strftime('%Y-%m-01','now')) AS rev_n,
    (SELECT COUNT(*) FROM certificates) AS certs,
    (SELECT COUNT(*) FROM certificates WHERE issued_at >= datetime('now','-7 days')) AS certs7,
    (SELECT COUNT(*) FROM submissions WHERE status='submitted') AS waiting,
    (SELECT COUNT(*) FROM course_feedback WHERE status='pending') AS comments,
    (SELECT COUNT(*) FROM courses WHERE status='draft') AS drafts,
    (SELECT COUNT(*) FROM email_log WHERE status='failed' AND created_at >= datetime('now','-7 days')) AS mailfail`).first();
  const weeks = (await DB.prepare("SELECT CAST((julianday('now') - julianday(created_at)) / 7 AS INTEGER) AS w, COUNT(*) AS n FROM enrollments WHERE created_at >= datetime('now','-56 days') GROUP BY w").all()).results;
  const wk = Array.from({ length: 8 }, (_, i) => (weeks.find((r) => r.w === 7 - i) || { n: 0 }).n);
  const max = Math.max(1, ...wk);
  const ev = (await DB.prepare("SELECT e.id, e.title, e.type, e.starts_at, e.capacity, (SELECT COUNT(*) FROM event_signups s WHERE s.event_id=e.id) AS regs FROM events e WHERE e.status='published' AND e.ends_at >= strftime('%Y-%m-%dT%H:%M:%SZ','now') ORDER BY e.starts_at LIMIT 4").all()).results;
  let ws = null;
  try { ws = await DB.prepare("SELECT COUNT(*) AS n, SUM(created_at >= datetime('now','-7 days')) AS n7 FROM workshop_registrations").first(); } catch { ws = null; }
  const courses = (await DB.prepare(`SELECT c.id, c.title, c.slug, c.status, c.price_ngn,
    (SELECT COUNT(*) FROM lessons l WHERE l.course_id=c.id) AS lessons,
    (SELECT COUNT(*) FROM enrollments e WHERE e.course_id=c.id) AS learners,
    (SELECT COUNT(*) FROM progress p JOIN lessons l ON l.id=p.lesson_id JOIN enrollments e ON e.user_id=p.user_id AND e.course_id=l.course_id WHERE l.course_id=c.id) AS done,
    (SELECT COUNT(*) FROM certificates x WHERE x.course_id=c.id) AS certs
    FROM courses c ORDER BY c.status='published' DESC, c.position, c.id LIMIT 12`).all()).results;
  const num = (n) => Number(n || 0).toLocaleString("en-NG");
  const wat = (iso) => new Date(new Date(iso).getTime() + 3600e3);
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hello = ctx.session.user.name ? esc(String(ctx.session.user.name).split(" ")[0]) : "there";
  const kpi = (label, val, note) => `<div class="kpi"><span>${label}</span><b>${val}</b>${note ? `<small>${note}</small>` : ""}</div>`;
  const todo = (href, text, n, doneText) => n ? `<a class="todo" href="${href}"><span>${text}</span><b>${num(n)}</b></a>` : doneText ? `<div class="todo done"><span>${doneText}</span><b>0</b></div>` : "";
  const todos = [
    todo("/admin/reviews", "Assignments waiting for review", k.waiting, "No assignments waiting"),
    ctx.session.user.role === "admin" ? todo("/admin/feedback", "Learner comments waiting for approval", k.comments, "") : "",
    todo("/admin/courses", "Draft courses not yet published", k.drafts, ""),
    ctx.session.user.role === "admin" && ws && ws.n ? `<a class="todo" href="/admin/workshop"><span>Workshop registrations${ws.n7 ? `, ${num(ws.n7)} this week` : ""}</span><b>${num(ws.n)}</b></a>` : "",
    ctx.session.user.role === "admin" ? todo("/admin/emails", "Emails that failed in the last 7 days", k.mailfail, "") : "",
  ].join("");
  const payLine = { off: "Payments are not set up yet", test: "Payments are in TEST mode (no real money)", live: "Payments are LIVE" }[payMode(env)];
  const body = wrap(`<div class="row sb" style="align-items:flex-end"><div><h1 style="font-size:1.9rem">Good to see you, ${hello}</h1><p class="muted" style="margin-top:4px">Here is how the academy is doing. ${payLine}.</p></div><div class="row"><a class="btn sec" href="/admin/events/new">New event</a><a class="btn" href="/admin/courses/new">Create a course</a></div></div>
<div class="kpis">${kpi("Learners", num(k.learners), k.new7 ? `+${num(k.new7)} this week` : "")}${kpi("Active in the last 7 days", num(k.active7), "")}${ctx.session.user.role === "admin" ? kpi("Revenue this month", "&#8358;" + num(Math.round(k.rev_kobo / 100)), k.rev_n ? `${num(k.rev_n)} paid order${k.rev_n === 1 ? "" : "s"}` : "") : kpi("Reviews waiting", num(k.waiting), "")}${kpi("Certificates issued", num(k.certs), k.certs7 ? `+${num(k.certs7)} this week` : "")}</div>
<div class="panels"><div class="panel" style="flex:2 1 420px"><h2>New enrolments per week</h2><div class="bars" role="img" aria-label="Enrolments per week for the last 8 weeks: ${wk.join(", ")}">${wk.map((n) => `<div>${n}<i style="height:${Math.round((n / max) * 140)}px"></i></div>`).join("")}</div><div class="barlabels">${wk.map((_, i) => `<span>${i === 7 ? "This wk" : `${7 - i}w ago`}</span>`).join("")}</div></div>
<div class="panel" style="flex:1 1 300px"><h2>Needs you</h2>${todos || '<p class="muted small">Nothing waiting. Nice.</p>'}</div></div>
<div class="panels"><div class="panel" style="flex:2 1 520px;overflow-x:auto"><div class="row sb" style="margin-bottom:8px"><h2 style="margin:0">Courses</h2><a class="small" href="/admin/courses">All courses</a></div><table><tr><th>Course</th><th>Status</th><th>Price</th><th>Learners</th><th>Avg progress</th><th>Certificates</th></tr>${courses.map((c) => { const pct = c.learners && c.lessons ? Math.round((c.done / (c.learners * c.lessons)) * 100) : 0; return `<tr><td><a href="/admin/courses/${c.id}"><b>${esc(c.title)}</b></a></td><td><span class="pill ${c.status === "published" ? "free" : ""}">${c.status}</span></td><td>${ngn(c.price_ngn)}</td><td>${num(c.learners)}</td><td>${c.learners ? pct + "%" : "&ndash;"}</td><td>${num(c.certs)}</td></tr>`; }).join("") || '<tr><td colspan="6" class="muted">No courses yet.</td></tr>'}</table></div>
<div class="panel" style="flex:1 1 300px"><div class="row sb" style="margin-bottom:8px"><h2 style="margin:0">Upcoming events</h2><a class="small" href="/admin/events">Calendar</a></div>${ev.map((e) => { const d = wat(e.starts_at); return `<a class="upc" href="/admin/events/${e.id}"><span class="d"><b>${d.getUTCDate()}</b><span>${MON[d.getUTCMonth()]}</span></span><span><b>${esc(e.title)}</b><br><span class="small muted">${esc(e.type)} &middot; ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} WAT &middot; ${num(e.regs)}${e.capacity ? ` of ${num(e.capacity)}` : ""} registered</span></span></a>`; }).join("") || `<p class="muted small">No upcoming events. <a href="/admin/events/new">Add one</a>.</p>`}</div></div>`);
  return render({ ...ctx, title: "Dashboard | Academy admin", robots: "noindex", body });
}

async function coursesList(env, ctx) {
  const { results } = await env.DB.prepare("SELECT c.*, (SELECT COUNT(*) FROM lessons l WHERE l.course_id=c.id) AS lessons, (SELECT COUNT(*) FROM enrollments e WHERE e.course_id=c.id) AS students FROM courses c ORDER BY position, id").all();
  return render({ ...ctx, title: "Courses | Academy", robots: "noindex", body: wrap(`${subnav(ctx.path, ctx.session.user.role)}<div class="row sb" style="margin-bottom:16px"><h1 style="font-size:2rem">Courses</h1><a class="btn" href="/admin/courses/new">New course</a></div><table><tr><th>Course</th><th>Status</th><th>Price</th><th>Lessons</th><th>Students</th></tr>${results.map((c) => `<tr><td><a href="/admin/courses/${c.id}"><b>${esc(c.title)}</b></a><div class="small muted mono">${esc(itemPath(c))}</div></td><td><span class="pill ${c.status === "published" ? "free" : ""}">${c.status}</span></td><td>${ngn(c.price_ngn)}</td><td>${c.kind === "guide" ? "Guide" : c.lessons}</td><td>${c.students}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">No courses yet.</td></tr>`}</table>`) });
}

async function courseEditor(env, ctx, id, url = null) {
  const c = id ? await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(id).first() : { id: "", slug: "", title: "", summary: "", description_md: "", cover: "", level: "Beginner", price_ngn: 0, status: "draft", position: 0, kind: "course" };
  if (!c) return null;
  const admin = ctx.session.user.role === "admin";
  let curr = "";
  if (id) {
    const { results: mods } = await env.DB.prepare("SELECT m.*, (SELECT COUNT(*) FROM quiz_questions q WHERE q.module_id = m.id) AS qn FROM modules m WHERE m.course_id = ? ORDER BY m.position, m.id").bind(id).all();
    const { results: les } = await env.DB.prepare("SELECT id, module_id, title, position, free_preview, video_url FROM lessons WHERE course_id = ? ORDER BY position, id").bind(id).all();
    const pa = admin ? pageArgs(url) : { q: "", like: "", per: 50, offset: 0, page: 1 };
    const enrWhere = `e.course_id = ?1${admin && pa.q ? " AND (u.email LIKE ?2 ESCAPE '\\' OR u.name LIKE ?2 ESCAPE '\\')" : ""}`;
    const enrBind = admin && pa.q ? [id, pa.like] : [id];
    const enrTotal = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM enrollments e JOIN users u ON u.id = e.user_id WHERE ${enrWhere}`).bind(...enrBind).first()).n;
    const enr = admin ? (await env.DB.prepare(`SELECT u.id, u.email, u.name, e.source FROM enrollments e JOIN users u ON u.id = e.user_id WHERE ${enrWhere} ORDER BY e.created_at DESC LIMIT ${pa.per} OFFSET ${pa.offset}`).bind(...enrBind).all()).results : [];
    const enrNav = { box: searchBox(`/admin/courses/${id}`, pa.q, "Search learners on this course"), pages: pager(`/admin/courses/${id}`, pa, enrTotal) };
    const canDelMod = admin || !(await courseLockedForInstructor(env, id));
    const curriculumHtml = c.kind === "guide" ? "" : `<div class="row sb" style="margin:36px 0 12px"><h2>Curriculum</h2><a class="btn sec sm" href="/admin/courses/${id}/progress">Learner progress</a></div>${mods.map((m) => `<div class="card" style="margin-bottom:14px"><form method="post" action="/admin/modules/save" class="row">${csrf(ctx.session)}<input type="hidden" name="id" value="${m.id}"><input type="hidden" name="course_id" value="${id}"><input type="text" name="title" value="${esc(m.title)}" aria-label="Module title" style="flex:1;min-width:200px" required><input type="number" name="position" value="${m.position}" aria-label="Order" style="width:80px"><button class="btn sec sm" type="submit">Save module</button></form><div class="row" style="margin-top:8px">${canDelMod ? `<form method="post" action="/admin/modules/delete" data-confirm="Delete this module and all its lessons?" style="margin:0">${csrf(ctx.session)}<input type="hidden" name="id" value="${m.id}"><input type="hidden" name="course_id" value="${id}"><button class="btn bad sm" type="submit">Delete module</button></form>` : ""} <a class="btn sec sm" href="/admin/modules/${m.id}">Checkpoint: ${m.qn} quiz question${m.qn === 1 ? "" : "s"}${m.assignment_md ? ", assignment" : ", no assignment"}</a></div><ul style="list-style:none;padding:0;margin:14px 0">${les.filter((l) => l.module_id === m.id).map((l) => `<li style="padding:8px 0;border-top:1px solid #e8e3d9" class="row sb"><a href="/admin/lessons/${l.id}">${esc(l.title)}</a><span class="small muted">#${l.position}${l.free_preview ? " &middot; free preview" : ""}${l.video_url ? " &middot; video" : ""}</span></li>`).join("") || '<li class="muted small">No lessons yet.</li>'}</ul><form method="post" action="/admin/lessons/new" class="row">${csrf(ctx.session)}<input type="hidden" name="course_id" value="${id}"><input type="hidden" name="module_id" value="${m.id}"><input type="text" name="title" placeholder="New lesson title" aria-label="New lesson title" style="flex:1;min-width:200px" required><button class="btn sm" type="submit">Add lesson</button></form></div>`).join("")}
<form method="post" action="/admin/modules/save" class="card row">${csrf(ctx.session)}<input type="hidden" name="course_id" value="${id}"><input type="text" name="title" placeholder="New module title, e.g. Getting started" aria-label="New module title" style="flex:1;min-width:200px" required><button class="btn" type="submit">Add module</button></form>
`;
    curr = `${curriculumHtml}<h2 style="margin:36px 0 12px">Access</h2>${admin ? `<p class="muted small">Students on free courses enrol themselves. For paid courses, grant access here by email (the person must have signed up first).</p>
<form method="post" action="/admin/enroll" class="row" style="margin:12px 0">${csrf(ctx.session)}<input type="hidden" name="course_id" value="${id}"><input type="email" name="email" placeholder="student@email.com" aria-label="Student email" style="flex:1;min-width:220px" required><button class="btn" type="submit">Grant access</button></form>
${enrNav.box}<table><tr><th>Student</th><th>Source</th><th></th></tr>${enr.map((e) => `<tr><td>${esc(e.name)} <span class="muted small">${esc(e.email)}</span></td><td>${esc(e.source)}</td><td><form method="post" action="/admin/unenroll" data-confirm="Remove this student's access to the course? Their progress is kept.">${csrf(ctx.session)}<input type="hidden" name="course_id" value="${id}"><input type="hidden" name="user_id" value="${e.id}"><button class="btn bad sm" type="submit">Remove access</button></form></td></tr>`).join("") || '<tr><td colspan="3" class="muted">No students yet.</td></tr>'}</table>${enrNav.pages}` : `<p class="muted small">${enrTotal} learner${enrTotal === 1 ? "" : "s"} enrolled. Learner email lists and paid-course grants are admin-only.</p>`}`;
  }
  const body = wrap(`${subnav("/admin/courses", ctx.session.user.role)}<form method="post" action="/admin/courses/save" data-csrf="${esc(ctx.session.csrf)}">${csrf(ctx.session)}<input type="hidden" name="id" value="${esc(c.id)}"><div class="row sb"><h1 style="font-size:1.8rem">${id ? (c.kind === "guide" ? "Edit guide" : "Edit course") : "New course"}</h1><div class="row"><select name="status" aria-label="Status" style="width:auto"><option value="draft"${c.status === "draft" ? " selected" : ""}>Draft</option><option value="published"${c.status === "published" ? " selected" : ""}>Published</option></select><button class="btn" type="submit">Save</button>${id && c.status === "published" ? `<a class="btn sec" href="${esc(itemPath(c))}" target="_blank" rel="noopener">View</a>` : id ? `<a class="btn sec" href="${esc(itemPath(c))}" target="_blank" rel="noopener">Preview</a>` : ""}</div></div>
<label for="kind">Type</label><select id="kind" name="kind" style="width:auto"><option value="course"${c.kind === "guide" ? "" : " selected"}>Course (lessons)</option><option value="guide"${c.kind === "guide" ? " selected" : ""}>Guide (a file people download)</option></select>
<label for="title">Title</label><input id="title" type="text" name="title" value="${esc(c.title)}" maxlength="160" required>
<div class="grid g2"><div><label for="slug">URL ending</label><input id="slug" type="text" name="slug" value="${esc(c.slug)}" pattern="[a-z0-9\\-]*" maxlength="80"></div><div><label for="level">Level</label><select id="level" name="level">${["Beginner", "Intermediate", "Advanced", "All levels"].map((l) => `<option${c.level === l ? " selected" : ""}>${l}</option>`).join("")}</select></div></div>
<div class="grid g2"><div><label for="price">Price in naira (0 means free${admin ? "" : "; admin only"})</label><input id="price" type="number" name="price_ngn" min="0" max="10000000" value="${c.price_ngn}"${admin ? "" : " readonly"}></div><div><label for="cover">Cover image URL (optional)</label><input id="cover" type="text" name="cover" value="${esc(c.cover)}" placeholder="https://..."></div></div>
<label for="summary">One-line summary</label><input id="summary" type="text" name="summary" value="${esc(c.summary)}" maxlength="300">
<div class="split" style="margin-top:6px"><div><label for="md">Description (Markdown)</label><textarea id="md" name="description_md" class="md" style="min-height:240px">${esc(c.description_md)}</textarea></div><div><label>Preview</label><div class="preview prose" id="pv" style="min-height:240px"></div></div></div>
<p style="margin-top:16px"><button class="btn" type="submit">Save</button></p></form>${id ? `<h2 style="margin:36px 0 6px">Cover image</h2>${c.cover ? `<img src="${esc(c.cover)}" alt="" style="width:320px;aspect-ratio:16/9;object-fit:cover;border-radius:0;border:1px solid #d8d3c8">` : `<p class="muted small">No cover yet. Catalogue cards show the course title instead.</p>`}${F.coverUpload(env, ctx, c)}${await F.courseFilesPanel(env, ctx, c)}` : ""}${curr}${id && admin ? `<form method="post" action="/admin/courses/delete" data-confirm="Delete this course, its lessons and all progress permanently?" style="margin-top:40px">${csrf(ctx.session)}<input type="hidden" name="id" value="${id}"><button class="btn bad sm" type="submit">Delete course</button></form>` : ""}`);
  return render({ ...ctx, title: "Edit course | Academy", robots: "noindex", body, script: PREVIEW_JS });
}

async function courseSave(env, ctx, f) {
  const id = int(f.get("id")), title = String(f.get("title") || "").trim().slice(0, 160), here = id ? `/admin/courses/${id}` : "/admin/courses/new";
  if (!title) return back(here, "", "Add a title first.");
  const admin = ctx.session.user.role === "admin";
  const cover = String(f.get("cover") || "").trim().slice(0, 500);
  if (cover && !/^https:\/\//.test(cover) && !/^\/(files\/\d+|assets)\/[^\s"'<>]+$/.test(cover)) return back(here, "", "Cover image must start with https:// or be an uploaded file.");
  let slug = slugify(String(f.get("slug") || "") || title) || "course";
  for (let i = 2; await env.DB.prepare("SELECT 1 FROM courses WHERE slug = ? AND id != ?").bind(slug, id).first(); i++) slug = slugify(`${slug.replace(/-\d+$/, "")}-${i}`);
  const level = ["Beginner", "Intermediate", "Advanced", "All levels"].includes(f.get("level")) ? f.get("level") : "Beginner";
  let price = Math.min(10000000, Math.max(0, int(f.get("price_ngn"))));
  if (!admin) {
    // Prevent instructors from zeroing out paid course prices to bypass paid-access controls.
    if (id) {
      const existing = await env.DB.prepare("SELECT price_ngn FROM courses WHERE id = ?").bind(id).first();
      if (!existing) return notFound(ctx);
      if (price !== existing.price_ngn) return back(here, "", "Only an admin can change a course price.");
      price = existing.price_ngn;
    } else if (price > 0) {
      return back(here, "", "Only an admin can set a paid course price.");
    }
  }
  const was = id ? (await env.DB.prepare("SELECT kind, (SELECT COUNT(*) FROM modules m WHERE m.course_id = courses.id) AS mods FROM courses WHERE id = ?").bind(id).first()) || {} : {};
  const kind = ["course", "guide"].includes(f.get("kind")) ? f.get("kind") : was.kind || "course";
  if (kind === "guide" && was.mods) return back(here, "", "This course has modules, so it cannot become a guide. Create a new item and choose Guide instead.");
  const status = f.get("status") === "published" ? "published" : "draft";
  const summary = String(f.get("summary") || "").trim().slice(0, 300), desc = String(f.get("description_md") || "").slice(0, 100000);
  if (id) {
    if (admin) {
      await env.DB.prepare("UPDATE courses SET slug=?, title=?, summary=?, description_md=?, cover=?, level=?, price_ngn=?, kind=CASE WHEN ?='guide' AND EXISTS (SELECT 1 FROM modules m WHERE m.course_id = courses.id) THEN kind ELSE ? END, status=?, updated_at=datetime('now') WHERE id=?").bind(slug, title, summary, desc, cover, level, price, kind, kind, status, id).run();
    } else {
      await env.DB.prepare("UPDATE courses SET slug=?, title=?, summary=?, description_md=?, cover=?, level=?, kind=CASE WHEN ?='guide' AND EXISTS (SELECT 1 FROM modules m WHERE m.course_id = courses.id) THEN kind ELSE ? END, status=?, updated_at=datetime('now') WHERE id=?").bind(slug, title, summary, desc, cover, level, kind, kind, status, id).run();
    }
    await audit(env, ctx.session.user.id, "course_saved", `${title} (${status})`);
    return back(here, "Saved.");
  }
  const r = await env.DB.prepare("INSERT INTO courses (slug,title,summary,description_md,cover,level,price_ngn,kind,status) VALUES (?,?,?,?,?,?,?,?,?)").bind(slug, title, summary, desc, cover, level, price, kind, status).run();
  await audit(env, ctx.session.user.id, "course_created", title);
  return back(`/admin/courses/${r.meta.last_row_id}`, kind === "guide" ? "Guide created. Upload the file below." : "Course created. Add a module and lessons below.");
}

async function lessonEditor(env, ctx, id) {
  const l = await env.DB.prepare("SELECT l.*, c.title AS course_title, c.slug AS course_slug FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ?").bind(id).first();
  if (!l) return null;
  const { results: mods } = await env.DB.prepare("SELECT id, title FROM modules WHERE course_id = ? ORDER BY position, id").bind(l.course_id).all();
  const canDel = ctx.session.user.role === "admin" || !(await courseLockedForInstructor(env, l.course_id));
  const body = wrap(`${subnav("/admin/courses", ctx.session.user.role)}<p class="small"><a href="/admin/courses/${l.course_id}">&larr; ${esc(l.course_title)}</a></p><form method="post" action="/admin/lessons/save" data-csrf="${esc(ctx.session.csrf)}">${csrf(ctx.session)}<input type="hidden" name="id" value="${l.id}"><div class="row sb"><h1 style="font-size:1.7rem">Edit lesson</h1><div class="row"><a class="btn sec" href="/learn/${esc(l.course_slug)}/${l.id}" target="_blank" rel="noopener">Preview</a><button class="btn" type="submit">Save</button></div></div>
<label for="title">Title</label><input id="title" type="text" name="title" value="${esc(l.title)}" maxlength="160" required>
<div class="grid g3" style="gap:14px"><div><label for="mod">Module</label><select id="mod" name="module_id">${mods.map((m) => `<option value="${m.id}"${m.id === l.module_id ? " selected" : ""}>${esc(m.title)}</option>`).join("")}</select></div><div><label for="pos">Order in module</label><input id="pos" type="number" name="position" value="${l.position}"></div><div><label for="dur">Minutes</label><input id="dur" type="number" name="duration_min" min="0" max="600" value="${l.duration_min}"></div></div>
<label for="video">Video link (YouTube, Vimeo, Cloudflare Stream, or a direct .mp4 link)</label><input id="video" type="text" name="video_url" value="${esc(l.video_url)}" placeholder="https://www.youtube.com/watch?v=..."><label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="free_preview" value="1"${l.free_preview ? " checked" : ""} style="width:auto"> Free preview: anyone can open this lesson without enrolling</label>
<div class="split" style="margin-top:6px"><div><div class="row sb" style="margin:16px 0 5px"><label for="md" style="margin:0">Lesson text (Markdown)</label><div class="row">${F.imageButton(env, ctx, l)}</div></div><textarea id="md" name="body_md" class="md">${esc(l.body_md)}</textarea></div><div><label>Preview</label><div class="preview prose" id="pv"></div></div></div><p style="margin-top:16px"><button class="btn" type="submit">Save</button></p></form>
${await F.lessonFilesPanel(env, ctx, l)}
${canDel ? `<form method="post" action="/admin/lessons/delete" data-confirm="Delete this lesson?" style="margin-top:32px">${csrf(ctx.session)}<input type="hidden" name="id" value="${l.id}"><input type="hidden" name="course_id" value="${l.course_id}"><button class="btn bad sm" type="submit">Delete lesson</button></form>` : ""}`);
  return render({ ...ctx, title: "Edit lesson | Academy", robots: "noindex", body, script: PREVIEW_JS + F.IMAGE_INSERT_JS });
}

// ---------- people who signed up but never joined a course ----------
// One press enrols everyone. Their welcome emails go out a few a day (N.welcomePass) to stay inside the provider's
// daily limit: the first group straight away, the rest from the morning cron.
// The CAST matters: D1 binds numbers as floats, which would build "enrolled:7:1.0".
// Anyone who was in the starter course before and was removed (their welcome is in email_log) is left alone.
const NO_COURSE = `u.role = 'student' AND NOT EXISTS (SELECT 1 FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE e.user_id = u.id AND c.kind = 'course')
  AND NOT EXISTS (SELECT 1 FROM email_log x WHERE x.dedupe = 'enrolled:' || u.id || ':' || CAST(?1 AS INTEGER))`;
const starterCourse = (env) => env.DB.prepare("SELECT id, slug, title FROM courses WHERE slug = ? AND status = 'published' AND price_ngn = 0").bind(N.plan(env).slug).first();

async function noCoursePanel(env, ctx) {
  const c = await starterCourse(env);
  const n = c ? (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users u WHERE ${NO_COURSE}`).bind(c.id).first()).n : 0;
  if (!n) return "";
  const later = n > N.WELCOMES_PER_RUN ? ` The first ${N.WELCOMES_PER_RUN} get their welcome email now, and the rest get theirs ${N.WELCOMES_PER_RUN} a day at 8:00 Lagos time, to stay within the daily email limit.` : " Each gets a welcome email.";
  return `<div class="card" style="margin-bottom:18px"><h2 style="font-size:1.2rem">${n} ${n === 1 ? "learner has" : "learners have"} no course</h2><p class="muted small" style="margin:6px 0 12px">They created an account but never joined a course. This enrols all of them in ${esc(c.title)} at once.${later} Anyone who turned emails off is enrolled without one.</p><form method="post" action="/admin/enroll-no-course" data-confirm="Enrol ${n} in ${esc(c.title)} now?">${csrf(ctx.session)}<button class="btn sm" type="submit">Enrol all ${n} now</button></form></div>`;
}

async function enrollNoCourse(env, ctx) {
  const c = await starterCourse(env);
  if (!c) return back("/admin/students", "", "The free starter course is not open, so no one was enrolled.");
  const ins = await env.DB.prepare(`INSERT INTO enrollments (user_id, course_id, source) SELECT u.id, CAST(?1 AS INTEGER), 'granted' FROM users u WHERE ${NO_COURSE} ON CONFLICT(user_id, course_id) DO NOTHING`).bind(c.id).run();
  const enrolled = ins.meta?.changes || 0;
  await audit(env, ctx.session.user.id, "no_course_enrolled", `${enrolled} -> course ${c.id}`);
  const r = enrolled ? await N.welcomePass(env) : { sent: 0, left: 0 };
  return back("/admin/students", `Enrolled ${enrolled} in ${c.title}. Welcome emails sent now: ${r.sent}.${r.left ? ` Still to send: ${r.left}, ${N.WELCOMES_PER_RUN} a day at 8:00 Lagos time.` : ""}`);
}

async function studentsPage(env, ctx, url) {
  const pa = pageArgs(url), where = pa.q ? "WHERE (u.email LIKE ?1 ESCAPE '\\' OR u.name LIKE ?1 ESCAPE '\\')" : "";
  const bind = pa.q ? [pa.like] : [];
  const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users u ${where}`).bind(...bind).first()).n;
  const { results } = await env.DB.prepare(`SELECT u.id, u.email, u.name, u.role, u.phone, u.created_at, (SELECT COUNT(*) FROM enrollments e WHERE e.user_id=u.id) AS courses, (SELECT COUNT(*) FROM progress p WHERE p.user_id=u.id) AS done FROM users u ${where} ORDER BY u.id DESC LIMIT ${pa.per} OFFSET ${pa.offset}`).bind(...bind).all();
  const admin = ctx.session.user.role === "admin";
  return render({ ...ctx, title: "Students | Academy", robots: "noindex", body: wrap(`${subnav(ctx.path, ctx.session.user.role)}<h1 style="font-size:2rem;margin-bottom:6px">People</h1><p class="muted" style="margin-bottom:16px">Forgot-password help: create a reset link and send it to the person. It works once for 24 hours.</p>${admin ? await noCoursePanel(env, ctx) : ""}${searchBox("/admin/students", pa.q, "Search name or email")}<table><tr><th>Name</th><th>Role</th><th>Courses</th><th>Lessons done</th><th>Joined</th>${admin ? "<th></th>" : ""}</tr>${results.map((u) => `<tr><td>${esc(u.name)}<div class="small muted">${esc(u.email)}</div>${u.phone ? `<div class="small muted mono">WhatsApp ${esc(u.phone)}</div>` : ""}</td><td>${esc(u.role)}</td><td>${u.courses}</td><td>${u.done}</td><td class="small">${esc(u.created_at.slice(0, 10))}</td>${admin ? `<td><form method="post" action="/admin/reset-link">${csrf(ctx.session)}<input type="hidden" name="id" value="${u.id}"><button class="btn sec sm" type="submit">Reset link</button></form></td>` : ""}</tr>`).join("") || '<tr><td colspan="6" class="muted">No one yet.</td></tr>'}</table>${pager("/admin/students", pa, total)}`) });
}

async function teamPage(env, ctx, url, link = "") {
  return render({ ...ctx, title: "Team | Academy", robots: "noindex", body: wrap(`${subnav(ctx.path, ctx.session.user.role)}<h1 style="font-size:2rem;margin-bottom:6px">Team</h1><p class="muted">Instructors can create and edit courses. Admins can also create invites and reset links.</p>${link ? `<div class="flash ok" style="word-break:break-all;margin-top:14px">One-time link (works once, 24 hours):<br><b class="mono">${esc(link)}</b></div>` : ""}<form method="post" action="/admin/invite" class="card row" style="margin-top:16px">${csrf(ctx.session)}<select name="role" aria-label="Role" style="width:auto"><option value="instructor">Instructor</option><option value="admin">Admin</option></select><button class="btn" type="submit">Create invite link</button></form>`) });
}

// Optional Cloudflare Access defense-in-depth for /admin/*: active automatically once CF_ACCESS_AUD and CF_ACCESS_TEAM are set.
// Keys are refreshed hourly. If Cloudflare's key endpoint fails, the last good keys keep working for up to a day so staff
// are not locked out; after that access is refused until the endpoint answers.
const JWKS_FRESH_MS = 3600e3, JWKS_MAX_MS = 24 * 3600e3, JWKS_RETRY_MS = 60e3;
let jwksCache = { at: 0, tried: 0, keys: [] };
const b64uToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "==".slice((2 - s.length * 3) & 3)), (c) => c.charCodeAt(0));
export const accessDenied = () => new Response("Access denied", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "x-frame-options": "DENY" } });
export async function cfAccessOk(request, env) {
  if (!env.CF_ACCESS_AUD || !env.CF_ACCESS_TEAM) return true;
  const jwt = request.headers.get("cf-access-jwt-assertion") || "";
  const parts = jwt.split(".");
  if (parts.length !== 3) return false;
  try {
    const hdr = JSON.parse(new TextDecoder().decode(b64uToBytes(parts[0])));
    const pay = JSON.parse(new TextDecoder().decode(b64uToBytes(parts[1])));
    const aud = Array.isArray(pay.aud) ? pay.aud : [pay.aud];
    const iss = `https://${env.CF_ACCESS_TEAM}.cloudflareaccess.com`;
    if (!aud.includes(env.CF_ACCESS_AUD) || pay.iss !== iss || !pay.exp || pay.exp < Math.floor(Date.now() / 1000)) return false;
    const now = Date.now();
    const fetchKeys = async () => {
      jwksCache.tried = now;
      try {
        const r = await fetch(`${iss}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) });
        const keys = r.ok ? (await r.json()).keys : null;
        if (Array.isArray(keys) && keys.length) jwksCache = { at: now, tried: now, keys };
        else console.error("access keys not refreshed", r.status);
      } catch (e) { console.error("access keys not refreshed", e?.message); }
    };
    const usable = () => jwksCache.keys.length > 0 && now - jwksCache.at <= JWKS_MAX_MS;
    // With usable keys in hand, a failing endpoint is retried at most once a minute, not on every page.
    if (!usable() || (now - jwksCache.at > JWKS_FRESH_MS && now - jwksCache.tried > JWKS_RETRY_MS)) await fetchKeys();
    if (!usable()) return false;
    let jwk = jwksCache.keys.find((k) => k.kid === hdr.kid);
    if (!jwk && now - jwksCache.tried > JWKS_RETRY_MS) { await fetchKeys(); jwk = jwksCache.keys.find((k) => k.kid === hdr.kid); }
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64uToBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch { return false; }
}

// Instructors build and teach courses. Anything that deletes in bulk, touches money, or exports personal data
// in bulk is for admins only.
const ADMIN_ONLY_POST = new Set(["/admin/courses/delete", "/admin/events/delete", "/admin/funnel/guide", "/admin/unenroll"]);
const ADMIN_ONLY_GET = [/^\/admin\/students$/, /^\/admin\/orders$/, /^\/admin\/workshop(\.csv)?$/, /\.csv$/];

async function courseLockedForInstructor(env, courseId) {
  const r = await env.DB.prepare("SELECT c.status, (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS enr, (SELECT COUNT(*) FROM certificates ce WHERE ce.course_id = c.id) AS certs FROM courses c WHERE c.id = ?").bind(courseId).first();
  return !r || r.status === "published" || r.enr > 0 || r.certs > 0;
}

export async function handleAdmin(request, env, ctx, url, path, f) {
  const role = ctx.session.user.role;
  if (role !== "admin" && role !== "instructor") return notFound(ctx);
  if (!(await cfAccessOk(request, env))) return accessDenied();
  try { ctx.adminInfo = { reviews: (await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status = 'submitted'").first())?.n || 0, feedback: await FB.waitingCount(env) }; } catch { ctx.adminInfo = {}; }
  const m = request.method;
  const nav = (p) => subnav(p, role);
  if (role !== "admin" && (m === "POST" ? ADMIN_ONLY_POST.has(path) : ADMIN_ONLY_GET.some((re) => re.test(path)))) return notFound(ctx);
  if (m === "POST") {
    if (path === "/admin/preview") return null; // handled by worker (JSON)
    if (path === "/admin/courses/save") return courseSave(env, ctx, f);
    if (path === "/admin/courses/delete") {
      // Deleting would cascade away issued certificates (their verify links would break) and orphan paid orders.
      const keep = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM certificates WHERE course_id = ?1) AS certs, (SELECT COUNT(*) FROM orders WHERE course_id = ?1 AND status = 'paid') AS paid").bind(int(f.get("id"))).first();
      if (keep && (keep.certs || keep.paid)) return back(`/admin/courses/${int(f.get("id"))}`, "", `This course has ${keep.certs} certificate${keep.certs === 1 ? "" : "s"} and ${keep.paid} paid order${keep.paid === 1 ? "" : "s"}, so it cannot be deleted. Set it to Draft to hide it instead.`);
      await F.purgeFiles(env, "course", int(f.get("id"))); await env.DB.prepare("DELETE FROM courses WHERE id = ?").bind(int(f.get("id"))).run(); await audit(env, ctx.session.user.id, "course_deleted", String(f.get("id"))); return back("/admin/courses", "Course deleted."); }
    if (path === "/admin/modules/save") {
      const cid = int(f.get("course_id")), id = int(f.get("id")), title = String(f.get("title") || "").trim().slice(0, 160);
      if (!title) return back(`/admin/courses/${cid}`, "", "Module needs a title.");
      if (id) await env.DB.prepare("UPDATE modules SET title=?, position=? WHERE id=? AND course_id=?").bind(title, int(f.get("position")), id, cid).run();
      else { const mx = await env.DB.prepare("SELECT COALESCE(MAX(position),0)+1 AS p FROM modules WHERE course_id = ?").bind(cid).first(); const ins = await env.DB.prepare("INSERT INTO modules (course_id, title, position) SELECT id, ?, ? FROM courses WHERE id = ? AND kind = 'course'").bind(title, mx.p, cid).run(); if (!ins.meta?.changes) return back(`/admin/courses/${cid}`, "", "This is a guide, so it cannot have modules."); }
      return back(`/admin/courses/${cid}`, "Module saved.");
    }
    if (path === "/admin/modules/delete") {
      const cid = int(f.get("course_id"));
      if (role !== "admin" && (await courseLockedForInstructor(env, cid))) return back(`/admin/courses/${cid}`, "", "Only an admin can delete modules from a published or enrolled course.");
      if (await env.DB.prepare("SELECT 1 FROM modules WHERE id = ? AND course_id = ?").bind(int(f.get("id")), cid).first()) await F.purgeFiles(env, "module", int(f.get("id")));
      await env.DB.prepare("DELETE FROM modules WHERE id = ? AND course_id = ?").bind(int(f.get("id")), cid).run();
      await audit(env, ctx.session.user.id, "module_deleted", `course ${cid} module ${int(f.get("id"))}`);
      return back(`/admin/courses/${cid}`, "Module deleted.");
    }
    if (path === "/admin/lessons/new") {
      const cid = int(f.get("course_id")), mid = int(f.get("module_id")), title = String(f.get("title") || "").trim().slice(0, 160);
      const ok = await env.DB.prepare("SELECT 1 FROM modules WHERE id = ? AND course_id = ?").bind(mid, cid).first();
      if (!ok || !title) return back(`/admin/courses/${cid}`, "", "Could not add that lesson.");
      const mx = await env.DB.prepare("SELECT COALESCE(MAX(position),0)+1 AS p FROM lessons WHERE module_id = ?").bind(mid).first();
      const r = await env.DB.prepare("INSERT INTO lessons (course_id, module_id, title, position) VALUES (?,?,?,?)").bind(cid, mid, title, mx.p).run();
      return back(`/admin/lessons/${r.meta.last_row_id}`, "Lesson created. Add the video and text.");
    }
    if (path === "/admin/lessons/save") {
      const id = int(f.get("id")), l = await env.DB.prepare("SELECT course_id FROM lessons WHERE id = ?").bind(id).first();
      if (!l) return notFound(ctx);
      const title = String(f.get("title") || "").trim().slice(0, 160);
      const mod = await env.DB.prepare("SELECT 1 FROM modules WHERE id = ? AND course_id = ?").bind(int(f.get("module_id")), l.course_id).first();
      const video = String(f.get("video_url") || "").trim().slice(0, 500);
      if (!title || !mod) return back(`/admin/lessons/${id}`, "", "Check the title and module.");
      if (video && !/^https:\/\//.test(video)) return back(`/admin/lessons/${id}`, "", "Video link must start with https://");
      await env.DB.prepare("UPDATE lessons SET title=?, module_id=?, position=?, duration_min=?, video_url=?, body_md=?, free_preview=?, updated_at=datetime('now') WHERE id=?").bind(title, int(f.get("module_id")), int(f.get("position")), Math.min(600, Math.max(0, int(f.get("duration_min")))), video, String(f.get("body_md") || "").slice(0, 100000), f.get("free_preview") ? 1 : 0, id).run();
      return back(`/admin/lessons/${id}`, "Saved.");
    }
    if (path === "/admin/lessons/delete") {
      const cid = int(f.get("course_id"));
      if (role !== "admin" && (await courseLockedForInstructor(env, cid))) return back(`/admin/courses/${cid}`, "", "Only an admin can delete lessons from a published or enrolled course.");
      if (await env.DB.prepare("SELECT 1 FROM lessons WHERE id = ? AND course_id = ?").bind(int(f.get("id")), cid).first()) await F.purgeFiles(env, "lesson", int(f.get("id")));
      await env.DB.prepare("DELETE FROM lessons WHERE id = ? AND course_id = ?").bind(int(f.get("id")), cid).run();
      await audit(env, ctx.session.user.id, "lesson_deleted", `course ${cid} lesson ${int(f.get("id"))}`);
      return back(`/admin/courses/${cid}`, "Lesson deleted.");
    }
    if (path === "/admin/enroll") {
      const cid = int(f.get("course_id")), email = String(f.get("email") || "").trim().toLowerCase();
      const u = await env.DB.prepare("SELECT id, email, name FROM users WHERE email = ?").bind(email).first();
      if (!u) return back(`/admin/courses/${cid}`, "", "No account with that email. Ask them to sign up first.");
      if (role !== "admin" && (await env.DB.prepare("SELECT 1 FROM courses WHERE id = ? AND price_ngn > 0").bind(cid).first())) return back(`/admin/courses/${cid}`, "", "Only an admin can give free access to a paid course.");
      const ins = await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES (?,?,'granted') ON CONFLICT(user_id, course_id) DO NOTHING").bind(u.id, cid).run();
      // Granting access to someone who paid makes it the admin's grant, so a later refund does not take it away.
      if (!ins.meta?.changes && role === "admin") await env.DB.prepare("UPDATE enrollments SET source = 'granted' WHERE user_id = ? AND course_id = ? AND source = 'paid'").bind(u.id, cid).run();
      const c = await env.DB.prepare("SELECT title, slug, status, kind FROM courses WHERE id = ?").bind(cid).first();
      if (ins.meta?.changes && c && c.status === "published") { const p = N.isPlanCourse(env, c.slug) ? N.sendPlanWelcome(env, u, { id: cid, title: c.title, slug: c.slug }) : c.kind === "guide" ? sendTemplate(env, "guide_ready", u, { guide: c.title, link: siteUrl(env) + itemPath(c) }, { dedupe: `enrolled:${u.id}:${cid}` }) : sendTemplate(env, "enrolled", u, { course: c.title, link: `${siteUrl(env)}/courses/${c.slug}` }, { dedupe: `enrolled:${u.id}:${cid}` }); if (ctx.wait) ctx.wait(p); else await p; }
      await audit(env, ctx.session.user.id, "access_granted", `${email} -> course ${cid}`);
      return back(`/admin/courses/${cid}`, "Access granted.");
    }
    if (path === "/admin/enroll-no-course") return role === "admin" ? enrollNoCourse(env, ctx) : notFound(ctx);
    if (path === "/admin/unenroll") {
      const cid = int(f.get("course_id")), uid = int(f.get("user_id"));
      await env.DB.prepare("DELETE FROM enrollments WHERE user_id = ? AND course_id = ?").bind(uid, cid).run();
      await audit(env, ctx.session.user.id, "access_removed", `user ${uid} course ${cid}`);
      return back(`/admin/courses/${cid}`, "Access removed.");
    }
    if (path === "/admin/events/save") return EV.adminEventSave(env, ctx, f);
    if (path === "/admin/events/delete") return EV.adminEventDelete(env, ctx, f);
    if (path === "/admin/funnel/guide") return N.guideUpload(request, env, ctx, f);
    if (path === "/admin/files/upload") return F.upload(request, env, ctx, f);
    if (path === "/admin/files/update") return F.update(env, ctx, f);
    if (path === "/admin/modules/checkpoint") return L.moduleCheckpointSave(env, ctx, f);
    if (path === "/admin/reviews/save") return L.reviewSave(env, ctx, f);
    if (path === "/admin/badges/award") return BG.adminBadgeAward(env, ctx, f);
    if (role !== "admin") return notFound(ctx);
    if (path === "/admin/feedback/save") return FB.adminFeedbackSave(env, ctx, f);
    if (path === "/admin/emails/save") return E.emailSave(env, ctx, f);
    if (path === "/admin/badges/save") return BG.adminBadgeSave(env, ctx, f);
    if (path === "/admin/emails/announce") return E.announce(env, ctx, f);
    if (path === "/admin/invite") {
      const token = await A.createSetupToken(env.DB, f.get("role") === "admin" ? "admin" : "instructor", 24);
      await audit(env, ctx.session.user.id, "invite_created", String(f.get("role")));
      return teamPage(env, ctx, url, `${url.origin}/setup?token=${token}`);
    }
    if (path === "/admin/reset-link") {
      const uid = int(f.get("id")), u = await env.DB.prepare("SELECT email, role FROM users WHERE id = ?").bind(uid).first();
      if (!u) return notFound(ctx);
      if (u.role === "admin") return back("/admin/students", "", "Reset links cannot be made for admin accounts. That admin can use Forgot password.");
      const token = await A.createSetupToken(env.DB, `reset:${uid}`, 24);
      await audit(env, ctx.session.user.id, "reset_link_created", u.email);
      return render({ ...ctx, title: "Reset link", robots: "noindex", body: wrap(`${subnav("/admin/students", ctx.session.user.role)}<div class="flash ok" style="word-break:break-all">Reset link for ${esc(u.email)} (works once, 24 hours):<br><b class="mono">${esc(`${url.origin}/reset?token=${token}`)}</b></div><p><a class="btn sec" href="/admin/students">Back</a></p>`) });
    }
    return notFound(ctx);
  }
  if (path === "/admin") return overview(env, ctx);
  if (path === "/admin/courses") return coursesList(env, ctx);
  if (path === "/admin/courses/new") return courseEditor(env, ctx, 0);
  let mm;
  if ((mm = path.match(/^\/admin\/courses\/(\d+)$/))) return (await courseEditor(env, ctx, Number(mm[1]), url)) || notFound(ctx);
  if ((mm = path.match(/^\/admin\/lessons\/(\d+)$/))) return (await lessonEditor(env, ctx, Number(mm[1]))) || notFound(ctx);
  if ((mm = path.match(/^\/admin\/modules\/(\d+)$/))) return (await L.moduleCheckpointEditor(env, ctx, nav, Number(mm[1]))) || notFound(ctx);
  if ((mm = path.match(/^\/admin\/courses\/(\d+)\/progress$/))) return (await L.courseProgress(env, ctx, nav, Number(mm[1]))) || notFound(ctx);
  if ((mm = path.match(/^\/admin\/courses\/(\d+)\/progress\.csv$/))) return L.courseProgressCsv(env, Number(mm[1]));
  if (path === "/admin/funnel") return N.funnelPage(env, ctx, nav, url);
  if (path === "/admin/progress") return L.progressIndex(env, ctx, nav);
  if (path === "/admin/reviews") return L.reviewQueue(env, ctx, nav, url);
  if (path === "/admin/events") return EV.adminEvents(env, ctx, nav, url);
  if (path === "/admin/events/new") return EV.adminEventEditor(env, ctx, nav, 0);
  if ((mm = path.match(/^\/admin\/events\/(\d+)$/))) return (await EV.adminEventEditor(env, ctx, nav, Number(mm[1]))) || notFound(ctx);
  if ((mm = path.match(/^\/admin\/events\/(\d+)\/registrations\.csv$/))) return EV.registrationsCsv(env, Number(mm[1]));
  if (path === "/admin/students") return studentsPage(env, ctx, url);
  if (path === "/admin/workshop") return workshopAdmin(env, ctx, nav);
  if (path === "/admin/workshop.csv") return workshopCsv(env);
  if (path === "/admin/orders") return adminOrders(env, ctx, subnav(ctx.path, ctx.session.user.role), url);
  if (path === "/admin/team") return role === "admin" ? teamPage(env, ctx, url) : notFound(ctx);
  if (path === "/admin/feedback") return role === "admin" ? FB.adminFeedback(env, ctx, url) : notFound(ctx);
  if (path === "/admin/badges") return BG.adminBadges(env, ctx, nav, url);
  if (path === "/admin/emails") return role === "admin" ? E.emailsPage(env, ctx, nav) : notFound(ctx);
  if ((mm = path.match(/^\/admin\/emails\/([a-z0-9_]+)$/))) return role === "admin" ? (await E.emailEditor(env, ctx, nav, mm[1])) || notFound(ctx) : notFound(ctx);
  return notFound(ctx);
}

export { renderMarkdown, jsonResponse };
