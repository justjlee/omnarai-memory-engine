#!/usr/bin/env node
// The crux gate's LIVE entry point (crux-elim-gate/1.2, Crux milestone 1 path). DRAFT.
// It runs the merged gate package (research/open-work/packages/crux-elim-gate/gate-core.mjs runGate) through the live
// caller (scripts/lib/live-caller.mjs, PR #214), under one committed run sheet. Built by Claude Code on xz's
// "Yes, $1.50, build it" (2026-12-09, decision sitting 6, D11).
//
// Modes:
//   plan      $0. Checks the run sheet and prints the roster, call counts and worst case. No key, no network.
//   dry-run   $0. The whole live path (caller, transport, gate, outputs) with a FAKE network that answers like the
//             providers. Uses a TEST-ONLY approval in memory. No key is read and nothing is sent anywhere.
//   approve   Writes the approval record from the curator's own words, bound to the run sheet's sha256:
//             --words "<xz's words>" --out-file <path>. Spends nothing.
//   run       PAID. Needs everything below; refuses before any call if one thing is missing:
//             --approval <file>        the approval record (approve mode), for this run sheet's exact bytes
//             --registered-commit <sha> a pushed commit that holds this run sheet byte for byte
//             --env-file <file>         one or more; provider keys and the two Blob tokens for the budget ledger
//             --live --yes --experiment crux-elim-gate-run-1 --max-usd <approved> --max-calls <approved>
//             OMNARAI_LAB_LIVE=1 in the environment
//             --out <dir>               a new, empty folder
//             Before the first call it reserves the approved ceiling on the shared budget ledger
//             (scripts/budget-preflight.mjs); a refusal there stops the run with nothing spent.
// Outputs (dry-run and run): receipt.json (the gate's own receipt), calls.jsonl (one live-caller record per call,
// keys never in it), summary.json (hashes, spend, each pair's end state).
//
//   node scripts/crux-gate-live.mjs plan
//   node scripts/crux-gate-live.mjs dry-run --out <dir>
import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createLiveCaller, gateTransport } from "./lib/live-caller.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SHEET_PATH = "research/open-work/packages/crux-elim-gate/live/RUN-SHEET-1.json";
const GATE_DIR = path.join(ROOT, "research/open-work/packages/crux-elim-gate");
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const KEY_NAMES = ["ANTHROPIC_API_KEY", "DEEPSEEK_API_KEY", "OPENROUTER_API_KEY", "BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"];
const PROVIDER_KEY = { anthropic: "ANTHROPIC_API_KEY", deepseek: "DEEPSEEK_API_KEY", openrouter: "OPENROUTER_API_KEY", openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY", xai: "XAI_API_KEY" };

// Round 18 (Duet 8A, verifier contract V8): every JSON file this runner reads (the run sheet, the approval) is parsed
// strictly: valid UTF-8 with no byte-order mark, the JSON grammar, and no key twice in one object at any depth (also when
// spelled with escapes, such as "max_usd" and "max_\u0075sd"). JSON.parse alone keeps the last of two equal keys.
// The token walk follows scripts/lib/freshness-001-sensitivity.mjs strictJSON.
export function parseStrictJSON(bytes, name = "JSON") {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes), "utf8");
  const s = buf.toString("utf8");
  if (!Buffer.from(s, "utf8").equals(buf)) throw new Error(`${name}: not valid UTF-8`);
  if (s.charCodeAt(0) === 0xfeff) throw new Error(`${name}: starts with a byte-order mark`);
  let value;
  try { value = JSON.parse(s); } catch (e) { throw new Error(`${name}: malformed JSON (${e.message})`); }
  const tokens = s.match(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]:,]|[^\s{}\[\]:,]+/g) || [];
  let i = 0;
  const walk = () => {
    const t = tokens[i++];
    if (t === "{") {
      const seen = new Set();
      if (tokens[i] === "}") { i++; return; }
      for (;;) {
        const key = JSON.parse(tokens[i++]);
        if (seen.has(key)) throw new Error(`${name}: duplicate key ${JSON.stringify(key)}`);
        seen.add(key); i++; walk();
        if (tokens[i++] === "}") return;
      }
    } else if (t === "[") {
      if (tokens[i] === "]") { i++; return; }
      for (;;) { walk(); if (tokens[i++] === "]") return; }
    }
  };
  walk();
  return value;
}

export function loadSheet(root = ROOT) {
  const bytes = fs.readFileSync(path.join(root, SHEET_PATH));
  const sheet = parseStrictJSON(bytes, "run sheet");
  if (!sheet || typeof sheet !== "object" || Array.isArray(sheet)) throw new Error("run sheet: not a JSON object");
  const need = ["study_id", "usd_cap", "max_calls", "price_date", "input_tokens_per_char", "timeout_ms", "models", "primary_coders", "fallback_coders", "reasoning_labels", "model_families", "run_number"];
  const missing = need.filter((k) => sheet[k] === undefined || sheet[k] === null);
  if (missing.length) throw new Error(`run sheet: missing ${missing.join(", ")}`);
  return { sheet, bytes, sheet_sha256: sha256(bytes) };
}

/** The approval record, in the shape adapters.mjs checkLiveAuthorization reads, from the curator's own words. */
export function approvalFrom({ sheet, sheet_sha256, words, at }) {
  if (typeof words !== "string" || words.trim().length < 2) throw new Error("approval: the curator's own words are required");
  return { study_id: sheet.study_id, plan_sha256: sheet_sha256, approved_by: "xz", approved_at: at, approval_words: words.trim(),
    max_calls: sheet.max_calls, max_usd: sheet.usd_cap, models: sheet.models.map((m) => m.model_id) };
}

/** The approval file, read strictly (V8): the exact keys approvalFrom writes, each of its type, and no key twice. */
export const APPROVAL_KEYS = Object.freeze(["study_id", "plan_sha256", "approved_by", "approved_at", "approval_words", "max_calls", "max_usd", "models"]);
export function readApproval(bytes) {
  const a = parseStrictJSON(bytes, "approval");
  if (!a || typeof a !== "object" || Array.isArray(a)) throw new Error("approval: not a JSON object");
  const keys = Object.keys(a);
  const extra = keys.filter((k) => !APPROVAL_KEYS.includes(k)), absent = APPROVAL_KEYS.filter((k) => !keys.includes(k));
  if (extra.length || absent.length) throw new Error(`approval: keys must be exactly ${APPROVAL_KEYS.join(", ")}${extra.length ? `; unexpected ${extra.join(", ")}` : ""}${absent.length ? `; missing ${absent.join(", ")}` : ""}`);
  for (const k of ["study_id", "approved_by", "approved_at", "approval_words"]) if (typeof a[k] !== "string" || !a[k]) throw new Error(`approval: ${k} must be a non-empty string`);
  if (!/^[0-9a-f]{64}$/.test(a.plan_sha256)) throw new Error("approval: plan_sha256 must be 64 lowercase hex digits");
  if (!(Number.isSafeInteger(a.max_calls) && a.max_calls > 0)) throw new Error("approval: max_calls must be a positive integer");
  if (!(typeof a.max_usd === "number" && Number.isFinite(a.max_usd) && a.max_usd > 0)) throw new Error("approval: max_usd must be a positive number");
  if (!Array.isArray(a.models) || !a.models.length || a.models.some((m) => typeof m !== "string" || !m)) throw new Error("approval: models must be a non-empty list of model ids");
  return a;
}

/** Round 18 (Duet 8A, verifier contract V1): what code ran. The git HEAD, whether tracked files differ from it (untracked
 *  files are not counted), and the sha256 of the files the live path runs on, read from disk at the start of the run. */
export const CODE_FILES = Object.freeze(["scripts/lib/live-caller.mjs", "scripts/lib/live-caller-openrouter.mjs", "scripts/lib/live-caller-thinking.mjs",
  "research/open-work/packages/crux-elim-gate/gate-core.mjs", "research/open-work/packages/crux-elim-gate/fixtures.json", "scripts/crux-gate-live.mjs"]);
export function codeManifest(root = ROOT) {
  const git = (...a) => { try { return execFileSync("git", a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { return null; } };
  const head = git("rev-parse", "HEAD");
  const status = git("status", "--porcelain", "--untracked-files=no");
  const files = Object.fromEntries(CODE_FILES.map((f) => { try { return [f, sha256(fs.readFileSync(path.join(root, f)))]; } catch { return [f, null]; } }));
  return { git_head: head === null ? null : head.trim(), dirty: status === null ? null : status.trim().length > 0, files };
}

/** A pushed commit that holds the run sheet byte for byte: the preregistration the live gate asks for. */
export function preregistrationFrom({ commit, sheet, bytes, root = ROOT }) {
  if (!/^[0-9a-f]{7,40}$/.test(commit || "")) throw new Error("--registered-commit must be a commit sha");
  const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "buffer", stdio: ["ignore", "pipe", "ignore"] });
  let atCommit;
  try { atCommit = git("show", `${commit}:${SHEET_PATH}`); } catch { throw new Error(`commit ${commit} does not hold ${SHEET_PATH}`); }
  if (!atCommit.equals(bytes)) throw new Error(`the run sheet differs from the one in commit ${commit}`);
  const remote = git("branch", "-r", "--contains", commit).toString().trim();
  if (!remote) throw new Error(`commit ${commit} is not on any pushed branch`);
  return { status: "registered", registered_commit_sha: commit, study_id: sheet.study_id };
}

/** The real network: one HTTPS POST, no retry (the gate retries), a TIMEOUT error after timeoutMs. timeoutMs is a TOTAL
 *  deadline from the request's start (round 17 2A, Grok Bot GB-F1: req.setTimeout alone is an idle timer, so a reply
 *  trickled one byte at a time was never cut off). `request` is injectable for tests only. */
export function httpsPost(url, headers, body, timeoutMs, { request = https.request } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    if (u.protocol !== "https:") return reject(new Error(`refusing non-HTTPS ${u.protocol}`));
    const t0 = Date.now();
    let settled = false;
    const finish = (fn, v) => { if (settled) return; settled = true; clearTimeout(deadline); fn(v); };
    const timeoutError = () => Object.assign(new Error(`timeout after ${timeoutMs} ms`), { code: "TIMEOUT" });
    const req = request({ hostname: u.hostname, path: u.pathname + u.search, method: "POST", headers: { ...headers, "content-length": Buffer.byteLength(body) } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("error", (e) => finish(reject, e));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let json = null; try { json = JSON.parse(text); } catch { /* left null; the caller treats a 2xx with no JSON as an error at worst case */ }
        finish(resolve, { status: res.statusCode, headers: res.headers, json, text, duration_ms: Date.now() - t0 });
      });
    });
    const deadline = setTimeout(() => { const e = timeoutError(); finish(reject, e); req.destroy(e); }, timeoutMs);
    req.setTimeout(timeoutMs, () => { const e = timeoutError(); finish(reject, e); req.destroy(e); });
    req.on("error", (e) => finish(reject, e));
    req.end(body);
  });
}

/** Run mode only (round 17 2A, Grok Bot V4 and V5): a real run refuses an approval or a preregistration that is a test
 *  artefact, and an approval whose time is not after the registration commit and not before the run. */
export function checkRunAuthority({ approval, preregistration, registeredAt, nowIso }) {
  const problems = [];
  if (/TEST-ONLY/i.test(String(approval?.approval_words ?? ""))) problems.push("the approval words say TEST-ONLY: a dry run's approval is never a run's");
  if (/^0+$/.test(String(preregistration?.registered_commit_sha ?? ""))) problems.push("registered_commit_sha is all zeros (the dry run's placeholder)");
  const at = Date.parse(approval?.approved_at ?? "");
  if (!Number.isFinite(at)) problems.push("approval.approved_at is not a time");
  else {
    if (at > Date.parse(nowIso) + 60000) problems.push(`approval.approved_at ${approval.approved_at} is in the future`);
    const reg = Date.parse(registeredAt ?? "");
    if (!Number.isFinite(reg)) problems.push("the registration commit's time could not be read");
    else if (at < reg) problems.push(`approval.approved_at ${approval.approved_at} is before the registration commit (${registeredAt})`);
  }
  return problems;
}

/** A fake network for dry-run: answers like each provider, with the gate's own clean and sentinel replies. */
export async function fakeNetwork() {
  const g = await import(path.join(GATE_DIR, "gate-core.mjs"));
  const ft = await import(path.join(GATE_DIR, "fake-transport.mjs"));
  const manifest = g.loadDefaultFixtures();
  const sentinelOf = (u) => manifest.sentinels.find((s) => u.includes(s.text))?.sentinel_id;
  const sent = [];
  const post = async (url, headers, body) => {
    const b = JSON.parse(body);
    sent.push({ url, model: b.model });
    const sid = sentinelOf(b.messages.at(-1).content);
    const text = sid ? ft.defaultSentinelReply(sid) : ft.formatCleanReply();
    if (url.includes("anthropic")) return { status: 200, headers: {}, duration_ms: 1, json: { model: b.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: 700, output_tokens: 40 } } };
    const json = { id: "fake", model: b.model, choices: [{ finish_reason: "stop", message: { content: text } }], usage: { prompt_tokens: 700, completion_tokens: 40, completion_tokens_details: { reasoning_tokens: 0 } } };
    if (url.includes("openrouter")) json.provider = "Moonshot AI";
    return { status: 200, headers: {}, duration_ms: 1, json };
  };
  post.sent = sent;
  return post;
}

function keysFrom(files) {
  const keys = {};
  for (const f of files) for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && KEY_NAMES.includes(m[1]) && !keys[m[1]]) keys[m[1]] = m[2].replace(/^"(.*)"$/, "$1").replace(/\\n$/, "");
  }
  return keys;
}

/** Run the gate through the live caller. `post` is the network (real or fake); nothing else touches it. */
export async function runLive({ sheet, sheet_sha256, approval, preregistration, argv, env, keys, post, outDir, now = () => new Date().toISOString(), reserve = null, root = ROOT }) {
  const code = codeManifest(root);   // read before the gate module loads and before any call
  const g = await import(path.join(GATE_DIR, "gate-core.mjs"));
  const manifest = g.loadDefaultFixtures();
  const plan = { study_id: sheet.study_id, models: sheet.models };
  const calls = [];
  const caller = createLiveCaller({ authorization: { approval, preregistration, plan, planSha256: sheet_sha256, argv, env }, panel: sheet.models, keys, post,
    priceDate: sheet.price_date, inputTokensPerChar: sheet.input_tokens_per_char, timeoutMs: sheet.timeout_ms, onRecord: (r) => calls.push(r), now });
  const longest = Math.max(...[...manifest.sentinels.map((s) => s.text), ...manifest.arms.map((a) => a.suffix)].map((t) => g.renderUserPrompt("X".repeat(40), t, manifest.preamble).length)) + g.CODER_SYSTEM_PROMPT.length;
  const coders = [...sheet.primary_coders, ...sheet.fallback_coders.filter((c) => c?.kind !== "human")];
  const transport = gateTransport({ caller, coders, reasoningLabels: sheet.reasoning_labels, longestPromptChars: longest });
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) throw new Error(`--out ${outDir} is not empty: outputs go to a new folder`);
  if (reserve) reserve(sheet.usd_cap);   // after every check, before the first call
  fs.mkdirSync(outDir, { recursive: true });
  const started_at = now();
  const receipt = await g.runGate({ manifest, runNumber: sheet.run_number, usdCap: sheet.usd_cap, primaryCoders: sheet.primary_coders, fallbackCoders: sheet.fallback_coders, transport, modelFamilies: sheet.model_families });
  const ended_at = now();
  const receiptBytes = JSON.stringify(receipt, null, 1) + "\n";
  const callBytes = calls.map((c) => JSON.stringify(c)).join("\n") + "\n";
  const secrets = Object.values(keys).filter((s) => typeof s === "string" && s.length >= 8);
  if (secrets.some((s) => callBytes.includes(s) || receiptBytes.includes(s))) throw new Error("a key appeared in the outputs; nothing written");
  fs.writeFileSync(path.join(outDir, "receipt.json"), receiptBytes, { flag: "wx" });
  fs.writeFileSync(path.join(outDir, "calls.jsonl"), callBytes, { flag: "wx" });
  // A reply from an unpinned host halts the gate (as COST_INVALID; scripts/lib/live-caller.mjs gateTransport); the
  // summary names the real cause beside the gate's own halt reason.
  const wrongHost = calls.find((c) => c.error_code === "WRONG_HOST");
  const summary = { schema: "crux-gate-live-summary/0.2", study_id: sheet.study_id, run_sheet: SHEET_PATH, run_sheet_sha256: sheet_sha256, code, approval, preregistration,
    started_at, ended_at, api_calls_used: receipt.api_calls_used, usd_spent: receipt.usd_spent, usd_cap: sheet.usd_cap, halted_reason: receipt.halted_reason ?? null,
    stop_cause: wrongHost ? `WRONG_HOST: ${wrongHost.model_id} ${wrongHost.error_detail}; the gate halted before its next call` : null,
    pairs: Object.fromEntries(Object.entries(receipt.pairs || {}).map(([k, v]) => [k, v.state])),
    served_by: [...new Set(calls.map((c) => c.served_by).filter(Boolean))], errors: calls.filter((c) => c.error_code).map((c) => `${c.model_id} ${c.error_code}`),
    receipt_sha256: sha256(receiptBytes), calls_sha256: sha256(callBytes) };
  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 1) + "\n", { flag: "wx" });
  return { receipt, calls, summary };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const argv = process.argv.slice(2), mode = argv[0];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const all = (k) => argv.flatMap((a, i) => (a === k && argv[i + 1] ? [argv[i + 1]] : []));
  try {
    const { sheet, bytes, sheet_sha256 } = loadSheet();
    if (mode === "plan") {
      const g = await import(path.join(GATE_DIR, "gate-core.mjs"));
      const P = new Set(g.loadDefaultFixtures().arms.map((a) => a.pair_id)).size;
      console.log(`Run sheet ${SHEET_PATH} sha256 ${sheet_sha256}`);
      console.log(`Coders: ${sheet.primary_coders.map((c) => `${c.family} ${c.model_id}`).join(" · ")}; fallbacks: ${sheet.fallback_coders.length || "none"}`);
      console.log(`Calls: ${g.plannedNominalCalls(P)} planned, at most ${Math.min(g.hardApiCallCap(P), sheet.max_calls)}. Ceiling $${sheet.usd_cap} (checked before every call). Worst case for the planned calls: $${(g.plannedNominalCalls(P) / 3 * sheet.primary_coders.reduce((t, c) => t + c.estimated_call_usd, 0)).toFixed(2)}.`);
    } else if (mode === "dry-run") {
      const out = val("--out"); if (!out) throw new Error("pass --out <new folder>");
      const post = await fakeNetwork();
      const at = new Date().toISOString();
      const approval = approvalFrom({ sheet, sheet_sha256, words: "TEST-ONLY dry run, not an approval", at });
      const dryArgv = ["--live", "--yes", "--experiment", sheet.study_id, "--max-usd", String(sheet.usd_cap), "--max-calls", String(sheet.max_calls)];
      const keys = Object.fromEntries(Object.values(PROVIDER_KEY).map((k) => [k, `TEST-ONLY-${k}`]));
      const r = await runLive({ sheet, sheet_sha256, approval, preregistration: { status: "registered", registered_commit_sha: "0000000", study_id: sheet.study_id }, argv: dryArgv, env: { OMNARAI_LAB_LIVE: "1" }, keys, post, outDir: path.resolve(out) });
      console.log(`DRY RUN ($0, fake network): ${r.summary.api_calls_used} calls, $${r.summary.usd_spent.toFixed(4)} at list price on fake usage; pairs ${JSON.stringify(r.summary.pairs)}; errors ${r.summary.errors.length}. Outputs in ${out}.`);
    } else if (mode === "approve") {
      const words = val("--words"), file = val("--out-file");
      if (!file) throw new Error("pass --out-file <path>");
      const a = approvalFrom({ sheet, sheet_sha256, words, at: new Date().toISOString() });
      fs.writeFileSync(file, JSON.stringify(a, null, 1) + "\n", { flag: "wx" });
      console.log(`Approval written for run sheet ${sheet_sha256.slice(0, 12)}…: $${a.max_usd}, ${a.max_calls} calls, words "${a.approval_words}".`);
    } else if (mode === "run") {
      const out = val("--out"); if (!out) throw new Error("pass --out <new folder>");
      const approval = readApproval(fs.readFileSync(val("--approval") || ""));
      const preregistration = preregistrationFrom({ commit: val("--registered-commit"), sheet, bytes });
      const registeredAt = execFileSync("git", ["log", "-1", "--format=%cI", preregistration.registered_commit_sha], { cwd: ROOT, encoding: "utf8" }).trim();
      const authority = checkRunAuthority({ approval, preregistration, registeredAt, nowIso: new Date().toISOString() });
      if (authority.length) throw new Error(`refused before any reservation or call: ${authority.join("; ")}`);
      const envFiles = all("--env-file"); if (!envFiles.length) throw new Error("pass --env-file <file> (keys and Blob tokens)");
      const keys = keysFrom(envFiles);
      for (const k of ["BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"]) if (!keys[k]) throw new Error(`${k} is needed to reserve on the budget ledger; nothing was spent`);
      const reserve = (usd) => {
        const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(usd), "--label", `${sheet.study_id} (crux gate, Open Work)`], { stdio: "inherit", cwd: ROOT, env: { ...process.env, BLOB_READ_WRITE_TOKEN: keys.BLOB_READ_WRITE_TOKEN, PRIVATE_BLOB_READ_WRITE_TOKEN: keys.PRIVATE_BLOB_READ_WRITE_TOKEN } });
        if (r.status !== 0) throw new Error("the budget ledger refused the reservation: nothing spent");
      };
      const r = await runLive({ sheet, sheet_sha256, approval, preregistration, argv, env: process.env, keys, post: httpsPost, outDir: path.resolve(out), reserve });
      console.log(`GATE RUN: ${r.summary.api_calls_used} calls, $${r.summary.usd_spent.toFixed(4)}; pairs ${JSON.stringify(r.summary.pairs)}; halted ${r.summary.halted_reason ?? "no"}; errors ${r.summary.errors.length}. Outputs in ${out}.`);
    } else {
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 26).join("\n"));
      process.exitCode = mode ? 2 : 0;
    }
  } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }
}
