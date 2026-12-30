// Badges: automatic awards from learning activity, manual awards by staff, the learner's badge shelf,
// an opt-in public profile, and the admin pages.
import { esc, redirect } from "../shared/html.js";
import { randomToken } from "../shared/auth.js";
import { render, csrf } from "./ui.js";
import { audit, notFound } from "./student.js";
import { sendTemplate, siteUrl } from "./mail.js";

const int = (v, d = 0) => { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : d; };
const wrap = (inner) => `<section class="section"><div class="wrap">${inner}</div></section>`;
const back = (path, ok, err) => redirect(`${path}${path.includes("?") ? "&" : "?"}${ok ? "ok=" + encodeURIComponent(ok) : "err=" + encodeURIComponent(err)}`);

export const RULES = {
  manual: "Given by staff",
  lessons_done: "Lessons completed (any course)",
  streak_days: "Days in a row with study",
  quiz_perfect: "Quizzes scored 100%",
  assignments: "Assignments submitted",
  assignments_passed: "Assignments reviewed and passed",
  courses_done: "Courses completed",
  course_done: "Completed one chosen course",
};

// ---------- the badge picture ----------
const GLYPH = {
  star: '<path d="M32 18l4.1 8.4 9.2 1.3-6.7 6.5 1.6 9.2L32 39l-8.2 4.4 1.6-9.2-6.7-6.5 9.2-1.3z" fill="#fff"/>',
  flame: '<path d="M32 16c2 6 9 9 9 18a9 9 0 0 1-18 0c0-4 2-7 4-9 0 3 1 5 3 6 0-6 0-10 2-15z" fill="#fff"/>',
  bolt: '<path d="M35 15L22 35h9l-3 14 14-21h-9z" fill="#fff"/>',
  check: '<path d="M21 33l7 7 15-16" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  book: '<path d="M18 21h10c1.5 0 2.5 1 2.5 2.5V44c-.5-1.5-1.5-2.5-3-2.5H18zM46 21H36c-1.5 0-2.5 1-2.5 2.5V44c.5-1.5 1.5-2.5 3-2.5H46z" fill="#fff"/>',
  trophy: '<path d="M24 18h16v8a8 8 0 0 1-16 0zM24 21h-5c0 5 2 8 6 8M40 21h5c0 5-2 8-6 8M30 34h4v6h5v4H25v-4h5z" fill="#fff" stroke="#fff" stroke-width="1.5"/>',
  target: '<circle cx="32" cy="32" r="12" fill="none" stroke="#fff" stroke-width="3.5"/><circle cx="32" cy="32" r="5" fill="#fff"/>',
  rocket: '<path d="M32 15c6 4 8 11 7 19l-3 4h-8l-3-4c-1-8 1-15 7-19zM25 34l-5 5 1 5 5-3zM39 34l5 5-1 5-5-3zM29 41h6l-3 7z" fill="#fff"/><circle cx="32" cy="27" r="3" fill="currentColor"/>',
  crown: '<path d="M18 40l-2-17 9 7 7-11 7 11 9-7-2 17z M18 43h28v4H18z" fill="#fff"/>',
  heart: '<path d="M32 46S17 37 17 27a7.5 7.5 0 0 1 15-2 7.5 7.5 0 0 1 15 2c0 10-15 19-15 19z" fill="#fff"/>',
};
export const ICONS = Object.keys(GLYPH);
const safeColor = (c) => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : "#cf2634");

export function badgeSvg(b, size = 72, locked = false) {
  const c = locked ? "#cfc8bb" : safeColor(b.color);
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="${esc(b.name)}${locked ? " (not earned yet)" : ""}" style="color:${c};flex:none"><path d="M32 3l25 14.5v29L32 61 7 46.5v-29z" fill="${c}"/><path d="M32 8l20.7 12v24L32 56 11.3 44V20z" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>${GLYPH[b.icon] || GLYPH.star}</svg>`;
}

// ---------- learner stats and automatic awards ----------
const day = (s) => String(s || "").slice(0, 10);
function bestStreak(days) {
  const ds = [...new Set(days.filter(Boolean))].sort();
  let best = 0, run = 0, prev = null;
  for (const d of ds) {
    const t = Date.parse(d + "T00:00:00Z");
    run = prev !== null && t - prev === 864e5 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

export async function learnerStats(env, userId) {
  const [counts, days, certs] = await Promise.all([
    env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM progress WHERE user_id = ?1) AS lessons_done,
      (SELECT COUNT(DISTINCT module_id) FROM quiz_attempts WHERE user_id = ?1 AND total > 0 AND score = total) AS quiz_perfect,
      (SELECT COUNT(*) FROM submissions WHERE user_id = ?1) AS assignments,
      (SELECT COUNT(*) FROM submissions WHERE user_id = ?1 AND status = 'passed') AS assignments_passed,
      (SELECT COUNT(*) FROM certificates WHERE user_id = ?1) AS courses_done`).bind(userId).first(),
    env.DB.prepare("SELECT DISTINCT substr(completed_at, 1, 10) AS d FROM progress WHERE user_id = ?1 UNION SELECT DISTINCT substr(created_at, 1, 10) FROM quiz_attempts WHERE user_id = ?1 ORDER BY 1").bind(userId).all(),
    env.DB.prepare("SELECT course_id FROM certificates WHERE user_id = ?").bind(userId).all(),
  ]);
  return { ...counts, streak_days: bestStreak(days.results.map((r) => day(r.d))), courseIds: new Set(certs.results.map((r) => r.course_id)) };
}

const earned = (b, s) => (b.rule === "course_done" ? !!b.course_id && s.courseIds.has(b.course_id) : b.rule !== "manual" && (s[b.rule] || 0) >= b.threshold);

// Check every automatic badge for one learner and award any newly earned. Returns the new badges. Never throws.
export async function checkBadges(env, user) {
  try {
    if (!user || !user.id) return [];
    const { results } = await env.DB.prepare("SELECT b.* FROM badges b WHERE b.active = 1 AND b.rule != 'manual' AND NOT EXISTS (SELECT 1 FROM user_badges ub WHERE ub.user_id = ? AND ub.badge_code = b.code) ORDER BY b.position, b.code").bind(user.id).all();
    if (!results.length) return [];
    const s = await learnerStats(env, user.id);
    const fresh = [];
    for (const b of results.filter((x) => earned(x, s))) {
      const r = await env.DB.prepare("INSERT OR IGNORE INTO user_badges (user_id, badge_code) VALUES (?, ?)").bind(user.id, b.code).run();
      if (r.meta?.changes) fresh.push(b);
    }
    if (fresh.length) {
      const u = user.email ? user : await env.DB.prepare("SELECT id, email, name, email_token, email_opt_out FROM users WHERE id = ?").bind(user.id).first();
      // One email even when several badges arrive at once.
      const names = fresh.map((b) => b.name), list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
      const desc = fresh.length > 1 ? fresh.map((b) => `${b.name}: ${b.description}`).join(" ") : fresh[0].description;
      await sendTemplate(env, "badge", u, { badge: list, description: desc, link: `${siteUrl(env)}/badges` }, { dedupe: `badge:${user.id}:${fresh.map((b) => b.code).join("+")}` });
    }
    return fresh;
  } catch (e) {
    console.error("badges", e?.stack || e?.message);
    return [];
  }
}

// Message for a redirect after an action that earned badges.
export const badgeNote = (fresh) => (fresh.length ? `You earned a badge: ${fresh.map((b) => b.name).join(", ")}. See all your badges under My badges.` : "");

// ---------- learner: badge shelf ----------
async function shelf(env, userId) {
  const { results } = await env.DB.prepare("SELECT b.*, ub.awarded_at, ub.note FROM badges b LEFT JOIN user_badges ub ON ub.badge_code = b.code AND ub.user_id = ? WHERE b.active = 1 OR ub.user_id IS NOT NULL ORDER BY (ub.awarded_at IS NULL), b.position, b.code").bind(userId).all();
  return results;
}

const card = (b, locked, progress = "") => `<div class="card" style="display:flex;gap:14px;align-items:flex-start;padding:18px${locked ? ";opacity:.75" : ""}">${badgeSvg(b, 56, locked)}<div style="min-width:0"><b>${esc(b.name)}</b><p class="small muted" style="margin-top:2px">${esc(b.description)}</p>${b.note ? `<p class="small" style="margin-top:4px">${esc(b.note)}</p>` : ""}<p class="small ${locked ? "muted" : ""}" style="margin-top:6px">${locked ? progress : `Earned ${esc(day(b.awarded_at))}`}</p></div></div>`;

export async function badgesPage(env, ctx) {
  const uid = ctx.session.user.id;
  await checkBadges(env, ctx.session.user);
  const [rows, s, u] = await Promise.all([shelf(env, uid), learnerStats(env, uid), env.DB.prepare("SELECT profile_public, profile_code FROM users WHERE id = ?").bind(uid).first()]);
  const have = rows.filter((b) => b.awarded_at), todo = rows.filter((b) => !b.awarded_at && b.rule !== "manual");
  const prog = (b) => (b.rule === "course_done" ? "Finish the course to earn it." : `${Math.min(s[b.rule] || 0, b.threshold)} of ${b.threshold} so far.`);
  const share = u && u.profile_public && u.profile_code ? `<p class="small" style="margin-top:8px">Your public profile: <a href="/learners/${esc(u.profile_code)}">${esc(siteUrl(env))}/learners/${esc(u.profile_code)}</a></p>` : "";
  const profileForm = `<form method="post" action="/badges/profile" class="card" style="margin-top:28px">${csrf(ctx.session)}<label style="display:flex;gap:10px;align-items:flex-start;font-weight:600;margin-top:0"><input type="checkbox" name="public" value="1" ${u && u.profile_public ? "checked" : ""} style="width:auto;margin-top:5px"> <span>Show my name, badges and certificates on a public profile page I can share</span></label><p class="small muted" style="margin-top:4px">Off by default. Your email and progress stay private.</p>${share}<p style="margin-top:12px"><button class="btn sec sm" type="submit">Save</button></p></form>`;
  const body = wrap(`<div style="max-width:980px"><h1 style="font-size:2rem;margin-bottom:6px">My badges</h1><p class="muted" style="margin-bottom:22px">You have earned ${have.length} badge${have.length === 1 ? "" : "s"}. Longest study streak: ${s.streak_days} day${s.streak_days === 1 ? "" : "s"}.</p>${have.length ? `<div class="grid g3">${have.map((b) => card(b, false)).join("")}</div>` : '<div class="card"><p class="muted">No badges yet. Complete your first lesson to earn <b>First step</b>.</p></div>'}${todo.length ? `<h2 style="font-size:1.4rem;margin:34px 0 12px">Still to earn</h2><div class="grid g3">${todo.map((b) => card(b, true, prog(b))).join("")}</div>` : ""}${profileForm}</div>`);
  return render({ ...ctx, title: "My badges | Zionstand Academy", robots: "noindex", body });
}

export async function profilePost(env, ctx, f) {
  const on = f.get("public") ? 1 : 0;
  const u = await env.DB.prepare("SELECT profile_code FROM users WHERE id = ?").bind(ctx.session.user.id).first();
  // Codes are random; the unique index (migration 0009) turns a rare clash into an error, so try a fresh one.
  for (let i = 0; ; i++) {
    const code = (u && u.profile_code) || randomToken(9).replace(/[^A-Za-z0-9]/g, "").slice(0, 10).toLowerCase();
    try { await env.DB.prepare("UPDATE users SET profile_public = ?, profile_code = ? WHERE id = ?").bind(on, code, ctx.session.user.id).run(); break; }
    catch (e) { if (i >= 4 || (u && u.profile_code) || !/UNIQUE/i.test(String(e?.message))) throw e; }
  }
  return back("/badges", on ? "Your public profile is on." : "Your public profile is off.");
}

// Small shelf for the dashboard.
export async function dashboardShelf(env, userId) {
  const { results } = await env.DB.prepare("SELECT b.* FROM user_badges ub JOIN badges b ON b.code = ub.badge_code WHERE ub.user_id = ? ORDER BY ub.awarded_at DESC LIMIT 8").bind(userId).all();
  const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM badges WHERE active = 1").first();
  return `<div class="card" style="margin-bottom:24px"><div class="row sb"><h2 style="font-size:1.25rem">My badges</h2><a class="small" href="/badges">See all ${total ? total.n : ""} badges</a></div><div class="row" style="margin-top:12px;gap:12px">${results.length ? results.map((b) => `<span title="${esc(b.name)}: ${esc(b.description)}">${badgeSvg(b, 48)}</span>`).join("") : '<span class="small muted">Complete a lesson to earn your first badge.</span>'}</div></div>`;
}

// ---------- public profile ----------
export async function publicProfile(env, ctx, code) {
  const u = await env.DB.prepare("SELECT id, name FROM users WHERE profile_code = ? AND profile_public = 1").bind(code).first();
  if (!u) return notFound(ctx);
  const [b, c] = await Promise.all([
    env.DB.prepare("SELECT b.*, ub.awarded_at FROM user_badges ub JOIN badges b ON b.code = ub.badge_code WHERE ub.user_id = ? ORDER BY ub.awarded_at").bind(u.id).all(),
    env.DB.prepare("SELECT code, course_title, issued_at FROM certificates WHERE user_id = ? ORDER BY issued_at").bind(u.id).all(),
  ]);
  const body = wrap(`<div style="max-width:900px"><span class="eyebrow">Zionstand Academy learner</span><h1 style="font-size:clamp(2rem,5vw,3rem);margin:8px 0 22px">${esc(u.name)}</h1>${c.results.length ? `<h2 style="font-size:1.3rem;margin-bottom:10px">Certificates</h2><ul style="padding-left:1.2em;margin-bottom:26px">${c.results.map((x) => `<li><a href="/certificates/${esc(x.code)}">${esc(x.course_title)}</a> <span class="small muted">${esc(day(x.issued_at))}</span></li>`).join("")}</ul>` : ""}<h2 style="font-size:1.3rem;margin-bottom:12px">Badges</h2>${b.results.length ? `<div class="grid g3">${b.results.map((x) => card(x, false)).join("")}</div>` : '<p class="muted">No badges yet.</p>'}</div>`);
  return render({ ...ctx, title: `${u.name} | Zionstand Academy`, robots: "noindex", body });
}

// ---------- admin ----------
export async function adminBadges(env, ctx, subnav, url) {
  const [{ results }, courses] = await Promise.all([
    env.DB.prepare("SELECT b.*, (SELECT COUNT(*) FROM user_badges ub WHERE ub.badge_code = b.code) AS n, c.title AS course_title FROM badges b LEFT JOIN courses c ON c.id = b.course_id ORDER BY b.active DESC, b.position, b.code").all(),
    env.DB.prepare("SELECT id, title FROM courses WHERE kind = 'course' ORDER BY position, id").all(),
  ]);
  const edit = url.searchParams.get("edit") ? results.find((b) => b.code === url.searchParams.get("edit")) : null;
  const b = edit || { code: "", name: "", description: "", icon: "star", color: "#cf2634", rule: "manual", threshold: 1, course_id: null, active: 1, position: results.length + 1 };
  const table = `<table><tr><th>Badge</th><th>How it is earned</th><th>Learners</th><th></th></tr>${results.map((x) => `<tr><td><div class="row" style="flex-wrap:nowrap">${badgeSvg(x, 40, !x.active)}<div><b>${esc(x.name)}</b>${x.active ? "" : ' <span class="pill">hidden</span>'}<div class="small muted">${esc(x.description)}</div></div></div></td><td class="small">${esc(RULES[x.rule] || x.rule)}${x.rule === "manual" ? "" : x.rule === "course_done" ? `: ${esc(x.course_title || "no course chosen")}` : `: ${x.threshold}`}</td><td>${x.n}</td><td><a class="btn sec sm" href="/admin/badges?edit=${encodeURIComponent(x.code)}#form">Edit</a></td></tr>`).join("")}</table>`;
  const form = `<form method="post" action="/admin/badges/save" class="card" id="form">${csrf(ctx.session)}<h2 style="font-size:1.3rem">${edit ? `Edit ${esc(edit.name)}` : "New badge"}</h2><input type="hidden" name="code" value="${esc(b.code)}"><div class="grid g2" style="gap:0 18px"><div><label for="bn">Name</label><input id="bn" type="text" name="name" value="${esc(b.name)}" maxlength="40" required></div><div><label for="bd">Description (what the learner did)</label><input id="bd" type="text" name="description" value="${esc(b.description)}" maxlength="140" required></div><div><label for="br">How it is earned</label><select id="br" name="rule">${Object.entries(RULES).map(([k, v]) => `<option value="${k}" ${k === b.rule ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div><div><label for="bt">Number needed (for counts and streaks)</label><input id="bt" type="number" name="threshold" min="1" max="1000" value="${b.threshold}"></div><div><label for="bc">Course (only for "Completed one chosen course")</label><select id="bc" name="course_id"><option value="0">None</option>${courses.results.map((c) => `<option value="${c.id}" ${c.id === b.course_id ? "selected" : ""}>${esc(c.title)}</option>`).join("")}</select></div><div><label for="bi">Icon</label><select id="bi" name="icon">${ICONS.map((i) => `<option ${i === b.icon ? "selected" : ""}>${i}</option>`).join("")}</select></div><div><label for="bco">Colour</label><input id="bco" type="text" name="color" value="${esc(b.color)}" pattern="#[0-9a-fA-F]{6}" maxlength="7"></div><div><label for="bp">Order</label><input id="bp" type="number" name="position" value="${b.position}"></div></div><label style="display:flex;gap:10px;align-items:center;font-weight:600"><input type="checkbox" name="active" value="1" ${b.active ? "checked" : ""} style="width:auto"> Show and award this badge</label><p class="small muted" style="margin-top:6px">Automatic badges are checked whenever a learner completes a lesson, takes a quiz, submits an assignment or opens My badges. Learners who already qualify get a new badge the next time they do one of those.</p><div class="row" style="margin-top:14px"><button class="btn" type="submit">${edit ? "Save badge" : "Create badge"}</button>${edit ? '<a class="btn sec" href="/admin/badges#form">New badge instead</a>' : ""}</div></form>`;
  const award = `<form method="post" action="/admin/badges/award" class="card">${csrf(ctx.session)}<h2 style="font-size:1.3rem">Give a badge</h2><p class="small muted">For awards you decide, such as Founding learner or top learner of a cohort. The learner gets an email.</p><div class="grid g2" style="gap:0 18px"><div><label for="ae">Learner email</label><input id="ae" type="email" name="email" required></div><div><label for="ab">Badge</label><select id="ab" name="code">${results.filter((x) => x.active).map((x) => `<option value="${esc(x.code)}">${esc(x.name)}</option>`).join("")}</select></div></div><label for="an">Note shown with the badge (optional)</label><input id="an" type="text" name="note" maxlength="140" placeholder="e.g. Top learner, February 2027 cohort"><div class="row" style="margin-top:14px"><button class="btn" type="submit" name="action" value="give">Give badge</button><button class="btn bad" type="submit" name="action" value="take" data-confirm="Remove this badge from the learner?" formnovalidate>Remove badge</button></div></form>`;
  return render({ ...ctx, title: "Badges | Academy", robots: "noindex", body: wrap(`${subnav(ctx.path)}<h1 style="font-size:2rem;margin-bottom:6px">Badges and awards</h1><p class="muted" style="margin-bottom:18px">Learners see their badges under My badges and on their dashboard.</p>${table}<div class="grid g2" style="margin-top:28px;align-items:start">${form}${award}</div>`) });
}

export async function adminBadgeSave(env, ctx, f) {
  const name = String(f.get("name") || "").trim().slice(0, 40), description = String(f.get("description") || "").trim().slice(0, 140);
  const rule = RULES[f.get("rule")] ? String(f.get("rule")) : "manual", icon = ICONS.includes(f.get("icon")) ? String(f.get("icon")) : "star";
  const color = safeColor(String(f.get("color") || "")), threshold = Math.min(1000, Math.max(1, int(f.get("threshold"), 1))), position = int(f.get("position")), active = f.get("active") ? 1 : 0;
  const courseId = int(f.get("course_id")) || null;
  if (!name || !description) return back("/admin/badges", "", "A badge needs a name and a description.");
  if (rule === "course_done" && !courseId) return back("/admin/badges", "", "Choose the course for this badge.");
  let code = String(f.get("code") || "");
  if (code) {
    const r = await env.DB.prepare("UPDATE badges SET name=?, description=?, icon=?, color=?, rule=?, threshold=?, course_id=?, active=?, position=? WHERE code=?").bind(name, description, icon, color, rule, threshold, rule === "course_done" ? courseId : null, active, position, code).run();
    if (!r.meta?.changes) return back("/admin/badges", "", "That badge no longer exists.");
  } else {
    code = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "badge";
    if (await env.DB.prepare("SELECT 1 FROM badges WHERE code = ?").bind(code).first()) code = `${code}-${Date.now().toString(36).slice(-4)}`;
    await env.DB.prepare("INSERT INTO badges (code, name, description, icon, color, rule, threshold, course_id, active, position) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(code, name, description, icon, color, rule, threshold, rule === "course_done" ? courseId : null, active, position).run();
  }
  await audit(env, ctx.session.user.id, "badge_saved", code);
  return back(`/admin/badges`, `Badge saved: ${name}.`);
}

export async function adminBadgeAward(env, ctx, f) {
  const email = String(f.get("email") || "").trim().toLowerCase(), code = String(f.get("code") || ""), note = String(f.get("note") || "").trim().slice(0, 140);
  const [u, b] = await Promise.all([env.DB.prepare("SELECT id, email, name, email_token, email_opt_out FROM users WHERE email = ?").bind(email).first(), env.DB.prepare("SELECT * FROM badges WHERE code = ?").bind(code).first()]);
  if (!u || !b) return back("/admin/badges", "", !u ? "No account with that email." : "Choose a badge.");
  if (f.get("action") === "take") {
    await env.DB.prepare("DELETE FROM user_badges WHERE user_id = ? AND badge_code = ?").bind(u.id, code).run();
    await audit(env, ctx.session.user.id, "badge_removed", `${code} from ${email}`);
    return back("/admin/badges", `Removed ${b.name} from ${email}.`);
  }
  const r = await env.DB.prepare("INSERT OR IGNORE INTO user_badges (user_id, badge_code, awarded_by, note) VALUES (?, ?, ?, ?)").bind(u.id, code, ctx.session.user.id, note).run();
  if (!r.meta?.changes) return back("/admin/badges", "", `${email} already has ${b.name}.`);
  await audit(env, ctx.session.user.id, "badge_given", `${code} to ${email}`);
  const p = sendTemplate(env, "badge", u, { badge: b.name, description: note || b.description, link: `${siteUrl(env)}/badges` }, { dedupe: `badge:${u.id}:${code}:${Date.now()}` });
  if (ctx.wait) ctx.wait(p); else await p;
  return back("/admin/badges", `Gave ${b.name} to ${email}.`);
}
