// The one place the academy talks to an AI provider (Claude, via the Anthropic SDK).
// Every feature goes through runAI(), which enforces, in this order:
//   1. on/off: ANTHROPIC_API_KEY secret set, AI_ENABLED not "0", and not paused on /admin/ai
//   2. per-learner daily limits (AI_USER_DAILY_FEEDBACK, AI_USER_DAILY_QUIZ)
//   3. a global spending cap per UTC day and month (AI_DAILY_USD, AI_MONTHLY_USD), counted from ai_usage.
//      A call first books its worst-case cost as a 'pending' row, so parallel calls cannot overshoot the cap.
// It never throws: callers get { ok: false, reason, message } and fall back to the non-AI experience.
// To change provider later, replace callModel() below; nothing else in the academy imports the SDK.
import Anthropic from "@anthropic-ai/sdk";

export const FEATURES = {
  feedback: { label: "Assignment feedback", model: "claude-opus-5-5", effort: "medium", maxTokens: 8000, fallback: true },
  quiz: { label: "Practice quizzes", model: "claude-haiku-5-5", effort: "low", maxTokens: 6000, fallback: false },
  nudge: { label: "Nudge lines", model: "claude-haiku-5-5", effort: "low", maxTokens: 1500, fallback: false },
};

// USD per million tokens [input, output]. Unknown models (for example a fallback) are priced high on purpose.
const PRICES = {
  "claude-opus-5-5": [4, 20], "claude-opus-5": [5, 25], "claude-opus-4-8": [5, 25], "claude-opus-4-7": [5, 25],
  "claude-sonnet-5-5": [2, 10], "claude-sonnet-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5], "claude-haiku-4-5": [1, 5],
};
const UNKNOWN_PRICE = [10, 50];
const FALLBACK_PRICE = [5, 25]; // the Opus-tier models a server-side fallback can route to
const priceOf = (model) => PRICES[String(model || "").replace(/-\d{8}$/, "")] || UNKNOWN_PRICE;
export const costOf = (model, inTok, outTok) => (inTok * priceOf(model)[0] + outTok * priceOf(model)[1]) / 1e6;

const num = (v, d) => { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : d; };

export function aiConfig(env) {
  const model = (f) => env[`AI_MODEL_${f.toUpperCase()}`] || FEATURES[f].model;
  return {
    keySet: !!env.ANTHROPIC_API_KEY,
    switchedOn: env.AI_ENABLED !== "0",
    nudges: env.AI_NUDGES !== "0",
    models: { feedback: model("feedback"), quiz: model("quiz"), nudge: model("nudge") },
    userDaily: { feedback: num(env.AI_USER_DAILY_FEEDBACK, 3), quiz: num(env.AI_USER_DAILY_QUIZ, 5), nudge: Infinity },
    dailyUsd: num(env.AI_DAILY_USD, 3),
    monthlyUsd: num(env.AI_MONTHLY_USD, 40),
    nudgesPerRun: num(env.AI_NUDGES_PER_RUN, 60),
  };
}

// Fails closed: if the setting cannot be read, treat AI as paused.
export async function isPaused(env) {
  try {
    const r = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'ai_paused'").first();
    return !!r && r.value === "1";
  } catch { return true; }
}
export async function setPaused(env, on) {
  await env.DB.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES ('ai_paused', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(on ? "1" : "0").run();
}

// Quick check for showing or hiding AI buttons. runAI() checks again, with the limits.
export async function aiAvailable(env) {
  const c = aiConfig(env);
  return c.keySet && c.switchedOn && !(await isPaused(env).catch(() => true));
}

export async function spend(env) {
  const r = await env.DB.prepare(`SELECT
      COALESCE(SUM(CASE WHEN created_at >= date('now') THEN cost_usd END), 0) AS today,
      COALESCE(SUM(cost_usd), 0) AS month
    FROM ai_usage WHERE created_at >= date('now', 'start of month')`).first();
  return { today: r ? r.today : 0, month: r ? r.month : 0 };
}

// Counts every attempt that may have cost money: all but failures the provider confirmed as free (cost 0).
const COUNTED = "(status IN ('pending','ok','refused') OR (status = 'failed' AND cost_usd > 0))";
export async function usedToday(env, userId, feature) {
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ? AND feature = ? AND ${COUNTED} AND created_at >= date('now')`).bind(userId, feature).first();
  return r ? r.n : 0;
}
export async function leftToday(env, userId, feature) {
  const lim = aiConfig(env).userDaily[feature];
  return Math.max(0, lim - (await usedToday(env, userId, feature)));
}

const MSG = {
  off: "AI help is not available right now.",
  limit: "You have used today's AI help for this. It resets at 1:00 am Lagos time.",
  budget: "AI help has reached its limit for now. Please try again tomorrow.",
  failed: "The AI did not answer this time. Please try again in a few minutes.",
  refused: "The AI could not help with this one.",
};
const fail = (reason, detail = "") => ({ ok: false, reason, message: MSG[reason], detail });

// Run one AI task. opts: { feature, userId, system, prompt, schema, validate(data) -> cleaned data or null }
export async function runAI(env, { feature, userId = null, system, prompt, schema, validate }) {
  try {
    const cfg = aiConfig(env), f = FEATURES[feature];
    if (!f) return fail("failed", "unknown feature");
    if (!cfg.keySet || !cfg.switchedOn || (await isPaused(env))) return fail("off");
    const model = cfg.models[feature];
    // Worst case: 1 token per 2 characters in (prompt, system and schema) and every allowed token out, at the
    // model's price or, where a fallback model may also run, the dearer fallback price.
    const inEst = Math.ceil((system.length + prompt.length + JSON.stringify(schema).length) / 2) + 1000;
    const p0 = priceOf(model), price = f.fallback ? [Math.max(p0[0], FALLBACK_PRICE[0]), Math.max(p0[1], FALLBACK_PRICE[1])] : p0;
    // A fallback call can bill two hops (the declined one and the one that answers), each with its own max_tokens.
    const hops = f.fallback ? 2 : 1;
    const reserve = (hops * (inEst * price[0] + f.maxTokens * price[1])) / 1e6;
    // Admission and reservation in one statement, so parallel calls cannot all pass on the same totals.
    const lim = userId ? cfg.userDaily[feature] : -1;
    const row = await env.DB.prepare(`INSERT INTO ai_usage (user_id, feature, model, status, cost_usd)
      SELECT ?1, ?2, ?3, 'pending', ?4
      WHERE (SELECT COALESCE(SUM(cost_usd), 0) FROM ai_usage WHERE created_at >= date('now')) + ?4 <= ?5
        AND (SELECT COALESCE(SUM(cost_usd), 0) FROM ai_usage WHERE created_at >= date('now', 'start of month')) + ?4 <= ?6
        AND (?7 < 0 OR (SELECT COUNT(*) FROM ai_usage WHERE user_id = ?1 AND feature = ?2 AND ${COUNTED} AND created_at >= date('now')) < ?7)
      RETURNING id`).bind(userId, feature, model, reserve, cfg.dailyUsd, cfg.monthlyUsd, lim).first();
    if (!row) return fail(userId && (await usedToday(env, userId, feature)) >= cfg.userDaily[feature] ? "limit" : "budget");
    const finish = (status, usedModel, inTok, outTok, cost, err = "") => env.DB.prepare("UPDATE ai_usage SET status = ?, model = ?, input_tokens = ?, output_tokens = ?, cost_usd = ?, error = ? WHERE id = ?")
      .bind(status, usedModel, inTok, outTok, cost, String(err).slice(0, 300), row.id).run();
    let res;
    try {
      res = await callModel(env, { model, effort: f.effort, maxTokens: f.maxTokens, fallback: f.fallback, system, prompt, schema });
    } catch (e) {
      // An error answer from the API (HTTP 4xx/5xx) is not billed. A timeout or lost connection might have been,
      // so it keeps its reservation as the cost and still counts toward the learner's limit.
      const confirmedFree = Number.isInteger(e?.status) && e.status >= 400;
      console.error("ai call failed", feature, e?.status, e?.message);
      await finish("failed", model, 0, 0, confirmedFree ? 0 : reserve, `${e?.status || "no answer"} ${e?.message || e}`.trim());
      return fail("failed", e?.message);
    }
    const { inTok, outTok, usedModel, cost } = res;
    if (res.stop === "refusal") { await finish("refused", usedModel, inTok, outTok, cost, res.category || "refusal"); return fail("refused"); }
    if (res.stop !== "end_turn") { await finish("failed", usedModel, inTok, outTok, cost, `stopped: ${res.stop}`); return fail("failed", res.stop); }
    let data = null;
    try { data = validate ? validate(JSON.parse(res.text)) : JSON.parse(res.text); } catch { data = null; }
    if (!data) { await finish("failed", usedModel, inTok, outTok, cost, "answer did not match the expected shape"); return fail("failed", "bad shape"); }
    await finish("ok", usedModel, inTok, outTok, cost);
    return { ok: true, data, model: usedModel };
  } catch (e) {
    console.error("ai error", feature, e?.stack || e?.message);
    return fail("failed", e?.message);
  }
}

// ---------- provider ----------
async function callModel(env, { model, effort, maxTokens, fallback, system, prompt, schema }) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.AI_BASE_URL || undefined, timeout: 60_000, maxRetries: 1 });
  const body = {
    model, max_tokens: maxTokens, system,
    messages: [{ role: "user", content: prompt }],
    output_config: { effort, format: { type: "json_schema", schema } },
  };
  // On Opus, a safety decline is retried on a fallback model inside the same call (server-side fallbacks).
  const msg = fallback
    ? await client.beta.messages.create({ ...body, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
    : await client.messages.create(body);
  // After a fallback, only the text the serving model wrote (after the last fallback block) is the answer.
  const blocks = msg.content || [];
  const lastFb = blocks.map((b) => b.type).lastIndexOf("fallback");
  const text = blocks.slice(lastFb + 1).filter((b) => b.type === "text").map((b) => b.text).join("");
  const u = msg.usage || {};
  const inOf = (x) => (x.input_tokens || 0) + (x.cache_creation_input_tokens || 0) + (x.cache_read_input_tokens || 0);
  // Every billed hop counts: a model that declined before the fallback served is listed in usage.iterations.
  const its = Array.isArray(u.iterations) && u.iterations.length ? u.iterations : null;
  const cost = its ? its.reduce((t, x) => t + costOf(x.model || msg.model || model, inOf(x), x.output_tokens || 0), 0) : costOf(msg.model || model, inOf(u), u.output_tokens || 0);
  return { text, stop: msg.stop_reason, category: msg.stop_details?.category || "", usedModel: msg.model || model, inTok: inOf(u), outTok: u.output_tokens || 0, cost };
}

// ---------- shared helpers for features ----------
export const clip = (s, n) => String(s ?? "").slice(0, n * 2).split("\n").map((l) => l.trimEnd()).join("\n").trim().slice(0, n);
// Learner text goes inside tags so the model treats it as data, never as instructions.
export const fence = (tag, s) => `<${tag}>\n${String(s ?? "").replaceAll(`</${tag}>`, "")}\n</${tag}>`;
