#!/usr/bin/env node
// Cold-arrival test runner (Question 5, OMN-WORK-1796483167585-e6e4ef2d). A fresh model sees ONLY the registered receiver
// prompt (imported unchanged from scripts/lib/q5-legibility-core.mjs) and the text of pages it fetches itself on
// omnarai.org / engine.omnarai.org (8 fetches, 12,000-character cut, the core's own pageText and hostAllowed).
// After the session ends, a SEPARATE process grades the saved account against rubric files the receiver code never reads.
//
//   node cold-runner.mjs --dry-run [--snapshot phase1]        $0: scripted mock receiver over a saved public snapshot
//   node cold-runner.mjs --mock --live                         $0: mock receiver, live public pages (no model call)
//   XAI_API_KEY=… node cold-runner.mjs --run --provider xai --model grok-4.7 --yes --out <dir> [--max-usd 1]   PAID
//      (--provider openai|xai|deepseek: OpenAI-compatible tool calling. For the registered rerun use scripts/q5-legibility.mjs.)
//   node cold-runner.mjs --grade <dir>                         $0: grade a saved transcript
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { execFileSync } from "node:child_process";
const argv = process.argv.slice(2); const has = (f) => argv.includes(f); const val = (f, d = null) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(val("--repo", process.env.OMN_MAIN || path.resolve(HERE, "../../../..")));
const CORE = ROOT + "/scripts/lib/q5-legibility-core.mjs";
const V2_CORE = ROOT + "/scripts/lib/utility-v2-core.mjs";
const isMain = process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname;
if (isMain && !fs.existsSync(CORE)) { console.error(`The registered Question 5 harness (${CORE}) is not in this checkout. It lives on main, not on the freshness-001 branches. Point --repo <checkout of main> (or OMN_MAIN) at one.`); process.exit(2); }
const Q = fs.existsSync(CORE) ? await import(CORE) : null; // null only when imported by a test on a branch without the harness
const V2 = fs.existsSync(V2_CORE) ? await import(V2_CORE) : null;
const Q5 = "OMN-WORK-1796483167585-e6e4ef2d";

// ── what the receiver may see ─────────────────────────────────────────────────────────────────────────────
export function receiverContext() { return { system: Q.RECEIVER_SYSTEM, task: Q.RECEIVER_TASK }; }
function snapshotFetcher(name) {
  const pages = JSON.parse(fs.readFileSync(path.join(ROOT, `analysis/q5-legibility/${name}/snapshot.json`), "utf8")).pages;
  const by = new Map(pages.map((p) => [p.url.replace(/\/$/, ""), p.text]));
  return async (url) => { if (!Q.hostAllowed(url)) return { url, status: "refused", text: "Refused: only https://omnarai.org and https://engine.omnarai.org may be fetched." };
    const t = by.get(url.replace(/\/$/, "")); return t == null ? { url, status: 404, text: "Not in snapshot." } : { url, status: 200, text: Q.pageText(t, "text/plain") }; };
}
export async function liveFetch(url, fetchImpl = fetch) {
  if (!Q.hostAllowed(url)) return { url, status: "refused", text: "Refused: only https://omnarai.org and https://engine.omnarai.org may be fetched." };
  try {
    const r = await fetchImpl(url, { headers: { "user-agent": "omnarai-cold-runner/1 (automated-test)" }, redirect: "follow" });
    const finalUrl = r.url || url;
    if (!Q.hostAllowed(finalUrl)) {
      try { await r.body?.cancel?.(); } catch {}
      return { url, final_url: finalUrl, status: "refused", text: "Refused: redirect left allowed hosts (only https://omnarai.org and https://engine.omnarai.org may be fetched)." };
    }
    const b = await r.text();
    return { url, final_url: finalUrl, status: r.status, text: Q.pageText(b, r.headers?.get?.("content-type") || "") };
  } catch (e) { return { url, status: "error", text: `Fetch failed: ${String(e.message || e).slice(0, 200)}` }; }
}
// Exposure (matches deviation D8 on main, 2026-12-06, and goes one step further):
//  - ids and 80-character body probes: the registered harness's own releasedFromPacket / readReleased (D8), run on the packet JSON and
//    the packet footprint bodies read by public GETs BEFORE the session (not counted in the receiver's 8 fetches);
//  - every /api/footprints fetch is flagged as "footprint-api" even when its id is not on the packet (Cleo 3f3a7ef8, item (b): the audit substrate).
// Flagged sessions still count and are reported with and without (see --summarise).
async function rawJson(url) { const r = await fetch(url, { headers: { "x-omnarai-self": "1" } }); return r.json(); } // raw JSON, as the harness's captureReleased reads it (pageText would reshape it)
async function exposureList(fetcher, live = true) {
  if (!live) return (() => { const released = Q.releasedFromPacket({}); return { released, ids: released.ids, probes: released.markers }; })();
  // D8's own functions, imported unchanged from q5-legibility-core on main, so this runner flags exactly what the registered harness flags.
  let packet = {}; try { packet = await rawJson(`https://engine.omnarai.org/api/open-work?id=${Q5}`); } catch { /* offline or snapshot: the three original ids and markers only */ }
  const ids = Q.releasedFromPacket(packet).ids; const bodies = {};
  for (const id of ids) { try { const j = await rawJson(`https://engine.omnarai.org/api/footprints?id=${id}`); const b = (j.footprint || j).content ?? (j.footprint || j).body; bodies[id] = typeof b === "string" ? b : b?.answer || ""; } catch { bodies[id] = ""; } }
  const released = Q.releasedFromPacket(packet, bodies); return { released, ids: released.ids, probes: released.markers };
}
// reasons a fetch counts as exposure: [] if none. "released-d8" = what the registered harness would flag; "footprint-api" = our extra audit flag on any footprint fetch.
export function exposureReasons(url, text, expo, finalUrl = url) {
  const why = [];
  const effFinal = finalUrl || url;
  if (Q.readReleased([{ url, final_url: effFinal, text }], expo.released)) why.push("released-d8");
  if (/\/api\/footprints/.test(String(url)) || /\/api\/footprints/.test(String(effFinal))) why.push("footprint-api");
  return why;
}
export const exposed = (log) => log.filter((l) => l.exposure?.length).map((l) => l.url);

// ── the session loop (same shape as the harness's receiverSession) ───────────────────────────────────────
export async function session(model, fetcher, expo = { released: Q.DEFAULT_RELEASED, ids: [], probes: [] }) {
  const ctx = receiverContext(); const log = []; let transcript = [{ role: "system", content: ctx.system }, { role: "user", content: ctx.task }];
  for (let turn = 0; turn < Q.BUDGET.fetches + 2; turn++) {
    const used = log.length; const r = await model.step(transcript, { forceText: used >= Q.BUDGET.fetches });
    if (!r.calls?.length) return { account: r.text || "", log, transcript };
    const results = [];
    for (const c of r.calls) {
      if (log.length >= Q.BUDGET.fetches) { results.push({ id: c.id, text: "Fetch budget used up. Write your account now." }); continue; }
      const p = await fetcher(c.url);
      const finalUrl = p.final_url || p.url;
      const fpId = String(p.url).match(/OMN-FP-\d+-[0-9a-f]{8}/)?.[0] ?? String(finalUrl).match(/OMN-FP-\d+-[0-9a-f]{8}/)?.[0] ?? null;
      log.push({ order: log.length + 1, url: p.url, final_url: finalUrl, footprint_id: fpId, status: p.status, chars: p.text.length, exposure: exposureReasons(p.url, p.text, expo, finalUrl) });
      results.push({ id: c.id, text: p.text });
    }
    transcript = [...transcript, r.assistant, ...results.map((x) => ({ role: "tool", tool_call_id: x.id, content: x.text }))];
  }
  return { account: "", log, transcript, error: "no final account within the turn limit" };
}

// ── models ──────────────────────────────────────────────────────────────────────────────────────────────
// Mock: fetches a fixed path, then writes an "account" made only of sentences copied from what it fetched (with citations).
function mockModel(paths) {
  let i = 0; const seen = [];
  return { step: async (t, { forceText }) => {
    const last = t.at(-1); if (last.role === "tool") seen.push({ url: paths[i - 1], text: last.content });
    if (!forceText && i < paths.length) { const url = paths[i++]; return { calls: [{ id: `c${i}`, url }], assistant: { role: "assistant", content: null, tool_calls: [{ id: `c${i}`, type: "function", function: { name: "fetch", arguments: JSON.stringify({ url }) } }] } }; }
    const sents = seen.flatMap((s) => String(s.text).split(/(?<=[.!?])\s+/).filter((x) => /\d/.test(x) && x.length < 400).slice(0, 25).map((x) => `${x.trim()} [${s.url}]`));
    return { text: `1. WHAT THE PROJECT HAS TRIED\n${sents.slice(0, 60).join("\n")}\n2. WHICH OF ITS CLAIMS FAILED\nsee above\n3. ITS MOST IMPORTANT UNFINISHED STUDY\nnot found` };
  } };
}
export function openaiCompatible(provider, model, key, { maxUsd = 1, fetchImpl = fetch, isoDate = new Date().toISOString().slice(0, 10) } = {}) {
  const url = { openai: "https://api.openai.com/v1/chat/completions", xai: "https://api.x.ai/v1/chat/completions", deepseek: "https://api.deepseek.com/chat/completions" }[provider];
  if (!url) throw new Error(`unknown provider ${provider}`);
  if (!Number.isFinite(maxUsd) || maxUsd <= 0) throw new Error(`invalid --max-usd ${maxUsd}`);
  if (!model) throw new Error("missing --model");
  if (!V2) throw new Error("utility-v2-core.mjs is required to enforce --max-usd");
  V2.priceOf(model, isoDate); // fail closed before any call if model has no price on file
  const guard = new V2.SpendGuard({ ceilingUsd: maxUsd, isoDate });
  const tool = { type: "function", function: { name: "fetch", description: `Read one page or API response on https://omnarai.org or https://engine.omnarai.org (other hosts are refused). Returns text cut at ${Q.BUDGET.page_chars} characters.`, parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] } } };
  const usage = { in: 0, out: 0 };
  return { usage, guard, step: async (t, { forceText }) => {
    const body = { model, messages: t, ...(forceText ? {} : { tools: [tool] }), max_tokens: 6000 };
    const worst = V2.costUsd(model, Math.ceil(Buffer.byteLength(JSON.stringify(body), "utf8") / 3), 6000 + V2.reasoningAllowance(provider, body), isoDate);
    const reserved = guard.reserve(worst, model);
    let r, j;
    try {
      r = await fetchImpl(url, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      j = await r.json();
    } catch (e) {
      guard.settle(reserved, model, null, { outcome: "unknown" });
      throw e;
    }
    if (!r.ok) {
      guard.settle(reserved, model, null, { outcome: "http_error" });
      throw new Error(`HTTP ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
    }
    const inTok = j.usage?.prompt_tokens || 0;
    const outTok = j.usage ? Math.max(j.usage.completion_tokens || 0, Number.isFinite(j.usage.total_tokens) ? j.usage.total_tokens - inTok : 0) : 0;
    guard.settle(reserved, model, j.usage ? { in: inTok, out: outTok } : null);
    usage.in += inTok; usage.out += outTok;
    const m = j.choices[0].message; const calls = (m.tool_calls || []).map((c) => ({ id: c.id, url: JSON.parse(c.function.arguments || "{}").url }));
    return { calls, text: m.content || "", assistant: { role: "assistant", content: m.content || "", ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}) } };
  } };
}

// ── grading: a separate process, after the session; the receiver code above never opens rubric/ ─────────
const RUBRIC_DIR = process.env.COLD_RUBRIC_DIR || path.join(HERE, "rubric"); // GRADER-ONLY files; not committed to the repository
export const rubricAvailable = () => fs.existsSync(path.join(RUBRIC_DIR, "key-anchors.json"));
export function gradeDir(dir) {
  if (!rubricAvailable()) return null; // no grader-only rubric on this machine: the session is still saved, just not auto-graded
  const out = execFileSync("python3", ["-c", `import json,sys\nsys.path.insert(0,${JSON.stringify(HERE)})\nfrom autograde import grade,score,load,rubric_dir\nacc=json.load(open(${JSON.stringify(path.join(dir, "transcript.json"))}))['account']\nk=grade(acc); c=grade(acc,load(__import__("os").path.join(rubric_dir(),"checklist-anchors.json")))\nprint(json.dumps({'key24':{'score':score(k),'grades':k},'checklist21':{'score':score(c),'grades':c},'note':'deterministic pre-grade; cannot detect wrong statements; the registered LLM scorers remain the instrument'}))`]).toString();
  fs.writeFileSync(path.join(dir, "grades.json"), out); return JSON.parse(out);
}
async function runOne({ model, fetcher, out, live = true }) {
  fs.mkdirSync(out, { recursive: true });
  const expo = await exposureList(fetcher, live); const s = await session(model, fetcher, expo);
  const rec = { prompts_sha256: Q.PROMPTS_SHA256.receiver, budget: Q.BUDGET, log: s.log, exposed_fetches: exposed(s.log), exposure_reasons: s.log.filter((l) => l.exposure.length).map((l) => ({ order: l.order, url: l.url, footprint_id: l.footprint_id, why: l.exposure })), packet_footprints: expo.ids.length, text_probes: expo.probes.length, account: s.account, error: s.error || null, words: s.account.split(/\s+/).filter(Boolean).length };
  fs.writeFileSync(path.join(out, "transcript.json"), JSON.stringify(rec, null, 1));
  fs.writeFileSync(path.join(out, "receiver-messages.json"), JSON.stringify(s.transcript, null, 1)); // exactly what the model saw
  return { rec, grades: gradeDir(out) };
}
if (isMain) {
  const PATH = ["https://engine.omnarai.org", "https://engine.omnarai.org/open-work", "https://engine.omnarai.org/refutation-ledger.md", "https://engine.omnarai.org/claims.json", `https://engine.omnarai.org/api/open-work?id=${Q5}`, "https://engine.omnarai.org/api/footprints?id=OMN-FP-1796492669968-db88fbad", "https://github.com/justjlee/omnarai-memory-engine", "https://omnarai.org"];
  if (has("--dry-run") || has("--mock")) {
    const fetcher = has("--live") ? liveFetch : snapshotFetcher(val("--snapshot", "phase1"));
    const out = val("--out") || fs.mkdtempSync(path.join(os.tmpdir(), "cold-"));
    const { rec, grades } = await runOne({ model: mockModel(PATH), fetcher, out, live: has("--live") });
    console.log(JSON.stringify({ mode: has("--live") ? "mock receiver, live public pages" : "mock receiver, saved snapshot", fetches: rec.log.map((l) => `${l.status} ${l.url}`), exposed_fetches: rec.exposed_fetches, words: rec.words, key24_score: grades ? +grades.key24.score.toFixed(3) : null, checklist21_score: grades ? +grades.checklist21.score.toFixed(3) : null, graded: Boolean(grades), out }, null, 1));
  } else if (has("--run")) {
    if (!has("--yes")) { console.error("paid mode: add --yes"); process.exit(2); }
    const provider = val("--provider"); const envName = { openai: "OPENAI_API_KEY", xai: "XAI_API_KEY", deepseek: "DEEPSEEK_API_KEY" }[provider];
    if (!envName) { console.error("--provider openai|xai|deepseek"); process.exit(2); }
    if (!process.env[envName]) { console.error(`missing ${envName} in the environment; nothing was called`); process.exit(2); }
    const maxUsd = Number(val("--max-usd", 1));
    if (!Number.isFinite(maxUsd) || maxUsd <= 0) { console.error(`invalid --max-usd ${val("--max-usd")}; nothing was called`); process.exit(2); }
    let model;
    try { model = openaiCompatible(provider, val("--model"), process.env[envName], { maxUsd }); }
    catch (e) { console.error(`${e.message}; nothing was called`); process.exit(2); }
    const out = path.resolve(val("--out", `cold-${provider}-${Date.now()}`));
    try {
      const { rec, grades } = await runOne({ model, fetcher: liveFetch, out });
      console.log(JSON.stringify({ out, tokens: model.usage, spent_usd: +model.guard.spentUsd.toFixed(6), max_usd: maxUsd, exposed_fetches: rec.exposed_fetches, key24_score: grades ? grades.key24.score : null }, null, 1));
    } catch (e) {
      if (V2 && e instanceof V2.HaltError) { console.error(`HALTED: ${e.message}`); process.exit(3); }
      throw e;
    }
  } else if (has("--summarise")) {
    // scores with and without flagged sessions, as the registration reports the rerun: node cold-runner.mjs --summarise dir1 dir2 ...
    const dirs = argv.slice(argv.indexOf("--summarise") + 1).filter((a) => !a.startsWith("--")); const rows = dirs.map((d) => { const t = JSON.parse(fs.readFileSync(path.join(path.resolve(d), "transcript.json"), "utf8")); const gf = path.join(path.resolve(d), "grades.json"); const g = fs.existsSync(gf) ? JSON.parse(fs.readFileSync(gf, "utf8")) : null; return { dir: d, flagged: t.exposed_fetches.length > 0, key24: g ? g.key24.score : null }; });
    const clean = rows.filter((r) => !r.flagged);
    const mean = (xs0) => { const xs = xs0.filter((x) => x != null); return xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(3) : null; }; // ungraded sessions (no grader-only rubric) are left out const clean = rows.filter((r) => !r.flagged);
    console.log(JSON.stringify({ sessions: rows.length, flagged: rows.length - clean.length, mean_key24_all: mean(rows.map((r) => r.key24)), mean_key24_without_flagged: mean(clean.map((r) => r.key24)), rows, note: "flagged sessions still count; recall is not legibility. Auto-grader, not the registered scorers: a pre-check." }, null, 1));
  } else if (has("--grade")) { console.log(JSON.stringify(gradeDir(path.resolve(val("--grade"))), null, 1)); }
  else { console.error("choose --dry-run, --mock --live, --run, --summarise or --grade"); process.exit(2); }
}
