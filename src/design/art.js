// Bespoke, dependency-free SVG art for Zionstand Academy. Everything is generated on the server as inline SVG:
// no images to download, no stock art, crisp on any screen. Text that comes from the database goes through esc().
import { esc } from "../../shared/html.js";

export const MARK = (size = 22) => `<svg width="${size}" height="${Math.round(size * 1.2)}" viewBox="0 0 40 48" aria-hidden="true" focusable="false"><path d="M2 2h36l-5 11H7z" fill="#e0242e"/><path d="M8 17h24l-4 10H12z" fill="#b8111b"/><path d="M13 31h14l-7 15z" fill="#7d0a12"/></svg>`;

// Small seeded random numbers, so a course always gets the same composition.
function rng(seedText) {
  let h = 2166136261;
  for (const ch of String(seedText)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}
const f1 = (n) => Math.round(n * 10) / 10;

// Word-wrap a title for SVG text (no measuring available on the server, so a character budget).
function wrapLines(text, max = 17, lines = 3) {
  const out = [];
  let cur = "";
  for (const w of String(text).split(/\s+/)) {
    if ((cur + " " + w).trim().length > max && cur) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) out.push(cur);
  if (out.length > lines) { const kept = out.slice(0, lines); kept[lines - 1] = kept[lines - 1].replace(/\s*\S*$/, "") + "…"; return kept; }
  return out;
}

// ---------- the 8 track compositions (art zone: x 14..306, y 52..268, centre 160,160) ----------
const COMPOSE = {
  // 01 AI and automation: a signal field, a path that finds its way through it, and broadcast arcs.
  ai(c, r) {
    let s = "";
    const pts = [];
    for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) { const px = 48 + x * 28, py = 76 + y * 28; pts.push([px, py]); s += `<circle cx="${px}" cy="${py}" r="1.3" fill="${c.dim}"/>`; }
    let i = 3 * 9 + Math.floor(r() * 2), path = [];
    for (let k = 0; k < 9; k++) { path.push(pts[i]); const step = r(); i = Math.min(pts.length - 1, Math.max(0, i + (step < 0.45 ? 1 : step < 0.72 ? -8 : 10))); }
    s += `<polyline points="${path.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${c.acc}" stroke-width="1.4" stroke-linejoin="round"/>`;
    s += path.map((p, k) => `<circle cx="${p[0]}" cy="${p[1]}" r="${k === path.length - 1 ? 4 : 2.4}" fill="${k === path.length - 1 ? c.acc : c.bg}" stroke="${c.acc}" stroke-width="1.2"/>`).join("");
    for (let k = 1; k <= 4; k++) s += `<path d="M 34 ${160 - k * 22} A ${k * 22} ${k * 22} 0 0 1 34 ${160 + k * 22}" fill="none" stroke="${c.fg}" stroke-width=".7" opacity="${1 - k * 0.18}"/>`;
    return s;
  },
  // 02 Digital infrastructure and cloud: isometric stacked layers.
  infra(c, r) {
    let s = "";
    const lift = 24 + Math.round(r() * 6);
    for (let k = 0; k < 4; k++) {
      const y = 216 - k * lift, w = 108, h = 54;
      s += `<path d="M ${160 - w} ${y} L 160 ${y - h} L ${160 + w} ${y} L 160 ${y + h} Z" fill="${k === 3 ? c.bg : "none"}" stroke="${k === 3 ? c.acc : c.fg}" stroke-width="${k === 3 ? 1.4 : 0.8}" opacity="${k === 3 ? 1 : 0.45 + k * 0.15}"/>`;
    }
    for (const x of [52, 160, 268]) s += `<line x1="${x}" y1="${x === 160 ? 270 - 0 : 216}" x2="${x}" y2="${x === 160 ? 270 - 3 * lift - 54 : 216 - 3 * lift}" stroke="${c.dim}" stroke-width=".7" stroke-dasharray="2 4"/>`;
    const ty = 216 - 3 * lift;
    for (let k = -2; k <= 2; k++) s += `<line x1="${160 + k * 22}" y1="${ty - 54 + Math.abs(k) * 11}" x2="${160 + k * 22}" y2="${ty + 54 - Math.abs(k) * 11}" stroke="${c.acc}" stroke-width=".6" opacity=".5"/>`;
    return s;
  },
  // 03 Managed IT and business systems: a chip with orthogonal traces out to monitored nodes.
  managed(c, r) {
    let s = `<rect x="128" y="128" width="64" height="64" fill="${c.bg}" stroke="${c.acc}" stroke-width="1.4"/><rect x="140" y="140" width="40" height="40" fill="none" stroke="${c.fg}" stroke-width=".7"/>`;
    for (let k = 0; k < 6; k++) { const o = 136 + k * 10; s += `<line x1="${o}" y1="120" x2="${o}" y2="128" stroke="${c.fg}" stroke-width=".8"/><line x1="${o}" y1="192" x2="${o}" y2="200" stroke="${c.fg}" stroke-width=".8"/><line x1="120" y1="${o}" x2="128" y2="${o}" stroke="${c.fg}" stroke-width=".8"/><line x1="192" y1="${o}" x2="200" y2="${o}" stroke="${c.fg}" stroke-width=".8"/>`; }
    const traces = [[[146, 120], [146, 88], [70, 88], [70, 70]], [[176, 120], [176, 96], [250, 96], [250, 72]], [[200, 146], [262, 146], [262, 214]], [[200, 176], [232, 176], [232, 246], [180, 246]], [[120, 166], [64, 166], [64, 236]], [[156, 200], [156, 226], [96, 226], [96, 252]]];
    traces.forEach((t, k) => { const hot = k === Math.floor(r() * traces.length); s += `<polyline points="${t.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${hot ? c.acc : c.fg}" stroke-width="${hot ? 1.3 : 0.8}" opacity="${hot ? 1 : 0.7}"/><circle cx="${t[t.length - 1][0]}" cy="${t[t.length - 1][1]}" r="3.2" fill="${hot ? c.acc : c.bg}" stroke="${hot ? c.acc : c.fg}" stroke-width="1"/>`; });
    return s;
  },
  // 04 Digital skills and operations: a modular grid of working cells, one active.
  digital(c, r) {
    let s = "";
    const hot = Math.floor(r() * 24);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) {
      const k = y * 6 + x, px = 52 + x * 37, py = 84 + y * 37, fill = r() < 0.3;
      s += `<rect x="${px}" y="${py}" width="31" height="31" fill="${k === hot ? c.acc : fill ? c.fg : "none"}" fill-opacity="${k === hot ? 1 : fill ? 0.12 : 0}" stroke="${k === hot ? c.acc : c.fg}" stroke-width=".7" opacity="${k === hot ? 1 : 0.75}"/>`;
    }
    s += `<line x1="52" y1="246" x2="268" y2="246" stroke="${c.fg}" stroke-width=".7"/><rect x="52" y="240" width="${60 + Math.round(r() * 120)}" height="3" fill="${c.acc}"/>`;
    return s;
  },
  // 05 Cybersecurity and IT governance: nested vault rings around a keyhole.
  security(c, r) {
    let s = "";
    for (let k = 5; k >= 1; k--) { const d = k * 19; s += `<rect x="${160 - d}" y="${160 - d}" width="${d * 2}" height="${d * 2}" transform="rotate(45 160 160)" fill="none" stroke="${c.fg}" stroke-width=".8" opacity="${0.3 + k * 0.1}"${k === 3 ? ' stroke-dasharray="3 3"' : ""}/>`; }
    s += `<circle cx="160" cy="152" r="9" fill="${c.acc}"/><path d="M 154 158 L 151 176 L 169 176 L 166 158 Z" fill="${c.acc}"/>`;
    s += `<circle cx="160" cy="160" r="${108 + Math.round(r() * 6)}" fill="none" stroke="${c.dim}" stroke-width=".6" stroke-dasharray="1 5"/>`;
    return s;
  },
  // 06 Data and analytics: columns, a trend line and axis ticks.
  data(c, r) {
    let s = `<line x1="44" y1="252" x2="276" y2="252" stroke="${c.fg}" stroke-width=".8"/>`;
    const pts = [];
    for (let k = 0; k < 10; k++) {
      const x = 52 + k * 23, h = 30 + Math.round(r() * 90 + k * 8);
      s += `<rect x="${x}" y="${252 - h}" width="13" height="${h}" fill="${c.fg}" fill-opacity=".14" stroke="${c.fg}" stroke-width=".6" opacity=".85"/><line x1="${x + 6.5}" y1="252" x2="${x + 6.5}" y2="257" stroke="${c.fg}" stroke-width=".6"/>`;
      pts.push([x + 6.5, 252 - h - 14]);
    }
    s += `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${c.acc}" stroke-width="1.4"/>${pts.map((p, k) => (k % 3 === 2 || k === 9) ? `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${c.acc}"/>` : "").join("")}`;
    return s;
  },
  // 07 Websites and online presence: stacked window frames.
  web(c, r) {
    let s = "";
    const off = 22 + Math.round(r() * 6);
    for (let k = 0; k < 3; k++) {
      const x = 52 + k * off, y = 78 + k * off, w = 168, h = 120, top = k === 2;
      s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c.bg}" stroke="${top ? c.acc : c.fg}" stroke-width="${top ? 1.3 : 0.8}" opacity="${top ? 1 : 0.55 + k * 0.15}"/><line x1="${x}" y1="${y + 14}" x2="${x + w}" y2="${y + 14}" stroke="${top ? c.acc : c.fg}" stroke-width=".7"/>`;
      for (let d = 0; d < 3; d++) s += `<circle cx="${x + 9 + d * 8}" cy="${y + 7}" r="2" fill="${top && d === 0 ? c.acc : "none"}" stroke="${top ? c.acc : c.fg}" stroke-width=".7"/>`;
      if (top) s += `<rect x="${x + 14}" y="${y + 28}" width="70" height="8" fill="${c.fg}" fill-opacity=".8"/><rect x="${x + 14}" y="${y + 44}" width="120" height="3" fill="${c.fg}" fill-opacity=".35"/><rect x="${x + 14}" y="${y + 52}" width="104" height="3" fill="${c.fg}" fill-opacity=".35"/><rect x="${x + 14}" y="${y + 70}" width="44" height="14" fill="${c.acc}"/>`;
    }
    return s;
  },
  // 08 Digital transformation and architecture: a form that changes state, step by step.
  transform(c, r) {
    let s = `<line x1="40" y1="176" x2="280" y2="176" stroke="${c.dim}" stroke-width=".7"/>`;
    for (let k = 0; k < 5; k++) {
      const x = 64 + k * 48, size = 34, rad = 17 - k * 4.25, last = k === 4;
      s += `<rect x="${x - size / 2}" y="${176 - size / 2}" width="${size}" height="${size}" rx="${f1(rad)}" fill="${last ? c.acc : "none"}" stroke="${last ? c.acc : c.fg}" stroke-width="${last ? 1.3 : 0.8}" opacity="${last ? 1 : 0.5 + k * 0.12}"/>`;
    }
    s += `<path d="M 64 140 C 120 ${70 + Math.round(r() * 20)}, 200 ${70 + Math.round(r() * 20)}, 256 140" fill="none" stroke="${c.fg}" stroke-width=".8" stroke-dasharray="2 4"/><path d="M 250 134 L 257 141 L 248 144" fill="none" stroke="${c.fg}" stroke-width=".8"/>`;
    return s;
  },
};
export const TRACK_ORDER = ["ai", "infra", "managed", "digital", "security", "data", "web", "transform"];
export const trackCode = (id) => `TRK-${String(TRACK_ORDER.indexOf(id) + 1 || 0).padStart(2, "0")}`;

// A course cover in the manner of a press publication. Free courses print on alabaster, paid ones on obsidian.
export function courseCover({ track = "ai", title = "", level = "", free = false, seed = "", label = "" }) {
  const t = COMPOSE[track] ? track : "ai";
  const c = free
    ? { bg: "#f5f2eb", fg: "rgba(17,19,25,.78)", dim: "rgba(17,19,25,.28)", acc: "#b8111b", ink: "#111319", sub: "rgba(17,19,25,.55)", hair: "rgba(17,19,25,.16)" }
    : { bg: "#0e1017", fg: "rgba(236,234,228,.72)", dim: "rgba(236,234,228,.26)", acc: "#e0242e", ink: "#eceae4", sub: "rgba(236,234,228,.52)", hair: "rgba(255,255,255,.12)" };
  const r = rng(seed || title || t);
  const lines = wrapLines(title, 18, 3);
  const ty = 306 + (3 - lines.length) * 12;
  const mono = `font-family="DM Sans,Arial,sans-serif" font-weight="700" font-size="7.5" letter-spacing="1.4"`;
  return `<svg viewBox="0 0 320 400" role="img" aria-label="${esc(title)} cover" preserveAspectRatio="xMidYMid slice"><rect width="320" height="400" fill="${c.bg}"/><rect x="14.5" y="14.5" width="291" height="371" fill="none" stroke="${c.hair}"/>`
    + `<text x="26" y="34" ${mono} fill="${c.sub}">ZIONSTAND ACADEMY</text><text x="294" y="34" ${mono} fill="${c.acc}" text-anchor="end">${esc(label || trackCode(t))}</text><line x1="26" y1="44" x2="294" y2="44" stroke="${c.hair}"/>`
    + COMPOSE[t](c, r)
    + `<line x1="26" y1="280" x2="294" y2="280" stroke="${c.hair}"/>`
    + lines.map((l, i) => `<text x="26" y="${ty + i * 25}" font-family="Manrope,Arial,sans-serif" font-weight="800" font-size="23" letter-spacing="-1.3" fill="${c.ink}">${esc(l)}</text>`).join("")
    + `<text x="26" y="374" ${mono} fill="${c.sub}">${esc(String(level).toUpperCase())}${level ? " · " : ""}${free ? "FREE" : "PAID"}</text><g transform="translate(282 362) scale(.3)"><path d="M2 2h36l-5 11H7z" fill="${c.acc}"/><path d="M8 17h24l-4 10H12z" fill="${c.acc}" opacity=".75"/><path d="M13 31h14l-7 15z" fill="${c.acc}" opacity=".5"/></g></svg>`;
}

// ---------- credential art ----------
// Guilloche border: a repeating woven-wave tile on each edge, rosettes in the corners.
export function guillocheFrame() {
  const wave = (y, ph) => `M ${-3 + ph} ${y} q 3 -5 6 0 t 6 0`;
  return `<svg class="cert-frame" viewBox="0 0 600 420" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><pattern id="gqh" width="12" height="16" patternUnits="userSpaceOnUse"><path d="${wave(8, 0)}" fill="none" stroke="#b5945b" stroke-width=".55"/><path d="${wave(8, 4)}" fill="none" stroke="#b8111b" stroke-width=".45" opacity=".65"/><path d="${wave(8, 8)}" fill="none" stroke="#b5945b" stroke-width=".45" opacity=".75"/></pattern><pattern id="gqv" width="16" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(90)"><path d="${wave(8, 0)}" fill="none" stroke="#b5945b" stroke-width=".55"/><path d="${wave(8, 4)}" fill="none" stroke="#b8111b" stroke-width=".45" opacity=".65"/><path d="${wave(8, 8)}" fill="none" stroke="#b5945b" stroke-width=".45" opacity=".75"/></pattern></defs>`
    + `<rect x="10" y="10" width="580" height="400" fill="none" stroke="#b5945b" stroke-width=".8"/><rect x="34" y="34" width="532" height="352" fill="none" stroke="#b5945b" stroke-width=".5"/>`
    + `<rect x="34" y="12" width="532" height="20" fill="url(#gqh)"/><rect x="34" y="388" width="532" height="20" fill="url(#gqh)"/><rect x="12" y="34" width="20" height="352" fill="url(#gqv)"/><rect x="568" y="34" width="20" height="352" fill="url(#gqv)"/>`
    + [[22, 22], [578, 22], [22, 398], [578, 398]].map(([x, y]) => `<g transform="translate(${x} ${y})">${Array.from({ length: 12 }, (_, i) => `<ellipse rx="10" ry="3.4" transform="rotate(${i * 15})" fill="none" stroke="#b5945b" stroke-width=".4"/>`).join("")}<circle r="2" fill="#b8111b"/></g>`).join("")
    + `</svg>`;
}

// Seal: a spirograph rosette in brass, ring lettering, the Zionstand mark in crimson.
export function seal(size = 112) {
  const petals = Array.from({ length: 36 }, (_, i) => `<ellipse rx="40" ry="13" transform="rotate(${i * 5})" fill="none" stroke="#b5945b" stroke-width=".45"/>`).join("");
  return `<svg class="seal" width="${size}" height="${size}" viewBox="-60 -60 120 120" aria-hidden="true" focusable="false"><defs><path id="sealp" d="M 0 0 m -50 0 a 50 50 0 1 1 100 0 a 50 50 0 1 1 -100 0"/></defs><circle r="58" fill="#fbf8f1" stroke="#b5945b" stroke-width="1"/><circle r="56" fill="none" stroke="#b5945b" stroke-width=".4"/><circle r="44" fill="none" stroke="#b5945b" stroke-width=".6"/><text font-family="DM Sans,Arial,sans-serif" font-weight="700" font-size="5.6" letter-spacing="2.1" fill="#8a6f40"><textPath href="#sealp">ZIONSTAND ACADEMY · VERIFIED CREDENTIAL · LAGOS ·</textPath></text>${petals}<circle r="17" fill="#b8111b"/><circle r="15" fill="none" stroke="#fbf8f1" stroke-width=".5" opacity=".6"/><g transform="translate(-8.5 -10.5) scale(.42)"><path d="M2 2h36l-5 11H7z" fill="#fbf8f1"/><path d="M8 17h24l-4 10H12z" fill="#fbf8f1" opacity=".8"/><path d="M13 31h14l-7 15z" fill="#fbf8f1" opacity=".6"/></g></svg>`;
}

// ---------- diagrams ----------
// Mentorship model: three rings of support around the learner, labelled in a column to the right.
export function mentorshipDiagram() {
  const cx = 170, cy = 200;
  const rings = [[62, "01 · ONE TO ONE", "Career changers, graduates", -0.62], [112, "02 · CIRCLES", "Small group mentoring", 0.2], [160, "03 · CLINICS", "Founders and SMEs", 0.78]];
  const ticks = Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * Math.PI * 2; return `<line x1="${f1(cx + 182 * Math.cos(a))}" y1="${f1(cy + 182 * Math.sin(a))}" x2="${f1(cx + (i % 3 ? 186 : 191) * Math.cos(a))}" y2="${f1(cy + (i % 3 ? 186 : 191) * Math.sin(a))}" stroke="currentColor" stroke-opacity=".3"/>`; }).join("");
  const body = rings.map(([r, label, sub, a], i) => {
    const x = f1(cx + r * Math.cos(a)), y = f1(cy + r * Math.sin(a)), ly = 112 + i * 92;
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".3"${i === 1 ? ' stroke-dasharray="2 5"' : ""}/><path d="M ${x} ${y} L 372 ${ly} L 388 ${ly}" fill="none" stroke="currentColor" stroke-opacity=".35"/><circle cx="${x}" cy="${y}" r="4.5" fill="#b8111b"/><text x="396" y="${ly - 2}" font-family="DM Sans,Arial,sans-serif" font-weight="700" font-size="10" letter-spacing="1.4" fill="currentColor">${label}</text><text x="396" y="${ly + 15}" font-family="DM Sans,Arial,sans-serif" font-size="11" fill="currentColor" fill-opacity=".62">${sub}</text>`;
  }).join("");
  return `<svg class="diagram" viewBox="0 0 560 400" role="img" aria-label="Mentorship model: one to one sessions, small group circles and founder clinics around each learner">${ticks}${body}<circle cx="${cx}" cy="${cy}" r="24" fill="currentColor"/><text x="${cx}" y="${cy + 5}" text-anchor="middle" font-family="Manrope,Arial,sans-serif" font-weight="700" font-size="15" fill="#f5f2eb">you</text></svg>`;
}

// Capability progression for organisations: four ascending stages.
export function capabilityDiagram() {
  const steps = [["01", "Literacy", "Safe, confident use"], ["02", "Adoption", "Team use cases"], ["03", "Automation", "Workflows that run"], ["04", "Transformation", "New ways of working"]];
  return `<svg class="diagram" viewBox="0 0 540 360" role="img" aria-label="Capability progression: literacy, adoption, automation, transformation"><line x1="10" y1="330" x2="530" y2="330" stroke="currentColor" stroke-opacity=".3"/>`
    + steps.map(([n, h, p], i) => { const x = 10 + i * 131, top = 220 - i * 62, last = i === 3; return `<rect x="${x}" y="${top}" width="125" height="${330 - top}" fill="${last ? "#b8111b" : "currentColor"}" fill-opacity="${last ? 1 : 0.04 + i * 0.03}" stroke="${last ? "#e0242e" : "currentColor"}" stroke-opacity="${last ? 1 : 0.3}"/><text x="${x + 12}" y="${top + 22}" font-family="DM Sans,Arial,sans-serif" font-weight="700" font-size="10" letter-spacing="1.5" fill="${last ? "#fff" : "currentColor"}" fill-opacity="${last ? 0.8 : 0.6}">${n}</text><text x="${x + 12}" y="${top + 50}" font-family="Manrope,Arial,sans-serif" font-weight="700" letter-spacing="-.5" font-size="${h.length > 11 ? 19 : 22}" fill="${last ? "#fff" : "currentColor"}">${h}</text><text x="${x + 12}" y="${top + 68}" font-family="DM Sans,Arial,sans-serif" font-size="10.5" fill="${last ? "#fff" : "currentColor"}" fill-opacity=".7">${p}</text>`; }).join("")
    + `<path d="M 40 196 L 506 18" stroke="currentColor" stroke-opacity=".3" stroke-dasharray="2 5"/><path d="M 497 16 L 508 17 L 502 27" fill="none" stroke="currentColor" stroke-opacity=".5"/></svg>`;
}

// Arrow glyph used in links and ledger rows.
export const ARROW = `<svg class="arr" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false"><path d="M1 7h11M8 3l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
export const LOCK = `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><rect x="2" y="5.5" width="8" height="5.5" rx="1" fill="none" stroke="currentColor"/><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" fill="none" stroke="currentColor"/></svg>`;
export const CHECK = `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
