// Interactive practice activities (self-contained HTML pages with their own inline script).
// Served at /activities/<name> with a CSP of their own; they hold no user data and call nothing.
// ACTIVITY_FOR maps course slug + module position to the activity shown under that module's lesson video.
import stand from "../activities/stand-prompt-lab.html";
import spot from "../activities/spot-the-ai-mistake.html";
import safe from "../activities/safe-to-paste.html";
import { esc } from "../../../shared/html.js";

const PAGES = {
  "stand-prompt-lab": { html: stand, title: "STAND prompt lab", blurb: "Sort and build prompts with the five STAND parts." },
  "spot-the-ai-mistake": { html: spot, title: "Spot the AI mistake", blurb: "Find the red flags in AI answers before they cost you." },
  "safe-to-paste": { html: safe, title: "Safe to paste or not?", blurb: "Decide what is safe to put into a public AI tool." },
};

const ACTIVITY_FOR = { "ai-literacy-in-7-days": { 3: "stand-prompt-lab", 4: "spot-the-ai-mistake", 5: "safe-to-paste" } };

export function activityPage(name) {
  const p = PAGES[name];
  if (!p) return null;
  return new Response(p.html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=3600",
      "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}

// Card shown under the video of the first lesson in a module that has an activity.
export function activityCard(slug, modulePosition) {
  const name = ACTIVITY_FOR[slug]?.[modulePosition];
  const p = name && PAGES[name];
  if (!p) return "";
  return `<div class="card activity"><div><span class="eyebrow">Practice activity</span><h3 style="margin:6px 0 4px">${esc(p.title)}</h3><p class="small muted">${esc(p.blurb)} Works on your phone.</p></div><a class="btn sm" href="/activities/${name}" target="_blank" rel="noopener">Open the activity</a></div>`;
}
