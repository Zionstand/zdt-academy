// Paystack payments for paid courses.
// Flow: checkout (create order, initialise transaction) -> Paystack hosted page -> callback (verify with Paystack)
// and webhook (signed). Both end in fulfil(), which is atomic and idempotent.
// The secret key lives only in the Worker secret PAYSTACK_SECRET_KEY. It is never logged or sent to the browser.
import { esc, redirect } from "../shared/html.js";
import * as A from "../shared/auth.js";
import { render, csrf, ngn, pageArgs, searchBox, pager } from "./ui.js";
import { sendTemplate, siteUrl } from "./mail.js";
import { guideReady, itemPath } from "./guides.js";

// Hosts a checkout form may redirect to (the CSP form-action list also governs the redirect after submit).
export const payFormHosts = (env) => (payEnabled(env) ? "https://checkout.paystack.com" + (/^http:\/\/localhost/.test(env.PAYSTACK_API || "") ? " " + new URL(env.PAYSTACK_API).origin : "") : "");
const apiBase = (env) => (env.PAYSTACK_API || "https://api.paystack.co").replace(/\/+$/, "");
export const payEnabled = (env) => typeof env.PAYSTACK_SECRET_KEY === "string" && /^sk_(test|live)_/.test(env.PAYSTACK_SECRET_KEY);
export const payMode = (env) => (!payEnabled(env) ? "off" : env.PAYSTACK_SECRET_KEY.startsWith("sk_live_") ? "live" : "test");
const audit = (env, uid, action, detail = "") => env.DB.prepare("INSERT INTO audit (user_id, action, detail) VALUES (?, ?, ?)").bind(uid, action, String(detail).slice(0, 300)).run().catch(() => {});

const REFUNDS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS order_refunds (
    refund_id TEXT PRIMARY KEY,
    order_reference TEXT NOT NULL,
    amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  "CREATE INDEX IF NOT EXISTS idx_order_refunds_ref ON order_refunds(order_reference)",
];
// Kobo refunded on a row of "orders", never more than was paid. Older refunds are only in the note.
export const REFUNDED_KOBO = "(CASE WHEN orders.note = 'refunded' THEN orders.amount_kobo ELSE MIN(orders.amount_kobo, (SELECT COALESCE(SUM(r.amount_kobo), 0) FROM order_refunds r WHERE r.order_reference = orders.reference)) END)";
const REPEAT = ";repeat_check"; // added to a partial refund's note: see the refund webhook
let refundsReady = false;
export async function ensureRefundsTable(env) {
  if (refundsReady) return;
  await env.DB.batch(REFUNDS_SCHEMA.map((s) => env.DB.prepare(s)));
  refundsReady = true;
}

async function paystack(env, method, path, body) {
  const res = await fetch(apiBase(env) + path, {
    method,
    headers: { authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.status !== true) throw new Error(`paystack ${path} ${res.status} ${json?.message || ""}`.slice(0, 200));
  return json.data;
}

// ---------- checkout ----------
export function payCta(env, ctx, c) {
  const next = encodeURIComponent(itemPath(c)), guide = c.kind === "guide";
  if (!payEnabled(env)) {
    return `<p class="price" style="margin-bottom:10px">${ngn(c.price_ngn)}</p><a class="btn" href="https://zionstand.com/contact/">Request access</a><p class="small muted" style="margin-top:8px">Online payment is being set up. For now we ${guide ? "send you the guide" : "enrol you"} after a quick conversation.${ctx.session ? "" : " <a href='/signup'>Create a free account</a> first so we can add you."}</p>`;
  }
  if (!ctx.session) {
    return `<p class="price" style="margin-bottom:10px">${ngn(c.price_ngn)}</p><a class="btn" href="/signup?next=${next}">Sign up to ${guide ? "buy" : "enrol"}</a><p class="small muted" style="margin-top:8px">Already have an account? <a href="/login?next=${next}">Log in</a></p>`;
  }
  return `<p class="price" style="margin-bottom:10px">${ngn(c.price_ngn)}</p><form method="post" action="/courses/${esc(c.slug)}/checkout">${csrf(ctx.session)}<button class="btn" type="submit">${guide ? "Buy" : "Enrol"} for ${ngn(c.price_ngn)}</button></form><p class="small muted" style="margin-top:8px">Secure payment by Paystack: card, bank transfer or USSD. ${guide ? "Your download" : "Access"} opens as soon as payment is confirmed.</p>`;
}

export async function checkout(request, env, ctx, slug) {
  const c = await env.DB.prepare("SELECT id, slug, title, price_ngn, kind FROM courses WHERE slug = ? AND status = 'published'").bind(slug).first();
  if (!c) return redirect("/");
  const back = (m) => redirect(`${itemPath(c)}?err=${encodeURIComponent(m)}`);
  if (c.price_ngn <= 0) return redirect(itemPath(c));
  if (!payEnabled(env)) return back("Online payment is not available yet. Please request access instead.");
  const uid = ctx.session.user.id;
  if (await env.DB.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ?").bind(uid, c.id).first()) return redirect(itemPath(c));
  if (c.kind === "guide" && !(await guideReady(env, c.id))) return back("This guide is not ready to download yet, so you cannot buy it today. You have not been charged.");
  if (await A.rateLimited(env.DB, "co:" + uid, 12, 3600)) return back("Too many payment attempts. Please try again in an hour.");
  await A.recordFailure(env.DB, "co:" + uid);

  const reference = "zs_" + A.randomToken(18);
  const amount = c.price_ngn * 100; // naira to kobo, taken from the database, never from the browser
  await env.DB.prepare("INSERT INTO orders (reference, user_id, email, course_id, course_title, amount_kobo, currency) VALUES (?,?,?,?,?,?, 'NGN')").bind(reference, uid, ctx.session.user.email, c.id, c.title, amount).run();
  try {
    const data = await paystack(env, "POST", "/transaction/initialize", {
      email: ctx.session.user.email, amount, currency: "NGN", reference,
      callback_url: `${new URL(request.url).origin}/payment/callback`,
      metadata: { course: c.slug, user_id: uid, cancel_action: `${new URL(request.url).origin}${itemPath(c)}` },
    });
    const allowLocal = /^http:\/\/localhost/.test(env.PAYSTACK_API || "");
    const authUrl = String(data.authorization_url || "");
    if (!authUrl.startsWith("https://checkout.paystack.com/") && !(allowLocal && authUrl.startsWith("http://localhost"))) throw new Error("bad authorization_url");
    return redirect(authUrl);
  } catch (e) {
    console.error("checkout failed", e?.message);
    await env.DB.prepare("UPDATE orders SET status='failed', note=? WHERE reference=? AND status='pending'").bind("init_failed", reference).run();
    return back("We could not start the payment. Please try again in a moment.");
  }
}

// ---------- fulfilment (shared by callback and webhook) ----------
// Returns one of: paid | already | refunded | pending | failed | mismatch | unknown
async function isOrderRefunded(env, reference, amountKobo, note = "") {
  if (note === "refunded") return true;
  await ensureRefundsTable(env);
  const sum = (await env.DB.prepare("SELECT COALESCE(SUM(amount_kobo), 0) AS total FROM order_refunds WHERE order_reference = ?").bind(reference).first())?.total || 0;
  return amountKobo > 0 && sum >= amountKobo;
}

export async function fulfil(env, reference, tx) {
  const o = await env.DB.prepare("SELECT * FROM orders WHERE reference = ?").bind(reference).first();
  if (!o) return { result: "unknown" };
  await ensureRefundsTable(env);
  if (await isOrderRefunded(env, reference, o.amount_kobo, o.note)) return { result: "refunded", order: o };
  if (o.status === "paid") return { result: "already", order: o };
  if (!tx || tx.status !== "success") {
    // Paystack reports an unfinished payment or a slow bank transfer as "abandoned" or "pending". Neither is final:
    // a later success (webhook or callback) still grants access. Only an explicit failure is recorded as failed.
    if (tx?.status === "failed") {
      await env.DB.prepare("UPDATE orders SET status='failed' WHERE reference=? AND status='pending'").bind(reference).run();
      return { result: "failed", order: o };
    }
    return { result: "pending", order: o };
  }
  // Never trust the amount or currency blindly: it must match what we asked for.
  if (Number(tx.amount) !== o.amount_kobo || String(tx.currency || "").toUpperCase() !== o.currency || String(tx.reference || reference) !== reference) {
    await env.DB.prepare("UPDATE orders SET note=? WHERE reference=? AND status='pending'").bind(`mismatch: got ${tx.amount} ${tx.currency}`.slice(0, 120), reference).run();
    await audit(env, o.user_id, "payment_mismatch", `${reference} expected ${o.amount_kobo} ${o.currency}, got ${tx.amount} ${tx.currency}`);
    return { result: "mismatch", order: o };
  }
  // Access the learner already had (granted by an admin, or free) keeps its source, so a refund only ever removes access
  // that a payment gave.
  // Atomic: grant access and mark paid together, only if not already paid and not fully refunded.
  const notRefunded = "COALESCE(note, '') != 'refunded' AND (SELECT COALESCE(SUM(r.amount_kobo), 0) FROM order_refunds r WHERE r.order_reference = orders.reference) < orders.amount_kobo";
  const res = await env.DB.batch([
    env.DB.prepare(`INSERT INTO enrollments (user_id, course_id, source) SELECT user_id, course_id, 'paid' FROM orders WHERE reference = ? AND status != 'paid' AND ${notRefunded} ON CONFLICT(user_id, course_id) DO NOTHING`).bind(reference),
    env.DB.prepare(`UPDATE orders SET status='paid', paid_at=datetime('now'), provider_id=?, note=CASE WHEN note LIKE 'partial_refund:%' THEN note ELSE '' END WHERE reference = ? AND status != 'paid' AND ${notRefunded}`).bind(String(tx.id || ""), reference),
  ]);
  // The callback and the webhook can arrive together, or a full refund may have raced ahead.
  if (!res[1]?.meta?.changes) {
    if (await isOrderRefunded(env, reference, o.amount_kobo)) return { result: "refunded", order: o };
    return { result: "already", order: { ...o, status: "paid" } };
  }
  await audit(env, o.user_id, "payment_received", `${reference} ${o.amount_kobo / 100} NGN ${o.course_title}`);
  const u = await env.DB.prepare("SELECT u.id, u.email, u.name, c.slug, c.kind FROM users u JOIN courses c ON c.id = ? WHERE u.id = ?").bind(o.course_id, o.user_id).first();
  if (u) {
    const amount = ngn(Math.round(o.amount_kobo / 100)), link = siteUrl(env) + itemPath(u), opts = { dedupe: `payment:${reference}` };
    if (u.kind === "guide") await sendTemplate(env, "guide_ready", u, { guide: o.course_title, receipt: `We have received your payment of **${amount}** (reference ${reference}).`, link }, opts);
    else await sendTemplate(env, "payment", u, { course: o.course_title, amount, reference, link }, opts);
  }
  return { result: "paid", order: o };
}

// ---------- callback: where Paystack sends the buyer back ----------
// The buyer arrives from another site. The Lax login cookie is sent on this GET, but we do not rely on it:
// verify with Paystack directly and answer with a page (not a redirect). The Continue link is a same-site click.
export async function callback(env, ctx, url, request = null) {
  const ref = (url.searchParams.get("reference") || url.searchParams.get("trxref") || "").slice(0, 80);
  const page = (title, msg, link, linkText, extra = "") =>
    render({ ...ctx, session: ctx.session, title: `${title} | Zionstand Academy`, robots: "noindex", body: `<section class="section"><div class="wrap" style="max-width:560px;text-align:center"><h1 style="font-size:2rem">${esc(title)}</h1><p class="muted" style="margin:12px 0 22px">${msg}</p><a class="btn" href="${esc(link)}">${esc(linkText)}</a>${extra}</div></section>`, status: 200 });
  if (!/^zs_[\w-]{10,60}$/.test(ref) || !payEnabled(env)) return page("Payment", "We could not find that payment.", "/", "Browse courses");
  const o = await env.DB.prepare("SELECT o.status, o.note, o.amount_kobo, o.course_title, c.slug, c.kind FROM orders o LEFT JOIN courses c ON c.id = o.course_id WHERE o.reference = ?").bind(ref).first();
  if (!o) return page("Payment", "We could not find that payment.", "/", "Browse courses");
  const guide = o.kind === "guide", course = o.slug ? itemPath(o) : "/dashboard", backTo = guide ? "Back to the guide" : "Back to the course";
  const refresh = `<meta http-equiv="refresh" content="3;url=${esc(course)}">`;
  let outcome;
  if (await isOrderRefunded(env, ref, o.amount_kobo, o.note)) {
    outcome = { result: "refunded" };
  } else if (o.status === "paid") {
    outcome = { result: "already" };
  } else {
    const rlKey = request ? `cb:${A.clientIp(request)}` : "";
    if (rlKey && (await A.rateLimited(env.DB, rlKey, 20, 3600))) return page("Confirming your payment", "Too many status checks right now. Your access opens automatically once your bank confirms.", course, backTo);
    if (rlKey) await A.recordFailure(env.DB, rlKey);
    try { outcome = await fulfil(env, ref, await paystack(env, "GET", `/transaction/verify/${encodeURIComponent(ref)}`)); }
    catch (e) { console.error("verify failed", e?.message); outcome = { result: "pending" }; }
  }
  if (outcome.result === "refunded") return page("Payment refunded", `Payment <b>${esc(ref)}</b> has been refunded and no longer grants access to ${esc(o.course_title)}.`, course, backTo);
  if (outcome.result === "paid" || outcome.result === "already") {
    return addRefresh(refresh)(page("Payment received", `You now have access to <b>${esc(o.course_title)}</b>. Taking you to ${guide ? "your download" : "the course"}.`, course, guide ? "Get your download" : "Start learning"));
  }
  if (outcome.result === "failed") return page("Payment not completed", "The payment was not completed and you have not been charged. You can try again.", course, backTo);
  if (outcome.result === "mismatch") return page("We are checking your payment", "Something about this payment needs a quick manual check. Please contact us and quote this reference: <b>" + esc(ref) + "</b>.", "https://zionstand.com/contact/", "Contact us");
  return page("Confirming your payment", "We have not received confirmation yet. If you completed the payment, your access opens automatically once your bank confirms, usually within a minute, and you do not need to pay again. If you did not pay, you can go back and try again.", course, backTo, ` <p style="margin-top:16px"><a href="/dashboard">Go to My learning</a></p>`);
}
const addRefresh = (tag) => async (res) => new Response((await res.text()).replace("</head>", `${tag}</head>`), res);

// ---------- webhook ----------
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function signatureValid(secret, raw, sig) {
  if (!sig || typeof sig !== "string") return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  if (expected.length !== sig.length) return false;
  let r = 0;
  for (let i = 0; i < expected.length; i++) r |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return r === 0;
}

export async function webhook(request, env) {
  if (!payEnabled(env)) return new Response("Not configured", { status: 503 });
  const raw = await request.text();
  if (raw.length > 100000) return new Response("Too large", { status: 413 });
  if (!(await signatureValid(env.PAYSTACK_SECRET_KEY, raw, request.headers.get("x-paystack-signature")))) return new Response("Invalid signature", { status: 401 });
  let evt;
  try { evt = JSON.parse(raw); } catch { return new Response("Bad request", { status: 400 }); }
  // Act on successful charges, refunds, and disputes; acknowledge everything else so Paystack does not retry.
  if (evt?.event === "charge.success" && evt.data?.reference) {
    try { await fulfil(env, String(evt.data.reference), evt.data); }
    catch (e) { console.error("webhook fulfil failed", e?.message); return new Response("Retry", { status: 500 }); }
  } else if (evt?.event === "refund.processed") {
    const ref = String(evt.data?.transaction_reference || evt.data?.reference || "");
    if (ref) {
      const o = await env.DB.prepare("SELECT user_id, course_id, course_title, amount_kobo FROM orders WHERE reference = ?").bind(ref).first();
      if (o) {
        const amount = Number(evt.data?.amount);
        if (!Number.isInteger(amount) || amount <= 0) {
          await env.DB.prepare("UPDATE orders SET note='refund_check_needed' WHERE reference = ?").bind(ref).run();
          await audit(env, o.user_id, "payment_refund_unverified", `${ref} invalid amount ${evt.data?.amount ?? ""}`);
        } else {
          await ensureRefundsTable(env);
          const rid = String(evt.data?.id ?? evt.data?.refund_reference ?? "").trim();
          const refundKey = rid ? `ps:${rid}` : `hash:${await A.sha256(raw)}`;
          // Atomic transaction: record refund, reconcile note from live ledger, and revoke paid enrollment only if fully refunded and no other active paid order covers this course.
          const res = await env.DB.batch([
            env.DB.prepare("INSERT OR IGNORE INTO order_refunds (refund_id, order_reference, amount_kobo) VALUES (?, ?, ?)").bind(refundKey, ref, amount),
            env.DB.prepare(`UPDATE orders SET note = CASE
              WHEN (SELECT COALESCE(SUM(r.amount_kobo), 0) FROM order_refunds r WHERE r.order_reference = orders.reference) >= orders.amount_kobo THEN 'refunded'
              ELSE 'partial_refund:' || (SELECT COALESCE(SUM(r.amount_kobo), 0) FROM order_refunds r WHERE r.order_reference = orders.reference) || '/' || orders.amount_kobo || CASE WHEN orders.note LIKE '%${REPEAT}' THEN '${REPEAT}' ELSE '' END
            END WHERE reference = ?`).bind(ref),
            env.DB.prepare(`DELETE FROM enrollments WHERE user_id = ?1 AND course_id = ?2 AND source = 'paid'
              AND (SELECT COALESCE(SUM(r.amount_kobo), 0) FROM order_refunds r WHERE r.order_reference = ?3) >= ?4
              AND NOT EXISTS (
                SELECT 1 FROM orders o2
                WHERE o2.user_id = ?1 AND o2.course_id = ?2 AND o2.status = 'paid' AND o2.reference != ?3
                  AND COALESCE(o2.note, '') != 'refunded'
                  AND (SELECT COALESCE(SUM(r2.amount_kobo), 0) FROM order_refunds r2 WHERE r2.order_reference = o2.reference) < o2.amount_kobo
              )`).bind(o.user_id, o.course_id, ref, o.amount_kobo),
            env.DB.prepare("SELECT COALESCE(SUM(amount_kobo), 0) AS total FROM order_refunds WHERE order_reference = ?").bind(ref),
          ]);
          const totalRefunded = res[3]?.results?.[0]?.total || 0;
          if (totalRefunded >= o.amount_kobo) {
            await audit(env, o.user_id, "payment_refunded", `${ref} ${totalRefunded}/${o.amount_kobo} ${o.course_title}`);
          } else if (!rid && !res[0]?.meta?.changes) {
            // Paystack's documented refund event has no id and can have an empty refund_reference. Without either, a second
            // refund of the same amount looks exactly like the first notice sent twice. Do not guess: count it once, and
            // ask staff to compare with Paystack.
            await env.DB.prepare("UPDATE orders SET note = note || ?1 WHERE reference = ?2 AND note LIKE 'partial_refund:%' AND note NOT LIKE '%' || ?1").bind(REPEAT, ref).run();
            await audit(env, o.user_id, "payment_refund_repeat_check", `${ref} ${amount} received again without a refund id, counted once`);
          } else {
            await audit(env, o.user_id, "payment_partial_refund", `${ref} ${totalRefunded}/${o.amount_kobo} ${o.course_title}`);
          }
        }
      }
    }
  } else if (evt?.event === "charge.dispute.create") {
    const ref = String(evt.data?.transaction?.reference || evt.data?.reference || "");
    if (ref) {
      const o = await env.DB.prepare("SELECT user_id, course_title FROM orders WHERE reference = ?").bind(ref).first();
      if (o) {
        await env.DB.prepare("UPDATE orders SET note='disputed' WHERE reference = ?").bind(ref).run();
        await audit(env, o.user_id, "payment_disputed", `${ref} ${o.course_title}`);
      }
    }
  }
  return new Response("ok", { status: 200 });
}

// ---------- pages ----------
const orderStatus = (o) => o.refunded_kobo >= o.amount_kobo ? "refunded" : o.refunded_kobo > 0 && o.status === "paid" ? "partly refunded" : o.status;
const statusCell = (o) => { const s = orderStatus(o); return `<span class="pill ${s === "paid" ? "free" : ""}">${esc(s)}</span>${s === "partly refunded" ? `<div class="small muted">${ngn(o.refunded_kobo / 100)} refunded</div>` : ""}`; };
// The status already shows refund amounts, so staff only see the part of the note that asks for something.
const staffNote = (n) => n.endsWith(REPEAT) ? "Possible second refund of the same amount. Compare with Paystack." : n === "refund_check_needed" ? "Refund amount not readable. Check in Paystack." : n === "refunded" || n.startsWith("partial_refund:") ? "" : n;

export async function myOrders(env, ctx) {
  await ensureRefundsTable(env);
  const { results } = await env.DB.prepare(`SELECT reference, course_title, amount_kobo, status, created_at, paid_at, ${REFUNDED_KOBO} AS refunded_kobo FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50`).bind(ctx.session.user.id).all();
  const rows = results.map((o) => `<tr><td>${esc(o.course_title)}</td><td>${ngn(o.amount_kobo / 100)}</td><td>${statusCell(o)}</td><td class="small">${esc((o.paid_at || o.created_at).slice(0, 16))}</td><td class="mono">${esc(o.reference)}</td></tr>`).join("");
  return render({ ...ctx, title: "My payments | Zionstand Academy", robots: "noindex", body: `<section class="section"><div class="wrap"><h1 style="font-size:2rem;margin-bottom:16px">My payments</h1><table><tr><th>Item</th><th>Amount</th><th>Status</th><th>Date (UTC)</th><th>Reference</th></tr>${rows || '<tr><td colspan="5" class="muted">No payments yet.</td></tr>'}</table><p class="small muted" style="margin-top:14px">Quote the reference if you ever need help with a payment: <a href="https://zionstand.com/contact/">contact us</a>.</p></div></section>` });
}

export async function adminOrders(env, ctx, subnav, url = null) {
  const pa = pageArgs(url), where = pa.q ? "WHERE (email LIKE ?1 ESCAPE '\\' OR reference LIKE ?1 ESCAPE '\\' OR course_title LIKE ?1 ESCAPE '\\')" : "", bind = pa.q ? [pa.like] : [];
  await ensureRefundsTable(env);
  // Totals cover every matching order, not just this page. Money is what is left after refunds.
  const sums = await env.DB.prepare(`SELECT COUNT(*) AS n, COUNT(CASE WHEN status = 'paid' AND ref_kobo < amount_kobo THEN 1 END) AS paid_n, COALESCE(SUM(CASE WHEN status = 'paid' THEN amount_kobo - ref_kobo END), 0) AS net_kobo, COALESCE(SUM(CASE WHEN status = 'paid' THEN ref_kobo END), 0) AS ref_kobo FROM (SELECT status, amount_kobo, ${REFUNDED_KOBO} AS ref_kobo FROM orders ${where})`).bind(...bind).first();
  const { results } = await env.DB.prepare(`SELECT reference, email, course_title, amount_kobo, status, note, created_at, paid_at, ${REFUNDED_KOBO} AS refunded_kobo FROM orders ${where} ORDER BY id DESC LIMIT ${pa.per} OFFSET ${pa.offset}`).bind(...bind).all();
  const mode = payMode(env);
  const money = (k) => (k > 0 ? ngn(k / 100) : "&#8358;0"); // ngn(0) reads "Free"
  return render({ ...ctx, title: "Orders | Academy", robots: "noindex", body: `<section class="section"><div class="wrap">${subnav}<h1 style="font-size:2rem;margin-bottom:6px">Orders</h1><p class="muted" style="margin-bottom:14px">Payments: <b>${mode === "off" ? "not set up (add the PAYSTACK_SECRET_KEY secret)" : mode === "test" ? "TEST mode (no real money)" : "LIVE"}</b> &middot; ${sums.paid_n} paid, ${money(sums.net_kobo)} received${sums.ref_kobo ? ` after ${money(sums.ref_kobo)} in refunds` : ""}${pa.q ? ", for this search" : ""}. Refunds are made in the Paystack dashboard. A full refund ends the access that payment gave automatically. A partial refund, or access you granted yourself, stays until you remove it on the course page.</p>${searchBox("/admin/orders", pa.q, "Search email, reference or course")}<table><tr><th>When (UTC)</th><th>Student</th><th>Course</th><th>Amount</th><th>Status</th><th>Reference</th></tr>${results.map((o) => `<tr><td class="small">${esc((o.paid_at || o.created_at).slice(0, 16))}</td><td>${esc(o.email)}</td><td>${esc(o.course_title)}</td><td>${ngn(o.amount_kobo / 100)}</td><td>${statusCell(o)}${staffNote(o.note) ? `<div class="small muted">${esc(staffNote(o.note))}</div>` : ""}</td><td class="mono">${esc(o.reference)}</td></tr>`).join("") || '<tr><td colspan="6" class="muted">No orders yet.</td></tr>'}</table>${pager("/admin/orders", pa, sums.n)}</div></section>` });
}
