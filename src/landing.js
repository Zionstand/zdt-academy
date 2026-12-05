// Public marketing pages: the academy home page (/), the course catalogue (/courses) and sitemap.xml.
// Dates and prices that change with the launch calendar live in LAUNCH below, so copy updates are one edit.
// Sections switch themselves on and off by date (Lagos time), so nothing stale shows after a deadline.
import { esc } from "../../../shared/html.js";
import { render, ngn } from "./ui.js";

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
    url: "https://zionstand.com/workshop/?src=academy",
  },
  support: "info@zionstand.com",
};

// Courses we show as "coming" until they are published in Admin. A published course replaces its card here.
const PLANNED = [
  { slug: "ai-literacy-in-7-days", title: "AI Literacy in 7 Days", level: "Beginner", summary: "A free 7 day introduction: what AI is, what it can and cannot do, and how to use it safely at work and at home.", tag: "Free" },
  { slug: "ai-for-everyday-work", title: "AI for Everyday Work", level: "Beginner", summary: "Use AI to write, research, summarise and decide faster at work, with clear rules on what to trust.", tag: "Founding cohort" },
  { slug: "digital-skills-for-the-modern-worker", title: "Digital Skills for the Modern Worker", level: "Beginner", summary: "Email, documents, video calls, shared drives and online safety: the everyday digital skills every job now expects.", tag: "Coming next" },
  { slug: "automation-essentials", title: "Automation Essentials", level: "Intermediate", summary: "Connect your tools and remove repetitive tasks, from simple triggers to full workflows.", tag: "Coming" },
];

const lagosToday = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10); // WAT is UTC+1 all year
const daysLeft = (iso) => Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(lagosToday() + "T00:00:00Z")) / 864e5);

async function published(env) {
  const { results } = await env.DB.prepare("SELECT c.slug, c.title, c.summary, c.level, c.price_ngn, c.cover, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons FROM courses c WHERE status = 'published' ORDER BY position, id").all();
  return results;
}

function courseCards(live, { planned = true } = {}) {
  const bySlug = new Map(live.map((c) => [c.slug, c]));
  const cards = [];
  const liveCard = (c) => `<a class="card lcard" href="/courses/${esc(c.slug)}"><div class="row"><span class="pill ${c.price_ngn ? "paid" : "free"}">${c.price_ngn ? "Paid" : "Free"}</span><span class="pill">${esc(c.level)}</span></div><h3>${esc(c.title)}</h3><p class="muted">${esc(c.summary)}</p><div class="row sb lfoot"><span class="small muted">${c.lessons} lesson${c.lessons === 1 ? "" : "s"}</span><span class="price">${ngn(c.price_ngn)}</span></div></a>`;
  for (const p of planned ? PLANNED : []) {
    const c = bySlug.get(p.slug);
    if (c) { cards.push(liveCard(c)); bySlug.delete(p.slug); }
    else cards.push(`<div class="card lcard soon"><div class="row"><span class="pill">${esc(p.tag)}</span><span class="pill">${esc(p.level)}</span></div><h3>${esc(p.title)}</h3><p class="muted">${esc(p.summary)}</p><div class="row sb lfoot"><span class="small muted">Opening soon</span></div></div>`);
  }
  for (const c of bySlug.values()) cards.push(liveCard(c));
  return `<div class="grid g2 lgrid">${cards.join("")}</div>`;
}

const STAND = [
  ["S", "Situation", "Who you are and what is going on."],
  ["T", "Task", "Exactly what you want done."],
  ["A", "Audience", "Who will read or use the result."],
  ["N", "Needs", "The facts, rules, tone and limits."],
  ["D", "Deliverable", "The format and length you want back."],
];

const FAQ = (f) => [
  ["Is AI Literacy in 7 Days really free?", "Yes. Create a free account and every lesson, quiz and the certificate are free. No card is needed."],
  ["Do I need a laptop?", "No. Every lesson works on a phone. Each lesson has a short video and the full text, so you can read instead of watching when data is tight."],
  ["How long does each lesson take?", "About 10 to 15 minutes. All lessons open when you enrol, and we suggest one a day. We send a short reminder when your next lesson is waiting, and you can switch reminders off."],
  ["Do I get a certificate?", "Yes. Finish the lessons, pass the short quizzes and send in the practice tasks, and you get a certificate with a number anyone can check online. You also collect badges as you go."],
  ["How do I pay for a paid course?", "Securely through Paystack, by card, bank transfer or USSD. Access opens as soon as the payment is confirmed, and you get a receipt by email."],
  [`What is the founding price for ${f.title}?`, `${ngn(f.price)} instead of ${ngn(f.listPrice)} for everyone who enrols by ${f.closesLabel}. The founding cohort starts on ${f.opensLabel}.`],
  ["Does my access expire?", "No. Once you are in a course, you keep access to it."],
  ["Can I get a refund?", `Yes, within the terms of our <a href="/refunds">refund policy</a>.`],
  ["Can you train my team?", `Yes. We run private cohorts and workshops on AI and digital skills for organisations. <a href="#teams">Tell us what your team needs</a>.`],
];

export async function home(env, ctx) {
  const live = await published(env);
  const f = LAUNCH.founding, w = LAUNCH.workshop;
  const free = live.find((c) => c.slug === LAUNCH.freeCourse);
  const fc = live.find((c) => c.slug === f.slug);
  const foundingOpen = daysLeft(f.priceCloses) >= 0;
  const workshopOn = daysLeft(w.date) >= 0;
  const signupFree = `/signup?next=${encodeURIComponent("/courses/" + LAUNCH.freeCourse)}`;
  const freeHref = free ? `/courses/${LAUNCH.freeCourse}` : ctx.session ? "/dashboard" : "/signup";
  const freeCta = free ? (ctx.session ? "Start the free course" : "Start free in 2 minutes") : ctx.session ? "Go to My learning" : "Create your free account";
  const freeHrefFinal = free && !ctx.session ? signupFree : freeHref;

  const hero = `<section class="hero lhero"><div class="wrap lhero-grid"><div><span class="eyebrow" style="color:var(--red-hi)">Zionstand Academy</span><h1>Get real work done with AI.</h1><p>Short, practical courses for Nigerian professionals on AI and digital skills. Learn on your phone in 10 minutes a day, practise on your own work, and earn a certificate you can share.</p><div class="row" style="margin-top:26px;gap:12px"><a class="btn" href="${esc(freeHrefFinal)}">${freeCta}</a><a class="btn ghost" href="#courses">See the courses</a></div>${free ? "" : `<p class="small" style="color:#aab0c2;margin-top:12px">AI Literacy in 7 Days opens soon. Create your free account now so you are ready on day one.</p>`}</div>
<div class="lhero-card" aria-hidden="true"><div class="chat you">Write an email to my manager about the late report.</div><div class="chat ai dim">I hope this email finds you well. I wanted to touch base regarding...</div><div class="chat you"><b>S</b> I lead finance ops. <b>T</b> Ask for the Q3 report. <b>A</b> A senior manager. <b>N</b> Firm, polite, due Friday. <b>D</b> Under 100 words.</div><div class="chat ai">Subject: Q3 report needed by Friday 5pm. Hi Mrs Okafor, could you send the Q3 report by Friday...</div><span class="mono" style="color:var(--red-hi)">Same tool. Better prompt.</span></div></div></section>`;

  const strip = `<section class="lstrip"><div class="wrap row sb"><span><b>10 min</b> lessons</span><span><b>Phone</b> friendly</span><span><b>Video</b> and text</span><span><b>Certificate</b> and badges</span><span><b>Naira</b> pricing</span></div></section>`;

  const freeSec = `<section class="section"><div class="wrap split"><div><span class="eyebrow">Start here, free</span><h2 style="margin:10px 0 14px">AI Literacy in 7 Days</h2><p class="muted" style="font-size:1.08rem">Seven short lessons that take you from "what is AI?" to using it on a real task from your week, safely. Each day has a video, the full text, a 5 question quiz and a small practice task.</p><ol class="ldays"><li>What AI really is, and the tools you already use</li><li>Your first conversation with an AI assistant</li><li>The STAND prompt method</li><li>When AI gets it wrong: the five trust rules</li><li>Protecting your data: what never to paste</li><li>Ten everyday tasks AI does well</li><li>Your 30 day AI plan</li></ol><p style="margin-top:20px"><a class="btn" href="${esc(freeHrefFinal)}">${free ? "Enrol free" : freeCta}</a></p></div><div class="card lbox"><span class="pill free">Free</span><h3 style="margin:12px 0 6px">What you get</h3><ul class="ticks"><li>7 video lessons with full text</li><li>Interactive practice activities</li><li>Quizzes with instant feedback</li><li>A certificate with a public check number</li><li>Badges as you progress</li><li>A gentle daily reminder, if you want one</li></ul></div></div></section>`;

  const how = `<section class="section alt" id="how"><div class="wrap"><span class="eyebrow">How it works</span><h2 style="margin:10px 0 26px">Learn it, try it, prove it</h2><div class="grid g4 lsteps">${[["1", "Create a free account", "Name, email and a password. That is all."], ["2", "Learn in short lessons", "Watch or read a 10 minute lesson on your phone, at your own pace."], ["3", "Practise on real work", "Each module ends with a quick quiz and a task from your own job."], ["4", "Earn your certificate", "Finish the course and share a certificate anyone can verify."]].map(([n, h, p]) => `<div class="card"><span class="lnum">${n}</span><h3>${h}</h3><p class="muted">${p}</p></div>`).join("")}</div></div></section>`;

  const stand = `<section class="section dark lstand" id="stand"><div class="wrap split"><div><span class="eyebrow" style="color:var(--red-hi)">The STAND method</span><h2 style="margin:10px 0 14px">Five letters that fix bland AI answers</h2><p style="color:#c3c7d4">Most people type a quick question, get a generic answer and give up. STAND gives the AI what it needs to do the job properly. It is the backbone of every Zionstand Academy course.</p></div><ol class="lstand-list">${STAND.map(([l, h, p]) => `<li><span class="lletter">${l}</span><div><b>${h}</b><span>${p}</span></div></li>`).join("")}</ol></div></section>`;

  const cat = `<section class="section" id="courses"><div class="wrap"><div class="row sb" style="align-items:end;margin-bottom:22px"><div><span class="eyebrow">Courses</span><h2 style="margin-top:10px">Start where you are</h2></div><a href="/courses" class="small">All courses &rarr;</a></div>${courseCards(live)}</div></section>`;

  const founding = foundingOpen ? `<section class="section alt" id="founding"><div class="wrap split"><div><span class="eyebrow">Founding cohort</span><h2 style="margin:10px 0 14px">${esc(f.title)}</h2><p class="muted" style="font-size:1.08rem">Our first paid course. Learn to use AI for the writing, research, reporting and planning you do every week, and build a personal library of prompts you will keep using. Four weekly modules, practice on your own work, and a certificate.</p><ul class="ticks" style="margin-top:16px"><li>Starts ${esc(f.opensLabel)}, with a suggested weekly study plan</li><li>Save hours each week on emails, reports and research</li><li>Weekly study nudges by email</li></ul></div><div class="card lbox lprice"><span class="pill paid">40% off for founding learners</span><p style="margin-top:14px"><s class="muted">${ngn(f.listPrice)}</s></p><p class="lbig">${ngn(f.price)}</p><p class="small muted">Founding price ends ${esc(f.closesLabel)}${daysLeft(f.priceCloses) <= 14 ? `, in ${daysLeft(f.priceCloses) === 0 ? "less than a day" : daysLeft(f.priceCloses) + " day" + (daysLeft(f.priceCloses) === 1 ? "" : "s")}` : ""}.</p><p style="margin-top:18px">${fc ? `<a class="btn" href="/courses/${esc(f.slug)}">Enrol for ${ngn(fc.price_ngn)}</a>` : `<a class="btn" href="https://zionstand.com/academy/?src=academy-founding#waitlist">Reserve my founding place</a></p><p class="small muted" style="margin-top:8px">Enrolment opens in January. Reserve your place and we will send you the link first.`}</p><p class="small muted" style="margin-top:14px">Secure payment by Paystack. See our <a href="/refunds">refund policy</a>.</p></div></div></section>` : "";

  const workshop = workshopOn ? `<section class="section"><div class="wrap"><div class="card lworkshop"><div><span class="eyebrow">Free live workshop</span><h2 style="margin:10px 0 8px">Get real work done with AI: the STAND method</h2><p class="muted">${esc(w.label)}, online on Zoom. 90 minutes, practical, free. Bring one real task from your week.</p></div><a class="btn" href="${esc(w.url)}">Save my free seat</a></div></div></section>` : "";

  // Testimonials: add real, permissioned quotes here after the first cohort. The section stays hidden while the list is empty.
  const TESTIMONIALS = [];
  const quotes = TESTIMONIALS.length ? `<section class="section alt"><div class="wrap"><span class="eyebrow">Learners</span><h2 style="margin:10px 0 22px">What learners say</h2><div class="grid g3">${TESTIMONIALS.map((t) => `<figure class="card"><blockquote>${esc(t.quote)}</blockquote><figcaption class="small muted" style="margin-top:12px">${esc(t.name)}, ${esc(t.role)}</figcaption></figure>`).join("")}</div></div></section>` : "";

  const teams = `<section class="section dark" id="teams"><div class="wrap split"><div><span class="eyebrow" style="color:var(--red-hi)">For organisations</span><h2 style="margin:10px 0 14px">Corporate training in AI and digital skills</h2><p style="color:#c3c7d4">Private cohorts and workshops for your staff: AI literacy and safe use, AI in everyday work, digital workplace skills, and AI implementation for teams. Delivered live or online, built around your tools and policies, with progress reports for managers.</p></div><div class="card" style="color:var(--text)"><h3>Tell us about your team</h3><p class="muted" style="margin:8px 0 16px">Share your team size, what you want them to be able to do, and your timeline. We reply within one business day.</p><div class="row"><a class="btn" href="mailto:${LAUNCH.support}?subject=${encodeURIComponent("Corporate training enquiry (Zionstand Academy)")}">Email us</a><a class="btn sec" href="https://zionstand.com/contact/?src=academy-teams">Contact form</a></div></div></div></section>`;

  const faq = `<section class="section" id="faq"><div class="wrap" style="max-width:820px"><span class="eyebrow">Questions</span><h2 style="margin:10px 0 22px">Frequently asked</h2>${FAQ(f).map(([q, a]) => `<details class="lfaq"><summary>${esc(q)}</summary><p class="muted">${a}</p></details>`).join("")}<p class="muted" style="margin-top:22px">Something else? Email <a href="mailto:${LAUNCH.support}">${LAUNCH.support}</a>.</p></div></section>`;

  const final = `<section class="section alt"><div class="wrap" style="text-align:center"><h2>Ten minutes a day. Seven days. Free.</h2><p class="muted" style="margin:10px auto 22px;max-width:52ch">Start with AI Literacy in 7 Days and see what changes in your work this week.</p><a class="btn" href="${esc(freeHrefFinal)}">${freeCta}</a></div></section>`;

  const ld = { "@context": "https://schema.org", "@type": "EducationalOrganization", name: "Zionstand Academy", url: "https://academy.zionstand.com/", parentOrganization: { "@type": "Organization", name: "Zionstand", url: "https://zionstand.com/" }, email: LAUNCH.support };
  const body = hero + strip + freeSec + how + stand + cat + founding + workshop + quotes + teams + faq + final + `<script type="application/ld+json" nonce="${ctx.n}">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
  return render({ ...ctx, title: "Zionstand Academy: practical AI and digital skills courses", desc: "Short, practical courses on AI and digital skills for Nigerian professionals. Start free with AI Literacy in 7 Days. Learn on your phone, earn a certificate.", body });
}

export async function courses(env, ctx) {
  const live = await published(env);
  const body = `<section class="hero"><div class="wrap"><span class="eyebrow" style="color:var(--red-hi)">Courses</span><h1>All courses</h1><p>Free and paid courses on AI and digital skills. Lessons in video and text, made for learning on a phone.</p></div></section><section class="section"><div class="wrap">${courseCards(live)}</div></section>`;
  return render({ ...ctx, title: "Courses | Zionstand Academy", desc: "Free and paid courses on AI and digital skills from Zionstand Academy.", body });
}

export async function sitemap(env, origin) {
  const live = await published(env);
  const urls = ["/", "/courses", ...live.map((c) => `/courses/${c.slug}`), "/terms", "/privacy", "/refunds"];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(origin + u)}</loc></url>`).join("")}</urlset>`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
