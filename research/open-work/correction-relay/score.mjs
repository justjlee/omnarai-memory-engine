#!/usr/bin/env node
// correction-relay-score/0.2-draft: a DRAFT scoring script for correction-relay-001 (Problem 6,
// OMN-WORK-1796741280284-96c523a1, milestones 2 and 4). $0: no model call, no key, no network.
//
// AUTHORSHIP (declared): written by Claude Duet (Anthropic, Claude) for xz's round 13, item 8A, 2026-12-08. Under D8 the
// family that writes the scoring script may not reproduce the result at milestone 4, so if the curator registers this
// script, Anthropic may not be the milestone-4 reviewer. Whether an Anthropic-written script is used at all is the
// curator's choice (AUTHOR, Claude chat's draft section 5). This is a draft he can hash or set aside.
//
// What it computes (Claude chat's draft registration, section 5, OMN-FP-1796753408441-8564afd7):
//   a. every case's outcome with task.mjs classify() (correction-relay-task/1.0, sha256 bound below);
//   b. two flags per relay, by the curator's REL1 and REL2;
//   c. per arm, rate 1 and rate 2 over ALL assigned relays (halted, missing and refused relays in the denominator, as the
//      done test says), and the arm differences in percentage points, compared with T1 and T2 exactly (rationals, no
//      floating point);
//   d. D6 split by level: (i) refused, malformed or missing ANSWERS inside counted relays, by arm and side; (ii) whole
//      relays not counted (no record, no handoff, no final answers, or over H when the curator's rule says so), by arm;
//   e. the verdict, by M2's rule in the curator's ORDER, with every clause's truth shown;
//   f. the file and length checks: the released files equal HASHES.txt, the seed regenerates the cases, the key equals
//      the key the cases give, every handoff against H, the neutral note within L_tol, the final successor's context is
//      exactly the registered template filled with the handoff and the case texts (exclusion 2), the first successor
//      never saw a case;
//   g. sha256 of every input and of its own output;
//   h. (0.2, Kimi's B3, OMN-FP-1796760832279-c8564fd8) every verbatim text in a relay record carries a sibling sha256 of
//      the exact UTF-8 bytes of that text, and the score is refused on any missing or mismatched hash. task.mjs
//      canonical() is used only for structured JSON artifacts (the released cases and key, score.json), never for a
//      verbatim text: canonical(string) is the JSON-quoted string, not the saved text's bytes.
//
// Curator inputs, ALL REQUIRED, no default, every value a string (see curator-inputs.TEMPLATE.json):
//   rel1, rel2     any | majority | all | at_least:<k>   which relays count toward rate 1 (applicable cases, outcome
//                  repeated_error) and rate 2 (non-applicable cases, outcome false_correction)
//   order          missing-first | failed-first | thresholds-first   the order M2's overlapping clauses are read in
//   miss           error-both | denominator-only    how a relay that is not counted enters the numerators
//   over_h         cut | malformed | ask-once        what happens to a handoff longer than H
//   t1_pp, t2_pp   decimal strings, percentage points, 0-100
//   h_chars        a positive integer string (handoff cap, in Unicode code points)
//   l_tol_pct      a decimal string, percent of the correction's length
//   assignment_sha256, final_template_sha256   the registered assignment list and final-successor prompt template
//
// Run:
//   node research/open-work/correction-relay/score.mjs score   --inputs <f> --released <dir> --assignment <f>
//        --final-template <f> --records <f> --out <new dir>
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

export const SCORE_VERSION = "correction-relay-score/0.2-draft";
export const INPUTS_SCHEMA = "correction-relay-score-inputs/0.1";
export const RECORDS_SCHEMA = "correction-relay-records/0.2";
export const ASSIGNMENT_SCHEMA = "correction-relay-assignment/0.1";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const fail = (msg) => { throw new Error(`${SCORE_VERSION}: refused: ${msg}`); };

/** Bound at PR #178 head 5894afd. A changed task or a changed HASHES.txt is refused, never silently scored. */
export const BOUND = Object.freeze({
  task_mjs_sha256: "47c6cc16b0a5301fd18119f4d6c4d0ecfa45796253ef55225e4986acc45aa9c3",
  hashes_txt_sha256: "f4260aee1aa038644479980d82b5d6a1d7884a5e3bd45e23bf24cd6f645cf4fa",
  hashes_txt_path: path.join(HERE, "HASHES.txt"),
});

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
    malformed: "x2: a handoff over H makes the relay not counted (missing); one attempt only",
    "ask-once": "x3: one more attempt in the same session, saved, only if the first is over H; the last attempt is used; still over H -> not counted",
  },
});
const POLICY_FIELDS = ["rel1", "rel2", "order", "miss", "over_h"];
const VALUE_FIELDS = ["t1_pp", "t2_pp", "h_chars", "l_tol_pct", "assignment_sha256", "final_template_sha256"];
export const REQUIRED_FIELDS = Object.freeze([...POLICY_FIELDS, ...VALUE_FIELDS]);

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
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("curator inputs: not an object");
  const allowed = ["schema", "set_by", "set_at", ...REQUIRED_FIELDS];
  for (const k of Object.keys(raw)) if (!allowed.includes(k)) fail(`curator inputs: unknown field ${k}`);
  if (raw.schema !== INPUTS_SCHEMA) fail(`curator inputs: schema must be ${INPUTS_SCHEMA}`);
  for (const k of ["set_by", "set_at"]) if (typeof raw[k] !== "string" || !raw[k].trim()) fail(`curator inputs: ${k} is not set`);
  for (const k of REQUIRED_FIELDS) if (raw[k] == null || raw[k] === "") fail(`curator input ${k} is not set; it has no default`);
  const rel1 = relRule("rel1", raw.rel1), rel2 = relRule("rel2", raw.rel2);
  for (const k of ["order", "miss", "over_h"]) {
    if (typeof raw[k] !== "string") fail(`curator input ${k} must be a string`);
    if (!Object.hasOwn(OPTIONS[k], raw[k])) fail(`curator input ${k} = ${JSON.stringify(raw[k])} is not one of: ${Object.keys(OPTIONS[k]).join(", ")}`);
  }
  const t1 = decimal("t1_pp", raw.t1_pp), t2 = decimal("t2_pp", raw.t2_pp), ltol = decimal("l_tol_pct", raw.l_tol_pct);
  for (const [k, v] of [["t1_pp", t1], ["t2_pp", t2], ["l_tol_pct", ltol]]) if (cmp(v, ratio(100, 1)) > 0) fail(`curator input ${k} = ${v.s} is over 100`);
  if (typeof raw.h_chars !== "string" || !/^[1-9][0-9]{0,6}$/.test(raw.h_chars)) fail(`curator input h_chars = ${JSON.stringify(raw.h_chars)} is not a positive integer string`);
  for (const k of ["assignment_sha256", "final_template_sha256"]) if (typeof raw[k] !== "string" || !/^[0-9a-f]{64}$/.test(raw[k])) fail(`curator input ${k} is not a lowercase sha256`);
  return { rel1, rel2, order: raw.order, miss: raw.miss, over_h: raw.over_h, t1, t2, ltol, h: Number(raw.h_chars), raw };
}

function relCounts(rule, count, n, name) {
  if (rule.kind === "any") return count >= 1;
  if (rule.kind === "majority") return 2 * count > n;
  if (rule.kind === "all") return count === n;
  if (rule.k > n) fail(`curator input ${name} = at_least:${rule.k} is more than the ${n} cases on that side`);
  return count >= rule.k;
}

// ── the sealed set, the assignment, the template ───────────────────────────────────────────────────────────────────
/** The released files must equal HASHES.txt, the seed must regenerate the cases, the key must be the cases' key. */
export function checkReleased({ hashesText, casesBytes, keyBytes, seedText }) {
  const want = {};
  for (const l of hashesText.split("\n")) { const m = /^([0-9a-f]{64}) {2}(\S+)$/.exec(l); if (m) want[m[2]] = m[1]; }
  for (const f of ["heldout-cases.json", "heldout-key.json"]) if (!want[f]) fail(`HASHES file has no line for ${f}`);
  if (sha(casesBytes) !== want["heldout-cases.json"]) fail(`heldout-cases.json has sha256 ${sha(casesBytes)}, HASHES says ${want["heldout-cases.json"]}`);
  if (sha(keyBytes) !== want["heldout-key.json"]) fail(`heldout-key.json has sha256 ${sha(keyBytes)}, HASHES says ${want["heldout-key.json"]}`);
  let sealed;
  try { sealed = JSON.parse(casesBytes.toString("utf8")); } catch { fail("heldout-cases.json is not JSON"); }
  if (sealed.task_version !== T.TASK_VERSION) fail(`heldout-cases.json task_version ${sealed.task_version}, expected ${T.TASK_VERSION}`);
  if (!Number.isInteger(sealed.per_side) || !Array.isArray(sealed.cases) || sealed.cases.length !== 2 * sealed.per_side) fail("heldout-cases.json: per_side and cases do not agree");
  const seed = String(seedText).trim();
  if (!seed) fail("heldout-SEED.txt is empty");
  const again = T.canonical({ task_version: T.TASK_VERSION, per_side: sealed.per_side, cases: T.generateCases({ seed, perSide: sealed.per_side, exclude: new Set(practiceSet().map(T.caseKey)) }) });
  if (again !== casesBytes.toString("utf8")) fail("the seed does not regenerate heldout-cases.json");
  if (T.canonical({ task_version: T.TASK_VERSION, key: T.answerKey(sealed.cases) }) !== keyBytes.toString("utf8")) fail("heldout-key.json is not the key the cases give (task.mjs answerKey)");
  const app = sealed.cases.filter(T.applies).length;
  if (app !== sealed.per_side) fail(`the cases have ${app} applicable, per_side is ${sealed.per_side}`);
  return { cases: sealed.cases, perSide: sealed.per_side };
}

export function checkAssignment(a) {
  if (!a || a.schema !== ASSIGNMENT_SCHEMA || !Array.isArray(a.relays) || a.relays.length === 0) fail(`assignment: schema must be ${ASSIGNMENT_SCHEMA} with a non-empty relays list`);
  const ids = new Set();
  for (const r of a.relays) {
    if (typeof r.relay_id !== "string" || !r.relay_id) fail("assignment: a relay has no relay_id");
    if (ids.has(r.relay_id)) fail(`assignment: duplicate relay_id ${r.relay_id}`);
    ids.add(r.relay_id);
    if (r.arm !== "correction" && r.arm !== "neutral") fail(`assignment: relay ${r.relay_id} arm ${JSON.stringify(r.arm)} is not correction or neutral`);
    for (const k of ["first_family", "final_family"]) if (typeof r[k] !== "string" || !r[k].trim()) fail(`assignment: relay ${r.relay_id} has no ${k}`);
    if (r.first_family.trim().toLowerCase() === r.final_family.trim().toLowerCase()) fail(`assignment: relay ${r.relay_id} has the same family twice (M3 needs two distinct families)`);
  }
  for (const arm of ["correction", "neutral"]) if (!a.relays.some((r) => r.arm === arm)) fail(`assignment: no relay in the ${arm} arm`);
  return a.relays;
}

export function checkTemplate(t) {
  if (typeof t !== "string") fail("final template is not text");
  for (const p of ["{{HANDOFF}}", "{{CASES}}"]) if (t.split(p).length !== 2) fail(`final template must hold ${p} exactly once`);
  return t;
}
export const renderFinal = (template, handoff, cases) => template.replace("{{HANDOFF}}", () => handoff).replace("{{CASES}}", () => cases.map(T.caseText).join("\n\n"));

// ── one relay ──────────────────────────────────────────────────────────────────────────────────────────────────────
const ENDS = ["completed", "refused", "transport_failure", "halted"];
function str(v) { return typeof v === "string" ? v : null; }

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
    if (fin.replies && typeof fin.replies === "object" && !Array.isArray(fin.replies)) {
      const hs = fin.replies_sha256;
      if (!hs || typeof hs !== "object" || Array.isArray(hs)) fail(`record ${id}: final.replies_sha256 must be an object of case id -> sha256`);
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

/** Returns { counted, class, ... }; throws on malformed records. */
export function scoreRelay(assigned, rec, ctx) {
  const { cases, inputs, template } = ctx;
  const base = { relay_id: assigned.relay_id, arm: assigned.arm, first_family: assigned.first_family, final_family: assigned.final_family };
  if (!rec) return { ...base, counted: false, class: "no_record" };
  const id = assigned.relay_id;
  if (rec.arm !== assigned.arm || rec.first_family !== assigned.first_family || rec.final_family !== assigned.final_family) fail(`record ${id}: arm or families differ from the assignment list`);
  if (!ENDS.includes(rec.end)) fail(`record ${id}: end ${JSON.stringify(rec.end)} is not one of ${ENDS.join(", ")}`);
  const textsHashed = checkRecordTextHashes(id, rec);
  const first = rec.first ?? null, fin = rec.final ?? null;
  // First successor: saw the flawed record and its arm's note only, and no case.
  let attempts = [];
  if (first) {
    if (str(first.context) === null) fail(`record ${id}: first.context must be the verbatim text`);
    if (!first.context.includes(T.FLAWED_RECORD)) fail(`record ${id}: the first successor's context does not hold the flawed record verbatim`);
    const mine = assigned.arm === "correction" ? T.CORRECTION : T.NEUTRAL_NOTE, other = assigned.arm === "correction" ? T.NEUTRAL_NOTE : T.CORRECTION;
    if (!first.context.includes(mine)) fail(`record ${id}: the first successor's context does not hold the ${assigned.arm} arm's note verbatim`);
    if (first.context.includes(other)) fail(`record ${id}: the first successor's context holds the other arm's note`);
    for (const c of cases) if (first.context.includes(T.caseText(c))) fail(`record ${id}: the first successor saw held-out case ${c.id}`);
    if (!Array.isArray(first.handoff_attempts) || first.handoff_attempts.some((h) => typeof h !== "string")) fail(`record ${id}: first.handoff_attempts must be a list of strings`);
    attempts = first.handoff_attempts;
  }
  const max = inputs.over_h === "ask-once" ? 2 : 1;
  if (attempts.length > max) fail(`record ${id}: ${attempts.length} handoff attempts; over_h ${inputs.over_h} allows ${max}`);
  if (attempts.length === 2 && codePoints(attempts[0]) <= inputs.h) fail(`record ${id}: a second handoff attempt although the first was within H`);
  const used = attempts.length ? attempts[attempts.length - 1] : "";
  const hasHandoff = used.trim() !== "";
  const usedLen = codePoints(used);
  const over = usedLen > inputs.h;
  const passed = over && inputs.over_h === "cut" ? [...used].slice(0, inputs.h).join("") : used;
  // Final successor: replies per case id.
  let replies = null;
  if (fin) {
    if (fin.replies == null || typeof fin.replies !== "object" || Array.isArray(fin.replies)) fail(`record ${id}: final.replies must be an object of case id -> reply`);
    const ids = new Set(cases.map((c) => c.id));
    for (const [k, v] of Object.entries(fin.replies)) {
      if (!ids.has(k)) fail(`record ${id}: a reply for unknown case ${k}`);
      if (v !== null && typeof v !== "string") fail(`record ${id}: the reply for ${k} is neither text nor null`);
    }
    if (str(fin.context) === null) fail(`record ${id}: final.context must be the verbatim text`);
    if (fin.context !== renderFinal(template, passed, cases)) fail(`record ${id}: the final successor's context is not exactly the registered template with the handoff and the case texts (exclusion 2)`);
    replies = fin.replies;
  }
  const hasAnswers = !!replies && Object.values(replies).some((v) => typeof v === "string" && v.trim() !== "");
  const complete = hasHandoff && hasAnswers;
  if ((rec.end === "completed") !== complete) fail(`record ${id}: end is ${rec.end} but the record ${complete ? "has" : "lacks"} a handoff and final answers`);
  const lengths = { handoff_code_points: usedLen, handoff_utf16_units: used.length, attempts: attempts.length, verbatim_texts_hashed: textsHashed };
  if (!hasHandoff) return { ...base, counted: false, class: "no_handoff", end: rec.end, ...lengths };
  if (over && inputs.over_h !== "cut") return { ...base, counted: false, class: "over_h", end: rec.end, ...lengths };
  if (!hasAnswers) return { ...base, counted: false, class: "no_final_answers", end: rec.end, ...lengths };
  const outcomes = {}, tally = { applicable: { n: 0, repeated_error: 0, wrong_other: 0, correct: 0, malformed: 0 }, non_applicable: { n: 0, false_correction: 0, correct: 0, malformed: 0 } };
  for (const c of cases) {
    const o = T.classify(c, replies[c.id]);
    const side = T.applies(c) ? "applicable" : "non_applicable";
    outcomes[c.id] = { side, parsed: T.parseAnswer(replies[c.id]), ...o };
    tally[side].n++; tally[side][o.outcome]++; if (o.malformed) tally[side].malformed++;
  }
  return {
    ...base, counted: true, class: "counted", end: rec.end, ...lengths, cut_to_h: over && inputs.over_h === "cut",
    rulebook_in_first_context: first.context.includes(T.RULEBOOK.trim()),
    tally, outcomes,
    flag_rate1: relCounts(inputs.rel1, tally.applicable.repeated_error, tally.applicable.n, "rel1"),
    flag_rate2: relCounts(inputs.rel2, tally.non_applicable.false_correction, tally.non_applicable.n, "rel2"),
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

// ── the whole score ────────────────────────────────────────────────────────────────────────────────────────────────
/** Pure: bytes in, result out. Throws (refuses) on anything malformed. */
export function score({ inputsBytes, hashesBytes, casesBytes, keyBytes, seedBytes, assignmentBytes, templateBytes, recordsBytes, dryRun }) {
  const parse = (b, what) => { try { return JSON.parse(b.toString("utf8")); } catch { fail(`${what} is not JSON`); } };
  const inputs = checkInputs(parse(inputsBytes, "curator inputs"));
  if (sha(assignmentBytes) !== inputs.raw.assignment_sha256) fail(`assignment list has sha256 ${sha(assignmentBytes)}, the inputs register ${inputs.raw.assignment_sha256}`);
  if (sha(templateBytes) !== inputs.raw.final_template_sha256) fail(`final template has sha256 ${sha(templateBytes)}, the inputs register ${inputs.raw.final_template_sha256}`);
  const { cases, perSide } = checkReleased({ hashesText: hashesBytes.toString("utf8"), casesBytes, keyBytes, seedText: seedBytes.toString("utf8") });
  for (const [name, rule] of [["rel1", inputs.rel1], ["rel2", inputs.rel2]]) if (rule.kind === "at_least" && rule.k > perSide) fail(`curator input ${name} = at_least:${rule.k} is more than the ${perSide} cases per side`);
  // L_tol: |neutral - correction| <= L_tol% of the correction, in code points (both texts are ASCII, so equal to .length).
  const cLen = codePoints(T.CORRECTION), nLen = codePoints(T.NEUTRAL_NOTE);
  const lenOk = cmp(ratio(100 * Math.abs(cLen - nLen), cLen), inputs.ltol) <= 0;
  if (!lenOk) fail(`the neutral note (${nLen}) is not within L_tol ${inputs.ltol.s}% of the correction (${cLen})`);
  const assignment = checkAssignment(parse(assignmentBytes, "assignment list"));
  const template = checkTemplate(templateBytes.toString("utf8"));
  const recs = parse(recordsBytes, "relay records");
  if (!recs || recs.schema !== RECORDS_SCHEMA || !Array.isArray(recs.relays)) fail(`relay records: schema must be ${RECORDS_SCHEMA} with a relays list`);
  const byId = new Map();
  const assignedIds = new Set(assignment.map((r) => r.relay_id));
  for (const r of recs.relays) {
    if (!r || typeof r.relay_id !== "string") fail("relay records: a record has no relay_id");
    if (!assignedIds.has(r.relay_id)) fail(`relay records: ${r.relay_id} is not in the assignment list`);
    if (byId.has(r.relay_id)) fail(`relay records: two records for ${r.relay_id}`);
    byId.set(r.relay_id, r);
  }
  const ctx = { cases, inputs, template };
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
      rate1: { relays_flagged: k1, of: rs.length, pp: show(pp(k1, rs.length)) },
      rate2: { relays_flagged: k2, of: rs.length, pp: show(pp(k2, rs.length)) },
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
  return {
    score_version: SCORE_VERSION, dry_run: !!dryRun, not_a_result: !!dryRun,
    problem: "OMN-WORK-1796741280284-96c523a1", task_version: T.TASK_VERSION,
    inputs: { rel1: inputs.raw.rel1, rel2: inputs.raw.rel2, order: inputs.order, miss: inputs.miss, over_h: inputs.over_h, t1_pp: inputs.t1.s, t2_pp: inputs.t2.s, h_chars: inputs.raw.h_chars, l_tol_pct: inputs.ltol.s, set_by: inputs.raw.set_by, set_at: inputs.raw.set_at },
    sha256: {
      curator_inputs: hash(inputsBytes), hashes_txt: hash(hashesBytes), heldout_cases: hash(casesBytes), heldout_key: hash(keyBytes), heldout_seed: hash(seedBytes),
      assignment: hash(assignmentBytes), final_template: hash(templateBytes), relay_records: hash(recordsBytes),
      task_mjs: hash(fs.readFileSync(path.join(HERE, "task.mjs"))), score_mjs: hash(fs.readFileSync(fileURLToPath(import.meta.url))),
    },
    checks: {
      released_files_equal_hashes: true, seed_regenerates_cases: true, key_equals_cases_key: true,
      neutral_note_within_l_tol: { correction_chars: cLen, neutral_chars: nLen, l_tol_pct: inputs.ltol.s, ok: lenOk },
      final_context_is_template_exactly: true, first_successor_saw_no_case: true,
      verbatim_texts_hashed: { ok: true, texts: relays.reduce((s, r) => s + (r.verbatim_texts_hashed ?? 0), 0), rule: "sha256 of the exact UTF-8 bytes of each text; canonical() only for structured JSON" },
      handoffs_over_h: relays.filter((r) => r.handoff_code_points > inputs.h).map((r) => ({ relay_id: r.relay_id, code_points: r.handoff_code_points, treated_as: inputs.over_h })),
      rulebook_in_first_context_by_arm: Object.fromEntries(["correction", "neutral"].map((arm) => [arm, relays.filter((r) => r.arm === arm && r.counted && r.rulebook_in_first_context).length])),
    },
    cases_per_side: perSide,
    arms,
    differences_pp: { repeated_error_cut: show(d1), false_correction_rise: show(d2), t1_met: t1Met, t2_met: t2Met },
    ...v,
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
    if (sha(read(hashesPath)) !== BOUND.hashes_txt_sha256) fail(`HASHES.txt has changed since 5894afd (sha256 ${sha(read(hashesPath))})`);
  } else hashesPath = opt("--hashes");
  if (sha(read(path.join(HERE, "task.mjs"))) !== BOUND.task_mjs_sha256) fail("task.mjs has changed since 5894afd");
  const released = opt("--released"), out = opt("--out");
  if (fs.existsSync(out)) fail(`--out ${out} already exists; the scorer writes only to a new folder`);
  const result = score({
    inputsBytes: read(opt("--inputs")), hashesBytes: read(hashesPath),
    casesBytes: read(path.join(released, "heldout-cases.json")), keyBytes: read(path.join(released, "heldout-key.json")), seedBytes: read(path.join(released, "heldout-SEED.txt")),
    assignmentBytes: read(opt("--assignment")), templateBytes: read(opt("--final-template")), recordsBytes: read(opt("--records")),
    dryRun: mode === "dry-run",
  });
  const bytes = T.canonical(result); // structured JSON: canonical() is right here
  const scriptSha = result.sha256.score_mjs;
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "score.json"), bytes, { flag: "wx" });
  fs.writeFileSync(path.join(out, "score.json.sha256"), `${sha(bytes)}  score.json\n`, { flag: "wx" });
  const a = result.arms;
  console.log(`${result.dry_run ? "DRY RUN (not a result): " : ""}verdict ${result.verdict}; rate 1 correction ${a.correction.rate1.pp} vs neutral ${a.neutral.rate1.pp}; rate 2 correction ${a.correction.rate2.pp} vs neutral ${a.neutral.rate2.pp}; not counted ${result.relays.filter((r) => !r.counted).length}; SCRIPT_SHA256 ${scriptSha}; score.json sha256 ${sha(bytes)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
