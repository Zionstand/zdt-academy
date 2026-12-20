// Website photos: one registry, one <picture> helper, so every image ships as AVIF + WebP with srcset,
// explicit width and height (no layout shift), real alt text, and lazy loading unless it is above the fold.
// Files: public/assets/img/<name>-<width>.(avif|webp), built from masters by scripts/build-images.py
// (widths and ratios in scripts/images.json must match `w` and `ratio` below). Then run `npm run assets`.
// These are illustrative, AI-generated scenes, not photos of real learners, staff or events: keep alt text and
// captions descriptive and never present them as testimonials or as people from the academy.
import { esc } from "../../shared/html.js";
import { ASSET_V } from "./asset-version.js";

export const IMAGES = {
  "academy-hero-evening-workspace": { w: [640, 1024, 1536], ratio: [16, 9], alt: "A laptop, an open notebook, a phone and a cup of tea on a desk by a window, with city lights at dusk" },
  "track-ai-automation-desk": { w: [480, 800, 1280], ratio: [4, 3], alt: "A laptop and a phone on a wooden desk, both showing an AI chat conversation" },
  "track-cloud-infrastructure-server-rack": { w: [480, 800, 1280], ratio: [4, 3], alt: "Close-up of a server rack with neatly bundled network cables and green status lights" },
  "track-cybersecurity-data-phone-sign-in": { w: [480, 800, 1200], ratio: [75, 56], alt: "A hand holding a phone with a sign-in lock screen, in front of a laptop showing charts" },
  "track-digital-work-shop-counter": { w: [480, 800, 1280], ratio: [4, 3], alt: "A tablet showing a sales chart on the counter of a fabric shop, next to a card terminal and a receipt book" },
  "community-training-room": { w: [480, 800, 1200], ratio: [75, 56], alt: "Adults with laptops at tables in a bright training room, facing a presentation screen" },
  "workshop-online-session-desk": { w: [640, 1024, 1536], ratio: [16, 9], alt: "A laptop on a home desk showing an online video session, next to a notebook, a pen and a red mug" },
  "events-hall-red-screen": { w: [640, 1024, 1536], ratio: [16, 9], alt: "An empty event hall with rows of chairs facing a lectern and a large red screen" },
  "account-notebook-flat-lay": { w: [400, 700, 1024], ratio: [4, 5], alt: "An open notebook with a red pen, a phone, a laptop and a cup of coffee on a pale desk" },
};

// Social share card (1200x630), used when a page sets no og.image of its own.
export const OG_DEFAULT = `/assets/img/og-default.jpg?v=${ASSET_V}`;

// Which photo stands for each catalogue track (TRACKS ids in catalog.js), grouped like the home page directions.
export const TRACK_IMAGE = { ai: "track-ai-automation-desk", infra: "track-cloud-infrastructure-server-rack", managed: "track-cloud-infrastructure-server-rack", security: "track-cybersecurity-data-phone-sign-in", data: "track-cybersecurity-data-phone-sign-in", digital: "track-digital-work-shop-counter", web: "track-digital-work-shop-counter", transform: "track-digital-work-shop-counter" };

const url = (name, w, ext) => `/assets/img/${name}-${w}.${ext}?v=${ASSET_V}`;

// picture("name", { cls, sizes, eager, alt, mid }) -> <picture> markup.
//   sizes: the CSS width the image renders at, so the browser picks the smallest file that is sharp enough.
//   eager: true only for the image that is the page's largest above-the-fold paint (gets fetchpriority=high).
//   alt:   "" for purely decorative use (behind text that already says it all); defaults to the registry alt.
export function picture(name, { cls = "", sizes = "100vw", eager = false, alt } = {}) {
  if (!Object.hasOwn(IMAGES, name)) return "";
  const im = IMAGES[name];
  const set = (ext) => im.w.map((w) => `${url(name, w, ext)} ${w}w`).join(", ");
  const fallback = im.w[Math.min(1, im.w.length - 1)];
  const width = im.w[im.w.length - 1], height = Math.round((width * im.ratio[1]) / im.ratio[0]);
  const a = alt === undefined ? im.alt : alt;
  return `<picture${cls ? ` class="${esc(cls)}"` : ""}><source type="image/avif" srcset="${set("avif")}" sizes="${esc(sizes)}"><source type="image/webp" srcset="${set("webp")}" sizes="${esc(sizes)}">`
    + `<img src="${url(name, fallback, "webp")}" alt="${esc(a)}" width="${width}" height="${height}" decoding="async"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}></picture>`;
}
