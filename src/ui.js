// Academy UI: layout, styles, helpers. Server-rendered; every dynamic value goes through esc().
import { esc, htmlResponse } from "../shared/html.js";
import { head, header, footer } from "./design/layout.js";
import { MARK as MARK_SVG } from "./design/art.js";

export const CONFIRM_JS = "document.addEventListener('submit',function(e){var m=e.target.getAttribute&&e.target.getAttribute('data-confirm');if(m&&!window.confirm(m)){e.preventDefault()}},true);";
export const nonce = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/[+/=]/g, "");

// Styles live in public/assets/*.css (versioned, cached a year); chrome lives in src/design/layout.js.
export { MARK } from "./design/art.js";

export function csp(n, formHosts = "") {
  return `default-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https: data:; media-src https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://iframe.videodelivery.net https://*.cloudflarestream.com; script-src 'nonce-${n}'; connect-src 'self'; form-action 'self'${formHosts ? " " + formHosts : ""}; base-uri 'none'; frame-ancestors 'none'`;
}

export const csrf = (s) => `<input type="hidden" name="_csrf" value="${esc(s.csrf)}">`;

export function render({ title, body, session, n, path = "", desc = "Courses, mentorship, events and corporate training in digital technology from Zionstand Academy.", script = "", status = 200, flash = null, robots = "", formHosts = "", extraCss = "", og = null, bodyClass = "", adminInfo = null, headers = {} }) {
  const staff = session && (session.user.role === "admin" || session.user.role === "instructor");
  if (staff && path.startsWith("/admin")) return adminShell({ title, body, session, n, script, status, flash, path, adminInfo, extraCss, formHosts, headers });
  const f = flash ? `<div class="wrap flash-wrap"><div class="flash ${flash.type === "ok" ? "ok" : "err"}" role="status">${esc(flash.text)}</div></div>` : "";
  const html = `<!doctype html><html lang="en" class="no-js"><head>${head({ title, desc, robots, og, n, extraCss })}</head><body${bodyClass ? ` class="${esc(bodyClass)}"` : ""}>${header({ session, path, csrfField: session ? csrf(session) : "" })}<main id="main">${f}${body}</main>${footer()}<script nonce="${n}">${CONFIRM_JS}${script}</script></body></html>`;
  return htmlResponse(html, status, { "content-security-policy": csp(n, formHosts), ...headers });
}

// Convert a pasted video link into a safe embed. Only YouTube, Vimeo, Cloudflare Stream and direct video files.
export function videoEmbed(url) {
  const u = String(url || "").trim();
  if (!u) return "";
  let m;
  if ((m = u.match(/^https:\/\/(?:www\.)?youtube\.com\/watch\?(?:[^#]*&)?v=([\w-]{11})/)) || (m = u.match(/^https:\/\/youtu\.be\/([\w-]{11})/)) || (m = u.match(/^https:\/\/(?:www\.)?youtube\.com\/embed\/([\w-]{11})/)))
    return `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${m[1]}" title="Lesson video" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>`;
  if ((m = u.match(/^https:\/\/(?:www\.)?vimeo\.com\/(\d{6,12})/)) || (m = u.match(/^https:\/\/player\.vimeo\.com\/video\/(\d{6,12})/)))
    return `<div class="video"><iframe src="https://player.vimeo.com/video/${m[1]}" title="Lesson video" allow="fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
  if ((m = u.match(/^https:\/\/(?:iframe\.videodelivery\.net|[\w-]+\.cloudflarestream\.com)\/([a-f0-9]{32})/)))
    return `<div class="video"><iframe src="https://iframe.videodelivery.net/${m[1]}" title="Lesson video" allow="fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
  if (/^https:\/\/[^\s"'<>]+\.(mp4|webm)(\?[^\s"'<>]*)?$/i.test(u)) return `<div class="video"><video controls preload="metadata" src="${esc(u)}"></video></div>`;
  return "";
}

export const ngn = (n) => (n > 0 ? "₦" + Number(n).toLocaleString("en-NG") : "Free");

// ---------- admin lists: search and pages ----------
// pageArgs reads ?q= and ?page=; like() makes a safe LIKE pattern (wildcards in the search are literal).
export function pageArgs(url, per = 50) {
  const q = String(url?.searchParams?.get("q") || "").trim().slice(0, 100);
  const page = Math.max(1, parseInt(url?.searchParams?.get("page") || "1", 10) || 1);
  return { q, page, per, offset: (page - 1) * per, like: `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%` };
}
export function searchBox(path, q, placeholder) {
  return `<form method="get" action="${esc(path)}" class="row" style="margin-bottom:12px"><input type="search" name="q" value="${esc(q)}" placeholder="${esc(placeholder)}" aria-label="Search" style="max-width:320px"><button class="btn sec sm" type="submit">Search</button>${q ? `<a class="small" href="${esc(path)}">Clear</a>` : ""}</form>`;
}
export function pager(path, { q, page, per }, total) {
  const pages = Math.max(1, Math.ceil(total / per));
  if (pages <= 1) return `<p class="small muted" style="margin-top:8px">${total} in total.</p>`;
  const href = (p) => `${path}?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;
  return `<p class="row small" style="margin-top:10px;gap:12px">${page > 1 ? `<a class="btn sec sm" href="${esc(href(page - 1))}">&larr; Newer</a>` : ""}<span class="muted">Page ${page} of ${pages} &middot; ${total} in total</span>${page < pages ? `<a class="btn sec sm" href="${esc(href(page + 1))}">Older &rarr;</a>` : ""}</p>`;
}

// ---------- admin shell: left sidebar grouped by job, content on the right ----------
const ICON = {
  home: "M3 11 12 4l9 7v9h-6v-6H9v6H3z", book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7", chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  check: "M4 12l5 5L20 6", cal: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 0 0 0-6M22 21c0-3-2-5-4-5.5",
  award: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.5 14 7 22l5-3 5 3-1.5-8", card: "M3 6h18v12H3zM3 10h18", mail: "M3 6h18v12H3zM3 7l9 6 9-6", spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
  star: "M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4 6.4 20.3l1.1-6.2L3 9.7l6.2-.9z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z", out: "M14 4h6v16h-6M10 16l-4-4 4-4M6 12h10", eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
};
const ADMIN_NAV = [
  ["Overview", [["/admin/", "Dashboard", "home"]]],
  ["Learning", [["/admin/courses", "Courses", "book"], ["/admin/progress", "Progress", "chart"], ["/admin/reviews", "Reviews", "check", "reviews"]]],
  ["Live and community", [["/admin/events", "Events", "cal"], ["/admin/workshop", "Workshop", "mic", "", true]]],
  ["People", [["/admin/students", "Learners", "users", "", true], ["/admin/badges", "Badges", "award"], ["/admin/feedback", "Feedback", "star", "feedback", true]]],
  ["Business", [["/admin/orders", "Orders", "card", "", true]]],
  ["Settings", [["/admin/emails", "Emails", "mail", "", true], ["/admin/ai", "AI helpers", "spark", "", true], ["/admin/team", "Team", "shield", "", true]]],
];
const ADMIN_CSS = `body{background:var(--paper)}.ad{display:flex;min-height:100vh}
.ad-side{flex:0 0 248px;background:var(--void);color:var(--on-d-2);padding:18px 12px;display:flex;flex-direction:column;gap:16px;position:sticky;top:0;height:100vh;overflow-y:auto}
.ad-brand{display:flex;align-items:center;gap:10px;padding:4px 8px;color:#fff;text-decoration:none;font-weight:700}.ad-brand small{display:block;color:var(--crimson-hi);font-weight:500;font-size:.75rem}
.ad-grp{display:flex;flex-direction:column;gap:2px}.ad-grp h2{font:600 .72rem var(--f-sans);color:var(--on-d-3);padding:0 10px 4px;margin:0;letter-spacing:0}
.ad-side a.it{display:flex;align-items:center;gap:10px;min-height:38px;padding:0 10px;border-radius:var(--r);color:var(--on-d-2);text-decoration:none;font-size:.92rem}
.ad-side a.it:hover{background:var(--slate);color:#fff}.ad-side a.it.on{background:var(--crimson);color:#fff;font-weight:600}
.ad-side a.it .n{margin-left:auto;background:var(--crimson);color:#fff;border-radius:99px;font-size:.7rem;font-weight:700;padding:1px 7px}.ad-side a.it.on .n{background:var(--plate);color:var(--crimson)}
.ad-side svg{flex:none}.ad-foot{margin-top:auto;border-top:1px solid var(--hair-d);padding-top:12px;display:flex;flex-direction:column;gap:2px}
.ad-foot form{margin:0}.ad-foot button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;min-height:38px;padding:0 10px;border-radius:var(--r);color:var(--on-d-2);font-size:.92rem;cursor:pointer;width:100%}.ad-foot button:hover{background:var(--slate);color:#fff}
.ad-me{display:flex;align-items:center;gap:10px;padding:8px 10px;font-size:.85rem}.ad-me i{width:30px;height:30px;border-radius:0;background:var(--crimson);color:#fff;display:grid;place-items:center;font-style:normal;font-weight:600}
.ad-main{flex:1;min-width:0}.ad-main .section{padding:28px 0 56px}.ad-main .wrap{width:auto;max-width:1240px;margin:0;padding:0 clamp(16px,3vw,40px)}
.ad-main h1,.ad-main h2,.ad-main h3{font-family:var(--f-display);font-weight:800;letter-spacing:-.02em}.ad-flash{padding:20px clamp(16px,3vw,40px) 0;max-width:1240px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin:18px 0}.panel table td:first-child{min-width:190px}.kpi{background:var(--plate);border:1px solid var(--hair);border-radius:var(--r);padding:16px 18px}.kpi span{display:block;font-size:.82rem;color:var(--muted)}.kpi b{display:block;font:800 1.8rem var(--f-display);margin:4px 0;white-space:nowrap}.kpi small{color:var(--ok);font-weight:500}
.panels{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start;margin-bottom:18px}.panel{background:var(--plate);border:1px solid var(--hair);border-radius:var(--r);padding:18px 20px;min-width:0}.panel h2{font:700 1.05rem var(--f-display);margin-bottom:12px}
.todo{display:flex;justify-content:space-between;gap:10px;align-items:center;min-height:46px;padding:8px 12px;border-radius:var(--r);background:var(--paper);border:1px solid var(--hair);color:var(--text);text-decoration:none;margin-bottom:8px;font-size:.92rem}.todo b{color:var(--crimson)}.todo.done b{color:var(--ok)}
.bars{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:10px;align-items:end;height:170px;border-bottom:1px solid var(--hair)}.bars div{display:flex;flex-direction:column;justify-content:flex-end;height:100%;text-align:center;font-size:.72rem;color:var(--muted)}.bars i{display:block;background:var(--crimson);border-radius:0;min-height:2px;margin-top:4px}
.barlabels{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:10px;font-size:.72rem;color:var(--muted);text-align:center;margin-top:6px}
.upc{display:flex;gap:12px;align-items:center;margin-bottom:12px;text-decoration:none;color:var(--text)}.upc .d{flex:0 0 50px;text-align:center;background:var(--paper);border-radius:var(--r);padding:6px 0;line-height:1.1}.upc .d b{display:block;font-size:1.2rem}.upc .d span{font-size:.7rem;color:var(--muted)}
@media(max-width:900px){.ad{flex-direction:column}.ad-side{position:static;height:auto;flex-basis:auto;flex-direction:row;flex-wrap:nowrap;overflow-x:auto;gap:4px;padding:10px}.ad-grp{flex-direction:row}.ad-grp h2,.ad-foot,.ad-brand small{display:none}.ad-side a.it{white-space:nowrap}.ad-brand{padding-right:12px}}
@media print{.ad-side{display:none}}`;

function adminShell({ title, body, session, n, script, status, flash, path, adminInfo, extraCss, formHosts, headers = {} }) {
  const f = flash ? `<div class="flash ${flash.type === "ok" ? "ok" : "err"}" role="status">${esc(flash.text)}</div>` : "";
  const isAdmin = session.user.role === "admin";
  const on = (h) => (h === "/admin/" ? path === "/admin" || path === "/admin/" : path === h || path.startsWith(h + "/") || path.startsWith(h + "."));
  const svg = (k) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
  const counts = adminInfo || {};
  const groups = ADMIN_NAV.map(([name, items]) => {
    const vis = items.filter((it) => !it[4] || isAdmin);
    if (!vis.length) return "";
    return `<div class="ad-grp"><h2>${esc(name)}</h2>${vis.map(([h, l, ic, countKey]) => `<a class="it${on(h) ? " on" : ""}" href="${h}"${on(h) ? ' aria-current="page"' : ""}>${svg(ic)}${esc(l)}${countKey && counts[countKey] ? `<span class="n">${counts[countKey]}</span>` : ""}</a>`).join("")}</div>`;
  }).join("");
  const initial = esc((session.user.name || session.user.email || "?").trim().charAt(0).toUpperCase());
  const side = `<nav class="ad-side" aria-label="Admin"><a class="ad-brand" href="/admin/">${MARK_SVG(20)}<span>Zionstand<small>Academy admin</small></span></a>${groups}<div class="ad-foot"><a class="it" href="/" target="_blank" rel="noopener">${svg("eye")}View academy</a><div class="ad-me"><i>${initial}</i><span>${esc(session.user.name || session.user.email)}<br><span class="muted">${esc(session.user.role)}</span></span></div><form method="post" action="/logout">${csrf(session)}<button type="submit">${svg("out")}Log out</button></form></div></nav>`;
  const html = `<!doctype html><html lang="en" class="no-js"><head>${head({ title, desc: "Zionstand Academy admin", robots: "noindex", og: null, n, extraCss: ADMIN_CSS + extraCss })}</head><body class="admin"><div class="ad">${side}<main class="ad-main" id="main">${f ? `<div class="ad-flash">${f}</div>` : ""}${body}</main></div><script nonce="${n}">${CONFIRM_JS}${script}</script></body></html>`;
  return htmlResponse(html, status, { "content-security-policy": csp(n, formHosts), ...headers });
}
