// Markdown to HTML with raw HTML disabled and URL allow-listing.
import { Marked } from "marked";
import { esc } from "./html.js";

const SAFE_URL = /^(https?:\/\/|mailto:|\/|#)/i;
const safeUrl = (u) => (SAFE_URL.test(String(u || "").trim()) ? String(u).trim() : "");

const makeRenderer = (allowImages) => ({
  // Any raw HTML in the source is shown as text, never executed.
  html(token) {
    return esc(token.text ?? token.raw ?? "");
  },
  link({ href, title, tokens }) {
    const u = safeUrl(href);
    const text = this.parser.parseInline(tokens);
    if (!u) return text;
    const ext = /^https?:\/\//i.test(u) ? ` target="_blank" rel="noopener noreferrer"` : "";
    return `<a href="${esc(u)}"${title ? ` title="${esc(title)}"` : ""}${ext}>${text}</a>`;
  },
  image({ href, title, text }) {
    const u = safeUrl(href);
    if (!u || !allowImages) return esc(text || u || "");
    return `<img src="${esc(u)}" alt="${esc(text || "")}"${title ? ` title="${esc(title)}"` : ""} loading="lazy">`;
  },
});

const md = new Marked({ gfm: true, breaks: false, renderer: makeRenderer(true) });
const mdNoImg = new Marked({ gfm: true, breaks: false, renderer: makeRenderer(false) });

export function renderMarkdown(src, { allowImages = true } = {}) {
  return (allowImages ? md : mdNoImg).parse(String(src || ""), { async: false });
}

export function readingMinutes(src) {
  const words = String(src || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}
