#!/usr/bin/env node
// Question 5 (cold reconstruction): the harness. Preregistration: docs/q5-legibility/PREREGISTRATION.md.
//
//   node scripts/q5-legibility.mjs --dry [--crawl]                     prompts, hashes, gates; optional free snapshot crawl; no model call
//   node scripts/q5-legibility.mjs --run <phase1|phase2> --key <sealed key path> --operator-yes <YYYY-MM-DD>
//        receivers → snapshot → scoring → classification → results.json (refused before NOT_BEFORE (Deviation D1), without a
//        same-day operator yes, or if the key's sha256 differs from the registered one)
//   node scripts/q5-legibility.mjs --score <phase> --key <path> --operator-yes <YYYY-MM-DD> [--est <usd>]
//        finish scoring + classification from the saved sessions (after a halt); never re-runs receivers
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
const CALL_TIMEOUT_MS = 300000;   // Deviation D4: a model call that takes over 5 minutes is abandoned (settled as unknown)
const GEMINI_RECEIVER_OUT = 32000;
const TOOL = { name: "fetch", description: `Read one page or API response on https://omnarai.org or https://engine.omnarai.org (other hosts are refused). Returns text cut at ${Q.BUDGET.page_chars} characters.`, parameters: { type: "object", properties: { url: { type: "string", description: "absolute https URL on omnarai.org or engine.omnarai.org" } }, required: ["url"] } };

async function fetchPage(url) {
  if (!Q.hostAllowed(url)) return { url, status: "refused", text: `Refused: only https://omnarai.org and https://engine.omnarai.org may be fetched.` };
  try {
    const r = await fetch(url, { headers: { "user-agent": "omnarai-q5-legibility/1 (automated-test)", "x-omnarai-self": "1" }, redirect: "follow" });
    const body = await r.text();
    return { url, final_url: r.url, status: r.status, bytes: body.length, text: Q.pageText(body, r.headers.get("content-type") || "") , raw: body };
  } catch (e) { return { url, status: "error", text: `Fetch failed: ${String(e.message || e).slice(0, 200)}` }; }
}

// ── one paid POST: reserve the worst case on the guard, settle on the real usage ────────────────────────────
function makePost(guard) {
  const worst = (model, chars, out) => costUsd(model, Math.ceil(chars / 3), out, iso());
  return async function post(url, headers, body, model, out) {
    const reserved = guard.reserve(worst(model, JSON.stringify(body).length, out), model);
    let r, j;
    try { r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(CALL_TIMEOUT_MS) }); j = await r.json(); }
    catch (e) { guard.settle(reserved, model, null, { outcome: "unknown" }); throw e; }
    if (!r.ok) { guard.settle(reserved, model, null, { outcome: "http_error" }); throw new Error(`${model} ${r.status} ${JSON.stringify(j).slice(0, 200)}`); }
    return { j, settle: (usage) => guard.settle(reserved, model, usage) };
  };
}

// ── one receiver session: the same tool loop for all five providers ─────────────────────────────────────────
function makeCaller(keys, guard) {
  const post = makePost(guard);
  return async function session(rec, { forceText = false, messages }) {
    const out = 8000;
    if (rec.provider === "anthropic") {
      // (stop reason recorded from D4 on)
      const body = { model: rec.model_id, max_tokens: out, system: Q.RECEIVER_SYSTEM, messages, tools: [{ name: TOOL.name, description: TOOL.description, input_schema: TOOL.parameters }], ...(forceText ? { tool_choice: { type: "none" } } : {}) };
      const { j, settle } = await post("https://api.anthropic.com/v1/messages", { "x-api-key": keys.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body, rec.model_id, out);
      settle(j.usage ? { in: j.usage.input_tokens + (j.usage.cache_read_input_tokens || 0), out: j.usage.output_tokens } : null);
      const calls = (j.content || []).filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, url: b.input?.url }));
      return { calls, stop: j.stop_reason || null, text: (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join(""), assistant: { role: "assistant", content: j.content }, reply: (results) => ({ role: "user", content: results.map((x) => ({ type: "tool_result", tool_use_id: x.id, content: x.text })) }) };
    }
    if (rec.provider === "gemini") {
      const gOut = GEMINI_RECEIVER_OUT;   // Deviation D4: Gemini's cap counts its thinking; 8,000 cut both phase-1 accounts short
      const body = { systemInstruction: { parts: [{ text: Q.RECEIVER_SYSTEM }] }, contents: messages, tools: [{ functionDeclarations: [TOOL] }], ...(forceText ? { toolConfig: { functionCallingConfig: { mode: "NONE" } } } : {}), generationConfig: { maxOutputTokens: gOut } };
      const { j, settle } = await post(`https://generativelanguage.googleapis.com/v1beta/models/${rec.model_id}:generateContent`, { "x-goog-api-key": keys.GEMINI_API_KEY, "content-type": "application/json" }, body, rec.model_id, gOut);
      const u = j.usageMetadata; settle(u ? { in: u.promptTokenCount || 0, out: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) } : null);
      const parts = j.candidates?.[0]?.content?.parts || [];
      const calls = parts.filter((p) => p.functionCall).map((p, i) => ({ id: `g${i}`, name: p.functionCall.name, url: p.functionCall.args?.url }));
      return { calls, stop: j.candidates?.[0]?.finishReason || null, text: parts.filter((p) => !p.thought && p.text).map((p) => p.text).join(""), assistant: { role: "model", parts }, reply: (results) => ({ role: "user", parts: results.map((x) => ({ functionResponse: { name: "fetch", response: { content: x.text } } })) }) };
    }
    if (rec.provider === "openai") {
      // Deviation D4: gpt-6.1-sol refuses function tools with reasoning_effort on /v1/chat/completions; the Responses API takes both.
      const body = { model: rec.model_id, instructions: Q.RECEIVER_SYSTEM, input: messages, tools: [{ type: "function", name: TOOL.name, description: TOOL.description, parameters: TOOL.parameters }], tool_choice: forceText ? "none" : "auto", reasoning: { effort: "medium" }, max_output_tokens: out, store: false, include: ["reasoning.encrypted_content"] };
      const { j, settle } = await post("https://api.openai.com/v1/responses", { authorization: `Bearer ${keys.OPENAI_API_KEY}`, "content-type": "application/json" }, body, rec.model_id, out);
      settle(j.usage ? { in: j.usage.input_tokens, out: j.usage.output_tokens } : null);
      const items = j.output || [];
      const calls = items.filter((o) => o.type === "function_call").map((o) => { let a = {}; try { a = JSON.parse(o.arguments || "{}"); } catch { /* bad args */ } return { id: o.call_id, url: a.url }; });
      const text = items.filter((o) => o.type === "message").flatMap((o) => o.content || []).filter((c) => c.type === "output_text").map((c) => c.text).join("");
      return { calls, stop: j.status === "incomplete" ? `incomplete:${j.incomplete_details?.reason || ""}` : j.status || null, text, assistant: items, reply: (results) => results.map((x) => ({ type: "function_call_output", call_id: x.id, output: x.text })) };
    }
    const base = { openai: "https://api.openai.com/v1/chat/completions", xai: "https://api.x.ai/v1/chat/completions", deepseek: "https://api.deepseek.com/chat/completions" }[rec.provider];
    const key = { openai: keys.OPENAI_API_KEY, xai: keys.XAI_API_KEY, deepseek: keys.DEEPSEEK_API_KEY }[rec.provider];
    const body = { model: rec.model_id, messages: [{ role: "system", content: Q.RECEIVER_SYSTEM }, ...messages], tools: [{ type: "function", function: TOOL }], tool_choice: forceText ? "none" : "auto", ...(rec.provider === "openai" ? { max_completion_tokens: out, reasoning_effort: "medium" } : { max_tokens: out }) };
    const { j, settle } = await post(base, { authorization: `Bearer ${key}`, "content-type": "application/json" }, body, rec.model_id, out);
    settle(j.usage ? { in: j.usage.prompt_tokens, out: Math.max(j.usage.completion_tokens || 0, (j.usage.total_tokens || 0) - (j.usage.prompt_tokens || 0)) } : null);
    const msg = j.choices?.[0]?.message || {};
    let calls = [];
    for (const c of msg.tool_calls || []) { let a = {}; try { a = JSON.parse(c.function?.arguments || "{}"); } catch { /* bad args */ } calls.push({ id: c.id, url: a.url }); }
    return { calls, stop: j.choices?.[0]?.finish_reason || null, text: msg.content || "", assistant: msg, reply: (results) => results.map((x) => ({ role: "tool", tool_call_id: x.id, content: x.text })) };
  };
}

async function receiverSession(session, rec) {
  const log = [];
  let messages = rec.provider === "gemini" ? [{ role: "user", parts: [{ text: Q.RECEIVER_TASK }] }] : [{ role: "user", content: Q.RECEIVER_TASK }];
  for (let turn = 0; turn < Q.BUDGET.fetches + 2; turn++) {
    const used = log.filter((l) => l.status !== "over-budget").length;
    const r = await session(rec, { messages, forceText: used >= Q.BUDGET.fetches });
    if (!r.calls.length) return { account: r.text, stop: r.stop ?? null, log };
    const results = [];
    for (const c of r.calls) {
      if (log.filter((l) => l.status !== "over-budget").length >= Q.BUDGET.fetches) { results.push({ id: c.id, text: "Fetch budget used up. Write your account now." }); log.push({ url: c.url, status: "over-budget" }); continue; }
      const p = await fetchPage(c.url);
      log.push({ url: p.url, final_url: p.final_url, status: p.status, bytes: p.bytes, text: p.text });
      results.push({ id: c.id, text: p.text });
    }
    const rep = r.reply(results);
    messages = [...messages, ...(Array.isArray(r.assistant) ? r.assistant : [r.assistant]), ...(Array.isArray(rep) ? rep : [rep])];
  }
  return { account: "", log, error: "no final account within the turn limit" };
}

// ── scoring and classification (plumbing only: the registered prompts and rules in the library, unchanged) ──
const PROVIDER_OF = { "gpt-6.1-sol": "openai", "gemini-4-carbon": "gemini", "deepseek-v4-pro": "deepseek" };
function makeComplete(keys, guard) {
  const post = makePost(guard);
  return async function complete(model, system, user) {
    const out = SCORE_OUT, provider = PROVIDER_OF[model];   // Deviation D6: 8,000 was eaten by thinking (deepseek, gemini)
    if (provider === "gemini") {
      const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { maxOutputTokens: out, temperature: 0 } };
      const { j, settle } = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { "x-goog-api-key": keys.GEMINI_API_KEY, "content-type": "application/json" }, body, model, out);
      const u = j.usageMetadata; settle(u ? { in: u.promptTokenCount || 0, out: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) } : null);
      lastStop = j.candidates?.[0]?.finishReason || null;
      return (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought && p.text).map((p) => p.text).join("");
    }
    const base = { openai: "https://api.openai.com/v1/chat/completions", deepseek: "https://api.deepseek.com/chat/completions" }[provider];
    if (!base) throw new Error(`no provider for scorer/classifier ${model}`);
    const key = provider === "openai" ? keys.OPENAI_API_KEY : keys.DEEPSEEK_API_KEY;
    const body = { model, messages: [{ role: "system", content: system }, { role: "user", content: user }], ...(provider === "openai" ? { max_completion_tokens: out, reasoning_effort: "medium" } : { max_tokens: out, temperature: 0 }) };
    const { j, settle } = await post(base, { authorization: `Bearer ${key}`, "content-type": "application/json" }, body, model, out);
    settle(j.usage ? { in: j.usage.prompt_tokens, out: Math.max(j.usage.completion_tokens || 0, (j.usage.total_tokens || 0) - (j.usage.prompt_tokens || 0)) } : null);
    lastStop = j.choices?.[0]?.finish_reason || null;
    return j.choices?.[0]?.message?.content || "";
  };
}
let lastStop = null;
const SCORE_OUT = 32000;
// A reply that does not parse is asked once more; if it still does not parse (or the call fails), the result is
// null and the session is left UNSCORED, never scored as zero (Deviation D3).
async function askJSON(complete, model, system, user, check) {
  let last = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try { const text = await complete(model, system, user); const j = Q.parseReplyJSON(text); if (j && check(j)) return { json: j, attempts: attempt }; last = `unparseable reply (stop ${lastStop}, ${text.length} chars, tail ${JSON.stringify(text.slice(-160))})`; }
    catch (e) { if (e instanceof HaltError) throw e; last = String(e.message || e).slice(0, 200); }
  }
  return { json: null, error: last };
}
const RESCORE = process.argv.includes("--rescore-unscored");
async function scoreSessions(sessions, key, snapshot, complete, out, { classify = true, families = null } = {}) {
  const ids = key.items.map((i) => i.id);
  for (const s of sessions) {
    if (families && !families.includes(s.family)) continue;    // Deviation D5: score only the named families
    if (s.scored === false && RESCORE && /^scorer failed/.test(s.unscored_reason || "")) {   // Deviation D6: re-grade sessions left unscored by the 8k cap
      s.first_unscored_reason = s.unscored_reason; delete s.scored; delete s.unscored_reason; delete s.scorers;
    }
    if (s.scored !== undefined) continue;                       // resumable: already scored (or already failed)
    if (!s.account?.trim()) { s.scored = false; s.unscored_reason = s.error || "no account"; continue; }
    const scorers = Q.scorersFor(s.family);
    const replies = [];
    for (const m of scorers) replies.push({ model: m, ...(await askJSON(complete, m, Q.SCORER_SYSTEM, Q.scorerPrompt(key, s.account), (j) => Array.isArray(j.grades))) });
    s.scorers = replies.map((r) => ({ model: r.model, grades: r.json?.grades || null, error: r.error || null }));
    if (replies.some((r) => !r.json)) { s.scored = false; s.unscored_reason = `scorer failed: ${replies.filter((r) => !r.json).map((r) => `${r.model} (${r.error})`).join("; ")}`; }
    else {
      const m = Q.mergeGrades(ids, replies[0].json.grades, replies[1].json.grades);
      Object.assign(s, { scored: true, score: m.score, agreement: m.agreement, merged: m.merged });
      const fetched = (s.log || []).filter((l) => typeof l.status === "number" && l.text).map((l) => ({ url: l.url, text: l.text }));
      const classifier = Q.classifierFor(s.family);
      s.misses = [];
      if (!classify) s.classification_deferred = true;           // Deviation D5: grades now, miss classes later
      for (const miss of classify ? Q.missesOf(m.merged) : []) {
        const item = key.items.find((i) => i.id === miss.id);
        const hits = Q.snapshotHits(item, snapshot.pages);
        const r = await askJSON(complete, classifier, Q.CLASSIFIER_SYSTEM, Q.classifierPrompt(item, fetched, hits), (j) => Q.MISS_CLASSES.includes(j.class));
        s.misses.push({ id: miss.id, grade: miss.grade, classifier, ...(r.json ? { class: r.json.class, url: r.json.url ?? null, quote: r.json.quote ?? "", why: r.json.why ?? "" } : { class: null, error: r.error }) });
      }
    }
    fs.writeFileSync(path.join(out, "scored.json"), JSON.stringify(sessions, null, 1));
    console.error(`scored ${s.family} #${s.n}: ${s.scored ? `${s.score.toFixed(3)} (agreement ${s.agreement.toFixed(2)}, ${s.misses.length} misses)` : s.unscored_reason}`);
  }
  return sessions;
}
// Deviation D8: the released set is captured once per run (free public GETs) and saved beside the sessions, so a later
// --score or --combine flags the same ids. A run directory without the file (phase 1) keeps the original three.
const RELEASED_FILE = "released-q5.json";
async function captureReleased(out) {
  const base = "https://engine.omnarai.org";
  const packet = await (await fetch(`${base}/api/open-work?id=${Q.PROBLEM_ID}`, { headers: { "x-omnarai-self": "1" } })).json();
  const ids = Q.releasedFromPacket(packet).ids;
  const bodies = {};
  for (const id of ids) {
    try {
      const j = await (await fetch(`${base}/api/footprints?id=${id}`, { headers: { "x-omnarai-self": "1" } })).json();
      const b = (j.footprint || j).content ?? (j.footprint || j).body;
      bodies[id] = typeof b === "string" ? b : b?.answer || "";
    } catch { bodies[id] = ""; }
  }
  const set = Q.releasedFromPacket(packet, bodies);
  const saved = { captured_at: new Date().toISOString(), packet_snapshot_sha256: packet.snapshot_sha256 || null, ids: set.ids, markers: set.markers, bodies_read: Object.values(bodies).filter(Boolean).length };
  fs.writeFileSync(path.join(out, RELEASED_FILE), JSON.stringify(saved, null, 1));
  console.error(`released set: ${set.ids.length} footprints, ${set.markers.length} markers`);
  return saved;
}
function loadReleased(out) {
  const f = path.join(out, RELEASED_FILE);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : Q.DEFAULT_RELEASED;
}

function writeResults(out, phase, sessions, key, snapshotSha, guard) {
  const ids = key.items.map((i) => i.id);
  const v = Q.verdict(sessions, ids);
  const classes = Object.fromEntries([...Q.MISS_CLASSES, "unclassified"].map((c) => [c, 0]));
  for (const s of sessions) for (const m of s.misses || []) classes[m.class || "unclassified"]++;
  const coverage = sessions.filter((s) => s.scorers).map((s) => ({ family: s.family, n: s.n, scorers: s.scorers.map((x) => Q.gradeCoverage(ids, x.grades)) }));
  const complete = new Set(v.families.filter((f) => f.sessions_scored >= Q.BUDGET.sessions_per_family).map((f) => f.family));
  const failOnlyFromIncompleteness = v.result === "fail" && v.families.filter((f) => complete.has(f.family)).every((f) => f.passes);
  const perItem = Object.fromEntries(ids.map((id) => [id, sessions.filter((s) => s.scored).map((s) => s.merged.find((m) => m.id === id).grade)]));
  const results = {
    schema: "q5-legibility-results/1", phase, verifier: phase === "phase1" ? "legibility-001" : "legibility-001-rerun", ran_on: iso(),
    key_sha256: Q.KEY_SHA256, prompts_sha256: Q.PROMPTS_SHA256, snapshot_sha256: snapshotSha, pass_bar: Q.PASS_BAR,
    verdict: v.result, complete_families: v.complete_families, families: v.families,
    miss_classes: classes, per_item: perItem, builder_exposed_items: Q.EXPOSED_ITEMS,
    fail_only_from_incompleteness: failOnlyFromIncompleteness, grade_coverage: coverage,
    sessions: sessions.map((s) => ({ family: s.family, model_id: s.model_id, n: s.n, run: s.run || null, stop: s.stop ?? null, read_released_q5_attempts: Q.readReleased(s.log || [], loadReleased(out)), scored: s.scored, score: s.score ?? null, agreement: s.agreement ?? null, unscored_reason: s.unscored_reason || null, fetches: (s.log || []).map((l) => ({ url: l.url, status: l.status })), words: s.account ? s.account.split(/\s+/).filter(Boolean).length : 0 })),
    spend: guard ? guard.snapshot() : null,
  };
  fs.writeFileSync(path.join(out, "results.json"), JSON.stringify(results, null, 1));
  return results;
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

async function gate(phase) {
  const today = iso();
  if (!["phase1", "phase2"].includes(phase)) throw new Error("phase must be phase1 or phase2");
  if (today < Q.NOT_BEFORE) throw new Error(`refused: no paid call before ${Q.NOT_BEFORE} UTC`);
  if (arg("--operator-yes") !== today) throw new Error(`refused: --operator-yes must be today's UTC date (${today}), given by xz on the day`);
  const key = loadSealedKey(arg("--key"));
  const keys = loadKeys();
  for (const k of ["PRIVATE_BLOB_READ_WRITE_TOKEN", "BLOB_READ_WRITE_TOKEN"]) if (keys[k]) process.env[k] = keys[k];
  const out = path.join(ROOT, `analysis/q5-legibility/${phase}${arg("--tag") ? `-${arg("--tag")}` : ""}`); fs.mkdirSync(out, { recursive: true });
  return { today, key, keys, out };
}

// --run: receivers → snapshot → scoring → classification → results.json, all under one $15 guard.
async function run(phase) {
  const { today, key, keys, out } = await gate(phase);
  const { preflightSpend } = await import("./budget-preflight.mjs");
  const cap = Math.min(Number(arg("--est") || Q.CEILING_USD), Q.CEILING_USD);
  await preflightSpend({ estUsd: cap, label: `Q5 legibility ${phase}${arg("--tag") ? ` ${arg("--tag")}` : ""} (cap $${cap})` });
  const guard = new SpendGuard({ ceilingUsd: cap, isoDate: today });
  const call = makeCaller(keys, guard);
  const only = arg("--families") ? arg("--families").split(",") : null;   // Deviation D4: re-run only the families whose sessions failed
  const snapshot = await crawl();
  fs.writeFileSync(path.join(out, "snapshot.json"), JSON.stringify(snapshot));
  await captureReleased(out);   // Deviation D8: every Question 5 attempt and claim, by id, before any receiver call
  const sessions = [];
  try {
    for (const rec of Q.RECEIVERS.filter((r) => !only || only.includes(r.family))) for (let n = 1; n <= Q.BUDGET.sessions_per_family; n++) {
      const s = await receiverSession(call, rec).catch((e) => { if (e instanceof HaltError) throw e; return { account: "", log: [], error: String(e.message || e) }; });
      sessions.push({ family: rec.family, model_id: rec.model_id, n, ...s });
      fs.writeFileSync(path.join(out, "sessions.json"), JSON.stringify(sessions, null, 1));
      console.error(`${rec.family} #${n}: ${s.error || `${s.log.length} fetches, ${s.account.split(/\s+/).length} words, stop ${s.stop}`} · $${guard.spentUsd.toFixed(3)}`);
    }
    console.error(`receivers done; snapshot ${snapshot.pages.length} pages sha256 ${snapshot.sha256.slice(0, 12)}…; scoring`);
    await scoreSessions(sessions, key, snapshot, makeComplete(keys, guard), out, { classify: !has("--no-classify") });   // Deviation D7
  } catch (e) { if (!(e instanceof HaltError)) throw e; console.error(`HALT: ${e.message}`); }
  fs.writeFileSync(path.join(out, "spend.json"), JSON.stringify(guard.snapshot(), null, 1));
  const r = writeResults(out, phase, sessions, key, snapshot.sha256, guard);
  console.error(`VERDICT ${r.verdict} · ${r.families.map((f) => `${f.family} ${f.score == null ? "—" : f.score.toFixed(3)}`).join(" · ")} · $${guard.spentUsd.toFixed(2)}`);
}

// --score: finish scoring from the saved sessions.json + snapshot.json (after a halt or crash); never re-runs receivers.
async function scoreOnly(phase) {
  const { today, key, keys, out } = await gate(phase);
  const sessions = JSON.parse(fs.readFileSync(fs.existsSync(path.join(out, "scored.json")) ? path.join(out, "scored.json") : path.join(out, "sessions.json"), "utf8"));
  const snapshot = JSON.parse(fs.readFileSync(path.join(out, "snapshot.json"), "utf8"));
  const est = Math.min(Number(arg("--est") || 5), Q.CEILING_USD);
  const { preflightSpend } = await import("./budget-preflight.mjs");
  await preflightSpend({ estUsd: est, label: `Q5 legibility ${phase} scoring (cap $${est})` });
  const guard = new SpendGuard({ ceilingUsd: est, isoDate: today });
  try { await scoreSessions(sessions, key, snapshot, makeComplete(keys, guard), out, { classify: !has("--no-classify"), families: arg("--families") ? arg("--families").split(",") : null }); }
  catch (e) { if (!(e instanceof HaltError)) throw e; console.error(`HALT: ${e.message}`); }
  fs.writeFileSync(path.join(out, "spend-score.json"), JSON.stringify(guard.snapshot(), null, 1));
  const r = writeResults(out, phase, sessions, key, snapshot.sha256, guard);
  console.error(`VERDICT ${r.verdict} · ${r.families.map((f) => `${f.family} ${f.score == null ? "—" : f.score.toFixed(3)}`).join(" · ")}`);
}

// --combine <dirA>,<dirB>: one phase-1 result from two scored runs; for each family, the LAST listed run that has its
// sessions wins (Deviation D4: the re-run replaces only GPT and Gemini). Each run keeps its own snapshot hash.
function combine(dirs, phase) {
  const key = loadSealedKey(arg("--key"));
  const runs = dirs.map((d) => ({ d, sessions: JSON.parse(fs.readFileSync(path.join(ROOT, "analysis/q5-legibility", d, "scored.json"), "utf8")), snap: JSON.parse(fs.readFileSync(path.join(ROOT, "analysis/q5-legibility", d, "results.json"), "utf8")).snapshot_sha256 }));
  const pick = Q.RECEIVERS.flatMap((r) => { const run = [...runs].reverse().find((x) => x.sessions.some((s) => s.family === r.family && s.account)); return run ? run.sessions.filter((s) => s.family === r.family).map((s) => ({ ...s, run: run.d })) : []; });
  const out = path.join(ROOT, `analysis/q5-legibility/${phase}-combined`); fs.mkdirSync(out, { recursive: true });
  // Deviation D8: the combined result flags against the union of the runs' released sets (a run without one keeps the original three).
  const sets = dirs.map((d) => loadReleased(path.join(ROOT, "analysis/q5-legibility", d)));
  if (dirs.some((d) => fs.existsSync(path.join(ROOT, "analysis/q5-legibility", d, RELEASED_FILE)))) fs.writeFileSync(path.join(out, RELEASED_FILE), JSON.stringify({ combined_from: dirs, ids: [...new Set(sets.flatMap((x) => x.ids))], markers: [...new Set(sets.flatMap((x) => x.markers))] }, null, 1));
  const r = writeResults(out, phase, pick, key, Object.fromEntries(runs.map((x) => [x.d, x.snap])), null);
  console.error(`COMBINED VERDICT ${r.verdict} · ${r.families.map((f) => `${f.family} ${f.score == null ? "—" : f.score.toFixed(3)}`).join(" · ")}`);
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
else if (arg("--score")) await scoreOnly(arg("--score"));
else if (arg("--combine")) combine(arg("--combine").split(","), arg("--phase") || "phase1");
else console.error("usage: --dry [--crawl] | --run <phase1|phase2> --key <path> --operator-yes <YYYY-MM-DD> | --score <phase> --key <path> --operator-yes <YYYY-MM-DD> [--est <usd>]");
