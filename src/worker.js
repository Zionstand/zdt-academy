// Zionstand Academy (academy.zionstand.com): server-rendered LMS on Workers + D1.
import * as A from "../shared/auth.js";
import { redirect, jsonResponse } from "../shared/html.js";
import { renderMarkdown } from "../shared/markdown.js";
import { nonce } from "./ui.js";
import * as S from "./student.js";
import * as P from "./pay.js";
import { handleAdmin, cfAccessOk, accessDenied } from "./admin.js";
import * as L from "./learning.js";
import * as M from "./mail.js";
import * as B from "./badges.js";
import * as LP from "./landing.js";
import { isLegal, legalPage } from "./legal.js";
import { activityPage } from "./activities.js";
import * as W from "./workshop.js";
import * as EV from "./events.js";
import * as F from "./files.js";
import * as N from "./nudges.js";
import * as T from "./aitutor.js";
import { render } from "./ui.js";
import { esc } from "../shared/html.js";

const ROBOTS = "User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /dashboard\nDisallow: /account\nDisallow: /learn/\nDisallow: /orders\nDisallow: /payment/\nSitemap: https://academy.zionstand.com/sitemap.xml\n";
// Plain-text answers carry the same basic safety headers as pages.
const SAFE = { "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "strict-origin-when-cross-origin" };
const text = (body, status = 200) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", ...SAFE } });
const forbidden = () => text("Forbidden", 403);

// Flash messages ("Saved.", "Too many attempts") travel in a short-lived cookie, never in the URL, so nobody can
// craft a link that shows their own text as an official banner. Handlers still redirect to "?ok=..." / "?err=...";
// withFlash() moves that text into the cookie and strips it from the URL before the browser sees it.
const FLASH = "__Host-flash";
function readFlash(request) {
  const raw = A.parseCookies(request)[FLASH];
  if (!raw) return null;
  try { const v = JSON.parse(decodeURIComponent(raw)); return v && (v.type === "ok" || v.type === "err") && typeof v.text === "string" ? { type: v.type, text: v.text.slice(0, 300) } : null; } catch { return null; }
}
function withFlash(request, res) {
  if (!res || !res.headers) return res;
  const hadFlash = !!A.parseCookies(request)[FLASH];
  let cookie = "", newLoc = null;
  const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
  if (loc && loc.startsWith("/") && !loc.startsWith("//")) {
    const u = new URL(loc, "https://x.invalid");
    const ok = u.searchParams.get("ok"), err = u.searchParams.get("err");
    if (ok || err) {
      u.searchParams.delete("ok"); u.searchParams.delete("err");
      newLoc = u.pathname + u.search + u.hash;
      cookie = `${FLASH}=${encodeURIComponent(JSON.stringify({ type: ok ? "ok" : "err", text: String(ok || err).slice(0, 300) }))}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60`;
    }
  }
  // The page that showed the flash clears it, so a refresh does not show it again.
  if (!cookie && hadFlash && request.method === "GET" && !loc) cookie = `${FLASH}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  if (!cookie) return res;
  const h = new Headers(res.headers);
  if (newLoc) h.set("location", newLoc);
  h.append("set-cookie", cookie);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

// Cap POST body sizes before parsing formData/json/text so oversized bodies cannot exhaust the 128 MB isolate.
function maxBodyBytes(path) {
  if (path === "/admin/files/upload" || path === "/admin/funnel/guide") return 55 * 1024 * 1024;
  if (path === "/webhooks/paystack") return 100 * 1024;
  // Long-text forms: one character can take 9 bytes once URL-encoded, so these fit the handlers' own character limits
  // (lesson and course text 100,000; a checkpoint's 50 quiz questions plus assignment; a learner's assignment 20,000).
  if (path === "/admin/lessons/save" || path === "/admin/courses/save") return 1024 * 1024;
  if (path === "/admin/modules/checkpoint") return 3 * 1024 * 1024;
  if (/^\/learn\/[a-z0-9-]+\/m\/\d+\/assignment$/.test(path)) return 192 * 1024;
  if (path.startsWith("/admin/")) return 512 * 1024;
  return 64 * 1024;
}

// Enforce maxBodyBytes on both declared Content-Length (fast path) and actual streamed bytes (chunked/HTTP2 without Content-Length).
async function capRequestBody(request, limit) {
  const rawCl = request.headers.get("content-length");
  if (rawCl !== null) {
    const cl = Number(rawCl);
    if (Number.isFinite(cl) && cl > limit) return null;
    if (limit > 3 * 1024 * 1024 && Number.isFinite(cl) && cl >= 0) return request;
  }
  if (!request.body) return request;
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return new Request(request.url, { method: request.method, headers: request.headers, body: out });
}

const app = {
  async fetch(request, env, exec) {
    return withFlash(request, await app.handle(request, env, exec));
  },

  async handle(request, env, exec) {
    if (!env.DB) return text("Academy is not configured.", 503);
    const url = new URL(request.url);
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : "/";
    const method = request.method;
    if (path === "/robots.txt") return new Response(ROBOTS, { headers: { "content-type": "text/plain", "cache-control": "public, max-age=3600" } });
    try {
      const session = await A.getSession(env.DB, request);
      const flash = method === "GET" ? readFlash(request) : null;
      const ctx = { session, n: nonce(), path, flash, wait: (p) => exec?.waitUntil ? exec.waitUntil(p) : p };
      const needLogin = () => redirect(`/login?next=${encodeURIComponent(path + url.search)}`);

      if (method === "GET" || method === "HEAD") {
        if (path === "/") return LP.home(env, ctx);
        if (path === "/courses") return LP.courses(env, ctx, url);
        if (path === "/workshop") return W.workshopPage(env, ctx, url);
        if (path === "/workshop/calendar.ics") return W.workshopCalendar(env);
        if (path === "/events") return EV.eventsPage(env, ctx, url);
        if (path === "/sitemap.xml") return LP.sitemap(env, url.origin);
        if (isLegal(path)) return legalPage(ctx, path);
        const fm = path.match(/^\/files\/(\d+)\/[^/]+$/);
        if (fm) return F.serveFile(env, ctx, Number(fm[1]), request);
        if (path.startsWith("/activities/")) return activityPage(path.slice(12)) || S.notFound(ctx);
        let m;
        if ((m = path.match(/^\/courses\/([a-z0-9-]+)$/))) return S.rememberCourse(ctx, await S.coursePage(env, ctx, m[1]), m[1]);
        if ((m = path.match(/^\/events\/([a-z0-9-]+)\.ics$/))) return EV.eventIcs(env, m[1]);
        if ((m = path.match(/^\/events\/([a-z0-9-]+)$/))) return EV.eventPage(env, ctx, m[1], url);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/(\d+)$/))) return S.rememberCourse(ctx, await S.lessonPage(env, ctx, m[1], Number(m[2])), m[1]);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/m\/(\d+)$/))) return L.checkpointPage(env, ctx, m[1], Number(m[2]), url);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/(\d+)\/practice$/))) return T.practicePage(env, ctx, m[1], Number(m[2]), url);
        if ((m = path.match(/^\/certificates\/(ZA-[A-Z0-9]{10})$/))) return L.certificatePage(env, ctx, m[1], url);
        if ((m = path.match(/^\/learners\/([a-z0-9]{6,12})$/))) return B.publicProfile(env, ctx, m[1]);
        if (path === "/login") return session ? redirect("/dashboard") : S.loginPage(ctx, { next: url.searchParams.get("next") || "" });
        if (path === "/signup") return session ? redirect("/dashboard") : S.signupGet(request, env, ctx, url.searchParams.get("next") || "");
        if (path === "/setup") return S.setupGet(request, env, ctx, url, false);
        if (path === "/reset") return S.setupGet(request, env, ctx, url, true);
        if (path === "/forgot") return session ? redirect("/account") : S.forgotPage(env, ctx);
        if (path === "/email/off") return emailOff(env, ctx, url, false);
        if (path === "/rewards/starter-guide") return N.guideDownload(env, ctx);
        if (path === "/payment/callback") return P.callback(env, ctx, url, request);
        if (path === "/orders" && session) return P.myOrders(env, ctx);
        if (!session) return path === "/badges" || path === "/dashboard" || path === "/orders" || path === "/account" || path.startsWith("/admin") ? needLogin() : S.notFound(ctx);
        if (path === "/dashboard") return S.dashboard(env, ctx);
        if (path === "/badges") return B.badgesPage(env, ctx);
        if (path === "/account") return S.accountPage(env, ctx, flash);
        if (path === "/admin" || path.startsWith("/admin/")) return handleAdmin(request, env, ctx, url, path, null);
        return S.notFound(ctx);
      }

      if (method === "POST") {
        // Reject unauthenticated/cross-origin/student POSTs to /admin/* before reading or buffering any upload body.
        if (path.startsWith("/admin/") && (!session || !A.originOk(request) || session.user.role === "student")) return forbidden();
        const capped = await capRequestBody(request, maxBodyBytes(path));
        if (!capped) return text("Request too large", 413);
        request = capped;
        if (path === "/login") return S.loginPost(request, env, ctx);
        if (path === "/signup") return S.signupPost(request, env, ctx);
        if (path === "/setup") return S.setupPost(request, env, ctx, false);
        if (path === "/reset") return S.setupPost(request, env, ctx, true);
        if (path === "/forgot") return S.forgotPost(request, env, ctx);
        if (path === "/email/off") { // one-click unsubscribe (RFC 8058): the token is the proof
          const k = `off:${A.clientIp(request)}`;
          if (await A.rateLimited(env.DB, k, 30, 3600)) return text("Too many requests. Please try again in an hour.", 429);
          await A.recordFailure(env.DB, k);
          return emailOff(env, ctx, url, true);
        }
        if (path === "/workshop") return A.originOk(request) ? W.workshopPost(request, env, ctx, url) : forbidden(); // public form, same-origin only
        if (path === "/webhooks/paystack") return P.webhook(request, env); // signed by Paystack, no session or CSRF
        const evm = path.match(/^\/events\/([a-z0-9-]+)\/register$/);
        if (evm) return A.originOk(request) ? EV.registerPost(request, env, ctx, evm[1]) : forbidden(); // open to visitors; CSRF checked inside when logged in
        if (!session) return forbidden();
        if (!A.originOk(request)) return forbidden();
        if (path === "/admin/preview") {
          if (!A.csrfOk(session, request.headers.get("x-csrf") || "")) return forbidden();
          if (session.user.role === "student") return forbidden();
          if (!(await cfAccessOk(request, env))) return accessDenied(); // answered here, so handleAdmin never checks it
          const { md } = await request.json().catch(() => ({}));
          return jsonResponse({ html: renderMarkdown(String(md || "").slice(0, 100000)) });
        }
        const f = await request.formData();
        if (!A.csrfOk(session, f)) return forbidden();
        if (path === "/logout") { await A.destroySession(env.DB, request); return redirect("/", 303, { "set-cookie": A.clearCookie() }); }
        if (path === "/account") return S.accountPost(env, ctx, f, request);
        if (path === "/account/emails") return S.emailPrefsPost(env, ctx, f);
        if (path === "/account/name") return S.namePost(env, ctx, f);
        if (path === "/badges/profile") return B.profilePost(env, ctx, f);
        let m;
        if ((m = path.match(/^\/courses\/([a-z0-9-]+)\/enroll$/))) return S.enroll(env, ctx, m[1]);
        if ((m = path.match(/^\/courses\/([a-z0-9-]+)\/checkout$/))) return P.checkout(request, env, ctx, m[1]);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/(\d+)\/complete$/))) return S.toggleComplete(env, ctx, m[1], Number(m[2]));
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/m\/(\d+)\/quiz$/))) return L.quizPost(env, ctx, m[1], Number(m[2]), f);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/m\/(\d+)\/assignment$/))) return L.assignmentPost(env, ctx, m[1], Number(m[2]), f);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/m\/(\d+)\/ai-feedback$/))) return T.feedbackPost(env, ctx, m[1], Number(m[2]), f);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/(\d+)\/practice\/new$/))) return T.practiceNew(env, ctx, m[1], Number(m[2]));
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/(\d+)\/practice\/(\d+)$/))) return T.practiceAnswer(env, ctx, m[1], Number(m[2]), Number(m[3]), f);
        if ((m = path.match(/^\/certificates\/(ZA-[A-Z0-9]{10})\/feedback$/))) return L.certificateFeedbackPost(env, ctx, m[1], f, url);
        if (path.startsWith("/admin/")) return handleAdmin(request, env, ctx, url, path, f);
        return S.notFound(ctx);
      }
      return text("Method not allowed", 405);
    } catch (e) {
      console.error("academy error", e?.stack || e?.message);
      return errorPage();
    }
  },

  // Daily at 07:00 UTC (08:00 in Lagos): lesson reminders.
  async scheduled(event, env, exec) {
    if (!env.DB) return;
    // The finish-by email runs first so a learner who gets it is not also sent a lesson reminder the same morning.
    exec.waitUntil(N.finishByPass(env).then((r) => console.log("finish-by", JSON.stringify(r))).catch((e) => console.error("finish-by failed", e?.stack || e?.message))
      .then(() => N.welcomePass(env)).then((r) => console.log("welcomes", JSON.stringify(r))).catch((e) => console.error("welcomes failed", e?.stack || e?.message))
      .then(() => M.dailyReminders(env)).then((r) => console.log("daily reminders", JSON.stringify(r))).catch((e) => console.error("daily reminders failed", e?.stack || e?.message)));
  },
};
export default app;

// Branded error page that needs no database, so it still works when D1 is the problem.
function errorPage() {
  try {
    return render({ session: null, n: nonce(), status: 500, title: "Something went wrong | Zionstand Academy", robots: "noindex", body: `<section class="section"><div class="wrap" style="text-align:center;max-width:620px"><h1>Something went wrong</h1><p class="muted" style="margin:12px 0 22px">This is on our side, not yours. Please go back and try again in a minute. Your progress is saved. If it keeps happening, email <a href="mailto:info@zionstand.com">info@zionstand.com</a> and tell us what you were doing.</p><a class="btn" href="/">Go to the home page</a></div></section>` });
  } catch {
    return text("Something went wrong. Please go back and try again.", 500);
  }
}

async function emailOff(env, ctx, url, post) {
  const id = url.searchParams.get("u") || "", t = url.searchParams.get("t") || "";
  // no-referrer makes browsers post "Origin: null"; that is fine here because the token is the proof, not the origin.
  const box = (h) => render({ ...ctx, title: "Email settings | Zionstand Academy", robots: "noindex", headers: { "referrer-policy": "no-referrer" }, body: `<div class="authbox"><div class="card">${h}</div></div>` });
  if (post) {
    const u = await M.optOutUser(env, id, t);
    if (!u) return text("This link is not valid.", 400);
    return box(`<h1 style="font-size:1.6rem">Reminders are off</h1><p class="muted" style="margin-top:8px">We will not send lesson reminders or course news to ${esc(u.email)}. You will still get account emails such as receipts and password resets. You can turn reminders back on from your <a href="/account">account page</a>.</p>`);
  }
  return box(`<h1 style="font-size:1.6rem">Stop lesson reminders?</h1><p class="muted" style="margin-top:8px">You will still get account emails such as receipts and password resets.</p><form method="post" action="/email/off?u=${encodeURIComponent(id)}&t=${encodeURIComponent(t)}"><p style="margin-top:18px"><button class="btn" type="submit">Stop reminders</button></p></form>`);
}
