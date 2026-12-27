// Page chrome: <head>, the glass-obsidian header with its mobile drawer, and the institutional footer.
// Styles and scripts are external, versioned files under /assets (public/assets), cached for a year.
// Every inline script carries the per-request nonce; there is no 'unsafe-inline' for scripts.
import { esc } from "../../shared/html.js";
import { ASSET_V } from "./asset-version.js";
import { OG_DEFAULT } from "./images.js";

// Public pages without their own share data still get a title, description and the academy share card.
const ORIGIN = "https://academy.zionstand.com";
import { MARK, ARROW } from "./art.js";
import { LAUNCH, WORKSHOP, workshopOn } from "../catalog.js";

export const FONTS = "https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,700&family=Manrope:wght@700;800&display=swap";
const CSS_FILES = ["tokens", "base", "editorial", "motion"];
const asset = (f) => `/assets/${f}?v=${ASSET_V}`;

// Runs before first paint: marks JS as available and opts into scroll reveals only when motion is welcome.
const BOOT = "(function(){var h=document.documentElement;h.className=h.className.replace('no-js','js');try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&'IntersectionObserver' in window)h.classList.add('motion')}catch(e){}})();";

export function head({ title, desc, robots, og, n, extraCss }) {
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}">${robots ? `<meta name="robots" content="${robots}">` : ""}<meta name="theme-color" content="#151512">`
    + (og ? `<meta property="og:type" content="website"><meta property="og:site_name" content="Zionstand Academy"><meta property="og:title" content="${esc(og.title)}"><meta property="og:description" content="${esc(og.desc)}"><meta property="og:url" content="${esc(og.url)}"><meta property="og:image" content="${esc(og.image || ORIGIN + OG_DEFAULT)}">`
      : !robots ? `<meta property="og:type" content="website"><meta property="og:site_name" content="Zionstand Academy"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${ORIGIN + OG_DEFAULT}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Zionstand Academy: practical digital skills for work"><meta name="twitter:card" content="summary_large_image">` : "")
    + `<link rel="icon" href="https://zionstand.com/assets/brand/icon.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${FONTS}">`
    + CSS_FILES.map((f) => `<link rel="stylesheet" href="${asset(f + ".css")}">`).join("")
    + `<script nonce="${n}">${BOOT}</script><script src="${asset("app.js")}" nonce="${n}" defer></script><script src="${asset("motion.js")}" nonce="${n}" defer></script>`
    + (extraCss ? `<style>${extraCss}</style>` : "");
}

function links(session, staff, csrfField) {
  const pub = [["/courses", "Courses"], ["/events", "Events"], ...(workshopOn() ? [["/workshop", "Workshop"]] : []), ["/#teams", "For organisations"]];
  if (!session) return { main: pub, tail: "login" };
  return { main: [["/courses", "Courses"], ["/events", "Events"], ["/dashboard", "My learning"], ["/badges", "Badges"], ...(staff ? [["/admin/", "Manage"]] : []), ["/account", "Account"]], tail: "logout", csrfField };
}

export function header({ session, path = "", csrfField = "" }) {
  const staff = session && (session.user.role === "admin" || session.user.role === "instructor");
  const { main } = links(session, staff);
  const cur = (href) => (href !== "/#teams" && (path === href.replace(/\/$/, "") || (href.length > 1 && path.startsWith(href.replace(/\/$/, "") + "/"))) ? ' aria-current="page"' : "");
  const live = !session && workshopOn() ? `<a class="live" href="${esc(LAUNCH.workshop.url)}" title="Free live workshop, ${esc(LAUNCH.workshop.label)}"><i></i>Live &middot; ${esc(WORKSHOP.dm)}</a>` : "";
  const tail = session
    ? `<form method="post" action="/logout">${csrfField}<button type="submit">Log out</button></form>`
    : `<a href="/login"${cur("/login")}>Log in</a><a class="btn sm" href="/signup">Start free</a>`;
  const dTail = session
    ? `<form method="post" action="/logout">${csrfField}<button type="submit">Log out <small>END SESSION</small></button></form>`
    : `<a href="/login">Log in <small>ACCOUNT</small></a><a class="btn" href="/signup">Start free</a>`;
  return `<a class="skip" href="#main">Skip to content</a><header class="hdr"><div class="wrap"><a class="brand" href="/" aria-label="Zionstand Academy home">${MARK(20)}<b>Zionstand</b><span>Academy</span></a>`
    + `<nav class="nav" aria-label="Main">${live}${main.map(([h, t]) => `<a href="${h}"${cur(h)}>${t}</a>`).join("")}${tail}</nav>`
    + `<details class="drawer"><summary aria-label="Menu">Menu <i aria-hidden="true"></i></summary><nav class="drawer-panel" aria-label="Main">${main.map(([h, t], i) => `<a href="${h}">${t} <small>${String(i + 1).padStart(2, "0")}</small></a>`).join("")}${live ? `<a href="${esc(LAUNCH.workshop.url)}">Free workshop <small>${esc(WORKSHOP.wdm.toUpperCase())}</small></a>` : ""}${dTail}</nav></details></div></header>`;
}

export function footer() {
  const col = (h, items) => `<div><h2>${h}</h2><ul>${items.map(([href, t]) => `<li><a href="${href}">${t}</a></li>`).join("")}</ul></div>`;
  return `<footer class="foot"><div class="wrap"><div class="foot-grid"><div class="foot-brand"><a class="brand" href="/">${MARK(20)}<b>Zionstand</b><span>Academy</span></a><p>The learning and empowerment arm of <a href="https://zionstand.com">Zionstand</a>. Courses, mentorship, live events, community programmes and corporate training, taught from real client work.</p></div>`
    + col("Learn", [["/courses", "Course catalogue"], ["/events", "Events calendar"], ["/workshop", "Free workshop"], ["/signup", "Create a free account"]])
    + col("Academy", [["/#mentorship", "Mentorship"], ["/#community", "Community programmes"], ["/#teams", "Corporate training"], ["/#how", "How it works"]])
    + col("Policies", [["/terms", "Terms"], ["/privacy", "Privacy"], ["/refunds", "Refunds"], [`mailto:${LAUNCH.support}`, LAUNCH.support]])
    + `</div><div class="foot-base"><span>&copy; ${new Date().getUTCFullYear()} Zionstand. Lagos, Nigeria. Online everywhere.</span><span>All times WAT (UTC+1) <a href="#main" aria-label="Back to top">${ARROW}</a></span></div></div></footer>`;
}
