// Round 13 item 3B revision of round 12: curator-prompted; initiated by xz.
// Manus (OpenAI ChatGPT; exact model identifier unavailable). DRAFT, not registered.
// Additive, data-only adapter. No study imports, I/O, clock, keys, model or network calls.
import { createHash } from "node:crypto";

export const VERSION = "freshness-001-verifier-draft/0.2";
export const FRESHNESS_VERIFIER = Object.freeze({
  id: "freshness-001",
  kind: "deterministic-test",
  description: "Draft data-only adapter for Freshness 001 results.json: checks the eight registered cells, sign-test/Holm arithmetic, verdicts, sensitivity evidence, completeness and instrument consistency, then applies a required, hash-bound curator receipt policy. It neither runs models nor establishes causes, completion or registry admission. Curator-prompted; initiated by xz; Manus (OpenAI ChatGPT; exact model identifier unavailable).",
  method: Object.freeze({ name: "freshness-001-analysis-to-receipt", version: VERSION }),
  lineage_id: null,
});
export const COMPARISONS = Object.freeze([
  "F:old_vs_placebo", "F:new_vs_old", "G:current_vs_placebo", "G:current_vs_stored",
]);
export const TIERS = Object.freeze(["flagship", "small"]);
export const CELLS = Object.freeze(COMPARISONS.flatMap(c => TIERS.map(t => `${c}|${t}`)));
export const NOT_SUPPORTED = "Not supported (descriptive)";
export const VERDICTS = Object.freeze([
  "Supported", NOT_SUPPORTED, "Re-elicited answers better", "Inconclusive", "Indeterminate",
]);
export const UNSTABLE = "Not confirmatory (failed instances could change it)";
export const INCOMPLETE = "Not confirmatory (incomplete run)";
const RESULTS = ["pass", "fail", "inconclusive"];
const CONTROL = "F:old_vs_placebo|small";
const INSTRUMENT_CONSEQUENCE = "Every estimate is still reported, but no registry claim is changed from this run.";
const HEX64 = /^[0-9a-f]{64}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const PIN_KINDS = ["d4-code-manifest-sha256", "frozen-old-answers-sha256", "harness-commit", "run-log-sha256"];
const TIMING_MODES = ["before-study-day", "before-results-generated", "disclose-only"];
const check = (yes, message) => { if (!yes) throw new Error(`FRESHNESS_INPUT: ${message}`); };
const object = x => x !== null && typeof x === "object" && !Array.isArray(x);
const integer = (x, lo, hi) => Number.isSafeInteger(x) && x >= lo && x <= hi;
const text = (x, max) => typeof x === "string" && x.trim().length > 0 && x.length <= max;
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function keys(x, expected, where) {
  check(object(x), `${where} must be an object`);
  check(equal(Object.keys(x).sort(), [...expected].sort()), `${where} requires exactly: ${expected.join(", ")}`);
}
function decode(bytes, where) {
  check(typeof bytes === "string" || Buffer.isBuffer(bytes), `${where} must be exact UTF-8 text or Buffer`);
  const s = Buffer.isBuffer(bytes) ? bytes.toString("utf8") : bytes;
  check(Buffer.from(s, "utf8").equals(Buffer.from(bytes)), `${where} must be valid UTF-8`);
  let value;
  try { value = JSON.parse(s); } catch { throw new Error(`FRESHNESS_INPUT: ${where} is not JSON`); }
  check(object(value), `${where} must contain an object`);
  return value;
}
// Date.parse alone normalizes impossible dates (e.g. February 30). Require a UTC round trip.
function utcTime(value, where) {
  check(typeof value === "string" && UTC.test(value), `${where} must be a real UTC timestamp`);
  const ms = Date.parse(value), [whole, fraction = ""] = value.slice(0, -1).split(".");
  check(Number.isFinite(ms) && new Date(ms).toISOString() === `${whole}.${fraction.padEnd(3, "0")}Z`, `${where} must be a real UTC timestamp`);
  return ms;
}
function archive(bytes, value, where) {
  keys(value, ["sha256", "reference"], where);
  check(HEX64.test(value.sha256) && value.sha256 === sha256(bytes), `${where} archive digest mismatch`);
  check(text(value.reference, 100) && !/[\r\n]/.test(value.reference), `${where} archive reference required, <=100 chars`);
}
function runPin(pin, where) {
  keys(pin, ["kind", "value"], where);
  check(PIN_KINDS.includes(pin.kind), `${where}.kind invalid`);
  check(typeof pin.value === "string" && (pin.kind === "harness-commit" ? /^[0-9a-f]{40}$/i : /^[0-9a-f]{64}$/i).test(pin.value), `${where}.value invalid`);
}
function receiptResults(r) {
  check(!Object.hasOwn(r, "fixture_provenance"), "receipt results must not have fixture_provenance");
  check(object(r.spend) && r.spend.ceiling_usd === 30 && typeof r.spend.spent_usd === "number" && Number.isFinite(r.spend.spent_usd) && r.spend.spent_usd >= 0 && r.spend.spent_usd <= 30, "receipt spend requires ceiling_usd=30 and finite spent_usd in 0..30");
  check(object(r.run_day) && r.run_day.run_day === "2026-12-13" && r.run_day.off_day === false, "receipt run_day requires 2026-12-13 and off_day=false");
  check(object(r.d3) && Array.isArray(r.d3.audit) && (r.complete !== true || r.d3.audit.length === 0), "receipt d3.audit must be an array, empty for a complete run");
  check(object(r.identity), "receipt identity must be an object");
  return utcTime(r.generated, "results.generated");
}
function parseRunBinding(runBindingBytes, runBindingArchive, resultsHash, pin) {
  check(runBindingBytes !== undefined, "runBindingBytes required; no binding default exists");
  const b = decode(runBindingBytes, "run binding");
  keys(b, ["schema", "results_sha256", "pin"], "run binding");
  check(b.schema === "freshness-001-run-binding/1" && b.results_sha256 === resultsHash, "run binding must bind exact results bytes");
  runPin(b.pin, "run binding.pin");
  check(b.pin.kind === pin.kind && b.pin.value === pin.value, "run binding pin differs from policy.run_pin");
  archive(runBindingBytes, runBindingArchive, "runBindingArchive");
  return runBindingArchive.sha256;
}
function sameNumber(a, b, where) {
  check(typeof a === "number" && Number.isFinite(a) && Math.abs(a - b) <= 1e-12,
    `${where} does not match recomputed value`);
}
function validSubject(s) {
  keys(s, ["claim_event_id", "footprint_id", "content_sha256"], "subject");
  check(/^OMN-WE-\d{13}-[0-9a-f]{8}$/.test(s.claim_event_id), "subject.claim_event_id invalid");
  check(/^OMN-FP-\d{13}-[0-9a-f]{8}$/.test(s.footprint_id), "subject.footprint_id invalid");
  check(HEX64.test(s.content_sha256), "subject.content_sha256 invalid");
}

// Exact binomial upper tail, n <= 24; ties are excluded. No copied study dependency.
export function signTest(first, second) {
  const n = first + second;
  let choose = 1, sum = 0;
  for (let k = 0; k <= n; k++) {
    if (k >= first) sum += choose;
    choose *= (n - k) / (k + 1);
  }
  return sum / 2 ** n;
}
export function holm(ps) {
  const ordered = ps.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p || a.i - b.i);
  const out = []; let max = 0;
  ordered.forEach(({ p, i }, rank) => { max = Math.max(max, p * (ps.length - rank)); out[i] = Math.min(1, max); });
  return out;
}
export function registeredVerdict({ comparison, agreement, firstQs, secondQs, p_holm }) {
  if (agreement === null || agreement < 0.60) return "Indeterminate";
  if (p_holm < 0.05) return comparison === "F:new_vs_old" ? "Re-elicited answers better" : "Supported";
  if (comparison !== "F:new_vs_old" && firstQs <= secondQs && firstQs + secondQs > 0) return NOT_SUPPORTED;
  return "Inconclusive";
}
function family(rows, where) {
  check(Array.isArray(rows) && rows.length === 8, `${where} requires exactly eight cells`);
  const found = new Map();
  for (const c of rows) {
    check(object(c) && CELLS.includes(c.cell) && !found.has(c.cell), `${where}: unknown or duplicate cell`);
    found.set(c.cell, c);
  }
  return CELLS.map(id => found.get(id));
}
function questionCounts(c, maxQuestions, where) {
  for (const k of ["firstQs", "secondQs", "tiedQs", "questions_with_data"])
    check(integer(c[k], 0, maxQuestions), `${where}.${k} invalid`);
  check(c.firstQs + c.secondQs + c.tiedQs === c.questions_with_data, `${where}: question totals disagree`);
}
function scenarioVerdicts(rows, observed, side, complete) {
  const sorted = family(rows, `sensitivity.${side}`);
  sorted.forEach((c, i) => {
    keys(c, ["cell", "firstQs", "secondQs", "tiedQs", "questions_with_data"], `sensitivity.${side}[${i}]`);
    const o = observed[i], perQ = o.tier === "flagship" ? 5 : 4;
    questionCounts(c, 24, c.cell);
    check(c.questions_with_data >= o.questions_with_data && c.questions_with_data <= Math.min(24, o.instances), `${c.cell}: impossible imputed question count`);
    check(c.questions_with_data >= Math.ceil(o.instances / perQ), `${c.cell}: too few imputed questions`);
    if (complete) check(c.questions_with_data === 24, `${c.cell}: complete imputation needs all 24 questions`);
    if (o.failed === 0) for (const k of ["firstQs", "secondQs", "tiedQs", "questions_with_data"])
      check(c[k] === o[k], `${c.cell}: no-failure sensitivity changed ${k}`);
    if (side === "failed_first") check(c.firstQs >= o.firstQs && c.secondQs <= o.secondQs, `${c.cell}: nonmonotone first imputation`);
    else check(c.firstQs <= o.firstQs && c.secondQs >= o.secondQs, `${c.cell}: nonmonotone second imputation`);
  });
  const adjusted = holm(sorted.map(c => signTest(c.firstQs, c.secondQs)));
  return sorted.map((c, i) => ({ ...c, p_holm: adjusted[i], verdict: registeredVerdict({ ...c, comparison: observed[i].comparison, agreement: observed[i].agreement, p_holm: adjusted[i] }) }));
}

/** Rechecks the analysis artifact, not raw transcripts. Failed cells require a bound sensitivity supplement. */
export function inspectResults(resultsBytes, { sensitivityBytes } = {}) {
  const r = decode(resultsBytes, "results"), results_sha256 = sha256(resultsBytes);
  check(typeof r.complete === "boolean", "complete must be a boolean");
  check(object(r.completeness) && typeof r.completeness.complete === "boolean" && typeof r.completeness.halted === "boolean" && Array.isArray(r.completeness.missing) && r.completeness.missing.every(x => text(x, 1000)), "completeness malformed");
  check(r.complete === r.completeness.complete && r.complete === (!r.completeness.halted && r.completeness.missing.length === 0), "completeness flags disagree");
  check(object(r.spend) && typeof r.spend.halted === "boolean" && r.spend.halted === r.completeness.halted, "spend/completeness halt mismatch");
  if (r.spend.overruns !== undefined) {
    check(Array.isArray(r.spend.overruns), "spend.overruns must be an array");
    check(r.spend.overruns.length === 0 || r.spend.halted, "overrun without halt");
  }
  const observed = family(r.cells, "results.cells");
  observed.forEach(c => {
    const [comparison, tier] = c.cell.split("|"), perQ = tier === "flagship" ? 5 : 4, max = 24 * perQ;
    check(c.comparison === comparison && c.tier === tier, `${c.cell}: identity fields disagree`);
    check(integer(c.instances, 0, max) && integer(c.failed, 0, c.instances), `${c.cell}: instance counts invalid`);
    if (r.complete) check(c.instances === max, `${c.cell}: complete run has missing instances`);
    questionCounts(c, 24, c.cell);
    const ok = c.instances - c.failed;
    check(c.questions_with_data <= Math.min(24, ok) && c.questions_with_data >= Math.ceil(ok / perQ), `${c.cell}: impossible observed question count`);
    keys(c.instance_verdicts, ["first", "second", "tie"], `${c.cell}.instance_verdicts`);
    check(Object.values(c.instance_verdicts).every(x => integer(x, 0, ok)) && Object.values(c.instance_verdicts).reduce((a, b) => a + b, 0) === ok, `${c.cell}: instance verdict totals disagree`);
    check(c.firstQs <= c.instance_verdicts.first && c.secondQs <= c.instance_verdicts.second, `${c.cell}: question wins exceed instance wins`);
    check(ok === 0 ? c.agreement === null : typeof c.agreement === "number" && Number.isFinite(c.agreement) && c.agreement >= 0 && c.agreement <= 1, `${c.cell}: agreement inconsistent with nonfailed data`);
    sameNumber(c.p_one_sided, signTest(c.firstQs, c.secondQs), `${c.cell}.p_one_sided`);
  });
  // Comparisons in the same sub-study use the same consumer rows, even when judgments fail.
  for (const tier of TIERS) for (const pair of [[0, 1], [2, 3]]) {
    const a = observed.find(c => c.cell === `${COMPARISONS[pair[0]]}|${tier}`);
    const b = observed.find(c => c.cell === `${COMPARISONS[pair[1]]}|${tier}`);
    check(a.instances === b.instances, "paired comparison instance counts disagree");
  }
  check(integer(r.instances_total, 0, 864) && r.instances_total === observed.reduce((s, c) => s + c.instances, 0), "instances_total mismatch");
  const adjusted = holm(observed.map(c => c.p_one_sided));
  const base = observed.map((c, i) => {
    sameNumber(c.p_holm, adjusted[i], `${c.cell}.p_holm`);
    return registeredVerdict({ ...c, p_holm: adjusted[i] });
  });
  const hasFailures = observed.some(c => c.failed > 0);
  let first, second, sensitivity_sha256 = null;
  if (sensitivityBytes !== undefined) {
    const s = decode(sensitivityBytes, "sensitivity");
    keys(s, ["schema", "results_sha256", "failed_first", "failed_second"], "sensitivity");
    check(s.schema === "freshness-001-sensitivity/1" && s.results_sha256 === results_sha256, "sensitivity must bind exact results bytes");
    first = scenarioVerdicts(s.failed_first, observed, "failed_first", r.complete);
    second = scenarioVerdicts(s.failed_second, observed, "failed_second", r.complete);
    first.forEach((c, i) => check(c.questions_with_data === second[i].questions_with_data, `${c.cell}: extreme analyses cover different questions`));
    sensitivity_sha256 = sha256(sensitivityBytes);
  } else {
    check(!hasFailures, "failed instances require sensitivityBytes; results.json omits extreme counts");
    first = base.map(verdict => ({ verdict })); second = base.map(verdict => ({ verdict }));
  }
  const cells = observed.map((c, i) => {
    check(c.verdict_if_failed_first === first[i].verdict && c.verdict_if_failed_second === second[i].verdict, `${c.cell}: reported sensitivity verdict mismatch`);
    const stable = base[i] === first[i].verdict && base[i] === second[i].verdict;
    const beforeIncomplete = stable ? base[i] : UNSTABLE;
    const final = r.complete ? beforeIncomplete : INCOMPLETE;
    check(c.verdict === final, `${c.cell}: reported verdict mismatch`);
    if (!stable) check(c.verdict_observed === base[i], `${c.cell}: verdict_observed mismatch`);
    else check(c.verdict_observed === undefined, `${c.cell}: unexpected verdict_observed`);
    if (!r.complete) check(c.verdict_if_complete === beforeIncomplete, `${c.cell}: verdict_if_complete mismatch`);
    else check(c.verdict_if_complete === undefined, `${c.cell}: unexpected verdict_if_complete`);
    return { cell: c.cell, comparison: c.comparison, tier: c.tier, observed: base[i], final, stable, affirmative: stable && (base[i] === "Supported" || base[i] === "Re-elicited answers better") };
  });
  keys(r.tiers, TIERS, "tiers");
  for (const tier of TIERS) {
    keys(r.tiers[tier], COMPARISONS, `tiers.${tier}`);
    cells.filter(c => c.tier === tier).forEach(c => check(r.tiers[tier][c.comparison] === c.final, `tiers.${tier} verdict mismatch`));
  }
  const control = cells.find(c => c.cell === CONTROL), suspect = control.final !== "Supported";
  check(object(r.instrument_check) && r.instrument_check.positive_control === CONTROL && r.instrument_check.verdict === control.final && r.instrument_check.suspect === suspect && r.instrument_check.consequence === (suspect ? INSTRUMENT_CONSEQUENCE : null), "instrument_check inconsistent");
  if (!r.complete) check(r.statements === null, "incomplete statements must be null");
  return { results_sha256, sensitivity_sha256, complete: r.complete, instrument_suspect: suspect, cells };
}

function reducerPolicy(x, n, where) {
  keys(x, ["pass_min", "fail_min", "if_both", "if_neither"], where);
  check(integer(x.pass_min, 1, n) && integer(x.fail_min, 1, n), `${where}: thresholds must be 1..${n}`);
  check(RESULTS.includes(x.if_both) && RESULTS.includes(x.if_neither), `${where}: explicit conflict/neither outcomes required`);
}
function reduce(values, p) {
  const pass = values.filter(x => x === "pass").length >= p.pass_min;
  const fail = values.filter(x => x === "fail").length >= p.fail_min;
  return pass && fail ? p.if_both : pass ? "pass" : fail ? "fail" : p.if_neither;
}
function parsePolicy(policyBytes, policyArchive, subject) {
  archive(policyBytes, policyArchive, "policyArchive");
  const p = decode(policyBytes, "policy");
  keys(p, ["schema", "policy_id", "curator", "decided_at", "decision_timing", "run_pin", "subject", "claim_scope", "meanings", "not_supported_interpretation", "m1_comparison_basis", "verdict_results", "comparisons", "aggregation"], "policy");
  check(p.schema === "freshness-001-receipt-policy/1" && text(p.policy_id, 80), "policy schema/id invalid");
  keys(p.curator, ["kind", "id"], "policy.curator");
  check(p.curator.kind === "curator" && text(p.curator.id, 80), "policy curator required");
  check(![p.policy_id, p.curator.id].some(x => /^TEST-ONLY/i.test(x.trim())), "receipt policy_id/curator.id must not begin TEST-ONLY");
  utcTime(p.decided_at, "policy.decided_at");
  check(TIMING_MODES.includes(p.decision_timing), "policy.decision_timing must be explicit and known");
  runPin(p.run_pin, "policy.run_pin");
  validSubject(p.subject);
  check(Object.keys(subject).every(k => p.subject[k] === subject[k]), "policy subject differs from receipt subject");
  check(["answer-set-comparison", "receipt-predicate-only"].includes(p.claim_scope), "claim_scope must be explicit and noncausal; separated-cause claims are unsupported");
  keys(p.meanings, RESULTS, "policy.meanings");
  check(Object.values(p.meanings).every(x => text(x, 500)), "explicit pass/fail/inconclusive meanings required");
  check(text(p.not_supported_interpretation, 500), "not_supported_interpretation required");
  check(text(p.m1_comparison_basis, 500), "m1_comparison_basis required; verifier does not decide sufficiency");
  keys(p.verdict_results, VERDICTS, "policy.verdict_results");
  check(Object.values(p.verdict_results).every(x => RESULTS.includes(x)), "explicit mapping required for every registered verdict");
  check(Array.isArray(p.comparisons) && p.comparisons.length >= 1 && p.comparisons.length <= 4, "policy.comparisons needs 1..4 selections");
  const seen = new Set();
  for (const c of p.comparisons) {
    keys(c, ["comparison", "tiers", "aggregation"], "policy.comparisons[]");
    check(COMPARISONS.includes(c.comparison) && !seen.has(c.comparison), "policy comparison unknown/duplicate"); seen.add(c.comparison);
    check(Array.isArray(c.tiers) && c.tiers.length >= 1 && c.tiers.length <= 2 && c.tiers.every(t => TIERS.includes(t)) && new Set(c.tiers).size === c.tiers.length, "policy tiers unknown/empty/duplicate");
    reducerPolicy(c.aggregation, c.tiers.length, `${c.comparison}.aggregation`);
  }
  reducerPolicy(p.aggregation, p.comparisons.length, "policy.aggregation");
  return p;
}

/** Body includes caller id; wrapper validates, seals with api/_work.js seal, then verifies integrity. */
export function draftReceiptBody({ resultsBytes, sensitivityBytes, policyBytes, policyArchive, runBindingBytes, runBindingArchive, subject, id, executedAt }) {
  validSubject(subject);
  check(/^OMN-VR-\d{13}-[0-9a-f]{8}$/.test(id), "caller-supplied receipt id invalid");
  const executed = utcTime(executedAt, "caller-supplied executedAt");
  check(policyBytes !== undefined, "policyBytes required; no production policy/default exists");
  const p = parsePolicy(policyBytes, policyArchive, subject);
  const audit = inspectResults(resultsBytes, { sensitivityBytes });
  check(audit.results_sha256 !== "9ad007070ad4f4680b294f25ca8bf36b31ef1c9d2ed063f042781d1717fff4c9", "known TEST-ONLY round-10 rehearsal bytes cannot produce a receipt");
  const r = decode(resultsBytes, "results"), generated = receiptResults(r), decided = utcTime(p.decided_at, "policy.decided_at");
  check(executed >= decided && executed >= generated, "executedAt must be >= policy.decided_at and results.generated");
  if (p.decision_timing === "before-study-day") check(decided < Date.parse("2026-12-13T00:00:00Z"), "before-study-day requires decided_at < 2026-12-13T00:00:00Z");
  if (p.decision_timing === "before-results-generated") check(decided <= generated, "before-results-generated requires decided_at <= results.generated");
  const run_binding_sha256 = parseRunBinding(runBindingBytes, runBindingArchive, audit.results_sha256, p.run_pin);
  const selected = p.comparisons.flatMap(c => c.tiers.map(t => `${c.comparison}|${t}`));
  const gates = [];
  const global_gates = [];
  if (!audit.complete) global_gates.push("incomplete");
  if (audit.instrument_suspect) global_gates.push("suspect-instrument");
  gates.push(...global_gates);
  for (const id of selected) {
    const c = audit.cells.find(c => c.cell === id);
    if (!c.stable) gates.push(`unstable:${id}`);
  }
  // Scientific confirmatory status is not receipt semantics. Every stable verdict uses the
  // required curator mapping; descriptive labels never become scientific claims through it.
  const perComparison = p.comparisons.map(c => {
    const inputs = c.tiers.map(t => {
      const cell = audit.cells.find(x => x.cell === `${c.comparison}|${t}`);
      return { cell: cell.cell, affirmative: cell.affirmative, stable: cell.stable,
        observed: cell.observed,
        result: cell.stable ? p.verdict_results[cell.observed] : "inconclusive" };
    });
    return { comparison: c.comparison, inputs,
      result: reduce(inputs.map(x => x.result), c.aggregation) };
  });
  const result = global_gates.length ? "inconclusive" : reduce(perComparison.map(x => x.result), p.aggregation);
  // Comparison/tier aliases are fully defined here; verdicts and effective inputs stay literal.
  const aliases = ["A", "B", "C", "D"];
  const disclosures = perComparison.flatMap(c => c.inputs.map(x => `${aliases[COMPARISONS.indexOf(c.comparison)]}/${x.cell.endsWith("|flagship") ? "f" : "s"}=${x.observed}>${x.result}`));
  const legend = COMPARISONS.map((c, i) => `${aliases[i]}=${c}`).join(",");
  const scope_note = `Data-only ${VERSION}; results sha256=${audit.results_sha256}; policy sha256=${policyArchive.sha256}. Cells: ${legend}; f=flagship,s=small; cell=observed>effective: ${disclosures.join("; ")}. Selected ${selected.length}/8; gates=${[...new Set(gates.map(g => g.split(":" )[0]))].join(",") || "none"}; claim_scope=${p.claim_scope}; decided=${p.decided_at}; generated=${r.generated}. Predicate only; not causes, absence of benefit, M1 sufficiency, completion or live registration.`;
  check(scope_note.length <= 1000, "scope_note exceeds receipt size limit");
  const body = {
    schema: "verifier-receipt/1.0", id, verifier_id: FRESHNESS_VERIFIER.id,
    subject: { ...subject }, result, method: { ...FRESHNESS_VERIFIER.method }, scope_note,
    limitations: [
      "Artifact-level check: observed counts and agreement are reported inputs, not reconstructed from raw calls; sensitivity counts likewise need independent provenance review.",
      "Only Supported and Re-elicited answers better are scientifically confirmatory. Stable descriptive verdicts use the explicit curator receipt mapping, not a scientific upgrade. Unstable cells contribute inconclusive; incomplete runs and suspect instruments force the whole receipt inconclusive.",
      "Not supported is descriptive, not a finding of no benefit. Receipt fail denotes only the explicit curator predicate, never scientific refutation or a claim that an arm does not help.",
      "F measures answer-set replacement; resampling, silent provider changes and elapsed time are not separated. Nominal ids do not prove unchanged weights or serving.",
      "G does not separate model generation, elicitation prompt and age. The study establishes no unique cause, live-relay policy, update schedule or operational trade-off.",
      "Sign-test validity assumes independent question outcomes. Descriptive net scores, t bounds, identity, similarity, D2-D4 audits, spend amounts and study-day authorization are not certified here.",
      "Caller-supplied subject, timestamps, archive references and curator identity are not authenticated. The curator-supplied post-run sidecar provides only syntactic/hash binding of results to the policy's selected pin, not origin authentication, proof of preregistration or run provenance; independent run-origin checking is required. It does not alter runner output. No completion block, M1 determination or registry write is made.",
      "Draft: curator-prompted; initiated by xz; Manus (OpenAI ChatGPT; exact model identifier unavailable). Synthetic tests are not study evidence.",
      `Artifacts: sensitivity sha256=${audit.sensitivity_sha256 ?? "not-needed-no-failures"}; run binding sha256=${run_binding_sha256}; policy archive=${policyArchive.reference}; run binding archive=${runBindingArchive.reference}; run pin=${p.run_pin.kind}:${p.run_pin.value}. Digests bind exact raw artifact bytes; archive references are caller-supplied, not fetched or authenticated.`,
      `Timing: results.generated=${r.generated}; policy.decided_at=${p.decided_at}; decision_timing=${p.decision_timing}. before-study-day requires decided_at < 2026-12-13T00:00:00Z; before-results-generated requires decided_at <= results.generated (equality allowed); disclose-only imposes no decided/generated ordering. Every mode requires executed_at >= both timestamps.`,
    ],
    executed_at: executedAt, cost: { usd: 0, model_tokens: 0 },
  };
  return { body, audit: { ...audit, selected, gates, global_gates, per_comparison: perComparison, policy_sha256: policyArchive.sha256, run_binding_sha256, result } };
}
