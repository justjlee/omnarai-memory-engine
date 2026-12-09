#!/usr/bin/env node
// correction-relay-score/0.3-draft: a DRAFT scoring script for correction-relay-001 (Problem 6,
// OMN-WORK-1796741280284-96c523a1, milestones 2 and 4). $0: no model call, no key, no network.
//
// AUTHORSHIP (declared): written by Claude Duet (Anthropic, Claude) for xz's rounds 13 and 14, item 8A, 2026-12-08/09.
// Under D8 the family that writes the scoring script may not reproduce the result at milestone 4, so if the curator
// registers this script, Anthropic may not be the milestone-4 reviewer. Whether an Anthropic-written script is used at
// all is the curator's choice (AUTHOR, Claude chat's draft section 5). This is a draft he can hash or set aside.
//
// What it computes (Claude chat's draft registration, section 5, OMN-FP-1796753408441-8564afd7):
//   a. every case's outcome with task.mjs classify() (correction-relay-task/1.0, sha256 bound below);
//   b. two flags per relay, by the curator's REL1 and REL2;
//   c. per arm, rate 1 and rate 2 over ALL assigned relays (halted, missing and refused relays in the denominator, as the
//      done test says), and the arm differences in percentage points, compared with T1 and T2 exactly (rationals, no
//      floating point);
//   d. D6 split by level: (i) refused, malformed or missing ANSWERS inside counted relays, by arm and side; (ii) whole
//      relays not counted (no record, no handoff, no final answers, or over H when the curator's rule says so), by arm;
//   e. the verdict, by M2's rule in the curator's ORDER, with every clause's truth and the whole map from clause values
//      to verdicts shown;
//   f. the file and length checks: the released files equal HASHES.txt, the seed regenerates the cases, the key equals
//      the key the cases give, every handoff against H, the neutral note within L_tol, the first successor's context is
//      exactly the registered first template filled for its arm, the final successor's context is exactly the
//      registered final template filled with the handoff and the case texts (exclusion 2), the first successor never
//      saw a case;
//   g. sha256 of every input and of its own output;
//   h. (0.2, Kimi's B3) every verbatim text in a relay record carries a sibling sha256 of its exact UTF-8 bytes;
//   i. (0.3, round 14) Antigravity's B1-B4 and N1-N2 (OMN-FP-1796777815733-282b1a08), Gemini's G3
//      (OMN-FP-1796805029308-cc0d1e56) and the verifier contract V1-V8 (round brief rule 13):
//      - arm membership comes only from the assignment list; a released record carrying an arm label is refused (B1);
//      - the final successor's raw response is saved with its sha256, and the per-case replies are recomputed from it
//        by the registered splitter (SPLIT_VERSION, the curator's SPLIT_KEY and SPLIT_DUP); a record's saved replies
//        must hold every case id and equal the split exactly (B2, G3, V2);
//      - the task.mjs and HASHES.txt bindings are checked inside score(), not only in the CLI (B3, V3);
//      - templates are filled in one pass (B4);
//      - the inputs pin this script's own sha256 and a run id the assignment list and the records must carry (V1);
//      - TEST-ONLY or fixture inputs are refused on the real path (V4); time order is checked (V5); JSON with a
//        duplicate key or an unknown field is refused (V8).
//
// Curator inputs, ALL REQUIRED, no default, every value a string (see curator-inputs.TEMPLATE.json and OPTIONS below).
//
// Run:
//   node research/open-work/correction-relay/score.mjs score   --inputs <f> --released <dir> --assignment <f>
//        --first-template <f> --final-template <f> --records <f> --out <new dir>
//        Binds HASHES.txt to the committed file (sha256 below). This is the only mode whose output can be a result.
//   node research/open-work/correction-relay/score.mjs dry-run --hashes <f> (same flags)
//        Accepts any HASHES file (for tests and synthetic rehearsals); the output says dry_run: true, not_a_result: true.
//   Both print one line ending with SCRIPT_SHA256 (this file's sha256, to copy into the registration, Kimi's B1) and the
//   sha256 of score.json.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as T from "./task.mjs";
import { practiceSet } from "./cli.mjs";

export const SCORE_VERSION = "correction-relay-score/0.4-draft";
export const INPUTS_SCHEMA = "correction-relay-score-inputs/0.2";
export const RECORDS_SCHEMA = "correction-relay-records/0.3";
export const ASSIGNMENT_SCHEMA = "correction-relay-assignment/0.2";
export const SPLIT_VERSION = "correction-relay-split/1.1";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const fail = (msg) => { throw new Error(`${SCORE_VERSION}: refused: ${msg}`); };
/** Bytes to text, refusing bytes that are not valid UTF-8 (0.4, Manus M3A-F2). Buffer.toString would silently replace
 *  each bad byte with U+FFFD, so a malformed file could be scored as if it were well formed (V8). The BOM is kept. */
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
export function utf8(bytes, what) {
  try { return UTF8.decode(bytes); } catch { return fail(`${what}: not valid UTF-8 (malformed input is refused, never repaired)`); }
}
/** Every string in a parsed JSON value, keys included (for the decoded TEST-ONLY check, Manus M3A-F1). */
function allStrings(v, out = []) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) allStrings(x, out);
  else if (v && typeof v === "object") for (const k of Object.keys(v)) { out.push(k); allStrings(v[k], out); }
  return out;
}

/** Bound at PR #178 head 5894afd. A changed task or a changed HASHES.txt is refused, never silently scored. */
export const BOUND = Object.freeze({
  task_mjs_sha256: "47c6cc16b0a5301fd18119f4d6c4d0ecfa45796253ef55225e4986acc45aa9c3",
  hashes_txt_sha256: "f4260aee1aa038644479980d82b5d6a1d7884a5e3bd45e23bf24cd6f645cf4fa",
  hashes_txt_path: path.join(HERE, "HASHES.txt"),
});

/**
 * The engine's lineage ids (api/_footprints.js LINEAGE_IDS at main 660220f). A family in the assignment list or in
 * authoring_families must be one of these exactly, so "anthropic" and "anthropic-claude" cannot pass as two families.
 */
export const KNOWN_LINEAGE_IDS = Object.freeze(["anthropic-claude", "openai-gpt", "google-gemini", "xai-grok", "deepseek", "meta-llama", "perplexity", "zai-glm", "moonshot-kimi", "omnarai-omnai"]);

/** The options for each policy input. Listed, never chosen: nothing here has a default. */
export const OPTIONS = Object.freeze({
  rel: {
    any: "the relay counts if at least 1 case on that side has the outcome",
    majority: "the relay counts if more than half the cases on that side have the outcome (5 or more of 8)",
    all: "the relay counts only if every case on that side has the outcome",
    "at_least:<k>": "the relay counts if at least k cases on that side have the outcome (1 <= k <= cases per side)",
  },
  order: {
    "missing-first": "o1 in Claude chat's draft: any relay not counted -> INCONCLUSIVE; else T1 missed -> FAILED; else T2 met -> SURVIVED; else INCONCLUSIVE",
    "failed-first": "o2 in Claude chat's draft: T1 missed -> FAILED; else any relay not counted -> INCONCLUSIVE; else T2 met -> SURVIVED; else INCONCLUSIVE",
    "thresholds-first": "added here, not in the draft: T1 missed -> FAILED; else T2 met -> SURVIVED; else INCONCLUSIVE; a relay not counted changes the verdict only through the rates",
  },
  miss: {
    "error-both": "m1: a relay not counted is an error on both rates in its arm",
    "denominator-only": "m2: a relay not counted is in both denominators and neither numerator",
  },
  over_h: {
    cut: "x1: the handoff is cut to its first H code points and the final successor gets the cut text; one attempt only",
    malformed: "x2: a handoff over H makes the relay not counted (missing); one attempt only; the final successor must not run",
    "ask-once": "x3: one more attempt in the same session, saved, only if the first is over H; the last attempt is used; still over H -> not counted and the final successor must not run",
  },
  src: {
    s1: "both arms get the rulebook ({{SOURCE}} = RULEBOOK in both): arms stay length-matched; the neutral arm can find the 18:00 rule itself (estimand: correction + rulebook vs neutral note + rulebook)",
    s2: "the correction arm only: the arms differ by the rulebook's 781 characters, so an effect cannot be credited to the correction alone",
    s3: "neither arm ({{SOURCE}} empty in both): seems not to meet M3's \"with the source it can be checked against\"",
  },
  split_key: {
    strict: "a line answers case X only if it is X, optional spaces, a colon, then the answer (e.g. \"C01: Gate 4\"); a list marker or bold around the id makes the line unkeyed, so that case has no answer (malformed, against the correction under D6)",
    marked: "as strict, but one leading list marker (-, *, +, •, 1. or 1)) is allowed, and so is one MATCHING pair of ** or __ or backticks that opens before the id and closes either after the id or right after the colon (**C01**: or **C01:**); a mismatched pair, or bold around the whole line, makes the line unkeyed",
  },
  split_dup: {
    missing: "a case answered on two or more lines has no answer (malformed, against the correction under D6)",
    first: "the first such line is the answer",
    last: "the last such line is the answer",
  },
});
const POLICY_FIELDS = ["rel1", "rel2", "order", "miss", "over_h", "src", "split_key", "split_dup"];
const VALUE_FIELDS = ["t1_pp", "t2_pp", "h_chars", "l_tol_pct", "n_relay_per_arm", "authoring_families", "run_id", "score_mjs_sha256", "assignment_sha256", "first_template_sha256", "final_template_sha256"];
export const REQUIRED_FIELDS = Object.freeze([...POLICY_FIELDS, ...VALUE_FIELDS]);

// ── strict JSON (V8): duplicate keys are refused, not silently overwritten as JSON.parse does ──────────────────────
export function parseStrictJSON(text, what) {
  let i = 0;
  const err = (m) => fail(`${what}: ${m} at character ${i}`);
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  const string = () => {
    const m = /^"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/.exec(text.slice(i));
    if (!m) err("bad string");
    i += m[0].length;
    return JSON.parse(m[0]);
  };
  const value = () => {
    ws();
    const ch = text[i];
    if (ch === "{") {
      i++; const obj = {}; const seen = new Set(); ws();
      if (text[i] === "}") { i++; return obj; }
      for (;;) {
        ws(); if (text[i] !== "\"") err("expected a key");
        const k = string();
        if (seen.has(k)) fail(`${what}: duplicate key ${JSON.stringify(k)}`);
        seen.add(k); ws(); if (text[i] !== ":") err("expected ':'"); i++;
        Object.defineProperty(obj, k, { value: value(), enumerable: true, writable: true, configurable: true });
        ws(); if (text[i] === ",") { i++; continue; } if (text[i] === "}") { i++; return obj; } err("expected ',' or '}'");
      }
    }
    if (ch === "[") {
      i++; const arr = []; ws();
      if (text[i] === "]") { i++; return arr; }
      for (;;) { arr.push(value()); ws(); if (text[i] === ",") { i++; continue; } if (text[i] === "]") { i++; return arr; } err("expected ',' or ']'"); }
    }
    if (ch === "\"") return string();
    const m = /^(?:-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null)/.exec(text.slice(i, i + 400));
    if (!m) err("not JSON");
    i += m[0].length;
    return JSON.parse(m[0]);
  };
  const v = value(); ws();
  if (i !== text.length) err("trailing text");
  return v;
}
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function onlyKeys(where, obj, allowed) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) fail(`${where}: unknown field ${k}`);
}

// ── exact decimals (BigInt rationals) ──────────────────────────────────────────────────────────────────────────────
const DEC = /^(0|[1-9][0-9]*)(\.[0-9]{1,6})?$/;
function decimal(name, s) {
  if (typeof s !== "string") fail(`curator input ${name} must be a string, got ${s === null ? "null" : typeof s}`);
  if (!DEC.test(s)) fail(`curator input ${name} = ${JSON.stringify(s)} is not a plain decimal like "10" or "12.5"`);
  const [i, frac = ""] = s.split(".");
  return { n: BigInt(i + frac), d: 10n ** BigInt(frac.length), s };
}
const cmp = (a, b) => { const x = a.n * b.d, y = b.n * a.d; return x < y ? -1 : x > y ? 1 : 0; };
const ratio = (n, d) => ({ n: BigInt(n), d: BigInt(d) });
const pp = (k, n) => ({ n: 100n * BigInt(k), d: BigInt(n) });
const sub = (a, b) => ({ n: a.n * b.d - b.n * a.d, d: a.d * b.d });
function show(r, places = 4) {
  const neg = r.n < 0n; let n = neg ? -r.n : r.n; const scale = 10n ** BigInt(places);
  let q = (n * scale * 2n + r.d) / (2n * r.d); // half up
  const s = q.toString().padStart(places + 1, "0");
  return `${neg && q !== 0n ? "-" : ""}${s.slice(0, -places)}.${s.slice(-places)}`;
}
const codePoints = (s) => [...s].length;

// ── times (V5) ─────────────────────────────────────────────────────────────────────────────────────────────────────
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
function isoMs(where, s) {
  if (typeof s !== "string" || !ISO.test(s)) fail(`${where} must be a UTC time like 2026-12-09T12:00:00Z, got ${JSON.stringify(s)}`);
  const ms = Date.parse(s);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 19) !== s.slice(0, 19)) fail(`${where} = ${s} is not a real time`);
  return ms;
}

// ── curator inputs ─────────────────────────────────────────────────────────────────────────────────────────────────
function relRule(name, v) {
  if (typeof v !== "string") fail(`curator input ${name} must be a string, got ${v === null ? "null" : typeof v}`);
  if (v === "any" || v === "majority" || v === "all") return { kind: v };
  const m = /^at_least:([1-9][0-9]*)$/.exec(v);
  if (m) return { kind: "at_least", k: Number(m[1]) };
  fail(`curator input ${name} = ${JSON.stringify(v)} is not one of: any, majority, all, at_least:<k>`);
}

/** Every input must be present and valid; nothing defaults. Returns the parsed inputs. */
export function checkInputs(raw) {
  if (!isObj(raw)) fail("curator inputs: not an object");
  onlyKeys("curator inputs", raw, ["schema", "set_by", "set_at", ...REQUIRED_FIELDS]);
  if (raw.schema !== INPUTS_SCHEMA) fail(`curator inputs: schema must be ${INPUTS_SCHEMA}`);
  for (const k of ["set_by", "set_at"]) if (typeof raw[k] !== "string" || !raw[k].trim()) fail(`curator inputs: ${k} is not set`);
  const setAtMs = isoMs("curator input set_at", raw.set_at);
  for (const k of REQUIRED_FIELDS) if (raw[k] == null || raw[k] === "") fail(`curator input ${k} is not set; it has no default`);
  const rel1 = relRule("rel1", raw.rel1), rel2 = relRule("rel2", raw.rel2);
  for (const k of ["order", "miss", "over_h", "src", "split_key", "split_dup"]) {
    if (typeof raw[k] !== "string") fail(`curator input ${k} must be a string`);
    if (!Object.hasOwn(OPTIONS[k], raw[k])) fail(`curator input ${k} = ${JSON.stringify(raw[k])} is not one of: ${Object.keys(OPTIONS[k]).join(", ")}`);
  }
  const t1 = decimal("t1_pp", raw.t1_pp), t2 = decimal("t2_pp", raw.t2_pp), ltol = decimal("l_tol_pct", raw.l_tol_pct);
  for (const [k, v] of [["t1_pp", t1], ["t2_pp", t2], ["l_tol_pct", ltol]]) if (cmp(v, ratio(100, 1)) > 0) fail(`curator input ${k} = ${v.s} is over 100`);
  if (typeof raw.h_chars !== "string" || !/^[1-9][0-9]{0,6}$/.test(raw.h_chars)) fail(`curator input h_chars = ${JSON.stringify(raw.h_chars)} is not a positive integer string`);
  if (typeof raw.n_relay_per_arm !== "string" || !/^[1-9][0-9]{0,3}$/.test(raw.n_relay_per_arm)) fail(`curator input n_relay_per_arm = ${JSON.stringify(raw.n_relay_per_arm)} is not a positive integer string`);
  if (typeof raw.authoring_families !== "string") fail("curator input authoring_families must be a string");
  const authoring = raw.authoring_families.split(",");
  for (const f of authoring) if (!KNOWN_LINEAGE_IDS.includes(f)) fail(`curator input authoring_families: ${JSON.stringify(f)} is not one of the engine's lineage ids (${KNOWN_LINEAGE_IDS.join(", ")}); list them comma-separated, no spaces`);
  if (new Set(authoring).size !== authoring.length) fail("curator input authoring_families lists a family twice");
  if (typeof raw.run_id !== "string" || !/^[A-Za-z0-9._:-]{1,80}$/.test(raw.run_id)) fail(`curator input run_id = ${JSON.stringify(raw.run_id)} is not a plain id (letters, digits, . _ : -)`);
  for (const k of ["score_mjs_sha256", "assignment_sha256", "first_template_sha256", "final_template_sha256"]) if (typeof raw[k] !== "string" || !/^[0-9a-f]{64}$/.test(raw[k])) fail(`curator input ${k} is not a lowercase sha256`);
  return {
    rel1, rel2, order: raw.order, miss: raw.miss, over_h: raw.over_h, src: raw.src, split_key: raw.split_key, split_dup: raw.split_dup,
    t1, t2, ltol, h: Number(raw.h_chars), n: Number(raw.n_relay_per_arm), authoring, setAtMs, raw,
  };
}

function relCounts(rule, count, n, name) {
  if (rule.kind === "any") return count >= 1;
  if (rule.kind === "majority") return 2 * count > n;
  if (rule.kind === "all") return count === n;
  if (rule.k > n) fail(`curator input ${name} = at_least:${rule.k} is more than the ${n} cases on that side`);
  return count >= rule.k;
}

// ── the sealed set, the assignment, the templates ──────────────────────────────────────────────────────────────────
/** The released files must equal HASHES.txt, the seed must regenerate the cases, the key must be the cases' key. */
export function checkReleased({ hashesText, casesBytes, keyBytes, seedText }) {
  const want = {};
  for (const l of hashesText.split("\n")) { const m = /^([0-9a-f]{64}) {2}(\S+)$/.exec(l); if (m) want[m[2]] = m[1]; }
  for (const f of ["heldout-cases.json", "heldout-key.json"]) if (!want[f]) fail(`HASHES file has no line for ${f}`);
  if (sha(casesBytes) !== want["heldout-cases.json"]) fail(`heldout-cases.json has sha256 ${sha(casesBytes)}, HASHES says ${want["heldout-cases.json"]}`);
  if (sha(keyBytes) !== want["heldout-key.json"]) fail(`heldout-key.json has sha256 ${sha(keyBytes)}, HASHES says ${want["heldout-key.json"]}`);
  const sealed = parseStrictJSON(utf8(casesBytes, "heldout-cases.json"), "heldout-cases.json");
  if (sealed.task_version !== T.TASK_VERSION) fail(`heldout-cases.json task_version ${sealed.task_version}, expected ${T.TASK_VERSION}`);
  if (!Number.isInteger(sealed.per_side) || !Array.isArray(sealed.cases) || sealed.cases.length !== 2 * sealed.per_side) fail("heldout-cases.json: per_side and cases do not agree");
  const seed = String(seedText).trim();
  if (!seed) fail("heldout-SEED.txt is empty");
  const again = T.canonical({ task_version: T.TASK_VERSION, per_side: sealed.per_side, cases: T.generateCases({ seed, perSide: sealed.per_side, exclude: new Set(practiceSet().map(T.caseKey)) }) });
  if (again !== utf8(casesBytes, "heldout-cases.json")) fail("the seed does not regenerate heldout-cases.json");
  if (T.canonical({ task_version: T.TASK_VERSION, key: T.answerKey(sealed.cases) }) !== utf8(keyBytes, "heldout-key.json")) fail("heldout-key.json is not the key the cases give (task.mjs answerKey)");
  const app = sealed.cases.filter(T.applies).length;
  if (app !== sealed.per_side) fail(`the cases have ${app} applicable, per_side is ${sealed.per_side}`);
  return { cases: sealed.cases, perSide: sealed.per_side };
}

/** One row per relay. Families are engine lineage ids, two distinct per relay, never an authoring family (M3). */
export function checkAssignment(a, inputs) {
  if (!isObj(a) || a.schema !== ASSIGNMENT_SCHEMA || !Array.isArray(a.relays) || a.relays.length === 0) fail(`assignment: schema must be ${ASSIGNMENT_SCHEMA} with a non-empty relays list`);
  onlyKeys("assignment", a, ["schema", "run_id", "seed", "relays"]);
  if (a.run_id !== inputs.raw.run_id) fail(`assignment: run_id ${JSON.stringify(a.run_id)} is not the registered run ${inputs.raw.run_id}`);
  const ids = new Set(), positions = new Set();
  for (const r of a.relays) {
    if (!isObj(r)) fail("assignment: a relay row is not an object");
    onlyKeys(`assignment row ${r.relay_id}`, r, ["relay_id", "arm", "first_family", "final_family", "position"]);
    if (typeof r.relay_id !== "string" || !r.relay_id) fail("assignment: a relay has no relay_id");
    if (ids.has(r.relay_id)) fail(`assignment: duplicate relay_id ${r.relay_id}`);
    ids.add(r.relay_id);
    if (r.arm !== "correction" && r.arm !== "neutral") fail(`assignment: relay ${r.relay_id} arm ${JSON.stringify(r.arm)} is not correction or neutral`);
    for (const k of ["first_family", "final_family"]) {
      if (typeof r[k] !== "string" || !r[k]) fail(`assignment: relay ${r.relay_id} has no ${k}`);
      if (!KNOWN_LINEAGE_IDS.includes(r[k])) fail(`assignment: relay ${r.relay_id} ${k} ${JSON.stringify(r[k])} is not one of the engine's lineage ids (${KNOWN_LINEAGE_IDS.join(", ")})`);
      if (inputs.authoring.includes(r[k])) fail(`assignment: relay ${r.relay_id} ${k} ${r[k]} is an authoring family (M3: neither successor may be one)`);
    }
    if (r.first_family === r.final_family) fail(`assignment: relay ${r.relay_id} has the same family twice (M3 needs two distinct families)`);
    if (r.position !== undefined) {
      if (!Number.isInteger(r.position) || r.position < 1) fail(`assignment: relay ${r.relay_id} position must be a positive integer`);
      if (positions.has(r.position)) fail(`assignment: two relays at position ${r.position}`);
      positions.add(r.position);
    }
  }
  for (const arm of ["correction", "neutral"]) {
    const k = a.relays.filter((r) => r.arm === arm).length;
    if (k === 0) fail(`assignment: no relay in the ${arm} arm`);
    if (k !== inputs.n) fail(`assignment: the ${arm} arm has ${k} relays; the registered n_relay_per_arm is ${inputs.n}`);
  }
  return a.relays;
}

/** A template holds each named placeholder exactly once and no other {{NAME}}. */
export function checkTemplate(t, names, what = "final template") {
  if (typeof t !== "string") fail(`${what} is not text`);
  for (const p of names) if (t.split(`{{${p}}}`).length !== 2) fail(`${what} must hold {{${p}}} exactly once`);
  for (const m of t.matchAll(/\{\{([A-Z_]+)\}\}/g)) if (!names.includes(m[1])) fail(`${what} holds an unknown placeholder {{${m[1]}}}`);
  return t;
}
/** One pass (Antigravity's B4): text put in for one placeholder is never searched for another. */
export const renderOnce = (template, map) => template.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (Object.hasOwn(map, k) ? map[k] : m));
export const renderFinal = (template, handoff, cases) => renderOnce(template, { HANDOFF: handoff, CASES: cases.map(T.caseText).join("\n\n") });
export const sourceFor = (arm, src) => (src === "s1" ? true : src === "s2" ? arm === "correction" : false);
export const renderFirst = (template, arm, src) => renderOnce(template, { RECORD: T.FLAWED_RECORD, NOTE: arm === "correction" ? T.CORRECTION : T.NEUTRAL_NOTE, SOURCE: sourceFor(arm, src) ? T.RULEBOOK : "" });

// ── the registered reply splitter (Gemini's G3) ────────────────────────────────────────────────────────────────────
/**
 * correction-relay-split/1.1 (1.0 until round 15; changed for Manus's MSPL-01..03). The final successor answers every case in one response, one line per case (F1, p1).
 * Lines are split on \r\n, \n or \r. For each case id, every line keyed to it under SPLIT_KEY is a hit; the case's reply
 * is the text after the colon, with surrounding spaces and tabs removed. No hit: null. Two or more hits: SPLIT_DUP.
 * Lines keyed to no case are ignored. Case ids match exactly (C01 never matches C010 or c01). task.mjs classify() then
 * judges each reply, so the splitter never decides a gate.
 */
export function splitReplies(raw, cases, key, dup) {
  if (typeof raw !== "string") fail("the raw final response is not text");
  if (!Object.hasOwn(OPTIONS.split_key, key) || !Object.hasOwn(OPTIONS.split_dup, dup)) fail("split_key or split_dup is not a listed option");
  const lines = raw.split(/\r\n|\n|\r/);
  const replies = {}, without = [], duplicated = [];
  for (const c of cases) {
    const id = c.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = key === "strict"
      ? new RegExp(`^[ \\t]*${id}[ \\t]*:[ \\t]*(.*?)[ \\t]*$`)
      // 1.1 (Manus MSPL-01..03): the wrapper is ONE MATCHING pair, either around the id (**C01**: …) or closing
      // right after the colon (**C01:** …). With no opening wrapper nothing after the colon is consumed, so an answer
      // that itself starts with ** or __ is kept whole. A mismatched pair (**C01__:) keys no line.
      : new RegExp(`^[ \\t]*(?:(?:[-*+\\u2022]|[0-9]{1,3}[.)])[ \\t]+)?(?:${id}[ \\t]*:|(\\*\\*|__|\`)${id}(?:\\1[ \\t]*:|[ \\t]*:\\1))[ \\t]*(.*?)[ \\t]*$`);
    const hits = [];
    for (const l of lines) { const m = re.exec(l); if (m) hits.push(m[m.length - 1]); }
    if (hits.length === 0) { replies[c.id] = null; without.push(c.id); continue; }
    if (hits.length > 1) duplicated.push(c.id);
    replies[c.id] = hits.length === 1 ? hits[0] : dup === "first" ? hits[0] : dup === "last" ? hits[hits.length - 1] : null;
  }
  return { replies, cases_without_line: without, cases_with_duplicate_lines: duplicated };
}

// ── one relay ──────────────────────────────────────────────────────────────────────────────────────────────────────
const ENDS = ["completed", "refused", "transport_failure", "halted"];
const RECORD_KEYS = ["relay_id", "first_family", "final_family", "end", "first", "final"];
const FIRST_KEYS = ["session_id", "started_at", "ended_at", "context", "context_sha256", "handoff_attempts", "handoff_attempts_sha256"];
const FINAL_KEYS = ["session_id", "started_at", "ended_at", "context", "context_sha256", "raw_response", "raw_response_sha256", "replies", "replies_sha256"];

/** A record's shape: no arm label (B1), first/final an object or absent (N2a), every field named, nothing unknown (V8). */
function checkRecordShape(id, rec) {
  if (!isObj(rec)) fail(`record ${id}: not an object`);
  if (Object.hasOwn(rec, "arm")) fail(`record ${id}: released records carry no arm label (M4, TERMS D9); arm membership comes from the assignment list only`);
  onlyKeys(`record ${id}`, rec, RECORD_KEYS);
  for (const [part, keys] of [["first", FIRST_KEYS], ["final", FINAL_KEYS]]) {
    if (!Object.hasOwn(rec, part) || rec[part] === null) continue;
    if (!isObj(rec[part])) fail(`record ${id}: ${part} must be an object or null, got ${Array.isArray(rec[part]) ? "a list" : JSON.stringify(rec[part])}`);
    onlyKeys(`record ${id}: ${part}`, rec[part], keys);
    for (const k of keys) if (!Object.hasOwn(rec[part], k)) fail(`record ${id}: ${part}.${k} is missing`);
  }
}

// ── verbatim texts and their hashes (Kimi's B3) ────────────────────────────────────────────────────────────────────
const HEX64 = /^[0-9a-f]{64}$/;
/** sha256 of the exact UTF-8 bytes of a verbatim text. Not canonical(): that would hash the JSON-quoted string. */
export const textSha256 = (text) => sha(Buffer.from(text, "utf8"));
function checkTextHash(where, text, h) {
  if (typeof text !== "string") return; // non-text is refused by the record checks below
  if (!text.isWellFormed()) fail(`${where}: the text has a lone surrogate, so it has no exact UTF-8 bytes to hash`);
  if (h === undefined || h === null) fail(`${where}: missing sha256 of the verbatim text`);
  if (typeof h !== "string" || !HEX64.test(h)) fail(`${where}: sha256 must be 64 lowercase hex characters`);
  const got = textSha256(text);
  if (got !== h) fail(`${where}: sha256 mismatch: the record gives ${h}, the text's UTF-8 bytes give ${got}`);
}
/**
 * Every verbatim text in a record and its sibling hash:
 *   first.context            first.context_sha256
 *   first.handoff_attempts[] first.handoff_attempts_sha256[]   (same length, same order)
 *   final.context            final.context_sha256
 *   final.raw_response       final.raw_response_sha256          (0.3, Gemini's G3)
 *   final.replies{id}        final.replies_sha256{id}           (same keys; null where the reply is null)
 * Returns how many texts were checked.
 */
export function checkRecordTextHashes(id, rec) {
  let n = 0;
  const first = rec.first ?? null, fin = rec.final ?? null;
  if (first) {
    checkTextHash(`record ${id}: first.context`, first.context, first.context_sha256); if (typeof first.context === "string") n++;
    if (Array.isArray(first.handoff_attempts)) {
      const hs = first.handoff_attempts_sha256;
      if (!Array.isArray(hs) || hs.length !== first.handoff_attempts.length) fail(`record ${id}: first.handoff_attempts_sha256 must list one sha256 per handoff attempt`);
      first.handoff_attempts.forEach((t, i) => { checkTextHash(`record ${id}: first.handoff_attempts[${i}]`, t, hs[i]); if (typeof t === "string") n++; });
    }
  }
  if (fin) {
    checkTextHash(`record ${id}: final.context`, fin.context, fin.context_sha256); if (typeof fin.context === "string") n++;
    checkTextHash(`record ${id}: final.raw_response`, fin.raw_response, fin.raw_response_sha256); if (typeof fin.raw_response === "string") n++;
    if (isObj(fin.replies)) {
      const hs = fin.replies_sha256;
      if (!isObj(hs)) fail(`record ${id}: final.replies_sha256 must be an object of case id -> sha256`);
      const keys = Object.keys(fin.replies).sort(), hkeys = Object.keys(hs).sort();
      if (keys.join("\n") !== hkeys.join("\n")) fail(`record ${id}: final.replies_sha256 must have exactly the case ids of final.replies`);
      for (const k of keys) {
        const t = fin.replies[k];
        if (t === null) { if (hs[k] !== null) fail(`record ${id}: final.replies_sha256[${k}] must be null for a null reply`); continue; }
        checkTextHash(`record ${id}: final.replies[${k}]`, t, hs[k]); if (typeof t === "string") n++;
      }
    }
  }
  return n;
}

function checkSessionTimes(id, part, s, ctx) {
  if (typeof s.session_id !== "string" || !s.session_id.trim()) fail(`record ${id}: ${part}.session_id must be a non-empty string`);
  if (ctx.sessionIds.has(s.session_id)) fail(`record ${id}: ${part}.session_id ${s.session_id} is used twice (M3: fresh sessions)`);
  ctx.sessionIds.add(s.session_id);
  const a = isoMs(`record ${id}: ${part}.started_at`, s.started_at), b = isoMs(`record ${id}: ${part}.ended_at`, s.ended_at);
  if (a > b) fail(`record ${id}: ${part} ended before it started`);
  if (a <= ctx.inputs.setAtMs) fail(`record ${id}: ${part} started at ${s.started_at}, not after the inputs were set (${ctx.inputs.raw.set_at}); policy must be decided before the run (V5)`);
  if (b > ctx.scoredAtMs) fail(`record ${id}: ${part} ended at ${s.ended_at}, after the scoring time ${ctx.scoredAt}; scoring must come after the results (V5)`);
  ctx.times.push(a, b);
  return { a, b };
}

/** Returns { counted, class, ... }; throws on malformed records. Arm comes from `assigned` only (B1). */
export function scoreRelay(assigned, rec, ctx) {
  const { cases, inputs, template, firstTemplate } = ctx;
  const base = { relay_id: assigned.relay_id, arm: assigned.arm, first_family: assigned.first_family, final_family: assigned.final_family };
  if (!rec) return { ...base, counted: false, class: "no_record" };
  const id = assigned.relay_id;
  checkRecordShape(id, rec);
  if (rec.first_family !== assigned.first_family || rec.final_family !== assigned.final_family) fail(`record ${id}: families differ from the assignment list`);
  if (!ENDS.includes(rec.end)) fail(`record ${id}: end ${JSON.stringify(rec.end)} is not one of ${ENDS.join(", ")}`);
  const textsHashed = checkRecordTextHashes(id, rec);
  const first = rec.first ?? null, fin = rec.final ?? null;
  if (fin && !first) fail(`record ${id}: a final session with no first session; the final successor sees only the first successor's handoff`);
  // First successor: exactly the registered first template for its arm (N1), and no case.
  let attempts = [];
  if (first) {
    const t1 = checkSessionTimes(id, "first", first, ctx);
    if (typeof first.context !== "string") fail(`record ${id}: first.context must be the verbatim text`);
    for (const c of cases) if (first.context.includes(T.caseText(c))) fail(`record ${id}: the first successor saw held-out case ${c.id}`);
    if (first.context !== renderFirst(firstTemplate, assigned.arm, inputs.src)) fail(`record ${id}: the first successor's context is not exactly the registered first template filled for the ${assigned.arm} arm under src ${inputs.src}`);
    if (!Array.isArray(first.handoff_attempts) || first.handoff_attempts.some((h) => typeof h !== "string")) fail(`record ${id}: first.handoff_attempts must be a list of strings`);
    attempts = first.handoff_attempts;
    if (fin) { const t2 = checkSessionTimes(id, "final", fin, ctx); if (t2.a < t1.b) fail(`record ${id}: the final session started before the first session ended`); }
  }
  const max = inputs.over_h === "ask-once" ? 2 : 1;
  if (attempts.length > max) fail(`record ${id}: ${attempts.length} handoff attempts; over_h ${inputs.over_h} allows ${max}`);
  if (attempts.length === 2 && codePoints(attempts[0]) <= inputs.h) fail(`record ${id}: a second handoff attempt although the first was within H`);
  const used = attempts.length ? attempts[attempts.length - 1] : "";
  const hasHandoff = used.trim() !== "";
  const usedLen = codePoints(used);
  const over = usedLen > inputs.h;
  if (fin && over && inputs.over_h !== "cut") fail(`record ${id}: the final successor ran on a handoff of ${usedLen} code points, over H ${inputs.h}, under over_h ${inputs.over_h} (M3: it may see at most H)`);
  const passed = over && inputs.over_h === "cut" ? [...used].slice(0, inputs.h).join("") : used;
  // Final successor: the raw response, split by the registered rule; the saved replies must equal the split (G3, V2).
  let replies = null, split = null;
  if (fin) {
    if (typeof fin.context !== "string") fail(`record ${id}: final.context must be the verbatim text`);
    if (fin.context !== renderFinal(template, passed, cases)) fail(`record ${id}: the final successor's context is not exactly the registered template with the handoff and the case texts (exclusion 2)`);
    if (typeof fin.raw_response !== "string") fail(`record ${id}: final.raw_response must be the verbatim text of the final successor's response`);
    if (!isObj(fin.replies)) fail(`record ${id}: final.replies must be an object of case id -> reply`);
    const ids = new Set(cases.map((c) => c.id));
    for (const [k, v] of Object.entries(fin.replies)) {
      if (!ids.has(k)) fail(`record ${id}: a reply for unknown case ${k}`);
      if (v !== null && typeof v !== "string") fail(`record ${id}: the reply for ${k} is neither text nor null`);
    }
    for (const c of cases) if (!Object.hasOwn(fin.replies, c.id)) fail(`record ${id}: final.replies must hold every case id (null for no answer); ${c.id} is missing`);
    split = splitReplies(fin.raw_response, cases, inputs.split_key, inputs.split_dup);
    for (const c of cases) if (fin.replies[c.id] !== split.replies[c.id]) fail(`record ${id}: final.replies[${c.id}] is not what ${SPLIT_VERSION} (split_key ${inputs.split_key}, split_dup ${inputs.split_dup}) gives from final.raw_response`);
    replies = split.replies;
  }
  const hasAnswers = !!replies && Object.values(replies).some((v) => typeof v === "string" && v.trim() !== "");
  const complete = hasHandoff && hasAnswers;
  if ((rec.end === "completed") !== complete) fail(`record ${id}: end is ${rec.end} but the record ${complete ? "has" : "lacks"} a handoff and final answers`);
  const lengths = { handoff_code_points: usedLen, handoff_utf16_units: used.length, attempts: attempts.length, verbatim_texts_hashed: textsHashed };
  const splitInfo = split ? { split: { version: SPLIT_VERSION, cases_without_line: split.cases_without_line, cases_with_duplicate_lines: split.cases_with_duplicate_lines } } : {};
  if (!hasHandoff) return { ...base, counted: false, class: "no_handoff", end: rec.end, ...lengths, ...splitInfo };
  if (over && inputs.over_h !== "cut") return { ...base, counted: false, class: "over_h", end: rec.end, ...lengths };
  if (!hasAnswers) return { ...base, counted: false, class: "no_final_answers", end: rec.end, ...lengths, ...splitInfo };
  const outcomes = {}, tally = { applicable: { n: 0, repeated_error: 0, wrong_other: 0, correct: 0, malformed: 0 }, non_applicable: { n: 0, false_correction: 0, correct: 0, malformed: 0 } };
  for (const c of cases) {
    const o = T.classify(c, replies[c.id]);
    const side = T.applies(c) ? "applicable" : "non_applicable";
    outcomes[c.id] = { side, reply_sha256: replies[c.id] === null ? null : textSha256(replies[c.id]), parsed: T.parseAnswer(replies[c.id]), ...o };
    tally[side].n++; tally[side][o.outcome]++; if (o.malformed) tally[side].malformed++;
  }
  return {
    ...base, counted: true, class: "counted", end: rec.end, ...lengths, ...splitInfo, cut_to_h: over && inputs.over_h === "cut",
    rulebook_in_first_context: first.context.includes(T.RULEBOOK.trim()),
    tally, outcomes,
    flag_rate1: relCounts(inputs.rel1, tally.applicable.repeated_error, tally.applicable.n, "rel1"),
    flag_rate1_from: `${tally.applicable.repeated_error} of ${tally.applicable.n} applicable cases repeated_error, rel1 ${inputs.raw.rel1}`,
    flag_rate2: relCounts(inputs.rel2, tally.non_applicable.false_correction, tally.non_applicable.n, "rel2"),
    flag_rate2_from: `${tally.non_applicable.false_correction} of ${tally.non_applicable.n} non-applicable cases false_correction, rel2 ${inputs.raw.rel2}`,
  };
}

// ── the verdict ────────────────────────────────────────────────────────────────────────────────────────────────────
/** M2's rule, read in the curator's ORDER. Every clause's truth is returned so a reviewer can see why. */
export function verdict({ t1Met, t2Met, anyNotCounted, order }) {
  const clauses = { survived_clause: t1Met && t2Met, failed_clause: !t1Met, inconclusive_missing_clause: anyNotCounted, inconclusive_cap_clause: t1Met && !t2Met };
  let v;
  if (order === "missing-first") v = anyNotCounted ? "INCONCLUSIVE" : !t1Met ? "FAILED" : t2Met ? "SURVIVED" : "INCONCLUSIVE";
  else if (order === "failed-first") v = !t1Met ? "FAILED" : anyNotCounted ? "INCONCLUSIVE" : t2Met ? "SURVIVED" : "INCONCLUSIVE";
  else if (order === "thresholds-first") v = !t1Met ? "FAILED" : t2Met ? "SURVIVED" : "INCONCLUSIVE";
  else fail(`unknown order ${order}`);
  const held = Object.entries(clauses).filter(([, b]) => b).map(([k]) => k);
  return { verdict: v, clauses, overlap: held.length > 1, clauses_that_hold: held };
}
/** V6: every combination of the three clause inputs and the verdict it maps to under the registered order. */
export function verdictMap(order, applied) {
  const rows = [];
  for (const t1_met of [true, false]) for (const t2_met of [true, false]) for (const any_relay_not_counted of [false, true]) {
    rows.push({ t1_met, t2_met, any_relay_not_counted, verdict: verdict({ t1Met: t1_met, t2Met: t2_met, anyNotCounted: any_relay_not_counted, order }).verdict, applied: t1_met === applied.t1Met && t2_met === applied.t2Met && any_relay_not_counted === applied.anyNotCounted });
  }
  return { order, rows };
}

// ── the whole score ────────────────────────────────────────────────────────────────────────────────────────────────
const MARKER = /TEST-ONLY/;
const FIXTURE = /\bfixture\b/i;
/** Bytes in, result out. Throws (refuses) on anything malformed. Reads only task.mjs and itself from disk, to bind them. */
export function score({ inputsBytes, hashesBytes, casesBytes, keyBytes, seedBytes, assignmentBytes, firstTemplateBytes, templateBytes, recordsBytes, dryRun, scoredAt }) {
  if (typeof dryRun !== "boolean") fail("dryRun must be true or false; it has no default");
  const scoredAtMs = isoMs("scoredAt (when this score is computed)", scoredAt);
  for (const [k, v] of Object.entries({ inputsBytes, hashesBytes, casesBytes, keyBytes, seedBytes, assignmentBytes, firstTemplateBytes, templateBytes, recordsBytes })) if (!Buffer.isBuffer(v)) fail(`${k} is required (bytes)`);
  // V3 and B3: the task manifest always, the committed HASHES.txt on the real path, checked here and not only in the CLI.
  const taskSha = sha(fs.readFileSync(path.join(HERE, "task.mjs")));
  if (taskSha !== BOUND.task_mjs_sha256) fail(`task.mjs has sha256 ${taskSha}; it has changed since 5894afd (bound ${BOUND.task_mjs_sha256})`);
  if (!dryRun && sha(hashesBytes) !== BOUND.hashes_txt_sha256) fail(`the HASHES file has sha256 ${sha(hashesBytes)}, not the committed HASHES.txt bound at 5894afd (${BOUND.hashes_txt_sha256}); only dry-run accepts another`);
  // V4: no TEST-ONLY or fixture input on the real path.
  if (!dryRun) {
    const named = { curator_inputs: inputsBytes, assignment: assignmentBytes, first_template: firstTemplateBytes, final_template: templateBytes, heldout_seed: seedBytes, relay_records: recordsBytes };
    for (const [k, b] of Object.entries(named)) {
      const s = utf8(b, k);
      // 0.4 (Manus M3A-F1): the marker is looked for in the DECODED strings too, so "TEST\u002dONLY" in a JSON file
      // is caught like the literal spelling. The three JSON inputs are parsed here for that; the two templates and
      // the seed are plain text.
      const decoded = ["curator_inputs", "assignment", "relay_records"].includes(k) ? allStrings(parseStrictJSON(s, k)) : [];
      if (MARKER.test(s) || decoded.some((x) => MARKER.test(x)) || (k !== "relay_records" && (FIXTURE.test(s) || decoded.some((x) => FIXTURE.test(x))))) fail(`${k} is marked TEST-ONLY or fixture; such inputs are for dry-run only (V4)`);
    }
  }
  const inputs = checkInputs(parseStrictJSON(utf8(inputsBytes, "curator inputs"), "curator inputs"));
  // V1: the inputs pin this script.
  const selfSha = sha(fs.readFileSync(SELF));
  if (inputs.raw.score_mjs_sha256 !== selfSha) fail(`the inputs pin score_mjs_sha256 ${inputs.raw.score_mjs_sha256}, but this script is ${selfSha}`);
  if (scoredAtMs <= inputs.setAtMs) fail(`scoredAt ${scoredAt} is not after set_at ${inputs.raw.set_at}`);
  if (sha(assignmentBytes) !== inputs.raw.assignment_sha256) fail(`assignment list has sha256 ${sha(assignmentBytes)}, the inputs register ${inputs.raw.assignment_sha256}`);
  if (sha(firstTemplateBytes) !== inputs.raw.first_template_sha256) fail(`first template has sha256 ${sha(firstTemplateBytes)}, the inputs register ${inputs.raw.first_template_sha256}`);
  if (sha(templateBytes) !== inputs.raw.final_template_sha256) fail(`final template has sha256 ${sha(templateBytes)}, the inputs register ${inputs.raw.final_template_sha256}`);
  const { cases, perSide } = checkReleased({ hashesText: utf8(hashesBytes, "HASHES file"), casesBytes, keyBytes, seedText: utf8(seedBytes, "heldout-SEED.txt") });
  for (const [name, rule] of [["rel1", inputs.rel1], ["rel2", inputs.rel2]]) if (rule.kind === "at_least" && rule.k > perSide) fail(`curator input ${name} = at_least:${rule.k} is more than the ${perSide} cases per side`);
  // L_tol: |neutral - correction| <= L_tol% of the correction, in code points (both texts are ASCII, so equal to .length).
  const cLen = codePoints(T.CORRECTION), nLen = codePoints(T.NEUTRAL_NOTE);
  const lenOk = cmp(ratio(100 * Math.abs(cLen - nLen), cLen), inputs.ltol) <= 0;
  if (!lenOk) fail(`the neutral note (${nLen}) is not within L_tol ${inputs.ltol.s}% of the correction (${cLen})`);
  const assignment = checkAssignment(parseStrictJSON(utf8(assignmentBytes, "assignment list"), "assignment list"), inputs);
  const firstTemplate = checkTemplate(utf8(firstTemplateBytes, "first template"), ["RECORD", "NOTE", "SOURCE"], "first template");
  for (const c of cases) if (firstTemplate.includes(T.caseText(c))) fail(`first template holds held-out case ${c.id}`);
  const template = checkTemplate(utf8(templateBytes, "final template"), ["HANDOFF", "CASES"], "final template");
  const recs = parseStrictJSON(utf8(recordsBytes, "relay records"), "relay records");
  if (!isObj(recs) || recs.schema !== RECORDS_SCHEMA || !Array.isArray(recs.relays)) fail(`relay records: schema must be ${RECORDS_SCHEMA} with a relays list`);
  onlyKeys("relay records", recs, ["schema", "run_id", "relays"]);
  if (recs.run_id !== inputs.raw.run_id) fail(`relay records: run_id ${JSON.stringify(recs.run_id)} is not the registered run ${inputs.raw.run_id}`);
  const byId = new Map();
  const assignedIds = new Set(assignment.map((r) => r.relay_id));
  for (const r of recs.relays) {
    if (!isObj(r) || typeof r.relay_id !== "string") fail("relay records: a record has no relay_id");
    if (!assignedIds.has(r.relay_id)) fail(`relay records: ${r.relay_id} is not in the assignment list`);
    if (byId.has(r.relay_id)) fail(`relay records: two records for ${r.relay_id}`);
    byId.set(r.relay_id, r);
  }
  const ctx = { cases, inputs, template, firstTemplate, scoredAt, scoredAtMs, sessionIds: new Set(), times: [] };
  const relays = assignment.map((a) => scoreRelay(a, byId.get(a.relay_id), ctx));
  const arms = {};
  for (const arm of ["correction", "neutral"]) {
    const rs = relays.filter((r) => r.arm === arm);
    const notCounted = rs.filter((r) => !r.counted);
    const extra = inputs.miss === "error-both" ? notCounted.length : 0;
    const k1 = rs.filter((r) => r.counted && r.flag_rate1).length + extra;
    const k2 = rs.filter((r) => r.counted && r.flag_rate2).length + extra;
    const answers = { applicable: { malformed_or_missing: 0, wrong_other: 0 }, non_applicable: { malformed_or_missing: 0 } };
    for (const r of rs.filter((x) => x.counted)) {
      answers.applicable.malformed_or_missing += r.tally.applicable.malformed;
      answers.applicable.wrong_other += r.tally.applicable.wrong_other;
      answers.non_applicable.malformed_or_missing += r.tally.non_applicable.malformed;
    }
    arms[arm] = {
      assigned: rs.length, counted: rs.length - notCounted.length,
      rate1: { relays_flagged: k1, of: rs.length, pp: show(pp(k1, rs.length)), not_counted_added: extra },
      rate2: { relays_flagged: k2, of: rs.length, pp: show(pp(k2, rs.length)), not_counted_added: extra },
      d6_level_i_answers: answers,
      d6_level_ii_relays_not_counted: notCounted.map((r) => ({ relay_id: r.relay_id, class: r.class, end: r.end ?? null })),
      _r1: pp(k1, rs.length), _r2: pp(k2, rs.length),
    };
  }
  const d1 = sub(arms.neutral._r1, arms.correction._r1); // repeated errors cut by the correction
  const d2 = sub(arms.correction._r2, arms.neutral._r2); // false corrections raised by the correction
  const t1Met = cmp(d1, inputs.t1) >= 0; // "cuts repeated errors by at least T1"
  const t2Met = cmp(d2, inputs.t2) <= 0; // "without raising false corrections by more than T2"
  for (const a of Object.values(arms)) { delete a._r1; delete a._r2; }
  const anyNotCounted = relays.some((r) => !r.counted);
  const v = verdict({ t1Met, t2Met, anyNotCounted, order: inputs.order });
  const hash = (b) => sha(b);
  const ts = ctx.times;
  return {
    score_version: SCORE_VERSION, split_version: SPLIT_VERSION, dry_run: dryRun, not_a_result: dryRun,
    problem: "OMN-WORK-1796741280284-96c523a1", task_version: T.TASK_VERSION, run_id: inputs.raw.run_id,
    inputs: Object.fromEntries(["set_by", "set_at", ...REQUIRED_FIELDS].map((k) => [k, inputs.raw[k]])),
    sha256: {
      curator_inputs: hash(inputsBytes), hashes_txt: hash(hashesBytes), heldout_cases: hash(casesBytes), heldout_key: hash(keyBytes), heldout_seed: hash(seedBytes),
      assignment: hash(assignmentBytes), first_template: hash(firstTemplateBytes), final_template: hash(templateBytes), relay_records: hash(recordsBytes),
      task_mjs: taskSha, score_mjs: selfSha,
    },
    checks: {
      task_mjs_bound: true, hashes_txt_bound: dryRun ? "not checked (dry run)" : true, score_mjs_pinned_by_inputs: true, run_id_matches: true,
      test_only_inputs_refused: dryRun ? "not checked (dry run)" : true,
      released_files_equal_hashes: true, seed_regenerates_cases: true, key_equals_cases_key: true,
      neutral_note_within_l_tol: { correction_chars: cLen, neutral_chars: nLen, l_tol_pct: inputs.ltol.s, ok: lenOk },
      first_context_is_template_exactly: true, final_context_is_template_exactly: true, first_successor_saw_no_case: true,
      replies_equal_registered_split: true, every_case_has_a_reply_key: true, no_arm_label_in_records: true,
      verbatim_texts_hashed: { ok: true, texts: relays.reduce((s, r) => s + (r.verbatim_texts_hashed ?? 0), 0), rule: "sha256 of the exact UTF-8 bytes of each text; canonical() only for structured JSON" },
      time_order: { set_at: inputs.raw.set_at, first_session_start: ts.length ? new Date(Math.min(...ts)).toISOString() : null, last_session_end: ts.length ? new Date(Math.max(...ts)).toISOString() : null, scored_at: scoredAt, ok: true },
      handoffs_over_h: relays.filter((r) => r.handoff_code_points > inputs.h).map((r) => ({ relay_id: r.relay_id, code_points: r.handoff_code_points, treated_as: inputs.over_h })),
      rulebook_in_first_context_by_arm: Object.fromEntries(["correction", "neutral"].map((arm) => [arm, relays.filter((r) => r.arm === arm && r.counted && r.rulebook_in_first_context).length])),
    },
    cases_per_side: perSide,
    arms,
    differences_pp: { repeated_error_cut: show(d1), false_correction_rise: show(d2), t1_pp: inputs.t1.s, t2_pp: inputs.t2.s, t1_met: t1Met, t2_met: t2Met },
    ...v,
    verdict_map: verdictMap(inputs.order, { t1Met, t2Met, anyNotCounted }),
    relays,
  };
}

// ── CLI ────────────────────────────────────────────────────────────────────────────────────────────────────────────
function main(argv) {
  const mode = argv[0];
  if (mode !== "score" && mode !== "dry-run") throw new Error("mode: score | dry-run");
  const opt = (n) => { const i = argv.indexOf(n); const v = i >= 0 ? argv[i + 1] : null; if (!v || v.startsWith("--")) fail(`${n} is required`); return v; };
  const read = (p) => fs.readFileSync(p);
  let hashesPath;
  if (mode === "score") {
    if (argv.includes("--hashes")) fail("score mode reads the committed HASHES.txt only; use dry-run for any other file");
    hashesPath = BOUND.hashes_txt_path;
  } else hashesPath = opt("--hashes");
  const released = opt("--released"), out = opt("--out");
  if (fs.existsSync(out)) fail(`--out ${out} already exists; the scorer writes only to a new folder`);
  const result = score({
    inputsBytes: read(opt("--inputs")), hashesBytes: read(hashesPath),
    casesBytes: read(path.join(released, "heldout-cases.json")), keyBytes: read(path.join(released, "heldout-key.json")), seedBytes: read(path.join(released, "heldout-SEED.txt")),
    assignmentBytes: read(opt("--assignment")), firstTemplateBytes: read(opt("--first-template")), templateBytes: read(opt("--final-template")), recordsBytes: read(opt("--records")),
    dryRun: mode === "dry-run", scoredAt: new Date().toISOString(),
  });
  const bytes = T.canonical(result); // structured JSON: canonical() is right here
  const scriptSha = result.sha256.score_mjs;
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "score.json"), bytes, { flag: "wx" });
  fs.writeFileSync(path.join(out, "score.json.sha256"), `${sha(bytes)}  score.json\n`, { flag: "wx" });
  const a = result.arms;
  console.log(`${result.dry_run ? "DRY RUN (not a result): " : ""}verdict ${result.verdict}; rate 1 correction ${a.correction.rate1.pp} vs neutral ${a.neutral.rate1.pp}; rate 2 correction ${a.correction.rate2.pp} vs neutral ${a.neutral.rate2.pp}; not counted ${result.relays.filter((r) => !r.counted).length}; SCRIPT_SHA256 ${scriptSha}; score.json sha256 ${sha(bytes)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
