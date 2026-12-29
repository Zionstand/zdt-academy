// Event calendar: public /events (list and month view), event pages with free registration and add-to-calendar,
// and the admin editor at /admin/events. Times are entered and shown in Lagos time (WAT, UTC+1, no daylight saving).
import { esc, redirect, slugify } from "../shared/html.js";
import * as A from "../shared/auth.js";
import { renderMarkdown } from "../shared/markdown.js";
import { render, csrf, ngn } from "./ui.js";
import { audit, notFound } from "./student.js";
import { dateBlock } from "./design/components.js";
import { ARROW } from "./design/art.js";
import { workshopOn, WORKSHOP } from "./catalog.js";
import { EVENT as WS_EVENT } from "./workshop.js";
import { sendTemplate, siteUrl, later } from "./mail.js";

export const TYPES = {
  webinar: { label: "Webinar", color: "#0f6b8f" },
  workshop: { label: "Workshop", color: "#cf2634" },
  training: { label: "Training", color: "#6b4fa0" },
  conference: { label: "Conference", color: "#8a6508" },
  mentorship: { label: "Mentorship", color: "#16794c" },
  community: { label: "Community", color: "#b4400a" },
  cohort: { label: "Cohort session", color: "#3d4255" },
};
const TZ = "Africa/Lagos";
const int = (v, d = 0) => { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : d; };
const back = (path, ok, err) => redirect(`${path}?${ok ? "ok=" + encodeURIComponent(ok) : "err=" + encodeURIComponent(err)}`);
const wrap = (inner) => `<section class="section"><div class="wrap">${inner}</div></section>`;
const nowIso = () => new Date().toISOString().slice(0, 19) + "Z";

// ---------- time helpers (WAT = UTC+1 all year) ----------
const toUtc = (date, time) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return "";
  const d = new Date(`${date}T${time}:00+01:00`);
  return isNaN(d) ? "" : d.toISOString().slice(0, 19) + "Z";
};
const lagos = (iso) => new Date(new Date(iso).getTime() + 3600000); // shift so UTC getters read Lagos wall time
const datePart = (iso) => lagos(iso).toISOString().slice(0, 10);
const timePart = (iso) => lagos(iso).toISOString().slice(11, 16);
const fmt = (iso, opts) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...opts }).format(new Date(iso));
export const whenText = (e) => {
  const sameDay = datePart(e.starts_at) === datePart(e.ends_at);
  const day = fmt(e.starts_at, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return sameDay ? `${day}, ${timePart(e.starts_at)} to ${timePart(e.ends_at)} WAT` : `${day} ${timePart(e.starts_at)} WAT to ${fmt(e.ends_at, { weekday: "long", day: "numeric", month: "long" })} ${timePart(e.ends_at)} WAT`;
};
const typeInfo = (t) => TYPES[t] || TYPES.webinar;
const pill = (t) => `<span class="evpill" style="background:${typeInfo(t).color}">${esc(typeInfo(t).label)}</span>`;
const priceText = (e) => (e.price_ngn > 0 ? ngn(e.price_ngn) : "Free");
const countFor = async (env, id) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM event_signups WHERE event_id = ?").bind(id).first()).n;

export const EVENTS_CSS = `.evpill{display:inline-block;padding:3px 11px;border-radius:0;font:600 .72rem var(--body);color:#fff}
.evrow{display:flex;gap:20px;align-items:center;flex-wrap:wrap;background:#fff;border:1px solid #d8d3c8;border-radius:0;padding:18px 20px;margin-bottom:14px;text-decoration:none;color:inherit}
.evdate{flex:0 0 76px;text-align:center;line-height:1.05}.evdate b{display:block;font:600 2.3rem var(--head)}.evdate span{font-size:.8rem;color:var(--muted)}
.evbody{flex:1 1 280px;min-width:0}.evbody h3{margin:6px 0 4px}.evcta{flex:0 1 200px}
.evfilters{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 20px}.evfilters a{padding:8px 14px;border-radius:0;background:#fff;border:1px solid #d9d2c6;text-decoration:none;color:var(--text);font-size:.88rem;font-weight:600}.evfilters a.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}.cal .dow{font-size:.75rem;color:var(--muted);font-weight:600;padding:4px}
.cal .day{min-height:96px;background:#fff;border:1px solid #e8e3d9;border-radius:0;padding:6px;display:flex;flex-direction:column;gap:4px;font-size:.78rem}.cal .day.out{background:transparent;border-color:transparent}.cal .day.today{border-color:var(--red)}
.cal .day a{display:block;color:#fff;text-decoration:none;border-radius:0;padding:3px 6px;font-weight:600;line-height:1.25;overflow-wrap:anywhere}
.calwrap{overflow-x:auto}.calwrap .cal{min-width:640px}
@media(max-width:560px){.evdate{flex-basis:60px}.evdate b{font-size:1.8rem}}`;

// ---------- month grid (shared by admin and public) ----------
function monthGrid(events, ym, linkFor, pub = false) {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)), days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7, today = datePart(nowIso());
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(`<div class="day out"></div>`);
  for (let d = 1; d <= days; d++) {
    const key = `${ym}-${String(d).padStart(2, "0")}`;
    const evs = events.filter((e) => datePart(e.starts_at) === key);
    cells.push(`<div class="day${key === today ? " today" : ""}${evs.length ? " has" : ""}"><span class="${pub ? "micro" : "muted"}">${d}</span>${evs.map((e) => pub ? `<a href="${linkFor(e)}"><span class="micro">${esc(timePart(e.starts_at))}</span> ${esc(e.title)}</a>` : `<a href="${linkFor(e)}" style="background:${typeInfo(e.type).color}${e.status !== "published" ? ";opacity:.6" : ""}">${esc(timePart(e.starts_at))} ${esc(e.title)}</a>`).join("")}</div>`);
  }
  while (cells.length % 7) cells.push(`<div class="day out"></div>`);
  return `<div class="calwrap${pub ? " calwrap--pub" : ""}"><div class="cal">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div class="dow">${d}</div>`).join("")}${cells.join("")}</div></div>`;
}
const shiftMonth = (ym, k) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return d.toISOString().slice(0, 7); };
const monthName = (ym) => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(ym + "-01T00:00:00Z"));
const validYm = (s) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(s || "") ? s : "");

// ---------- public ----------
const two = (n) => String(n).padStart(2, "0");
const label = (t) => `<span class="micro evlabel"><i class="dot is-live"></i>${esc(typeInfo(t).label)}</span>`;

// The free workshop has its own page (/workshop) and is not an events row; it is listed here from the same
// LAUNCH.workshop setting, so changing that one date moves it on both pages.
const workshopItem = () => ({ id: 0, slug: "", href: "/workshop", type: "workshop", status: "published", title: WS_EVENT.title,
  starts_at: WORKSHOP.startUtc, ends_at: WORKSHOP.endUtc, location: "Online (Zoom)", price_ngn: 0, audience: "public",
  summary: "Free 90 minute live workshop. Bring one real task from your week." });
const withWorkshop = (rows, type, { past = false, ym = "", now = "" } = {}) => {
  if (past || !workshopOn() || (type && type !== "workshop")) return rows;
  const w = workshopItem();
  if (now && w.ends_at < now) return rows; // list view: drop it once it has ended, like the query does for rows
  if (ym && ![shiftMonth(ym, -1), ym, shiftMonth(ym, 1)].includes(w.starts_at.slice(0, 7))) return rows;
  return [...rows, w].sort((a, b) => (a.starts_at < b.starts_at ? -1 : a.starts_at > b.starts_at ? 1 : 0));
};
const evHref = (e) => e.href || `/events/${esc(e.slug)}`;

export async function eventsPage(env, ctx, url) {
  const type = TYPES[url.searchParams.get("type")] ? url.searchParams.get("type") : "";
  const view = url.searchParams.get("view") === "month" ? "month" : "list";
  const past = url.searchParams.get("past") === "1";
  const qs = (o) => { const p = new URLSearchParams(); const v = { type, view, past: past ? "1" : "", ...o }; for (const k in v) if (v[k]) p.set(k, v[k]); const s = p.toString(); return "/events" + (s ? "?" + s : ""); };
  const filters = `<div class="filterbar"><div class="wrap filterbar-in"><nav class="jump jump--types" aria-label="Event types"><a href="${qs({ type: "" })}"${type ? "" : ' aria-current="true"'}>All</a>${Object.entries(TYPES).map(([k, t]) => `<a href="${qs({ type: k })}"${type === k ? ' aria-current="true"' : ""}>${esc(t.label)}</a>`).join("")}</nav><nav class="seg" aria-label="View"><a href="${qs({ view: "" })}"${view === "list" ? ' aria-current="true"' : ""}>List</a><a href="${qs({ view: "month" })}"${view === "month" ? ' aria-current="true"' : ""}>Month</a></nav></div></div>`;
  let main;
  if (view === "month") {
    const ym = validYm(url.searchParams.get("m")) || datePart(nowIso()).slice(0, 7);
    const { results } = await env.DB.prepare(`SELECT * FROM events WHERE status = 'published' AND substr(starts_at,1,7) BETWEEN ? AND ?${type ? " AND type = ?" : ""} ORDER BY starts_at`).bind(shiftMonth(ym, -1), shiftMonth(ym, 1), ...(type ? [type] : [])).all();
    main = `<div class="cal-head"><h2>${esc(monthName(ym))}</h2><div class="cal-nav"><a class="btn sec sm" href="${qs({ m: shiftMonth(ym, -1) })}" aria-label="Previous month">&larr;</a><a class="btn sec sm" href="${qs({ m: shiftMonth(ym, 1) })}" aria-label="Next month">&rarr;</a></div></div>${monthGrid(withWorkshop(results, type, { ym }), ym, evHref, true)}`;
  } else {
    const now = nowIso();
    const { results } = await env.DB.prepare(`SELECT * FROM events WHERE status IN ('published','cancelled') AND ends_at ${past ? "<" : ">="} ?${type ? " AND type = ?" : ""} ORDER BY starts_at ${past ? "DESC" : "ASC"} LIMIT 100`).bind(now, ...(type ? [type] : [])).all();
    const rows = withWorkshop(results, type, { past, now });
    main = rows.length ? `<ol class="timeline">${rows.map((e) => eventRow(e)).join("")}</ol>` : `<div class="empty" data-reveal><p class="micro">${past ? "Archive" : "Calendar"}</p><h2>${past ? "No past events <em>yet</em>." : "No upcoming events <em>yet</em>."}</h2><p class="muted">New webinars, workshops and trainings are added often. Create a free account to hear about them first.</p><div class="ctas"><a class="btn" href="/signup">Sign up free ${ARROW}</a>${workshopOn() ? `<a class="lnk" href="/workshop">Free workshop, ${esc(WORKSHOP.wdm)} ${ARROW}</a>` : ""}</div></div>`;
    main += `<p class="ev-more"><a class="lnk" href="${qs({ past: past ? "" : "1" })}">${past ? "See upcoming events" : "See past events"} ${ARROW}</a></p>`;
  }
  const body = `<section class="ch ch--void cat-hero"><div class="stage-grid" aria-hidden="true"></div><div class="wrap cat-hero-in"><div><p class="micro coord"><span>Events</span><span>All times WAT (UTC+1)</span></p><h1 class="t-display">Learn live <em>with Zionstand</em>.</h1><p class="lead">Webinars, workshops, trainings, conferences and mentorship sessions on AI, automation, digital infrastructure and business IT. Most are free.</p></div></div></section>${filters}<div class="ch ch--paper ev"><div class="wrap">${main}</div></div>`;
  return render({ ...ctx, bodyClass: "pg-events", title: "Events | Zionstand Academy", desc: "Live webinars, workshops, trainings and mentorship sessions from Zionstand Academy.", body });
}

function eventRow(e) {
  const cancelled = e.status === "cancelled";
  return `<li data-reveal><a class="tl${cancelled ? " is-off" : ""}" href="${evHref(e)}">${dateBlock(e.starts_at)}<span class="tl-main">${label(e.type)}${cancelled ? ` <span class="tag">Cancelled</span>` : ""}<b>${esc(e.title)}</b><span class="mono small">${esc(timePart(e.starts_at))} WAT &middot; ${esc(e.location)} &middot; ${esc(priceText(e))}${e.audience === "learners" ? " &middot; for academy learners" : ""}</span>${e.summary ? `<span class="small muted">${esc(e.summary)}</span>` : ""}</span><span class="tl-go">${ARROW}</span></a></li>`;
}

async function findSignup(env, session, eventId) {
  if (!session) return null;
  return env.DB.prepare("SELECT * FROM event_signups WHERE event_id = ? AND (user_id = ? OR email = ?)").bind(eventId, session.user.id, session.user.email).first();
}

export async function eventPage(env, ctx, slug, url, done = null) {
  const e = await env.DB.prepare("SELECT * FROM events WHERE slug = ?").bind(slug).first();
  const staff = ctx.session && ctx.session.user.role !== "student";
  if (!e || (e.status === "draft" && !staff)) return notFound(ctx);
  const n = await countFor(env, e.id);
  const mine = done || (await findSignup(env, ctx.session, e.id));
  const over = e.ends_at < nowIso(), full = e.capacity > 0 && n >= e.capacity;
  const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${e.starts_at.replace(/[-:]/g, "")}/${e.ends_at.replace(/[-:]/g, "")}&details=${encodeURIComponent(`${siteUrl(env)}/events/${e.slug}`)}&location=${encodeURIComponent(e.location)}`;
  const calLinks = `<p class="cal-links small"><a href="/events/${esc(e.slug)}.ics">Add to calendar (Apple, Outlook)</a> <a href="${esc(gcal)}" target="_blank" rel="noopener">Google Calendar</a></p>`;
  let box;
  if (e.status === "cancelled") box = `<p><b>This event has been cancelled.</b></p><p class="small muted">See <a href="/events">other events</a>.</p>`;
  else if (mine && mine.hideJoin) box = `<p class="flash ok">Thank you. ${esc(mine.email)} is on the list.</p><p class="small muted">${e.join_url ? "Your join link is in the confirmation email. If you registered before, it is in the email we sent then." : "We will email the join details before the event."}</p>${calLinks}`;
  else if (mine) box = `<p class="flash ok">You are registered${mine.email ? ` as ${esc(mine.email)}` : ""}.</p>${e.join_url ? `<p class="small muted">Join link</p><p><a class="btn block" href="${esc(e.join_url)}" target="_blank" rel="noopener">Join the session</a></p><p class="small muted">Keep this link to yourself. It is also in your confirmation email.</p>` : `<p class="small muted">We will email the join details before the event.</p>`}${calLinks}`;
  else if (over) box = `<p><b>This event has ended.</b></p><p class="small muted">See <a href="/events">upcoming events</a>.</p>`;
  else if (e.register_url) box = `<a class="btn block" href="${esc(e.register_url)}">Register${e.price_ngn > 0 ? "" : " free"}</a>${calLinks}`;
  else if (full) box = `<p><b>This event is full.</b></p><p class="small muted">Email <a href="mailto:info@zionstand.com">info@zionstand.com</a> to join the waiting list.</p>`;
  else if (e.price_ngn > 0) box = `<p>Booking for paid events opens soon. Email <a href="mailto:info@zionstand.com">info@zionstand.com</a> (info@zionstand.com) to reserve a place.</p>${calLinks}`;
  else if (e.audience === "learners" && !ctx.session) box = `<p>This session is for academy learners.</p><p><a class="btn block" href="/login?next=${encodeURIComponent("/events/" + e.slug)}">Log in to register</a></p><p class="small muted">New here? <a href="/signup?next=${encodeURIComponent("/events/" + e.slug)}">Create a free account</a>.</p>`;
  else box = signupForm(ctx, e, url);
  const facts = [["When", whenText(e)], ["Where", e.location], ["Price", priceText(e)], ...(e.host ? [["Host", e.host]] : []), ...(e.capacity ? [["Places", `${Math.max(0, e.capacity - n)} of ${e.capacity} left`]] : [])];
  const body = `<section class="ch ch--void cd-hero ev-hero"><div class="stage-grid" aria-hidden="true"></div><div class="wrap"><p class="micro crumbs"><a href="/events">Events</a><span>/</span>${esc(typeInfo(e.type).label)}${e.status === "draft" ? `<span class="tag tag--draft">Draft, staff only</span>` : ""}${e.status === "cancelled" ? `<span class="tag">Cancelled</span>` : ""}</p><div class="ev-hero-in"><div>${dateBlock(e.starts_at)}</div><div><h1 class="t-display">${esc(e.title)}</h1>${e.summary ? `<p class="lead">${esc(e.summary)}</p>` : ""}<p class="mono small dim">${esc(whenText(e))}</p></div></div></div></section>
<div class="ch ch--paper cd"><div class="wrap cd-grid"><div class="cd-main">${e.cover ? `<img class="ev-cover" src="${esc(e.cover)}" alt="" loading="lazy" decoding="async">` : ""}<div class="prose">${renderMarkdown(e.description_md)}</div></div>
<aside class="rail" aria-label="Registration"><div class="rail-in"><dl class="facts">${facts.map(([k, v]) => `<div><dt class="micro">${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl><div class="ev-box">${box}</div></div></aside></div></div>`;
  return render({ ...ctx, bodyClass: "pg-event", title: `${e.title} | Zionstand Academy events`, desc: e.summary || whenText(e), body, robots: e.status === "draft" ? "noindex" : "" });
}

function signupForm(ctx, e, url, err = "", v = {}) {
  const u = ctx.session?.user;
  const src = String(url?.searchParams?.get("src") || v.source || "").replace(/[^\w-]/g, "").slice(0, 40);
  return `${err ? `<div class="flash err" role="alert">${esc(err)}</div>` : ""}<form method="post" action="/events/${esc(e.slug)}/register">${ctx.session ? csrf(ctx.session) : ""}<input type="hidden" name="source" value="${esc(src)}"><div class="hp" aria-hidden="true"><label for="ev-web">Leave this empty</label><input id="ev-web" type="text" name="website" tabindex="-1" autocomplete="off"></div>
<label for="ev-name">Your name</label><input id="ev-name" type="text" name="name" value="${esc(v.name ?? u?.name ?? "")}" maxlength="100" autocomplete="name" required>
<label for="ev-email">Email</label><input id="ev-email" type="email" name="email" value="${esc(v.email ?? u?.email ?? "")}" maxlength="200" autocomplete="email" required${u ? " readonly" : ""}>
<label for="ev-phone">WhatsApp number (optional)</label><input id="ev-phone" type="text" name="phone" value="${esc(v.phone ?? "")}" maxlength="30" autocomplete="tel" placeholder="For a reminder on the day">
<label class="check"><input type="checkbox" name="consent" value="1"${v.consent ? " checked" : ""} required> <span>Email me the joining details and reminders for this event, plus academy updates. I can unsubscribe at any time. See the <a href="/privacy">privacy notice</a>.</span></label>
<p class="ev-submit"><button class="btn block" type="submit">Register free</button></p></form>`;
}

export async function registerPost(request, env, ctx, slug) {
  const e = await env.DB.prepare("SELECT * FROM events WHERE slug = ? AND status = 'published'").bind(slug).first();
  if (!e) return notFound(ctx);
  const url = new URL(request.url);
  const f = await request.formData();
  if (ctx.session && !A.csrfOk(ctx.session, f)) return new Response("Forbidden", { status: 403 });
  const name = String(f.get("name") || "").trim().slice(0, 100), phone = String(f.get("phone") || "").replace(/[^\d+ ]/g, "").slice(0, 30), source = String(f.get("source") || "").replace(/[^\w-]/g, "").slice(0, 40), consent = f.get("consent") === "1";
  const email = ctx.session ? ctx.session.user.email : String(f.get("email") || "").trim().toLowerCase();
  if (!ctx.session && String(f.get("website") || "").trim()) return eventPage(env, { ...ctx, flash: { type: "ok", text: "You are registered. Check your email for the confirmation." } }, slug, url, { name: name || "friend", email, hideJoin: true });
  const again = (msg, status = 400) => render({ ...ctx, status, title: e.title, robots: "noindex", body: `<section class="ch ch--paper"><div class="wrap narrow"><div class="regform"><header class="regform-h"><p class="micro">Register</p><h2>${esc(e.title)}</h2><p class="mono small">${esc(whenText(e))}</p></header>${signupForm(ctx, e, url, msg, { name, email, phone, source, consent })}</div></div></section>` });
  if (e.ends_at < nowIso()) return back(`/events/${slug}`, "", "This event has ended.");
  if (e.register_url || e.price_ngn > 0) return redirect(`/events/${slug}`);
  if (e.audience === "learners" && !ctx.session) return redirect(`/login?next=${encodeURIComponent("/events/" + slug)}`);
  if (!name) return again("Enter your name.");
  if (!A.emailOk(email)) return again("Enter a valid email address.");
  if (!consent) return again("Please tick the box so we can send you the joining details and reminders.");
  const key = `event:${A.clientIp(request)}`;
  if (!ctx.session && (await A.rateLimited(env.DB, key, 30, 3600))) return again("Too many sign-ups from this connection. Please try again in an hour.", 429);
  const emKey = `eve:${email}`;
  if (!ctx.session) {
    // Nothing is saved past this limit, so do not say it was. Every valid attempt counts, whether or not the address is
    // already registered: otherwise reaching the limit, or not, would show which addresses are on the list.
    if (await A.rateLimited(env.DB, emKey, 5, 3600)) return again("This registration was not saved, because there were too many sign-ups for this email address. Please try again in an hour. If you registered for this event earlier, your place is safe.", 429);
    await A.recordFailure(env.DB, key);
    await A.recordFailure(env.DB, emKey);
    if (e.capacity > 0 && (await countFor(env, e.id)) >= e.capacity) return back(`/events/${slug}`, "", "This event is full, so we cannot take new registrations. If you registered earlier, your place is safe.");
  }
  const existing = await env.DB.prepare("SELECT * FROM event_signups WHERE event_id = ? AND email = ?").bind(e.id, email).first();
  if (!existing) {
    if (e.capacity > 0 && (await countFor(env, e.id)) >= e.capacity) return back(`/events/${slug}`, "", "Sorry, this event just filled up.");
    await env.DB.prepare("INSERT INTO event_signups (event_id, user_id, name, email, phone, source, consent_at) VALUES (?,?,?,?,?,?,datetime('now')) ON CONFLICT(event_id, email) DO NOTHING").bind(e.id, ctx.session?.user.id || null, name, email, phone, source).run();
    later(ctx, sendTemplate(env, "event_registered", { id: ctx.session?.user.id || null, name, email }, { event: e.title, when: whenText(e), where: e.location, link: e.join_url || `${siteUrl(env)}/events/${e.slug}` }, { dedupe: `event:${e.id}:${email}` }));
  }
  // Signed in: the address is theirs, so show the join link. Not signed in: anyone can type any address, so the
  // join link goes only to the inbox, and the reply is the same whether or not the address was already registered.
  if (!ctx.session) return eventPage(env, { ...ctx, flash: { type: "ok", text: "You are registered. Check your email for the confirmation." } }, slug, url, { name, email, hideJoin: true });
  const row = existing || { name, email };
  return eventPage(env, { ...ctx, flash: { type: "ok", text: existing ? "You were already registered." : "You are registered. A confirmation email is on its way." } }, slug, url, row);
}

export async function eventIcs(env, slug) {
  const e = await env.DB.prepare("SELECT * FROM events WHERE slug = ? AND status = 'published'").bind(slug).first();
  if (!e) return new Response("Not found", { status: 404 });
  const t = (iso) => iso.replace(/[-:]/g, "").replace(/\.\d+/, "");
  const x = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const link = `${siteUrl(env)}/events/${e.slug}`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Zionstand Academy//Events//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:event-${e.id}@academy.zionstand.com`, `DTSTAMP:${t(nowIso())}`, `DTSTART:${t(e.starts_at)}`, `DTEND:${t(e.ends_at)}`, `SUMMARY:${x(e.title)}`,
    `DESCRIPTION:${x(`${e.summary ? e.summary + "\n\n" : ""}Details and join link: ${link}`)}`, `LOCATION:${x(e.location)}`, `URL:${link}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Tomorrow", "TRIGGER:-P1D", "END:VALARM", "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Starts in 1 hour", "TRIGGER:-PT1H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"];
  return new Response(lines.join("\r\n") + "\r\n", { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="${e.slug}.ics"` } });
}

export async function upcomingForSitemap(env) {
  const { results } = await env.DB.prepare("SELECT slug FROM events WHERE status = 'published' AND ends_at >= ? ORDER BY starts_at LIMIT 200").bind(nowIso()).all().catch(() => ({ results: [] }));
  return results.map((r) => `/events/${r.slug}`);
}

// ---------- admin ----------
export async function adminEvents(env, ctx, subnav, url) {
  const ym = validYm(url.searchParams.get("m")) || datePart(nowIso()).slice(0, 7);
  const { results: month } = await env.DB.prepare("SELECT * FROM events WHERE substr(starts_at,1,7) BETWEEN ? AND ? ORDER BY starts_at").bind(shiftMonth(ym, -1), shiftMonth(ym, 1)).all();
  const { results: list } = await env.DB.prepare("SELECT e.*, (SELECT COUNT(*) FROM event_signups s WHERE s.event_id = e.id) AS regs FROM events e WHERE e.ends_at >= ? ORDER BY e.starts_at LIMIT 200").bind(nowIso()).all();
  const { results: past } = await env.DB.prepare("SELECT e.*, (SELECT COUNT(*) FROM event_signups s WHERE s.event_id = e.id) AS regs FROM events e WHERE e.ends_at < ? ORDER BY e.starts_at DESC LIMIT 30").bind(nowIso()).all();
  const table = (rows) => `<table><tr><th>Event</th><th>When (WAT)</th><th>Status</th><th>Price</th><th>Registered</th></tr>${rows.map((e) => `<tr><td>${pill(e.type)} <a href="/admin/events/${e.id}"><b>${esc(e.title)}</b></a></td><td class="small">${esc(datePart(e.starts_at))} ${esc(timePart(e.starts_at))}</td><td>${esc(e.status)}</td><td>${esc(priceText(e))}</td><td>${e.regs}${e.capacity ? " / " + e.capacity : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">None.</td></tr>`}</table>`;
  const body = wrap(`${subnav(ctx.path)}<div class="row sb" style="margin-bottom:6px"><h1 style="font-size:2rem">Events</h1><div class="row"><a class="btn sec" href="/events" target="_blank" rel="noopener">Public page</a><a class="btn" href="/admin/events/new">New event</a></div></div><p class="muted" style="margin-bottom:18px">Webinars, workshops, trainings, conferences, mentorship and community sessions. Published events appear on /events. Times are Lagos time (WAT).</p>
<div class="row" style="gap:8px;margin-bottom:14px">${Object.values(TYPES).map((t) => `<span class="small row" style="gap:6px"><span style="width:10px;height:10px;border-radius:50%;background:${t.color};display:inline-block"></span>${esc(t.label)}</span>`).join("")}</div>
<div class="card" style="margin-bottom:28px"><div class="row sb" style="margin-bottom:12px"><h2 style="font-size:1.3rem">${esc(monthName(ym))}</h2><div class="row"><a class="btn sec sm" href="/admin/events?m=${shiftMonth(ym, -1)}" aria-label="Previous month">&larr;</a><a class="btn sec sm" href="/admin/events?m=${shiftMonth(ym, 1)}" aria-label="Next month">&rarr;</a></div></div>${monthGrid(month, ym, (e) => `/admin/events/${e.id}`)}<p class="small muted" style="margin-top:8px">Faded entries are drafts.</p></div>
<h2 style="margin-bottom:12px">Upcoming</h2>${table(list)}<h2 style="margin:28px 0 12px">Past</h2>${table(past)}`);
  return render({ ...ctx, title: "Events | Academy", robots: "noindex", body, extraCss: EVENTS_CSS });
}

export async function adminEventEditor(env, ctx, subnav, id) {
  const blank = { id: "", title: "", type: "webinar", summary: "", description_md: "", starts_at: "", ends_at: "", location: "Online (Zoom)", join_url: "", register_url: "", capacity: 0, price_ngn: 0, audience: "public", host: "", cover: "", status: "draft", slug: "" };
  const e = id ? await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(id).first() : blank;
  if (!e) return null;
  const sd = e.starts_at ? datePart(e.starts_at) : "", st = e.starts_at ? timePart(e.starts_at) : "11:00", et = e.ends_at ? timePart(e.ends_at) : "12:00", ed = e.ends_at ? datePart(e.ends_at) : "";
  const admin = ctx.session.user.role === "admin";
  let regs = "";
  if (id) {
    if (admin) {
      const { results } = await env.DB.prepare("SELECT * FROM event_signups WHERE event_id = ? ORDER BY created_at DESC LIMIT 500").bind(id).all();
      regs = `<div class="row sb" style="margin:36px 0 12px"><h2>Registrations (${results.length}${e.capacity ? " of " + e.capacity : ""})</h2>${results.length ? `<a class="btn sec sm" href="/admin/events/${id}/registrations.csv">Download CSV</a>` : ""}</div><table><tr><th>Name</th><th>Email</th><th>WhatsApp</th><th>Source</th><th>Registered</th></tr>${results.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.email)}</td><td>${esc(r.phone)}</td><td>${esc(r.source)}</td><td class="small">${esc(r.created_at)}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">No one yet.</td></tr>`}</table>`;
    } else {
      const n = await countFor(env, id);
      regs = `<div class="row sb" style="margin:36px 0 12px"><h2>Registrations (${n}${e.capacity ? " of " + e.capacity : ""})</h2></div><p class="small muted">Registrant contact lists are admin-only.</p>`;
    }
  }
  const opt = (v, cur, label) => `<option value="${v}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;
  const body = wrap(`${subnav("/admin/events")}<p class="small"><a href="/admin/events">&larr; Events</a></p><form method="post" action="/admin/events/save">${csrf(ctx.session)}<input type="hidden" name="id" value="${esc(e.id)}">
<div class="row sb"><h1 style="font-size:1.8rem">${id ? "Edit event" : "New event"}</h1><div class="row"><select name="status" aria-label="Status" style="width:auto">${opt("draft", e.status, "Draft")}${opt("published", e.status, "Published")}${opt("cancelled", e.status, "Cancelled")}</select><button class="btn" type="submit">Save</button>${id ? `<a class="btn sec" href="/events/${esc(e.slug)}" target="_blank" rel="noopener">View</a>` : ""}</div></div>
<label for="ev-title">Title</label><input id="ev-title" type="text" name="title" value="${esc(e.title)}" maxlength="160" required>
<div class="grid g3" style="gap:14px"><div><label for="ev-type">Type</label><select id="ev-type" name="type">${Object.entries(TYPES).map(([k, t]) => opt(k, e.type, t.label)).join("")}</select></div><div><label for="ev-aud">Who can register</label><select id="ev-aud" name="audience">${opt("public", e.audience, "Anyone")}${opt("learners", e.audience, "Academy learners (must log in)")}</select></div><div><label for="ev-host">Host</label><input id="ev-host" type="text" name="host" value="${esc(e.host)}" maxlength="120" placeholder="e.g. David and Tobi"></div></div>
<div class="grid g3" style="gap:14px"><div><label for="ev-date">Date</label><input id="ev-date" type="date" name="date" value="${esc(sd)}" required></div><div><label for="ev-start">Starts (WAT)</label><input id="ev-start" type="time" name="start" value="${esc(st)}" required></div><div><label for="ev-end">Ends (WAT)</label><input id="ev-end" type="time" name="end" value="${esc(et)}" required></div></div>
<label for="ev-enddate">End date, only if it runs over several days</label><input id="ev-enddate" type="date" name="end_date" value="${esc(ed && ed !== sd ? ed : "")}" style="max-width:260px">
<div class="grid g3" style="gap:14px"><div><label for="ev-loc">Where</label><input id="ev-loc" type="text" name="location" value="${esc(e.location)}" maxlength="200" placeholder="Online (Zoom) or a venue address"></div><div><label for="ev-cap">Places (0 = no limit)</label><input id="ev-cap" type="number" name="capacity" min="0" max="100000" value="${e.capacity}"></div><div><label for="ev-price">Price in naira (0 = free)</label><input id="ev-price" type="number" name="price_ngn" min="0" max="10000000" value="${e.price_ngn}"></div></div>
<label for="ev-join">Join link, shown only to people who registered</label><input id="ev-join" type="text" name="join_url" value="${esc(e.join_url)}" placeholder="https://zoom.us/j/...">
<label for="ev-reg">Outside registration page (optional, replaces the form here)</label><input id="ev-reg" type="text" name="register_url" value="${esc(e.register_url)}" placeholder="https://zionstand.com/workshop/">
<label for="ev-cover">Cover image link (optional)</label><input id="ev-cover" type="text" name="cover" value="${esc(e.cover)}" placeholder="https://... or /files/...">
<label for="ev-sum">One-line summary</label><input id="ev-sum" type="text" name="summary" value="${esc(e.summary)}" maxlength="300">
<label for="ev-desc">Description (Markdown)</label><textarea id="ev-desc" name="description_md" class="md" style="min-height:220px">${esc(e.description_md)}</textarea>
<p class="small muted" style="margin-top:8px">Paid events show the price and ask people to email info@zionstand.com until online event payment is added.</p>
<p style="margin-top:16px"><button class="btn" type="submit">Save</button></p></form>${regs}${id && admin ? `<form method="post" action="/admin/events/delete" data-confirm="Delete this event and its registrations permanently? To keep the record, set it to Cancelled instead." style="margin-top:40px">${csrf(ctx.session)}<input type="hidden" name="id" value="${id}"><button class="btn bad sm" type="submit">Delete event</button></form>` : ""}`);
  return render({ ...ctx, title: "Edit event | Academy", robots: "noindex", body, extraCss: EVENTS_CSS });
}

const okUrl = (u) => !u || /^https:\/\/[^\s"'<>]+$/.test(u);

export async function adminEventSave(env, ctx, f) {
  const id = int(f.get("id")), here = id ? `/admin/events/${id}` : "/admin/events/new";
  const title = String(f.get("title") || "").trim().slice(0, 160);
  if (!title) return back(here, "", "Add a title first.");
  const date = String(f.get("date") || ""), endDate = String(f.get("end_date") || "") || date;
  const starts = toUtc(date, String(f.get("start") || "")), ends = toUtc(endDate, String(f.get("end") || ""));
  if (!starts || !ends) return back(here, "", "Check the date and times.");
  if (ends <= starts) return back(here, "", "The end time must be after the start time.");
  const join = String(f.get("join_url") || "").trim().slice(0, 500), reg = String(f.get("register_url") || "").trim().slice(0, 500), cover = String(f.get("cover") || "").trim().slice(0, 500);
  if (!okUrl(join) || !okUrl(reg)) return back(here, "", "Links must start with https://");
  if (cover && !okUrl(cover) && !/^\/files\/\d+\/[^\s"'<>]+$/.test(cover)) return back(here, "", "Cover must start with https:// or be an uploaded file.");
  const type = TYPES[f.get("type")] ? f.get("type") : "webinar";
  const status = ["draft", "published", "cancelled"].includes(f.get("status")) ? f.get("status") : "draft";
  const audience = f.get("audience") === "learners" ? "learners" : "public";
  const v = [title, type, String(f.get("summary") || "").trim().slice(0, 300), String(f.get("description_md") || "").slice(0, 50000), starts, ends, String(f.get("location") || "").trim().slice(0, 200) || "Online",
    join, reg, Math.max(0, int(f.get("capacity"))), Math.min(10000000, Math.max(0, int(f.get("price_ngn")))), audience, String(f.get("host") || "").trim().slice(0, 120), cover, status];
  if (id) {
    await env.DB.prepare("UPDATE events SET title=?, type=?, summary=?, description_md=?, starts_at=?, ends_at=?, location=?, join_url=?, register_url=?, capacity=?, price_ngn=?, audience=?, host=?, cover=?, status=?, updated_at=datetime('now') WHERE id=?").bind(...v, id).run();
    await audit(env, ctx.session.user.id, "event_saved", `${title} (${status})`);
    return back(here, "Saved.");
  }
  let slug = slugify(`${title}-${date}`) || "event";
  for (let i = 2; await env.DB.prepare("SELECT 1 FROM events WHERE slug = ?").bind(slug).first(); i++) slug = slugify(`${title}-${date}-${i}`);
  const r = await env.DB.prepare("INSERT INTO events (title, type, summary, description_md, starts_at, ends_at, location, join_url, register_url, capacity, price_ngn, audience, host, cover, status, slug) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(...v, slug).run();
  await audit(env, ctx.session.user.id, "event_created", title);
  return back(`/admin/events/${r.meta.last_row_id}`, status === "published" ? "Event published." : "Event saved as a draft. Set it to Published to show it on /events.");
}

export async function adminEventDelete(env, ctx, f) {
  const id = int(f.get("id"));
  await env.DB.prepare("DELETE FROM events WHERE id = ?").bind(id).run();
  await audit(env, ctx.session.user.id, "event_deleted", String(id));
  return back("/admin/events", "Event deleted.");
}

export async function registrationsCsv(env, id) {
  const e = await env.DB.prepare("SELECT slug FROM events WHERE id = ?").bind(id).first();
  if (!e) return new Response("Not found", { status: 404 });
  const { results } = await env.DB.prepare("SELECT name, email, phone, source, created_at FROM event_signups WHERE event_id = ? ORDER BY created_at").bind(id).all();
  const cell = (s) => { let v = String(s ?? ""); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const csv = ["name,email,whatsapp,source,registered_at", ...results.map((r) => [r.name, r.email, r.phone, r.source, r.created_at].map(cell).join(","))].join("\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${e.slug}-registrations.csv"`, "cache-control": "no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" } });
}
