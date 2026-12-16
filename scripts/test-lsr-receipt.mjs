// Live-state rebuild, milestone 2 (OMN-WORK-1797365009042-d42872fd): the live-state-rebuild-001 verifier and its
// converter from the instrument's result file to a receipt (scripts/lib/lsr-crediting.mjs, `open-work-curator.mjs
// lsr-receipt`). Round 42 item 8A, Claude Duet (Anthropic, Claude), 16 Dec 2026; curator-prompted; initiated by xz.
// $0, no network, no key. The demonstration files in scripts/fixtures/lsr-crediting/ are the instrument's own demos at
// 3bd0e8b (draft PR #323), rebuilt byte for byte by build-fixtures.mjs; all TEST-ONLY. The "real" files here are
// SYNTHETIC: a demo with its TEST-ONLY marks removed and its hashes recomputed, to test the non-TEST-ONLY path only.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-receipt.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import * as W from "../api/_work.js";
import { validateCompletion } from "../api/_work-completion.js";
import { LIVE_STATE_REBUILD_VERIFIER, LSR_PROBLEM_ID, canonicalJSON, checkLsrResult, lsrReceipt } from "./lib/lsr-crediting.mjs";
import { RUN_VERIFIERS, isTestOnlyReceipt } from "./lib/run-crediting.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const D = "scripts/fixtures/lsr-crediting/";
const INST = JSON.parse(readFileSync(path.join(D, "INSTRUMENT.TEST-ONLY.json"), "utf8"));
const NAMES = [...new Set(readdirSync(D).filter((f) => f.endsWith(".result.TEST-ONLY.json")).map((f) => f.replace(".result.TEST-ONLY.json", "")))].sort();
const demo = (name) => ({ resultBytes: readFileSync(path.join(D, `${name}.result.TEST-ONLY.json`)), derivedBytes: readFileSync(path.join(D, `${name}.derived.TEST-ONLY.json`)), valuesBytes: readFileSync(path.join(D, `${name}.values.TEST-ONLY.json`)) });
const pinsOf = (f) => ({ instrument_sha256: INST.instrument_sha256, values_sha256: JSON.parse(f.resultBytes).values_sha256, rule_engine_commit: INST.rule_engine_commit });
const SUBJECT = { claim_event_id: "OMN-WE-1797455000000-0c1a1a00", footprint_id: "OMN-FP-1797455000000-0f0f0f00", content_sha256: sha("rehearsal claim") };
let ms = 1797455000000;
const AT = "2026-12-15T15:01:00.000Z";
const build = (f, extra = {}) => lsrReceipt({ ...f, pins: "pins" in extra ? extra.pins : pinsOf(f), subject: SUBJECT, id: W.mintReceiptId(++ms, randomBytes(4)), executedAt: AT, ...extra });
const refused = (f, code, extra) => assert.throws(() => build(f, extra), (e) => { assert.equal(e.code, code, e.message); return true; });
const B = (o) => Buffer.from(canonicalJSON(o) + "\n");

/** A variant of a demo: edit the parsed result, derived and values objects; every hash that depends on an edited file is
 *  recomputed unless `keep` names it, so each test breaks exactly one thing. `real` removes every TEST-ONLY mark
 *  (SYNTHETIC: the non-TEST-ONLY path's test input, not a run). */
function variant(name, { result = (r) => r, derived = (d) => d, values = (v) => v, keep = [], real = false } = {}) {
  const f = demo(name);
  let v = JSON.parse(f.valuesBytes), d = JSON.parse(f.derivedBytes), r = JSON.parse(f.resultBytes);
  if (real) {
    delete v.test_only; delete v.note; d.test_only = false; r.test_only = false;
    for (const k of ["case", "expected", "as_expected", "engine_base", "note"]) delete r[k];
    v.frozen_engine_version = r.frozen_engine_version = "2026.12.15-synthetic";
    if (r.engine_version === "2026.12.15+test-only") r.engine_version = "2026.12.15-synthetic";
  }
  v = values(v);
  const vs = sha(canonicalJSON(v));
  if (!keep.includes("values_sha256")) { d.values_sha256 = vs; r.values_sha256 = vs; }
  d = derived(d);
  const dBytes = B(d);
  if (!keep.includes("derived_sha256")) r.derived_sha256 = sha(dBytes);
  r = result(r);
  return { resultBytes: B(r), derivedBytes: dBytes, valuesBytes: B(v) };
}
const real = (name, o = {}) => variant(name, { ...o, real: true });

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
test("[LSR-1] the instrument's 18 demos: PASS → pass, FAIL → fail, every INCONCLUSIVE refused (CL1); the files are the demos at 3bd0e8b", () => {
  assert.equal(NAMES.length, 18);
  assert.equal(INST.instrument_commit, "3bd0e8ba7ea1f1a0becab9cb3c6346de5af6eeaf");
  const seen = { PASS: 0, FAIL: 0, INCONCLUSIVE: 0 };
  for (const n of NAMES) {
    const f = demo(n), r = JSON.parse(f.resultBytes);
    assert.equal(r.instrument_sha256, INST.instrument_sha256, n);
    assert.equal(sha(canonicalJSON(JSON.parse(f.valuesBytes))), r.values_sha256, `${n}: values file is the one the run hashed`);
    assert.equal(r.expected, r.outcome, `${n}: the demo met its own expectation`);
    seen[r.outcome]++;
    if (r.outcome === "INCONCLUSIVE") { refused(f, "INCONCLUSIVE", { allowTestOnly: true }); continue; }
    const rc = build(f, { allowTestOnly: true });
    assert.equal(rc.result, r.outcome === "PASS" ? "pass" : "fail", n);
    assert.deepEqual(W.validateReceipt(rc), []);
    assert.ok(W.isIntact(rc));
    assert.equal(isTestOnlyReceipt(rc), true, `${n}: a demo's receipt is TEST-ONLY by record-receipt's own check`);
  }
  assert.deepEqual(seen, { PASS: 4, FAIL: 4, INCONCLUSIVE: 10 });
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
  refused(real("D1-match", { result: (r) => ({ ...r, rows: r.rows.map((x, i) => (i ? x : { ...x, live: "something else" })) }) }), "RESULT_MISMATCH");
  // A row's derived value that is not the sealed triple's (live changed too, so the verdict still reads EQUAL).
  refused(real("D1-match", { result: (r) => ({ ...r, rows: r.rows.map((x, i) => (i ? x : { ...x, derived: "made up", live: "made up" })) }) }), "RESULT_MISMATCH");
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
  const rc = build(real("D14-engine-changed"));
  assert.equal(rc.result, "fail");
  assert.match(rc.scope_note, /not the frozen/);
  refused(real("D14-engine-changed", { result: (r) => ({ ...r, engine_changed: false }) }), "RESULT_MISMATCH");
  refused(real("D14-engine-changed", { values: (v) => ({ ...v, engine_change_rule: "refreeze" }), result: (r) => ({ ...r, engine_change_disposition: "refreeze" }) }), "RESULT_MISMATCH");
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
    result: (r) => { const t = `${minute.slice(0, 16)}:05.000Z`; return { ...r, snapshot_minute_utc: minute, attempt: 2, rerun_of_values_sha256: "c".repeat(64), first_snapshot_minute_utc: "2026-12-15T15:00Z", rerun_deadline_utc: deadline, started_at: t, sealed_at: t, snapshot_read_at: t, snapshot_done_at: t }; },
  });
  assert.equal(build(rerun("2026-12-16T15:00Z"), { executedAt: "2026-12-16T15:01:00.000Z" }).result, "pass");
  refused(rerun("2026-12-16T15:00Z", "2026-12-18T15:00:00.000Z"), "RERUN", { executedAt: "2026-12-16T15:01:00.000Z" });
  refused(rerun("2026-12-17T15:01Z"), "RERUN", { executedAt: "2026-12-17T15:02:00.000Z" });
  refused(rerun("2026-12-15T15:00Z"), "RERUN");
});

// ── The receipt ──────────────────────────────────────────────────────────────────────────────────────────────────
test("[LSR-S] subject: the bound claim only, never a hash of a run file or pin", () => {
  const f = real("D1-match");
  for (const h of [sha(f.resultBytes), sha(f.derivedBytes), sha(f.valuesBytes), INST.instrument_sha256]) refused(f, "BAD_SUBJECT", { subject: { ...SUBJECT, content_sha256: h } });
  refused(f, "BAD_SUBJECT", { subject: { ...SUBJECT, claim_event_id: "OMN-WE-1" } });
  refused(f, "BAD_SUBJECT", { subject: null });
});
test("[LSR-R] the receipt: sealed, valid, this verifier; full hashes; every DIFFERS row; never the instrument's label", () => {
  const f = real("D2-one-field-differs"), rc = build(f);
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
  const big = real("D2-one-field-differs", {
    derived: (d) => ({ ...d, sample: ids, problems: ids.map((id) => ({ ...d.problems[1], id })) }),
    result: (r) => {
      const two = r.rows.filter((x) => x.problem === r.sample[1]);
      return { ...r, sample: ids, problems: ids.map((id) => ({ ...r.problems[1], id })), rows: ids.flatMap((id) => two.map((x) => ({ ...x, problem: id }))), snapshot_check: ids.map((id) => ({ ...r.snapshot_check[1], problem: id })), events_reread_check: ids.map((id) => ({ ...r.events_reread_check[1], problem: id })) };
    },
    values: (v) => ({ ...v, sample: ids }),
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
  const ok = derive([claim, review(claim), receiptOn(claim, "D2-one-field-differs")]);
  assert.equal(ok.milestones[M2].met, true, JSON.stringify(ok.milestones[M2]));
  const trap = derive([claim, receiptOn(claim, "D2-one-field-differs"), review(claim)]);
  assert.equal(trap.milestones[M2].met, false);
  assert.ok(trap.history.some((h) => h.effect === "refused" && h.reason === "claim-is-refuted"), JSON.stringify(trap.history));
  assert.equal(derive([claim, receiptOn(claim, "D2-one-field-differs")]).milestones[M2].met, false, "a receipt alone is not enough");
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
  const args = (n, pins = p) => ["lsr-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, f(n, "result"), "--derived", f(n, "derived"), "--values", f(n, "values"), "--instrument-sha256", pins.instrument_sha256, "--values-sha256", pins.values_sha256, "--rule-engine-commit", pins.rule_engine_commit];
  const t = cli(...args("D1-match")); assert.equal(t.status, 1); assert.match(t.stderr, /TEST_ONLY/);
  const i = cli(...args("D3-fetch-fails-while-another-differs"), "--allow-test-only"); assert.equal(i.status, 1); assert.match(i.stderr, /INCONCLUSIVE/);
  const m = cli(...args("D1-match", { ...p, values_sha256: "a".repeat(64) }), "--allow-test-only"); assert.equal(m.status, 1); assert.match(m.stderr, /PIN_MISMATCH/);
  const full = args("D1-match");
  for (const o of ["--derived", "--values", "--instrument-sha256", "--values-sha256", "--rule-engine-commit"]) {
    const j = full.indexOf(o), a = [...full.slice(0, j), ...full.slice(j + 2)];
    const r = cli(...a, "--allow-test-only"); assert.equal(r.status, 1); assert.match(r.stderr, new RegExp(`${o} is required; it has no default`));
  }
  // The real path: a synthetic real result for another problem, and the same files named TEST-ONLY.
  const dir = mkdtempSync(path.join(tmpdir(), "lsr-"));
  const s = real("D1-match"), sp = pinsOf(s);
  const put = (n, b) => { const q = path.join(dir, n); writeFileSync(q, b); return q; };
  const pin = ["--instrument-sha256", sp.instrument_sha256, "--values-sha256", sp.values_sha256, "--rule-engine-commit", sp.rule_engine_commit];
  const w = cli("lsr-receipt", "OMN-WORK-1797116463362-bd01c71a", SUBJECT.claim_event_id, put("result.json", s.resultBytes), "--derived", put("derived.json", s.derivedBytes), "--values", put("values.json", s.valuesBytes), ...pin);
  assert.equal(w.status, 1); assert.match(w.stderr, /WRONG_PROBLEM/);
  const n = cli("lsr-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, put("result.TEST-ONLY.json", s.resultBytes), "--derived", path.join(dir, "derived.json"), "--values", path.join(dir, "values.json"), ...pin);
  assert.equal(n.status, 1); assert.match(n.stderr, /TEST_ONLY: result\.TEST-ONLY\.json is named as a TEST-ONLY/);
  // record-receipt refuses a demo's receipt without --allow-test-only, before reading the public record.
  const rc = lsrReceipt({ ...demo("D1-match"), pins: p, allowTestOnly: true, subject: SUBJECT, id: W.mintReceiptId(++ms, randomBytes(4)), executedAt: AT });
  const rr = cli("record-receipt", LSR_PROBLEM_ID, SUBJECT.claim_event_id, put("work-receipt.json", JSON.stringify(rc, null, 2) + "\n"));
  assert.equal(rr.status, 1); assert.match(rr.stderr, /TEST_ONLY/);
  rmSync(dir, { recursive: true, force: true });
});

// ── The local engine rehearsal (item 8A (c)) ─────────────────────────────────────────────────────────────────────
test("[LSR-LE] scripts/local-engine.mjs --live-state-rehearsal: PASS and FAIL receipts each meet M2 on a local copy; the refusals hold", () => {
  const r = spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/local-engine.mjs", "--no-demo", "--port", "0", "--live-state-rehearsal", D, "--exit-after-rehearsal"], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /milestone 2 \(pass\): met=true/);
  assert.match(r.stdout, /milestone 2 \(fail\): met=true/);
  for (const what of ["INCONCLUSIVE \\(D3\\): INCONCLUSIVE", "TEST-ONLY on the real path .*: TEST_ONLY", "a values pin .*: PIN_MISMATCH", "an instrument pin .*: PIN_MISMATCH", "a rule engine commit .*: PIN_MISMATCH"]) assert.match(r.stdout, new RegExp(`refused ${what}`));
  assert.doesNotMatch(r.stdout, /NOT REFUSED/);
});
