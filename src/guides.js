// Paid guides: a downloadable file (usually a PDF) sold on its own page at /guides/<slug>. Not a course.
// A guide is a row in courses with kind = 'guide' (migration 0015), so checkout, refunds, access and files are shared.
import { esc, redirect } from "../shared/html.js";
import { renderMarkdown } from "../shared/markdown.js";
import { render, csrf, ngn } from "./ui.js";
import { payCta, payEnabled, payFormHosts } from "./pay.js";
import { enrolled, notFound } from "./student.js";
import { fileUrl, humanSize, storageReady } from "./files.js";
import { siteUrl } from "./mail.js";
import { coverArt } from "./design/components.js";
import { ARROW, CHECK } from "./design/art.js";

export const itemPath = (c) => `/${c.kind === "guide" ? "guides" : "courses"}/${c.slug}`;

// The files a buyer gets. "Anyone with the link" files on a guide are free samples and do not count.
const PAID_FILE = "kind = 'download' AND lesson_id IS NULL AND visibility = 'enrolled'";
// Never take money for a guide that has nothing to download yet.
export const guideReady = async (env, id) => storageReady(env) && !!(await env.DB.prepare(`SELECT 1 FROM files WHERE course_id = ? AND ${PAID_FILE}`).bind(id).first());

export async function guidePage(env, ctx, slug) {
  const c = await env.DB.prepare("SELECT * FROM courses WHERE slug = ?").bind(slug).first();
  const staff = ctx.session && ctx.session.user.role !== "student";
  if (!c || (c.status !== "published" && !staff)) return notFound(ctx);
  if (c.kind !== "guide") return redirect(itemPath(c));
  const has = await enrolled(env, ctx.session, c.id);
  const { results: files } = storageReady(env) ? await env.DB.prepare("SELECT * FROM files WHERE course_id = ? AND lesson_id IS NULL AND kind = 'download' ORDER BY position, id").bind(c.id).all() : { results: [] };
  const mine = files.filter((f) => f.visibility === "enrolled"), samples = files.filter((f) => f.visibility === "public");
  const paid = c.price_ngn > 0, next = encodeURIComponent(itemPath(c));
  const format = (f) => (String(f.name).match(/\.([a-z0-9]{1,5})$/i) || [])[1]?.toUpperCase() || "File";
  const get = (f, cls) => `<a class="${cls}" href="${fileUrl(f)}" download>Download ${esc(f.title || (mine.length > 1 ? f.name : `the ${format(f)}`))} <small>${humanSize(f.size)}</small></a>`;
  let cta;
  if (has && mine.length) cta = `<p class="micro">Your copy</p>${mine.map((f) => get(f, "btn block")).join("")}<p class="small muted">Keep this page. You can download it again from My learning at any time.</p>`;
  else if (!mine.length) cta = `${paid ? `<p class="price">${ngn(c.price_ngn)}</p>` : ""}<p><b>Available soon</b></p><p class="small muted">The download is being prepared. Please check back shortly.</p>`;
  else if (paid) cta = payCta(env, ctx, c);
  else if (!ctx.session) cta = `<p class="rail-price">Free</p><a class="btn block" href="/signup?next=${next}">Sign up to download, free</a><p class="rail-x small muted">Already have an account? <a href="/login?next=${next}">Log in</a></p>`;
  else cta = `<p class="rail-price">Free</p><form method="post" action="/courses/${esc(c.slug)}/enroll">${csrf(ctx.session)}<button class="btn block" type="submit">Get the guide, free</button></form>`;
  const trust = [...(!has && paid && payEnabled(env) ? ["Secure checkout by Paystack", "Card, bank transfer or USSD"] : []), "Download as soon as you have access", "Read it on your phone or computer"];
  const facts = [["Format", mine[0] ? format(mine[0]) : "PDF"], ["Level", c.level || "All levels"], ["Price", paid ? ngn(c.price_ngn) : "Free"], ["Delivery", "Instant download"], ["Access", "Does not expire"]];
  const sample = samples.length ? `<section class="dlbox" aria-label="Free sample"><h2>Free sample</h2><p>${samples.map((f) => `<a class="btn sec sm" href="${fileUrl(f)}" download>${esc(f.title || f.name)}</a>`).join(" ")}</p></section>` : "";
  const heroCta = !has && mine.length ? `<div class="cd-hero-cta"><a class="btn" href="#get">Get the guide ${ARROW}</a><span class="micro">${paid ? `${ngn(c.price_ngn)}, one payment` : "Free"}</span></div>` : "";
  const body = `<section class="ch ch--void cd-hero"><div class="stage-grid" aria-hidden="true"></div><div class="wrap cd-hero-in"><div class="cd-copy"><p class="micro crumbs"><a href="/courses">Catalogue</a><span>/</span><a href="/courses#guides">Guides</a>${c.status !== "published" ? `<span class="tag tag--draft">Draft, staff only</span>` : ""}</p><h1 class="t-display">${esc(c.title)}</h1><p class="lead">${esc(c.summary)}</p>${heroCta}</div><div class="cd-cover cover-a4" data-reveal>${coverArt(c, { label: "Guide" })}</div></div>
<div class="wrap"><dl class="tele-strip">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></div></section>
<div class="ch ch--paper cd"><div class="wrap cd-grid"><div class="cd-main">${c.description_md ? `<section aria-labelledby="about-h"><p class="micro cd-k">About this guide</p><h2 id="about-h" class="vh">About this guide</h2><div class="prose">${renderMarkdown(c.description_md)}</div></section>` : ""}${sample}</div>
<aside class="rail" id="get" aria-label="Get the guide"><div class="rail-in">${cta}<ul class="trust">${trust.map((x) => `<li>${CHECK}<span>${x}</span></li>`).join("")}</ul>${paid && !has ? `<p class="rail-legal">Once you download the guide we cannot refund it, unless the file is faulty or not as described. Read our <a href="/refunds">refund policy</a> and <a href="/terms">terms</a>.</p>` : ""}</div></aside></div></div>`;
  const og = { title: c.title, desc: c.summary, url: `${siteUrl(env)}${itemPath(c)}`, ...(c.cover ? { image: c.cover.startsWith("/") ? siteUrl(env) + c.cover : c.cover } : {}) };
  return render({ ...ctx, bodyClass: "pg-course", title: `${c.title} | Zionstand Academy`, desc: c.summary, og, body, robots: c.status === "published" ? "" : "noindex", formHosts: payFormHosts(env) });
}
