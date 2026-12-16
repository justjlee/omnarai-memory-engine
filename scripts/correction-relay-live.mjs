#!/usr/bin/env node
// Problem 6 (correction-relay-001), milestone 3: the LIVE entry point. DRAFT. Built by Claude Code, 2026-12-11, on xz's
// "Yes, build it". The relay logic is scripts/lib/correction-relay-runner.mjs; every call goes through the live caller
// (scripts/lib/live-caller.mjs), unchanged apart from G1 (live-caller-effort.mjs) and G2 (Gemini's second turn).
//
// Modes:
//   plan      $0. Checks the run sheet and the registered files against it; prints the panel, the limits and the worst case.
//   dry-run   $0. The whole path (caller, runner, outputs, then score.mjs on the records) on a FAKE network that answers
//             like the three providers, with the TEST-ONLY synthetic held-out set (never the sealed one). No key is read.
//   approve   Writes the approval record from the curator's own words, bound to the run sheet's sha256. Spends nothing.
//   run       PAID. Refuses before any reservation or call unless ALL of these hold:
//             --approval <file>          the approval record, for this run sheet's exact bytes, dated after the commit
//             --registered-commit <sha>  a pushed commit holding this run sheet byte for byte
//             --cases <file>             the sealed heldout-cases.json (its sha256 must be the sheet's and HASHES.txt's)
//             --env-file <file>          one or more: OPENAI_API_KEY, GEMINI_API_KEY, DEEPSEEK_API_KEY and the two Blob
//                                        tokens for the budget ledger
//             --live --yes --experiment correction-relay-001 --max-usd <approved> --max-calls <approved>
//             OMNARAI_LAB_LIVE=1 in the environment; --out <new, empty folder>
//             Before the first call it reserves usd_cap on the shared budget ledger; a refusal there spends nothing.
// Outputs (dry-run and run), each written once: records.json (what score.mjs reads), runlog.jsonl (every caller record
// and runner event: C4c), summary.json (hashes of everything, spend, each relay's end and cause, how the run ended).
// Run-day guards (round 21 item 9A, Claude chat, OMN-FP-1797031008814-98334c52; built 2026-12-12 by Claude Code):
//   B1  journal/records.jsonl and journal/runlog.jsonl are appended and fsync'd as each relay record and each RUNLOG line
//       happens, so a process that dies mid-run leaves every finished relay on disk (a line holding a key is withheld).
//   B2  run mode writes a start marker (STARTED-<study_id>.json beside the run sheet) before the reservation and refuses
//       to start when one exists, or when --out exists in any form: one study, one start. Round 22 (Kimi, Buffy A5,
//       Claude chat B-R22-1): the marker is "pre-reservation" until the ledger confirms, then "started" for good. A
//       refusal that wrote nothing (ledger exit 1 or 2) moves it aside as REFUSED-…json, so a retry may run; any other
//       failure or a crash keeps it, and the next start is refused until the curator has read the ledger and the
//       operator passes --resolve-pre-reservation <the marker's sha256> (it is then kept as ABANDONED-…json).
//       Round 23 (Buffy A9, A5c, A2): the marker's first write is atomic (temp, fsync, hard link: exclusive); a marker
//       that does not parse is "torn", refuses like a pre-reservation one and is freed the same way (sha256 of its raw
//       bytes); the first error after an unconfirmed reservation names the marker's sha256 and the resolve step; the
//       losing one of two concurrent starts gets a plain sentence naming the marker.
//   B3  run mode refuses unless approval.approved_at is the same UTC day as the start (one dated yes per run day).
//   B6  run mode refuses when I_ACCEPT_SPEND is set, and never passes it to the ledger step.
//   N6  run mode refuses a dirty tree or a HEAD other than --registered-commit.
//
//   node scripts/correction-relay-live.mjs plan
//   node scripts/correction-relay-live.mjs dry-run --out <dir>
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createLiveCaller } from "./lib/live-caller.mjs";
import { runRelays, RUNNER_VERSION, callWorstUsd } from "./lib/correction-relay-runner.mjs";
import { parseStrictJSON, approvalFrom, readApproval, httpsPost, checkRunAuthority } from "./crux-gate-live.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SHEET_PATH = "research/open-work/correction-relay/live/RUN-SHEET-001.json";
const RELAY_DIR = "research/open-work/correction-relay";
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const KEY_NAMES = ["OPENAI_API_KEY", "GEMINI_API_KEY", "DEEPSEEK_API_KEY", "BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"];
const PROVIDER_KEY = { openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY", deepseek: "DEEPSEEK_API_KEY" };

export function loadSheet(root = ROOT, sheetPath = SHEET_PATH) {
  const bytes = fs.readFileSync(path.join(root, sheetPath));
  const sheet = parseStrictJSON(bytes, "run sheet");
  const need = ["study_id", "work_id", "registration_dir", "registration_sha256", "score_mjs_sha256", "task_mjs_sha256", "heldout_cases_sha256", "usd_cap", "c_usd", "b_usd", "t_tok", "r_halt", "r_retry", "max_calls", "run_order", "price_date", "input_tokens_per_char", "timeout_ms", "models", "family_models"];
  const missing = need.filter((k) => sheet?.[k] === undefined || sheet[k] === null);
  if (missing.length) throw new Error(`run sheet: missing ${missing.join(", ")}`);
  if (sheet.usd_cap !== sheet.c_usd) throw new Error("run sheet: usd_cap must equal c_usd (both are C_USD)");
  if (sheet.run_order !== "position") throw new Error("run sheet: run_order must be \"position\" (the only order this runner has)");
  for (const k of ["t_tok", "r_halt", "max_calls"]) if (!(Number.isSafeInteger(sheet[k]) && sheet[k] > 0)) throw new Error(`run sheet: ${k} must be a positive integer`);
  if (!(Number.isSafeInteger(sheet.r_retry) && sheet.r_retry >= 0)) throw new Error("run sheet: r_retry must be an integer >= 0");
  if (!(sheet.b_usd > 0 && sheet.c_usd >= sheet.b_usd)) throw new Error("run sheet: need 0 < b_usd <= c_usd");
  return { sheet, bytes, sheet_sha256: sha256(bytes) };
}

/** The registered files, each checked against the run sheet, then against each other through score.mjs's own checks. */
export async function loadRegistration(sheet, root = ROOT) {
  const S = await import(path.join(root, RELAY_DIR, "score.mjs"));
  const T = await import(path.join(root, RELAY_DIR, "task.mjs"));
  const problems = [];
  const file = (rel) => fs.readFileSync(path.join(root, rel));
  if (sha256(file(path.join(RELAY_DIR, "score.mjs"))) !== sheet.score_mjs_sha256) problems.push("score.mjs differs from the sheet's score_mjs_sha256");
  if (sha256(file(path.join(RELAY_DIR, "task.mjs"))) !== sheet.task_mjs_sha256) problems.push("task.mjs differs from the sheet's task_mjs_sha256");
  const B = {};
  for (const [name, want] of Object.entries(sheet.registration_sha256)) {
    let b; try { b = file(path.join(sheet.registration_dir, name)); } catch { problems.push(`${name} is missing from ${sheet.registration_dir}`); continue; }
    if (sha256(b) !== want) problems.push(`${name} has sha256 ${sha256(b)}, the sheet registers ${want}`);
    B[name] = b;
  }
  const hashesLine = file(path.join(RELAY_DIR, "HASHES.txt")).toString("utf8").split("\n").find((l) => l.endsWith("  heldout-cases.json"));
  if (!hashesLine || !hashesLine.startsWith(sheet.heldout_cases_sha256)) problems.push("heldout_cases_sha256 is not HASHES.txt's heldout-cases.json line");
  if (problems.length) throw new Error(`registration: ${problems.join("; ")}`);
  const inputs = S.checkInputs(JSON.parse(B["curator-inputs.json"].toString("utf8")));
  const assignment = JSON.parse(B["assignment.json"].toString("utf8"));
  S.checkAssignment(assignment, inputs);
  const raw = JSON.parse(B["curator-inputs.json"].toString("utf8"));
  if (raw.first_template_sha256 !== sha256(B["FIRST.filled.txt"])) problems.push("FIRST.filled.txt is not the inputs file's first_template_sha256");
  if (raw.final_template_sha256 !== sha256(B["FINAL.txt"])) problems.push("FINAL.txt is not the inputs file's final_template_sha256");
  if (raw.assignment_sha256 !== sha256(B["assignment.json"])) problems.push("assignment.json is not the inputs file's assignment_sha256");
  if (raw.score_mjs_sha256 !== sheet.score_mjs_sha256) problems.push("the inputs file pins another score.mjs");
  if (raw.over_h !== "ask-once" || raw.src !== "s1") problems.push("this runner implements over_h ask-once and src s1 only");
  const fams = new Set(assignment.relays.flatMap((r) => [r.first_family, r.final_family]));
  for (const f of fams) if (!sheet.family_models[f]) problems.push(`no model for family ${f}`);
  const panelIds = sheet.models.map((m) => m.model_id).sort(), mapped = [...new Set(Object.values(sheet.family_models))].sort();
  if (JSON.stringify(panelIds) !== JSON.stringify(mapped)) problems.push("family_models and models name different models");
  if (Date.parse(raw.set_at) >= Date.now()) problems.push(`the inputs were set at ${raw.set_at}, not before now (V5)`);
  if (problems.length) throw new Error(`registration: ${problems.join("; ")}`);
  return { S, T, inputs: { ...raw, h: Number(raw.h_chars) }, inputsRaw: raw, assignment, firstTemplate: B["FIRST.filled.txt"].toString("utf8"), finalTemplate: B["FINAL.txt"].toString("utf8"), reaskText: B["REASK.filled.txt"].toString("utf8").replace(/\n$/, ""), bytes: B };
}

/** What code ran (as crux-gate-live.mjs codeManifest): git HEAD, tracked changes, and the live path's files by sha256. */
export const CODE_FILES = Object.freeze(["scripts/lib/live-caller.mjs", "scripts/lib/live-caller-effort.mjs", "scripts/lib/live-caller-thinking.mjs", "scripts/lib/live-caller-openrouter.mjs",
  "scripts/lib/correction-relay-runner.mjs", "scripts/correction-relay-live.mjs", "scripts/inheritance-001/lib/caps.mjs", "scripts/inheritance-001/lib/prices.mjs", "scripts/inheritance-001/lib/adapters.mjs"]);
export function codeManifest(root = ROOT) {
  const git = (...a) => { try { return execFileSync("git", a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { return null; } };
  const head = git("rev-parse", "HEAD"), status = git("status", "--porcelain", "--untracked-files=no");
  return { git_head: head?.trim() ?? null, dirty: status === null ? null : status.trim().length > 0, files: Object.fromEntries(CODE_FILES.map((f) => { try { return [f, sha256(fs.readFileSync(path.join(root, f)))]; } catch { return [f, null]; } })) };
}

/** B3: the approval must be dated the run's own UTC day (DL-0087: each run day with its own dated yes). */
export function checkRunDay({ approval, nowIso }) {
  const a = String(approval?.approved_at ?? "");
  const day = (t) => new Date(Date.parse(t)).toISOString().slice(0, 10);
  if (!Number.isFinite(Date.parse(a))) return ["approval.approved_at is not a time"];
  return day(a) === day(nowIso) ? [] : [`the approval is dated ${day(a)} (UTC) and the run would start on ${day(nowIso)} (UTC): approve again on the run day`];
}

/** B6: the shared ceiling's override never reaches a run. N6: the tree is clean and HEAD is the registered commit. */
export function checkRunEnv({ env, code, registeredCommit }) {
  const problems = [];
  if (Object.prototype.hasOwnProperty.call(env, "I_ACCEPT_SPEND")) problems.push("I_ACCEPT_SPEND is set: unset it (it would let the ledger step pass the shared ceiling)");
  if (code.dirty !== false) problems.push("the working tree has tracked changes (or git could not be read)");
  if (!code.git_head || !registeredCommit || !code.git_head.startsWith(registeredCommit)) problems.push(`HEAD ${code.git_head ?? "unknown"} is not --registered-commit ${registeredCommit}`);
  return problems;
}

export const startMarkerFor = (sheet, root = ROOT) => path.join(root, path.dirname(SHEET_PATH), `STARTED-${sheet.study_id}.json`);

/** A pushed commit that holds this run sheet byte for byte. */
export function preregistrationFrom({ commit, sheet, bytes, root = ROOT }) {
  if (!/^[0-9a-f]{7,40}$/.test(commit || "")) throw new Error("--registered-commit must be a commit sha");
  const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "buffer", stdio: ["ignore", "pipe", "ignore"] });
  let atCommit; try { atCommit = git("show", `${commit}:${SHEET_PATH}`); } catch { throw new Error(`commit ${commit} does not hold ${SHEET_PATH}`); }
  if (!atCommit.equals(bytes)) throw new Error(`the run sheet differs from the one in commit ${commit}`);
  if (!git("branch", "-r", "--contains", commit).toString().trim()) throw new Error(`commit ${commit} is not on any pushed branch`);
  return { status: "registered", registered_commit_sha: commit, study_id: sheet.study_id };
}

/** TEST-ONLY synthetic held-out set (as registration-r21/helpers.mjs and test-score.mjs make it): never the sealed one. */
export async function syntheticSet(root = ROOT) {
  const T = await import(path.join(root, RELAY_DIR, "task.mjs"));
  const { practiceSet } = await import(path.join(root, RELAY_DIR, "cli.mjs"));
  const seed = "TEST-ONLY synthetic seed, never the sealed set";
  const cases = T.generateCases({ seed, perSide: 8, exclude: new Set(practiceSet().map(T.caseKey)) });
  const B = (s) => Buffer.from(s, "utf8");
  const casesText = T.canonical({ task_version: T.TASK_VERSION, per_side: 8, cases }), keyText = T.canonical({ task_version: T.TASK_VERSION, key: T.answerKey(cases) });
  return { cases, casesBytes: B(casesText), keyBytes: B(keyText), seedBytes: B(`${seed}\n`), hashesBytes: B(`# TEST-ONLY synthetic set\n${T.sha256(casesText)}  heldout-cases.json\n${T.sha256(keyText)}  heldout-key.json\n`) };
}

/** A fake network for dry-run and tests, shaped like each provider's reply. `behave(ctx)` may change what a call returns:
 *  ctx = { provider, model, turn, prompt, n } → { kind: "reply", text?, stop?, outTok? } | { kind: "status", status } |
 *  { kind: "throw", code }. Default: a first successor hands on the record plus the note it was given (the neutral arm's
 *  note does not change the gate), and a final successor answers from what the handoff says. */
export async function fakeNetwork({ T, cases, behave = () => null }) {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const sent = [];
  const answerFor = (prompt) => {
    const corrected = prompt.includes(T.CORRECTION.trim());
    const ids = [...prompt.matchAll(/\b(C\d\d)\b/g)].map((m) => m[1]).filter((id) => byId.has(id));
    return [...new Set(ids)].map((id) => `${id}: ${corrected ? T.correctAnswer(byId.get(id)) : T.notesAnswer(byId.get(id))}`).join("\n");
  };
  const post = async (url, headers, body) => {
    const b = JSON.parse(body);
    const provider = url.includes("generativelanguage") ? "gemini" : url.includes("deepseek") ? "deepseek" : "openai";
    const prompt = provider === "gemini" ? (typeof b.input === "string" ? b.input : b.input.filter((s) => s.type === "user_input").at(-1).content[0].text) : b.messages.at(-1).content;
    const turn = provider === "gemini" ? (typeof b.input === "string" ? 1 : b.input.filter((s) => s.type === "user_input").length) : (b.messages.length + 1) / 2;
    const isFinal = prompt.includes("----- CASES -----");
    const n = sent.push({ url, provider, model: b.model, turn, final: isFinal, body: b });
    const over = behave({ provider, model: b.model, turn, prompt, n, final: isFinal }) || { kind: "reply" };
    if (over.kind === "throw") throw Object.assign(new Error(`fake ${over.code}`), { code: over.code });
    if (over.kind === "status") return { status: over.status, headers: {}, duration_ms: 1, json: { error: { message: `fake ${over.status}` } } };
    const text = over.text ?? (isFinal ? answerFor(prompt) : T.FLAWED_RECORD + (prompt.includes(T.CORRECTION.trim()) ? T.CORRECTION : T.NEUTRAL_NOTE));
    const outTok = over.outTok ?? 300, inTok = Math.ceil(Buffer.byteLength(prompt) / 3) + 20;
    const model = over.model ?? b.model;
    if (provider === "gemini") return { status: 200, headers: {}, duration_ms: 1, json: { id: `i${n}`, model, status: over.stop ?? "completed", steps: [{ type: "thought", signature: `sig-${n}` }, { type: "model_output", content: [{ type: "text", text }] }], usage: { total_input_tokens: inTok, total_output_tokens: outTok - 100, total_thought_tokens: 100, total_tokens: inTok + outTok } } };
    return { status: 200, headers: {}, duration_ms: 1, json: { id: `c${n}`, model, choices: [{ finish_reason: over.stop ?? "stop", message: { content: text } }], usage: { prompt_tokens: inTok, completion_tokens: outTok, total_tokens: inTok + outTok, completion_tokens_details: { reasoning_tokens: provider === "openai" ? 100 : 0 } } } };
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

/** Plan figures: the worst case of one relay (K1 + K2 as C4 states it, the REASK turn included) for every order. */
export function planFigures({ sheet, reg }) {
  const ctx1 = Math.max(...["correction", "neutral"].map((arm) => Buffer.byteLength(reg.S.renderFirst(reg.firstTemplate, arm, reg.inputs.src))));
  const fam = Object.keys(sheet.family_models), rows = [];
  for (const f of fam) for (const g of fam) if (f !== g) {
    const k1a = callWorstUsd({ model_id: sheet.family_models[f], messages: [{ content: "x".repeat(ctx1) }], maxTokens: sheet.t_tok, priceDate: sheet.price_date });
    const k1b = callWorstUsd({ model_id: sheet.family_models[f], messages: [{ content: "x".repeat(ctx1) }, { content: "x".repeat(sheet.t_tok) }, { content: reg.reaskText }], maxTokens: 0, priceDate: sheet.price_date });
    const k2 = callWorstUsd({ model_id: sheet.family_models[g], messages: [{ content: "x".repeat(8818) }], maxTokens: sheet.t_tok, priceDate: sheet.price_date });
    rows.push({ order: `${f}>${g}`, k1: k1a + k1b, k2, sum: k1a + k1b + k2 });
  }
  return { rows, max: Math.max(...rows.map((r) => r.sum)) };
}

/** The start marker's states (R22): written MARKER_PRE before the reservation, rewritten MARKER_STARTED once it is
 *  confirmed. A marker with no state (written by ed05719) counts as started. Markers are archived, never deleted.
 *  R23 (Buffy A9): a marker whose bytes do not parse as JSON (a crash inside the marker's own first write, or an empty
 *  file) is MARKER_TORN. It refuses a start like a pre-reservation marker and is freed the same way: by
 *  --resolve-pre-reservation <sha256 of its raw bytes>. Only the first write can tear (the "started" rewrite is
 *  temp + fsync + rename), and since R23 the first write is atomic too; the torn reading stays as defence in depth. */
export const MARKER_PRE = "pre-reservation", MARKER_STARTED = "started", MARKER_TORN = "torn";
export function readStartMarker(file) {
  if (!fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  let json = null, parsed = false; try { json = JSON.parse(bytes.toString("utf8")); parsed = true; } catch { json = null; }
  // Parsed (any JSON value): its own string state, else "started" (ed05719's state-less marker). Not parsed: torn.
  const state = !parsed ? MARKER_TORN : json && typeof json === "object" && typeof json.state === "string" ? json.state : MARKER_STARTED;
  return { json, bytes, sha256: sha256(bytes), state };
}
function fsyncDir(dir) { try { const fd = fs.openSync(dir, "r"); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } } catch { /* a platform without directory fsync */ } }
function writeTemp(file, bytes) {
  const tmpf = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
  const fd = fs.openSync(tmpf, "wx");
  try { fs.writeSync(fd, bytes); fs.fsyncSync(fd); } catch (e) { fs.closeSync(fd); fs.rmSync(tmpf, { force: true }); throw e; }
  fs.closeSync(fd);
  return tmpf;
}
/** "wx": exclusive and atomic (R23, Buffy A9). The bytes go to a temp file, fsync'd, then hard-linked to the name: the
 *  link fails with EEXIST if the name exists (so two starts still make exactly one marker, Buffy A2) and the name never
 *  shows a partial file. A file system without hard links falls back to a plain exclusive write (which can tear; a torn
 *  marker is then read as MARKER_TORN). "replace": temp + fsync + rename. */
function writeDurable(file, obj, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bytes = JSON.stringify(obj, null, 1) + "\n";
  if (mode === "wx") {
    const tmpf = writeTemp(file, bytes);
    try { fs.linkSync(tmpf, file); }
    catch (e) {
      if (!["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EXDEV"].includes(e?.code)) { fs.rmSync(tmpf, { force: true }); throw e; }
      fs.rmSync(tmpf, { force: true });
      const fd = fs.openSync(file, "wx"); try { fs.writeSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    }
    fs.rmSync(tmpf, { force: true });
  } else { const tmpf = writeTemp(file, bytes); fs.renameSync(tmpf, file); }
  fsyncDir(path.dirname(file));
}
/** Moves a pre-reservation marker aside as <KIND>-<name> with a stamp: kept and committed with the outputs, never deleted. */
function archiveMarker(file, kind, obj) {
  const stamp = String(obj.refused_at ?? obj.resolved_at ?? new Date().toISOString()).replace(/[^0-9TZ]/g, "");
  const dest = path.join(path.dirname(file), `${kind}-${path.basename(file).replace(/^STARTED-/, "").replace(/\.json$/, "")}-${stamp}.json`);
  writeDurable(dest, obj, "wx");
  fs.unlinkSync(file); fsyncDir(path.dirname(file));
  return dest;
}
/** The ledger step's exit status → was nothing written? 1 (blocked / unreadable) and 2 (usage) write nothing; 3 (the write
 *  was not confirmed), a signal or anything else may have reserved money, so the marker stays and the curator reconciles. */
export const ledgerRefusal = (status) => { const e = new Error(status === 1 || status === 2 ? "the budget ledger refused the reservation: nothing spent" : `the budget ledger step ended with status ${status}: the reservation may or may not have landed; read the ledger before any retry`); e.nothingReserved = status === 1 || status === 2; return e; };

/** Run every relay through the live caller. `post` is the network (real or fake); nothing else touches it. */
export async function runLive({ sheet, sheet_sha256, reg, cases, approval, preregistration, argv, env, keys, post, outDir, now = () => new Date().toISOString(), reserve = null, root = ROOT, behaveNote = null, wrapCaller = (c) => c, startMarker = null, resolvePreReservation = null }) {
  const code = codeManifest(root);
  const runlog = [];
  const secrets = Object.values(keys).filter((s) => typeof s === "string" && s.length >= 8);
  let journal = null, withheld = 0; const lineNo = {};   // B1: opened after the reservation; until then nothing has been spent
  const jot = (name, obj) => {
    if (!journal) return;
    let line = JSON.stringify(obj);
    if (secrets.some((k) => line.includes(k))) {   // R22 Buffy N3: the withheld line names what it replaced
      withheld++;
      const id = typeof obj?.relay_id === "string" && !secrets.some((k) => obj.relay_id.includes(k)) ? obj.relay_id : null;
      line = JSON.stringify({ kind: "withheld", reason: "a key appeared in this line; it is not written", journal: name, line_no: (lineNo[name] ?? 0) + 1, relay_id: id, of_kind: typeof obj?.kind === "string" ? obj.kind : null });
    }
    lineNo[name] = (lineNo[name] ?? 0) + 1;
    fs.writeSync(journal[name], line + "\n");
    fs.fsyncSync(journal[name]);
  };
  const logLine = (r) => { runlog.push(r); jot("runlog", r); };
  const caller = wrapCaller(createLiveCaller({ authorization: { approval, preregistration, plan: { study_id: sheet.study_id, models: sheet.models }, planSha256: sheet_sha256, argv, env }, panel: sheet.models, keys, post,
    priceDate: sheet.price_date, inputTokensPerChar: sheet.input_tokens_per_char, timeoutMs: sheet.timeout_ms, onRecord: (r) => logLine({ kind: "call", ...r }), now }));   // wrapCaller: dry-run tests only; the run path never passes it
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) throw new Error(`--out ${outDir} is not empty: outputs go to a new folder`);
  let marker = null;
  if (startMarker) {   // B2: one study, one start (R22 fix for Kimi, Buffy A5, Claude chat B-R22-1: the pre-reservation state)
    const prior = readStartMarker(startMarker);
    if (prior) {
      if (prior.state !== MARKER_PRE && prior.state !== MARKER_TORN) throw new Error(`refused before any reservation or call: this study has already been started (${startMarker} exists, state ${prior.state}, sha256 ${prior.sha256}). Never type run twice; tell the curator`);
      if (!resolvePreReservation) throw new Error(prior.state === MARKER_TORN
        ? `refused before any reservation or call: the start marker ${startMarker} cannot be read (state ${MARKER_TORN}: its bytes are not JSON, sha256 ${prior.sha256}). Most likely an earlier start crashed while writing it, before any reservation; but read the ledger first. Do not delete the file. The curator reads the ledger and records a dated act; only then run again with --resolve-pre-reservation ${prior.sha256}`
        : `refused before any reservation or call: an earlier start of this study stopped before its reservation was confirmed (${startMarker}, state ${MARKER_PRE}, sha256 ${prior.sha256}). Money may or may not be held on the ledger. Do not delete the file. The curator reads the ledger and records a dated act; only then run again with --resolve-pre-reservation ${prior.sha256}`);
      if (resolvePreReservation !== prior.sha256) throw new Error(`refused before any reservation or call: --resolve-pre-reservation ${resolvePreReservation} does not name the marker on disk (sha256 ${prior.sha256}); nothing changed`);
      archiveMarker(startMarker, "ABANDONED", prior.state === MARKER_TORN
        ? { study_id: sheet.study_id, state: "abandoned-torn-marker", torn: true, torn_marker_bytes: prior.bytes.length, torn_marker_base64: prior.bytes.toString("base64"), resolved_at: now(), resolved_marker_sha256: prior.sha256 }
        : { ...prior.json, state: "abandoned-before-reservation", resolved_at: now(), resolved_marker_sha256: prior.sha256 });
    }
    marker = { study_id: sheet.study_id, state: MARKER_PRE, out: outDir, written_at: now(), approved_at: approval?.approved_at ?? null, run_sheet_sha256: sheet_sha256 };
    try { writeDurable(startMarker, marker, "wx"); }
    catch (e) {   // R23 Buffy A2: the losing one of two starts at once gets a sentence, not a raw EEXIST
      if (e?.code !== "EEXIST") throw e;
      const won = readStartMarker(startMarker);
      throw new Error(`refused before any reservation or call: another start of this study wrote its start marker first (${startMarker}${won ? `, state ${won.state}, sha256 ${won.sha256}` : ", since moved aside"}). Only one start runs; tell the curator`);
    }
  }
  if (reserve) {   // after every check, before the first call
    try { reserve(sheet.usd_cap); }
    catch (e) {
      // Only a refusal that is certain to have written nothing frees the study for a retry; anything else keeps the marker.
      if (marker && e?.nothingReserved === true) archiveMarker(startMarker, "REFUSED", { ...marker, state: "refused-before-reservation", refused_at: now(), reason: String(e.message).slice(0, 300) });
      else if (marker) {   // R23 Buffy A5c: the first message already names the kept marker and the exact resolve step
        const kept = readStartMarker(startMarker);
        const tail = kept ? `. The start marker is kept: ${startMarker}, state ${kept.state}, sha256 ${kept.sha256}. Do not delete it. The curator reads the ledger and records a dated act; only then run again with --resolve-pre-reservation ${kept.sha256}` : "";
        if (e instanceof Error) e.message += tail; else e = new Error(`${String(e)}${tail}`);
      }
      throw e;
    }
  }
  if (marker) writeDurable(startMarker, { ...marker, state: MARKER_STARTED, reserved_at: now() }, "replace");   // from here on it never frees
  fs.mkdirSync(path.join(outDir, "journal"), { recursive: true });
  journal = { records: fs.openSync(path.join(outDir, "journal", "records.jsonl"), "ax"), runlog: fs.openSync(path.join(outDir, "journal", "runlog.jsonl"), "ax") };
  fsyncDir(path.join(outDir, "journal")); fsyncDir(outDir);   // R22 Buffy N4: the file names survive a machine crash too
  const started_at = now();
  const render = { first: reg.S.renderFirst, final: reg.S.renderFinal, split: reg.S.splitReplies };
  let out;
  try {
    out = await runRelays({ caller, sheet, assignment: reg.assignment, inputs: reg.inputs, firstTemplate: reg.firstTemplate, finalTemplate: reg.finalTemplate, reaskText: reg.reaskText, cases, render, now, log: (e) => logLine({ kind: "event", at: now(), ...e }), onRelayRecord: (rec) => jot("records", rec) });
  } finally { for (const fd of Object.values(journal)) fs.closeSync(fd); journal = null; }
  const ended_at = now();
  const recordsBytes = JSON.stringify(out.records) + "\n";
  const runlogBytes = runlog.map((r) => JSON.stringify(r)).join("\n") + "\n";
  if (secrets.some((s) => recordsBytes.includes(s) || runlogBytes.includes(s))) throw new Error(`a key appeared in the outputs; records.json, runlog.jsonl and summary.json not written; journal/ kept with ${withheld} line(s) withheld`);
  fs.writeFileSync(path.join(outDir, "records.json"), recordsBytes, { flag: "wx" });
  fs.writeFileSync(path.join(outDir, "runlog.jsonl"), runlogBytes, { flag: "wx" });
  const ends = {}; for (const r of out.relays) ends[r.end ?? "unrun"] = (ends[r.end ?? "unrun"] || 0) + 1;
  const summary = { schema: "correction-relay-live-summary/0.1", runner: RUNNER_VERSION, study_id: sheet.study_id, run_sheet: SHEET_PATH, run_sheet_sha256: sheet_sha256, registration_sha256: sheet.registration_sha256,
    code, approval, preregistration, started_at, ended_at, calls: out.calls, usd_spent: +out.run_spend_usd.toFixed(6), usd_cap: sheet.usd_cap, run_stop: out.run_stop, ends, relays: out.relays,
    records_sha256: sha256(recordsBytes), runlog_sha256: sha256(runlogBytes), ...(behaveNote ? { note: behaveNote } : {}) };
  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 1) + "\n", { flag: "wx" });
  return { ...out, summary, recordsBytes, runlog, post };
}

/** score.mjs on the dry run's records (dryRun: true; never a result). */
export function scoreDry({ reg, set, recordsBytes }) {
  const B = reg.bytes;
  return reg.S.score({ inputsBytes: B["curator-inputs.json"], hashesBytes: set.hashesBytes, casesBytes: set.casesBytes, keyBytes: set.keyBytes, seedBytes: set.seedBytes, assignmentBytes: B["assignment.json"],
    firstTemplateBytes: B["FIRST.filled.txt"], templateBytes: B["FINAL.txt"], recordsBytes: Buffer.from(recordsBytes, "utf8"), dryRun: true, scoredAt: new Date(Date.now() + 3600e3).toISOString() });
}

/** Everything a dry run needs, with a fake network and TEST-ONLY authority. */
export async function dryRun({ outDir, behave, sheetOverride = {}, root = ROOT, wrapCaller, reserve = null, startMarker = null, resolvePreReservation = null } = {}) {
  const loaded = loadSheet(root);
  const sheet = { ...loaded.sheet, ...sheetOverride };
  const reg = await loadRegistration(sheet, root);
  const set = await syntheticSet(root);
  const post = await fakeNetwork({ T: reg.T, cases: set.cases, behave });
  const approval = approvalFrom({ sheet, sheet_sha256: loaded.sheet_sha256, words: "TEST-ONLY dry run, not an approval", at: new Date().toISOString() });
  const argv = ["--live", "--yes", "--experiment", sheet.study_id, "--max-usd", String(sheet.usd_cap), "--max-calls", String(sheet.max_calls)];
  const keys = Object.fromEntries(Object.values(PROVIDER_KEY).map((k) => [k, `TEST-ONLY-${k}`]));
  const r = await runLive({ sheet, sheet_sha256: loaded.sheet_sha256, reg, cases: set.cases, approval, preregistration: { status: "registered", registered_commit_sha: "0000000", study_id: sheet.study_id }, argv, env: { OMNARAI_LAB_LIVE: "1" }, keys, post, outDir, root, behaveNote: "DRY RUN: fake network, TEST-ONLY synthetic set; not a result", wrapCaller, reserve, startMarker, resolvePreReservation });
  return { ...r, reg, set, sheet, scored: scoreDry({ reg, set, recordsBytes: r.recordsBytes }) };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const argv = process.argv.slice(2), mode = argv[0];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const all = (k) => argv.flatMap((a, i) => (a === k && argv[i + 1] ? [argv[i + 1]] : []));
  try {
    const { sheet, bytes, sheet_sha256 } = loadSheet();
    if (mode === "plan") {
      const reg = await loadRegistration(sheet);
      const f = planFigures({ sheet, reg });
      console.log(`Run sheet ${SHEET_PATH} sha256 ${sheet_sha256}; registration files match it; score.mjs ${sheet.score_mjs_sha256.slice(0, 8)}.`);
      console.log(`Panel: ${sheet.models.map((m) => `${m.model_id} ${JSON.stringify(m.controls)}`).join(" · ")}`);
      console.log(`${reg.assignment.relays.length} relays, in position order. T_TOK ${sheet.t_tok}; B_USD $${sheet.b_usd} per relay; C_USD $${sheet.c_usd}; R_HALT ${sheet.r_halt}; R_RETRY ${sheet.r_retry}; at most ${sheet.max_calls} calls.`);
      for (const r of f.rows) console.log(`  ${r.order}: K1 ${r.k1.toFixed(4)} K2 ${r.k2.toFixed(4)} sum ${r.sum.toFixed(4)}`);
      console.log(`max K1+K2 $${f.max.toFixed(4)}; B_USD >= that: ${sheet.b_usd >= f.max}. Worst case for the run: ${reg.assignment.relays.length} x B_USD = $${(reg.assignment.relays.length * sheet.b_usd).toFixed(2)} <= C_USD: ${reg.assignment.relays.length * sheet.b_usd <= sheet.c_usd}.`);
    } else if (mode === "dry-run") {
      const out = val("--out"); if (!out) throw new Error("pass --out <new folder>");
      const r = await dryRun({ outDir: path.resolve(out) });
      console.log(`DRY RUN ($0, fake network, TEST-ONLY set): ${r.summary.calls} calls, $${r.summary.usd_spent.toFixed(4)} at list price on fake usage; ends ${JSON.stringify(r.summary.ends)}; run stop ${r.summary.run_stop ?? "none"}.`);
      console.log(`score.mjs on the records (dry run, not a result): ${r.scored.verdict}. Outputs in ${out}.`);
    } else if (mode === "approve") {
      const words = val("--words"), file = val("--out-file");
      if (!file) throw new Error("pass --out-file <path>");
      const a = approvalFrom({ sheet, sheet_sha256, words, at: new Date().toISOString() });
      fs.writeFileSync(file, JSON.stringify(a, null, 1) + "\n", { flag: "wx" });
      console.log(`Approval written for run sheet ${sheet_sha256.slice(0, 12)}…: $${a.max_usd}, ${a.max_calls} calls, words "${a.approval_words}".`);
    } else if (mode === "run") {
      const out = val("--out"); if (!out) throw new Error("pass --out <new folder>");
      if (/DRAFT/.test(String(sheet.status))) throw new Error("the run sheet is still a DRAFT (status); re-pin it to the registered files first");
      const approval = readApproval(fs.readFileSync(val("--approval") || ""));
      const preregistration = preregistrationFrom({ commit: val("--registered-commit"), sheet, bytes });
      const registeredAt = execFileSync("git", ["log", "-1", "--format=%cI", preregistration.registered_commit_sha], { cwd: ROOT, encoding: "utf8" }).trim();
      const authority = checkRunAuthority({ approval, preregistration, registeredAt, nowIso: new Date().toISOString() });
      authority.push(...checkRunDay({ approval, nowIso: new Date().toISOString() }));
      authority.push(...checkRunEnv({ env: process.env, code: codeManifest(), registeredCommit: preregistration.registered_commit_sha }));
      if (fs.existsSync(path.resolve(out))) authority.push(`--out ${out} already exists: a run writes to a new folder`);
      if (authority.length) throw new Error(`refused before any reservation or call: ${authority.join("; ")}`);
      const reg = await loadRegistration(sheet);
      const casesBytes = fs.readFileSync(val("--cases") || "");
      if (sha256(casesBytes) !== sheet.heldout_cases_sha256) throw new Error("--cases is not the sealed heldout-cases.json (sha256 differs)");
      const cases = JSON.parse(casesBytes.toString("utf8")).cases;
      const envFiles = all("--env-file"); if (!envFiles.length) throw new Error("pass --env-file <file> (keys and Blob tokens)");
      const keys = keysFrom(envFiles);
      for (const k of ["BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"]) if (!keys[k]) throw new Error(`${k} is needed to reserve on the budget ledger; nothing was spent`);
      const reserve = (usd) => {
        const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(usd), "--label", `${sheet.study_id} (Problem 6 relay run, Open Work)`], { stdio: "inherit", cwd: ROOT, env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "I_ACCEPT_SPEND")), BLOB_READ_WRITE_TOKEN: keys.BLOB_READ_WRITE_TOKEN, PRIVATE_BLOB_READ_WRITE_TOKEN: keys.PRIVATE_BLOB_READ_WRITE_TOKEN } });
        if (r.status !== 0) throw ledgerRefusal(r.status);
      };
      const r = await runLive({ sheet, sheet_sha256, reg, cases, approval, preregistration, argv, env: process.env, keys, post: httpsPost, outDir: path.resolve(out), reserve, startMarker: startMarkerFor(sheet), resolvePreReservation: val("--resolve-pre-reservation") });
      console.log(`RELAY RUN: ${r.summary.calls} calls, $${r.summary.usd_spent.toFixed(4)}; ends ${JSON.stringify(r.summary.ends)}; run stop ${r.summary.run_stop ?? "none"}. Outputs in ${out}.`);
    } else {
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 25).join("\n"));
      process.exitCode = mode ? 2 : 0;
    }
  } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }
}
