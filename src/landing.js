// Public marketing pages: the academy home page (/), the course catalogue (/courses) and sitemap.xml.
// Dates and prices that change with the launch calendar live in LAUNCH below, so copy updates are one edit.
// Sections switch themselves on and off by date (Lagos time), so nothing stale shows after a deadline.
import { esc } from "../shared/html.js";
import { render, ngn } from "./ui.js";
import { coverArt, workbench, mark, sectionHead, arrowLink, dateBlock } from "./design/components.js";
import { ARROW, trackCode, guillocheFrame, seal, mentorshipDiagram, capabilityDiagram } from "./design/art.js";
import { upcomingForSitemap } from "./events.js";

export { LAUNCH, TRACKS } from "./catalog.js";
import { LAUNCH, TRACKS, daysLeft } from "./catalog.js";

const mail = (subject) => `mailto:${LAUNCH.support}?subject=${encodeURIComponent(subject)}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const two = (n) => String(n).padStart(2, "0");

async function published(env) {
  const { results } = await env.DB.prepare("SELECT c.slug, c.title, c.summary, c.level, c.price_ngn, c.cover, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons, (SELECT COALESCE(SUM(l.duration_min), 0) FROM lessons l WHERE l.course_id = c.id) AS minutes FROM courses c WHERE status = 'published' ORDER BY position, id").all();
  return results;
}
async function upcomingEvents(env, limit = 4) {
  const now = new Date().toISOString().slice(0, 19) + "Z";
  const { results } = await env.DB.prepare("SELECT slug, title, type, starts_at, ends_at, location, price_ngn FROM events WHERE status = 'published' AND ends_at >= ? ORDER BY starts_at LIMIT ?").bind(now, limit).all().catch(() => ({ results: [] }));
  return results;
}
const freeNow = (slug) => slug === LAUNCH.freeCourse && daysLeft(LAUNCH.freeUntil) >= 0;

const FAQ = (f) => [
  ["What is Zionstand Academy?", "The learning and empowerment arm of Zionstand, a digital transformation and managed technology company in Lagos. We teach what we do for clients: digital infrastructure, managed IT, automation, AI and transformation, through courses, mentorship, live events, community programmes and corporate training."],
  ["Who is it for?", "Working professionals, job seekers and graduates, business owners, and organisations training their teams. Our community programmes also serve women in tech and children and young people."],
  ["Is there anything free?", `Yes. AI Literacy in 7 Days is free${daysLeft(LAUNCH.freeUntil) >= 0 ? ` until ${LAUNCH.freeUntilLabel}` : ""}, and many of our webinars and workshops are free to attend. Create a free account to start.`],
  ["Do I need a laptop?", "Not for most courses. Lessons have a short video and the full text, and work on a phone, so you can read instead of watching when data is tight."],
  ["Do I get a certificate?", "Yes. Finish a course, pass its quizzes and send in the practice tasks, and you get a certificate with a number anyone can check online. One button adds it to your LinkedIn profile."],
  ["How do I pay for a paid course?", "Securely through Paystack, by card, bank transfer or USSD. Access opens as soon as the payment is confirmed, and you get a receipt by email."],
  [`What is the founding price for ${f.title}?`, `${ngn(f.price)} instead of ${ngn(f.listPrice)} for everyone who enrols by ${f.closesLabel}. The founding cohort starts on ${f.opensLabel}.`],
  ["How do I join the mentorship programme?", `Email <a href="${mail("Mentorship (Zionstand Academy)")}">${LAUNCH.support}</a> with a few lines about where you are and where you want to go. We are opening mentorship in small groups first.`],
  ["Can I partner with you, sponsor a programme or volunteer?", `Yes. We work with companies, schools, communities and individuals on community programmes and events. <a href="${mail("Partnership (Zionstand Academy)")}">Tell us what you have in mind</a>.`],
  ["Can I get a refund?", `Yes, within the terms of our <a href="/refunds">refund policy</a>.`],
];

// ---------- home ----------
export async function home(env, ctx) {
  const [live, events] = await Promise.all([published(env), upcomingEvents(env)]);
  const f = LAUNCH.founding, w = LAUNCH.workshop;
  const free = live.find((c) => c.slug === LAUNCH.freeCourse);
  const fc = live.find((c) => c.slug === f.slug);
  const foundingOpen = daysLeft(f.priceCloses) >= 0;
  const wsOn = daysLeft(w.date) >= 0;
  const freeHref = free ? (ctx.session ? `/courses/${LAUNCH.freeCourse}` : `/signup?next=${encodeURIComponent("/courses/" + LAUNCH.freeCourse)}`) : ctx.session ? "/dashboard" : "/signup";
  const openN = TRACKS.reduce((n, t) => n + t.courses.filter((p) => p.slug && live.some((c) => c.slug === p.slug)).length, 0);
  const totalN = TRACKS.reduce((n, t) => n + t.courses.length, 0);

  // 01 Hero stage: monumental type, the live STAND workbench, and the manifesto strip.
  const hero = `<section class="ch ch--void stage" aria-labelledby="h-title"><div class="stage-grid" aria-hidden="true"></div><div class="wrap stage-in">
<div class="stage-copy"><p class="micro coord"><span>Zionstand Academy</span><span>06&deg;31&prime; N &middot; 03&deg;23&prime; E</span><span>Lagos &middot; Online</span></p>
<h1 id="h-title" class="t-hero">Learn, grow and <em>lead</em> in a digital&nbsp;world.</h1>
<p class="lead">The learning and empowerment arm of Zionstand. Courses, mentorship, live events and corporate training in digital infrastructure, managed IT, automation, AI and transformation, taught from real client work.</p>
<div class="ctas"><a class="btn mag" href="${esc(freeHref)}">Start free ${ARROW}</a><a class="btn ghost" href="#programmes">Explore the academy</a></div>
<p class="proof micro"><span>${two(TRACKS.length)} learning tracks</span><span>Taught from client work</span><span>Certificates anyone can verify</span></p></div>
<div class="stage-bench">${workbench({ id: "hb", title: "Workbench / STAND-01", generic: "Write an email to my boss about the report.", genericOut: "Dear Sir, I hope this email finds you well. I am writing to inform you about the report&hellip;", stand: `${mark("S", "Report is 2 days late.")} ${mark("T", "Ask for Friday.")} ${mark("A", "My manager.")} ${mark("N", "Short, own it.")} ${mark("D", "4 lines.")}`, standOut: "Hi Kemi, the Q4 report will be late because the sales figures arrived on Tuesday. Can I send it by Friday at noon? I will share a summary tomorrow so you are not waiting blind." })}</div></div>
<div class="wrap"><ol class="manifesto" id="programmes" aria-label="What the academy does">${[["#tracks", "Courses", `Free and paid courses in ${TRACKS.length} tracks, with certificates.`], ["#mentorship", "Mentorship", "Practitioners guiding careers and founders."], ["#events", "Live events", "Workshops, webinars and conferences."], ["#community", "Project M5000", "Programmes that open doors to technology."], ["#teams", "Corporate", "Capability building for whole organisations."]].map(([h, t, p], i) => `<li data-reveal><a href="${h}"><span class="micro">${two(i + 1)}</span><b>${t}</b><span>${p}</span></a></li>`).join("")}</ol></div></section>`;

  // 02 Open now: one dominant plate and two stacked telemetry plates.
  const flag = `<article class="plate plate--flag glow" data-reveal><div class="plate-cover">${coverArt(free || { slug: LAUNCH.freeCourse, title: "AI Literacy in 7 Days", level: "Beginner", price_ngn: 0 })}</div><div class="plate-body"><p class="micro"><span class="tag tag--live">Open now</span> Free course &middot; TRK-01</p><h3 class="t-plate">AI Literacy in 7 Days</h3><p>Seven short lessons on using AI safely and well at work and at home, with quizzes, practice tasks and a certificate.</p><dl class="telemetry"><div><dt>Lessons</dt><dd>${free ? two(free.lessons) : "07"}</dd></div><div><dt>Each</dt><dd>~10 min</dd></div><div><dt>Tuition</dt><dd>${freeNow(LAUNCH.freeCourse) ? "Free" : free && free.price_ngn ? esc(ngn(free.price_ngn)) : "Free"}</dd></div></dl>${freeNow(LAUNCH.freeCourse) ? `<p class="micro note">Free until ${esc(LAUNCH.freeUntilLabel)}</p>` : ""}<a class="btn" href="${esc(freeHref)}">${free ? "Start free" : "Create a free account"} ${ARROW}</a></div></article>`;
  const wsPlate = wsOn ? `<article class="plate plate--tele" data-reveal><p class="micro"><span class="tag tag--live">Live</span> Free workshop &middot; Zoom</p><h3 class="t-plate-s">Get real work done with AI: the STAND method</h3><p class="mono small">${esc(w.label)}</p><div class="count"><b>${two(daysLeft(w.date))}</b><span class="micro">${daysLeft(w.date) === 0 ? "Today" : "Days to go"}</span></div><a class="lnk" href="${esc(w.url)}">Save my free seat ${ARROW}</a></article>` : "";
  const fdays = daysLeft(f.priceCloses);
  const foPlate = foundingOpen ? `<article class="plate plate--brass" data-reveal><p class="micro brass">Founding cohort &middot; 40% off</p><h3 class="t-plate-s">${esc(f.title)}</h3><p class="mono small">Starts ${esc(f.opensLabel)}</p><div class="count"><b><s>${esc(ngn(f.listPrice))}</s> ${esc(ngn(f.price))}</b><span class="micro">${fdays === 0 ? "Last day" : `${two(fdays)} days at this price`}</span></div><a class="lnk" href="${fc ? `/courses/${esc(f.slug)}` : "https://zionstand.com/academy/?src=academy-founding#waitlist"}">${fc ? `Enrol for ${esc(ngn(fc.price_ngn))}` : "Reserve my place"} ${ARROW}</a></article>` : "";
  const openNow = `<section class="ch ch--paper" id="featured" aria-labelledby="open-h"><div class="wrap">${sectionHead({ index: "02", kicker: "Open now", title: "Start <em>here</em>.", id: "open-h", lead: "Three ways in this season, each with a date on it." })}<div class="bento${wsPlate || foPlate ? "" : " bento--solo"}">${flag}${wsPlate || foPlate ? `<div class="bento-side">${wsPlate}${foPlate}</div>` : ""}</div></div></section>`;

  // 03 Curriculum ledger: the 8 tracks as an academic index; each row opens to show its courses.
  const bySlug = new Map(live.map((c) => [c.slug, c]));
  const ledger = `<section class="ch ch--plate" id="tracks" aria-labelledby="tracks-h"><div class="wrap">${sectionHead({ index: "03", kicker: "Curriculum", title: "What we teach is <em>what we do</em>.", id: "tracks-h", lead: "Our tracks follow Zionstand's own practice areas, so every lesson comes from technology we build, run and support for clients.", aside: `<p class="micro">${two(TRACKS.length)} tracks &middot; ${two(totalN)} courses &middot; ${two(openN)} open now</p>${arrowLink("/courses", "Full catalogue")}` })}
<ol class="ledger">${TRACKS.map((t, i) => {
    const liveN = t.courses.filter((p) => p.slug && bySlug.has(p.slug)).length;
    const first = t.courses.find((p) => p.slug && bySlug.has(p.slug));
    const coverSrc = first ? bySlug.get(first.slug) : { slug: t.courses[0].slug || t.id, title: t.courses[0].title, level: t.courses[0].level, price_ngn: t.courses[0].price === "free" ? 0 : 1 };
    return `<li data-reveal><details class="lrow"${i === 0 ? " open" : ""}><summary><span class="lrow-n micro">${two(i + 1)}</span><span class="lrow-t">${esc(t.title)}</span><span class="lrow-b">${esc(t.blurb)}</span><span class="lrow-s micro"><i class="dot${liveN ? " is-live" : ""}"></i>${liveN ? `${liveN} open` : "In development"} &middot; ${plural(t.courses.length, "course")}</span><span class="lrow-x" aria-hidden="true"></span></summary>
<div class="lrow-body"><div class="lrow-cover">${coverArt({ ...coverSrc, slug: coverSrc.slug || t.id }, { label: trackCode(t.id) })}</div><ul class="lrow-list">${t.courses.map((p) => { const c = p.slug && bySlug.get(p.slug); return `<li>${c ? `<a href="/courses/${esc(c.slug)}">` : "<div>"}<span class="micro">${esc(p.level)}</span><b>${esc(p.title)}</b><span class="micro ${c ? "is-live" : ""}">${c ? (c.price_ngn ? esc(ngn(c.price_ngn)) : "Free") + " &middot; open" : `${p.price === "free" ? "Free" : "Paid"} &middot; in development`}</span>${c ? `</a>` : "</div>"}</li>`; }).join("")}</ul>${arrowLink(`/courses#track-${t.id}`, `Open ${trackCode(t.id)} in the catalogue`)}</div></details></li>`;
  }).join("")}<li data-reveal><a class="lrow lrow--suggest" href="${mail("Course suggestion (Zionstand Academy)")}"><span class="lrow-n micro">+</span><span class="lrow-t">Suggest a course</span><span class="lrow-b">Tell us what you need to learn. Demand shapes what we publish next.</span><span class="lrow-s micro">Email us</span><span class="lrow-x lrow-x--go" aria-hidden="true">${ARROW}</span></a></li></ol></div></section>`;

  // 04 Credentials: the certificate specimen with seal and guilloche, and how a course works.
  const cred = `<section class="ch ch--void" id="linkedin" aria-labelledby="cred-h"><div class="wrap spread">
<div class="spread-copy">${sectionHead({ index: "04", kicker: "Credentials", title: "Certificates that <em>travel</em>.", id: "cred-h", lead: "Finish a course, pass its quizzes and send in the practice tasks. Your certificate has a number anyone can check, and one button adds it to LinkedIn with the course, issuer, date and number already filled in." })}
<ol class="steps">${[["Create a free account", "Name, email and a password. That is all."], ["Learn in short lessons", "Watch or read on your phone, at your own pace."], ["Practise on real work", "Each module ends with a quick quiz and a task from your own job."], ["Earn your certificate", "Verified online, printable, and one click to LinkedIn."]].map(([h, p], i) => `<li data-reveal><span class="micro">${two(i + 1)}</span><b>${h}</b><span>${p}</span></li>`).join("")}</ol>
<a class="btn" href="${esc(freeHref)}">Start a free course ${ARROW}</a></div>
<div class="cert-stage" data-reveal><div class="cert tilt"><div class="cert-sheen" aria-hidden="true"></div>${guillocheFrame()}<div class="cert-in"><p class="micro cert-k">Zionstand Academy &middot; Certificate of completion</p><p class="cert-s">This certifies that</p><p class="cert-name">Your name</p><p class="cert-s">has successfully completed</p><p class="cert-course">AI Literacy in 7 Days</p><div class="cert-foot"><div><span class="micro">Certificate ID</span><span class="mono">ZA-XXXXXXXXXX</span></div>${seal(92)}<div><span class="micro">Verify at</span><span class="mono">academy.zionstand.com</span></div></div></div><p class="cert-spec micro" aria-hidden="true">Specimen</p></div><p class="cert-li"><span class="btn li sm" aria-hidden="true">Add to LinkedIn profile</span><span class="micro">Recruiters click through to a public page that confirms it is genuine.</span></p></div></div></section>`;

  // 05 Mentorship: a full split spread with the model diagram.
  const mentorship = `<section class="ch ch--paper" id="mentorship" aria-labelledby="men-h"><div class="wrap spread spread--rev"><div class="spread-art" data-reveal>${mentorshipDiagram()}</div>
<div class="spread-copy">${sectionHead({ index: "05", kicker: "Mentorship", title: "Learn from people who <em>do the work</em>.", id: "men-h", lead: "Courses teach skills. Mentors help you use them: choosing a path, building a portfolio, preparing for interviews, growing a business or leading a digital project. Our mentors are practitioners from Zionstand and our wider network." })}
<dl class="defs">${[["One to one", "Sessions for career changers and graduates."], ["Circles", "Small group mentoring on a shared goal."], ["Clinics", "Founder and SME clinics on technology decisions."]].map(([k, v]) => `<div data-reveal><dt class="micro">${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
<p class="muted small">We are opening mentorship in small groups first.</p><div class="ctas"><a class="btn ink" href="${mail("Mentorship: I want a mentor (Zionstand Academy)")}">I want a mentor ${ARROW}</a><a class="lnk" href="${mail("Mentorship: I want to mentor (Zionstand Academy)")}">I want to mentor ${ARROW}</a></div></div></div></section>`;

  // 06 Live events: timeline rows from the events calendar (plus the workshop while it is open).
  const rows = [];
  if (wsOn) rows.push(`<li data-reveal><a class="tl" href="${esc(w.url)}">${dateBlock("2027-01-16T10:00:00Z")}<span class="tl-main"><span class="micro"><i class="dot is-live"></i>Workshop &middot; Free</span><b>Get real work done with AI: the STAND method</b><span class="mono small">11:00 to 12:30 WAT &middot; Online (Zoom)</span></span><span class="tl-go">${ARROW}</span></a></li>`);
  for (const e of events) rows.push(`<li data-reveal><a class="tl" href="/events/${esc(e.slug)}">${dateBlock(e.starts_at)}<span class="tl-main"><span class="micro">${esc((EVENT_LABEL[e.type] || "Event"))} &middot; ${e.price_ngn > 0 ? esc(ngn(e.price_ngn)) : "Free"}</span><b>${esc(e.title)}</b><span class="mono small">${esc(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(e.starts_at)))} WAT &middot; ${esc(e.location)}</span></span><span class="tl-go">${ARROW}</span></a></li>`);
  if (rows.length < 3) rows.push(...[["Webinars", "Regular free sessions on one practical topic: cloud basics, cyber hygiene, automation, AI at work, digital careers."], ["Conferences and bootcamps", "Larger gatherings and intensive bootcamps with partners, for professionals, students and business owners."]].slice(0, 3 - rows.length).map(([h, p]) => `<li data-reveal><div class="tl tl--fmt"><span class="dblock dblock--fmt"><span class="micro">Format</span></span><span class="tl-main"><b>${h}</b><span class="small muted">${p}</span></span></div></li>`));
  const eventsSec = `<section class="ch ch--stone" id="events" aria-labelledby="ev-h"><div class="wrap">${sectionHead({ index: "06", kicker: "Live trainings and events", title: "Workshops, webinars and <em>conferences</em>.", id: "ev-h", lead: "Live sessions that make new technology practical, free or low cost, online and in person. All times West Africa Time.", aside: `${arrowLink("/events", "Events calendar")}<a class="lnk" href="${mail("Host an event with us (Zionstand Academy)")}">Host an event with us ${ARROW}</a>` })}<ol class="timeline">${rows.join("")}</ol></div></section>`;

  // 07 Community and Project M5000: a monumental figure and the programmes.
  const community = `<section class="ch ch--plate" id="community" aria-labelledby="com-h"><div class="wrap m5"><div class="m5-fig" data-reveal><p class="micro">Project M5000</p><p class="m5-num" aria-hidden="true">5,000</p><p class="m5-cap">people to train and mentor in digital skills, AI and business growth. A goal Zionstand set in 2025.</p></div>
<div>${sectionHead({ index: "07", kicker: "Community programmes", title: "Opening doors <em>to technology</em>.", id: "com-h", lead: "Programmes for people who are often left out of technology, run with schools, communities and sponsors." })}<ol class="rows">${[["Women in tech", "Skills, mentoring and confidence for women starting or growing a career in technology."], ["Children and young people", "Digital literacy, safe internet use and first steps in coding and AI for schools and youth groups."], ["Graduates and job seekers", "Job-ready digital skills, portfolios and mentoring to move from learning to earning."], ["Small business owners", "Practical digital and AI tools to find customers, sell online and run a tighter business."]].map(([h, p], i) => `<li data-reveal><span class="micro">${two(i + 1)}</span><b>${h}</b><span>${p}</span></li>`).join("")}</ol><a class="btn ink" href="${mail("Community programme partnership (Zionstand Academy)")}">Partner, sponsor or volunteer ${ARROW}</a></div></div></section>`;

  const TESTIMONIALS = []; // add real, permissioned quotes here; the section stays hidden while the list is empty
  const quotes = TESTIMONIALS.length ? `<section class="ch ch--paper"><div class="wrap">${sectionHead({ kicker: "Learners", title: "What learners <em>say</em>." })}<div class="quotes">${TESTIMONIALS.map((t) => `<figure class="quote" data-reveal><blockquote>${esc(t.quote)}</blockquote><figcaption class="micro">${esc(t.name)}, ${esc(t.role)}</figcaption></figure>`).join("")}</div></div></section>` : "";

  // 08 Corporate: capability progression diagram.
  const teams = `<section class="ch ch--void" id="teams" aria-labelledby="corp-h"><div class="wrap spread"><div class="spread-copy">${sectionHead({ index: "08", kicker: "For organisations", title: "Corporate training and <em>capability</em> building.", id: "corp-h", lead: "Private programmes for your staff, built around your tools, policies and goals, delivered live or online, with progress reports for managers." })}
<ol class="rows rows--dark">${["AI adoption and safe use, from literacy to team use cases", "Automation and digital operations", "Cloud, infrastructure and cyber hygiene for every team", "Digital workplace skills: Microsoft 365 and Google Workspace", "Digital transformation and DevOps for leaders"].map((t, i) => `<li data-reveal><span class="micro">${two(i + 1)}</span><b>${t}</b></li>`).join("")}</ol>
<div class="ctas"><a class="btn" href="${mail("Corporate training enquiry (Zionstand Academy)")}">Tell us about your team ${ARROW}</a><a class="btn ghost" href="https://zionstand.com/contact/?src=academy-teams">Contact form</a></div><p class="micro dim">We reply within one business day.</p></div><div class="spread-art" data-reveal>${capabilityDiagram()}</div></div></section>`;

  const faq = `<section class="ch ch--paper" id="faq" aria-labelledby="faq-h"><div class="wrap faq"><div class="faq-head">${sectionHead({ index: "09", kicker: "Questions", title: "Frequently <em>asked</em>.", id: "faq-h" })}<p class="muted">Something else? Email <a href="mailto:${LAUNCH.support}">${LAUNCH.support}</a>.</p></div><div class="faq-list">${FAQ(f).map(([q, a]) => `<details class="qa"><summary>${esc(q)}<span class="qa-x" aria-hidden="true"></span></summary><div class="qa-a"><p>${a}</p></div></details>`).join("")}</div></div></section>`;

  const final = `<section class="ch ch--void close" aria-labelledby="close-h"><div class="wrap"><p class="micro">Zionstand Academy</p><h2 id="close-h" class="t-close">Start where <em>you are</em>.</h2><div class="close-row"><p class="lead">Take a free course, join an event, find a mentor or bring us in to train your team.</p><div class="ctas"><a class="btn mag" href="${esc(freeHref)}">Create a free account ${ARROW}</a><a class="btn ghost" href="#teams">Train my team</a></div></div></div></section>`;

  const ld = { "@context": "https://schema.org", "@type": "EducationalOrganization", name: "Zionstand Academy", url: "https://academy.zionstand.com/", parentOrganization: { "@type": "Organization", name: "Zionstand", url: "https://zionstand.com/" }, email: LAUNCH.support };
  const body = hero + openNow + ledger + cred + mentorship + eventsSec + community + quotes + teams + faq + final + `<script type="application/ld+json" nonce="${ctx.n}">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
  return render({ ...ctx, bodyClass: "pg-home", title: "Zionstand Academy: courses, mentorship and training in digital technology", desc: "The learning and empowerment arm of Zionstand: courses, mentorship, events, community programmes and corporate training in digital infrastructure, managed IT, automation, AI and digital transformation.", body });
}

const EVENT_LABEL = { webinar: "Webinar", workshop: "Workshop", training: "Training", conference: "Conference", mentorship: "Mentorship", community: "Community", cohort: "Cohort session" };

// ---------- catalogue ----------
// Filters work without JavaScript (?price=free|paid is filtered on the server); app.js filters in place when it can.
const pubCard = (c) => `<li class="pub-li" data-price="${c.price_ngn > 0 ? "paid" : "free"}" data-reveal><a class="pub" href="/courses/${esc(c.slug)}"><span class="pub-cover">${coverArt(c)}</span><span class="pub-meta"><span class="micro">${esc(c.level)} &middot; ${plural(c.lessons, "lesson")}${c.minutes ? ` &middot; ${c.minutes} min` : ""}</span><b>${esc(c.title)}</b><span class="pub-sum">${esc(c.summary)}</span><span class="pub-price">${freeNow(c.slug) ? `Free <span class="micro">until ${esc(LAUNCH.freeUntilLabel)}</span>` : c.price_ngn ? esc(ngn(c.price_ngn)) : "Free"}</span></span></a></li>`;
const plannedRow = (p) => `<li data-price="${p.price === "free" ? "free" : "paid"}"><span class="micro">In development</span><b>${esc(p.title)}</b><span class="small muted">${esc(p.summary)}</span><span class="micro">${esc(p.level)} &middot; ${p.price === "free" ? "Free" : "Paid"}</span></li>`;

export async function courses(env, ctx, url) {
  const live = await published(env);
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
    return `<section class="trk" id="track-${t.id}" aria-labelledby="trk-${t.id}"><header class="trk-head" data-reveal><span class="micro trk-code">${trackCode(t.id)}</span><h2 id="trk-${t.id}">${esc(t.title)}</h2><p>${esc(t.blurb)}</p><p class="micro trk-n"><i class="dot${pubs.length ? " is-live" : ""}"></i>${pubs.length ? `${pubs.length} open` : "In development"} &middot; ${plural(t.courses.length, "course")}</p></header>
${pubsShown.length ? `<ul class="shelf">${pubsShown.map(pubCard).join("")}</ul>` : ""}${plannedShown.length ? `<ul class="planned">${plannedShown.map(plannedRow).join("")}</ul>` : ""}<p class="trk-empty muted small"${empty ? "" : " hidden"}>Nothing ${want === "free" ? "free" : "paid"} in this track yet.</p></section>`;
  });
  if (bySlug.size) {
    const more = [...bySlug.values()].filter((c) => keep(c.price_ngn > 0 ? "paid" : "free"));
    sections.push(`<section class="trk" id="track-more" aria-labelledby="trk-more"><header class="trk-head"><span class="micro trk-code">TRK-00</span><h2 id="trk-more">More courses</h2></header>${more.length ? `<ul class="shelf">${more.map(pubCard).join("")}</ul>` : ""}<p class="trk-empty muted small"${more.length ? " hidden" : ""}>Nothing ${want} here yet.</p></section>`);
  }
  const seg = [["", "All"], ["free", "Free"], ["paid", "Paid"]].map(([v, l]) => `<a href="/courses${v ? "?price=" + v : ""}" data-filter="${v || "all"}"${want === v ? ' aria-current="true"' : ""}>${l}</a>`).join("");
  const jump = TRACKS.map((t, i) => `<a href="#track-${t.id}"><span class="micro">${two(i + 1)}</span> ${esc(t.title)}</a>`).join("");
  const body = `<section class="ch ch--void cat-hero"><div class="stage-grid" aria-hidden="true"></div><div class="wrap cat-hero-in"><div><p class="micro coord"><span>The catalogue</span><span>Zionstand Academy</span></p><h1 class="t-display">Courses, <em>by track</em>.</h1><p class="lead">Free and paid courses in ${TRACKS.length} tracks that follow Zionstand's own practice, from AI and automation to infrastructure, managed IT, security, data and digital transformation.</p></div>
<dl class="cat-tele"><div><dt>Tracks</dt><dd>${two(TRACKS.length)}</dd></div><div><dt>Courses</dt><dd>${two(totalN)}</dd></div><div><dt>Open now</dt><dd>${two(live.length)}</dd></div><div><dt>Free</dt><dd>${two(freeCount)}</dd></div></dl></div></section>
<div class="filterbar" data-filterbar><div class="wrap filterbar-in"><nav class="seg" aria-label="Filter by price">${seg}</nav><nav class="jump" aria-label="Jump to a track">${jump}</nav></div></div>
<div class="ch ch--paper cat" data-catalog${want ? ` data-show="${want}" data-server-filtered` : ""}><div class="wrap">${sections.join("")}<aside class="cat-suggest" data-reveal><p class="micro">Not here yet?</p><p class="t-plate-s">Tell us what you need to learn. Demand shapes what we publish next.</p><a class="lnk" href="${mail("Course suggestion (Zionstand Academy)")}">Suggest a course ${ARROW}</a></aside></div></div>`;
  return render({ ...ctx, bodyClass: "pg-cat", title: "Courses | Zionstand Academy", desc: "Free and paid courses in AI and automation, digital infrastructure, managed IT, cybersecurity, data, websites and digital transformation from Zionstand Academy.", body });
}

export async function sitemap(env, origin) {
  const live = await published(env);
  const urls = ["/", "/courses", "/workshop", ...live.map((c) => `/courses/${c.slug}`), "/events", ...(await upcomingForSitemap(env)), "/terms", "/privacy", "/refunds"];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(origin + u)}</loc></url>`).join("")}</urlset>`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
