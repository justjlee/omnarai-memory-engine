// Live-state rebuild, milestone 2 (OMN-WORK-1797365009042-d42872fd): the live-state-rebuild-001 verifier and its
// converter from the instrument's result file to a receipt (scripts/lib/lsr-crediting.mjs, `open-work-curator.mjs
// lsr-receipt`). Round 42 item 8A, Claude Duet (Anthropic, Claude), 16 Dec 2026; round 43 item 8A (17 Dec 2026)
// aligned it to the instrument at 47591e7 (run_id, the run ledger B1, NOTE-5). Curator-prompted; initiated by xz.
// $0, no network, no key. The demonstration files in scripts/fixtures/lsr-crediting/ are the instrument's own demos at
// 47591e7 (draft PR #323), rebuilt byte for byte by build-fixtures.mjs; ledger-chains/ holds two run-ledger chains the
// instrument's own runOnce wrote (capture-ledger-chains.mjs); all TEST-ONLY. The "real" files here are SYNTHETIC: a
// demo with its TEST-ONLY marks removed, a run_id and a run ledger in the instrument's record shape added, and its
// hashes recomputed, to test the non-TEST-ONLY path only.
// Round 43 (Dot's B1-B3, Claude chat's NOTE 2; Claude Code for xz): every result now needs its capture evidence
// (<case>.capture.TEST-ONLY.json, build-captures.mjs), a re-run its first run's own files (the predecessor), and the
// pins the curator's freeze time (frozen_at). The FAIL demos serve packets edited after the engine hashed them, so
// they are refused; resealed/ holds D2 and D14 re-run by the instrument with their packets re-sealed. The tests
// [R43-F1], [R43-F2], [R43-F4] are Dot's probes and [R43-N2] Claude chat's NOTE 2. Capture is optional: without it
// (the curator's option (a)) CL10 is bound by the sealed view hashes ([R43-F4], [R43-A]); with it ([R43-F4-capture])
// everything is recomputed from the captured reads.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-receipt.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import * as W from "../api/_work.js";
import { validateCompletion } from "../api/_work-completion.js";
import { LIVE_STATE_REBUILD_VERIFIER, LSR_PROBLEM_ID, canonicalJSON, checkLsrResult, lsrReceipt, lsrResultSha256 } from "./lib/lsr-crediting.mjs";
import { RUN_VERIFIERS, isTestOnlyReceipt } from "./lib/run-crediting.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const D = "scripts/fixtures/lsr-crediting/";
const INST = JSON.parse(readFileSync(path.join(D, "INSTRUMENT.TEST-ONLY.json"), "utf8"));
const NAMES = [...new Set(readdirSync(D).filter((f) => f.endsWith(".result.TEST-ONLY.json")).map((f) => f.replace(".result.TEST-ONLY.json", "")))].sort();
const dirOf = (name) => (name.endsWith("-resealed") ? path.join(D, "resealed") : D);
const demo = (name) => {
  const at = (k) => path.join(dirOf(name), `${name}.${k}.TEST-ONLY.json`);
  return { resultBytes: readFileSync(at("result")), derivedBytes: readFileSync(at("derived")), valuesBytes: readFileSync(at("values")), ...(existsSync(at("capture")) ? { captureBytes: readFileSync(at("capture")) } : {}) };
};
// frozen_at (B2): the curator's freeze; here, the moment the values say they were decided.
const pinsOf = (f) => ({ instrument_sha256: INST.instrument_sha256, values_sha256: JSON.parse(f.resultBytes).values_sha256, rule_engine_commit: INST.rule_engine_commit, frozen_at: JSON.parse(f.valuesBytes).decided_at });
const SUBJECT = { claim_event_id: "OMN-WE-1797455000000-0c1a1a00", footprint_id: "OMN-FP-1797455000000-0f0f0f00", content_sha256: sha("rehearsal claim") };
let ms = 1797455000000;
const AT = "2026-12-15T15:01:00.000Z";
const build = (f, extra = {}) => lsrReceipt({ ...f, pins: "pins" in extra ? extra.pins : pinsOf(f), subject: SUBJECT, id: W.mintReceiptId(++ms, randomBytes(4)), executedAt: AT, ...extra });
const refused = (f, code, extra) => assert.throws(() => build(f, extra), (e) => { assert.equal(e.code, code, e.message); if (process.env.LSR_SHOW) console.log(`# ${e.message.slice(0, 220)}`); return true; });
const B = (o) => Buffer.from(canonicalJSON(o) + "\n");

// A run ledger in the instrument's record shape (lsr-ledger/1 at 47591e7: runOnce's reservation, result record and
// registered-run record, each sorted-keys JSON + "\n"), written for a SYNTHETIC result. An attempt-2 result gets the
// first run's records too (an INCONCLUSIVE whose result sha256 is the one the re-run names).
const RID = "lsr-run-00000000-0000-4000-8000-0000000000a1";
// `first` (round 43, B1): the synthetic first run (firstRun()); its records are written from its own files.
function synthLedger(r, valuesSha, first = null) {
  const t = Boolean(r.test_only), L = {};
  const put = (name, o) => { L[name] = B({ schema: "lsr-ledger/1", ...o }); };
  const p = first?.p;
  const firstStart = r.attempt === 2 ? (p ? p.started_at : `${r.first_snapshot_minute_utc.slice(0, 16)}:05.000Z`) : r.started_at;
  put("lsr-registered-run.json", { registered_run: true, run_id: r.run_id, test_only: t, reserved_at: firstStart });
  if (r.attempt === 2) {
    put(`${r.run_id}.attempt-1.json`, { run_id: r.run_id, attempt: 1, test_only: t, instrument_sha256: r.instrument_sha256, values_sha256: p ? first.vsha : r.rerun_of_values_sha256, snapshot_minute_utc: p ? p.snapshot_minute_utc : r.first_snapshot_minute_utc, rerun_bound: r.rerun_bound, rerun_deadline_utc: p ? p.rerun_deadline_utc : r.rerun_deadline_utc, derived_file: "first.derived.json", reserved_at: firstStart });
    put(`${r.run_id}.attempt-1.result.json`, { run_id: r.run_id, attempt: 1, test_only: t, result_sha256: p ? first.rsha : r.rerun_of_result_sha256, outcome: p ? p.outcome : "INCONCLUSIVE", derived_sha256: p ? p.derived_sha256 : "e".repeat(64), values_sha256: p ? first.vsha : r.rerun_of_values_sha256 });
  }
  put(`${r.run_id}.attempt-${r.attempt}.json`, { run_id: r.run_id, attempt: r.attempt, test_only: t, instrument_sha256: r.instrument_sha256, values_sha256: valuesSha, snapshot_minute_utc: r.snapshot_minute_utc, rerun_bound: r.rerun_bound, rerun_deadline_utc: r.rerun_deadline_utc, derived_file: "run.derived.json", reserved_at: r.started_at, ...(r.attempt === 2 ? { rerun_of_result_sha256: r.rerun_of_result_sha256 } : {}) });
  put(`${r.run_id}.attempt-${r.attempt}.result.json`, { run_id: r.run_id, attempt: r.attempt, test_only: t, result_sha256: lsrResultSha256(r), outcome: r.outcome, derived_sha256: r.derived_sha256, values_sha256: r.values_sha256 });
  return L;
}

/** A variant of a demo: edit the parsed result, derived and values objects; every hash that depends on an edited file is
 *  recomputed unless `keep` names it, so each test breaks exactly one thing. `real` removes every TEST-ONLY mark and
 *  gives the result a run_id and a run ledger that records it (SYNTHETIC: the non-TEST-ONLY path's test input, not a
 *  run). `ledger` edits that ledger ({file name: bytes}), or replaces it (null: none). `ledgerFrom` builds the ledger
 *  from the result as it was BEFORE `result` edited it (a result file changed after the ledger recorded it). */
// `capture` edits the capture file (it follows the result's run_id, attempt, minute and test_only first); `first` is the
// synthetic first run of an attempt-2 variant (firstRun()), handed over as its predecessor.
function variant(name, { result = (r) => r, derived = (d) => d, values = (v) => v, keep = [], real = false, ledger = (L) => L, ledgerFrom = "after", capture = (c) => c, first = null } = {}) {
  const f = demo(name);
  let v = JSON.parse(f.valuesBytes), d = JSON.parse(f.derivedBytes), r = JSON.parse(f.resultBytes);
  if (real) {
    delete v.test_only; delete v.note; d.test_only = false; r.test_only = false;
    for (const k of ["case", "expected", "as_expected", "engine_base", "note"]) delete r[k];
    v.frozen_engine_version = r.frozen_engine_version = "2026.12.15-synthetic";
    if (r.engine_version === "2026.12.15+test-only") r.engine_version = "2026.12.15-synthetic";
    r.run_id = RID;
  }
  v = values(v);
  const vs = sha(canonicalJSON(v));
  if (!keep.includes("values_sha256")) { d.values_sha256 = vs; r.values_sha256 = vs; }
  d = derived(d);
  const dBytes = B(d);
  if (!keep.includes("derived_sha256")) r.derived_sha256 = sha(dBytes);
  const before = r;
  r = result(r);
  let cap = f.captureBytes ? JSON.parse(f.captureBytes) : null;
  if (cap) { cap = { ...cap, run_id: r.run_id, attempt: r.attempt, snapshot_minute_utc: r.snapshot_minute_utc, test_only: Boolean(r.test_only) }; if (!cap.test_only) delete cap.note; }
  cap = capture(cap);
  const L = real && r.run_id ? ledger(synthLedger(ledgerFrom === "before" ? before : r, sha(canonicalJSON(v)), first)) : ledger(null);
  return { resultBytes: B(r), derivedBytes: dBytes, valuesBytes: B(v), ...(cap ? { captureBytes: B(cap) } : {}), ...(L ? { ledger: L } : {}), ...(first ? { predecessor: first.files } : {}) };
}
const real = (name, o = {}) => variant(name, { ...o, real: true });
// A SYNTHETIC first run of RID: the synthetic real D1 made INCONCLUSIVE (its one re-run open), for attempt-2 variants.
function firstRun() {
  const f = real("D1-match", { result: (r) => ({ ...r, outcome: "INCONCLUSIVE", failures: [{ problem: null, reason: "SYNTHETIC: a snapshot read answered 503" }], rerun: { remaining: 1, deadline_utc: r.rerun_deadline_utc, if_not_rerun_by_deadline: "CL12: milestones 2 and 3 close unmet by curator act (expiry)" } }) });
  const p = JSON.parse(f.resultBytes);
  return { files: { resultBytes: f.resultBytes, valuesBytes: f.valuesBytes }, p, rsha: lsrResultSha256(p), vsha: sha(canonicalJSON(JSON.parse(f.valuesBytes))) };
}
const FIRST = firstRun();

// ── The verifier (item 8A (a)) ────────────────────────────────────────────────────────────────────────────────────
test("[LSR-V] live-state-rebuild-001: data-only, US$0, in RUN_VERIFIERS, registrable by the engine, its code hash", () => {
  assert.equal(LIVE_STATE_REBUILD_VERIFIER.id, "live-state-rebuild-001");
  assert.equal(LIVE_STATE_REBUILD_VERIFIER.kind, "deterministic-test");
  assert.equal(LIVE_STATE_REBUILD_VERIFIER.runs_where, "data-only");
  assert.equal(LIVE_STATE_REBUILD_VERIFIER.cost_per_check_usd, 0);
  assert.equal(LIVE_STATE_REBUILD_VERIFIER.code.path, "scripts/lib/lsr-crediting.mjs");
  assert.equal(RUN_VERIFIERS["live-state-rebuild-001"], LIVE_STATE_REBUILD_VERIFIER);
  assert.ok(LIVE_STATE_REBUILD_VERIFIER.description.length <= 1000);
  assert.ok(!/TEST-ONLY|DRY-RUN/i.test(LIVE_STATE_REBUILD_VERIFIER.description), "a real receipt's verifier text never reads as TEST-ONLY");
  const rec = W.seal({ schema: W.VERIFIER_SCHEMA, id: LIVE_STATE_REBUILD_VERIFIER.id, kind: LIVE_STATE_REBUILD_VERIFIER.kind, description: LIVE_STATE_REBUILD_VERIFIER.description, method: LIVE_STATE_REBUILD_VERIFIER.method, lineage_id: null, registered_by: { kind: "curator", id: "xz" }, registered_at: AT });
  assert.deepEqual(W.validateVerifier(rec), []);
  console.log(`# code hash: scripts/lib/lsr-crediting.mjs sha256 ${sha(readFileSync("scripts/lib/lsr-crediting.mjs"))}`);
});

// ── Every demo through the converter (item 8A (b)) ────────────────────────────────────────────────────────────────
test("[LSR-1] the instrument's 18 demos: PASS → pass, every INCONCLUSIVE refused (CL1), FAIL → fail without capture (option (a)) but refused with its capture (B3: its served packet does not re-hash), its re-sealed copy → fail; the files are the demos at 47591e7", () => {
  assert.equal(NAMES.length, 18);
  assert.equal(INST.instrument_commit, "47591e79ef02c58f715e9be3af8e6690d01b9f93");
  assert.equal(INST.rule_engine_commit, "d23d6ef45d5473827fe687f7595bf64c6f97d01c");
  const seen = { PASS: 0, FAIL: 0, INCONCLUSIVE: 0 };
  for (const n of NAMES) {
    const f = demo(n), r = JSON.parse(f.resultBytes);
    assert.equal(r.instrument_sha256, INST.instrument_sha256, n);
    assert.equal(sha(canonicalJSON(JSON.parse(f.valuesBytes))), r.values_sha256, `${n}: values file is the one the run hashed`);
    assert.equal(r.expected, r.outcome, `${n}: the demo met its own expectation`);
    assert.equal(r.run_id, null, `${n}: a demo keeps no run ledger (B1), so its run_id is null`);
    seen[r.outcome]++;
    if (r.outcome === "INCONCLUSIVE") { refused(f, "INCONCLUSIVE", { allowTestOnly: true }); continue; }
    // B3: every FAIL demo edits its served packet after the engine hashed it, so the captured packet is not the one the
    // engine sealed and the converter refuses it. The re-sealed copies (below) are the FAIL answers.
    if (r.outcome === "FAIL") {
      refused(f, "CAPTURE_MISMATCH", { allowTestOnly: true });
      // Option (a), the default: without capture the FAIL demo converts as the instrument's result states it.
      const { captureBytes, ...bare } = f;  
      assert.equal(build(bare, { allowTestOnly: true }).result, "fail", n);
      continue;
    }
    const rc = build(f, { allowTestOnly: true });
    assert.equal(rc.result, r.outcome === "PASS" ? "pass" : "fail", n);
    assert.deepEqual(W.validateReceipt(rc), []);
    assert.ok(W.isIntact(rc));
    assert.equal(isTestOnlyReceipt(rc), true, `${n}: a demo's receipt is TEST-ONLY by record-receipt's own check`);
  }
  assert.deepEqual(seen, { PASS: 4, FAIL: 4, INCONCLUSIVE: 10 });
  for (const n of ["D2-one-field-differs-resealed", "D14-engine-changed-resealed"]) {
    const f = demo(n), r = JSON.parse(f.resultBytes);
    assert.equal(r.outcome, "FAIL", n);
    assert.equal(r.as_expected, true, n);
    const rc = build(f, { allowTestOnly: true });
    assert.equal(rc.result, "fail", n);
    assert.ok(W.isIntact(rc) && isTestOnlyReceipt(rc), n);
  }
});

// ── V4 TEST-ONLY ─────────────────────────────────────────────────────────────────────────────────────────────────
test("[LSR-V4] TEST-ONLY: refused without --allow-test-only by every mark; mixed marks refused even with it", () => {
  for (const n of ["D1-match", "D2-one-field-differs"]) refused(demo(n), "TEST_ONLY");
  // Each file alone carrying the mark is enough.
  refused(real("D1-match", { result: (r) => ({ ...r, test_only: true }) }), "TEST_ONLY");
  refused(real("D1-match", { derived: (d) => ({ ...d, test_only: true }) }), "TEST_ONLY");
  refused(real("D1-match", { values: (v) => ({ ...v, test_only: true }) }), "TEST_ONLY");
  refused(real("D1-match", { result: (r) => ({ ...r, test_only: true }) }), "TEST_ONLY", { allowTestOnly: true });
  // A demo-only key on a real result is refused.
  refused(real("D1-match", { result: (r) => ({ ...r, case: "D1" }) }), "BAD_RESULT");
  // The synthetic real file passes, and its receipt never reads as TEST-ONLY.
  const rc = build(real("D1-match"));
  assert.equal(rc.result, "pass");
  assert.equal(isTestOnlyReceipt(rc), false, JSON.stringify(rc));
  assert.ok(!/test-only|dry-run/i.test(JSON.stringify(rc)));
});

// ── V1 pins ──────────────────────────────────────────────────────────────────────────────────────────────────────
test("[LSR-V1] pins: a result whose instrument, values or rule-engine pin is not the frozen one is refused, in every file", () => {
  const f = real("D1-match"), p = pinsOf(f);
  for (const k of ["instrument_sha256", "values_sha256"]) refused(f, "PIN_MISMATCH", { pins: { ...p, [k]: "a".repeat(64) } });
  refused(f, "PIN_MISMATCH", { pins: { ...p, rule_engine_commit: "a".repeat(40) } });
  // The values file edited after the run (its own hash no longer the pin), the derived file's pins, the values' instrument.
  refused(real("D1-match", { values: (v) => ({ ...v, open_set_change: "x" }), keep: ["values_sha256"] }), "PIN_MISMATCH", { pins: p });
  refused(real("D1-match", { derived: (d) => ({ ...d, rule_engine_commit: "b".repeat(40) }) }), "PIN_MISMATCH", { pins: p });
  refused(real("D1-match", { derived: (d) => ({ ...d, instrument_sha256: "b".repeat(64) }) }), "PIN_MISMATCH", { pins: p });
  refused(real("D1-match", { values: (v) => ({ ...v, instrument_sha256: "b".repeat(64) }) }), "PIN_MISMATCH");
});
test("[LSR-V7] no defaults: every pin is required and checked for shape", () => {
  const f = real("D1-match"), p = pinsOf(f);
  for (const k of Object.keys(p)) { const q = { ...p }; delete q[k]; refused(f, "BAD_PINS", { pins: q }); }
  refused(f, "BAD_PINS", { pins: { ...p, instrument_sha256: p.instrument_sha256.toUpperCase() } });
  refused(f, "BAD_PINS", { pins: { ...p, rule_engine_commit: p.rule_engine_commit.slice(0, 12) } });
  refused(f, "BAD_PINS", { pins: null });
});

// ── V8 malformed and duplicate keys ──────────────────────────────────────────────────────────────────────────────
test("[LSR-V8] duplicate keys refused in each file (never last-wins); not-JSON and unknown keys refused", () => {
  const f = real("D1-match");
  const dup = (b, key) => Buffer.from(b.toString().replace(`{"${key}":`, `{"${key}":0,"${key}":`));
  refused({ ...f, resultBytes: dup(f.resultBytes, "attempt") }, "DUPLICATE_KEY");
  refused({ ...f, derivedBytes: dup(f.derivedBytes, "failures_before_seal") }, "DUPLICATE_KEY");
  refused({ ...f, valuesBytes: dup(f.valuesBytes, "decided_at") }, "DUPLICATE_KEY");
  refused({ ...f, resultBytes: Buffer.from("{} {}") }, "BAD_JSON", { pins: pinsOf(f) });
  refused({ ...f, resultBytes: Buffer.from("") }, "BAD_JSON", { pins: pinsOf(f) });
  refused({ ...f, derivedBytes: Buffer.from("[1,") }, "BAD_JSON");
  refused(real("D1-match", { result: (r) => ({ ...r, extra: 1 }) }), "BAD_RESULT");
  refused(real("D1-match", { derived: (d) => ({ ...d, extra: 1 }) }), "BAD_DERIVED");
  refused(real("D1-match", { values: (v) => ({ ...v, extra: 1 }) }), "BAD_VALUES");
  refused(real("D1-match", { result: (r) => ({ ...r, schema: "lsr-result/5" }) }), "BAD_RESULT");
  const noOutcome = real("D1-match", { result: (r) => { const x = { ...r }; delete x.outcome; return x; } });
  refused(noOutcome, "BAD_RESULT");
});

// ── V2 / V3 / V6: recomputed, never trusted ─────────────────────────────────────────────────────────────────────
test("[LSR-V3] the derived file must be the sealed one the result names (sha256) and match the result's problems", () => {
  const f = real("D1-match");
  refused({ ...f, derivedBytes: Buffer.from(f.derivedBytes.toString() + "\n") }, "DERIVED_MISMATCH");
  refused(real("D1-match", { result: (r) => ({ ...r, problems: r.problems.map((p, i) => (i ? p : { ...p, events: p.events + 1 })) }) }), "DERIVED_MISMATCH");
  refused(real("D1-match", { result: (r) => ({ ...r, sample: [...r.sample].reverse() }) }), "DERIVED_MISMATCH");
});
test("[LSR-V2] the outcome, each verdict and each derived value are recomputed; a result that disagrees is refused", () => {
  refused(real("D1-match", { result: (r) => ({ ...r, outcome: "FAIL" }) }), "RESULT_MISMATCH");
  refused(real("D2-one-field-differs", { result: (r) => ({ ...r, outcome: "PASS" }) }), "RESULT_MISMATCH");
  // A DIFFERS row relabelled EQUAL (and the outcome made PASS to match): the verdict is recomputed from its two values.
  refused(real("D2-one-field-differs", { result: (r) => ({ ...r, outcome: "PASS", rows: r.rows.map((x) => (x.verdict === "DIFFERS" ? { ...x, verdict: "EQUAL" } : x)) }) }), "RESULT_MISMATCH");
  // A row's live value changed with its EQUAL verdict kept.
  refused(real("D1-match", { result: (r) => ({ ...r, rows: r.rows.map((x, i) => (i ? x : { ...x, live: "1/4" })) }) }), "RESULT_MISMATCH");
  // A row's derived value that is not the sealed triple's (live changed too, so the verdict still reads EQUAL).
  refused(real("D1-match", { result: (r) => ({ ...r, rows: r.rows.map((x, i) => (i ? x : { ...x, derived: "3/4", live: "3/4" })) }) }), "RESULT_MISMATCH");
  // A row dropped, rows reordered, a failure listed under PASS, a failure before the seal.
  refused(real("D1-match", { result: (r) => ({ ...r, rows: r.rows.slice(1) }) }), "RESULT_MISMATCH");
  refused(real("D1-match", { result: (r) => ({ ...r, rows: [...r.rows].reverse() }) }), "RESULT_MISMATCH");
  refused(real("D1-match", { result: (r) => ({ ...r, failures: [{ problem: r.sample[0], reason: "x" }] }) }), "RESULT_MISMATCH");
  refused(real("D1-match", { derived: (d) => ({ ...d, failures_before_seal: [{ problem: d.sample[0], reason: "x" }] }) }), "RESULT_MISMATCH");
  // A live value taken from anywhere but the CL9-checked snapshot packet.
  refused(real("D1-match", { result: (r) => ({ ...r, rows: r.rows.map((x, i) => (i ? x : { ...x, live_source: "index row" })) }) }), "RESULT_MISMATCH");
});
test("[LSR-CL9/10] every sampled problem's snapshot and re-read checks must be the same state with the sealed event count", () => {
  refused(real("D1-match", { result: (r) => ({ ...r, snapshot_check: r.snapshot_check.map((c, i) => (i ? c : { ...c, same_state: false })) }) }), "RESULT_MISMATCH");
  refused(real("D1-match", { result: (r) => ({ ...r, events_reread_check: r.events_reread_check.slice(1) }) }), "RESULT_MISMATCH");
  refused(real("D1-match", { result: (r) => ({ ...r, snapshot_check: r.snapshot_check.map((c, i) => (i ? c : { ...c, snapshot_events: c.snapshot_events + 1 })) }) }), "RESULT_MISMATCH");
});
test("[LSR-CL3] engine change: D14's recorded disposition converts as fail; the flag is recomputed; refreeze makes FAIL INCONCLUSIVE", () => {
  const rc = build(real("D14-engine-changed-resealed"));
  assert.equal(rc.result, "fail");
  assert.match(rc.scope_note, /not the frozen/);
  refused(real("D14-engine-changed-resealed", { result: (r) => ({ ...r, engine_changed: false }) }), "RESULT_MISMATCH");
  refused(real("D14-engine-changed-resealed", { values: (v) => ({ ...v, engine_change_rule: "refreeze" }), result: (r) => ({ ...r, engine_change_disposition: "refreeze" }) }), "RESULT_MISMATCH");
  refused(real("D1-match", { result: (r) => ({ ...r, engine_change_disposition: "fail" }) }), "RESULT_MISMATCH");
});
test("[LSR-Q1] open-at-minute: D12 converts; an open set that changed under \"inconclusive\" is refused", () => {
  assert.equal(build(real("D12-open-at-minute")).result, "pass");
  refused(real("D12-open-at-minute", { values: (v) => ({ ...v, open_set_change: "inconclusive" }), result: (r) => ({ ...r, open_set_changed: true }) }), "RESULT_MISMATCH");
  refused(real("D1-match", { result: (r) => ({ ...r, open_set_changed: false }) }), "RESULT_MISMATCH");
});

// ── V5 time order and CL12 ───────────────────────────────────────────────────────────────────────────────────────
test("[LSR-V5] time order: values decided before the minute, started ≤ sealed ≤ read ≤ done inside the minute, receipt after", () => {
  refused(real("D1-match", { values: (v) => ({ ...v, decided_at: "2026-12-15T15:00:00.000Z" }) }), "BAD_TIME");
  refused(real("D1-match", { result: (r) => ({ ...r, sealed_at: "2026-12-15T15:00:06.000Z" }) }), "BAD_TIME");
  refused(real("D1-match", { result: (r) => ({ ...r, snapshot_done_at: "2026-12-15T15:01:00.000Z" }) }), "BAD_TIME");
  refused(real("D1-match", { result: (r) => ({ ...r, started_at: "2026-12-15 15:00:05" }) }), "BAD_TIME");
  refused(real("D1-match", { result: (r) => ({ ...r, started_at: "2026-12-15T14:59:59.000Z" }) }), "BAD_TIME");
  assert.equal(build(real("D1-match", { values: (v) => ({ ...v, minute_mode: "seal-then-wait" }), result: (r) => ({ ...r, minute_mode: "seal-then-wait", started_at: "2026-12-15T14:59:59.000Z", sealed_at: "2026-12-15T14:59:59.500Z" }) })).result, "pass");
  refused(real("D1-match", { values: (v) => ({ ...v, minute_mode: "seal-then-wait" }), result: (r) => ({ ...r, minute_mode: "seal-then-wait" }) }), "BAD_TIME");
  refused(real("D1-match"), "BAD_TIME", { executedAt: "2026-12-15T15:00:04.000Z" });
});
test("[LSR-CL12] attempts: only 1 or 2; the deadline is minute + days; a re-run inherits it, comes later and not past it", () => {
  refused(real("D1-match", { result: (r) => ({ ...r, attempt: 3 }) }), "RERUN");
  refused(real("D1-match", { result: (r) => ({ ...r, rerun_deadline_utc: "2026-12-18T15:00:00.000Z" }) }), "RERUN");
  const rerun = (minute, deadline = "2026-12-17T15:00:00.000Z") => real("D1-match", {
    values: (v) => ({ ...v, snapshot_minute_utc: minute, decided_at: `${minute.slice(0, 11)}14:00:00.000Z` }),
    result: (r) => { const t = `${minute.slice(0, 16)}:05.000Z`; return { ...r, snapshot_minute_utc: minute, attempt: 2, rerun_of_values_sha256: FIRST.vsha, rerun_of_result_sha256: FIRST.rsha, first_snapshot_minute_utc: "2026-12-15T15:00Z", rerun_deadline_utc: deadline, started_at: t, sealed_at: t, snapshot_read_at: t, snapshot_done_at: t }; },
    first: FIRST,
  });
  assert.equal(build(rerun("2026-12-16T15:00Z"), { executedAt: "2026-12-16T15:01:00.000Z" }).result, "pass");
  refused(rerun("2026-12-16T15:00Z", "2026-12-18T15:00:00.000Z"), "RERUN", { executedAt: "2026-12-16T15:01:00.000Z" });
  refused(rerun("2026-12-17T15:01Z"), "RERUN", { executedAt: "2026-12-17T15:02:00.000Z" });
  refused(rerun("2026-12-15T15:00Z"), "RERUN");
});

// ── B1: the run ledger (round 43 item 8A (a), (b)) ─────────────────────────────────────────────────────────────
const C = path.join(D, "ledger-chains");
const chainLedger = (chain) => Object.fromEntries(readdirSync(path.join(C, chain, "runs")).sort().map((f) => [f, readFileSync(path.join(C, chain, "runs", f))]));
const chain = (name, n, ledger = chainLedger(name)) => {
  const at = (f) => path.join(C, name, f), cap = at(`attempt-${n}.capture.TEST-ONLY.json`);
  return {
    resultBytes: readFileSync(at(`attempt-${n}.result.TEST-ONLY.json`)), derivedBytes: readFileSync(at(`attempt-${n}.derived.TEST-ONLY.json`)), valuesBytes: readFileSync(at(`values-${n}.TEST-ONLY.json`)),
    ...(existsSync(cap) ? { captureBytes: readFileSync(cap) } : {}), ...(ledger ? { ledger } : {}),
    // B1 (round 43): the re-run's predecessor, the first run's own result and values files.
    ...(n === 2 ? { predecessor: { resultBytes: readFileSync(at("attempt-1.result.TEST-ONLY.json")), valuesBytes: readFileSync(at("values-1.TEST-ONLY.json")) } } : {}),
  };
};
const relabel = (L, from, to) => Object.fromEntries(Object.entries(L).map(([k, b]) => [k.replace(from, to), Buffer.from(b.toString().replaceAll(from, to))]));
const edit = (L, name, fn) => ({ ...L, [name]: B(fn(JSON.parse(L[name]))) });

test("[LSR-B1] ledgers the instrument wrote at 47591e7: attempt 1 and the one re-run convert with their ledger; the receipt names run_id and every record", () => {
  const notes = JSON.parse(readFileSync(path.join(C, "CHAINS.TEST-ONLY.json"), "utf8"));
  assert.equal(notes.instrument_commit, "47591e79ef02c58f715e9be3af8e6690d01b9f93");
  assert.equal(notes.instrument_sha256, INST.instrument_sha256);
  for (const [name, n, records] of [["first-pass", 1, 3], ["rerun-pass", 2, 5]]) {
    const f = chain(name, n), r = JSON.parse(f.resultBytes);
    assert.match(r.run_id, /^lsr-run-[0-9a-f-]{36}$/);
    assert.equal(lsrResultSha256(r), JSON.parse(f.ledger[`${r.run_id}.attempt-${n}.result.json`]).result_sha256, "the converter's result sha256 is the one the instrument recorded");
    const c = checkLsrResult({ ...f, pins: pinsOf(f), allowTestOnly: true });
    assert.equal(c.outcome, "PASS");
    assert.equal(c.ledger.records.length, records);
    const rc = build(f, { allowTestOnly: true, executedAt: "2026-12-15T15:02:00.000Z" });
    const all = rc.limitations.join("\n");
    assert.match(all, new RegExp(`run_id ${r.run_id}`));
    for (const [file, b] of Object.entries(f.ledger)) assert.ok(all.includes(`${file} ${sha(b)}`), file);
  }
  refused(chain("rerun-pass", 1), "INCONCLUSIVE", { allowTestOnly: true });
  // A result with a run_id and no ledger; a demo (run_id null) handed a ledger: both refused, never ignored.
  refused(chain("first-pass", 1, null), "LEDGER", { allowTestOnly: true });
  refused({ ...demo("D1-match"), ledger: chainLedger("first-pass") }, "LEDGER", { allowTestOnly: true });
  // The synthetic real file converts with its ledger, and a TEST-ONLY ledger never vouches for a real result.
  assert.equal(build(real("D1-match")).result, "pass");
  refused(real("D1-match", { ledger: (L) => Object.fromEntries(Object.entries(L).map(([k, b]) => [k, B({ ...JSON.parse(b), test_only: true })])) }), "TEST_ONLY");
});
test("[LSR-B1-demo] a demo result (run_id null) is never credited on the real path, with or without a ledger", () => {
  refused(real("D1-match", { result: (r) => ({ ...r, run_id: null }) }), "NO_RUN_ID");
  refused(real("D2-one-field-differs", { result: (r) => ({ ...r, run_id: null }), ledger: () => chainLedger("first-pass") }), "NO_RUN_ID");
  refused(real("D1-match", { ledger: () => null }), "LEDGER");
  refused(real("D1-match", { ledger: () => ({}) }), "LEDGER");
  refused(real("D1-match", { result: (r) => ({ ...r, run_id: "run-1" }) }), "BAD_RESULT");
  // The real path's ledger holds its one registered run.
  refused(real("D1-match", { ledger: (L) => { const x = { ...L }; delete x["lsr-registered-run.json"]; return x; } }), "LEDGER");
});
test("[LSR-B1-match] refused: run_id or attempt not matching the ledger record, a result edited after the ledger recorded it", () => {
  const other = "lsr-run-00000000-0000-4000-8000-0000000000b2";
  // The result names another run than the ledger records (instrument-written chain and synthetic real).
  const f = chain("first-pass", 1), rid = JSON.parse(f.resultBytes).run_id;
  refused({ ...f, ledger: relabel(f.ledger, rid, other) }, "LEDGER_MISMATCH", { allowTestOnly: true });
  refused(real("D1-match", { ledger: (L) => relabel(L, RID, other) }), "LEDGER_MISMATCH");
  refused({ ...f, ledger: chainLedger("rerun-pass") }, "LEDGER_MISMATCH", { allowTestOnly: true });
  // A record whose content names another run or attempt than its file name.
  refused({ ...f, ledger: edit(f.ledger, `${rid}.attempt-1.json`, (o) => ({ ...o, run_id: other })) }, "LEDGER", { allowTestOnly: true });
  refused({ ...f, ledger: edit(f.ledger, `${rid}.attempt-1.result.json`, (o) => ({ ...o, attempt: 2 })) }, "LEDGER", { allowTestOnly: true });
  // The result is attempt 2 but the ledger holds only attempt 1 (no re-run was ever reserved).
  const twoNoLedger = real("D1-match", {
    values: (v) => ({ ...v, snapshot_minute_utc: "2026-12-16T15:00Z", decided_at: "2026-12-16T14:00:00.000Z" }),
    result: (r) => { const t = "2026-12-16T15:00:05.000Z"; return { ...r, snapshot_minute_utc: "2026-12-16T15:00Z", attempt: 2, rerun_of_values_sha256: FIRST.vsha, rerun_of_result_sha256: FIRST.rsha, first_snapshot_minute_utc: "2026-12-15T15:00Z", rerun_deadline_utc: "2026-12-17T15:00:00.000Z", started_at: t, sealed_at: t, snapshot_read_at: t, snapshot_done_at: t }; },
    first: FIRST,
  });
  assert.equal(build(twoNoLedger, { executedAt: "2026-12-16T15:01:00.000Z" }).result, "pass");
  refused({ ...twoNoLedger, ledger: Object.fromEntries(Object.entries(twoNoLedger.ledger).filter(([k]) => !k.includes("attempt-2"))) }, "LEDGER_MISMATCH", { executedAt: "2026-12-16T15:01:00.000Z" });
  // Attempt 2 whose reservation names another predecessor, or whose first run the ledger records as PASS.
  refused({ ...twoNoLedger, ledger: edit(twoNoLedger.ledger, `${RID}.attempt-2.json`, (o) => ({ ...o, rerun_of_result_sha256: "f".repeat(64) })) }, "LEDGER_MISMATCH", { executedAt: "2026-12-16T15:01:00.000Z" });
  refused({ ...twoNoLedger, ledger: edit(twoNoLedger.ledger, `${RID}.attempt-1.result.json`, (o) => ({ ...o, outcome: "PASS" })) }, "LEDGER_MISMATCH", { executedAt: "2026-12-16T15:01:00.000Z" });
  // The result file changed after the ledger recorded it (its sha256 no longer the recorded one); its reservation's
  // start, minute or values not the result's.
  refused(real("D1-match", { result: (r) => ({ ...r, snapshot_done_at: "2026-12-15T15:00:09.000Z" }), ledgerFrom: "before" }), "LEDGER_MISMATCH");
  refused(real("D1-match", { ledger: (L) => edit(L, `${RID}.attempt-1.json`, (o) => ({ ...o, reserved_at: "2026-12-15T15:00:04.000Z" })) }), "LEDGER");
  refused(real("D1-match", { ledger: (L) => edit(edit(L, `${RID}.attempt-1.json`, (o) => ({ ...o, reserved_at: "2026-12-15T15:00:04.000Z" })), "lsr-registered-run.json", (o) => ({ ...o, reserved_at: "2026-12-15T15:00:04.000Z" })) }), "LEDGER_MISMATCH");
  refused(real("D1-match", { ledger: (L) => edit(L, `${RID}.attempt-1.json`, (o) => ({ ...o, values_sha256: "a".repeat(64) })) }), "LEDGER_MISMATCH");
  refused(real("D1-match", { ledger: (L) => edit(L, `${RID}.attempt-1.result.json`, (o) => ({ ...o, outcome: "FAIL" })) }), "LEDGER_MISMATCH");
  // Attempt 1 credited while the ledger records a re-run of it.
  refused(real("D1-match", { ledger: (L) => ({ ...L, [`${RID}.attempt-2.json`]: B({ ...JSON.parse(L[`${RID}.attempt-1.json`]), attempt: 2, rerun_of_result_sha256: "f".repeat(64) }) }) }), "LEDGER_MISMATCH");
  // A ledger record that is not one: wrong schema, unknown key, duplicate key, not .json.
  refused(real("D1-match", { ledger: (L) => edit(L, `${RID}.attempt-1.json`, (o) => ({ ...o, schema: "lsr-ledger/2" })) }), "LEDGER");
  refused(real("D1-match", { ledger: (L) => edit(L, `${RID}.attempt-1.json`, (o) => ({ ...o, extra: 1 })) }), "LEDGER");
  refused(real("D1-match", { ledger: (L) => ({ ...L, [`${RID}.attempt-1.json`]: Buffer.from(L[`${RID}.attempt-1.json`].toString().replace('{"attempt":1,', '{"attempt":2,"attempt":1,')) }) }), "DUPLICATE_KEY");
  refused(real("D1-match", { ledger: (L) => ({ ...L, "notes.txt": Buffer.from("x") }) }), "LEDGER");
});
test("[LSR-B1-twice] refused: a second attempt-1 for the same run (a copy under another name, a second first run)", () => {
  const f = chain("first-pass", 1), rid = JSON.parse(f.resultBytes).run_id;
  refused({ ...f, ledger: { ...f.ledger, [`${rid}.attempt-1.copy.json`]: f.ledger[`${rid}.attempt-1.json`] } }, "LEDGER", { allowTestOnly: true });
  refused({ ...f, ledger: { ...f.ledger, [`${rid}.attempt-1.again.json`]: B({ ...JSON.parse(f.ledger[`${rid}.attempt-1.json`]), reserved_at: "2026-12-15T15:00:06.000Z" }) } }, "LEDGER", { allowTestOnly: true });
  refused({ ...f, ledger: { ...f.ledger, [`${rid}.attempt-1.result.copy.json`]: f.ledger[`${rid}.attempt-1.result.json`] } }, "LEDGER", { allowTestOnly: true });
  // A second first run in the same ledger: another run's attempt 1 (the instrument's other chain), or a second registered record.
  const second = relabel(Object.fromEntries(Object.entries(chainLedger("rerun-pass")).filter(([k]) => k.includes("attempt-1"))), JSON.parse(chain("rerun-pass", 1).resultBytes).run_id, "lsr-run-00000000-0000-4000-8000-0000000000c3");
  refused({ ...f, ledger: { ...f.ledger, ...second } }, "LEDGER", { allowTestOnly: true });
  refused(real("D1-match", { ledger: (L) => ({ ...L, "lsr-registered-run.copy.json": L["lsr-registered-run.json"] }) }), "LEDGER");
  assert.throws(() => checkLsrResult({ ...f, ledger: { ...f.ledger, [`${rid}.attempt-1.copy.json`]: f.ledger[`${rid}.attempt-1.json`] }, pins: pinsOf(f), allowTestOnly: true }), /are both the .* attempt 1 reservation/);
});

// ── NOTE-5 (round 43 item 8A (c)) ──────────────────────────────────────────────────────────────────────────────
test("[LSR-N5] a real receipt whose engine_version contains \"test-only\" is not read as a test; the text reverses exactly", () => {
  const V = "2026.12.15+test-only";
  for (const name of ["D1-match", "D14-engine-changed-resealed"]) {
    const f = real(name, { values: (v) => ({ ...v, frozen_engine_version: V }), result: (r) => ({ ...r, frozen_engine_version: V, engine_version: r.engine_changed ? "2026.12.20+DRY-RUN" : V }) });
    const r = JSON.parse(f.resultBytes);
    assert.equal(r.test_only, false);
    const rc = build(f);
    assert.equal(isTestOnlyReceipt(rc), false, `${name}: ${rc.scope_note}`);
    assert.doesNotMatch(`${rc.scope_note}\n${rc.limitations.join("\n")}`, /TEST-ONLY|DRY-RUN/i);
    assert.ok(rc.scope_note.replaceAll("\\u002d", "-").includes(`engine ${r.engine_version}`), rc.scope_note);
    assert.match(rc.limitations.join("\n"), /\(NOTE-5\)/);
    assert.deepEqual(W.validateReceipt(rc), []);
  }
  // A receipt that copies no such text carries no NOTE-5 line; a TEST-ONLY receipt keeps its own mark untouched.
  assert.doesNotMatch(build(real("D1-match")).limitations.join("\n"), /NOTE-5/);
  const t = build(demo("D1-match"), { allowTestOnly: true });
  assert.equal(isTestOnlyReceipt(t), true);
  assert.match(t.scope_note, /engine 2026\.12\.15\+test-only/);
});

// ── The receipt ──────────────────────────────────────────────────────────────────────────────────────────────────
test("[LSR-S] subject: the bound claim only, never a hash of a run file or pin", () => {
  const f = real("D1-match");
  for (const h of [sha(f.resultBytes), sha(f.derivedBytes), sha(f.valuesBytes), INST.instrument_sha256]) refused(f, "BAD_SUBJECT", { subject: { ...SUBJECT, content_sha256: h } });
  refused(f, "BAD_SUBJECT", { subject: { ...SUBJECT, claim_event_id: "OMN-WE-1" } });
  refused(f, "BAD_SUBJECT", { subject: null });
});
test("[LSR-R] the receipt: sealed, valid, this verifier; full hashes; every DIFFERS row; never the instrument's label", () => {
  const f = real("D2-one-field-differs-resealed"), rc = build(f);
  assert.deepEqual(W.validateReceipt(rc), []);
  assert.ok(W.isIntact(rc));
  assert.equal(rc.verifier_id, "live-state-rebuild-001");
  assert.deepEqual(rc.method, LIVE_STATE_REBUILD_VERIFIER.method);
  assert.deepEqual(rc.subject, SUBJECT);
  assert.deepEqual(rc.cost, { usd: 0, model_tokens: 0 });
  const all = rc.limitations.join("\n");
  for (const h of [sha(f.resultBytes), sha(f.derivedBytes), sha(f.valuesBytes), INST.instrument_sha256, INST.rule_engine_commit, JSON.parse(f.resultBytes).values_sha256]) assert.ok(all.includes(h), h);
  assert.match(all, /OMN-WORK-1790000000002-0000000b live_claims: derived 1, live 2 → DIFFERS/);
  assert.ok(!JSON.stringify(rc).includes(JSON.parse(f.resultBytes).instrument), "the instrument's label is never copied in");
  assert.equal(isTestOnlyReceipt(rc), false);
});
test("[LSR-R2] a large open sample: limitations stay ≤ 12 items of ≤ 1000 characters and point to the result file for the rest", () => {
  const N = 60;
  const ids = Array.from({ length: N }, (_, i) => `OMN-WORK-17900000${String(i).padStart(5, "0")}-${(0xa0000000 + i).toString(16)}`);
  // B3: each copy of problem B gets its own capture: its records re-sealed under the new id, its packet re-hashed.
  const base = demo("D2-one-field-differs-resealed"), cap0 = JSON.parse(base.captureBytes).problems[1], d1 = JSON.parse(base.derivedBytes).problems[1];
  const reseal = (rec) => { const { integrity, ...rest } = rec; return { ...rest, integrity: { ...integrity, content_sha256: sha(canonicalJSON(rest)) } }; };
  const per = ids.map((id) => {
    const problem = reseal({ ...cap0.events_view.problem, id });
    const events = cap0.events_view.events.map((x) => reseal({ ...x, problem_id: id }));
    const view = { ...cap0.events_view, problem, events };
    const { snapshot_sha256, next_action, next_action_from, ...proj } = cap0.packet;  
    const projection = { ...proj, problem: { ...proj.problem, id, content_sha256: problem.integrity.content_sha256 } };
    const packet = { ...projection, snapshot_sha256: sha(canonicalJSON(projection)), next_action, next_action_from: { ...next_action_from, id } };
    const seals = new Map(events.map((x) => [x.id, x.integrity.content_sha256]));
    return { id, view, packet, dp: { ...d1, id, problem_sha256: problem.integrity.content_sha256, event_list: d1.event_list.map((x) => ({ ...x, sha256: seals.get(x.id) })) } };
  });
  const big = real("D2-one-field-differs-resealed", {
    derived: (d) => ({ ...d, sample: ids, problems: per.map((x) => x.dp) }),
    result: (r) => {
      const two = r.rows.filter((x) => x.problem === r.sample[1]);
      return { ...r, sample: ids, problems: per.map(({ dp: { triple, event_list, ...p } }) => p), rows: ids.flatMap((id) => two.map((x) => ({ ...x, problem: id, ...(x.live_from ? { live_from: { ...x.live_from, id } } : {}) }))), snapshot_check: per.map((x) => ({ ...r.snapshot_check[1], problem: x.id, snapshot_sha256: x.packet.snapshot_sha256 })), events_reread_check: per.map((x) => ({ ...r.events_reread_check[1], problem: x.id, view_sha256: sha(canonicalJSON(x.view)) })) };  
    },
    values: (v) => ({ ...v, sample: ids }),
    capture: (c) => ({ ...c, problems: per.map((x) => ({ id: x.id, packet: x.packet, events_view: x.view })) }),
  });
  const rc = build(big);
  assert.equal(rc.result, "fail");
  assert.ok(rc.limitations.length <= 12);
  for (const l of rc.limitations) assert.ok(l.length <= 1000);
  assert.match(rc.limitations.join("\n"), new RegExp(`more, every one in the result file \\(sha256 ${sha(big.resultBytes)}\\)`));
});

// ── Rehearsal through the engine's projection on the LIVE completion block (revision 1) ─────────────────────────
const PUB = { public: true, state: "admitted" };
const LIVE = JSON.parse(readFileSync(path.join(D, "live-state-rebuild-r1-completion.json"), "utf8"));
const registered = (v) => ({ ...W.seal({ schema: W.VERIFIER_SCHEMA, id: v.id, kind: v.kind, description: v.description, method: v.method, lineage_id: v.lineage_id ?? null, registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-12-16T20:00:00.000Z" }), moderation: PUB });
const RUN = { id: "OMN-FP-1797455000010-0e0e0e0e", actor: { identity_declared: "Claude Duet (Anthropic) TEST-ONLY", lineage_id: "anthropic-claude", model_id: null }, content: { title: "TEST-ONLY live-state rebuild result" }, integrity: { content_sha256: sha("TEST-ONLY live-state rebuild result") }, moderation: { public: true, state: "admitted", origin_disclosure: { code: "curator-prompted" } } };
const P = { ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: "OMN-WORK-1797455000000-0000000c", revision: 1, supersedes_revision: null, title: "TEST-ONLY rehearsal of the live-state rebuild crediting path", objective: "rehearsal", acceptance_criteria: LIVE.acceptance_criteria, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-12-16T20:00:00.000Z", completion: LIVE.completion }), moderation: PUB };
const ev = (kind, extra = {}) => ({ ...W.seal({ schema: W.WORK_EVENT_SCHEMA, id: W.mintEventId(++ms, randomBytes(4)), problem_id: P.id, problem_revision: P.revision, kind, occurred_at: new Date(ms).toISOString(), recorded_by: { kind: "curator", id: "xz" }, ...extra }), moderation: PUB });
const derive = (evs, verifiers = [registered(LIVE_STATE_REBUILD_VERIFIER)]) => W.deriveWorkPacket({ problem: P, events: evs, publicFootprints: [RUN], verifiers });
const M2 = 1;
const review = (claim) => ev("advance_reviewed", { claim_event_id: claim.id, review: { reviewer: { kind: "model", id: "TEST-ONLY reviewer (stand-in)", lineage_id: "moonshot-kimi" }, decision: "accept", criteria_met: [M2], limitations: ["TEST-ONLY stand-in: no review took place"], basis: "TEST-ONLY: re-ran the frozen instrument and got the same result file" } });
const receiptOn = (claim, name) => { const f = demo(name); const r = lsrReceipt({ ...f, pins: pinsOf(f), allowTestOnly: true, subject: { claim_event_id: claim.id, footprint_id: RUN.id, content_sha256: RUN.integrity.content_sha256 }, id: W.mintReceiptId(++ms, randomBytes(4)), executedAt: new Date(ms).toISOString() }); return ev(r.result === "fail" ? "advance_refuted" : "advance_tested", { claim_event_id: claim.id, receipt: r }); };

test("[LSR-RH1] live revision 1: M2 is answered_by_run live-state-rebuild-001; a FAIL answer with its review meets it only with the review first", () => {
  assert.deepEqual(validateCompletion(LIVE.completion, LIVE.acceptance_criteria.length), []);
  assert.deepEqual(LIVE.completion.milestones[M2].requires, [{ kind: "answered_by_run", verifier_id: "live-state-rebuild-001", answers: ["pass", "fail"], reviews_required: 1 }]);
  const claim = ev("advance_claimed", { source: { footprint_id: RUN.id, content_sha256: RUN.integrity.content_sha256 } });
  const ok = derive([claim, review(claim), receiptOn(claim, "D2-one-field-differs-resealed")]);
  assert.equal(ok.milestones[M2].met, true, JSON.stringify(ok.milestones[M2]));
  const trap = derive([claim, receiptOn(claim, "D2-one-field-differs-resealed"), review(claim)]);
  assert.equal(trap.milestones[M2].met, false);
  assert.ok(trap.history.some((h) => h.effect === "refused" && h.reason === "claim-is-refuted"), JSON.stringify(trap.history));
  assert.equal(derive([claim, receiptOn(claim, "D2-one-field-differs-resealed")]).milestones[M2].met, false, "a receipt alone is not enough");
});
test("[LSR-RH2] live revision 1: a PASS answer meets M2 with its review in either order; an unregistered verifier never does", () => {
  const claim = ev("advance_claimed", { source: { footprint_id: RUN.id, content_sha256: RUN.integrity.content_sha256 } });
  for (const evs of [[claim, receiptOn(claim, "D1-match"), review(claim)], [claim, review(claim), receiptOn(claim, "D1-match")]]) assert.equal(derive(evs).milestones[M2].met, true);
  assert.equal(derive([claim, review(claim), receiptOn(claim, "D1-match")], []).milestones[M2].met, false);
  // Milestones 1 and 3 stay unmet: the receipt credits milestone 2 only.
  const p = derive([claim, review(claim), receiptOn(claim, "D1-match")]);
  assert.equal(p.milestones[0].met, false); assert.equal(p.milestones[2].met, false);
});

// ── The CLI: dry runs and refusals before any store is read ─────────────────────────────────────────────────────
const cli = (...a) => spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/open-work-curator.mjs", ...a], { encoding: "utf8" });
test("[LSR-CLI] register-verifier live-state-rebuild-001 dry-runs; lsr-receipt refuses TEST-ONLY, INCONCLUSIVE, a wrong pin, a missing option, a wrong problem", () => {
  const d = cli("register-verifier", "live-state-rebuild-001");
  assert.equal(d.status, 0, d.stderr);
  assert.deepEqual(JSON.parse(d.stdout.slice(d.stdout.indexOf("{"))), JSON.parse(JSON.stringify(LIVE_STATE_REBUILD_VERIFIER)));
  assert.match(d.stdout, /DRY RUN/);
  const f = (n, k) => path.join(D, `${n}.${k}.TEST-ONLY.json`);
  const p = pinsOf(demo("D1-match"));
  // An INCONCLUSIVE demo has no capture (nothing to credit); D1's stands in, since INCONCLUSIVE is refused before it is read.
  const args = (n, pins = p) => ["lsr-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, f(n, "result"), "--derived", f(n, "derived"), "--values", f(n, "values"), "--capture", existsSync(f(n, "capture")) ? f(n, "capture") : f("D1-match", "capture"), "--instrument-sha256", pins.instrument_sha256, "--values-sha256", pins.values_sha256, "--rule-engine-commit", pins.rule_engine_commit, "--frozen-at", pins.frozen_at];
  const t = cli(...args("D1-match")); assert.equal(t.status, 1); assert.match(t.stderr, /TEST_ONLY/);
  const i = cli(...args("D3-fetch-fails-while-another-differs"), "--allow-test-only"); assert.equal(i.status, 1); assert.match(i.stderr, /INCONCLUSIVE/);
  const m = cli(...args("D1-match", { ...p, values_sha256: "a".repeat(64) }), "--allow-test-only"); assert.equal(m.status, 1); assert.match(m.stderr, /PIN_MISMATCH/);
  const full = args("D1-match");
  for (const o of ["--derived", "--values", "--instrument-sha256", "--values-sha256", "--rule-engine-commit", "--frozen-at"]) {
    const j = full.indexOf(o), a = [...full.slice(0, j), ...full.slice(j + 2)];
    const r = cli(...a, "--allow-test-only"); assert.equal(r.status, 1); assert.match(r.stderr, new RegExp(`${o} is required; it has no default`));
  }
  // The real path: a synthetic real result for another problem, and the same files named TEST-ONLY.
  const dir = mkdtempSync(path.join(tmpdir(), "lsr-"));
  const s = real("D1-match"), sp = pinsOf(s);
  const put = (n, b) => { const q = path.join(dir, n); writeFileSync(q, b); return q; };
  const pin = ["--instrument-sha256", sp.instrument_sha256, "--values-sha256", sp.values_sha256, "--rule-engine-commit", sp.rule_engine_commit, "--frozen-at", sp.frozen_at, "--capture", put("capture.json", s.captureBytes)];
  const w = cli("lsr-receipt", "OMN-WORK-1797116463362-bd01c71a", SUBJECT.claim_event_id, put("result.json", s.resultBytes), "--derived", put("derived.json", s.derivedBytes), "--values", put("values.json", s.valuesBytes), ...pin);
  assert.equal(w.status, 1); assert.match(w.stderr, /WRONG_PROBLEM/);
  const n = cli("lsr-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, put("result.TEST-ONLY.json", s.resultBytes), "--derived", path.join(dir, "derived.json"), "--values", path.join(dir, "values.json"), ...pin);
  assert.equal(n.status, 1); assert.match(n.stderr, /TEST_ONLY: result\.TEST-ONLY\.json is named as a TEST-ONLY/);
  // record-receipt refuses a demo's receipt without --allow-test-only, before reading the public record.
  const rc = lsrReceipt({ ...demo("D1-match"), pins: p, allowTestOnly: true, subject: SUBJECT, id: W.mintReceiptId(++ms, randomBytes(4)), executedAt: AT });
  const rr = cli("record-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, put("work-receipt.json", JSON.stringify(rc, null, 2) + "\n"));
  assert.equal(rr.status, 1); assert.match(rr.stderr, /TEST_ONLY/);
  // Round 43 (B1): the real path reads the instrument's fixed ledger (none in this checkout) and refuses --ledger;
  // a demo handed a ledger and a chain handed another chain's ledger are refused on a rehearsal.
  const nl = cli("lsr-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, path.join(dir, "result.json"), "--derived", path.join(dir, "derived.json"), "--values", path.join(dir, "values.json"), ...pin);
  assert.equal(nl.status, 1); assert.match(nl.stderr, /LEDGER: the result names run lsr-run-/);
  const lo = cli("lsr-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, path.join(dir, "result.json"), "--derived", path.join(dir, "derived.json"), "--values", path.join(dir, "values.json"), ...pin, "--ledger", path.join(C, "first-pass", "runs"));
  assert.equal(lo.status, 1); assert.match(lo.stderr, /LEDGER: --ledger is for TEST-ONLY rehearsals/);
  const dl = cli(...args("D1-match"), "--allow-test-only", "--ledger", path.join(C, "first-pass", "runs"));
  assert.equal(dl.status, 1); assert.match(dl.stderr, /LEDGER: the result has no run_id/);
  const cf = (n, k) => path.join(C, "first-pass", n === "values" ? "values-1.TEST-ONLY.json" : `attempt-1.${n}.TEST-ONLY.json`);
  const cp = pinsOf(chain("first-pass", 1));
  const wl = cli("lsr-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, cf("result"), "--derived", cf("derived"), "--values", cf("values"), "--capture", cf("capture"), "--instrument-sha256", cp.instrument_sha256, "--values-sha256", cp.values_sha256, "--rule-engine-commit", cp.rule_engine_commit, "--frozen-at", cp.frozen_at, "--allow-test-only", "--ledger", path.join(C, "rerun-pass", "runs"));
  assert.equal(wl.status, 1); assert.match(wl.stderr, /LEDGER_MISMATCH/);
  // Round 43 (B1): a re-run without its first run's files (--first-result, --first-values) is refused.
  const rf = (k) => path.join(C, "rerun-pass", k === "values" ? "values-2.TEST-ONLY.json" : `attempt-2.${k}.TEST-ONLY.json`), rp = pinsOf(chain("rerun-pass", 2));
  const rr2 = ["lsr-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, rf("result"), "--derived", rf("derived"), "--values", rf("values"), "--capture", rf("capture"), "--instrument-sha256", rp.instrument_sha256, "--values-sha256", rp.values_sha256, "--rule-engine-commit", rp.rule_engine_commit, "--frozen-at", rp.frozen_at, "--allow-test-only", "--ledger", path.join(C, "rerun-pass", "runs")];
  const np = cli(...rr2); assert.equal(np.status, 1); assert.match(np.stderr, /PREDECESSOR/);
  const half = cli(...rr2, "--first-result", path.join(C, "rerun-pass", "attempt-1.result.TEST-ONLY.json")); assert.equal(half.status, 1); assert.match(half.stderr, /--first-result and --first-values go together/);
  rmSync(dir, { recursive: true, force: true });
});

// ── The local engine rehearsal (item 8A (c)) ─────────────────────────────────────────────────────────────────────
test("[LSR-LE] scripts/local-engine.mjs --live-state-rehearsal: PASS and FAIL receipts each meet M2 on a local copy; the refusals hold", () => {
  const r = spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/local-engine.mjs", "--no-demo", "--port", "0", "--live-state-rehearsal", D, "--exit-after-rehearsal"], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /milestone 2 \(pass\): met=true/);
  assert.match(r.stdout, /pass receipt OMN-VR-\S+ from first-pass, no capture \(option \(a\)\) with its run ledger \(3 records, run lsr-run-/);
  assert.match(r.stdout, /milestone 2 \(fail\): met=true/);
  for (const what of ["a FAIL demo whose served packet does not re-hash \\(D2\\): CAPTURE_MISMATCH", "a CL10 row with no view_sha256 \\(R43-F4, no capture\\): CL10_UNBOUND", "a re-run without its first run's files: PREDECESSOR", "a curator freeze \\(frozen_at\\) after the run started \\(B2\\): BAD_TIME", "INCONCLUSIVE \\(D3\\): INCONCLUSIVE", "TEST-ONLY on the real path .*: TEST_ONLY", "a values pin .*: PIN_MISMATCH", "an instrument pin .*: PIN_MISMATCH", "a rule engine commit .*: PIN_MISMATCH", "a ledger-chain result with no run ledger: LEDGER", "a ledger-chain result with another run's ledger .*: LEDGER_MISMATCH", "a second attempt-1 record of the same run: LEDGER", "a demo \\(run_id null\\) handed a run ledger: LEDGER"]) assert.match(r.stdout, new RegExp(`refused ${what}`));
  assert.doesNotMatch(r.stdout, /NOT REFUSED/);
});

// ── Round 43: Dot's BLOCKING B1-B3 (OMN-FP-1797538123101-9bbda49e) and Claude chat's NOTE 2, as regression tests ────
// Dot's probe encoding: the D1-match fixtures; J(x) = canonical JSON + "\n"; values digest = sha256(canonicalJSON(values))
// with no newline; result.derived_sha256 = sha256(J(derived)); lsrReceipt with allowTestOnly, executedAt
// 2026-12-15T15:05:00.000Z, id OMN-VR-1797455000001-ffffffff and the synthetic subject below. Each of these four tests
// fails on a235e0f (the probe is credited there) and passes here.
const J = (x) => Buffer.from(canonicalJSON(x) + "\n");
const PROBE = { allowTestOnly: true, executedAt: "2026-12-15T15:05:00.000Z", id: "OMN-VR-1797455000001-ffffffff", subject: { claim_event_id: "OMN-WE-1797455000000-0c1a1a00", footprint_id: "OMN-FP-1797455000000-0f0f0f00", content_sha256: "f".repeat(64) } };
const probe = (f, pins = pinsOf(f)) => lsrReceipt({ ...f, pins, ...PROBE });
const probeRefused = (f, code, pins) => assert.throws(() => probe(f, pins), (e) => { assert.equal(e.code, code, e.message); if (process.env.LSR_SHOW) console.log(`# ${e.code}: ${e.message.slice(0, 260)}`); return true; });

test("[R43-F1] B1: an attempt-2 receipt is refused unless its predecessor is the first run the ledger recorded (values, result, INCONCLUSIVE, minute, deadline)", () => {
  const F = chain("rerun-pass", 2), r = JSON.parse(F.resultBytes), rid = r.run_id, z = "0".repeat(64);
  assert.equal(probe(F).result, "pass", "the instrument-written re-run converts with its first run's files");
  // Dot's literal edit (only rerun_of_values_sha256 → 64 zeros) no longer matches the ledger.
  probeRefused({ ...F, resultBytes: J({ ...r, rerun_of_values_sha256: z }) }, "LEDGER_MISMATCH");
  // The same wrong first pin with the ledger's attempt-1 records rewritten to agree with it (and the attempt-2 result
  // record re-hashed): a235e0f credits this; the first run's own values file does not hash to zeros.
  const r2 = { ...r, rerun_of_values_sha256: z };
  let L = edit(F.ledger, `${rid}.attempt-1.json`, (o) => ({ ...o, values_sha256: z }));
  L = edit(L, `${rid}.attempt-1.result.json`, (o) => ({ ...o, values_sha256: z }));
  L = edit(L, `${rid}.attempt-2.result.json`, (o) => ({ ...o, result_sha256: lsrResultSha256(r2) }));
  probeRefused({ ...F, resultBytes: J(r2), ledger: L }, "PREDECESSOR");
  // No predecessor; a predecessor whose result, outcome, values, minute or deadline is not the recorded first run's.
  probeRefused({ ...F, predecessor: null }, "PREDECESSOR");
  const p = JSON.parse(F.predecessor.resultBytes), pv = JSON.parse(F.predecessor.valuesBytes);
  probeRefused({ ...F, predecessor: { ...F.predecessor, resultBytes: J((({ rerun, ...x }) => ({ ...x, outcome: "PASS", failures: [] }))(p)) } }, "PREDECESSOR");  
  probeRefused({ ...F, predecessor: { ...F.predecessor, resultBytes: J({ ...p, rerun_deadline_utc: "2026-12-18T15:00:00.000Z" }) } }, "PREDECESSOR");
  probeRefused({ ...F, predecessor: { ...F.predecessor, valuesBytes: J({ ...pv, snapshot_minute_utc: "2026-12-15T14:59Z" }) } }, "PREDECESSOR");
  probeRefused({ ...F, predecessor: { resultBytes: chain("first-pass", 1).resultBytes, valuesBytes: chain("first-pass", 1).valuesBytes } }, "PREDECESSOR");
  // A predecessor handed with a first run or a demo is refused, never ignored.
  probeRefused({ ...chain("first-pass", 1), predecessor: F.predecessor }, "PREDECESSOR");
  probeRefused({ ...demo("D1-match"), predecessor: F.predecessor }, "PREDECESSOR");
});

test("[R43-F2] B2: a result whose values were decided, or frozen by the curator, at or after the run's start is refused", () => {
  const f = demo("D1-match");
  const at = ({ decided, started, mode = "seal-then-wait" }) => {
    const v = JSON.parse(f.valuesBytes), d = JSON.parse(f.derivedBytes), r = JSON.parse(f.resultBytes);
    v.minute_mode = r.minute_mode = mode; v.decided_at = decided; r.started_at = started;
    const vs = sha(canonicalJSON(v));
    d.values_sha256 = r.values_sha256 = vs;
    r.derived_sha256 = sha(J(d));
    return { ...f, resultBytes: J(r), derivedBytes: J(d), valuesBytes: J(v) };
  };
  // Dot's probe: decided 14:59:59, started 14:59:00, snapshot at 15:00Z unchanged.
  const g = at({ decided: "2026-12-15T14:59:59.000Z", started: "2026-12-15T14:59:00.000Z" });
  probeRefused(g, "BAD_TIME", { ...pinsOf(g), frozen_at: "2026-12-15T14:00:00.000Z" });
  const g2 = at({ decided: "2026-12-15T14:59:00.000Z", started: "2026-12-15T14:59:00.000Z" });
  probeRefused(g2, "BAD_TIME", { ...pinsOf(g2), frozen_at: "2026-12-15T14:00:00.000Z" });
  // Decided in time, but the curator's freeze is not before the start.
  const h = at({ decided: "2026-12-15T14:58:00.000Z", started: "2026-12-15T14:59:00.000Z" });
  probeRefused(h, "BAD_TIME", { ...pinsOf(h), frozen_at: "2026-12-15T14:59:30.000Z" });
  probeRefused(h, "BAD_TIME", { ...pinsOf(h), frozen_at: "2026-12-15T14:59:00.000Z" });
  // Both before the start: credited.
  assert.equal(probe(h, { ...pinsOf(h), frozen_at: "2026-12-15T14:58:30.000Z" }).result, "pass");
  // The freeze is a required pin (V7).
  const { frozen_at, ...three } = pinsOf(h);  
  probeRefused(h, "BAD_PINS", three);
});

test("[R43-F4] B3, option (a), no capture: every CL10 row needs a 64-hex view_sha256, and same_events must equal whether it is the sealed first read's", () => {
  const { captureBytes, ...f } = demo("D1-match"), r = JSON.parse(f.resultBytes);  
  // Dot's probe: view_sha256 removed from every events_reread_check entry, same_events and counts kept.
  probeRefused({ ...f, resultBytes: J({ ...r, events_reread_check: r.events_reread_check.map(({ view_sha256, ...c }) => c) }) }, "CL10_UNBOUND");  
  // same_events true with a second-read hash that is not the sealed first read's; one row's hash not 64 hex.
  probeRefused({ ...f, resultBytes: J({ ...r, events_reread_check: r.events_reread_check.map((c, i) => (i === 1 ? { ...c, view_sha256: "a".repeat(64) } : c)) }) }, "CL10_UNBOUND");
  probeRefused({ ...f, resultBytes: J({ ...r, events_reread_check: r.events_reread_check.map((c, i) => (i === 0 ? { ...c, view_sha256: c.view_sha256.slice(0, 63) } : c)) }) }, "CL10_UNBOUND");
  // The unaltered demo converts without capture, and its receipt says what was and was not checked.
  const rc = probe(f);
  assert.equal(rc.result, "pass");
  assert.ok(rc.limitations.includes("Live values are as the frozen instrument's result states; CL10 is checked by its sealed view hashes; raw snapshot bodies are not saved by the instrument frozen at milestone 1."), rc.limitations.join("\n"));
});

test("[R43-A] option (a): real-shaped results the instrument wrote at 47591e7 (run_id set, its run ledger) are credited without capture", () => {
  for (const [name, n] of [["first-pass", 1], ["rerun-pass", 2]]) {
    const { captureBytes, ...f } = chain(name, n), r = JSON.parse(f.resultBytes);  
    assert.match(r.run_id, /^lsr-run-/);
    const rc = probe(f);
    assert.equal(rc.result, "pass", name);
    assert.ok(W.isIntact(rc) && W.validateReceipt(rc).length === 0, name);
    assert.ok(rc.limitations.some((l) => l.startsWith("Live values are as the frozen instrument's result states")), name);
    assert.ok(rc.limitations.join("\n").includes(`run_id ${r.run_id}`), name);
  }
  // The instrument's own FAIL demo converts as fail without capture (its edited packet is not visible on this path).
  const { captureBytes, ...d2 } = demo("D2-one-field-differs");  
  assert.equal(probe(d2).result, "fail");
});

test("[R43-F4-capture] B3, the optional stronger path: with capture, CL9, CL10 and every live value are recomputed from it", () => {
  const f = demo("D1-match"), r = JSON.parse(f.resultBytes), cap = JSON.parse(f.captureBytes);
  assert.equal(probe(f).result, "pass");
  assert.ok(!probe(f).limitations.some((l) => l.startsWith("Live values are as the frozen")));
  // With capture, a missing view_sha256 or snapshot_sha256 is missing evidence.
  probeRefused({ ...f, resultBytes: J({ ...r, events_reread_check: r.events_reread_check.map(({ view_sha256, ...c }) => c) }) }, "CAPTURE");  
  probeRefused({ ...f, resultBytes: J({ ...r, snapshot_check: r.snapshot_check.map(({ snapshot_sha256, ...c }) => c) }) }, "CAPTURE");  
  // A second events read that dropped an event, with the result's view_sha256 made to match it: CL10 recomputed.
  const shortView = { ...cap.problems[1].events_view, events: cap.problems[1].events_view.events.slice(1) };
  const cap2 = { ...cap, problems: cap.problems.map((e, i) => (i === 1 ? { ...e, events_view: shortView } : e)) };
  probeRefused({ ...f, captureBytes: J(cap2), resultBytes: J({ ...r, events_reread_check: r.events_reread_check.map((c, i) => (i === 1 ? { ...c, view_sha256: sha(canonicalJSON(shortView)) } : c)) }) }, "RESULT_MISMATCH");
  probeRefused({ ...f, captureBytes: J(cap2) }, "CAPTURE_MISMATCH");
  // A packet edited with its snapshot_sha256 kept (it no longer re-hashes); a live value the packet does not give.
  const pk = cap.problems[1].packet;
  probeRefused({ ...f, captureBytes: J({ ...cap, problems: cap.problems.map((e, i) => (i === 1 ? { ...e, packet: { ...pk, claims: [...pk.claims, { ...pk.claims[0], id: "OMN-WE-1790000000999-00000999" }] } } : e)) }) }, "CAPTURE_MISMATCH");
  probeRefused({ ...f, captureBytes: J({ ...cap, problems: cap.problems.map((e, i) => (i === 1 ? { ...e, packet: { ...pk, next_action: { action: "something-else" } } } : e)) }) }, "CAPTURE_MISMATCH");
  // A next action from outside the packet (a comparison) is not bound by any hash the run recorded.
  probeRefused({ ...f, captureBytes: J({ ...cap, problems: cap.problems.map((e, i) => (i === 1 ? { ...e, packet: { ...pk, next_action_from: { kind: "comparison", id: "x" } } } : e)) }) }, "CAPTURE_UNBOUND");
  // Another attempt's capture, or another problem order.
  probeRefused({ ...f, captureBytes: J({ ...cap, attempt: 2 }) }, "CAPTURE_MISMATCH");
  probeRefused({ ...f, captureBytes: J({ ...cap, problems: [...cap.problems].reverse() }) }, "CAPTURE_MISMATCH");
});

test("[R43-N2] NOTE 2: an attempt-2 result whose values differ from the first run's in anything but snapshot_minute_utc and decided_at is refused", () => {
  const F = chain("rerun-pass", 2), rid = JSON.parse(F.resultBytes).run_id;
  const v1 = JSON.parse(F.predecessor.valuesBytes), v2 = JSON.parse(F.valuesBytes);
  assert.deepEqual(Object.keys(v1).filter((k) => canonicalJSON(v1[k]) !== canonicalJSON(v2[k])).sort(), ["decided_at", "snapshot_minute_utc"]);
  // The re-run's values changed in one more field, every hash and ledger record re-made to agree with it.
  const changed = (fn) => {
    const v = fn({ ...v2 }), d = JSON.parse(F.derivedBytes), r = JSON.parse(F.resultBytes), vs = sha(canonicalJSON(v));
    d.values_sha256 = r.values_sha256 = vs;
    r.derived_sha256 = sha(J(d));
    let L = edit(F.ledger, `${rid}.attempt-2.json`, (o) => ({ ...o, values_sha256: vs }));
    L = edit(L, `${rid}.attempt-2.result.json`, (o) => ({ ...o, values_sha256: vs, derived_sha256: r.derived_sha256, result_sha256: lsrResultSha256(r) }));
    return { ...F, resultBytes: J(r), derivedBytes: J(d), valuesBytes: J(v), ledger: L };
  };
  probeRefused(changed((v) => ({ ...v, fetch_event_commits: "record" })), "RERUN_VALUES");
  probeRefused(changed((v) => ({ ...v, open_set_change: "inconclusive" })), "RERUN_VALUES");
  probeRefused(changed((v) => ({ ...v, engine_change_rule: "refreeze" })), "RERUN_VALUES");
  // Only the minute and its decision time changed (the chain as written): credited.
  assert.equal(probe(F).result, "pass");
});

// ── Round 44: Dot's BLOCKING R44-M (OMN-FP-1797594988860-d30753f6), as a regression test ─────────────────────────────
// At 4db5c20 a row whose live value was deleted (or null, -1, "0", {}, 0.5), relabelled DIFFERS with the outcome FAIL
// and a matching run ledger, was credited as a valid FAIL receipt. Every case below is credited there and refused here.
test("[R44-M] a row missing either value, or with a value outside the frozen field's format, is refused before any verdict", () => {
  const mk = (edit) => real("D1-match", { capture: () => null, result: (r) => { edit(r.rows); r.outcome = "FAIL"; return r; } });
  const dropLive = (rows) => { delete rows[0].live; rows[0].verdict = "DIFFERS"; };
  // Dot's probe M and M2-M6 (row 1 is milestones "2/4").
  probeRefused(mk(dropLive), "BAD_ROW");
  for (const val of [null, -1, "0", {}, 0.5]) probeRefused(mk((rows) => { rows[0].live = val; rows[0].verdict = "DIFFERS"; }), "BAD_ROW");
  // The derived side too, and each field's own format.
  const at = (field, i = 0) => (rows) => rows.findIndex((x, k) => x.field === field && k >= i);
  const set = (field, side, val) => mk((rows) => { const k = at(field)(rows); rows[k][side] = val; rows[k].verdict = "DIFFERS"; });
  probeRefused(mk((rows) => { delete rows[0].derived; rows[0].verdict = "DIFFERS"; }), "BAD_ROW");
  for (const val of ["3/2", "1/", "01/4", " 2/4", 2]) probeRefused(set("milestones", "live", val), "BAD_ROW");
  for (const val of ["3", -1, 1.5, null]) probeRefused(set("live_claims", "live", val), "BAD_ROW");
  for (const val of ["", " ", "wait-for-run 0", "wait-for-run 9", "wait for run", "wait-for-run 3 ", 3]) probeRefused(set("next_action", "live", val), "BAD_ROW");
  // A well-formed disagreement is still a FAIL (the instrument's own D2 demo, and a synthetic real one).
  const { captureBytes, ...d2 } = demo("D2-one-field-differs");
  assert.equal(probe(d2).result, "fail");
  const f = mk((rows) => { rows[0].live = "1/4"; rows[0].verdict = "DIFFERS"; });
  assert.equal(probe(f).result, "fail");
  const ok = real("D1-match", { capture: () => null });
  assert.equal(probe(ok).result, "pass");
});
