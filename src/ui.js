// Academy UI: layout, styles, helpers. Server-rendered; every dynamic value goes through esc().
import { esc, htmlResponse } from "../shared/html.js";

export const CONFIRM_JS = "document.addEventListener('submit',function(e){var m=e.target.getAttribute&&e.target.getAttribute('data-confirm');if(m&&!window.confirm(m)){e.preventDefault()}},true);";
export const nonce = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/[+/=]/g, "");

const CSS = `
:root{--ink:#0a0b10;--ink2:#12141c;--line:#242836;--paper:#f6f3ee;--card:#fff;--text:#14161d;--muted:#6a6f80;--red:#c0141f;--red-hi:#ff5a5f;--ok:#16794c;--bad:#b42318;--r:16px;--head:'Fraunces',Georgia,serif;--body:'Inter',system-ui,sans-serif}
*{box-sizing:border-box;margin:0}html{scroll-behavior:smooth}body{font:16px/1.65 var(--body);color:var(--text);background:var(--paper);-webkit-font-smoothing:antialiased;overflow-x:hidden}
img,video,iframe{max-width:100%;display:block}a{color:var(--red)}h1,h2,h3{font-family:var(--head);font-weight:600;line-height:1.12;letter-spacing:-.01em}
h1{font-size:clamp(2rem,5vw,3.4rem)}h2{font-size:clamp(1.5rem,3vw,2.1rem)}h3{font-size:1.25rem}
.wrap{width:min(1120px,100% - 40px);margin-inline:auto}.muted{color:var(--muted)}.small{font-size:.86rem}.mono{font:500 .78rem ui-monospace,Menlo,monospace}
.eyebrow{font:500 .76rem ui-monospace,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;color:var(--red)}
.top{background:rgba(10,11,16,.9);color:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:20;backdrop-filter:blur(10px)}
.top .wrap{display:flex;align-items:center;justify-content:space-between;height:64px;gap:14px}
.brand{display:flex;gap:10px;align-items:center;color:#fff;text-decoration:none;font:600 1.15rem var(--head)}.brand small{font:500 .7rem ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--red-hi);margin-left:4px}
.nav{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.nav a,.nav button{color:#d6d9e3;text-decoration:none;padding:8px 12px;border-radius:99px;font-size:.92rem;background:none;border:0;cursor:pointer;font-family:inherit}.nav a:hover,.nav button:hover{color:#fff;background:#1a1d27}.nav a.cta{background:var(--red);color:#fff}
.nav form{margin:0}
.btn{display:inline-flex;gap:8px;align-items:center;padding:12px 22px;border-radius:99px;background:var(--red);color:#fff;text-decoration:none;font:600 .95rem var(--body);border:0;cursor:pointer}.btn:hover{filter:brightness(.92)}
.btn.ghost{background:transparent;border:1px solid currentColor;color:inherit}.btn.sec{background:#fff;color:var(--text);border:1px solid #d9d2c6}.btn.sm{padding:7px 14px;font-size:.85rem}.btn.bad{background:var(--bad)}.btn.li{background:#0a66c2}
a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--red-hi);outline-offset:2px}
.hero{background:var(--ink);color:#fff;padding:clamp(56px,9vw,110px) 0;position:relative;overflow:hidden}
.hero::before{content:"";position:absolute;inset:-20%;background:radial-gradient(40% 40% at 80% 20%,rgba(192,20,31,.5),transparent 70%)}
.hero .wrap{position:relative}.hero p{max-width:56ch;color:#c3c7d4;font-size:1.15rem;margin-top:16px}.hero h1{max-width:16ch;margin-top:12px}
.section{padding:clamp(40px,6vw,80px) 0}
.grid{display:grid;gap:20px}.g3{grid-template-columns:repeat(3,1fr)}.g2{grid-template-columns:1fr 1fr}
.card{background:var(--card);border:1px solid #e6e0d6;border-radius:var(--r);padding:24px;transition:transform .3s,box-shadow .3s}
a.card{text-decoration:none;color:inherit;display:flex;flex-direction:column}a.card:hover{transform:translateY(-4px);box-shadow:0 20px 40px -22px rgba(20,22,29,.3)}
.cover{aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:linear-gradient(135deg,#1a0b0e,var(--ink));margin:-8px -8px 16px;display:grid;place-items:center;color:#fff;font:600 1.1rem var(--head);padding:14px;text-align:center}.cover img{width:100%;height:100%;object-fit:cover}
.pill{display:inline-block;padding:3px 11px;border-radius:99px;font:600 .72rem var(--body);background:#f0eadd;color:#6b5a2a}.pill.free{background:#e6f4ec;color:var(--ok)}.pill.paid{background:#fdeceb;color:var(--red)}
.price{font:600 1.1rem var(--head)}
.bar{height:8px;background:#e8e2d6;border-radius:99px;overflow:hidden}.bar i{display:block;height:100%;background:var(--red)}
.split{display:grid;grid-template-columns:1.5fr 1fr;gap:32px;align-items:start}
.flash{padding:12px 16px;border-radius:10px;margin-bottom:18px;font-weight:500}.flash.ok{background:#e6f4ec;color:var(--ok)}.flash.err{background:#fdecea;color:var(--bad)}
label{display:block;font-weight:600;margin:16px 0 5px;font-size:.9rem}
input[type=text],input[type=email],input[type=password],input[type=number],input[type=url],select,textarea{width:100%;padding:11px 13px;border:1px solid #d5cfc3;border-radius:10px;font:inherit;background:#fff;color:var(--text)}
textarea{min-height:110px;resize:vertical}textarea.md{min-height:360px;font:13.5px/1.6 ui-monospace,Menlo,monospace}
.authbox{max-width:420px;margin:7vh auto;padding:0 16px}.authbox .card{padding:28px}
.prose{max-width:74ch}.prose h2{margin:1.6em 0 .5em}.prose h3{margin:1.4em 0 .4em}.prose p,.prose li{margin:.7em 0}.prose ul,.prose ol{padding-left:1.3em}.prose img{border-radius:12px;margin:1.2em 0}.prose a{color:var(--red)}.prose pre{background:#14161d;color:#e8eaf0;padding:14px;border-radius:10px;overflow:auto}.prose code{font:.9em ui-monospace,monospace}.prose blockquote{border-left:3px solid var(--red);padding-left:1em;color:var(--muted)}
.video{aspect-ratio:16/9;background:#000;border-radius:14px;overflow:hidden;margin-bottom:22px}.video iframe,.video video{width:100%;height:100%;border:0}
.lesson-layout{display:grid;grid-template-columns:300px 1fr;gap:28px;align-items:start}
.syll{background:#fff;border:1px solid #e6e0d6;border-radius:14px;padding:12px;position:sticky;top:80px;max-height:calc(100vh - 100px);overflow:auto}
.syll h4{font:600 .75rem ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:14px 8px 6px}.syll a{display:flex;gap:8px;padding:8px;border-radius:8px;text-decoration:none;color:var(--text);font-size:.92rem}.syll a:hover{background:#f4f0e8}.syll a.on{background:#fbe9ea;font-weight:600}.syll .tick{width:18px;flex:none;color:var(--ok)}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e6e0d6;border-radius:12px;overflow:hidden}th,td{text-align:left;padding:10px 14px;border-bottom:1px solid #eee8dc;vertical-align:top}th{font-size:.76rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);background:#faf8f4}tr:last-child td{border:0}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.row.sb{justify-content:space-between}
.preview{background:#fff;border:1px solid #e6e0d6;border-radius:10px;padding:16px;min-height:360px;overflow:auto}
.foot{background:var(--ink);color:#aab0c2;padding:40px 0;margin-top:40px;font-size:.9rem}.foot a{color:#d6d9e3}
.g4{grid-template-columns:repeat(4,1fr)}
.g5{grid-template-columns:repeat(5,1fr)}.lpillars a.card h3,.ltracks a.card h3{font-size:1.1rem;margin-bottom:6px}.lpillars .card{padding:20px}
.lnow{list-style:none;padding:0;margin:10px 0 0;display:grid;gap:8px}.lnow a{display:block;background:#1e2130;border-radius:12px;padding:10px 13px;color:#e8eaf0;text-decoration:none}.lnow a:hover{background:#262a3b}.lnow b{display:block;color:var(--red-hi);font-size:.78rem;text-transform:uppercase;letter-spacing:.06em}
.lfeat{display:flex;flex-direction:column;gap:8px}.lfeat h3{margin-top:4px}.lfeat p{flex:1}.lfeat .btn,.lfeat .pill{align-self:flex-start}
.ltrack{margin-bottom:40px}.ltrack-head{margin-bottom:16px;max-width:70ch}.ltrack-head h3{font-size:1.5rem;margin-bottom:4px}.lsuggest{background:#fbf9f5;border-style:dashed}
.lticks-dark li{color:#d6d9e3}
.lhero{padding:clamp(48px,8vw,96px) 0}.lhero h1{max-width:13ch}.lhero-grid{display:grid;grid-template-columns:1.15fr .85fr;gap:40px;align-items:center}
.lhero-card{background:#12141c;border:1px solid var(--line);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:10px;font-size:.9rem}
.chat{padding:10px 13px;border-radius:14px;max-width:92%;line-height:1.45}.chat.you{align-self:flex-end;background:var(--red);color:#fff;border-bottom-right-radius:4px}.chat.ai{background:#1e2130;color:#e8eaf0;border-bottom-left-radius:4px}.chat.dim{color:#8c92a6}.chat b{color:#ffd5d7}
.lstrip{background:#fff;border-bottom:1px solid #e6e0d6;padding:16px 0;font-size:.92rem;color:var(--muted)}.lstrip b{color:var(--text)}.lstrip .row{gap:10px 22px}
.ldays{margin:18px 0 0;padding-left:1.3em}.ldays li{margin:6px 0}
.ticks{list-style:none;padding:0}.ticks li{padding:6px 0 6px 26px;position:relative}.ticks li::before{content:"\\2713";position:absolute;left:0;color:var(--ok);font-weight:700}
.lbox{position:sticky;top:84px}.lbig{font:600 2.6rem var(--head);line-height:1.1}
.lnum{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--red);color:#fff;font-weight:600;margin-bottom:12px}.lsteps h3{margin-bottom:6px}
.section.alt{background:#efeae1}.section.dark{background:var(--ink);color:#fff}
.lstand-list{list-style:none;padding:0;display:grid;gap:12px}.lstand-list li{display:flex;gap:16px;align-items:center;background:#12141c;border:1px solid var(--line);border-radius:14px;padding:14px 16px}.lstand-list b{display:block}.lstand-list span{color:#aab0c2;font-size:.92rem}
.lletter{flex:none;width:46px;height:46px;border-radius:12px;background:var(--red);display:grid;place-items:center;font:600 1.4rem var(--head);color:#fff!important}
.lgrid .lcard h3{margin:12px 0 6px}.lcard p{flex:1}.lcard .lfoot{margin-top:14px}.lcard.soon{display:flex;flex-direction:column;background:#fbf9f5}
.lworkshop{display:flex;gap:24px;align-items:center;justify-content:space-between;border-left:4px solid var(--red);flex-wrap:wrap}
.lfaq{background:#fff;border:1px solid #e6e0d6;border-radius:12px;padding:4px 18px;margin-bottom:10px}.lfaq summary{cursor:pointer;font-weight:600;padding:12px 0;list-style-position:outside}.lfaq p{padding:0 0 14px}
.foot .cols{display:flex;gap:10px 22px;flex-wrap:wrap;margin-top:10px}
@media(max-width:1100px){.g5{grid-template-columns:repeat(3,1fr)}}
@media(max-width:860px){.g4,.g5{grid-template-columns:1fr 1fr}.lhero-grid{grid-template-columns:1fr}.lhero-card{display:none}.lbox{position:static}}
@media(max-width:560px){.g4,.g5{grid-template-columns:1fr}.lstrip .row{justify-content:flex-start}}
.activity{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;border-left:4px solid var(--red);margin:-6px 0 22px;padding:16px 18px}
.syll-d summary{list-style:none;cursor:default;font:600 .75rem ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);padding:6px 8px}.syll-d summary::-webkit-details-marker{display:none}
.legal h1{font-size:clamp(1.8rem,4vw,2.6rem);margin-bottom:.3em}
@media(max-width:860px){.g3{grid-template-columns:1fr 1fr}.split,.lesson-layout,.g2{grid-template-columns:1fr}.syll{position:static;max-height:none}.lesson-layout article{order:-1}.syll-d summary{cursor:pointer;font-size:.85rem}.syll-d summary::after{content:" (tap to show)"}.syll-d[open] summary::after{content:""}}
@media(max-width:560px){.g3{grid-template-columns:1fr}.top{position:static}.top .wrap{height:auto;padding:10px 0;flex-wrap:wrap}.nav{flex-wrap:nowrap;overflow-x:auto;width:100%;-webkit-overflow-scrolling:touch;scrollbar-width:none}.nav a,.nav button{white-space:nowrap;padding:7px 10px}}
.dlbox{margin-top:28px;background:#fff;border:1px solid #e6e0d6;border-radius:14px;padding:18px 20px}.dlbox h2{font-size:1.2rem;margin-bottom:10px}.dl{list-style:none;padding:0}.dl li{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #eee8dc;flex-wrap:wrap}.dl-tag{flex:none;min-width:44px;height:40px;padding:0 6px;border-radius:8px;background:var(--red);color:#fff;font:700 .7rem var(--body);display:grid;place-items:center}.dl-name{flex:1;min-width:160px;font-weight:600;overflow-wrap:anywhere}.dl-name small{display:block;font-weight:400;color:var(--muted)}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
@media print{.top,.foot,.noprint{display:none!important}body{background:#fff}.section{padding:0}}
`;

const MARK = `<svg width="22" height="26" viewBox="0 0 40 48" aria-hidden="true"><path d="M2 2h36l-5 11H7z" fill="#c0141f"/><path d="M8 17h24l-4 10H12z" fill="#8f0f18"/><path d="M13 31h14l-7 15z" fill="#6d0b12"/></svg>`;

export function csp(n, formHosts = "") {
  return `default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https: data:; media-src https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://iframe.videodelivery.net https://*.cloudflarestream.com; script-src 'nonce-${n}'; connect-src 'self'; form-action 'self'${formHosts ? " " + formHosts : ""}; base-uri 'none'; frame-ancestors 'none'`;
}

export const csrf = (s) => `<input type="hidden" name="_csrf" value="${esc(s.csrf)}">`;

export function render({ title, body, session, n, desc = "Courses, mentorship, events and corporate training in digital technology from Zionstand Academy.", script = "", status = 200, flash = null, robots = "", formHosts = "", extraCss = "", og = null, path = "", adminInfo = null }) {
  const staff = session && (session.user.role === "admin" || session.user.role === "instructor");
  const nav = session
    ? `<a href="/courses">Courses</a><a href="/events">Events</a><a href="/dashboard">My learning</a><a href="/badges">My badges</a>${staff ? `<a href="/admin/">Manage</a>` : ""}<a href="/account">Account</a><form method="post" action="/logout">${csrf(session)}<button type="submit">Log out</button></form>`
    : `<a href="/courses">Courses</a><a href="/events">Events</a><a href="/login">Log in</a><a class="cta" href="/signup">Sign up free</a>`;
  const f = flash ? `<div class="flash ${flash.type}" role="status">${esc(flash.text)}</div>` : "";
  if (staff && path.startsWith("/admin")) return adminShell({ title, body, session, n, script, status, f, path, adminInfo, extraCss, formHosts });
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}">${robots ? `<meta name="robots" content="${robots}">` : ""}${og ? `<meta property="og:type" content="website"><meta property="og:site_name" content="Zionstand Academy"><meta property="og:title" content="${esc(og.title)}"><meta property="og:description" content="${esc(og.desc)}"><meta property="og:url" content="${esc(og.url)}"><meta property="og:image" content="${esc(og.image || "https://zionstand.com/assets/brand/logo.png")}">` : ""}<link rel="icon" href="https://zionstand.com/assets/brand/icon.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet"><style>${CSS}${extraCss}</style></head><body><header class="top"><div class="wrap"><a class="brand" href="/">${MARK}Zionstand<small>Academy</small></a><nav class="nav" aria-label="Main">${nav}</nav></div></header><main>${f ? `<div class="wrap" style="padding-top:20px">${f}</div>` : ""}${body}</main><footer class="foot"><div class="wrap"><b style="color:#fff">Zionstand Academy</b> &middot; the learning and empowerment arm of <a href="https://zionstand.com">Zionstand</a><nav class="cols" aria-label="Footer"><a href="/courses">Courses</a><a href="/events">Events</a><a href="/#mentorship">Mentorship</a><a href="/#events">Events</a><a href="/#community">Community</a><a href="/#teams">Corporate training</a><a href="/#faq">FAQ</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/refunds">Refunds</a><a href="mailto:info@zionstand.com">Support: info@zionstand.com</a></nav></div></footer><script nonce="${n}">${CONFIRM_JS}${script}</script></body></html>`;
  return htmlResponse(html, status, { "content-security-policy": csp(n, formHosts) });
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

// ---------- admin shell: left sidebar grouped by job, content on the right ----------
const ICON = {
  home: "M3 11 12 4l9 7v9h-6v-6H9v6H3z", book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7", chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  check: "M4 12l5 5L20 6", cal: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 0 0 0-6M22 21c0-3-2-5-4-5.5",
  award: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.5 14 7 22l5-3 5 3-1.5-8", card: "M3 6h18v12H3zM3 10h18", mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z", out: "M14 4h6v16h-6M10 16l-4-4 4-4M6 12h10", eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
};
const ADMIN_NAV = [
  ["Overview", [["/admin/", "Dashboard", "home"]]],
  ["Learning", [["/admin/courses", "Courses", "book"], ["/admin/progress", "Progress", "chart"], ["/admin/reviews", "Reviews", "check", "reviews"]]],
  ["Live and community", [["/admin/events", "Events", "cal"], ["/admin/workshop", "Workshop", "mic"]]],
  ["People", [["/admin/students", "Learners", "users"], ["/admin/badges", "Badges", "award"]]],
  ["Business", [["/admin/orders", "Orders", "card"]]],
  ["Settings", [["/admin/emails", "Emails", "mail", "", true], ["/admin/team", "Team", "shield", "", true]]],
];
const ADMIN_CSS = `body{background:var(--paper)}.ad{display:flex;min-height:100vh}
.ad-side{flex:0 0 248px;background:var(--ink);color:#c9ccd6;padding:18px 12px;display:flex;flex-direction:column;gap:16px;position:sticky;top:0;height:100vh;overflow-y:auto}
.ad-brand{display:flex;align-items:center;gap:10px;padding:4px 8px;color:#fff;text-decoration:none;font-weight:700}.ad-brand small{display:block;color:#ff8a8f;font-weight:500;font-size:.75rem}
.ad-grp{display:flex;flex-direction:column;gap:2px}.ad-grp h2{font:600 .72rem var(--body);color:#7d8296;padding:0 10px 4px;margin:0;letter-spacing:0}
.ad-side a.it{display:flex;align-items:center;gap:10px;min-height:38px;padding:0 10px;border-radius:9px;color:#c9ccd6;text-decoration:none;font-size:.92rem}
.ad-side a.it:hover{background:#1a1d27;color:#fff}.ad-side a.it.on{background:var(--red);color:#fff;font-weight:600}
.ad-side a.it .n{margin-left:auto;background:var(--red);color:#fff;border-radius:99px;font-size:.7rem;font-weight:700;padding:1px 7px}.ad-side a.it.on .n{background:#fff;color:var(--red)}
.ad-side svg{flex:none}.ad-foot{margin-top:auto;border-top:1px solid #22263a;padding-top:12px;display:flex;flex-direction:column;gap:2px}
.ad-foot form{margin:0}.ad-foot button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;min-height:38px;padding:0 10px;border-radius:9px;color:#c9ccd6;font-size:.92rem;cursor:pointer;width:100%}.ad-foot button:hover{background:#1a1d27;color:#fff}
.ad-me{display:flex;align-items:center;gap:10px;padding:8px 10px;font-size:.85rem}.ad-me i{width:30px;height:30px;border-radius:50%;background:var(--red);color:#fff;display:grid;place-items:center;font-style:normal;font-weight:600}
.ad-main{flex:1;min-width:0}.ad-main .section{padding:28px 0 56px}.ad-main .wrap{width:auto;max-width:1240px;margin:0;padding:0 clamp(16px,3vw,40px)}
.ad-main h1,.ad-main h2,.ad-main h3{font-family:var(--body);font-weight:700;letter-spacing:-.01em}.ad-flash{padding:20px clamp(16px,3vw,40px) 0;max-width:1240px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin:18px 0}.panel table td:first-child{min-width:190px}.kpi{background:#fff;border:1px solid #e6e0d6;border-radius:14px;padding:16px 18px}.kpi span{display:block;font-size:.82rem;color:var(--muted)}.kpi b{display:block;font:700 1.8rem var(--body);margin:4px 0;white-space:nowrap}.kpi small{color:var(--ok);font-weight:500}
.panels{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start;margin-bottom:18px}.panel{background:#fff;border:1px solid #e6e0d6;border-radius:14px;padding:18px 20px;min-width:0}.panel h2{font:700 1.05rem var(--body);margin-bottom:12px}
.todo{display:flex;justify-content:space-between;gap:10px;align-items:center;min-height:46px;padding:8px 12px;border-radius:10px;background:#faf8f4;border:1px solid #eee8dc;color:var(--text);text-decoration:none;margin-bottom:8px;font-size:.92rem}.todo b{color:var(--red)}.todo.done b{color:var(--ok)}
.bars{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:10px;align-items:end;height:170px;border-bottom:1px solid #e6e0d6}.bars div{display:flex;flex-direction:column;justify-content:flex-end;height:100%;text-align:center;font-size:.72rem;color:var(--muted)}.bars i{display:block;background:var(--red);border-radius:6px 6px 0 0;min-height:2px;margin-top:4px}
.barlabels{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:10px;font-size:.72rem;color:var(--muted);text-align:center;margin-top:6px}
.upc{display:flex;gap:12px;align-items:center;margin-bottom:12px;text-decoration:none;color:var(--text)}.upc .d{flex:0 0 50px;text-align:center;background:var(--paper);border-radius:10px;padding:6px 0;line-height:1.1}.upc .d b{display:block;font-size:1.2rem}.upc .d span{font-size:.7rem;color:var(--muted)}
@media(max-width:900px){.ad{flex-direction:column}.ad-side{position:static;height:auto;flex-basis:auto;flex-direction:row;flex-wrap:nowrap;overflow-x:auto;gap:4px;padding:10px}.ad-grp{flex-direction:row}.ad-grp h2,.ad-foot,.ad-brand small{display:none}.ad-side a.it{white-space:nowrap}.ad-brand{padding-right:12px}}
@media print{.ad-side{display:none}}`;

function adminShell({ title, body, session, n, script, status, f, path, adminInfo, extraCss, formHosts }) {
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
  const side = `<nav class="ad-side" aria-label="Admin"><a class="ad-brand" href="/admin/">${MARK}<span>Zionstand<small>Academy admin</small></span></a>${groups}<div class="ad-foot"><a class="it" href="/" target="_blank" rel="noopener">${svg("eye")}View academy</a><div class="ad-me"><i>${initial}</i><span>${esc(session.user.name || session.user.email)}<br><span class="muted">${esc(session.user.role)}</span></span></div><form method="post" action="/logout">${csrf(session)}<button type="submit">${svg("out")}Log out</button></form></div></nav>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex"><link rel="icon" href="https://zionstand.com/assets/brand/icon.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet"><style>${CSS}${ADMIN_CSS}${extraCss}</style></head><body><div class="ad">${side}<main class="ad-main">${f ? `<div class="ad-flash">${f}</div>` : ""}${body}</main></div><script nonce="${n}">${CONFIRM_JS}${script}</script></body></html>`;
  return htmlResponse(html, status, { "content-security-policy": csp(n, formHosts) });
}
