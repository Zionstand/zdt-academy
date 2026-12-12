// Public marketing pages: the academy home page (/), the course catalogue (/courses) and sitemap.xml.
// Dates and prices that change with the launch calendar live in LAUNCH below, so copy updates are one edit.
// Sections switch themselves on and off by date (Lagos time), so nothing stale shows after a deadline.
import { esc } from "../shared/html.js";
import { render, ngn } from "./ui.js";
import { upcomingForSitemap } from "./events.js";

export const LAUNCH = {
  freeCourse: "ai-literacy-in-7-days",
  founding: {
    slug: "ai-for-everyday-work",
    title: "AI for Everyday Work",
    listPrice: 25000,
    price: 15000,
    priceCloses: "2027-01-31", // last day of the founding price (inclusive, Lagos time)
    opensLabel: "Monday 1 February 2027",
    closesLabel: "Sunday 31 January",
  },
  workshop: {
    date: "2027-01-16", // hidden after this day
    label: "Saturday 16 January 2027, 11:00 to 12:30 WAT",
    url: "/workshop?src=academy",
  },
  support: "info@zionstand.com",
};

// Learning tracks follow what Zionstand does for clients. Each course slug belongs to one track.
// A published course shows as a live card; a planned one shows as "In development" until it is published in Admin.
export const TRACKS = [
  { id: "ai", title: "AI and automation", blurb: "Use AI and automation safely and productively, from first prompts to working team use cases.",
    courses: [
      { price: "free", slug: "ai-literacy-in-7-days", title: "AI Literacy in 7 Days", level: "Beginner", summary: "A free 7 day introduction to AI and how to use it safely at work and at home." },
      { price: "paid", slug: "ai-for-everyday-work", title: "AI for Everyday Work", level: "Beginner", summary: "Use AI to write, research, summarise and decide faster at work, with clear rules on what to trust." },
      { price: "paid", slug: "practical-ai-skills", title: "Practical AI Skills", level: "Intermediate", summary: "Advanced prompting, custom assistants, and AI for documents, images and video." },
      { price: "paid", slug: "automation-essentials", title: "Automation Essentials", level: "Intermediate", summary: "Connect your tools and remove repetitive tasks with Make, Zapier and Google Sheets." },
    ] },
  { id: "infra", title: "Digital infrastructure and cloud", blurb: "How modern businesses run on cloud, networks, domains, email and secure systems, and how to look after them.",
    courses: [
      { price: "paid", slug: "", title: "Cloud and infrastructure fundamentals", level: "Beginner", summary: "Cloud services, hosting, domains, DNS and email explained for people who run or support a business." },
      { price: "paid", slug: "", title: "Networks and connectivity essentials", level: "Intermediate", summary: "Office networks, Wi-Fi, internet links, VPNs and the basics of keeping them reliable." },
    ] },
  { id: "managed", title: "Managed IT and business systems", blurb: "Keep a business's technology running: support, monitoring, renewals, devices and the tools teams depend on.",
    courses: [
      { price: "paid", slug: "", title: "Running IT for a small business", level: "Intermediate", summary: "Devices, accounts, licences, backups, monitoring and support, without an IT department." },
      { price: "paid", slug: "", title: "Microsoft 365 and Google Workspace admin", level: "Intermediate", summary: "Set up users, shared drives, security and email for a team." },
    ] },
  { id: "digital", title: "Digital skills and operations", blurb: "The everyday digital skills every job now expects, and the operations that keep digital work flowing.",
    courses: [
      { price: "paid", slug: "digital-skills-for-the-modern-worker", title: "Digital Skills for the Modern Worker", level: "Beginner", summary: "Cloud documents, remote collaboration, video meetings, digital presentations and online safety." },
      { price: "paid", slug: "grow-your-business-with-ai", title: "Grow Your Business with AI", level: "Beginner", summary: "Find customers, sell online and serve customers faster with AI and simple digital tools." },
    ] },
  { id: "security", title: "Cybersecurity and IT governance", blurb: "Protect people, data and systems, and meet obligations such as the Nigeria Data Protection Act.",
    courses: [
      { price: "free", slug: "", title: "Cyber hygiene for every team", level: "Beginner", summary: "Passwords, phishing, backups and safe data handling, in plain language." },
      { price: "paid", slug: "", title: "Data protection and NDPA compliance", level: "Intermediate", summary: "What the NDPA asks of organisations, and the policies, records and habits that meet it." },
    ] },
  { id: "data", title: "Data and analytics", blurb: "Turn business data into decisions, from spreadsheets to dashboards.",
    courses: [
      { price: "free", slug: "", title: "Spreadsheets for business", level: "Beginner", summary: "Excel and Google Sheets skills that save hours: formulas, tables, charts and clean data." },
      { price: "paid", slug: "", title: "Dashboards and reporting", level: "Intermediate", summary: "Build reports and dashboards your managers will actually use." },
    ] },
  { id: "web", title: "Websites and online presence", blurb: "Get a business found and trusted online: websites, domains, search and social.",
    courses: [
      { price: "free", slug: "", title: "Get your business online", level: "Beginner", summary: "Domains, a simple website, Google Business Profile and professional email, step by step." },
      { price: "paid", slug: "", title: "Build a website with SiteStand", level: "Beginner", summary: "Plan, build and launch a business website with Zionstand's AI website builder." },
    ] },
  { id: "transform", title: "Digital transformation and architecture", blurb: "Lead change: strategy, architecture, DevOps and the people side of transformation, from Zionstand's consulting practice.",
    courses: [
      { price: "paid", slug: "digital-transformation-foundations", title: "Digital Transformation Foundations", level: "Beginner", summary: "What transformation really means, and how people, culture, process and technology fit together." },
      { price: "paid", slug: "", title: "DevOps and delivery foundations", level: "Intermediate", summary: "CI/CD, infrastructure as code and the team practices behind faster, safer delivery." },
    ] },
];

const PILLARS = [
  ["Courses and learning tracks", "Free and paid video and text courses across our learning tracks, with quizzes, practice on real work, certificates and badges.", "#tracks"],
  ["Mentorship", "Guidance from practitioners for people starting or growing a career in technology, one to one and in small groups.", "#mentorship"],
  ["Live trainings and events", "Workshops, webinars and conferences, online and in person, that make new technology practical.", "#events"],
  ["Community programmes", "Programmes for women in tech, children and young people, graduates and small business owners.", "#community"],
  ["Corporate training", "Private programmes that build digital and AI capability across your organisation.", "#teams"],
];

const lagosToday = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10); // WAT is UTC+1 all year
const daysLeft = (iso) => Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(lagosToday() + "T00:00:00Z")) / 864e5);
const mail = (subject) => `mailto:${LAUNCH.support}?subject=${encodeURIComponent(subject)}`;

async function published(env) {
  const { results } = await env.DB.prepare("SELECT c.slug, c.title, c.summary, c.level, c.price_ngn, c.cover, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons FROM courses c WHERE status = 'published' ORDER BY position, id").all();
  return results;
}

const liveCard = (c) => `<a class="card lcard" href="/courses/${esc(c.slug)}"><div class="row"><span class="pill ${c.price_ngn ? "paid" : "free"}">${c.price_ngn ? "Paid" : "Free"}</span><span class="pill">${esc(c.level)}</span></div><h3>${esc(c.title)}</h3><p class="muted">${esc(c.summary)}</p><div class="row sb lfoot"><span class="small muted">${c.lessons} lesson${c.lessons === 1 ? "" : "s"}</span><span class="price">${ngn(c.price_ngn)}</span></div></a>`;
const soonCard = (p) => `<div class="card lcard soon"><div class="row"><span class="pill ${p.price === "free" ? "free" : "paid"}">${p.price === "free" ? "Free" : "Paid"}</span><span class="pill">${esc(p.level)}</span><span class="pill">Coming soon</span></div><h3>${esc(p.title)}</h3><p class="muted">${esc(p.summary)}</p></div>`;

// Every track with its courses. Published courses that are not in any track are listed under "More courses".
function trackSections(live, { compact = false } = {}) {
  const bySlug = new Map(live.map((c) => [c.slug, c]));
  const out = TRACKS.map((t) => {
    const cards = t.courses.map((p) => { const c = p.slug && bySlug.get(p.slug); if (c) bySlug.delete(p.slug); return c ? liveCard(c) : soonCard(p); });
    const liveN = t.courses.filter((p) => p.slug && live.some((c) => c.slug === p.slug)).length;
    return `<div class="ltrack" id="track-${t.id}"><div class="ltrack-head"><h3>${esc(t.title)}</h3><p class="muted">${esc(t.blurb)}</p>${compact ? `<p class="small muted" style="margin-top:6px">${t.courses.length} course${t.courses.length === 1 ? "" : "s"}${liveN ? `, ${liveN} open now` : ", in development"}</p>` : ""}</div>${compact ? "" : `<div class="grid g2 lgrid">${cards.join("")}</div>`}</div>`;
  });
  if (!compact && bySlug.size) out.push(`<div class="ltrack"><div class="ltrack-head"><h3>More courses</h3></div><div class="grid g2 lgrid">${[...bySlug.values()].map(liveCard).join("")}</div></div>`);
  return out.join("");
}

const FAQ = (f) => [
  ["What is Zionstand Academy?", "The learning and empowerment arm of Zionstand, a digital transformation and managed technology company in Lagos. We teach what we do for clients: digital infrastructure, managed IT, automation, AI and transformation, through courses, mentorship, live events, community programmes and corporate training."],
  ["Who is it for?", "Working professionals, job seekers and graduates, business owners, and organisations training their teams. Our community programmes also serve women in tech and children and young people."],
  ["Is there anything free?", "Yes. AI Literacy in 7 Days is free, and many of our webinars and workshops are free to attend. Create a free account to start."],
  ["Do I need a laptop?", "Not for most courses. Lessons have a short video and the full text, and work on a phone, so you can read instead of watching when data is tight."],
  ["Do I get a certificate?", "Yes. Finish a course, pass its quizzes and send in the practice tasks, and you get a certificate with a number anyone can check online. One button adds it to your LinkedIn profile."],
  ["How do I pay for a paid course?", "Securely through Paystack, by card, bank transfer or USSD. Access opens as soon as the payment is confirmed, and you get a receipt by email."],
  [`What is the founding price for ${f.title}?`, `${ngn(f.price)} instead of ${ngn(f.listPrice)} for everyone who enrols by ${f.closesLabel}. The founding cohort starts on ${f.opensLabel}.`],
  ["How do I join the mentorship programme?", `Email <a href="${mail("Mentorship (Zionstand Academy)")}">${LAUNCH.support}</a> with a few lines about where you are and where you want to go. We are opening mentorship in small groups first.`],
  ["Can I partner with you, sponsor a programme or volunteer?", `Yes. We work with companies, schools, communities and individuals on community programmes and events. <a href="${mail("Partnership (Zionstand Academy)")}">Tell us what you have in mind</a>.`],
  ["Can I get a refund?", `Yes, within the terms of our <a href="/refunds">refund policy</a>.`],
];

export async function home(env, ctx) {
  const live = await published(env);
  const f = LAUNCH.founding, w = LAUNCH.workshop;
  const free = live.find((c) => c.slug === LAUNCH.freeCourse);
  const fc = live.find((c) => c.slug === f.slug);
  const foundingOpen = daysLeft(f.priceCloses) >= 0;
  const workshopOn = daysLeft(w.date) >= 0;
  const freeHref = free ? (ctx.session ? `/courses/${LAUNCH.freeCourse}` : `/signup?next=${encodeURIComponent("/courses/" + LAUNCH.freeCourse)}`) : ctx.session ? "/dashboard" : "/signup";

  // Featured offers: dated, so each one disappears after its deadline.
  const featured = [
    `<div class="card lfeat"><span class="pill free">Free course</span><h3>AI Literacy in 7 Days</h3><p class="muted">Seven 10 minute lessons on using AI safely and well, with quizzes and a certificate.</p><a class="btn sm" href="${esc(freeHref)}">${free ? "Start free" : "Create a free account"}</a>${free ? "" : `<p class="small muted" style="margin-top:8px">Opening soon.</p>`}</div>`,
    workshopOn ? `<div class="card lfeat"><span class="pill">Free live workshop</span><h3>Get real work done with AI</h3><p class="muted">${esc(w.label)}, online on Zoom. 90 practical minutes.</p><a class="btn sm" href="${esc(w.url)}">Save my free seat</a></div>` : "",
    foundingOpen ? `<div class="card lfeat"><span class="pill paid">Founding cohort, 40% off</span><h3>${esc(f.title)}</h3><p class="muted">Starts ${esc(f.opensLabel)}. <s>${ngn(f.listPrice)}</s> <b>${ngn(f.price)}</b> until ${esc(f.closesLabel)}${daysLeft(f.priceCloses) <= 14 ? ` (${daysLeft(f.priceCloses) === 0 ? "last day" : daysLeft(f.priceCloses) + " day" + (daysLeft(f.priceCloses) === 1 ? "" : "s") + " left"})` : ""}.</p><a class="btn sm" href="${fc ? `/courses/${esc(f.slug)}` : "https://zionstand.com/academy/?src=academy-founding#waitlist"}">${fc ? `Enrol for ${ngn(fc.price_ngn)}` : "Reserve my place"}</a></div>` : "",
  ].filter(Boolean);

  const hero = `<section class="hero lhero"><div class="wrap lhero-grid"><div><span class="eyebrow" style="color:var(--red-hi)">Zionstand Academy</span><h1>Learn, grow and lead in a digital world.</h1><p>The learning and empowerment arm of Zionstand. Courses, mentorship, live events, community programmes and corporate training in digital infrastructure, managed IT, automation, AI and digital transformation, taught from real client work.</p><div class="row" style="margin-top:26px;gap:12px"><a class="btn" href="#programmes">Explore the academy</a><a class="btn ghost" href="${esc(freeHref)}">Start free</a></div></div>
<div class="lhero-card"><span class="mono" style="color:var(--red-hi)">Happening now</span>${featured.length ? `<ul class="lnow">${[`<li><a href="#featured"><b>Free course</b> AI Literacy in 7 Days</a></li>`, workshopOn ? `<li><a href="#featured"><b>Free workshop</b> Sat 16 Jan, online</a></li>` : "", foundingOpen ? `<li><a href="#featured"><b>Founding cohort</b> AI for Everyday Work, from 1 Feb</a></li>` : ""].join("")}</ul>` : ""}<p class="small" style="color:#8c92a6;margin-top:6px">${TRACKS.length} learning tracks, mentorship and community programmes, built on Zionstand's work with organisations on four continents.</p></div></div></section>`;

  const pillars = `<section class="section" id="programmes"><div class="wrap"><span class="eyebrow">What the academy does</span><h2 style="margin:10px 0 8px">More than courses</h2><p class="muted" style="max-width:62ch;margin-bottom:26px">We help people and organisations build the skills a digital economy needs, and we open doors for those who are often left out of technology.</p><div class="grid g5 lpillars">${PILLARS.map(([h, p, href], i) => `<a class="card" href="${href}"><span class="lnum">${i + 1}</span><h3>${h}</h3><p class="muted">${p}</p></a>`).join("")}</div></div></section>`;

  const feat = featured.length ? `<section class="section alt" id="featured"><div class="wrap"><span class="eyebrow">Open now</span><h2 style="margin:10px 0 22px">Start here</h2><div class="grid g3">${featured.join("")}</div></div></section>` : "";

  const tracks = `<section class="section" id="tracks"><div class="wrap"><div class="row sb" style="align-items:end;margin-bottom:8px"><div><span class="eyebrow">Learning tracks</span><h2 style="margin-top:10px">What we teach is what we do</h2></div><a href="/courses" class="small">All courses &rarr;</a></div><p class="muted" style="max-width:64ch;margin-bottom:24px">Our tracks follow Zionstand's own practice areas, so every lesson comes from technology we build, run and support for clients.</p><div class="grid g3 ltracks">${TRACKS.map((t) => { const n = t.courses.filter((p) => p.slug && live.some((c) => c.slug === p.slug)).length; return `<a class="card" href="/courses#track-${t.id}"><h3>${esc(t.title)}</h3><p class="muted" style="flex:1">${esc(t.blurb)}</p><p class="small" style="margin-top:12px;color:var(--red)">${t.courses.length} course${t.courses.length === 1 ? "" : "s"}${n ? `, ${n} open now` : ", coming soon"} &middot; ${t.courses.some((p) => p.price === "free") ? "free and paid" : "paid"} &rarr;</p></a>`; }).join("")}<a class="card lsuggest" href="${mail("Course suggestion (Zionstand Academy)")}"><h3>Suggest a course</h3><p class="muted" style="flex:1">Tell us what you need to learn. Demand shapes what we publish next.</p><p class="small" style="margin-top:12px;color:var(--red)">Email us &rarr;</p></a></div></div></section>`;

  const how = `<section class="section alt" id="how"><div class="wrap"><span class="eyebrow">How courses work</span><h2 style="margin:10px 0 26px">Learn it, try it, prove it</h2><div class="grid g4 lsteps">${[["1", "Create a free account", "Name, email and a password. That is all."], ["2", "Learn in short lessons", "Watch or read on your phone, at your own pace."], ["3", "Practise on real work", "Each module ends with a quick quiz and a task from your own job."], ["4", "Earn your certificate", "Finish the course and add your certificate to LinkedIn in one click."]].map(([n, h, p]) => `<div class="card"><span class="lnum">${n}</span><h3>${h}</h3><p class="muted">${p}</p></div>`).join("")}</div></div></section>`;

  const linkedin = `<section class="section" id="linkedin"><div class="wrap split" style="align-items:center"><div><span class="eyebrow">Certificates that travel</span><h2 style="margin:10px 0 14px">Put your certificate on LinkedIn in one click</h2><p class="muted" style="max-width:56ch">Every Zionstand Academy course you finish, in any track, comes with a certificate. Press <b>Add to LinkedIn profile</b> and LinkedIn opens with the course, the issuer, the date and your certificate number already filled in. Confirm, and it sits in the Licenses and certifications part of your profile.</p><ul class="muted" style="padding-left:1.2em;margin:16px 0 22px;max-width:56ch"><li>Recruiters and employers click through to a public page that confirms it is genuine.</li><li>Share a post about it with your network from the same page.</li><li>Print it or save it as a PDF for your CV.</li></ul><a class="btn" href="${esc(freeHref)}">Start a free course</a></div><div class="card" style="text-align:center;padding:clamp(22px,4vw,40px);border:2px solid var(--ink);box-shadow:0 0 0 6px var(--red)"><span class="eyebrow">Zionstand Academy</span><p class="muted" style="margin-top:16px">This certifies that</p><h3 style="font-size:1.6rem;margin:6px 0">Your name</h3><p class="muted">has successfully completed</p><p style="font-weight:600;margin:6px 0 18px">Your course</p><span class="btn li" aria-hidden="true">Add to LinkedIn profile</span><p class="small muted" style="margin-top:12px">Every certificate has a number anyone can check.</p></div></div></section>`;

  const mentorship = `<section class="section dark" id="mentorship"><div class="wrap split"><div><span class="eyebrow" style="color:var(--red-hi)">Mentorship</span><h2 style="margin:10px 0 14px">Learn from people who do the work</h2><p style="color:#c3c7d4">Courses teach skills. Mentors help you use them: choosing a path, building a portfolio, preparing for interviews, growing a business or leading a digital project. Our mentors are practitioners from Zionstand and our wider network.</p><ul class="ticks lticks-dark" style="margin-top:16px"><li>Small group mentoring circles</li><li>One to one sessions for career changers and graduates</li><li>Founder and SME clinics on technology decisions</li></ul></div><div class="card" style="color:var(--text)"><h3>Join or become a mentor</h3><p class="muted" style="margin:8px 0 16px">We are opening mentorship in small groups first. Tell us where you are and where you want to go, or how you would like to give back.</p><div class="row"><a class="btn" href="${mail("Mentorship: I want a mentor (Zionstand Academy)")}">I want a mentor</a><a class="btn sec" href="${mail("Mentorship: I want to mentor (Zionstand Academy)")}">I want to mentor</a></div></div></div></section>`;

  const events = `<section class="section" id="events"><div class="wrap"><span class="eyebrow">Live trainings and events</span><h2 style="margin:10px 0 8px">Workshops, webinars and conferences</h2><p class="muted" style="max-width:64ch;margin-bottom:24px">Live sessions that make new technology practical, free or low cost, online and in person.</p><div class="grid g3">${workshopOn ? `<div class="card lfeat"><span class="pill paid">Next event</span><h3>Get real work done with AI: the STAND method</h3><p class="muted">${esc(w.label)}. Free, online on Zoom.</p><a class="btn sm" href="${esc(w.url)}">Save my free seat</a></div>` : ""}<div class="card"><h3>Webinars</h3><p class="muted">Regular free sessions on one practical topic: cloud basics, cyber hygiene, automation, AI at work, digital careers.</p></div><div class="card"><h3>Conferences and bootcamps</h3><p class="muted">Larger gatherings and intensive bootcamps with partners, for professionals, students and business owners.</p></div></div><p style="margin-top:20px"><a class="btn sec" href="https://zionstand.com/academy/?src=academy-events#waitlist">Get event updates</a> <a class="btn sec" href="${mail("Host an event with us (Zionstand Academy)")}">Host an event with us</a></p></div></section>`;

  const community = `<section class="section alt" id="community"><div class="wrap"><span class="eyebrow">Community programmes</span><h2 style="margin:10px 0 8px">Opening doors to technology</h2><p class="muted" style="max-width:64ch;margin-bottom:24px">Programmes for people who are often left out of technology, run with schools, communities and sponsors. They are part of Project M5000, which Zionstand started in 2025 to train and mentor 5,000 people in digital skills, AI and business growth.</p><div class="grid g4">${[["Women in tech", "Skills, mentoring and confidence for women starting or growing a career in technology."], ["Children and young people", "Digital literacy, safe internet use and first steps in coding and AI for schools and youth groups."], ["Graduates and job seekers", "Job-ready digital skills, portfolios and mentoring to move from learning to earning."], ["Small business owners", "Practical digital and AI tools to find customers, sell online and run a tighter business."]].map(([h, p]) => `<div class="card"><h3>${h}</h3><p class="muted">${p}</p></div>`).join("")}</div><p style="margin-top:20px"><a class="btn" href="${mail("Community programme partnership (Zionstand Academy)")}">Partner, sponsor or volunteer</a></p></div></section>`;

  const TESTIMONIALS = []; // add real, permissioned quotes here; the section stays hidden while the list is empty
  const quotes = TESTIMONIALS.length ? `<section class="section"><div class="wrap"><span class="eyebrow">Learners</span><h2 style="margin:10px 0 22px">What learners say</h2><div class="grid g3">${TESTIMONIALS.map((t) => `<figure class="card"><blockquote>${esc(t.quote)}</blockquote><figcaption class="small muted" style="margin-top:12px">${esc(t.name)}, ${esc(t.role)}</figcaption></figure>`).join("")}</div></div></section>` : "";

  const teams = `<section class="section dark" id="teams"><div class="wrap split"><div><span class="eyebrow" style="color:var(--red-hi)">For organisations</span><h2 style="margin:10px 0 14px">Corporate training and capability building</h2><p style="color:#c3c7d4">Private programmes for your staff, built around your tools, policies and goals, and delivered live or online with progress reports for managers.</p><ul class="ticks lticks-dark" style="margin-top:16px"><li>AI adoption and safe use, from literacy to team use cases</li><li>Automation and digital operations</li><li>Cloud, infrastructure and cyber hygiene for every team</li><li>Digital workplace skills and Microsoft 365 or Google Workspace</li><li>Digital transformation and DevOps for leaders</li></ul></div><div class="card" style="color:var(--text)"><h3>Tell us about your team</h3><p class="muted" style="margin:8px 0 16px">Share your team size, what you want them to be able to do, and your timeline. We reply within one business day.</p><div class="row"><a class="btn" href="${mail("Corporate training enquiry (Zionstand Academy)")}">Email us</a><a class="btn sec" href="https://zionstand.com/contact/?src=academy-teams">Contact form</a></div></div></div></section>`;

  const faq = `<section class="section" id="faq"><div class="wrap" style="max-width:820px"><span class="eyebrow">Questions</span><h2 style="margin:10px 0 22px">Frequently asked</h2>${FAQ(f).map(([q, a]) => `<details class="lfaq"><summary>${esc(q)}</summary><p class="muted">${a}</p></details>`).join("")}<p class="muted" style="margin-top:22px">Something else? Email <a href="mailto:${LAUNCH.support}">${LAUNCH.support}</a>.</p></div></section>`;

  const final = `<section class="section alt"><div class="wrap" style="text-align:center"><h2>Start where you are.</h2><p class="muted" style="margin:10px auto 22px;max-width:52ch">Take a free course, join an event, find a mentor or bring us in to train your team.</p><div class="row" style="justify-content:center"><a class="btn" href="${esc(freeHref)}">Create a free account</a><a class="btn sec" href="#teams">Train my team</a></div></div></section>`;

  const ld = { "@context": "https://schema.org", "@type": "EducationalOrganization", name: "Zionstand Academy", url: "https://academy.zionstand.com/", parentOrganization: { "@type": "Organization", name: "Zionstand", url: "https://zionstand.com/" }, email: LAUNCH.support };
  const body = hero + pillars + feat + tracks + how + linkedin + mentorship + events + community + quotes + teams + faq + final + `<script type="application/ld+json" nonce="${ctx.n}">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
  return render({ ...ctx, title: "Zionstand Academy: courses, mentorship and training in digital technology", desc: "The learning and empowerment arm of Zionstand: courses, mentorship, events, community programmes and corporate training in digital infrastructure, managed IT, automation, AI and digital transformation.", body });
}

export async function courses(env, ctx) {
  const live = await published(env);
  const body = `<section class="hero"><div class="wrap"><span class="eyebrow" style="color:var(--red-hi)">Courses</span><h1>Courses by track</h1><p>Free and paid courses in ${TRACKS.length} tracks that follow Zionstand's own practice, from AI and automation to infrastructure, managed IT, security, data and digital transformation.</p><p class="small" style="margin-top:10px"><span class="pill free">Free</span> open to everyone with an account &nbsp; <span class="pill paid">Paid</span> one-off payment, lifetime access</p></div></section><section class="section"><div class="wrap">${trackSections(live)}</div></section>`;
  return render({ ...ctx, title: "Courses | Zionstand Academy", desc: "Free and paid courses in AI and automation, digital infrastructure, managed IT, cybersecurity, data, websites and digital transformation from Zionstand Academy.", body });
}

export async function sitemap(env, origin) {
  const live = await published(env);
  const urls = ["/", "/courses", "/workshop", ...live.map((c) => `/courses/${c.slug}`), "/events", ...(await upcomingForSitemap(env)), "/terms", "/privacy", "/refunds"];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(origin + u)}</loc></url>`).join("")}</urlset>`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
