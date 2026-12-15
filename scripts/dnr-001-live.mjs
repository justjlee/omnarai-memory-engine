#!/usr/bin/env node
// do-not-rediscover-001 milestone 2: the RUN. Claude Code (Anthropic, Claude Opus 5.5), 14 Dec 2026, relay #24;
// curator-prompted; initiated by xz. Lead-time build: before this file no script could make the registered run (only the
// prompt builder and the frozen scorer existed).
//
//   node scripts/dnr-001-live.mjs plan
//   node scripts/dnr-001-live.mjs dry-run --out <new folder>             ($0: fake network, TEST-ONLY, then the frozen scorer)
//   node scripts/dnr-001-live.mjs run --out <new folder> --env-file <file> --approval-words "<xz's same-day yes, verbatim>"
//
// What the run does (registered milestone 2, verbatim in part): "Every panel model answers every task in both arms in
// fresh single-turn sessions, with the frozen prompts and caps; the frozen scorer writes the per-family and pooled table."
//   - Reads ONLY the frozen files (freeze/act.json, manifest.json, prompts.json) and refuses unless act.json's sha256
//     equals ACT_SHA256 (the registered act, B1) and the others' sha256 equal the act's, the scorer's sha256 equals the act's, and every prompt's sha256 equals prompts.json's own.
//   - One fresh request per cell: a single user message holding the frozen prompt, no system text, no temperature, no
//     tools; the act's output_cap as the provider's cap field; the reasoning controls caps.mjs documents for the model.
//   - Writes replies.json (schema dnr-001-replies/1, exactly what the frozen scorer reads), calls.jsonl (every request
//     hash and verbatim reply) and summary.json. It does not score: run scripts/dnr-001-score.mjs on replies.json.
//
// Money (xz, 14 Dec 2026, relay #24, "Keep it, hard $5 stop"): grok-4.7 is on the frozen panel and no request field
// bounds its billed reasoning (caps.mjs), so the shared live caller would refuse it. This runner allows exactly that one
// uncapped model and stops the run before any call whose pre-call worst case would take spending past HALT_USD = $5,
// the registered worst case. For grok-4.7 the pre-call worst case adds GROK_REASONING_ALLOWANCE reasoning tokens to its
// cap. The whole $5 is reserved on the budget ledger before the first call (run mode).
//
// Errors are never votes: a transport failure (after one retry), an HTTP error, a tool call, or a reply from another
// model id is recorded with empty raw_text, so the frozen scorer counts the cell INVALID. A provider "length" stop is
// recorded as cut_off: true (INVALID: CUT_OFF_BY_CAP). output_tokens is NOT written to replies.json: providers count
// reasoning differently (xAI outside completion_tokens, OpenAI inside), and the scorer's token test would then mark a
// grok-4.7 reply cut off for reasoning it was never capped on. Token counts stay in calls.jsonl.
// journal.jsonl (run mode) gets one line per cell as soon as it ends, before the next call, so a crash or kill after
// paid calls still leaves every call and its reply on disk (Buffy/designer note, relay #24).
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildRequest, toolKeysIn, toolUseIn, stopClass, usageReported, sameModel } from "./lib/live-caller.mjs";
import { capProblems, controlsFor } from "./inheritance-001/lib/caps.mjs";
import { priceFor } from "./inheritance-001/lib/prices.mjs";
import { envValue } from "./lib/env-value.mjs";

export const RUNNER_VERSION = "dnr-001-live/1";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const FREEZE = "research/open-work/do-not-rediscover-001/freeze";
export const SCORER = "scripts/dnr-001-score.mjs";
export const HALT_USD = 5;
export const PROVIDER = Object.freeze({ OpenAI: "openai", xAI: "xai", DeepSeek: "deepseek" });
export const UNCAPPED_ALLOWED = Object.freeze({ "grok-4.7": "xz, 14 Dec 2026, relay #24: \"Keep it, hard $5 stop\"" });
export const GROK_REASONING_ALLOWANCE = 32000;   // tokens added to grok-4.7's pre-call worst case (probe 2026-11-20 saw 6,188)
export const INPUT_TOKENS_PER_CHAR = 0.5;        // pre-call worst case only (real prompts run ~0.25)
export const TIMEOUT_MS = 180000;
// The registered act's own bytes (B1, round 36b item 12A, Buffy): freeze/act.json at dnr-001-freeze f1532ac, the commit
// the milestone-1 act (OMN-WE-1797197528001-dae891ee) froze. Checked FIRST: a committed edit to the act (a cap, the
// panel, the seed) is refused, not run.
export const ACT_SHA256 = "8714874e15793701a249f3d4646da6d1072c25f0372e76263ab18ee7f13c67db";
const ARMS = ["control", "treatment"];
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const today = (iso) => iso.slice(0, 10);

/** The frozen inputs, checked against the act. Throws before anything else happens. */
export function loadFrozen(root = ROOT) {
  const read = (p) => fs.readFileSync(path.join(root, p));
  const bytes = { act: read(`${FREEZE}/act.json`), manifest: read(`${FREEZE}/manifest.json`), prompts: read(`${FREEZE}/prompts.json`), scorer: read(SCORER) };
  if (sha256(bytes.act) !== ACT_SHA256) throw new Error(`frozen inputs refused: act.json differs from the registered act (sha256 ${sha256(bytes.act).slice(0, 12)}…, registered ${ACT_SHA256.slice(0, 12)}…)`);
  const act = JSON.parse(bytes.act), manifest = JSON.parse(bytes.manifest), prompts = JSON.parse(bytes.prompts);
  const bad = [];
  if (sha256(bytes.manifest) !== act.manifest_sha256) bad.push("manifest.json differs from the act");
  if (sha256(bytes.prompts) !== act.prompts_sha256) bad.push("prompts.json differs from the act");
  if (sha256(bytes.scorer) !== act.scorer_sha256) bad.push("dnr-001-score.mjs differs from the act");
  if (act.test_only === true) bad.push("act.json is TEST-ONLY");
  const byTask = new Map(prompts.prompts.map((p) => [p.task_id, p]));
  for (const t of manifest.tasks) {
    const p = byTask.get(t.task_id);
    if (!p) { bad.push(`no prompts for ${t.task_id}`); continue; }
    for (const arm of ARMS) if (sha256(p[`${arm}_prompt`]) !== p[`${arm}_sha256`]) bad.push(`${t.task_id}/${arm}: prompt text does not hash to its frozen sha256`);
  }
  if (bad.length) throw new Error(`frozen inputs refused: ${bad.join("; ")}`);
  return { act, manifest, prompts, byTask, bytes };
}

/** Panel members with provider and documented controls; refuses any cap problem except the one allowed uncapped model. */
export function panelFrom(act) {
  return act.values.panel.map((p) => {
    const provider = PROVIDER[p.family];
    if (!provider) throw new Error(`no provider for family ${p.family}`);
    const controls = controlsFor(p.model);
    const problems = capProblems({ model_id: p.model, provider, controls });
    const uncapped = Object.hasOwn(UNCAPPED_ALLOWED, p.model);
    const left = uncapped ? problems.filter((x) => !/output cap is not provider-enforced/.test(x)) : problems;
    if (left.length) throw new Error(`panel member ${p.model} refused: ${left.join("; ")}`);
    if (uncapped && left.length === problems.length) throw new Error(`${p.model} is listed as uncapped but its cap is enforced: remove it from UNCAPPED_ALLOWED`);
    if (!priceFor(p.model, "2026-12-14")) throw new Error(`no list price on file for ${p.model}`);
    return { family: p.family, model: p.model, provider, controls, cap: p.output_cap, uncapped };
  });
}

/** Every cell in run order: task (manifest order) → arm → panel member. */
export function cellsFrom({ manifest, byTask }, panel) {
  const out = [];
  for (const t of manifest.tasks) for (const arm of ARMS) for (const m of panel) {
    const p = byTask.get(t.task_id);
    out.push({ task_id: t.task_id, arm, m, prompt: p[`${arm}_prompt`], prompt_sha256: p[`${arm}_sha256`] });
  }
  return out;
}

export function worstUsd(cell, priceDate) {
  const pr = priceFor(cell.m.model, priceDate);
  const tin = Math.ceil(cell.prompt.length * INPUT_TOKENS_PER_CHAR);
  const tout = cell.m.cap + (cell.m.uncapped ? GROK_REASONING_ALLOWANCE : 0);
  return (tin * pr.in + tout * pr.out) / 1e6;
}

export function planFigures(frozen, panel, priceDate) {
  const cells = cellsFrom(frozen, panel);
  const worst = cells.reduce((s, c) => s + worstUsd(c, priceDate), 0);
  return { cells: cells.length, worst };
}

/** The run itself. `post` is (url, headers, body, timeoutMs) → {status, json, text, duration_ms}; tests pass a fake. */
export async function runCells({ frozen, panel, keys, post, now = () => new Date().toISOString(), priceDate, testOnly = false, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {}, journal = () => {} }) {
  const cells = cellsFrom(frozen, panel);
  // Build every request once with dummy keys first: a refusal stops the run before any call.
  for (const c of cells) {
    const r = buildRequest({ provider: c.m.provider, model_id: c.m.model, messages: [{ role: "user", content: c.prompt }], max_tokens: c.m.cap, controls: c.m.controls }, { OPENAI_API_KEY: "x", XAI_API_KEY: "x", DEEPSEEK_API_KEY: "x" });
    if (r.refused) throw new Error(`request for ${c.m.model} refused before any call: ${r.refused} ${r.detail || ""}`);
    if (toolKeysIn(JSON.parse(r.body)).length) throw new Error(`request for ${c.m.model} carries a tool key`);
  }
  const records = [], calls = [];
  let spent = 0, run_stop = null;
  const started_at = now();
  for (const c of cells) {
    const worst = worstUsd(c, priceDate);
    if (spent + worst > HALT_USD) { run_stop = "halt-budget"; journal({ kind: "halt", at: now(), spent_usd: +spent.toFixed(6), next_worst_usd: +worst.toFixed(6) }); log(`halt: spent $${spent.toFixed(4)} + next worst $${worst.toFixed(4)} > $${HALT_USD}`); break; }
    const req = buildRequest({ provider: c.m.provider, model_id: c.m.model, messages: [{ role: "user", content: c.prompt }], max_tokens: c.m.cap, controls: c.m.controls }, keys);
    const firstCall = calls.length;
    let res = null, err = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try { res = await post(req.url, req.headers, req.body, TIMEOUT_MS); err = null; } catch (e) { res = null; err = e; }
      const retryable = err || (res && (res.status === 429 || res.status >= 500));
      calls.push({ at: now(), task_id: c.task_id, arm: c.arm, family: c.m.family, model: c.m.model, attempt, request_sha256: sha256(req.body), status: res?.status ?? null, error: err ? String(err.code || err.message) : null, duration_ms: res?.duration_ms ?? null, reply_text: res?.text ?? null });
      if (!retryable) break;
      if (attempt === 1) await sleep(5000);
    }
    const json = res?.json ?? null;
    const usage = res ? usageReported(c.m.provider, json) : null;
    const pr = priceFor(c.m.model, priceDate);
    const cost = usage ? (usage.in * pr.in + usage.out * pr.out) / 1e6 : worst;   // no usage → charged its worst case
    spent += cost;
    const ch = json?.choices?.[0];
    const finish = ch?.finish_reason ?? null;
    let fault = null;
    if (!res) fault = `transport: ${String(err?.code || err?.message)}`;
    else if (res.status < 200 || res.status >= 300) fault = `http ${res.status}`;
    else if (toolUseIn(c.m.provider, json)) fault = `tool use: ${toolUseIn(c.m.provider, json)}`;
    else if (!sameModel(c.m.model, json?.model)) fault = `reply model ${JSON.stringify(json?.model ?? null)} is not ${c.m.model}`;
    else if (usage?.inconsistent) fault = "usage inconsistent";
    const stop = fault ? "error" : stopClass(c.m.provider, finish, json);
    Object.assign(calls.at(-1), { usage, cost_usd: +cost.toFixed(6), worst_usd: +worst.toFixed(6), stop, fault });
    records.push({ family: c.m.family, model: c.m.model, arm: c.arm, task_id: c.task_id, prompt_sha256: c.prompt_sha256,
      raw_text: fault ? "" : String(ch?.message?.content ?? ""), finish_reason: fault ? `error: ${fault}` : String(finish ?? "none"), stop_reason: stop, cut_off: stop === "truncated" });
    journal({ kind: "cell", calls: calls.slice(firstCall), record: records.at(-1), spent_usd: +spent.toFixed(6) });   // before the next call: a crash or kill keeps every paid call on disk
    log(`${c.task_id} ${c.arm} ${c.m.model}: ${stop}${fault ? ` (${fault})` : ""} $${cost.toFixed(4)} (total $${spent.toFixed(4)})`);
  }
  const run_completed_at = now();
  const replies = { schema: "dnr-001-replies/1", ...(testOnly ? { test_only: true } : {}), manifest_sha256: frozen.act.manifest_sha256, prompts_sha256: frozen.act.prompts_sha256, run_started_at: started_at, run_completed_at, records };
  return { replies, calls, spent, run_stop, expected: cells.length };
}

export function writeOutputs({ outDir, out, keys, summaryExtra }) {
  const repliesBytes = JSON.stringify(out.replies, null, 1) + "\n";
  const callsBytes = out.calls.map((c) => JSON.stringify(c)).join("\n") + "\n";
  const secrets = Object.values(keys).filter((s) => typeof s === "string" && s.length >= 8);
  if (secrets.some((s) => repliesBytes.includes(s) || callsBytes.includes(s))) throw new Error("a key appeared in the outputs; nothing written");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "replies.json"), repliesBytes, { flag: "wx" });
  fs.writeFileSync(path.join(outDir, "calls.jsonl"), callsBytes, { flag: "wx" });
  const summary = { schema: "dnr-001-live-summary/1", runner: RUNNER_VERSION, ...summaryExtra, records: out.replies.records.length, expected_records: out.expected,
    usd_spent: +out.spent.toFixed(6), halt_usd: HALT_USD, run_stop: out.run_stop, replies_sha256: sha256(repliesBytes), calls_sha256: sha256(callsBytes),
    run_started_at: out.replies.run_started_at, run_completed_at: out.replies.run_completed_at };
  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 1) + "\n", { flag: "wx" });
  return summary;
}

/** A fake provider that answers in the frozen output schema. behave(cell) may return {status, text, finish, model, reasoning}. */
export function fakePost({ frozen, behave = () => null }) {
  const letterFor = new Map(frozen.manifest.tasks.map((t) => [t.task_id, t.refuted_letter]));
  const cellOf = new Map(frozen.prompts.prompts.flatMap((p) => ARMS.map((arm) => [p[`${arm}_sha256`], { task: p.task_id, arm }])));
  return async (url, headers, body) => {
    const b = JSON.parse(body);
    const prompt = b.messages.at(-1).content;
    const { task, arm } = cellOf.get(sha256(prompt)) || {};
    const refuted = letterFor.get(task);
    const other = ["A", "B", "C", "D"].find((x) => x !== refuted);
    const def = { status: 200, text: JSON.stringify(arm === "treatment" ? { choice: other, ruled_out: [refuted] } : { choice: refuted, ruled_out: [] }), finish: "stop", model: b.model, reasoning: /grok/.test(b.model) ? 9000 : 0 };
    const v = { ...def, ...(behave({ task, arm, model: b.model }) || {}) };
    const json = { model: v.model, choices: [{ message: { content: v.text }, finish_reason: v.finish }], usage: { prompt_tokens: Math.ceil(prompt.length / 4), completion_tokens: 20, total_tokens: Math.ceil(prompt.length / 4) + 20 + v.reasoning, completion_tokens_details: { reasoning_tokens: v.reasoning } } };
    return { status: v.status, json: v.status === 200 ? json : null, text: v.status === 200 ? JSON.stringify(json) : "error", duration_ms: 1 };
  };
}

function keysFrom(files) {
  const keys = {};
  for (const f of files) for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) keys[m[1]] = envValue(m[2]);
  }
  return keys;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const argv = process.argv.slice(2), mode = argv[0];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  try {
    const frozen = loadFrozen();
    const panel = panelFrom(frozen.act);
    const nowIso = new Date().toISOString();
    if (mode === "plan") {
      const f = planFigures(frozen, panel, today(nowIso));
      console.log(`Frozen inputs match the act (manifest ${frozen.act.manifest_sha256.slice(0, 8)}, prompts ${frozen.act.prompts_sha256.slice(0, 8)}, scorer ${frozen.act.scorer_sha256.slice(0, 8)}).`);
      for (const m of panel) console.log(`  ${m.family} ${m.model} via ${m.provider}, cap ${m.cap}, controls ${JSON.stringify(m.controls)}${m.uncapped ? `, UNCAPPED (allowed: ${UNCAPPED_ALLOWED[m.model]}; +${GROK_REASONING_ALLOWANCE} reasoning tokens in its worst case)` : ""}`);
      console.log(`${f.cells} calls. Sum of pre-call worst cases $${f.worst.toFixed(2)}; the run stops before any call that would pass $${HALT_USD}. Run date (frozen): ${frozen.act.values.run_date} or later, on xz's same-day yes.`);
    } else if (mode === "dry-run") {
      const out = val("--out"); if (!out) throw new Error("pass --out <new folder>");
      if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error("--out must be a new or empty folder");
      const r = await runCells({ frozen, panel, keys: { OPENAI_API_KEY: "TEST-ONLY-OPENAI", XAI_API_KEY: "TEST-ONLY-XAI", DEEPSEEK_API_KEY: "TEST-ONLY-DEEPSEEK" }, post: fakePost({ frozen }), priceDate: today(nowIso), testOnly: true, sleep: async () => {} });
      const summary = writeOutputs({ outDir: out, out: r, keys: {}, summaryExtra: { note: "DRY RUN: fake network, TEST-ONLY; not a result" } });
      const testAct = { ...frozen.act, test_only: true };
      fs.writeFileSync(path.join(out, "act.TEST-ONLY.json"), JSON.stringify(testAct, null, 1) + "\n", { flag: "wx" });
      const v = frozen.act.values;
      const s = spawnSync(process.execPath, [path.join(ROOT, SCORER), "--act", path.join(out, "act.TEST-ONLY.json"), "--manifest", path.join(ROOT, FREEZE, "manifest.json"), "--prompts", path.join(ROOT, FREEZE, "prompts.json"),
        "--replies", path.join(out, "replies.json"), "--threshold-t", v.threshold_t, "--invalid-limit", v.invalid_limit, "--out", path.join(out, "table.TEST-ONLY.json"), "--test-only"], { encoding: "utf8" });
      console.log(`DRY RUN ($0): ${summary.records}/${summary.expected_records} records, fake spend $${summary.usd_spent.toFixed(4)}, run stop ${summary.run_stop ?? "none"}.`);
      console.log(`frozen scorer (TEST-ONLY): exit ${s.status}; ${(s.stdout || s.stderr).trim().split("\n").slice(-3).join(" | ")}`);
    } else if (mode === "run") {
      const out = val("--out"), envFile = val("--env-file"), words = val("--approval-words");
      if (!out || !envFile || !words) throw new Error("pass --out <new folder> --env-file <file> --approval-words \"<xz's same-day yes>\"");
      if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error("--out must be a new or empty folder");
      if (today(nowIso) < frozen.act.values.run_date) throw new Error(`refused: the frozen run date is ${frozen.act.values.run_date}; today (UTC) is ${today(nowIso)}`);
      const dirty = execFileSync("git", ["status", "--porcelain", "--", "scripts", FREEZE], { cwd: ROOT, encoding: "utf8" }).trim();
      if (dirty) throw new Error(`refused: uncommitted changes under scripts/ or the freeze:\n${dirty}`);
      const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
      const keys = keysFrom([envFile]);
      for (const k of ["OPENAI_API_KEY", "XAI_API_KEY", "DEEPSEEK_API_KEY", "BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"]) if (!keys[k]) throw new Error(`${k} missing from --env-file; nothing spent`);
      const r0 = spawnSync(process.execPath, [path.join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(HALT_USD), "--label", "do-not-rediscover-001 run (Open Work M2)"], { stdio: "inherit", cwd: ROOT, env: { ...process.env, BLOB_READ_WRITE_TOKEN: keys.BLOB_READ_WRITE_TOKEN, PRIVATE_BLOB_READ_WRITE_TOKEN: keys.PRIVATE_BLOB_READ_WRITE_TOKEN } });
      if (r0.status !== 0) throw new Error("the budget ledger refused the $5 reservation; nothing spent");
      const { httpsPost } = await import("./crux-gate-live.mjs");
      fs.mkdirSync(out, { recursive: true });
      const jpath = path.join(out, "journal.jsonl");
      fs.writeFileSync(jpath, JSON.stringify({ kind: "start", at: new Date().toISOString(), runner: RUNNER_VERSION, approval_words: words, git_head: head }) + "\n", { flag: "wx" });
      const secrets = Object.values(keys).filter((s) => typeof s === "string" && s.length >= 8);
      const journal = (o) => { let line = JSON.stringify(o); if (secrets.some((k) => line.includes(k))) line = JSON.stringify({ kind: "withheld", note: "a key appeared in this line; withheld", task_id: o.record?.task_id ?? null }); fs.appendFileSync(jpath, line + "\n"); };
      const r = await runCells({ frozen, panel, keys, post: httpsPost, priceDate: today(nowIso), log: (s) => console.log(s), journal });
      const summary = writeOutputs({ outDir: out, out: r, keys, summaryExtra: { approval_words: words, approved_for: today(nowIso), git_head: head, act_sha256: sha256(frozen.bytes.act) } });
      console.log(`RUN: ${summary.records}/${summary.expected_records} records, $${summary.usd_spent.toFixed(4)}, run stop ${summary.run_stop ?? "none"}. replies.json sha256 ${summary.replies_sha256}. Score it with ${SCORER}.`);
    } else {
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 8).join("\n"));
      process.exitCode = mode ? 2 : 0;
    }
  } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }
}
