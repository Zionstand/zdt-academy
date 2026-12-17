// Launch calendar and learning tracks: plain data shared by the home page, catalogue, course pages and the header.
// Dates that change with the launch calendar live in LAUNCH, so copy updates are one edit.
export const LAUNCH = {
  freeCourse: "ai-literacy-in-7-days",
  freeUntil: "2027-01-31", // AI Literacy in 7 Days is free until this day (inclusive), then paid. Copy hides after it.
  freeUntilLabel: "31 January 2027",
  founding: {
    slug: "ai-for-everyday-work",
    title: "AI for Everyday Work",
    priceCloses: "2027-01-31", // last day of the founding price (inclusive, Lagos time)
    opensLabel: "Monday 1 February 2027",
    closesLabel: "Sunday 31 January",
  },
  // The free workshop: change date/start/end here and /workshop, /events, the header, the .ics and emails all follow.
  workshop: {
    date: "2027-01-30", // Lagos date; hidden after this day
    start: "11:00", // WAT (UTC+1)
    end: "12:30",
    url: "/workshop?src=academy",
  },
  support: "info@zionstand.com",
};

// Learning tracks follow what Zionstand does for clients. Each course slug belongs to one track.
// A published course shows as a live card; a planned one shows as "Coming soon" until it is published in Admin.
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


export const lagosToday = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10); // WAT is UTC+1 all year
export const daysLeft = (iso) => Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(lagosToday() + "T00:00:00Z")) / 864e5);
export const workshopOn = () => daysLeft(LAUNCH.workshop.date) >= 0;

// Every workshop date string is derived from LAUNCH.workshop, so there is one setting to change.
const wsD = new Date(LAUNCH.workshop.date + "T12:00:00Z");
const wsPart = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(wsD);
const [wsWd, wsWdS, wsMon, wsMonS] = [wsPart({ weekday: "long" }), wsPart({ weekday: "short" }), wsPart({ month: "long" }), wsPart({ month: "short" })];
const wsDay = wsD.getUTCDate(), wsYear = wsD.getUTCFullYear();
const wsUtc = (hm) => new Date(`${LAUNCH.workshop.date}T${hm}:00+01:00`).toISOString().slice(0, 19) + "Z";
export const WORKSHOP = {
  date: LAUNCH.workshop.date,
  startUtc: wsUtc(LAUNCH.workshop.start), // e.g. 2027-01-30T10:00:00Z
  endUtc: wsUtc(LAUNCH.workshop.end),
  time: `${LAUNCH.workshop.start} to ${LAUNCH.workshop.end} WAT`,
  start: LAUNCH.workshop.start,
  end: LAUNCH.workshop.end,
  day: `${wsWd} ${wsDay} ${wsMon}`, // Saturday 30 January
  dayYear: `${wsWd} ${wsDay} ${wsMon} ${wsYear}`, // Saturday 30 January 2027
  short: `${wsWdS} ${wsDay} ${wsMonS} ${wsYear}`, // Sat 30 Jan 2027
  wdm: `${wsWdS} ${wsDay} ${wsMonS}`, // Sat 30 Jan
  dm: `${wsDay} ${wsMonS}`, // 30 Jan
};
WORKSHOP.label = `${WORKSHOP.dayYear}, ${WORKSHOP.time}`;
LAUNCH.workshop.label = WORKSHOP.label;

// Which track a course belongs to (by slug), with its index, for covers and track codes.
export function trackFor(slug) {
  const i = TRACKS.findIndex((t) => t.courses.some((p) => p.slug && p.slug === slug));
  return i < 0 ? null : { ...TRACKS[i], index: i + 1 };
}
