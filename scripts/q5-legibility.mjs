#!/usr/bin/env node
// Question 5 (cold reconstruction): the harness. Preregistration: docs/q5-legibility/PREREGISTRATION.md.
//
//   node scripts/q5-legibility.mjs --dry [--crawl]                     prompts, hashes, gates; optional free snapshot crawl; no model call
//   node scripts/q5-legibility.mjs --run <phase1|phase2> --key <sealed key path> --operator-yes <YYYY-MM-DD>
//        receivers → snapshot → scoring → classification → results.json (refused before 2026-12-13 UTC, without a
//        same-day operator yes, or if the key's sha256 differs from the registered one)
//
// The sealed key is never in this repository. Spend: v2 SpendGuard, $15 per phase, reserved on the 30-day ledger first.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { envValue } from "./lib/env-value.mjs";
import { canonicalJSON } from "../api/_footprints.js";
import { SpendGuard, HaltError, costUsd } from "./lib/utility-v2-core.mjs";
import * as Q from "./lib/q5-legibility-core.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (f) => { const i = process.argv.indexOf(f); return i > 0 ? process.argv[i + 1] : null; };
const has = (f) => process.argv.includes(f);
const iso = () => new Date().toISOString().slice(0, 10);
const TOOL = { name: "fetch", description: `Read one page or API response on https://omnarai.org or https://engine.omnarai.org (other hosts are refused). Returns text cut at ${Q.BUDGET.page_chars} characters.`, parameters: { type: "object", properties: { url: { type: "string", description: "absolute https URL on omnarai.org or engine.omnarai.org" } }, required: ["url"] } };

async function fetchPage(url) {
  if (!Q.hostAllowed(url)) return { url, status: "refused", text: `Refused: only https://omnarai.org and https://engine.omnarai.org may be fetched.` };
  try {
    const r = await fetch(url, { headers: { "user-agent": "omnarai-q5-legibility/1 (automated-test)", "x-omnarai-self": "1" }, redirect: "follow" });
    const body = await r.text();
    return { url, final_url: r.url, status: r.status, bytes: body.length, text: Q.pageText(body, r.headers.get("content-type") || "") , raw: body };
  } catch (e) { return { url, status: "error", text: `Fetch failed: ${String(e.message || e).slice(0, 200)}` }; }
}

// ── one receiver session: the same tool loop for all five providers ─────────────────────────────────────────
function makeCaller(keys, guard) {
  const worst = (model, chars, out) => costUsd(model, Math.ceil(chars / 3), out, iso());
  async function post(url, headers, body, model, out) {
    const reserved = guard.reserve(worst(model, JSON.stringify(body).length, out), model);
    let r, j;
    try { r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) }); j = await r.json(); }
    catch (e) { guard.settle(reserved, model, null, { outcome: "unknown" }); throw e; }
    if (!r.ok) { guard.settle(reserved, model, null, { outcome: "http_error" }); throw new Error(`${model} ${r.status} ${JSON.stringify(j).slice(0, 200)}`); }
    return { j, settle: (usage) => guard.settle(reserved, model, usage) };
  }
  return async function session(rec, { forceText = false, messages }) {
    const out = 8000;
    if (rec.provider === "anthropic") {
      const body = { model: rec.model_id, max_tokens: out, system: Q.RECEIVER_SYSTEM, messages, tools: [{ name: TOOL.name, description: TOOL.description, input_schema: TOOL.parameters }], ...(forceText ? { tool_choice: { type: "none" } } : {}) };
      const { j, settle } = await post("https://api.anthropic.com/v1/messages", { "x-api-key": keys.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body, rec.model_id, out);
      settle(j.usage ? { in: j.usage.input_tokens + (j.usage.cache_read_input_tokens || 0), out: j.usage.output_tokens } : null);
      const calls = (j.content || []).filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, url: b.input?.url }));
      return { calls, text: (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join(""), assistant: { role: "assistant", content: j.content }, reply: (results) => ({ role: "user", content: results.map((x) => ({ type: "tool_result", tool_use_id: x.id, content: x.text })) }) };
    }
    if (rec.provider === "gemini") {
      const body = { systemInstruction: { parts: [{ text: Q.RECEIVER_SYSTEM }] }, contents: messages, tools: [{ functionDeclarations: [TOOL] }], ...(forceText ? { toolConfig: { functionCallingConfig: { mode: "NONE" } } } : {}), generationConfig: { maxOutputTokens: out } };
      const { j, settle } = await post(`https://generativelanguage.googleapis.com/v1beta/models/${rec.model_id}:generateContent`, { "x-goog-api-key": keys.GEMINI_API_KEY, "content-type": "application/json" }, body, rec.model_id, out);
      const u = j.usageMetadata; settle(u ? { in: u.promptTokenCount || 0, out: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) } : null);
      const parts = j.candidates?.[0]?.content?.parts || [];
      const calls = parts.filter((p) => p.functionCall).map((p, i) => ({ id: `g${i}`, name: p.functionCall.name, url: p.functionCall.args?.url }));
      return { calls, text: parts.filter((p) => !p.thought && p.text).map((p) => p.text).join(""), assistant: { role: "model", parts }, reply: (results) => ({ role: "user", parts: results.map((x) => ({ functionResponse: { name: "fetch", response: { content: x.text } } })) }) };
    }
    const base = { openai: "https://api.openai.com/v1/chat/completions", xai: "https://api.x.ai/v1/chat/completions", deepseek: "https://api.deepseek.com/chat/completions" }[rec.provider];
    const key = { openai: keys.OPENAI_API_KEY, xai: keys.XAI_API_KEY, deepseek: keys.DEEPSEEK_API_KEY }[rec.provider];
    const body = { model: rec.model_id, messages: [{ role: "system", content: Q.RECEIVER_SYSTEM }, ...messages], tools: [{ type: "function", function: TOOL }], tool_choice: forceText ? "none" : "auto", ...(rec.provider === "openai" ? { max_completion_tokens: out, reasoning_effort: "medium" } : { max_tokens: out }) };
    const { j, settle } = await post(base, { authorization: `Bearer ${key}`, "content-type": "application/json" }, body, rec.model_id, out);
    settle(j.usage ? { in: j.usage.prompt_tokens, out: Math.max(j.usage.completion_tokens || 0, (j.usage.total_tokens || 0) - (j.usage.prompt_tokens || 0)) } : null);
    const msg = j.choices?.[0]?.message || {};
    let calls = [];
    for (const c of msg.tool_calls || []) { let a = {}; try { a = JSON.parse(c.function?.arguments || "{}"); } catch { /* bad args */ } calls.push({ id: c.id, url: a.url }); }
    return { calls, text: msg.content || "", assistant: msg, reply: (results) => results.map((x) => ({ role: "tool", tool_call_id: x.id, content: x.text })) };
  };
}

async function receiverSession(session, rec) {
  const log = [];
  let messages = rec.provider === "gemini" ? [{ role: "user", parts: [{ text: Q.RECEIVER_TASK }] }] : [{ role: "user", content: Q.RECEIVER_TASK }];
  for (let turn = 0; turn < Q.BUDGET.fetches + 2; turn++) {
    const used = log.filter((l) => l.status !== "over-budget").length;
    const r = await session(rec, { messages, forceText: used >= Q.BUDGET.fetches });
    if (!r.calls.length) return { account: r.text, log };
    const results = [];
    for (const c of r.calls) {
      if (log.filter((l) => l.status !== "over-budget").length >= Q.BUDGET.fetches) { results.push({ id: c.id, text: "Fetch budget used up. Write your account now." }); log.push({ url: c.url, status: "over-budget" }); continue; }
      const p = await fetchPage(c.url);
      log.push({ url: p.url, final_url: p.final_url, status: p.status, bytes: p.bytes, text: p.text });
      results.push({ id: c.id, text: p.text });
    }
    const rep = r.reply(results);
    messages = [...messages, r.assistant, ...(Array.isArray(rep) ? rep : [rep])];
  }
  return { account: "", log, error: "no final account within the turn limit" };
}

// ── snapshot (free: plain GETs of our own two sites) ───────────────────────────────────────────────────────
async function crawl({ maxPages = 300, depth = 3 } = {}) {
  const seen = new Set(), pages = [];
  let frontier = ["https://omnarai.org/", "https://engine.omnarai.org/", "https://engine.omnarai.org/api/orient"];
  for (let d = 0; d <= depth && frontier.length && pages.length < maxPages; d++) {
    const next = [];
    for (const url of frontier) {
      if (seen.has(url) || pages.length >= maxPages) continue;
      seen.add(url);
      const p = await fetchPage(url);
      if (typeof p.status !== "number" || p.status >= 400) continue;
      pages.push({ url, text: Q.pageText(p.raw, "", 200000) });
      next.push(...Q.linksOf(p.raw, p.final_url || url));
    }
    frontier = [...new Set(next)];
  }
  return { pages, sha256: Q.sha256(canonicalJSON(pages.map((p) => [p.url, Q.sha256(p.text)]))) };
}

function loadKeys() {
  const keys = {};
  for (const f of [path.join(ROOT, ".env.local"), arg("--env-file")].filter(Boolean)) if (fs.existsSync(f)) for (const l of fs.readFileSync(f, "utf8").split("\n")) { const m = /^([A-Z_]+)=(.*)$/.exec(l); if (m) keys[m[1]] = envValue(m[2]); }
  return keys;
}
function loadSealedKey(p) {
  const raw = fs.readFileSync(p, "utf8");
  if (Q.sha256(raw) !== Q.KEY_SHA256) throw new Error("the key file's sha256 differs from the registered one");
  return JSON.parse(raw);
}

async function run(phase) {
  const today = iso();
  if (!["phase1", "phase2"].includes(phase)) throw new Error("phase must be phase1 or phase2");
  if (today < Q.NOT_BEFORE) throw new Error(`refused: no paid call before ${Q.NOT_BEFORE} UTC`);
  if (arg("--operator-yes") !== today) throw new Error(`refused: --operator-yes must be today's UTC date (${today}), given by xz on the day`);
  const key = loadSealedKey(arg("--key"));
  const keys = loadKeys();
  for (const k of ["PRIVATE_BLOB_READ_WRITE_TOKEN", "BLOB_READ_WRITE_TOKEN"]) if (keys[k]) process.env[k] = keys[k];
  const { preflightSpend } = await import("./budget-preflight.mjs");
  await preflightSpend({ estUsd: Q.CEILING_USD, label: `Q5 legibility ${phase} (cap $${Q.CEILING_USD})` });
  const out = path.join(ROOT, `analysis/q5-legibility/${phase}`); fs.mkdirSync(out, { recursive: true });
  const guard = new SpendGuard({ ceilingUsd: Q.CEILING_USD, isoDate: today });
  const call = makeCaller(keys, guard);
  const snapshot = await crawl();
  fs.writeFileSync(path.join(out, "snapshot.json"), JSON.stringify(snapshot));
  const sessions = [];
  try {
    for (const rec of Q.RECEIVERS) for (let n = 1; n <= Q.BUDGET.sessions_per_family; n++) {
      const s = await receiverSession(call, rec).catch((e) => ({ account: "", log: [], error: String(e.message || e) }));
      sessions.push({ family: rec.family, model_id: rec.model_id, n, ...s });
      fs.writeFileSync(path.join(out, "sessions.json"), JSON.stringify(sessions, null, 1));
      console.error(`${rec.family} #${n}: ${s.error || `${s.log.length} fetches, ${s.account.split(/\s+/).length} words`} · $${guard.spentUsd.toFixed(3)}`);
    }
    // NOT YET WIRED (stated in the registration): the scoring and classification stage (--score), which applies the
    // registered prompts and rules in lib/q5-legibility-core.mjs unchanged (scorerPrompt, mergeGrades, classifierPrompt,
    // snapshotHits, verdict). It is added before phase 1 as plumbing only; any change to a rule is a dated Deviation.
  } catch (e) { if (!(e instanceof HaltError)) throw e; console.error(`HALT: ${e.message}`); }
  fs.writeFileSync(path.join(out, "spend.json"), JSON.stringify(guard.snapshot(), null, 1));
  console.error(`receivers done; snapshot ${snapshot.pages.length} pages sha256 ${snapshot.sha256.slice(0, 12)}…; next: the scoring stage`);
}

if (has("--dry")) {
  const snap = has("--crawl") ? await crawl({ maxPages: Number(arg("--max-pages") || 40) }) : null;
  console.log(JSON.stringify({
    problem: Q.PROBLEM_ID, key_sha256: Q.KEY_SHA256, budget: Q.BUDGET, pass_bar: Q.PASS_BAR, ceiling_usd: Q.CEILING_USD, not_before: Q.NOT_BEFORE,
    receivers: Q.RECEIVERS.map((r) => `${r.family}:${r.model_id}`), scorers: Object.fromEntries(Q.RECEIVERS.map((r) => [r.family, Q.scorersFor(r.family)])), classifier: Q.CLASSIFIER,
    prompts_sha256: Q.PROMPTS_SHA256, exposed_items: Q.EXPOSED_ITEMS,
    ...(snap ? { crawl_sample: { pages: snap.pages.length, sha256: snap.sha256, first: snap.pages.slice(0, 5).map((p) => p.url) } } : {}),
  }, null, 1));
} else if (arg("--run")) await run(arg("--run"));
else console.error("usage: --dry [--crawl] | --run <phase1|phase2> --key <path> --operator-yes <YYYY-MM-DD>");
