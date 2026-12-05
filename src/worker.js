// Zionstand Academy (academy.zionstand.com): server-rendered LMS on Workers + D1.
import * as A from "../../../shared/auth.js";
import { redirect, jsonResponse } from "../../../shared/html.js";
import { renderMarkdown } from "../../../shared/markdown.js";
import { nonce } from "./ui.js";
import * as S from "./student.js";
import * as P from "./pay.js";
import { handleAdmin } from "./admin.js";
import * as L from "./learning.js";

const ROBOTS = "User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /dashboard\nDisallow: /account\nDisallow: /learn/\nDisallow: /orders\nDisallow: /payment/\n";
const forbidden = () => new Response("Forbidden", { status: 403, headers: { "content-type": "text/plain" } });

export default {
  async fetch(request, env) {
    if (!env.DB) return new Response("Academy is not configured.", { status: 503 });
    const url = new URL(request.url);
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : "/";
    const method = request.method;
    if (path === "/robots.txt") return new Response(ROBOTS, { headers: { "content-type": "text/plain", "cache-control": "public, max-age=3600" } });
    try {
      const session = await A.getSession(env.DB, request);
      const flash = url.searchParams.get("ok") ? { type: "ok", text: url.searchParams.get("ok") } : url.searchParams.get("err") ? { type: "err", text: url.searchParams.get("err") } : null;
      const ctx = { session, n: nonce(), path, flash };
      const needLogin = () => redirect(`/login?next=${encodeURIComponent(path + url.search)}`);

      if (method === "GET" || method === "HEAD") {
        if (path === "/") return S.catalog(env, ctx);
        let m;
        if ((m = path.match(/^\/courses\/([a-z0-9-]+)$/))) return S.coursePage(env, ctx, m[1]);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/(\d+)$/))) return S.lessonPage(env, ctx, m[1], Number(m[2]));
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/m\/(\d+)$/))) return L.checkpointPage(env, ctx, m[1], Number(m[2]), url);
        if ((m = path.match(/^\/certificates\/(ZA-[A-Z0-9]{10})$/))) return L.certificatePage(env, ctx, m[1], url);
        if (path === "/login") return session ? redirect("/dashboard") : S.loginPage(ctx, { next: url.searchParams.get("next") || "" });
        if (path === "/signup") return session ? redirect("/dashboard") : S.signupPage(ctx, { next: url.searchParams.get("next") || "" });
        if (path === "/setup") return S.setupGet(env, ctx, url, false);
        if (path === "/reset") return S.setupGet(env, ctx, url, true);
        if (path === "/payment/callback") return P.callback(env, ctx, url);
        if (path === "/orders" && session) return P.myOrders(env, ctx);
        if (!session) return path === "/dashboard" || path === "/orders" || path === "/account" || path.startsWith("/admin") ? needLogin() : S.notFound(ctx);
        if (path === "/dashboard") return S.dashboard(env, ctx);
        if (path === "/account") return S.accountPage(ctx, flash);
        if (path === "/admin" || path.startsWith("/admin/")) return handleAdmin(request, env, ctx, url, path, null);
        return S.notFound(ctx);
      }

      if (method === "POST") {
        if (path === "/login") return S.loginPost(request, env, ctx);
        if (path === "/signup") return S.signupPost(request, env, ctx);
        if (path === "/setup") return S.setupPost(request, env, ctx, false);
        if (path === "/reset") return S.setupPost(request, env, ctx, true);
        if (path === "/webhooks/paystack") return P.webhook(request, env); // signed by Paystack, no session or CSRF
        if (!session) return forbidden();
        if (!A.originOk(request)) return forbidden();
        if (path === "/admin/preview") {
          if (!A.csrfOk(session, request.headers.get("x-csrf") || "")) return forbidden();
          if (session.user.role === "student") return forbidden();
          const { md } = await request.json().catch(() => ({}));
          return jsonResponse({ html: renderMarkdown(String(md || "").slice(0, 100000)) });
        }
        const f = await request.formData();
        if (!A.csrfOk(session, f)) return forbidden();
        if (path === "/logout") { await A.destroySession(env.DB, request); return redirect("/", 303, { "set-cookie": A.clearCookie() }); }
        if (path === "/account") return S.accountPost(env, ctx, f, request);
        let m;
        if ((m = path.match(/^\/courses\/([a-z0-9-]+)\/enroll$/))) return S.enroll(env, ctx, m[1]);
        if ((m = path.match(/^\/courses\/([a-z0-9-]+)\/checkout$/))) return P.checkout(request, env, ctx, m[1]);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/(\d+)\/complete$/))) return S.toggleComplete(env, ctx, m[1], Number(m[2]));
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/m\/(\d+)\/quiz$/))) return L.quizPost(env, ctx, m[1], Number(m[2]), f);
        if ((m = path.match(/^\/learn\/([a-z0-9-]+)\/m\/(\d+)\/assignment$/))) return L.assignmentPost(env, ctx, m[1], Number(m[2]), f);
        if (path.startsWith("/admin/")) return handleAdmin(request, env, ctx, url, path, f);
        return S.notFound(ctx);
      }
      return new Response("Method not allowed", { status: 405 });
    } catch (e) {
      console.error("academy error", e?.stack || e?.message);
      return new Response("Something went wrong. Please go back and try again.", { status: 500, headers: { "content-type": "text/plain" } });
    }
  },
};
