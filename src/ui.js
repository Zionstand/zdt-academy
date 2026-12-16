// Academy UI: layout, styles, helpers. Server-rendered; every dynamic value goes through esc().
import { esc, htmlResponse } from "../shared/html.js";
import { head, header, footer } from "./design/layout.js";

export const CONFIRM_JS = "document.addEventListener('submit',function(e){var m=e.target.getAttribute&&e.target.getAttribute('data-confirm');if(m&&!window.confirm(m)){e.preventDefault()}},true);";
export const nonce = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/[+/=]/g, "");

// Styles live in public/assets/*.css (versioned, cached a year); chrome lives in src/design/layout.js.
export { MARK } from "./design/art.js";

export function csp(n, formHosts = "") {
  return `default-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https: data:; media-src https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://iframe.videodelivery.net https://*.cloudflarestream.com; script-src 'nonce-${n}'; connect-src 'self'; form-action 'self'${formHosts ? " " + formHosts : ""}; base-uri 'none'; frame-ancestors 'none'`;
}

export const csrf = (s) => `<input type="hidden" name="_csrf" value="${esc(s.csrf)}">`;

export function render({ title, body, session, n, path = "", desc = "Courses, mentorship, events and corporate training in digital technology from Zionstand Academy.", script = "", status = 200, flash = null, robots = "", formHosts = "", extraCss = "", og = null, bodyClass = "", headers = {} }) {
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
