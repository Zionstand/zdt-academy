// Public marketing pages: the academy home page (/), the course catalogue (/courses) and sitemap.xml.
// Dates and prices that change with the launch calendar live in LAUNCH below, so copy updates are one edit.
// Sections switch themselves on and off by date (Lagos time), so nothing stale shows after a deadline.
import { esc } from "../shared/html.js";
import { render, ngn } from "./ui.js";
import { coverArt } from "./design/components.js";
import { ARROW, trackCode } from "./design/art.js";
import { upcomingForSitemap } from "./events.js";
import { itemPath } from "./guides.js";

export { LAUNCH, TRACKS } from "./catalog.js";
import { LAUNCH, TRACKS, daysLeft } from "./catalog.js";

const mail = (subject) => `mailto:${LAUNCH.support}?subject=${encodeURIComponent(subject)}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const two = (n) => String(n).padStart(2, "0");

async function published(env, kind = "course") {
  const { results } = await env.DB.prepare("SELECT c.slug, c.title, c.summary, c.level, c.price_ngn, c.cover, c.kind, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons, (SELECT COALESCE(SUM(l.duration_min), 0) FROM lessons l WHERE l.course_id = c.id) AS minutes FROM courses c WHERE status = 'published' AND kind = ? ORDER BY position, id").bind(kind).all();
  return results;
}
const freeNow = (slug) => slug === LAUNCH.freeCourse && daysLeft(LAUNCH.freeUntil) >= 0;

// Photo slots on the home page. Empty means the dark placeholder art shows instead.
// Put licensed or own photos in public/assets/img/ and set the paths here (then run `npm run assets`).
const PHOTOS = { hero: "", course: "" };

// The four directions on the home page group the eight catalogue tracks (see TRACKS in catalog.js).
const DIRECTIONS = [
  { title: "AI and automation", line: "Work with new tools thoughtfully and effectively.", tracks: ["ai"] },
  { title: "Cloud and infrastructure", line: "Understand the systems that power digital work.", tracks: ["infra", "managed"] },
  { title: "Cybersecurity and data", line: "Build good habits for safer, smarter decisions.", tracks: ["security", "data"] },
  { title: "Digital work and transformation", line: "Make technology useful in the everyday.", tracks: ["digital", "web", "transform"] },
];

// ---------- home ----------
// Six calm sections: photo hero, one featured course, four directions, a three step path, who it is for, and a closing band.
export async function home(env, ctx) {
  const live = await published(env);
  const free = live.find((c) => c.slug === LAUNCH.freeCourse);
  const freeHref = free ? (ctx.session ? `/courses/${LAUNCH.freeCourse}` : `/signup?next=${encodeURIComponent("/courses/" + LAUNCH.freeCourse)}`) : ctx.session ? "/dashboard" : "/signup";
  const courseHref = free ? `/courses/${LAUNCH.freeCourse}` : freeHref;
  const isFree = !free || !(free.price_ngn > 0) || freeNow(LAUNCH.freeCourse);
  const lessons = free ? free.lessons : 7;
  const img = (src, cls) => `<img class="${cls}" src="${esc(src)}" alt="" decoding="async"${cls === "hx-img" ? ' fetchpriority="high"' : ' loading="lazy"'}>`;

  const hero = `<section class="hx${PHOTOS.hero ? "" : " hx--art"}" aria-labelledby="h-title">${PHOTOS.hero ? img(PHOTOS.hero, "hx-img") : `<div class="hx-art" aria-hidden="true"></div>`}<div class="wrap hx-in">
<div class="hx-copy"><p class="kick">Skills for work &middot; Zionstand Academy</p><h1 id="h-title">Make room for <em>what&rsquo;s next.</em></h1>
<p class="hx-lead">Build practical digital skills for the work you do today and the opportunities ahead.</p>
<div class="ctas"><a class="btn" href="${esc(freeHref)}">Start with a free course ${ARROW}</a><a class="btn outline" href="#directions">Explore learning tracks</a></div>
<p class="hx-micro">Short lessons &middot; Learn at your pace &middot; Start free</p></div>
<a class="hx-aside" href="${esc(courseHref)}"><small>Your first step</small><b>AI Literacy in 7 Days</b><span>${isFree ? "Free" : esc(ngn(free.price_ngn))} &middot; Beginner friendly</span></a></div>
<div class="wrap hx-base" aria-hidden="true"><span>Practical learning for real work</span><span>Zionstand Academy &middot; Nigeria and beyond</span></div></section>`;

  const feature = `<section class="sx sx--paper" id="start" aria-labelledby="start-h"><div class="wrap"><div class="sx-head" data-reveal><div><p class="kick">Start here</p><h2 id="start-h">One useful idea can change your day.</h2></div><p>Start with the free AI Literacy course. Understand what AI can and cannot do, practise useful prompts, and learn to use it safely in everyday work.</p></div>
<article class="feat" data-reveal><div class="feat-text"><p class="chips"><span>${isFree ? "Free course" : "Course"}</span><span>${lessons} lessons</span><span>Beginner friendly</span></p><h3>AI Literacy in 7 Days</h3><p>Seven short lessons to help you use AI with more confidence and better judgement, with quizzes, practice tasks and a certificate.${isFree && daysLeft(LAUNCH.freeUntil) >= 0 ? ` Free until ${esc(LAUNCH.freeUntilLabel)}.` : ""}</p><a class="btn ink" href="${esc(courseHref)}">Explore the course ${ARROW}</a></div>
<div class="feat-vis">${PHOTOS.course ? img(PHOTOS.course, "feat-img") : coverArt(free || { slug: LAUNCH.freeCourse, title: "AI Literacy in 7 Days", level: "Beginner", price_ngn: 0 })}<span class="feat-label">Learn it &middot; Try it &middot; Use it</span></div></article></div></section>`;

  const bySlug = new Set(live.map((c) => c.slug));
  const dirs = `<section class="sx sx--white" id="directions" aria-labelledby="dir-h"><div class="wrap"><div class="sx-head" data-reveal><div><p class="kick">Choose your direction</p><h2 id="dir-h">Skills that move with the world.</h2></div><p>Explore practical learning for modern work. Start with what&rsquo;s open now, and follow new tracks as they arrive.</p></div>
<ol class="dirs">${DIRECTIONS.map((d, i) => {
    const ts = TRACKS.filter((t) => d.tracks.includes(t.id));
    const open = ts.some((t) => t.courses.some((p) => p.slug && bySlug.has(p.slug)));
    return `<li data-reveal><a class="dir${open ? " is-open" : ""}" href="/courses#track-${ts[0] ? ts[0].id : "ai"}"><span class="dir-n">${two(i + 1)}</span><span class="dir-t">${esc(d.title)}</span><span class="dir-l">${esc(d.line)}</span><span class="dir-s">${open ? `Open now ${ARROW}` : "Coming soon"}</span></a></li>`;
  }).join("")}</ol><p class="dirs-more"><a class="lnk" href="/courses">See every course ${ARROW}</a></p></div></section>`;

  const path = `<section class="sx sx--stone" id="how" aria-labelledby="how-h"><div class="wrap"><div class="sx-head" data-reveal><div><p class="kick">Learning that travels with you</p><h2 id="how-h">From first step to real&#8209;world practice.</h2></div><p>Small, clear steps help turn a new idea into a skill you can carry into work.</p></div>
<ol class="path">${[["Begin with a question", "Find what matters to you", "Choose a topic connected to your goals, your work or the future you&rsquo;re building."], ["Learn in short sessions", "Make space to practise", "Move through lessons at a pace that fits your day, with activities to put ideas into use."], ["Take it with you", "Show what you&rsquo;ve learned", "Finish the course and share a certificate anyone can verify online, or add it to LinkedIn in one click."]].map(([k, h, p]) => `<li data-reveal><small>${k}</small><h3>${h}</h3><p>${p}</p></li>`).join("")}</ol></div></section>`;

  const who = `<section class="sx sx--paper" id="teams" aria-labelledby="who-h"><div class="wrap who"><div data-reveal><p class="kick">More ways to grow</p><h2 id="who-h">Built for people moving forward.</h2><p>Learn independently, get guidance from practitioners or build digital capability across your organisation.</p><a class="btn ink" href="${mail("Talk to Zionstand Academy")}">Talk to our team ${ARROW}</a></div>
<dl class="who-rows">${[["mentorship", "For learners", "Practical courses and certificates for your next step."], ["", "For career starters", "Mentorship and guided practice from people in the field."], ["community", "For communities", "Programmes that help more people build digital skills, including women in tech and young people."], ["", "For organisations", "Private training shaped around your team&rsquo;s work, with progress reports for managers."]].map(([id, k, v]) => `<div${id ? ` id="${id}"` : ""} data-reveal><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></div></section>`;

  const last = `<section class="lastcall" aria-labelledby="close-h"><div class="wrap lastcall-in"><div><small>Your next skill starts here</small><h2 id="close-h">Start learning. Keep moving.</h2><p>Try the free AI Literacy course and put one new idea to work.</p></div><a class="btn light" href="${esc(freeHref)}">Start learning free ${ARROW}</a></div></section>`;

  const ld = { "@context": "https://schema.org", "@type": "EducationalOrganization", name: "Zionstand Academy", url: "https://academy.zionstand.com/", parentOrganization: { "@type": "Organization", name: "Zionstand", url: "https://zionstand.com/" }, email: LAUNCH.support };
  const body = hero + feature + dirs + path + who + last + `<script type="application/ld+json" nonce="${ctx.n}">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
  return render({ ...ctx, bodyClass: "pg-home", title: "Zionstand Academy: practical digital skills for work", desc: "The learning and empowerment arm of Zionstand: practical courses, mentorship, events and corporate training in AI, automation, cloud, cybersecurity, data and digital transformation.", body });
}


// ---------- catalogue ----------
// Filters work without JavaScript (?price=free|paid is filtered on the server); app.js filters in place when it can.
const pubCard = (c) => `<li class="pub-li" data-price="${c.price_ngn > 0 ? "paid" : "free"}" data-reveal><a class="pub" href="/courses/${esc(c.slug)}"><span class="pub-cover">${coverArt(c)}</span><span class="pub-meta"><span class="micro">${esc(c.level)} &middot; ${plural(c.lessons, "lesson")}${c.minutes ? ` &middot; ${c.minutes} min` : ""}</span><b>${esc(c.title)}</b><span class="pub-sum">${esc(c.summary)}</span><span class="pub-price">${freeNow(c.slug) ? `Free <span class="micro">until ${esc(LAUNCH.freeUntilLabel)}</span>` : c.price_ngn ? esc(ngn(c.price_ngn)) : "Free"}</span></span></a></li>`;
const guideCard = (c) => `<li class="pub-li" data-price="${c.price_ngn > 0 ? "paid" : "free"}" data-reveal><a class="pub" href="${esc(itemPath(c))}"><span class="pub-cover cover-a4">${coverArt(c, { label: "Guide" })}</span><span class="pub-meta"><span class="micro">${esc(c.level)} &middot; Guide to download</span><b>${esc(c.title)}</b><span class="pub-sum">${esc(c.summary)}</span><span class="pub-price">${esc(ngn(c.price_ngn))}</span></span></a></li>`;
const plannedRow = (p) => `<li data-price="${p.price === "free" ? "free" : "paid"}"><span class="micro">Coming soon</span><b>${esc(p.title)}</b><span class="small muted">${esc(p.summary)}</span><span class="micro">${esc(p.level)} &middot; ${p.price === "free" ? "Free" : "Paid"}</span></li>`;

export async function courses(env, ctx, url) {
  const [live, guides] = await Promise.all([published(env), published(env, "guide")]);
  const want = ["free", "paid"].includes(url?.searchParams?.get("price")) ? url.searchParams.get("price") : "";
  const keep = (price) => !want || price === want;
  const bySlug = new Map(live.map((c) => [c.slug, c]));
  const freeCount = live.filter((c) => !(c.price_ngn > 0)).length;
  const totalN = TRACKS.reduce((n, t) => n + t.courses.length, 0);
  const sections = TRACKS.map((t, i) => {
    const pubs = t.courses.map((p) => p.slug && bySlug.get(p.slug)).filter(Boolean);
    pubs.forEach((c) => bySlug.delete(c.slug));
    const planned = t.courses.filter((p) => !(p.slug && live.some((c) => c.slug === p.slug)));
    const pubsShown = pubs.filter((c) => keep(c.price_ngn > 0 ? "paid" : "free"));
    const plannedShown = planned.filter((p) => keep(p.price === "free" ? "free" : "paid"));
    const empty = !pubsShown.length && !plannedShown.length;
    return `<section class="trk" id="track-${t.id}" aria-labelledby="trk-${t.id}"><header class="trk-head" data-reveal><span class="micro trk-code">${trackCode(t.id)}</span><h2 id="trk-${t.id}">${esc(t.title)}</h2><p>${esc(t.blurb)}</p><p class="micro trk-n"><i class="dot${pubs.length ? " is-live" : ""}"></i>${pubs.length ? `${pubs.length} open` : "Coming soon"} &middot; ${plural(t.courses.length, "course")}</p></header>
${pubsShown.length ? `<ul class="shelf">${pubsShown.map(pubCard).join("")}</ul>` : ""}${plannedShown.length ? `<ul class="planned">${plannedShown.map(plannedRow).join("")}</ul>` : ""}<p class="trk-empty muted small"${empty ? "" : " hidden"}>Nothing ${want === "free" ? "free" : "paid"} in this track yet.</p></section>`;
  });
  if (bySlug.size) {
    const more = [...bySlug.values()].filter((c) => keep(c.price_ngn > 0 ? "paid" : "free"));
    sections.push(`<section class="trk" id="track-more" aria-labelledby="trk-more"><header class="trk-head"><span class="micro trk-code">TRK-00</span><h2 id="trk-more">More courses</h2></header>${more.length ? `<ul class="shelf">${more.map(pubCard).join("")}</ul>` : ""}<p class="trk-empty muted small"${more.length ? " hidden" : ""}>Nothing ${want} here yet.</p></section>`);
  }
  if (guides.length) {
    const shown = guides.filter((c) => keep(c.price_ngn > 0 ? "paid" : "free"));
    sections.push(`<section class="trk" id="guides" aria-labelledby="trk-guides"><header class="trk-head" data-reveal><span class="micro trk-code">Guides</span><h2 id="trk-guides">Guides to download</h2><p>Practical toolkits you buy once, download and work through on your own.</p><p class="micro trk-n"><i class="dot is-live"></i>${guides.length} available</p></header>${shown.length ? `<ul class="shelf">${shown.map(guideCard).join("")}</ul>` : ""}<p class="trk-empty muted small"${shown.length ? " hidden" : ""}>Nothing ${want} here yet.</p></section>`);
  }
  const seg = [["", "All"], ["free", "Free"], ["paid", "Paid"]].map(([v, l]) => `<a href="/courses${v ? "?price=" + v : ""}" data-filter="${v || "all"}"${want === v ? ' aria-current="true"' : ""}>${l}</a>`).join("");
  const jump = TRACKS.map((t, i) => `<a href="#track-${t.id}"><span class="micro">${two(i + 1)}</span> ${esc(t.title)}</a>`).join("") + (guides.length ? `<a href="#guides"><span class="micro">${two(TRACKS.length + 1)}</span> Guides</a>` : "");
  const body = `<section class="ch ch--void cat-hero"><div class="stage-grid" aria-hidden="true"></div><div class="wrap cat-hero-in"><div><p class="micro coord"><span>The catalogue</span><span>Zionstand Academy</span></p><h1 class="t-display">Courses, <em>by track</em>.</h1><p class="lead">Free and paid courses in ${TRACKS.length} tracks that follow Zionstand's own practice, from AI and automation to infrastructure, managed IT, security, data and digital transformation.</p></div>
<dl class="cat-tele"><div><dt>Tracks</dt><dd>${two(TRACKS.length)}</dd></div><div><dt>Courses</dt><dd>${two(totalN)}</dd></div><div><dt>Open now</dt><dd>${two(live.length)}</dd></div><div><dt>Free</dt><dd>${two(freeCount)}</dd></div></dl></div></section>
<div class="filterbar" data-filterbar><div class="wrap filterbar-in"><nav class="seg" aria-label="Filter by price">${seg}</nav><nav class="jump" aria-label="Jump to a track">${jump}</nav></div></div>
<div class="ch ch--paper cat" data-catalog${want ? ` data-show="${want}" data-server-filtered` : ""}><div class="wrap">${sections.join("")}<aside class="cat-suggest" data-reveal><p class="micro">Not here yet?</p><p class="t-plate-s">Tell us what you need to learn. Demand shapes what we publish next.</p><a class="lnk" href="${mail("Course suggestion (Zionstand Academy)")}">Suggest a course ${ARROW}</a></aside></div></div>`;
  return render({ ...ctx, bodyClass: "pg-cat", title: "Courses | Zionstand Academy", desc: "Free and paid courses in AI and automation, digital infrastructure, managed IT, cybersecurity, data, websites and digital transformation from Zionstand Academy.", body });
}

export async function sitemap(env, origin) {
  const live = [...(await published(env)), ...(await published(env, "guide"))];
  const urls = ["/", "/courses", "/workshop", ...live.map(itemPath), "/events", ...(await upcomingForSitemap(env)), "/terms", "/privacy", "/refunds"];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(origin + u)}</loc></url>`).join("")}</urlset>`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
