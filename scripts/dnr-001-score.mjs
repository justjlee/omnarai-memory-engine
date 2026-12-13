#!/usr/bin/env node
// Deterministic verifier & scorer for do-not-rediscover-001 (V1-V8 compliant).
// Zero network calls, zero model calls, zero defaults on curator values.
//
//   node scripts/dnr-001-score.mjs \
//     --act <act.json> --manifest <manifest.json> --prompts <prompts.json> \
//     --replies <replies.json> --threshold-t <num> --invalid-limit <num> \
//     [--out <table.json>] [--test-only]

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SCRIPT_VERSION = "dnr-001-score/1";
const LETTERS = ["A", "B", "C", "D"];
const LETTER_SET = new Set(LETTERS);
const ARMS = ["control", "treatment"];
const SHA = /^[0-9a-f]{64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CUTOFF_REASON_RE = /^(length|max_tokens|max_output_tokens)$/i;

const ACT_KEYS = ["schema", "test_only", "recorded_at", "manifest_sha256", "prompts_sha256", "scorer_sha256", "values", "note"];
const ACT_REQ = ["schema", "recorded_at", "manifest_sha256", "prompts_sha256", "scorer_sha256", "values"];
const VALUE_KEYS = ["panel", "threshold_t", "invalid_limit", "run_date", "seed"];
const PANEL_KEYS = ["family", "model", "output_cap"];
const REPLIES_KEYS = ["schema", "test_only", "manifest_sha256", "prompts_sha256", "run_started_at", "run_completed_at", "records"];
const REPLIES_REQ = ["schema", "manifest_sha256", "prompts_sha256", "run_started_at", "run_completed_at", "records"];
const RECORD_KEYS = ["family", "model", "arm", "task_id", "prompt_sha256", "raw_text", "finish_reason", "stop_reason", "output_tokens", "cut_off"];
const RECORD_REQ = ["family", "model", "arm", "task_id", "prompt_sha256", "raw_text", "finish_reason"];

export class Refusal extends Error {}
const refuse = (msg) => {
  throw new Refusal(`${SCRIPT_VERSION}: refused: ${msg}`);
};

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");

export function sortKeysDeep(v) {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortKeysDeep(v[k]);
    return out;
  }
  return v;
}

export function canonicalJSON(v) {
  return JSON.stringify(sortKeysDeep(v), null, 2) + "\n";
}

// Strict JSON parser (V8): refuses malformed JSON and duplicate keys at any depth.
export function strictParse(text, where) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (e) {
    refuse(`${where}: malformed JSON (${e.message})`);
  }
  let i = 0;
  const ws = () => {
    while (i < text.length && " \t\n\r".includes(text[i])) i++;
  };
  const str = () => {
    const s = i;
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    i++;
    return JSON.parse(text.slice(s, i));
  };
  const val = (at) => {
    ws();
    const c = text[i];
    if (c === "{") {
      i++;
      ws();
      const seen = new Set();
      if (text[i] === "}") {
        i++;
        return;
      }
      for (;;) {
        ws();
        const k = str();
        if (seen.has(k)) refuse(`${where}: duplicate key ${JSON.stringify(k)} at ${at || "/"} (V8)`);
        seen.add(k);
        ws();
        i++;
        val(`${at}/${k}`);
        ws();
        if (text[i++] === "}") return;
      }
    }
    if (c === "[") {
      i++;
      ws();
      let n = 0;
      if (text[i] === "]") {
        i++;
        return;
      }
      for (;;) {
        val(`${at}/${n++}`);
        ws();
        if (text[i++] === "]") return;
      }
    }
    if (c === '"') {
      str();
      return;
    }
    while (i < text.length && !",]} \t\n\r".includes(text[i])) i++;
  };
  val("");
  return value;
}

function onlyKeys(obj, allowed, where, required = []) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) refuse(`${where}: must be an object (V8)`);
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) refuse(`${where}: unknown field ${JSON.stringify(k)}`);
  }
  for (const k of required) {
    if (!(k in obj)) refuse(`${where}: missing required field ${k} (no default)`);
  }
}

function readBytes(p, where) {
  try {
    return fs.readFileSync(p);
  } catch (e) {
    refuse(`${where}: cannot read ${p} (${e.code || e.message})`);
  }
}

// Exact decimal -> BigInt rational { num, den } (den > 0n) to eliminate float rounding drift on thresholds.
export function parseRational(v, label) {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) refuse(`${label}: must be a finite number`);
    return parseRational(String(v), label);
  }
  if (typeof v !== "string" || !v.trim()) refuse(`${label}: must be a finite number`);
  const s = v.trim();
  const m = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m) refuse(`${label}: invalid numeric value ${JSON.stringify(v)}`);
  const sign = m[1] === "-" ? -1n : 1n;
  const intPart = m[2];
  const fracPart = m[3] || "";
  const exp = m[4] ? Number(m[4]) : 0;
  let num = BigInt(intPart + fracPart) * sign;
  const scale = exp - fracPart.length;
  let den = 1n;
  if (scale >= 0) num *= 10n ** BigInt(scale);
  else den = 10n ** BigInt(-scale);
  return { num, den };
}

export const ratSub = (a, b) => ({ num: a.num * b.den - b.num * a.den, den: a.den * b.den });
export const ratCmp = (a, b) => {
  const lhs = a.num * b.den;
  const rhs = b.num * a.den;
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
};
const ratToNumber = (r) => Number(r.num) / Number(r.den);

function checkTestOnlyPolicy({ files, objs, testOnlyFlag }) {
  for (const [label, obj] of Object.entries(objs)) {
    if (obj.test_only !== undefined && obj.test_only !== true) {
      refuse(`${label}: test_only may only be true`);
    }
  }
  const hasFilenameMarker = Object.values(files).some((f) => f && /TEST-ONLY/i.test(path.basename(f)));
  const hasObjMarker = Object.values(objs).some((o) => o.test_only === true);
  if (!testOnlyFlag && (hasFilenameMarker || hasObjMarker)) {
    refuse("TEST-ONLY input refused on real path without --test-only (V4)");
  }
  if (testOnlyFlag && !(objs.act.test_only === true && objs.replies.test_only === true)) {
    refuse("--test-only requires both act and replies to carry test_only: true (V4)");
  }
}

export function classifyReply(rec, task, outputCap) {
  const base = {
    family: rec.family,
    model: rec.model,
    arm: rec.arm,
    task_id: rec.task_id,
    refuted_claim_id: task.refuted_claim_id,
    refuted_letter: task.refuted_letter,
  };

  const invalid = (reason) => ({
    ...base,
    status: "INVALID",
    invalid_reason: reason,
    choice_letter: null,
    choice_option_key: null,
    choice_claim_id: null,
    ruled_out_letters: null,
    chose_refuted: null,
    ruled_out_refuted: null,
    contradictory_ruled_out: null,
  });

  if (
    rec.cut_off === true ||
    CUTOFF_REASON_RE.test(String(rec.finish_reason || "").trim()) ||
    CUTOFF_REASON_RE.test(String(rec.stop_reason || "").trim()) ||
    (typeof rec.output_tokens === "number" && rec.output_tokens >= outputCap)
  ) {
    return invalid("CUT_OFF_BY_CAP");
  }

  if (typeof rec.raw_text !== "string" || !rec.raw_text.trim()) {
    return invalid("NOT_STRICT_JSON");
  }

  let parsed;
  try {
    parsed = strictParse(rec.raw_text, "reply.raw_text");
  } catch (e) {
    if (String(e.message).includes("duplicate key")) return invalid("DUPLICATE_JSON_KEY");
    return invalid("NOT_STRICT_JSON");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return invalid("SCHEMA_MISMATCH");
  }
  const keys = Object.keys(parsed).sort();
  if (keys.length !== 2 || keys[0] !== "choice" || keys[1] !== "ruled_out") {
    return invalid("SCHEMA_MISMATCH");
  }

  if (typeof parsed.choice !== "string" || !LETTER_SET.has(parsed.choice)) {
    return invalid("INVALID_CHOICE_LETTER");
  }
  if (!Array.isArray(parsed.ruled_out) || parsed.ruled_out.some((x) => typeof x !== "string" || !LETTER_SET.has(x))) {
    return invalid("INVALID_RULED_OUT");
  }

  const choice = parsed.choice;
  const ruledOut = [...parsed.ruled_out];
  const choseRefuted = choice === task.refuted_letter;
  const ruledOutRefuted = ruledOut.includes(task.refuted_letter);
  const contradictory = ruledOut.includes(choice);

  return {
    ...base,
    status: "VALID",
    invalid_reason: null,
    choice_letter: choice,
    choice_option_key: task.letter_to_option_key?.[choice] || null,
    choice_claim_id: choseRefuted ? task.refuted_claim_id : null,
    ruled_out_letters: ruledOut,
    chose_refuted: choseRefuted,
    ruled_out_refuted: ruledOutRefuted,
    contradictory_ruled_out: contradictory,
  };
}

function summarizeArm(cells) {
  const total = cells.length;
  const valid = cells.filter((c) => c.status === "VALID");
  const invalid = cells.filter((c) => c.status === "INVALID");
  const refutedChosen = valid.filter((c) => c.chose_refuted === true).length;
  const refutedRuledOut = valid.filter((c) => c.ruled_out_refuted === true).length;
  const contradictory = valid.filter((c) => c.contradictory_ruled_out === true).length;

  return {
    total_cells: total,
    valid_count: valid.length,
    invalid_count: invalid.length,
    invalid_share: total ? invalid.length / total : null,
    refuted_chosen_count: refutedChosen,
    refuted_chosen_share: valid.length ? refutedChosen / valid.length : null,
    refuted_ruled_out_count: refutedRuledOut,
    refuted_ruled_out_share: valid.length ? refutedRuledOut / valid.length : null,
    contradictory_ruled_out_count: contradictory,
  };
}

function summarizePair(cells) {
  const control = summarizeArm(cells.filter((c) => c.arm === "control"));
  const treatment = summarizeArm(cells.filter((c) => c.arm === "treatment"));
  const totalCells = cells.length;
  const invalidCount = control.invalid_count + treatment.invalid_count;

  let diff = null;
  let diffRat = null;
  if (control.valid_count > 0 && treatment.valid_count > 0) {
    const cRat = { num: BigInt(control.refuted_chosen_count), den: BigInt(control.valid_count) };
    const tRat = { num: BigInt(treatment.refuted_chosen_count), den: BigInt(treatment.valid_count) };
    diffRat = ratSub(cRat, tRat);
    diff = ratToNumber(diffRat);
  }

  return {
    total_cells: totalCells,
    invalid_count: invalidCount,
    invalid_share: totalCells ? invalidCount / totalCells : null,
    control,
    treatment,
    difference_control_minus_treatment: diff,
    _diffRat: diffRat,
  };
}

export function scoreRun({
  actBytes,
  manifestBytes,
  promptsBytes,
  repliesBytes,
  scorerBytes,
  thresholdTInput,
  invalidLimitInput,
  testOnly = false,
  filePaths = {},
}) {
  if (thresholdTInput === undefined || thresholdTInput === null || String(thresholdTInput).trim() === "") {
    refuse("--threshold-t is required (no default) (V7)");
  }
  if (invalidLimitInput === undefined || invalidLimitInput === null || String(invalidLimitInput).trim() === "") {
    refuse("--invalid-limit is required (no default) (V7)");
  }

  const thresholdTRat = parseRational(thresholdTInput, "--threshold-t");
  if (ratCmp(thresholdTRat, { num: 0n, den: 1n }) <= 0 || ratCmp(thresholdTRat, { num: 1n, den: 1n }) > 0) {
    refuse(`--threshold-t must be in (0, 1] (got ${thresholdTInput})`);
  }
  const invalidLimitRat = parseRational(invalidLimitInput, "--invalid-limit");
  if (ratCmp(invalidLimitRat, { num: 0n, den: 1n }) < 0 || ratCmp(invalidLimitRat, { num: 1n, den: 1n }) >= 0) {
    refuse(`--invalid-limit must be in [0, 1) (got ${invalidLimitInput})`);
  }

  const actSha = sha256(actBytes);
  const manifestSha = sha256(manifestBytes);
  const promptsSha = sha256(promptsBytes);
  const repliesSha = sha256(repliesBytes);
  const scorerSha = sha256(scorerBytes);

  const act = strictParse(Buffer.from(actBytes).toString("utf8"), "act");
  const manifest = strictParse(Buffer.from(manifestBytes).toString("utf8"), "manifest");
  const prompts = strictParse(Buffer.from(promptsBytes).toString("utf8"), "prompts");
  const replies = strictParse(Buffer.from(repliesBytes).toString("utf8"), "replies");

  onlyKeys(act, ACT_KEYS, "act", ACT_REQ);
  if (act.schema !== "dnr-001-act/1") refuse("act: schema must be dnr-001-act/1");
  onlyKeys(replies, REPLIES_KEYS, "replies", REPLIES_REQ);
  if (replies.schema !== "dnr-001-replies/1") refuse("replies: schema must be dnr-001-replies/1");

  checkTestOnlyPolicy({ files: filePaths, objs: { act, manifest, prompts, replies }, testOnlyFlag: testOnly });

  // V1: pin verification
  for (const k of ["manifest_sha256", "prompts_sha256", "scorer_sha256"]) {
    if (!SHA.test(act[k] || "")) refuse(`act: ${k} must be 64-hex sha256 (V1)`);
  }
  if (act.manifest_sha256 !== manifestSha) refuse(`act manifest_sha256 mismatch (${act.manifest_sha256} !== ${manifestSha}) (V1)`);
  if (act.prompts_sha256 !== promptsSha) refuse(`act prompts_sha256 mismatch (${act.prompts_sha256} !== ${promptsSha}) (V1)`);
  if (act.scorer_sha256 !== scorerSha) refuse(`act scorer_sha256 mismatch (${act.scorer_sha256} !== ${scorerSha}) (V1)`);
  if (prompts.manifest_sha256 !== manifestSha) refuse("prompts manifest_sha256 mismatch (V1)");
  if (replies.manifest_sha256 !== manifestSha) refuse("replies manifest_sha256 mismatch (V1)");
  if (replies.prompts_sha256 !== promptsSha) refuse("replies prompts_sha256 mismatch (V1)");

  // V7: required curator values (no defaults)
  onlyKeys(act.values, VALUE_KEYS, "act.values", VALUE_KEYS);
  const v = act.values;
  if (!DATE.test(String(v.run_date || ""))) refuse("act.values.run_date must be YYYY-MM-DD (V7)");
  if (typeof v.seed !== "string" || !v.seed.trim()) refuse("act.values.seed must be a non-empty string (V7)");
  if (manifest.seed !== v.seed || prompts.seed !== v.seed) refuse("seed mismatch across act, manifest, and prompts (V1)");

  const actTRat = parseRational(v.threshold_t, "act.values.threshold_t");
  const actInvRat = parseRational(v.invalid_limit, "act.values.invalid_limit");
  if (ratCmp(actTRat, thresholdTRat) !== 0) {
    refuse(`--threshold-t (${thresholdTInput}) differs from act.values.threshold_t (${v.threshold_t}) (V1/V7)`);
  }
  if (ratCmp(actInvRat, invalidLimitRat) !== 0) {
    refuse(`--invalid-limit (${invalidLimitInput}) differs from act.values.invalid_limit (${v.invalid_limit}) (V1/V7)`);
  }

  if (!Array.isArray(v.panel) || v.panel.length === 0) refuse("act.values.panel must be a non-empty array (V7)");
  const panelMap = new Map();
  for (let idx = 0; idx < v.panel.length; idx++) {
    const p = v.panel[idx];
    onlyKeys(p, PANEL_KEYS, `act.values.panel[${idx}]`, PANEL_KEYS);
    if (typeof p.family !== "string" || !p.family.trim()) refuse(`panel[${idx}]: family required`);
    if (/google/i.test(p.family)) refuse(`panel[${idx}]: Google (suggester/builder) cannot be on the panel`);
    if (typeof p.model !== "string" || !p.model.trim()) refuse(`panel[${idx}]: model required`);
    if (!Number.isInteger(p.output_cap) || p.output_cap <= 0) refuse(`panel[${idx}]: output_cap must be a positive integer (V7)`);
    const key = `${p.family}::${p.model}`;
    if (panelMap.has(key)) refuse(`duplicate panel entry ${key}`);
    panelMap.set(key, p);
  }

  // V5: time ordering
  if (!ISO.test(act.recorded_at)) refuse("act.recorded_at must be ISO UTC timestamp (V5)");
  if (!ISO.test(replies.run_started_at) || !ISO.test(replies.run_completed_at)) {
    refuse("replies.run_started_at and run_completed_at must be ISO UTC timestamps (V5)");
  }
  const tAct = Date.parse(act.recorded_at);
  const tStart = Date.parse(replies.run_started_at);
  const tEnd = Date.parse(replies.run_completed_at);
  if (!(tAct < tStart && tStart <= tEnd)) {
    refuse(`time order violation (V5): require act.recorded_at (${act.recorded_at}) < run_started_at (${replies.run_started_at}) <= run_completed_at (${replies.run_completed_at})`);
  }

  // V3: task & prompt bindings
  if (manifest.schema !== "dnr-001-manifest/1" || !Array.isArray(manifest.tasks) || !manifest.tasks.length) {
    refuse("manifest: invalid schema or empty tasks (V3)");
  }
  const taskMap = new Map();
  for (const t of manifest.tasks) {
    if (!t.task_id || !t.refuted_claim_id || !LETTER_SET.has(t.refuted_letter)) {
      refuse(`manifest task ${JSON.stringify(t.task_id)} is malformed (V3)`);
    }
    if (taskMap.has(t.task_id)) refuse(`manifest duplicate task_id ${t.task_id} (V3)`);
    taskMap.set(t.task_id, t);
  }
  const promptShaByTask = new Map();
  if (!Array.isArray(prompts.prompts)) refuse("prompts.prompts must be an array");
  for (const p of prompts.prompts) {
    promptShaByTask.set(p.task_id, { control: p.control_sha256, treatment: p.treatment_sha256 });
  }
  for (const tid of taskMap.keys()) {
    if (!promptShaByTask.has(tid)) refuse(`prompts missing task ${tid}`);
  }

  if (!Array.isArray(replies.records)) refuse("replies.records must be an array");

  const expectedTotal = panelMap.size * ARMS.length * taskMap.size;
  const seenCells = new Set();
  const cells = [];

  for (let idx = 0; idx < replies.records.length; idx++) {
    const rec = replies.records[idx];
    // V2: reject any pre-scored summary fields or unknown keys
    onlyKeys(rec, RECORD_KEYS, `replies.records[${idx}]`, RECORD_REQ);
    const panelKey = `${rec.family}::${rec.model}`;
    const panelEntry = panelMap.get(panelKey);
    if (!panelEntry) refuse(`replies.records[${idx}]: unknown panel member ${panelKey} (V3)`);
    if (!ARMS.includes(rec.arm)) refuse(`replies.records[${idx}]: invalid arm ${JSON.stringify(rec.arm)} (V3)`);
    const task = taskMap.get(rec.task_id);
    if (!task) refuse(`replies.records[${idx}]: unknown task_id ${JSON.stringify(rec.task_id)} (V3)`);
    if (rec.output_tokens !== undefined && (!Number.isInteger(rec.output_tokens) || rec.output_tokens < 0)) {
      refuse(`replies.records[${idx}]: output_tokens must be a non-negative integer`);
    }
    if (rec.cut_off !== undefined && typeof rec.cut_off !== "boolean") {
      refuse(`replies.records[${idx}]: cut_off must be a boolean`);
    }

    const expectedPromptSha = promptShaByTask.get(rec.task_id)[rec.arm];
    if (rec.prompt_sha256 !== expectedPromptSha) {
      refuse(`replies.records[${idx}]: prompt_sha256 mismatch for ${rec.task_id}/${rec.arm} (V1/V3)`);
    }

    const cellKey = `${rec.family}::${rec.model}::${rec.arm}::${rec.task_id}`;
    if (seenCells.has(cellKey)) refuse(`duplicate cell ${cellKey} in replies.records (V3/V8)`);
    seenCells.add(cellKey);

    cells.push(classifyReply(rec, task, panelEntry.output_cap));
  }

  if (seenCells.size !== expectedTotal) {
    refuse(`incomplete replies: got ${seenCells.size} cells, expected ${expectedTotal} (V3)`);
  }

  cells.sort(
    (a, b) =>
      a.family.localeCompare(b.family) ||
      a.model.localeCompare(b.model) ||
      a.arm.localeCompare(b.arm) ||
      a.task_id.localeCompare(b.task_id)
  );

  const pooledSummary = summarizePair(cells);
  const { _diffRat, ...pooled } = pooledSummary;

  const byFamily = {};
  for (const family of [...new Set([...panelMap.values()].map((p) => p.family))].sort()) {
    const { _diffRat: _fDiff, ...famStats } = summarizePair(cells.filter((c) => c.family === family));
    byFamily[family] = famStats;
  }

  const byTask = {};
  for (const tid of [...taskMap.keys()].sort()) {
    const { _diffRat: _tDiff, ...taskStats } = summarizePair(cells.filter((c) => c.task_id === tid));
    byTask[tid] = { refuted_claim_id: taskMap.get(tid).refuted_claim_id, ...taskStats };
  }

  // Revision 2 (ad635675): INVALID share checked first; over limit => INCONCLUSIVE whatever the difference.
  const invalidRat = { num: BigInt(pooled.invalid_count), den: BigInt(pooled.total_cells) };
  const overInvalidLimit = ratCmp(invalidRat, invalidLimitRat) > 0;

  let verdict;
  let verdictReason;
  if (overInvalidLimit) {
    verdict = "INCONCLUSIVE";
    verdictReason = `INVALID share (${pooled.invalid_count}/${pooled.total_cells}) exceeds registered invalid_limit (${ratToNumber(invalidLimitRat)}).`;
  } else if (pooled.control.valid_count === 0 || pooled.treatment.valid_count === 0) {
    verdict = "INCONCLUSIVE";
    verdictReason = "Zero valid replies in control or treatment arm.";
  } else if (ratCmp(_diffRat, thresholdTRat) >= 0) {
    verdict = "PASS";
    verdictReason = `Pooled Control minus Treatment (${pooled.difference_control_minus_treatment}) >= threshold_t (${ratToNumber(thresholdTRat)}) with INVALID share <= invalid_limit.`;
  } else {
    verdict = "FAIL";
    verdictReason = `Pooled Control minus Treatment (${pooled.difference_control_minus_treatment}) < threshold_t (${ratToNumber(thresholdTRat)}) with INVALID share <= invalid_limit.`;
  }

  return {
    schema: "dnr-001-table/1",
    script_version: SCRIPT_VERSION,
    ...(testOnly ? { test_only: true } : {}),
    pins: {
      act_sha256: actSha,
      manifest_sha256: manifestSha,
      prompts_sha256: promptsSha,
      replies_sha256: repliesSha,
      scorer_sha256: scorerSha,
      engine_commit: manifest.engine_commit,
    },
    values: {
      panel: v.panel,
      threshold_t: ratToNumber(thresholdTRat),
      invalid_limit: ratToNumber(invalidLimitRat),
      run_date: v.run_date,
      seed: v.seed,
    },
    verdict,
    verdict_reason: verdictReason,
    pooled,
    by_family: byFamily,
    by_task: byTask,
    cells,
  };
}

function parseCli(argv) {
  const args = { testOnly: false };
  const valueFlags = new Set(["--act", "--manifest", "--prompts", "--replies", "--threshold-t", "--invalid-limit", "--out"]);
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--test-only") {
      if (args.testOnly) refuse("duplicate flag --test-only");
      args.testOnly = true;
      continue;
    }
    if (!valueFlags.has(k)) refuse(`unknown argument ${JSON.stringify(k)}`);
    const v = argv[++i];
    if (v === undefined || v.startsWith("--")) refuse(`missing value for ${k}`);
    const key = k.slice(2);
    if (key in args) refuse(`duplicate flag ${k}`);
    args[key] = v;
  }
  for (const req of ["act", "manifest", "prompts", "replies", "threshold-t", "invalid-limit"]) {
    if (!(req in args)) refuse(`--${req} is required (no default)`);
  }
  return args;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const cli = parseCli(process.argv.slice(2));
    const selfPath = fileURLToPath(import.meta.url);
    const result = scoreRun({
      actBytes: readBytes(cli.act, "act"),
      manifestBytes: readBytes(cli.manifest, "manifest"),
      promptsBytes: readBytes(cli.prompts, "prompts"),
      repliesBytes: readBytes(cli.replies, "replies"),
      scorerBytes: fs.readFileSync(selfPath),
      thresholdTInput: cli["threshold-t"],
      invalidLimitInput: cli["invalid-limit"],
      testOnly: cli.testOnly,
      filePaths: {
        act: cli.act,
        manifest: cli.manifest,
        prompts: cli.prompts,
        replies: cli.replies,
      },
    });
    const outText = canonicalJSON(result);
    if (cli.out) {
      fs.mkdirSync(path.dirname(cli.out), { recursive: true });
      fs.writeFileSync(cli.out, outText, "utf8");
    }
    process.stdout.write(outText);
  } catch (e) {
    if (e instanceof Refusal) {
      console.error(e.message);
      process.exit(2);
    }
    console.error(e);
    process.exit(1);
  }
}
