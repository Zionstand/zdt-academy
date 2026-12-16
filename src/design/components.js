// Server-rendered building blocks for the editorial pages. Markup only; styles are in public/assets/editorial.css.
import { esc } from "../../shared/html.js";
import { courseCover, trackCode, ARROW } from "./art.js";
import { trackFor } from "../catalog.js";

// Section heading: editorial index, display title (may contain <em>), optional lead and aside.
export function sectionHead({ index = "", kicker = "", title, lead = "", aside = "", id = "" }) {
  return `<header class="shead" data-reveal><p class="micro shead-k">${index ? `<span>${esc(index)}</span>` : ""}${esc(kicker)}</p><h2${id ? ` id="${id}"` : ""}>${title}</h2>${lead ? `<p class="shead-lead">${lead}</p>` : ""}${aside ? `<div class="shead-aside">${aside}</div>` : ""}</header>`;
}

export const arrowLink = (href, text, cls = "lnk") => `<a class="${cls}" href="${esc(href)}">${esc(text)} ${ARROW}</a>`;
export const btn = (href, text, cls = "") => `<a class="btn${cls ? " " + cls : ""}" href="${esc(href)}">${esc(text)} ${ARROW}</a>`;

// Cover art for a course: an uploaded cover wins; otherwise the procedural cover for its track.
export function coverArt(c, { label = "" } = {}) {
  if (c.cover) return `<img src="${esc(c.cover)}" alt="" loading="lazy" decoding="async" width="640" height="800">`;
  const t = trackFor(c.slug);
  return courseCover({ track: t ? t.id : "ai", title: c.title, level: c.level, free: !(c.price_ngn > 0), seed: c.slug, label: label || (t ? trackCode(t.id) : "") });
}

// STAND workbench: the same request written two ways. Pure CSS toggle (radio inputs), so it works without JS.
export function workbench({ id = "wb", title = "Workbench", generic, genericOut, stand, standOut }) {
  const g = `${id}-g`, s = `${id}-s`;
  return `<figure class="bench glow" data-reveal aria-label="STAND prompt workbench: compare a generic prompt with a STAND prompt">
<div class="bench-bar"><span class="micro">${esc(title)}</span><span class="bench-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>
<input class="vh bench-in" type="radio" name="${id}" id="${g}"><input class="vh bench-in" type="radio" name="${id}" id="${s}" checked>
<div class="bench-tabs"><label for="${g}">Generic prompt</label><label for="${s}">STAND prompt</label><span class="bench-ink" aria-hidden="true"></span></div>
<div class="bench-panes">
<div class="pane pane-g"><p class="micro">You</p><p class="bench-prompt">${generic}</p><p class="micro">AI</p><p class="bench-out is-dim">${genericOut}</p><p class="bench-verdict micro"><i class="sig"></i>Generic &middot; 0 of 5 signals</p></div>
<div class="pane pane-s"><p class="micro">You</p><p class="bench-prompt">${stand}</p><p class="micro">AI</p><p class="bench-out">${standOut}</p><p class="bench-verdict micro is-on"><i class="sig"></i>Usable first time &middot; 5 of 5 signals</p></div>
</div>
<ol class="bench-rail" aria-label="The STAND method">${[["S", "Situation"], ["T", "Task"], ["A", "Audience"], ["N", "Needs"], ["D", "Deliverable"]].map(([l, w]) => `<li><b>${l}</b><span>${w}</span></li>`).join("")}</ol>
</figure>`;
}

// STAND-marked prompt helper: <b data-l="S">S</b> markers inside the prompt text.
export const mark = (l, text) => `<b class="m">${l}</b> ${text}`;

// Date block in WAT for timeline rows: weekday, day numeral, month and year.
export function dateBlock(iso) {
  const o = (opts) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", ...opts }).format(new Date(iso));
  return `<span class="dblock"><span class="micro">${esc(o({ weekday: "short" }))}</span><b>${esc(o({ day: "numeric" }))}</b><span class="micro">${esc(o({ month: "short", year: "numeric" }))}</span></span>`;
}
