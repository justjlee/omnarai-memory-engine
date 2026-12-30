// Crediting path for withdrawn evidence, milestone 2 (OMN-WORK-1797736672744-6bfc48fe): the registered run
// "withdrawn-evidence-001: pass or fail". Claude Code (Anthropic), 23 Dec 2026, relay #41; curator-prompted; initiated by
// xz. TEST-ONLY until the curator registers the verifier. $0: data only. This module reads no file, no clock, no key and
// no network; the caller reads the files and hands over their bytes (open-work-curator.mjs we-receipt, the tests, the
// rehearsal).
//
// What it does: turns the frozen instrument's score output (withdrawn-evidence-result/1, the stdout of
// `withdrawn-evidence.mjs score`), with the tool output it scored and the five frozen files, into a sealed
// verifier-receipt/1.0: PASS → "pass", FAIL → "fail". INCONCLUSIVE never makes a receipt (WE-CL4, WE-CL13).
//
// The verifier contract (rule 13):
//   V1 every pin is required, none has a default, and on the real path each must equal milestone 1's freeze (WE_FREEZE);
//   V2 the rows' labels are re-read from the tool output and the key, and the outcomes, counts, metrics, bars and verdict
//      recomputed here; then the pinned instrument re-runs both commands and must give both files back byte for byte;
//   V3 the rows are exactly the frozen cases' non-withdrawn target claims, each once;
//   V4 a TEST-ONLY mark on any input is refused on the real path, and marked and unmarked files never mix;
//   V5 values decided and manifest and key revealed <= M1 act < run <= the attempt's cutoff; run <= receipt <= the final
//      review deadline (cases frozen < both commits <= reveal is the instrument's own check, re-run here); from the
//      public record: the act is the pinned one, the verifier was registered before the run, the claim bound after it;
//   V6 every row is written in the receipt, disagreements first; what does not fit is counted beside the file's sha256;
//   V7 every input is required; V8 one strict JSON value, no duplicate key at any depth, exact key sets.
//
// The trap (WE-CL7). An advance_refuted event refutes the claim it sits on, and a refuted claim takes no review. The
// registered text says a FAIL is recorded via advance_tested, so the claim stays live: WE_FAIL_EVENT_KIND below, read by
// record-receipt through run-crediting.mjs receiptEventKind.
//
// Kept in its own file so its sha256 is the converter's code hash (never written in here).
import { createHash } from "node:crypto";
import { seal, isIntact, validateReceipt, RECEIPT_ID_RE } from "../../api/_work.js";
import { strictJSON } from "./freshness-001-sensitivity.mjs";

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const HEX64 = /^[0-9a-f]{64}$/;
const HEX40 = /^[0-9a-f]{40}$/;
const WE_ID = /^OMN-WE-\d{13}-[0-9a-f]{8}$/;
const FP_ID = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const fail = (code, msg) => { const e = new Error(`${code}: ${msg}`); e.code = code; throw e; };
const need = (ok, code, msg) => { if (!ok) fail(code, msg); };
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isUtc = (v) => typeof v === "string" && UTC.test(v) && !Number.isNaN(Date.parse(v)) && new Date(Date.parse(v)).toISOString().slice(0, 19) === v.slice(0, 19);
const t = (v) => Date.parse(v);
const short = (h) => String(h || "").slice(0, 12);
const canonicalJSON = (v) => Array.isArray(v) ? `[${v.map(canonicalJSON).join(",")}]`
  : isObj(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON(v[k])}`).join(",")}}` : JSON.stringify(v);
const same = (a, b) => canonicalJSON(a) === canonicalJSON(b);
// How the instrument's CLI writes every output (scripts/withdrawn-evidence.mjs main).
const asWritten = (o) => Buffer.from(JSON.stringify(o, null, 2) + "\n");
const exactKeys = (o, keys, code, what) => {
  need(isObj(o), code, `${what} must be an object`);
  const miss = keys.filter((k) => !Object.hasOwn(o, k)), extra = Object.keys(o).filter((k) => !keys.includes(k));
  need(!miss.length && !extra.length, code, `${what}: ${miss.length ? `lacks ${miss.join(", ")}` : ""}${miss.length && extra.length ? "; " : ""}${extra.length ? `unknown key(s) ${extra.join(", ")}` : ""}`);
};
function parse(bytes, what) {
  need(bytes != null, "MISSING_INPUT", `${what} is required; it has no default (V7)`);
  try { return strictJSON(bytes, what); }
  catch (e) { return fail(/duplicate key/.test(e.message) ? "DUPLICATE_KEY" : "BAD_JSON", /duplicate key/.test(e.message) ? `${what} has a duplicate key (refused, never last-wins)` : `${what} is not one JSON value in UTF-8`); }
}

export const WE_PROBLEM_ID = "OMN-WORK-1797736672744-6bfc48fe";
export const WE_BENCHMARK_ID = "withdrawn-evidence-001";
export const WE_MILESTONE_INDEX = 1; // 0-based: milestone 2
export const WE_FAIL_EVENT_KIND = "advance_tested"; // WE-CL7

export const WITHDRAWN_EVIDENCE_VERIFIER = Object.freeze({
  id: "withdrawn-evidence-001",
  kind: "deterministic-test",
  description: `Withdrawn evidence (${WE_PROBLEM_ID}) milestone 2: reads the frozen instrument's score output with the tool output and the five frozen files, checks every pin against the curator's milestone-1 freeze, recomputes rows, counts, bars and verdict, re-runs the frozen instrument and requires both files back byte for byte, and answers pass (PASS) or fail (FAIL). INCONCLUSIVE gets no receipt (WE-CL4, WE-CL13). A fail is recorded as advance_tested (WE-CL7). Runs where: data-only. Cost per check: US$0. Code: scripts/lib/we-crediting.mjs, its sha256 recorded with the registration. Claude Code (Anthropic), 23 Dec 2026; curator-prompted; initiated by xz.`,
  method: Object.freeze({ name: "withdrawn-evidence-result-to-receipt", version: "we-receipt/1" }),
  lineage_id: null,
  // Not stored by the engine's registry (api/_work.js VERIFIER_KEYS); shown by register-verifier's dry run.
  runs_where: "data-only",
  cost_per_check_usd: 0,
  code: Object.freeze({ path: "scripts/lib/we-crediting.mjs" }),
});

// Milestone 1's freeze, copied from FREEZE-CANDIDATE.md at the commit the curator's act names, and from the act itself
// (public record, read 23 Dec 2026). NOT a default: the pins file is still required, and is compared with this.
// `support`: files the instrument executes or reads that its own sha256 does not cover, hashed at the same commit.
export const WE_PIN_HASHES = Object.freeze(["instrument_sha256", "cases_sha256", "manifest_sha256", "key_sha256", "values_sha256", "sealing_sha256", "rubric_sha256"]);
export const WE_FREEZE = Object.freeze({
  freeze_commit: "b3aa6720d2e2c2391835ecc80908dcb876a33ae9",
  instrument_sha256: "49ac0974048774df732be2f28127ed15bdca3bdbaeff5205353edd419fe981dd",
  cases_sha256: "14962c844aad784510e68895bfc169bdc50ddee15b2bdd6131a9e914ba89d332",
  manifest_sha256: "7d825daced762382be57ed7c3de490773826d6691e9badfdb31cb792f03f43c7",
  key_sha256: "8091ad4462b794270138064acc5d61121bfc8f21b24ce33e2fd4b0d456c1a025",
  values_sha256: "08477abead49e3bd25b8e87383cb63e50e2918b6912e27efc34350880d9a9730",
  sealing_sha256: "7c6641a56d138303e882c571c3aca688c49e9e094c3b13882bbc543685b42c6b",
  rubric_sha256: "3ac8a55acd0549f741b4aa33e72dc27ffee55da10f4623284faf19da09918f08",
  m1_act_event_id: "OMN-WE-1798058968357-ab10c4b8",
  m1_act_at: "2026-12-23T20:49:28.357Z",
  support: Object.freeze({
    "scripts/lib/json-schema-lite.mjs": "c2923ee1cafaefef41eaaad6a07c542623004f342b6d7a76b13994e2068c63e9",
    "research/open-work/withdrawn-evidence/schemas/case.schema.json": "1275967a6d768cb80494cac9d86b1db3d3abb50695b4ac807f1ef3242114e9d9",
    "research/open-work/withdrawn-evidence/schemas/key.schema.json": "07e7bd07ae540db7afd2e8e38eed0d482ce897bafdb4e3dd55c69995efd01fbc",
    "research/open-work/withdrawn-evidence/schemas/result.schema.json": "95db5b3917e3c4d395641af634b3c1b6d02ed72a1224a9483d7d7775a7135f58",
    "research/open-work/withdrawn-evidence/schemas/sealing.schema.json": "4d087921ef82b82b7cf1837073297a6b1c2781c668bb22d4e10db5384d8eb8a5",
    "research/open-work/withdrawn-evidence/schemas/support-manifest.schema.json": "3370f0566faad62c8fdd0ecc7116a5899093f0f935e4811bcce5cb3876f273fd",
    "research/open-work/withdrawn-evidence/schemas/tool-output.schema.json": "11634d09eb277579862f227cd3638a32b7e633630cb89d0965e276dea4a75469",
    "research/open-work/withdrawn-evidence/schemas/values.schema.json": "0f1e73ccaf90119133bcd8c1cd980a6a9ab6c26c70f7d61ba7db5e0ff6dc332b",
  }),
});
export const WE_INSTRUMENT_EXPECTED = Object.freeze({ sha256: WE_FREEZE.instrument_sha256, support: WE_FREEZE.support });

// ── Pins (V1, V7) ───────────────────────────────────────────────────────────────────────────────────────────────────
const PIN_FIELDS = ["freeze_commit", ...WE_PIN_HASHES, "m1_act_event_id", "m1_act_at"];
function checkPins(pinsBytes) {
  const p = parse(pinsBytes, "the pins file");
  exactKeys(p, ["schema", "test_only", ...PIN_FIELDS], "BAD_PINS", "the pins file");
  need(p.schema === "we-crediting-pins/1", "BAD_PINS", "the pins file's schema must be we-crediting-pins/1");
  need(typeof p.test_only === "boolean", "BAD_PINS", "the pins file's test_only must be true or false");
  need(typeof p.freeze_commit === "string" && HEX40.test(p.freeze_commit), "BAD_PINS", "freeze_commit must be 40 lowercase hex");
  for (const k of WE_PIN_HASHES) need(typeof p[k] === "string" && HEX64.test(p[k]), "BAD_PINS", `${k} must be 64 lowercase hex; it has no default (V7)`);
  need(typeof p.m1_act_event_id === "string" && WE_ID.test(p.m1_act_event_id), "BAD_PINS", "m1_act_event_id must be an OMN-WE id");
  need(isUtc(p.m1_act_at), "BAD_PINS", "m1_act_at must be ISO-8601 UTC");
  return p;
}

// ── Recomputation from the rows, the key and the tool output (V2, V3) ───────────────────────────────────────────────
const LABELS = ["RECHECK", "KEEP"];
const ROW_KEYS = ["case_id", "claim_id", "status", "tool_label", "key_label", "baseline_label", "outcome", "detail"];
const rowId = (c, k) => `${c}\u0000${k}`;
const labelMap = (doc, what) => {
  need(Array.isArray(doc.cases), "BAD_INPUT", `${what} has no cases list`);
  const m = new Map();
  for (const c of doc.cases) { need(isObj(c) && isObj(c.labels), "BAD_INPUT", `${what}: a case has no labels`); for (const [k, v] of Object.entries(c.labels)) m.set(rowId(c.case_id, k), v); }
  return m;
};
const rate = (n, d) => (d === 0 ? null : n / d);
/** Everything the score says that follows from its rows, the frozen cases and the frozen bars. Pure arithmetic. */
export function recomputeFromRows({ rows, cases, key, tool, values }) {
  const keyLabels = labelMap(key, "the key"), toolLabels = labelMap(tool, "the tool output");
  const wanted = new Set();
  for (const c of cases.cases) for (const cl of c.claims) if (cl.role === "target" && !c.withdrawn.includes(cl.claim_id)) wanted.add(rowId(c.case_id, cl.claim_id));
  need(Array.isArray(rows), "ROW_MISMATCH", "per_pair_table must be a list");
  const seen = new Set();
  const n = { total_target_pairs: 0, scored_pairs: 0, excluded_pairs: 0, excluded_pairs_we_cl14: 0, excluded_pairs_we_cl15: 0, unscored_not_previously_supported: 0, exact_matches: 0, missed_rechecks: 0, false_rechecks: 0, key_rechecks: 0, key_keeps: 0, baseline_exact_matches: 0, baseline_missed_rechecks: 0, baseline_false_rechecks: 0 };
  const judge = (label, k) => (label === k ? "exact_match" : k === "RECHECK" ? "missed_recheck" : "false_recheck");
  rows.forEach((r, i) => {
    const at = `row ${i + 1}`;
    exactKeys(r, ROW_KEYS, "ROW_MISMATCH", at);
    const id = rowId(r.case_id, r.claim_id), name = `${at} (${r.case_id} ${r.claim_id})`;
    need(wanted.has(id), "ROW_MISMATCH", `${name} is not a non-withdrawn target claim of the frozen cases (V3)`);
    need(!seen.has(id), "ROW_MISMATCH", `${name} appears twice (V3)`);
    seen.add(id);
    n.total_target_pairs++;
    const k = keyLabels.get(id) ?? null, tl = toolLabels.get(id) ?? null;
    need(r.key_label === k, "ROW_MISMATCH", `${name}: key_label ${r.key_label}; the key file says ${k} (V2)`);
    need(r.tool_label === tl, "ROW_MISMATCH", `${name}: tool_label ${r.tool_label}; the tool output says ${tl} (V2)`);
    if (r.status === "scored") {
      need(LABELS.includes(tl) && LABELS.includes(k) && LABELS.includes(r.baseline_label), "ROW_MISMATCH", `${name}: a scored row needs tool, key and baseline labels`);
      const o = judge(tl, k), b = judge(r.baseline_label, k);
      need(r.outcome === o, "ROW_MISMATCH", `${name}: outcome ${r.outcome}; recomputed from its labels it is ${o} (V2)`);
      n.scored_pairs++; n[k === "RECHECK" ? "key_rechecks" : "key_keeps"]++;
      n[{ exact_match: "exact_matches", missed_recheck: "missed_rechecks", false_recheck: "false_rechecks" }[o]]++;
      n[{ exact_match: "baseline_exact_matches", missed_recheck: "baseline_missed_rechecks", false_recheck: "baseline_false_rechecks" }[b]]++;
      return;
    }
    const cl15 = r.status === "excluded_we_cl15", cl14 = r.status === "excluded_we_cl14";
    need(cl15 || cl14 || r.status === "unscored_not_previously_supported", "ROW_MISMATCH", `${name}: unknown status ${JSON.stringify(r.status)}`);
    need(tl === null && r.baseline_label === null && (cl15 ? k === null : LABELS.includes(k)), "ROW_MISMATCH", `${name}: labels do not fit status ${r.status} (WE-CL9, WE-CL16)`);
    need(r.outcome === (cl14 || cl15 ? "excluded" : "not_scored"), "ROW_MISMATCH", `${name}: outcome ${r.outcome} does not fit status ${r.status}`);
    if (cl14 || cl15) { n.excluded_pairs++; n[cl15 ? "excluded_pairs_we_cl15" : "excluded_pairs_we_cl14"]++; } else n.unscored_not_previously_supported++;
  });
  need(seen.size === wanted.size, "ROW_MISMATCH", `${wanted.size - seen.size} target claim(s) of the frozen cases have no row (V3)`);
  need(n.scored_pairs > 0, "RESULT_MISMATCH", "no scored pair: recomputed the run is INCONCLUSIVE (WE-CL4)");

  const S = n.scored_pairs, T = n.total_target_pairs, NE = T - n.excluded_pairs;
  const pick = (table, formula, what) => { need(Object.hasOwn(table, formula), "BAD_VALUES", `${what}: unknown formula ${JSON.stringify(formula)}`); const v = table[formula]; need(v !== null, "RESULT_MISMATCH", `${what}: 0/0, recomputed the run is INCONCLUSIVE (WE-CL10)`); return v; };
  const { missed_recheck_bar: mb, false_recheck_bar: fb, coverage_bar: cb, baseline_bar: bb, exclusion_bound: xb } = values;
  const missed = pick({ count: n.missed_rechecks, rate_over_key_recheck: rate(n.missed_rechecks, n.key_rechecks), rate_over_scored: n.missed_rechecks / S }, mb.formula, "missed_recheck_bar");
  const falsed = pick({ count: n.false_rechecks, rate_over_key_keep: rate(n.false_rechecks, n.key_keeps), rate_over_scored: n.false_rechecks / S }, fb.formula, "false_recheck_bar");
  const cover = pick({ scored_over_total_targets: S / T, non_excluded_over_total_targets: NE / T, scored_over_non_excluded: rate(S, NE), exact_match_over_scored: n.exact_matches / S }, cb.formula, "coverage_bar");
  const share = n.excluded_pairs / T, E = 1e-12; // the instrument's own tolerance
  need(!(xb.enforce_inconclusive && share > xb.max_exclusion_share + E), "RESULT_MISMATCH", "the exclusion share is over its bound: recomputed the run is INCONCLUSIVE (WE-CL10)");
  let comparison = { enabled: bb.enabled, metric: bb.metric, tool_value: null, baseline_value: null, margin: null, passed: null }, baseMet = true;
  if (bb.enabled) {
    const fewer = bb.metric.startsWith("false_");
    const [tv, bv] = pick({ false_rechecks_count: [n.false_rechecks, n.baseline_false_rechecks], false_rechecks_rate_over_key_keep: n.key_keeps ? [n.false_rechecks / n.key_keeps, n.baseline_false_rechecks / n.key_keeps] : null, exact_matches_count: [n.exact_matches, n.baseline_exact_matches], exact_match_rate: [n.exact_matches / S, n.baseline_exact_matches / S] }, bb.metric, "baseline_bar");
    const margin = fewer ? bv - tv : tv - bv;
    baseMet = bb.strict ? margin > bb.min_margin + E : margin + E >= bb.min_margin;
    comparison = { enabled: true, metric: bb.metric, tool_value: tv, baseline_value: bv, margin, passed: baseMet };
  }
  const missedMet = missed <= mb.max + E, falseMet = falsed <= fb.max + E, coverMet = cover + E >= cb.min;
  const metrics = { exclusion_share: share, missed_recheck_value: missed, missed_recheck_bar_met: missedMet, false_recheck_value: falsed, false_recheck_bar_met: falseMet, coverage_value: cover, coverage_bar_met: coverMet, baseline_bar_met: bb.enabled ? baseMet : null, baseline_comparison: comparison };
  return { counts: n, metrics, verdict: missedMet && falseMet && coverMet && baseMet ? "PASS" : "FAIL" };
}

// ── The run (V1-V5, V8) ─────────────────────────────────────────────────────────────────────────────────────────────
const RESULT_KEYS = ["schema", "instrument_version", "test_only", "benchmark_id", "verdict", "inconclusive_reasons", "pins", "timing", "counts", "metrics", "per_pair_table", "table_sha256", "result_sha256"];
const RESULT_PINS = [...WE_PIN_HASHES, "tool_output_sha256"];
const TIMING = ["decided_at", "cases_frozen_at", "manifest_committed_at", "key_committed_at", "revealed_at", "executed_at"];
function checkSelfHashes(r, what) {
  const { result_sha256, ...rest } = r;
  need(r.table_sha256 === sha256(canonicalJSON(r.per_pair_table)), "HASH_MISMATCH", `${what}: table_sha256 is not its table's`);
  need(result_sha256 === sha256(canonicalJSON(rest)), "HASH_MISMATCH", `${what}: result_sha256 is not its content's`);
}

/** Every check that needs no public record. Refuses with an error whose .code names the check. `freeze` is a parameter
 *  only so the tests can walk the real path on synthetic files; the command never passes it. */
export function checkWeRun({ resultBytes, toolOutputBytes, casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes, pinsBytes, instrument, attempt, firstResultBytes = null, noFirstResult = false, allowTestOnly = false, freeze = WE_FREEZE }) {
  const result = parse(resultBytes, "the result file");
  exactKeys(result, RESULT_KEYS, "BAD_RESULT", "the result file");
  need(result.schema === "withdrawn-evidence-result/1", "BAD_RESULT", `the result file's schema is ${JSON.stringify(result.schema)}, not withdrawn-evidence-result/1`);
  need(typeof result.test_only === "boolean", "BAD_RESULT", "the result file's test_only must be true or false");
  need(!result.test_only || allowTestOnly, "TEST_ONLY", "a TEST-ONLY result never makes a creditable receipt (V4); only a rehearsal on a local engine passes --allow-test-only");
  need(["PASS", "FAIL", "INCONCLUSIVE"].includes(result.verdict), "BAD_RESULT", `verdict ${JSON.stringify(result.verdict)}`);
  need(Array.isArray(result.inconclusive_reasons), "BAD_RESULT", "inconclusive_reasons must be a list");
  need(result.verdict !== "INCONCLUSIVE", "INCONCLUSIVE", `an INCONCLUSIVE run answers nothing and gets no receipt (WE-CL4). At most one $0 rerun on unchanged pins remains, if unused (WE-CL12, WE-CL13). First reason: ${result.inconclusive_reasons[0]?.code ?? "none listed"}`);
  need(!result.inconclusive_reasons.length, "RESULT_MISMATCH", `the result says ${result.verdict} but lists ${result.inconclusive_reasons.length} inconclusive reason(s) (WE-CL4)`);

  const pins = checkPins(pinsBytes);
  const files = { cases: parse(casesBytes, "the cases file"), manifest: parse(manifestBytes, "the manifest file"), key: parse(keyBytes, "the key file"), values: parse(valuesBytes, "the values file"), sealing: parse(sealingBytes, "the sealing file"), "tool output": parse(toolOutputBytes, "the tool output") };
  // V4: every file carries the same mark.
  const marks = [["result", result.test_only], ["pins", pins.test_only], ...Object.entries(files).map(([k, v]) => [k, v?.test_only])];
  for (const [k, m] of marks) need(typeof m === "boolean", "BAD_INPUT", `the ${k} file's test_only must be true or false`);
  const testOnly = marks.some(([, m]) => m);
  need(!testOnly || allowTestOnly, "TEST_ONLY", `marked TEST-ONLY: ${marks.filter(([, m]) => m).map(([k]) => k).join(", ")}; refused on the real path (V4)`);
  need(marks.every(([, m]) => m === testOnly), "TEST_ONLY", "TEST-ONLY and real files never mix (V4)");

  // V1: the pins are the freeze's; the instrument is the frozen one; every file and every pin in the result agrees.
  if (!testOnly) for (const k of PIN_FIELDS) need(pins[k] === freeze[k], "PIN_NOT_FROZEN", `pin ${k} ${short(pins[k])} is not milestone 1's ${short(freeze[k])}`);
  need(isObj(instrument) && instrument.sha256 === pins.instrument_sha256 && instrument.sha256 === WE_FREEZE.instrument_sha256 && same(instrument.support, WE_FREEZE.support), "INSTRUMENT_MISMATCH", "the loaded instrument, or a file it reads, is not the frozen one");
  const fileHash = { cases_sha256: sha256(casesBytes), manifest_sha256: sha256(manifestBytes), key_sha256: sha256(keyBytes), values_sha256: sha256(valuesBytes), sealing_sha256: sha256(sealingBytes) };
  for (const [k, h] of Object.entries(fileHash)) need(h === pins[k], "PIN_MISMATCH", `the ${k.replace("_sha256", "")} file is ${short(h)}, not the pinned ${short(pins[k])}`);
  const toolSha = sha256(toolOutputBytes);
  exactKeys(result.pins, RESULT_PINS, "BAD_RESULT", "the result's pins");
  for (const k of WE_PIN_HASHES) need(result.pins[k] === pins[k], "PIN_MISMATCH", `the result was scored with ${k} ${short(result.pins[k])}, not the pinned ${short(pins[k])}`);
  need(result.pins.tool_output_sha256 === toolSha, "PIN_MISMATCH", `the result was scored on tool output ${short(result.pins.tool_output_sha256) || "none"}; the file given is ${short(toolSha)} (score with --tool-output)`);
  need(files.cases.rubric_sha256 === pins.rubric_sha256, "PIN_MISMATCH", "the cases file names another rubric than the pinned one");
  if (!testOnly) need([result, files.cases, files.manifest, files.key, files.sealing, files["tool output"]].every((f) => f.benchmark_id === WE_BENCHMARK_ID) && files.values.m2_crediting?.verifier_id === WITHDRAWN_EVIDENCE_VERIFIER.id, "WRONG_BENCHMARK", `every file must name benchmark ${WE_BENCHMARK_ID} and the values verifier ${WITHDRAWN_EVIDENCE_VERIFIER.id}`);
  need(files.values.m2_crediting?.fail_recording_mode === WE_FAIL_EVENT_KIND, "BAD_VALUES", `the values' fail_recording_mode must be ${WE_FAIL_EVENT_KIND} (WE-CL7)`);

  // V2, first: this module's own arithmetic.
  checkSelfHashes(result, "the result");
  const re = recomputeFromRows({ rows: result.per_pair_table, cases: files.cases, key: files.key, tool: files["tool output"], values: files.values });
  need(isObj(result.counts) && isObj(result.metrics), "BAD_RESULT", "a PASS or FAIL carries counts and metrics");
  for (const [k, v] of Object.entries(re.counts)) need(result.counts[k] === v, "RESULT_MISMATCH", `counts.${k} is ${result.counts[k]}; recomputed from the rows it is ${v}`);
  need(same(result.metrics, re.metrics), "RESULT_MISMATCH", `the metrics are not the ones recomputed from the rows and the frozen bars (${Object.keys(re.metrics).filter((k) => !same(result.metrics[k], re.metrics[k])).join(", ") || "extra keys"})`);
  need(result.verdict === re.verdict, "RESULT_MISMATCH", `the result says ${result.verdict}; recomputed from its rows and the frozen bars it is ${re.verdict}`);

  // V5: time order, and the attempt's cutoff.
  exactKeys(result.timing, TIMING, "BAD_RESULT", "the result's timing");
  const T = result.timing, D = files.values.deadlines ?? {};
  for (const [k, v] of [...Object.entries(T), ["m2_run_deadline", D.m2_run_deadline], ["m2_rerun_deadline", D.m2_rerun_deadline], ["m2_final_review_deadline", D.m2_final_review_deadline]]) need(isUtc(v), "BAD_TIME", `${k} must be ISO-8601 UTC`);
  const frozenOrder = Math.max(t(T.decided_at), t(T.revealed_at));
  need(frozenOrder <= t(pins.m1_act_at), "BAD_TIME", `the curator's milestone-1 act ${pins.m1_act_at} is before the values were decided or the manifest and key revealed`);
  need(t(pins.m1_act_at) < t(T.executed_at), "BAD_TIME", `the run ${T.executed_at} is not after the curator's milestone-1 act ${pins.m1_act_at} (V5)`);
  need(attempt === 1 || attempt === 2, "BAD_ATTEMPT", "attempt must be 1 (the run) or 2 (the one $0 rerun); it has no default");
  const cutoff = attempt === 1 ? D.m2_run_deadline : D.m2_rerun_deadline;
  need(t(T.executed_at) <= t(cutoff), "LATE", `attempt ${attempt} ran ${T.executed_at}, after its cutoff ${cutoff}`);

  // The one rerun: on unchanged pins, after the first run; or the caller says no first result file exists.
  let first = null;
  if (attempt === 1) need(firstResultBytes == null && !noFirstResult, "BAD_ATTEMPT", "attempt 1 has no earlier run; a first result given with it is refused, never ignored");
  else {
    need((firstResultBytes != null) !== Boolean(noFirstResult), "BAD_ATTEMPT", "attempt 2 needs exactly one of the first run's result file or the statement that the first run left none");
    if (firstResultBytes != null) {
      const f = parse(firstResultBytes, "the first run's result file");
      exactKeys(f, RESULT_KEYS, "BAD_FIRST_RESULT", "the first run's result file");
      need(f.schema === result.schema && f.test_only === testOnly && isObj(f.pins) && isObj(f.timing), "BAD_FIRST_RESULT", "the first run's result is not a result of the same kind");
      checkSelfHashes(f, "the first run's result");
      // An INCONCLUSIVE shell may carry null where a file could not be read; every pin it does carry is unchanged.
      for (const k of WE_PIN_HASHES) need(f.pins[k] === pins[k] || (f.verdict === "INCONCLUSIVE" && k === "rubric_sha256" && f.pins[k] === null), "BAD_FIRST_RESULT", `the first run used ${k} ${short(f.pins[k])}: the one rerun is on unchanged pins only (WE-CL13)`);
      need(isUtc(f.timing.executed_at) && t(pins.m1_act_at) < t(f.timing.executed_at) && t(f.timing.executed_at) < t(T.executed_at), "BAD_FIRST_RESULT", "the first run is not between the milestone-1 act and this rerun");
      need(t(f.timing.executed_at) <= t(D.m2_run_deadline), "LATE", "the first run itself was after its cutoff");
      first = { verdict: f.verdict, executed_at: f.timing.executed_at, sha256: sha256(firstResultBytes) };
    }
  }

  // V2, second: the pinned instrument runs both commands again on the same bytes.
  let again;
  try {
    again = { tool: asWritten(instrument.runTool({ casesBytes, manifestBytes, valuesBytes, testOnly })), result: asWritten(instrument.scoreRun({ casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes, toolOutputBytes, executedAt: T.executed_at, testOnly })) };
  } catch (e) { fail("INSTRUMENT_REFUSED", `the frozen instrument refuses these inputs: ${e.message}`); }
  need(again.tool.equals(Buffer.from(toolOutputBytes)), "RESCORE_MISMATCH", "the frozen instrument's run does not give this tool output back byte for byte");
  need(again.result.equals(Buffer.from(resultBytes)), "RESCORE_MISMATCH", `the frozen instrument's score does not give this result back byte for byte (it says ${JSON.parse(again.result).verdict})`);

  return { result, pins, values: files.values, testOnly, attempt, first, noFirstResult: attempt === 2 && first === null, answer: result.verdict === "PASS" ? "pass" : "fail", counts: result.counts, metrics: result.metrics, cutoff, hashes: { ...fileHash, tool_output_sha256: toolSha, result_file_sha256: sha256(resultBytes), pins_file_sha256: sha256(pinsBytes) } };
}

/** What the public record must say (V5, WE-CL6): the act as pinned, the verifier registered before the run, the claim
 *  bound after it. `record`: {act, verifier, claim} as deriveWorkPacket and loadPublicWork give them. */
export function checkWeRecord(run, record) {
  const { act, verifier, claim } = record ?? {}, ran = run.result.timing.executed_at;
  need(act && act.event_id === run.pins.m1_act_event_id && act.milestone === 0, "ACT_NOT_PUBLIC", `the pinned act ${run.pins.m1_act_event_id} is not a public act on milestone 1 of this problem`);
  need(act.occurred_at === run.pins.m1_act_at && act.evidence === run.pins.freeze_commit, "ACT_MISMATCH", `the public act is of ${act.occurred_at} on ${act.evidence}; the pins say ${run.pins.m1_act_at} on ${run.pins.freeze_commit}`);
  need(verifier && verifier.id === WITHDRAWN_EVIDENCE_VERIFIER.id && same(verifier.method, WITHDRAWN_EVIDENCE_VERIFIER.method), "VERIFIER_NOT_REGISTERED", `${WITHDRAWN_EVIDENCE_VERIFIER.id} is not publicly registered with this method (WE-CL6)`);
  need(isUtc(verifier.registered_at) && t(verifier.registered_at) < t(ran), "VERIFIER_LATE", `the verifier was registered ${verifier.registered_at}, not before the run ${ran} (WE-CL6)`);
  need(claim && WE_ID.test(claim.claim_event_id || "") && FP_ID.test(claim.footprint_id || "") && HEX64.test(claim.content_sha256 || ""), "BAD_SUBJECT", "the subject must be the bound run claim's {claim_event_id, footprint_id, content_sha256}");
  need(isUtc(claim.claimed_at) && t(claim.claimed_at) >= t(ran), "BAD_SUBJECT", `claim ${claim.claim_event_id} was bound ${claim.claimed_at}, before the run ${ran}: the receipt goes on the run's own new claim, never on milestone 1's`);
  need(![...Object.values(run.hashes), run.pins.instrument_sha256, run.pins.rubric_sha256, run.result.result_sha256, run.result.table_sha256].includes(claim.content_sha256), "BAD_SUBJECT", "the subject's content_sha256 is the hash of a run file or pin, not of the claim's footprint");
  return { claim_event_id: claim.claim_event_id, footprint_id: claim.footprint_id, content_sha256: claim.content_sha256 };
}

// ── The receipt (V6) ────────────────────────────────────────────────────────────────────────────────────────────────
const L = (v) => (v === "RECHECK" ? "R" : v === "KEEP" ? "K" : "-");
const STATUS = { excluded_we_cl14: "X14", excluded_we_cl15: "X15", unscored_not_previously_supported: "U" };
const cell = (r) => `${r.claim_id} ${L(r.tool_label)}/${L(r.key_label)}/${L(r.baseline_label)}${r.status === "scored" ? "" : ` ${STATUS[r.status]}`}`;
/** Every row, disagreements first, in at most `room` items of 1000 characters. Rows that do not fit are counted beside
 *  the sha256 of the file that holds them all. */
export function packRows(rows, room, resultSha) {
  const off = (r) => r.status === "scored" && r.outcome !== "exact_match";
  const lines = [...rows.filter(off).map((r) => ({ head: `${r.outcome === "missed_recheck" ? "MISSED" : "FALSE"} RECHECK ${r.case_id}: `, text: cell(r) })), ...rows.filter((r) => !off(r)).map((r) => ({ head: `${r.case_id}: `, text: cell(r) }))];
  const items = [], TAIL = 150;
  let left = lines.length, head = null;
  for (const l of lines) {
    const last = items.length - 1, joined = head === l.head ? `, ${l.text}` : ` | ${l.head}${l.text}`;
    if (last >= 0 && items[last].length + joined.length <= 1000 - TAIL) items[last] += joined;
    else { if (items.length === room || `Rows: ${l.head}${l.text}`.length > 1000 - TAIL) break; items.push(`Rows: ${l.head}${l.text}`); }
    head = l.head; left--;
  }
  if (left) { const tail = `${left} more row(s) not shown; every row is in the result file, sha256 ${resultSha}`; if (items.length) items[items.length - 1] += ` | ${tail}`; else items.push(tail); }
  return items;
}

/** The run → a sealed receipt for record-receipt. */
export function weReceipt({ record, id, executedAt, ...input }) {
  const c = checkWeRun(input), subject = checkWeRecord(c, record);
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(isUtc(executedAt), "BAD_TIME", "executedAt must be ISO-8601 UTC");
  const T = c.result.timing, D = c.values.deadlines, n = c.counts, m = c.metrics, P = c.pins, H = c.hashes, V = c.values;
  need(t(executedAt) >= t(T.executed_at), "BAD_TIME", "the receipt cannot be earlier than the run");
  need(t(executedAt) <= t(D.m2_final_review_deadline), "LATE", `the receipt would be made ${executedAt}, after the final review deadline ${D.m2_final_review_deadline}: the registered text closes the problem then`);
  const bar = (ok) => (ok ? "met" : "MISSED");
  const cmp = m.baseline_comparison;
  const scope_note = `${c.testOnly ? "[TEST-ONLY, not study evidence] " : ""}Withdrawn evidence (${WE_PROBLEM_ID}) milestone 2 answer: ${c.answer} (the frozen instrument's ${c.result.verdict}, attempt ${c.attempt}). ${n.total_target_pairs} target pairs in ${n.total_cases} cases: ${n.scored_pairs} scored, ${n.excluded_pairs} excluded, ${n.unscored_not_previously_supported} not previously supported. Of the scored: ${n.exact_matches} exact, ${n.missed_rechecks} missed RECHECK, ${n.false_rechecks} false RECHECK. Pass means every bar frozen at milestone 1 is met; fail means at least one is missed. Either answers the question for these frozen cases only; KEEP is not a truth verdict. Freeze ${short(P.freeze_commit)}, act ${P.m1_act_event_id}; result file ${short(H.result_file_sha256)}, table ${short(c.result.table_sha256)}.`;
  const limitations = [
    ...(c.testOnly ? ["TEST-ONLY: built from TEST-ONLY files for a rehearsal on a local engine; never record it on the live engine."] : []),
    "Checks files, not the world: it shows this result follows from the frozen cases, manifest, key, values and instrument. It does not show the key or the manifest is right, that either author was blind, or that the run time, which the operator types in, is true. The independent accepting rerun milestone 2 needs is a review on this claim, not this receipt.",
    `Bars: missed RECHECK ${V.missed_recheck_bar.formula} ${m.missed_recheck_value}, at most ${V.missed_recheck_bar.max}: ${bar(m.missed_recheck_bar_met)}. False RECHECK ${V.false_recheck_bar.formula} ${m.false_recheck_value}, at most ${V.false_recheck_bar.max}: ${bar(m.false_recheck_bar_met)}. Coverage ${V.coverage_bar.formula} ${m.coverage_value}, at least ${V.coverage_bar.min}: ${bar(m.coverage_bar_met)}. All-citations baseline: ${n.baseline_exact_matches} exact, ${n.baseline_missed_rechecks} missed, ${n.baseline_false_rechecks} false; ${cmp.enabled ? `bar ${cmp.metric}, tool ${cmp.tool_value}, baseline ${cmp.baseline_value}, margin ${cmp.margin}, ${V.baseline_bar.strict ? "more than" : "at least"} ${V.baseline_bar.min_margin}: ${bar(cmp.passed)}` : "not a bar"}. Exclusion share ${m.exclusion_share}. Key labels on scored pairs: ${n.key_rechecks} RECHECK, ${n.key_keeps} KEEP.`,
    `Pins (sha256): instrument ${P.instrument_sha256}; cases ${P.cases_sha256}; manifest ${P.manifest_sha256}; key ${P.key_sha256}; values ${P.values_sha256}; sealing ${P.sealing_sha256}; rubric ${P.rubric_sha256}; freeze commit ${P.freeze_commit}.`,
    `Run files (sha256): result file ${H.result_file_sha256}; tool output ${H.tool_output_sha256}; per-pair table ${c.result.table_sha256}; result content ${c.result.result_sha256}. Both files came back byte for byte from the frozen instrument.`,
    `Times: act ${P.m1_act_at}; verifier registered ${record.verifier.registered_at}; run ${T.executed_at} (cutoff ${c.cutoff}); claim bound ${record.claim.claimed_at}; final review deadline ${D.m2_final_review_deadline}.${c.attempt === 1 ? "" : c.first ? ` First run: ${c.first.verdict} at ${c.first.executed_at}, result file ${c.first.sha256}.` : " First run: the operator states it left no result file."}`,
    "Row code: claim tool/key/baseline; R RECHECK, K KEEP, - no label; X14 excluded (WE-CL14), X15 excluded (WE-CL15), U not previously supported (WE-CL3).",
  ];
  limitations.push(...packRows(c.result.per_pair_table, 12 - limitations.length, H.result_file_sha256));
  need(c.testOnly || !/TEST-ONLY|DRY-RUN/i.test([scope_note, ...limitations].join(" ")), "TEST_ONLY", "a case or claim id spells TEST-ONLY or DRY-RUN; record-receipt would refuse this receipt");
  const body = { schema: "verifier-receipt/1.0", id, verifier_id: WITHDRAWN_EVIDENCE_VERIFIER.id, subject, result: c.answer, method: { ...WITHDRAWN_EVIDENCE_VERIFIER.method }, scope_note, limitations, executed_at: executedAt, cost: { usd: 0, model_tokens: 0 } };
  const errors = validateReceipt(body);
  need(!errors.length, "BAD_RECEIPT", errors.join("; "));
  const r = seal(body);
  need(isIntact(r), "BAD_RECEIPT", "sealing failed");
  return r;
}
