// Withdrawn evidence, milestone 2 (OMN-WORK-1797736672744-6bfc48fe): the crediting path (scripts/lib/we-crediting.mjs,
// `open-work-curator.mjs we-receipt`, scripts/lib/we-crediting-rehearsal.mjs). Claude Code (Anthropic), 23 Dec 2026,
// relay #41; curator-prompted; initiated by xz. $0, no network, no key.
// Every input is one of the instrument's own TEST-ONLY bundles, scored here by the frozen instrument. The "real-path"
// cases are SYNTHETIC: a bundle with its TEST-ONLY marks removed and its hashes recomputed, checked against a synthetic
// freeze passed as a parameter the command does not have. The real frozen package (m1/) is never read by this file.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-we-crediting.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as W from "../api/_work.js";
import { WE_FREEZE, WE_PIN_HASHES, WE_PROBLEM_ID, WE_INSTRUMENT_EXPECTED, WITHDRAWN_EVIDENCE_VERIFIER, checkWeRun, checkWeRecord, packRows, weReceipt } from "./lib/we-crediting.mjs";
import { loadWeInstrument, WE_INSTRUMENT_FILE, WE_SUPPORT_FILES } from "./lib/we-instrument.mjs";
import { RUN_VERIFIERS, isTestOnlyReceipt, receiptEventKind } from "./lib/run-crediting.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v);
const out = (o) => Buffer.from(JSON.stringify(o, null, 2) + "\n");
const J = (b) => JSON.parse(b);
const FIX = "research/open-work/withdrawn-evidence/fixtures/test-only";
const instrument = await loadWeInstrument(".", WE_INSTRUMENT_EXPECTED);
const ACT = { event_id: "OMN-WE-1797330600000-0a0a0a0a", at: "2026-12-15T10:30:00.000Z" };
const RAN = "2026-12-15T11:00:00.000Z", MADE = "2026-12-15T13:00:00.000Z";

function score(five, { executedAt = RAN, testOnly = true, tool = true } = {}) {
  const { casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes } = five;
  let toolOutputBytes = Buffer.alloc(0);
  try { toolOutputBytes = out(instrument.runTool({ casesBytes, manifestBytes, valuesBytes, testOnly })); } catch (e) { if (e.name !== "Refusal") throw e; }
  return { ...five, toolOutputBytes, resultBytes: out(instrument.scoreRun({ casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes, toolOutputBytes: tool ? toolOutputBytes : null, executedAt, testOnly })) };
}
const five = (name) => Object.fromEntries(["cases", "manifest", "key", "values", "sealing"].map((k) => [`${k}Bytes`, readFileSync(path.join(FIX, name, `${k}.json`))]));
const pinsFor = (f, edit = {}, testOnly = true) => out({ schema: "we-crediting-pins/1", test_only: testOnly, freeze_commit: WE_FREEZE.freeze_commit, instrument_sha256: instrument.sha256, ...Object.fromEntries(["cases", "manifest", "key", "values", "sealing"].map((k) => [`${k}_sha256`, sha(f[`${k}Bytes`])])), rubric_sha256: J(f.casesBytes).rubric_sha256, m1_act_event_id: ACT.event_id, m1_act_at: ACT.at, ...edit });
const input = (f, extra = {}) => ({ ...f, pinsBytes: pinsFor(f), instrument, attempt: 1, allowTestOnly: true, ...extra });
const PASS = score(five("pass")), FAIL = score(five("fail")), INC = score(five("inconclusive"));
const record = (edit = {}) => ({
  act: { event_id: ACT.event_id, milestone: 0, occurred_at: ACT.at, evidence: WE_FREEZE.freeze_commit, ...edit.act },
  verifier: { id: WITHDRAWN_EVIDENCE_VERIFIER.id, method: { ...WITHDRAWN_EVIDENCE_VERIFIER.method }, registered_at: "2026-12-15T10:40:00.000Z", ...edit.verifier },
  claim: { claim_event_id: "OMN-WE-1797336000000-0b0b0b0b", footprint_id: "OMN-FP-1797335000000-0c0c0c0c", content_sha256: sha("run claim"), claimed_at: "2026-12-15T12:00:00.000Z", ...edit.claim },
});
const ID = "OMN-VR-1797339600000-0d0d0d0d";
const make = (i, r = record(), over = {}) => weReceipt({ ...i, record: r, id: ID, executedAt: MADE, ...over });
const refused = (code, fn, says = /./) => assert.throws(fn, (e) => { assert.equal(e.code, code, e.message); assert.match(e.message, says); return true; });
/** Edits the result coherently: table and content hashes are recomputed, so only the claimed check can catch it. */
const tamper = (f, edit) => { const r = J(f.resultBytes); edit(r); r.table_sha256 = sha(canon(r.per_pair_table)); const { result_sha256, ...rest } = r; r.result_sha256 = sha(canon(rest)); return { ...f, resultBytes: out(r) }; };
/** Edits an input file, re-pins everything and re-scores it with the frozen instrument. */
function rebuild(name, edits, opts) {
  const f = five(name), o = Object.fromEntries(Object.entries(f).map(([k, b]) => [k.replace("Bytes", ""), J(b)]));
  edits(o);
  const casesBytes = out(o.cases);
  o.manifest.cases_sha256 = o.key.cases_sha256 = sha(casesBytes);
  const manifestBytes = out(o.manifest), keyBytes = out(o.key);
  o.sealing.manifest_commit_sha256 = sha(manifestBytes); o.sealing.key_commit_sha256 = sha(keyBytes);
  return score({ casesBytes, manifestBytes, keyBytes, valuesBytes: out(o.values), sealingBytes: out(o.sealing) }, opts);
}
/** A synthetic real-path run: no TEST-ONLY mark or reference left, real benchmark and verifier names. */
function synthetic(name) {
  const f = rebuild(name, (o) => {
    for (const [k, d] of Object.entries(o)) {
      d.test_only = false;
      if (k !== "values") d.benchmark_id = "withdrawn-evidence-001";
      const walk = (n) => { if (!n || typeof n !== "object") return; for (const [q, v] of Object.entries(n)) { if (q === "ref") n[q] = String(v).replace(/^(TEST-|fixture:\/\/|https?:\/\/fixture\.test\.invalid)/i, "SYNTH-"); else if (/commit$/.test(q) && /^0{40}$/.test(v)) n[q] = "1".repeat(40); else walk(v); } };
      walk(d);
    }
    o.values.m2_crediting.verifier_id = "withdrawn-evidence-001";
  }, { testOnly: false });
  const pinsBytes = pinsFor(f, {}, false), p = J(pinsBytes);
  return { ...f, pinsBytes, instrument, attempt: 1, freeze: { ...WE_FREEZE, ...Object.fromEntries(["freeze_commit", ...WE_PIN_HASHES, "m1_act_event_id", "m1_act_at"].map((k) => [k, p[k]])) } };
}

test("[WE-0] the bundles score as named; the frozen instrument is the one loaded", () => {
  assert.deepEqual([PASS, FAIL, INC].map((f) => J(f.resultBytes).verdict), ["PASS", "FAIL", "INCONCLUSIVE"]);
  assert.equal(sha(readFileSync(WE_INSTRUMENT_FILE)), "49ac0974048774df732be2f28127ed15bdca3bdbaeff5205353edd419fe981dd");
});
test("[WE-1] PASS → pass, FAIL → fail; the receipt is valid, sealed, on the claim, TEST-ONLY by record-receipt's own check", () => {
  for (const [f, want] of [[PASS, "pass"], [FAIL, "fail"]]) {
    const r = make(input(f));
    assert.equal(r.result, want); assert.deepEqual(W.validateReceipt(r), []); assert.ok(W.isIntact(r)); assert.ok(isTestOnlyReceipt(r));
    const { claimed_at, ...subject } = record().claim; assert.deepEqual(r.subject, subject);
    assert.deepEqual(r.method, WITHDRAWN_EVIDENCE_VERIFIER.method); assert.equal(r.verifier_id, "withdrawn-evidence-001");
  }
});
test("[WE-INC] INCONCLUSIVE is refused with its code, before anything else is asked", () => {
  refused("INCONCLUSIVE", () => checkWeRun(input(INC)));
  refused("RESULT_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.inconclusive_reasons = [{ code: "PIN_MISMATCH", detail: "x" }]; }))));
});

// ── V1 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("[WE-V1] every pin differing from its file, or from the result, is refused", () => {
  for (const k of ["cases", "manifest", "key", "values", "sealing", "rubric"]) refused("PIN_MISMATCH", () => checkWeRun(input(PASS, { pinsBytes: pinsFor(PASS, { [`${k}_sha256`]: "a".repeat(64) }) })));
  // Pins and result agree; one file handed over is not the one they name.
  for (const k of ["cases", "manifest", "key", "values", "sealing"]) refused("PIN_MISMATCH", () => checkWeRun({ ...input(PASS), [`${k}Bytes`]: out({ ...J(PASS[`${k}Bytes`]), edited: true }) }), new RegExp(`the ${k} file is`));
  refused("INSTRUMENT_MISMATCH", () => checkWeRun(input(PASS, { pinsBytes: pinsFor(PASS, { instrument_sha256: "a".repeat(64) }) })));
  for (const k of [...WE_PIN_HASHES, "tool_output_sha256"]) refused("PIN_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.pins[k] = "b".repeat(64); }))));
  // Pins and result agree on another rubric; only the cases file still names the true one.
  refused("PIN_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.pins.rubric_sha256 = "a".repeat(64); }), { pinsBytes: pinsFor(PASS, { rubric_sha256: "a".repeat(64) }) })), /cases file names another rubric/);
});
test("[WE-V1b] a result scored without --tool-output is refused", () => refused("PIN_MISMATCH", () => checkWeRun(input(score(five("pass"), { tool: false })))));
test("[WE-V1c] an instrument, or a schema it reads, that is not the frozen one is refused, before it is imported", async () => {
  refused("INSTRUMENT_MISMATCH", () => checkWeRun(input(PASS, { instrument: { ...instrument, sha256: "c".repeat(64) } })));
  refused("INSTRUMENT_MISMATCH", () => checkWeRun(input(PASS, { instrument: { ...instrument, support: { ...instrument.support, [WE_SUPPORT_FILES[0]]: "c".repeat(64) } } })));
  const dir = mkdtempSync(path.join(tmpdir(), "we-inst-"));
  try {
    for (const p of [WE_INSTRUMENT_FILE, ...WE_SUPPORT_FILES]) { mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); cpSync(p, path.join(dir, p)); }
    assert.equal((await loadWeInstrument(dir, WE_INSTRUMENT_EXPECTED)).sha256, WE_FREEZE.instrument_sha256);
    for (const p of [WE_SUPPORT_FILES[3], WE_INSTRUMENT_FILE]) {
      writeFileSync(path.join(dir, p), Buffer.concat([Buffer.from(p.endsWith(".mjs") ? "globalThis.__weRan = true;\n" : " "), readFileSync(p)]));
      await assert.rejects(loadWeInstrument(dir, WE_INSTRUMENT_EXPECTED), { code: "INSTRUMENT_MISMATCH" });
      cpSync(p, path.join(dir, p));
    }
    assert.equal(globalThis.__weRan, undefined);
    await assert.rejects(loadWeInstrument(path.join(dir, "nowhere"), WE_INSTRUMENT_EXPECTED), { code: "INSTRUMENT_MISMATCH" });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("[WE-REAL] the real path: a synthetic run converts against its own freeze, and against milestone 1's real freeze is refused pin by pin", () => {
  for (const [name, want] of [["pass", "pass"], ["fail", "fail"]]) {
    const s = synthetic(name), r = make(s);
    assert.equal(r.result, want); assert.equal(isTestOnlyReceipt(r), false);
    refused("PIN_NOT_FROZEN", () => checkWeRun({ ...s, freeze: undefined }));
    for (const k of ["freeze_commit", ...WE_PIN_HASHES, "m1_act_event_id", "m1_act_at"]) refused("PIN_NOT_FROZEN", () => checkWeRun({ ...s, freeze: { ...s.freeze, [k]: "x" } }));
  }
});
test("[WE-REAL-b] the real path refuses another benchmark or another verifier in the values", () => {
  const s = synthetic("pass");
  const with_ = (k, edit) => { const d = J(s[`${k}Bytes`]); edit(d); const b = { ...s, [`${k}Bytes`]: out(d) }; b.freeze = { ...s.freeze, [`${k}_sha256`]: sha(b[`${k}Bytes`]) }; const p = J(s.pinsBytes); p[`${k}_sha256`] = b.freeze[`${k}_sha256`]; b.pinsBytes = out(p); return tamper(b, (r) => { r.pins[`${k}_sha256`] = p[`${k}_sha256`]; }); };
  refused("WRONG_BENCHMARK", () => checkWeRun(with_("values", (d) => { d.m2_crediting.verifier_id = "withdrawn-evidence-002"; })));
  refused("WRONG_BENCHMARK", () => checkWeRun(with_("sealing", (d) => { d.benchmark_id = "another"; })));
  refused("BAD_VALUES", () => checkWeRun(with_("values", (d) => { d.m2_crediting.fail_recording_mode = "advance_refuted"; })));
});

// ── V2, V3 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test("[WE-V2] a verdict, count, metric or row changed with every hash recomputed is caught", () => {
  refused("RESULT_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { r.verdict = "PASS"; }))));
  refused("RESULT_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.verdict = "FAIL"; }))));
  for (const k of ["exact_matches", "missed_rechecks", "false_rechecks", "key_keeps", "excluded_pairs", "baseline_false_rechecks", "scored_pairs"]) refused("RESULT_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { r.counts[k]++; }))));
  refused("RESULT_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { r.metrics.missed_recheck_bar_met = true; }))));
  refused("RESULT_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { r.metrics.baseline_comparison.margin = 9; }))));
  const row = (r, o) => r.per_pair_table.find((x) => x.outcome === o);
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { row(r, "missed_recheck").outcome = "exact_match"; }))));
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { const x = row(r, "missed_recheck"); x.key_label = "KEEP"; x.outcome = "exact_match"; }))));
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { const x = row(r, "missed_recheck"); x.tool_label = "RECHECK"; x.outcome = "exact_match"; }))));
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { row(r, "missed_recheck").key_label = "KEEP"; }))), /the key file says RECHECK/);
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { row(r, "missed_recheck").tool_label = "RECHECK"; }))), /the tool output says KEEP/);
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(FAIL, (r) => { row(r, "excluded").baseline_label = "KEEP"; }))));
});
test("[WE-V2b] what this module cannot recompute alone (a detail, a case count, a status) is caught by the instrument's re-run", () => {
  refused("RESCORE_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.per_pair_table[0].detail = "edited"; }))));
  refused("RESCORE_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.counts.included_cases = 2; }))));
  refused("RESCORE_MISMATCH", () => checkWeRun(input({ ...PASS, resultBytes: Buffer.from(JSON.stringify(J(PASS.resultBytes))) })));
});
test("[WE-V2c] a tool output edited where the scorer does not look is caught by re-running the tool", () => {
  const o = J(PASS.toolOutputBytes); o.cases.find((c) => c.omitted_targets.length).omitted_targets = [];
  const toolOutputBytes = out(o);
  refused("RESCORE_MISMATCH", () => checkWeRun(input(tamper({ ...PASS, toolOutputBytes }, (r) => { r.pins.tool_output_sha256 = sha(toolOutputBytes); }))));
});
test("[WE-V2d] table_sha256 and result_sha256 are recomputed", () => {
  for (const k of ["table_sha256", "result_sha256"]) { const r = J(PASS.resultBytes); r[k] = "d".repeat(64); refused("HASH_MISMATCH", () => checkWeRun(input({ ...PASS, resultBytes: out(r) }))); }
  const { result_sha256, ...r } = J(PASS.resultBytes); r.table_sha256 = "d".repeat(64); r.result_sha256 = sha(canon(r)); // a wrong table hash under a right content hash
  refused("HASH_MISMATCH", () => checkWeRun(input({ ...PASS, resultBytes: out(r) })), /table_sha256/);
});
test("[WE-V2e] every bar formula the values schema allows is recomputed as the instrument computes it", () => {
  let n = 0;
  for (const mf of ["count", "rate_over_key_recheck", "rate_over_scored"]) for (const ff of ["count", "rate_over_key_keep", "rate_over_scored"]) for (const cf of ["scored_over_total_targets", "non_excluded_over_total_targets", "scored_over_non_excluded", "exact_match_over_scored"]) for (const bm of [null, "false_rechecks_count", "false_rechecks_rate_over_key_keep", "exact_matches_count", "exact_match_rate"]) for (const strict of bm ? [true, false] : [null]) {
    const f = rebuild("fail", ({ values: v }) => { v.missed_recheck_bar = { formula: mf, max: 0 }; v.false_recheck_bar = { formula: ff, max: 0 }; v.coverage_bar = { formula: cf, min: 0.1 }; v.baseline_bar = { enabled: bm !== null, metric: bm, min_margin: bm ? (bm.endsWith("count") ? 1 : 0.1) : null, strict }; });
    assert.equal(checkWeRun(input(f)).result.verdict, J(f.resultBytes).verdict); n++;
  }
  assert.equal(n, 324);
});
test("[WE-V3] a missing row, a repeated row and a row that is not a target of the frozen cases are refused", () => {
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.per_pair_table.pop(); }))));
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.per_pair_table.push(r.per_pair_table[0]); }))));
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.per_pair_table[0].claim_id = "r_a"; }))), /not a non-withdrawn target/);
});

// ── V4 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("[WE-V4] TEST-ONLY is refused on the real path, whichever file carries the mark, and never mixes", () => {
  refused("TEST_ONLY", () => checkWeRun(input(PASS, { allowTestOnly: false })));
  const s = synthetic("pass");
  for (const k of ["cases", "manifest", "key", "values", "sealing", "toolOutput", "pins"]) {
    const d = J(s[`${k}Bytes`]); d.test_only = true;
    for (const allowTestOnly of [false, true]) refused("TEST_ONLY", () => checkWeRun({ ...s, [`${k}Bytes`]: out(d), allowTestOnly }));
    delete d.test_only; refused(k === "pins" ? "BAD_PINS" : "BAD_INPUT", () => checkWeRun({ ...s, [`${k}Bytes`]: out(d) }));
  }
});

// ── V5 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("[WE-V5] act before run, run before its cutoff, receipt after the run and by the final review deadline", () => {
  const at = (m1_act_at) => input(PASS, { pinsBytes: pinsFor(PASS, { m1_act_at }) });
  refused("BAD_TIME", () => checkWeRun(at(RAN))); // not strictly before the run
  refused("BAD_TIME", () => checkWeRun(at("2026-12-15T10:12:00.000Z"))); // before the values were decided
  const revealed = rebuild("pass", (o) => { o.sealing.revealed_at = "2026-12-15T10:45:00.000Z"; });
  refused("BAD_TIME", () => checkWeRun(input(revealed))); // revealed after the act
  refused("LATE", () => checkWeRun(input(score(five("pass"), { executedAt: "2026-12-21T00:00:00.000Z" }))));
  refused("BAD_TIME", () => make(input(PASS), record(), { executedAt: "2026-12-15T10:59:00.000Z" }));
  refused("LATE", () => make(input(PASS), record(), { executedAt: "2026-12-25T00:00:00.000Z" }));
  refused("BAD_TIME", () => make(input(PASS), record(), { executedAt: "2026-02-30T00:00:00.000Z" }));
});
test("[WE-V5b] the public record: the pinned act, the verifier registered before the run, the claim bound after it", () => {
  const run = checkWeRun(input(PASS)), no = (code, edit) => refused(code, () => checkWeRecord(run, edit));
  assert.equal(checkWeRecord(run, record()).content_sha256, sha("run claim"));
  no("ACT_NOT_PUBLIC", { ...record(), act: undefined }); no("ACT_NOT_PUBLIC", record({ act: { milestone: 1 } })); no("ACT_NOT_PUBLIC", record({ act: { event_id: "OMN-WE-1797330600001-0a0a0a0a" } }));
  no("ACT_MISMATCH", record({ act: { occurred_at: "2026-12-15T10:31:00.000Z" } })); no("ACT_MISMATCH", record({ act: { evidence: "f".repeat(40) } }));
  no("VERIFIER_NOT_REGISTERED", { ...record(), verifier: undefined }); no("VERIFIER_NOT_REGISTERED", record({ verifier: { method: { name: "x", version: "y" } } }));
  no("VERIFIER_LATE", record({ verifier: { registered_at: RAN } }));
  no("BAD_SUBJECT", { ...record(), claim: undefined }); no("BAD_SUBJECT", record({ claim: { claimed_at: "2026-12-15T10:59:59.000Z" } }));
  no("BAD_SUBJECT", record({ claim: { content_sha256: run.hashes.result_file_sha256 } })); no("BAD_SUBJECT", record({ claim: { content_sha256: run.pins.instrument_sha256 } }));
});
test("[WE-RERUN] attempt 2: its own cutoff, unchanged pins, the first run named or stated absent", () => {
  const late = score(five("pass"), { executedAt: "2026-12-21T00:00:00.000Z" });
  const ok = input(late, { attempt: 2, firstResultBytes: score(five("pass"), { tool: false }).resultBytes });
  const over = { executedAt: "2026-12-21T01:00:00.000Z" }, rec = record({ claim: { claimed_at: "2026-12-21T00:30:00.000Z" } });
  assert.match(make(ok, rec, over).limitations.join(" "), /First run: PASS at 2026-12-15T11:00:00\.000Z, result file [0-9a-f]{64}/);
  assert.match(make(input(late, { attempt: 2, noFirstResult: true }), rec, over).limitations.join(" "), /left no result file/);
  refused("BAD_ATTEMPT", () => checkWeRun(input(late, { attempt: 2 })));
  refused("BAD_ATTEMPT", () => checkWeRun({ ...ok, noFirstResult: true }));
  refused("BAD_ATTEMPT", () => checkWeRun(input(PASS, { firstResultBytes: PASS.resultBytes })));
  refused("BAD_ATTEMPT", () => checkWeRun(input(PASS, { noFirstResult: true })));
  for (const attempt of [undefined, 0, 3, "1"]) refused("BAD_ATTEMPT", () => checkWeRun(input(PASS, { attempt, noFirstResult: true })), /it has no default/);
  refused("BAD_FIRST_RESULT", () => checkWeRun({ ...ok, firstResultBytes: FAIL.resultBytes })); // another key
  refused("BAD_FIRST_RESULT", () => checkWeRun({ ...ok, firstResultBytes: late.resultBytes })); // not earlier
  refused("LATE", () => checkWeRun(input(score(five("pass"), { executedAt: "2026-12-23T00:00:00.000Z" }), { attempt: 2, noFirstResult: true })));
  // An INCONCLUSIVE first run on the same pins (its tool output was empty, so its shell carries no rubric pin).
  const p = five("pass"), shell = out(instrument.scoreRun({ ...p, toolOutputBytes: Buffer.alloc(0), executedAt: RAN, testOnly: true }));
  assert.equal(checkWeRun({ ...ok, firstResultBytes: shell }).first.verdict, "INCONCLUSIVE");
});

// ── V6 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("[WE-V6] every row is in the receipt, disagreements first; the full file hashes are named", () => {
  const r = make(input(FAIL)), text = r.limitations.join("\n"), table = J(FAIL.resultBytes).per_pair_table;
  for (const x of table) assert.ok(text.includes(`${x.claim_id} `), x.claim_id);
  assert.match(text, /Rows: MISSED RECHECK test-case-independent: t_ind K\/R\/R/); assert.match(text, /t_ex -\/K\/- X14/); assert.match(text, /t_u -\/K\/- U/);
  for (const b of [FAIL.resultBytes, FAIL.toolOutputBytes, FAIL.casesBytes, FAIL.keyBytes, FAIL.manifestBytes, FAIL.valuesBytes, FAIL.sealingBytes]) assert.ok(text.includes(sha(b)));
});
test("[WE-V6b] 54 rows with ids as long as the frozen package's (48 and 46 characters) fit; rows that do not fit are counted with the file's hash", () => {
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ case_id: `c${Math.floor(i / 5)}`.padEnd(48, "x"), claim_id: `t${i}`.padEnd(46, "y"), status: "scored", tool_label: "KEEP", key_label: i % 7 ? "KEEP" : "RECHECK", baseline_label: "KEEP", outcome: i % 7 ? "exact_match" : "missed_recheck" }));
  const all = packRows(rows(54), 6, "e".repeat(64));
  assert.ok(all.length <= 6 && all.every((x) => x.length <= 1000)); assert.equal((all.join().match(/t\d+y+ K\//g) || []).length, 54); assert.doesNotMatch(all.join(), /not shown/);
  const cut = packRows(rows(400), 5, "e".repeat(64)), shown = (cut.join().match(/t\d+y+ K\//g) || []).length;
  assert.equal(cut.length, 5); assert.ok(cut.every((x) => x.length <= 1000)); assert.match(cut.at(-1), new RegExp(`${400 - shown} more row\\(s\\) not shown.*${"e".repeat(64)}$`));
});

// ── V7, V8 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test("[WE-V7] every input and every pin is required", () => {
  for (const k of ["result", "toolOutput", "cases", "manifest", "key", "values", "sealing", "pins"]) refused("MISSING_INPUT", () => checkWeRun(input(PASS, { [`${k}Bytes`]: undefined })));
  refused("INSTRUMENT_MISMATCH", () => checkWeRun(input(PASS, { instrument: undefined })));
  for (const k of Object.keys(J(pinsFor(PASS)))) { const p = J(pinsFor(PASS)); delete p[k]; refused("BAD_PINS", () => checkWeRun(input(PASS, { pinsBytes: out(p) }))); refused("BAD_PINS", () => checkWeRun(input(PASS, { pinsBytes: out({ ...p, [k]: null }) }))); }
  refused("BAD_PINS", () => checkWeRun(input(PASS, { pinsBytes: pinsFor(PASS, { extra: 1 }) })));
});
test("[WE-V8] a duplicate key at any depth, trailing content, bad UTF-8 and unknown keys are refused in every file", () => {
  const i = input(PASS);
  for (const k of ["result", "toolOutput", "cases", "manifest", "key", "values", "sealing", "pins"]) {
    const b = i[`${k}Bytes`], s = b.toString();
    refused("DUPLICATE_KEY", () => checkWeRun({ ...i, [`${k}Bytes`]: Buffer.from(s.replace("{", '{"test_only": true,')) }));
    refused("BAD_JSON", () => checkWeRun({ ...i, [`${k}Bytes`]: Buffer.concat([b, Buffer.from("{}")]) }));
    refused("BAD_JSON", () => checkWeRun({ ...i, [`${k}Bytes`]: Buffer.concat([b, Buffer.from([0xff])]) }));
  }
  refused("DUPLICATE_KEY", () => checkWeRun({ ...i, resultBytes: Buffer.from(PASS.resultBytes.toString().replace('"exact_matches":', '"exact_matches": 9, "exact_matches":')) }));
  refused("BAD_RESULT", () => checkWeRun(input(tamper(PASS, (r) => { r.note = "x"; }))));
  refused("ROW_MISMATCH", () => checkWeRun(input(tamper(PASS, (r) => { r.per_pair_table[0].note = "x"; }))));
  for (const id of ["", "OMN-VR-1"]) refused("BAD_ID", () => make(input(PASS), record(), { id }));
});

// ── The curator tool and the rehearsal ──────────────────────────────────────────────────────────────────────────────
const run = (...a) => spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", ...a], { encoding: "utf8" });
const cli = (...a) => run("scripts/open-work-curator.mjs", ...a);
test("[WE-KIND] record-receipt's event: a withdrawn-evidence fail is advance_tested (WE-CL7); every other verifier's is unchanged", () => {
  assert.equal(RUN_VERIFIERS["withdrawn-evidence-001"], WITHDRAWN_EVIDENCE_VERIFIER);
  for (const id of [...Object.keys(RUN_VERIFIERS), "crux-reask", "freshness-001"]) {
    assert.equal(receiptEventKind({ verifier_id: id, result: "fail" }), id === "withdrawn-evidence-001" ? "advance_tested" : "advance_refuted");
    for (const result of ["pass", "inconclusive", "error"]) assert.equal(receiptEventKind({ verifier_id: id, result }), "advance_tested");
  }
});
test("[WE-CLI] register-verifier dry-runs; we-receipt refuses a missing option, TEST-ONLY, another problem and a pin that is not frozen, before the record is read", () => {
  const d = cli("register-verifier", "withdrawn-evidence-001");
  assert.equal(d.status, 0, d.stderr); assert.match(d.stdout, /DRY RUN/);
  assert.deepEqual(J(d.stdout.slice(d.stdout.indexOf("{"))), J(JSON.stringify(WITHDRAWN_EVIDENCE_VERIFIER)));
  const dir = mkdtempSync(path.join(tmpdir(), "we-cli-"));
  try {
    const put = (n, b) => { const p = path.join(dir, `${n}.json`); writeFileSync(p, b); return p; };
    const args = (f, pins, pid = WE_PROBLEM_ID) => ["we-receipt", pid, "OMN-WE-1797336000000-0b0b0b0b", put("result", f.resultBytes), "--tool-output", put("tool", f.toolOutputBytes), ...["cases", "manifest", "key", "values", "sealing"].flatMap((k) => [`--${k}`, put(k, f[`${k}Bytes`])]), "--pins", put("pins", pins), "--instrument-root", ".", "--attempt", "1"];
    const says = (re, a) => { const r = cli(...a); assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, re); };
    const full = args(PASS, pinsFor(PASS));
    for (const o of ["--tool-output", "--cases", "--manifest", "--key", "--values", "--sealing", "--pins", "--instrument-root", "--attempt"]) { const j = full.indexOf(o); says(new RegExp(`MISSING_INPUT: ${o} `), [...full.slice(0, j), ...full.slice(j + 2)]); }
    says(/TEST_ONLY/, full);
    says(/WRONG_PROBLEM/, args(PASS, pinsFor(PASS), "OMN-WORK-1797365009042-d42872fd"));
    says(/INCONCLUSIVE/, [...args(INC, pinsFor(PASS)), "--allow-test-only"]);
    says(/not a public problem/, [...args(PASS, pinsFor(PASS)), "--allow-test-only"]); // every file check passed; the empty local store has no problem
    const s = synthetic("pass");
    says(/PIN_NOT_FROZEN/, args(s, s.pinsBytes)); // no switch hands the command another freeze
    says(/TEST_ONLY.*kept as a TEST-ONLY/, args(PASS, pinsFor(PASS)).map((x) => (x.endsWith("cases.json") ? `${FIX}/pass/cases.json` : x)));
    says(/BAD_ARGUMENT/, [...full, "--receipt-id", ID]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("[WE-CMP] rerun-compare: the reviewer's rerun matches only when it is also scored with --tool-output (WE-CL13)", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "we-cmp-"));
  try {
    const put = (n, b) => { const p = path.join(dir, `${n}.json`); writeFileSync(p, b); return p; };
    const cmp = (rerun) => spawnSync(process.execPath, [WE_INSTRUMENT_FILE, "rerun-compare", "--primary", put("a", PASS.resultBytes), "--rerun", put("b", rerun), "--test-only"], { encoding: "utf8" });
    const ok = cmp(score(five("pass"), { executedAt: "2026-12-15T12:30:00.000Z" }).resultBytes); assert.equal(ok.status, 0); assert.equal(J(ok.stdout).comparison, "MATCH");
    const no = cmp(score(five("pass"), { tool: false }).resultBytes); assert.equal(no.status, 1); assert.deepEqual(J(no.stdout).differences, ["pins"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("[WE-PINS] the prepared pins file is milestone 1's freeze, and nothing reads it by default", () => {
  const f = "research/open-work/withdrawn-evidence/crediting/pins-m1.json", { support, ...freeze } = WE_FREEZE;
  assert.deepEqual(J(readFileSync(f)), { schema: "we-crediting-pins/1", test_only: false, ...freeze });
  for (const s of ["scripts/open-work-curator.mjs", "scripts/lib/we-crediting.mjs"]) assert.ok(!readFileSync(s, "utf8").includes("pins-m1.json"));
});
test("[WE-RH] the rehearsal: PASS and FAIL meet milestone 2 in the run-day order; the trap and the refusals are as stated; two runs print the same bytes", () => {
  const go = () => run("scripts/local-engine.mjs", "--no-demo", "--withdrawn-evidence-rehearsal", "--exit-after-rehearsal");
  const a = go(), b = go();
  assert.equal(a.status, 0, a.stderr); assert.equal(a.stdout, b.stdout);
  for (const re of [/PASS, the order: review recorded; pass receipt recorded as advance_tested → .*milestone 2 met=true/, /FAIL, the order: review recorded; fail receipt recorded as advance_tested → .*milestone 2 met=true, run claim claimed/, /FAIL as advance_refuted, receipt first: .*claim-is-refuted\) → .*milestone 2 met=false/, /before the verifier is registered: we-receipt refused: VERIFIER_NOT_REGISTERED/, /INCONCLUSIVE: review recorded; we-receipt refused: INCONCLUSIVE → .*milestone 2 met=false/, /every step as expected/]) assert.match(a.stdout, re);
});
