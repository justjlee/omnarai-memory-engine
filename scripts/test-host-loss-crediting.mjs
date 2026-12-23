// Host loss, milestone 2: tests of the crediting path (scripts/lib/host-loss-crediting.mjs, scripts/host-loss-credit.mjs,
// the TEST-ONLY local-engine rehearsal). Round 48 item 9A; Claude chat (Anthropic, Claude Opus 5.5), 20 Dec 2026;
// curator-prompted; initiated by xz. Hermetic: global fetch refuses and is checked unused; no key, no model.
//   node --test scripts/test-host-loss-crediting.mjs
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-host-loss-crediting.mjs   (network blocked)
// Fault cases are named HLC-<area>-<n>; every refusal asserts its code.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { HOST_LOSS_VERIFIER, HOST_LOSS_PROBLEM_ID, checkHostLossRun, hostLossReceipt, checkPins } from "./lib/host-loss-crediting.mjs";
import { loadInstrument, instrumentManifest } from "./lib/host-loss-crediting-instrument.mjs";
import { fixture, realShaped, wide, FIXTURE_IDS, M1_ACT } from "./lib/host-loss-crediting-fixtures.mjs";
import { RUN_VERIFIERS, isTestOnlyReceipt } from "./lib/run-crediting.mjs";
import { canonicalJson, instrumentSha256 } from "./lib/host-loss-core.mjs";
import { validateReceipt, isIntact } from "../api/_work.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FX = join(ROOT, "scripts/fixtures/host-loss-crediting");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const B = (s) => Buffer.from(s, "utf8");
let fetchCalls = 0;
globalThis.fetch = async () => { fetchCalls++; throw new Error("network refused in the crediting tests"); };

const INS = await loadInstrument(ROOT);
const SUBJECT = { claim_event_id: "OMN-WE-1799100000000-0c1a1a00", footprint_id: "OMN-FP-1799100000000-0f0f0f00", content_sha256: sha("TEST-ONLY bound claim") };
const RID = "OMN-VR-1799100000001-00000001", AT = "2027-01-21T00:00:00.000Z";
const inp = (f, extra = {}) => ({ receiptBytes: f.receipt, valuesBytes: f.values, filesBytes: f.files, freezeBytes: f.freeze, captureBytes: f.capture, logBytes: f.log, pinsBytes: f.pins, instrument: INS, ...extra });
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
const refused = (input, want) => assert.equal(code(() => checkHostLossRun(input)), want);
const build = (input) => hostLossReceipt({ ...input, subject: SUBJECT, id: RID, executedAt: AT });
const J = (b) => JSON.parse(Buffer.from(b).toString("utf8"));
const edited = (bytes, fn) => { const o = J(bytes); fn(o); return B(canonicalJson(o)); };
// Re-pin after editing an input, so the edited bytes reach the check under test (not the pin check).
const repin = (f, edit = {}) => ({ ...f, pins: edited(f.pins, (p) => Object.assign(p, { freeze_sha256: sha(f.freeze), capture_sha256: sha(f.capture), capture_log_sha256: sha(f.log) }, edit)) });

const T = { pass: fixture(FIXTURE_IDS.pass, INS), fail: fixture(FIXTURE_IDS.fail, INS), inc: fixture(FIXTURE_IDS.inconclusive, INS), replay: fixture(FIXTURE_IDS.replay, INS) };
const R = { pass: realShaped("HL-F01", INS), fail: realShaped("HL-F02", INS), inc: realShaped("HL-F07", INS) };

// ── the verifier and its registration ────────────────────────────────────────────────────────────────────────────
test("[HLC-V-1] host-loss-001: deterministic-test, data-only, US$0, method host-loss-credit/1, in RUN_VERIFIERS", () => {
  assert.equal(HOST_LOSS_VERIFIER.id, "host-loss-001");
  assert.equal(HOST_LOSS_VERIFIER.kind, "deterministic-test");
  assert.equal(HOST_LOSS_VERIFIER.lineage_id, null);
  assert.deepEqual(HOST_LOSS_VERIFIER.method, { name: "host-loss-receipt-to-receipt", version: "host-loss-credit/1" });
  assert.equal(HOST_LOSS_VERIFIER.runs_where, "data-only");
  assert.equal(HOST_LOSS_VERIFIER.cost_per_check_usd, 0);
  assert.equal(RUN_VERIFIERS["host-loss-001"], HOST_LOSS_VERIFIER);
  assert.ok(HOST_LOSS_VERIFIER.description.includes(HOST_LOSS_PROBLEM_ID));
});
test("[HLC-V-2] the live problem's milestone 2 names verifier host-loss-001 (the rebuilt completion fixture)", () => {
  const live = JSON.parse(readFileSync(join(FX, "host-loss-r1-completion.json"), "utf8"));
  assert.deepEqual(live.completion.milestones[1].requires[0], { kind: "answered_by_run", verifier_id: "host-loss-001", answers: ["pass", "fail"], reviews_required: 0 });
});
test("[HLC-V-3] the loader hashes the instrument itself: the same sha256 as #370's instrumentSha256 (5d4bcc4c… at bce07fd)", () => {
  assert.equal(INS.sha256, instrumentSha256().sha256);
  assert.equal(instrumentManifest(ROOT).sha256, INS.sha256);
});
test("[HLC-V-4] the loader requires a root (no default)", async () => {
  await assert.rejects(loadInstrument(undefined), (e) => e.code === "INSTRUMENT_MISMATCH");
  await assert.rejects(loadInstrument(""), (e) => e.code === "INSTRUMENT_MISMATCH");
});

// ── fixtures: #370's own rehearsal outputs ───────────────────────────────────────────────────────────────────────
test("[HLC-FX-1] committed fixtures equal the builder's, and each receipt is #370's rehearse receipt (build --check)", () => {
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/build-host-loss-crediting-fixtures.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /committed fixtures match/);
  for (const [k, id] of Object.entries(FIXTURE_IDS)) assert.equal(readFileSync(join(FX, id, "receipt.TEST-ONLY.json"), "utf8"), T[{ pass: "pass", fail: "fail", inconclusive: "inc", replay: "replay" }[k]].receipt.toString("utf8"));
});
test("[HLC-FX-2] fixture verdicts: HL-F01 PASS, HL-F02 FAIL, HL-F07 INCONCLUSIVE, HL-F40 PASS (attempt 2), all test_only", () => {
  assert.deepEqual([J(T.pass.receipt).verdict, J(T.fail.receipt).verdict, J(T.inc.receipt).verdict, J(T.replay.receipt).verdict], ["PASS", "FAIL", "INCONCLUSIVE", "PASS"]);
  assert.equal(J(T.replay.receipt).attempt, 2);
  for (const f of Object.values(T)) assert.equal(J(f.receipt).test_only, true);
});

// ── answers ──────────────────────────────────────────────────────────────────────────────────────────────────────
test("[HLC-A-1] TEST-ONLY PASS (HL-F01) -> a sealed pass receipt, TEST-ONLY by record-receipt's own check", () => {
  const r = build(inp(T.pass, { allowTestOnly: true }));
  assert.equal(r.result, "pass"); assert.deepEqual(validateReceipt(r), []); assert.ok(isIntact(r));
  assert.ok(isTestOnlyReceipt(r)); assert.match(r.scope_note, /^\[TEST-ONLY, not study evidence\]/);
});
test("[HLC-A-2] TEST-ONLY FAIL (HL-F02) -> a sealed fail receipt", () => assert.equal(build(inp(T.fail, { allowTestOnly: true })).result, "fail"));
test("[HLC-A-3] INCONCLUSIVE (HL-F07) is never a receipt, rehearsal or real path", () => {
  refused(inp(T.inc, { allowTestOnly: true }), "INCONCLUSIVE");
  refused(inp(R.inc), "INCONCLUSIVE");
  assert.equal(code(() => build(inp(T.inc, { allowTestOnly: true }))), "INCONCLUSIVE");
});
test("[HLC-A-3b] a receipt whose rows are INCONCLUSIVE but whose verdict says FAIL -> VERDICT_MISMATCH (never a fail answer)", () => {
  refused(inp(T.inc, { receiptBytes: edited(T.inc.receipt, (r) => { r.verdict = "FAIL"; }), allowTestOnly: true }), "VERDICT_MISMATCH");
});
test("[HLC-A-4] real-shaped PASS and FAIL convert on the real path; the receipt is not TEST-ONLY", () => {
  const p = build(inp(R.pass)), f = build(inp(R.fail));
  assert.deepEqual([p.result, f.result], ["pass", "fail"]);
  assert.ok(!isTestOnlyReceipt(p) && !isTestOnlyReceipt(f));
});
test("[HLC-A-5] attempt 2 (HL-F40) converts only with HL-F01's attempt-1 receipt beside it", () => {
  assert.equal(build(inp(T.replay, { predecessorBytes: T.pass.receipt, allowTestOnly: true })).result, "pass");
  refused(inp(T.replay, { allowTestOnly: true }), "PREDECESSOR");
});
test("[HLC-A-6] the receipt is deterministic: same inputs, id and time -> the same sealed bytes", () => {
  assert.equal(JSON.stringify(build(inp(R.pass))), JSON.stringify(build(inp(R.pass))));
});

// ── V1: pins ─────────────────────────────────────────────────────────────────────────────────────────────────────
for (const [n, k, want] of [[1, "freeze_sha256", "WRONG_FREEZE"], [2, "capture_sha256", "WRONG_CAPTURE"], [3, "capture_log_sha256", "WRONG_CAPTURE_LOG"], [4, "instrument_sha256", "INSTRUMENT_MISMATCH"]]) {
  test(`[HLC-V1-${n}] a ${k} that is not the pinned one -> ${want}`, () => refused(inp(R.pass, { pinsBytes: edited(R.pass.pins, (p) => { p[k] = sha(`another ${k}`); }) }), want));
}
test("[HLC-V1-5] another scenario's receipt with these inputs -> INPUT_MISMATCH", () => refused(inp(R.pass, { receiptBytes: R.fail.receipt }), "INPUT_MISMATCH"));
test("[HLC-V1-6] another scenario's capture under its own pin -> INPUT_MISMATCH (the receipt names the capture it scored)", () => {
  const f = repin({ ...R.pass, capture: R.fail.capture });
  refused(inp(f), "INPUT_MISMATCH");
});
test("[HLC-V1-7] an instrument object whose sha256 is not the pin -> INSTRUMENT_MISMATCH", () => refused(inp(R.pass, { instrument: { ...INS, sha256: sha("x") } }), "INSTRUMENT_MISMATCH"));
test("[HLC-V1-8] no instrument -> INSTRUMENT_MISMATCH", () => refused(inp(R.pass, { instrument: null }), "INSTRUMENT_MISMATCH"));
test("[HLC-V1-9] the freeze binds other values (re-pinned freeze) -> INPUT_MISMATCH before the freeze check", () => {
  const f = repin({ ...R.pass, freeze: R.fail.freeze });
  // HL-F02's freeze equals HL-F01's: only the capture differs between them, so this is the same freeze. Use a freeze
  // that names other values instead.
  const other = edited(R.pass.freeze, (z) => { z.values_sha256 = sha("other values"); });
  refused(inp(repin({ ...R.pass, freeze: other })), "INPUT_MISMATCH");
  assert.equal(sha(f.freeze), sha(R.pass.freeze));
});

// ── V2: recomputed, never trusted ────────────────────────────────────────────────────────────────────────────────
const tamper = (fn, f = R.pass) => inp(f, { receiptBytes: edited(f.receipt, fn) });
test("[HLC-V2-1] verdict PASS rewritten FAIL -> VERDICT_MISMATCH", () => refused(tamper((r) => { r.verdict = "FAIL"; }), "VERDICT_MISMATCH"));
test("[HLC-V2-2] verdict FAIL rewritten PASS -> VERDICT_MISMATCH", () => refused(tamper((r) => { r.verdict = "PASS"; }, R.fail), "VERDICT_MISMATCH"));
test("[HLC-V2-3] a LOST row rewritten RECOVERED (no witness) -> ROW_MISMATCH", () => refused(tamper((r) => { r.rows.find((x) => x.outcome === "LOST").outcome = "RECOVERED"; }, R.fail), "ROW_MISMATCH"));
test("[HLC-V2-4] counts.recovered raised -> COUNTS_MISMATCH", () => refused(tamper((r) => { r.counts.recovered += 1; }, R.fail), "COUNTS_MISMATCH"));
test("[HLC-V2-5] floor rewritten -> FLOOR_MISMATCH", () => refused(tamper((r) => { r.floor = { p: 1, q: 2 }; }, R.fail), "FLOOR_MISMATCH"));
test("[HLC-V2-6] row_rule rewritten -> ROW_RULE_MISMATCH", () => refused(tamper((r) => { r.row_rule = "each_hosting_group_per_file"; }), "ROW_RULE_MISMATCH"));
test("[HLC-V2-7] the FLOOR reason's arithmetic rewritten -> VERDICT_MISMATCH", () => refused(tamper((r) => { r.reasons[0].detail = r.reasons[0].detail.replace(">=", "<"); }), "VERDICT_MISMATCH"));
test("[HLC-V2-8] a second reason added -> VERDICT_MISMATCH", () => refused(tamper((r) => { r.reasons.push({ code: "NOTE", detail: "x" }); }), "VERDICT_MISMATCH"));
test("[HLC-V2-9] a witness url not in the capture -> WITNESS_NOT_CAPTURED", () => refused(tamper((r) => { r.rows[0].witness.url = "https://elsewhere.example.invalid/x"; }), "WITNESS_NOT_CAPTURED"));
test("[HLC-V2-10] a witness sha256 changed, everything else consistent -> RESCORE_MISMATCH", () => refused(tamper((r) => { r.rows[0].witness.sha256 = sha("other bytes"); }), "RESCORE_MISMATCH"));
test("[HLC-V2-11] a duplicated row -> DUPLICATE_ROW", () => refused(tamper((r) => { r.rows.push(r.rows[0]); }), "DUPLICATE_ROW"));
test("[HLC-V2-12] a dropped row with counts lowered to match -> RESCORE_MISMATCH", () => refused(tamper((r) => { r.rows.pop(); r.counts.eligible_rows--; r.counts.recovered--; r.reasons[0].detail = `q*RECOVERED = 1*${r.counts.recovered} = ${r.counts.recovered} >= p*eligible = 1*${r.counts.eligible_rows} = ${r.counts.eligible_rows}`; }), "RESCORE_MISMATCH"));
test("[HLC-V2-13] the receipt's bytes with a trailing newline added (same JSON) -> RESCORE_MISMATCH (byte for byte)", () => refused(inp(R.pass, { receiptBytes: Buffer.concat([R.pass.receipt, B("\n")]) }), "RESCORE_MISMATCH"));
test("[HLC-V2-14] the receipt re-serialized compactly (same JSON) -> RESCORE_MISMATCH", () => refused(inp(R.pass, { receiptBytes: B(JSON.stringify(J(R.pass.receipt))) }), "RESCORE_MISMATCH"));
test("[HLC-V2-15] a negative's why rewritten to another negative -> RESCORE_MISMATCH", () => refused(tamper((r) => { const n = r.rows.find((x) => x.negatives.length).negatives[0]; n.why = n.why === "HTTP_410" ? "HTTP_404" : "HTTP_410"; }, R.fail), "RESCORE_MISMATCH"));
test("[HLC-V2-16] a row with no lookups at all claims LOST -> RESCORE_MISMATCH (re-score has its negatives)", () => refused(tamper((r) => { const x = r.rows.find((y) => y.outcome === "LOST"); x.negatives = []; }, R.fail), "RESCORE_MISMATCH"));
test("[HLC-V2-17] test_only flipped false on a TEST-ONLY receipt (rehearsal allowed) -> RESCORE_MISMATCH", () => refused(inp(T.pass, { receiptBytes: edited(T.pass.receipt, (r) => { r.test_only = false; }), allowTestOnly: true }), "RESCORE_MISMATCH"));

// ── V4: every TEST-ONLY mark, one at a time, on the real path ────────────────────────────────────────────────────
const marks = [
  ["values test_only", (f) => repin({ ...f, values: edited(f.values, (v) => { v.test_only = true; }) })],
  ["capture log test_only", (f) => repin({ ...f, log: edited(f.log, (l) => { l.test_only = true; }) })],
  ["capture log network fake", (f) => repin({ ...f, log: edited(f.log, (l) => { l.network = "fake:HL-F01"; }) })],
  ["capture log clock fixed", (f) => repin({ ...f, log: edited(f.log, (l) => { l.clock = "fixed:2027-01-07T00:00:00Z"; }) })],
  ["pins test_only", (f) => ({ ...f, pins: edited(f.pins, (p) => { p.test_only = true; }) })],
  ["the TEST-ONLY fixture itself", () => T.pass],
];
for (const [i, [what, mk]] of marks.entries()) test(`[HLC-V4-${i + 1}] ${what} on the real path -> refused`, () => {
  const c = code(() => checkHostLossRun(inp(mk(R.pass))));
  // A marked values file no longer matches the receipt's inputs: refused before the mark (INPUT_MISMATCH) is also a refusal.
  assert.ok(["TEST_ONLY", "INPUT_MISMATCH"].includes(c), c);
});
test("[HLC-V4-7] each mark alone is named: log network fake -> TEST_ONLY (inputs untouched)", () => refused(inp(repin({ ...R.pass, log: edited(R.pass.log, (l) => { l.network = "fake:x"; }) })), "TEST_ONLY"));
test("[HLC-V4-8] a .test host in the capture -> TEST_ONLY (built by renaming one host back)", () => {
  const f = realShaped("HL-F01", INS);
  const cap = edited(f.capture, (c) => { c.copies[0].redirect_chain = ["https://hop.example.test/x"]; });
  const r = edited(f.receipt, (x) => { x.inputs.capture_sha256 = sha(cap); });
  const log = edited(f.log, (l) => { l.capture_sha256 = sha(cap); });
  refused(inp(repin({ ...f, capture: cap, receipt: r, log })), "TEST_ONLY");
});
test("[HLC-V4-9] a rehearsal's TEST-ONLY receipt names its marks", () => {
  const r = build(inp(T.pass, { allowTestOnly: true }));
  assert.match(r.limitations[0], /^TEST-ONLY: .*Marks: .*test_only/);
});

// ── V5: time order ───────────────────────────────────────────────────────────────────────────────────────────────
test("[HLC-V5-1] the curator's act before the freeze was written -> BAD_TIME", () => refused(inp(R.pass, { pinsBytes: edited(R.pass.pins, (p) => { p.m1_act_at = "2027-01-03T00:00:00Z"; }) }), "BAD_TIME"));
test("[HLC-V5-2] the capture started before the curator's act -> BAD_TIME", () => refused(inp(R.pass, { pinsBytes: edited(R.pass.pins, (p) => { p.m1_act_at = "2027-01-06T13:00:00Z"; }) }), "BAD_TIME"));
test("[HLC-V5-3] attempt 1 scored after the final deadline -> LATE", () => refused(tamper((r) => { r.executed_at = "2027-01-31T00:00:01Z"; }), "LATE"));
test("[HLC-V5-4] attempt 2 scored after the retry cutoff -> LATE", () => refused(inp(T.replay, { receiptBytes: edited(T.replay.receipt, (r) => { r.executed_at = "2027-01-20T00:00:01Z"; }), predecessorBytes: T.pass.receipt, allowTestOnly: true }), "LATE"));
test("[HLC-V5-5] scored before the capture ended -> BAD_TIME", () => refused(tamper((r) => { r.executed_at = "2027-01-06T00:00:00Z"; }), "BAD_TIME"));
test("[HLC-V5-6] the capture log ends before it starts -> BAD_TIME", () => refused(inp(repin({ ...R.pass, log: edited(R.pass.log, (l) => { l.started_at = "2027-01-07T00:00:01Z"; }) })), "BAD_TIME"));
test("[HLC-V5-7] the crediting receipt written before the run was scored -> BAD_TIME", () => assert.equal(code(() => hostLossReceipt({ ...inp(R.pass), subject: SUBJECT, id: RID, executedAt: "2027-01-09T00:00:00Z" })), "BAD_TIME"));

// ── Field 7's one replay ─────────────────────────────────────────────────────────────────────────────────────────
const RP = (pred, extra = {}) => inp(T.replay, { predecessorBytes: pred, allowTestOnly: true, ...extra });
test("[HLC-R-1] attempt 1 with a predecessor -> PREDECESSOR", () => refused(inp(T.pass, { predecessorBytes: T.pass.receipt, allowTestOnly: true }), "PREDECESSOR"));
test("[HLC-R-2] a predecessor that is attempt 2 -> PREDECESSOR", () => refused(RP(T.replay.receipt), "PREDECESSOR"));
test("[HLC-R-3] a predecessor on other inputs (HL-F02's capture) -> PREDECESSOR", () => refused(RP(T.fail.receipt), "PREDECESSOR"));
test("[HLC-R-4] a predecessor scored after the replay -> PREDECESSOR", () => refused(RP(edited(T.pass.receipt, (r) => { r.executed_at = "2027-01-19T00:00:01Z"; })), "PREDECESSOR"));
test("[HLC-R-5] a malformed predecessor -> BAD_RECEIPT", () => refused(RP(edited(T.pass.receipt, (r) => { delete r.rows; })), "BAD_RECEIPT"));
test("[HLC-R-6] a predecessor with a duplicate key -> DUPLICATE_KEY", () => refused(RP(B(T.pass.receipt.toString().replace("{\n", '{\n  "attempt": 1,\n'))), "DUPLICATE_KEY"));

// ── the subject (trap 1) ─────────────────────────────────────────────────────────────────────────────────────────
for (const [i, k] of ["values", "files", "freeze", "capture", "log", "receipt"].entries()) test(`[HLC-S-${i + 1}] a subject whose content_sha256 is the ${k} file's hash -> BAD_SUBJECT`, () => {
  assert.equal(code(() => hostLossReceipt({ ...inp(R.pass), subject: { ...SUBJECT, content_sha256: sha(R.pass[k]) }, id: RID, executedAt: AT })), "BAD_SUBJECT");
});
for (const [i, [what, s]] of [["missing footprint_id", { claim_event_id: SUBJECT.claim_event_id, content_sha256: SUBJECT.content_sha256 }], ["an extra key", { ...SUBJECT, problem_id: HOST_LOSS_PROBLEM_ID }], ["a bad claim id", { ...SUBJECT, claim_event_id: "OMN-WE-1" }], ["null", null], ["upper-case hash", { ...SUBJECT, content_sha256: SUBJECT.content_sha256.toUpperCase() }]].entries())
  test(`[HLC-S-${i + 7}] subject with ${what} -> BAD_SUBJECT`, () => assert.equal(code(() => hostLossReceipt({ ...inp(R.pass), subject: s, id: RID, executedAt: AT })), "BAD_SUBJECT"));
test("[HLC-S-12] a malformed receipt id -> BAD_ID", () => assert.equal(code(() => hostLossReceipt({ ...inp(R.pass), subject: SUBJECT, id: "OMN-VR-1", executedAt: AT })), "BAD_ID"));

// ── V6: every row in the receipt ─────────────────────────────────────────────────────────────────────────────────
test("[HLC-V6-1] every row's outcome and what it maps to is in the receipt; the floor arithmetic is in the scope note", () => {
  const r = build(inp(R.fail)), all = r.limitations.join("\n");
  for (const row of J(R.fail.receipt).rows) assert.ok(all.includes(`${row.file_id} @${row.removed_group}: ${row.outcome}`), row.file_id);
  assert.match(all, /Rows \(V6\), each -> fail: /);
  assert.match(r.scope_note, /q\*RECOVERED = 1\*1 = 1 < p\*eligible = 1\*2 = 2/);
});
test("[HLC-V6-2] 40 rows with long path ids, a third LOST, fit in one receipt", () => {
  const r = build(inp(wide(40, INS, { lost: (i) => i % 3 === 0 })));
  assert.equal(r.result, "fail"); assert.ok(r.limitations.length <= 12);
  assert.equal(r.limitations.join("|").match(/sensitivity-provenance-\d\d\.json @/g).length, 40);
});
test("[HLC-V6-3] 40 rows, every one LOST, fit in one receipt", () => {
  const r = build(inp(wide(40, INS, { lost: () => true })));
  assert.equal(r.result, "fail"); assert.equal(r.limitations.join("|").match(/: LOST: /g).length, 40);
});
test("[HLC-V6-4] 120 rows do not fit -> TOO_MANY_ROWS (never a receipt that leaves rows out)", () => assert.equal(code(() => build(inp(wide(120, INS, { lost: () => true })))), "TOO_MANY_ROWS"));
test("[HLC-V6-5] on the real path, a copied file id spelling TEST-ONLY is escaped, so record-receipt reads only this converter's mark", () => {
  const r = build(inp(wide(2, INS, { idOf: (i) => `data/TEST-ONLY-named-${i}.json` })));
  assert.ok(!isTestOnlyReceipt(r)); assert.match(r.limitations.join(" "), /TEST\\u002dONLY-named-0/);
});

// ── (c) the malformed-input sweep: every field the converter reads, one test per case ─────────────────────────────
const sweepReceipt = [
  ["format", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_FORMAT"], ["number", 1, "BAD_FORMAT"], ["another version", "host-loss-receipt/2", "BAD_FORMAT"]]],
  ["test_only", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_RECEIPT"], ["string", "false", "BAD_RECEIPT"]]],
  ["executed_at", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_TIME"], ["not UTC", "2027-01-10 00:00:00", "BAD_TIME"], ["an offset", "2027-01-10T00:00:00+01:00", "BAD_TIME"], ["day 32", "2027-01-32T00:00:00Z", "BAD_TIME"]]],
  ["attempt", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_ATTEMPT"], ["0", 0, "BAD_ATTEMPT"], ["3", 3, "BAD_ATTEMPT"], ["string 1", "1", "BAD_ATTEMPT"], ["1.5", 1.5, "BAD_ATTEMPT"]]],
  ["inputs", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_RECEIPT"], ["list", [], "BAD_RECEIPT"]]],
  ["floor", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_RECEIPT"], ["p zero", { p: 0, q: 1 }, "BAD_RECEIPT"], ["q string", { p: 1, q: "1" }, "BAD_RECEIPT"], ["extra key", { p: 1, q: 1, r: 1 }, "BAD_RECEIPT"]]],
  ["row_rule", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_RECEIPT"], ["unknown", "per_group", "BAD_RECEIPT"]]],
  ["verdict", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_VERDICT"], ["lower-case", "pass", "BAD_VERDICT"], ["ERROR", "ERROR", "BAD_VERDICT"], ["outside the three", "PARTIAL", "BAD_VERDICT"]]],
  ["reasons", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_RECEIPT"], ["empty", [], "BAD_RECEIPT"], ["a string", "FLOOR", "BAD_RECEIPT"]]],
  ["counts", [["missing", undefined, "BAD_RECEIPT"], ["list", [], "BAD_RECEIPT"], ["negative", { eligible_rows: 2, recovered: -1, lost: 0, inconclusive: 0 }, "BAD_RECEIPT"]]],
  ["rows", [["missing", undefined, "BAD_RECEIPT"], ["null", null, "BAD_RECEIPT"], ["an object", {}, "BAD_RECEIPT"]]],
  ["exclusions", [["missing", undefined, "BAD_RECEIPT"], ["list", [], "BAD_RECEIPT"]]],
];
for (const [key, cases] of sweepReceipt) for (const [what, val, want] of cases) test(`[HLC-C-receipt.${key}] ${what} -> ${want}`, () => refused(tamper((r) => { if (val === undefined) delete r[key]; else r[key] = val; }), want));
test("[HLC-C-receipt.extra] an unknown top-level key -> BAD_RECEIPT", () => refused(tamper((r) => { r.note = "x"; }), "BAD_RECEIPT"));
for (const k of ["values_sha256", "file_list_sha256", "freeze_sha256", "capture_sha256", "instrument_sha256"]) {
  test(`[HLC-C-receipt.inputs.${k}] missing -> BAD_RECEIPT`, () => refused(tamper((r) => { delete r.inputs[k]; }), "BAD_RECEIPT"));
  test(`[HLC-C-receipt.inputs.${k}] upper-case hex -> BAD_RECEIPT`, () => refused(tamper((r) => { r.inputs[k] = r.inputs[k].toUpperCase(); }), "BAD_RECEIPT"));
}
const rowCases = [
  ["file_id missing", (x) => { delete x.file_id; }], ["file_id empty", (x) => { x.file_id = " "; }], ["removed_group null", (x) => { x.removed_group = null; }],
  ["pin_source unknown", (x) => { x.pin_source = "guessed"; }], ["outcome outside the three", (x) => { x.outcome = "PARTIAL"; }], ["outcome null", (x) => { x.outcome = null; }],
  ["witness a string", (x) => { x.witness = "gh"; }], ["witness sha256 short", (x) => { x.witness.sha256 = "ab"; }], ["witness extra key", (x) => { x.witness.proof = null; }],
  ["negatives null", (x) => { x.negatives = null; }], ["unresolved an object", (x) => { x.unresolved = {}; }], ["excluded missing", (x) => { delete x.excluded; }],
  ["excluded negative", (x) => { x.excluded.unproven = -1; }], ["an unknown row key", (x) => { x.note = "x"; }],
];
for (const [what, fn] of rowCases) test(`[HLC-C-receipt.rows] ${what} -> BAD_RECEIPT`, () => refused(tamper((r) => fn(r.rows[0])), "BAD_RECEIPT"));
const lookupCases = [["why unknown", (n) => { n.why = "HTTP_418"; }], ["why an unresolved kind", (n) => { n.why = "TIMEOUT"; }], ["url null on a negative", (n) => { n.url = null; }], ["source_id missing", (n) => { delete n.source_id; }], ["extra key", (n) => { n.at = "x"; }]];
for (const [what, fn] of lookupCases) test(`[HLC-C-receipt.rows.negatives] ${what} -> BAD_RECEIPT`, () => refused(tamper((r) => fn(r.rows.find((x) => x.negatives.length).negatives[0]), R.fail), "BAD_RECEIPT"));
test("[HLC-C-receipt.dup] a duplicate key at the top -> DUPLICATE_KEY", () => refused(inp(R.pass, { receiptBytes: B(R.pass.receipt.toString().replace("{\n", '{\n  "verdict": "FAIL",\n')) }), "DUPLICATE_KEY"));
test("[HLC-C-receipt.dup-deep] a duplicate key inside a row -> DUPLICATE_KEY", () => refused(inp(R.pass, { receiptBytes: B(R.pass.receipt.toString().replace('"file_id": "d1",', '"file_id": "d1",\n      "file_id": "w1",')) }), "DUPLICATE_KEY"));
test("[HLC-C-receipt.proto] a __proto__ key -> BAD_JSON", () => refused(inp(R.pass, { receiptBytes: B(R.pass.receipt.toString().replace("{\n", '{\n  "__proto__": {},\n')) }), "BAD_JSON"));
test("[HLC-C-receipt.bom] a byte-order mark -> BAD_JSON", () => refused(inp(R.pass, { receiptBytes: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), R.pass.receipt]) }), "BAD_JSON"));
test("[HLC-C-receipt.trailing] content after the JSON value -> BAD_JSON", () => refused(inp(R.pass, { receiptBytes: Buffer.concat([R.pass.receipt, B("{}")]) }), "BAD_JSON"));
test("[HLC-C-receipt.utf8] invalid UTF-8 -> BAD_JSON", () => refused(inp(R.pass, { receiptBytes: Buffer.concat([B('{"format":"'), Buffer.from([0xc3, 0x28]), B('"}')]) }), "BAD_JSON"));
test("[HLC-C-receipt.empty] an empty file -> BAD_JSON", () => refused(inp(R.pass, { receiptBytes: B("") }), "BAD_JSON"));
for (const k of ["receiptBytes", "valuesBytes", "filesBytes", "freezeBytes", "captureBytes", "logBytes"]) test(`[HLC-C-missing.${k}] missing -> MISSING_INPUT`, () => refused(inp(R.pass, { [k]: null }), "MISSING_INPUT"));

// pins
const pinCases = [
  ["format", [["missing", undefined], ["null", null], ["another version", "host-loss-crediting-pins/2"]]],
  ["freeze_sha256", [["missing", undefined], ["null", null], ["63 hex", "a".repeat(63)], ["upper-case", "A".repeat(64)]]],
  ["instrument_sha256", [["missing", undefined], ["null", null], ["a number", 7]]],
  ["capture_sha256", [["missing", undefined], ["null", null], ["65 hex", "a".repeat(65)]]],
  ["capture_log_sha256", [["missing", undefined], ["null", null], ["empty", ""]]],
  ["m1_act_event_id", [["missing", undefined], ["null", null], ["a footprint id", "OMN-FP-1799020800000-0000a001"], ["short", "OMN-WE-1"]]],
  ["m1_act_at", [["missing", undefined], ["null", null], ["a date only", "2027-01-04"], ["an offset", "2027-01-04T12:00:00+00:00"]]],
  ["test_only", [["false", false], ["a string", "true"]]],
];
for (const [key, cases] of pinCases) for (const [what, val] of cases) test(`[HLC-C-pins.${key}] ${what} -> BAD_PINS`, () => refused(inp(R.pass, { pinsBytes: edited(R.pass.pins, (p) => { if (val === undefined) delete p[key]; else p[key] = val; }) }), "BAD_PINS"));
test("[HLC-C-pins.extra] an unknown key -> BAD_PINS", () => refused(inp(R.pass, { pinsBytes: edited(R.pass.pins, (p) => { p.final_deadline = "2027-01-31T00:00:00Z"; }) }), "BAD_PINS"));
test("[HLC-C-pins.dup] a duplicate key -> DUPLICATE_KEY", () => refused(inp(R.pass, { pinsBytes: B(R.pass.pins.toString().replace("{\n", `{\n  "freeze_sha256": "${"0".repeat(64)}",\n`)) }), "DUPLICATE_KEY"));
test("[HLC-C-pins.missing] no pins file -> MISSING_INPUT", () => refused(inp(R.pass, { pinsBytes: null }), "MISSING_INPUT"));
test("[HLC-C-pins.template] the committed template (every pin null) is refused", () => assert.equal(code(() => checkPins(readFileSync(join(ROOT, "research/open-work/host-loss-001/crediting/pins-template.json")))), "BAD_PINS"));

// freeze, capture, values, file list (re-pinned so the field itself is what is refused)
const fz = (fn, want) => () => {
  const freeze = edited(R.pass.freeze, fn);
  const receipt = edited(R.pass.receipt, (r) => { r.inputs.freeze_sha256 = sha(freeze); });
  refused(inp(repin({ ...R.pass, freeze, receipt })), want);
};
test("[HLC-C-freeze.format] another format -> BAD_FREEZE", fz((z) => { z.format = "host-loss-freeze/2"; }, "BAD_FREEZE"));
test("[HLC-C-freeze.extra] an unknown key -> BAD_FREEZE", fz((z) => { z.plan = "x"; }, "BAD_FREEZE"));
test("[HLC-C-freeze.frozen_at] missing -> BAD_FREEZE", fz((z) => { delete z.frozen_at; }, "BAD_FREEZE"));
test("[HLC-C-freeze.instrument] another instrument -> BAD_FREEZE", fz((z) => { z.instrument_sha256 = sha("x"); }, "BAD_FREEZE"));
test("[HLC-C-freeze.unbound] the capture names the old freeze -> CAPTURE_NOT_BOUND", fz((z) => { z.frozen_at = "2027-01-04T00:00:01Z"; }, "CAPTURE_NOT_BOUND"));
test("[HLC-C-freeze.plan] a freeze that names a plan, the log ran plan place file -> LOG_NOT_BOUND", () => {
  const freeze = edited(R.pass.freeze, (z) => { z.capture_plan_sha256 = sha("plan"); });
  const capture = edited(R.pass.capture, (c) => { c.freeze_sha256 = sha(freeze); });
  const log = edited(R.pass.log, (l) => { l.capture_sha256 = sha(capture); l.inputs.freeze_sha256 = sha(freeze); });
  const receipt = edited(R.pass.receipt, (r) => { r.inputs.freeze_sha256 = sha(freeze); r.inputs.capture_sha256 = sha(capture); });
  refused(inp(repin({ ...R.pass, freeze, capture, log, receipt })), "LOG_NOT_BOUND");
  // The same with the log naming that plan from the freeze place passes the binding; the instrument at bce07fd does not
  // know the key (N47-1 is added at e95dcb3) and scores INCONCLUSIVE, so the re-score differs from the forged PASS.
  const log2 = edited(log, (l) => { l.plan_place = "freeze"; l.inputs.plan_sha256 = sha("plan"); });
  refused(inp(repin({ ...R.pass, freeze, capture, log: log2, receipt })), "RESCORE_MISMATCH");
});
const cp = (fn, want) => () => {
  const capture = edited(R.pass.capture, fn);
  const receipt = edited(R.pass.receipt, (r) => { r.inputs.capture_sha256 = sha(capture); });
  const log = edited(R.pass.log, (l) => { l.capture_sha256 = sha(capture); l.captured_at = J(capture).captured_at ?? l.captured_at; });
  refused(inp(repin({ ...R.pass, capture, receipt, log })), want);
};
test("[HLC-C-capture.format] another format -> BAD_INPUT", cp((c) => { c.format = "host-loss-capture/2"; }, "BAD_INPUT"));
test("[HLC-C-capture.copies] copies not a list -> BAD_INPUT", cp((c) => { c.copies = {}; }, "BAD_INPUT"));
test("[HLC-C-capture.freeze] names another freeze -> CAPTURE_NOT_BOUND", cp((c) => { c.freeze_sha256 = sha("x"); }, "CAPTURE_NOT_BOUND"));
test("[HLC-C-capture.captured_at] not UTC -> BAD_INPUT", cp((c) => { c.captured_at = "yesterday"; }, "BAD_INPUT"));
test("[HLC-C-capture.dup] a duplicate key in the capture -> DUPLICATE_KEY", () => {
  const capture = B(R.pass.capture.toString().replace("{\n", '{\n  "captured_at": "2027-01-07T00:00:00Z",\n'));
  const receipt = edited(R.pass.receipt, (r) => { r.inputs.capture_sha256 = sha(capture); });
  const log = edited(R.pass.log, (l) => { l.capture_sha256 = sha(capture); });
  refused(inp(repin({ ...R.pass, capture, receipt, log })), "DUPLICATE_KEY");
});
const vl = (fn, want) => () => {
  const values = edited(R.pass.values, fn);
  refused(inp(repin({ ...R.pass, values, receipt: edited(R.pass.receipt, (r) => { r.inputs.values_sha256 = sha(values); }) })), want);
};
test("[HLC-C-values.format] another format -> BAD_INPUT", vl((v) => { v.format = "host-loss-values/2"; }, "BAD_INPUT"));
test("[HLC-C-values.floor] floor missing -> BAD_INPUT", vl((v) => { delete v.floor; }, "BAD_INPUT"));
test("[HLC-C-values.cutoffs] cutoffs null -> BAD_INPUT", vl((v) => { v.cutoffs = null; }, "BAD_INPUT"));
test("[HLC-C-values.bound] values changed after the freeze -> BAD_FREEZE", vl((v) => { v.r2 = 2; }, "BAD_FREEZE"));
test("[HLC-C-files.format] another format -> BAD_INPUT", () => {
  const files = edited(R.pass.files, (f) => { f.format = "host-loss-files/2"; });
  refused(inp(repin({ ...R.pass, files, receipt: edited(R.pass.receipt, (r) => { r.inputs.file_list_sha256 = sha(files); }) })), "BAD_INPUT");
});

// the capture log
const lg = (fn, want) => () => refused(inp(repin({ ...R.pass, log: edited(R.pass.log, fn) })), want);
for (const k of ["format", "note", "capture_sha256", "inputs", "plan_place", "network", "clock", "options", "started_at", "captured_at", "copies", "requests"]) test(`[HLC-C-log.${k}] missing -> BAD_LOG`, lg((l) => { delete l[k]; }, "BAD_LOG"));
test("[HLC-C-log.format] another format -> BAD_LOG", lg((l) => { l.format = "host-loss-capture-log/2"; }, "BAD_LOG"));
test("[HLC-C-log.extra] an unknown key -> BAD_LOG", lg((l) => { l.extra = 1; }, "BAD_LOG"));
test("[HLC-C-log.test_only] false -> BAD_LOG", lg((l) => { l.test_only = false; }, "BAD_LOG"));
test("[HLC-C-log.capture_sha256] another capture -> LOG_NOT_BOUND", lg((l) => { l.capture_sha256 = sha("x"); }, "LOG_NOT_BOUND"));
for (const k of ["values_sha256", "file_list_sha256", "freeze_sha256"]) test(`[HLC-C-log.inputs.${k}] another -> LOG_NOT_BOUND`, lg((l) => { l.inputs[k] = sha("x"); }, "LOG_NOT_BOUND"));
test("[HLC-C-log.inputs.plan_sha256] not hex -> BAD_LOG", lg((l) => { l.inputs.plan_sha256 = "plan"; }, "BAD_LOG"));
test("[HLC-C-log.inputs.extra] an unknown key -> BAD_LOG", lg((l) => { l.inputs.other = sha("x"); }, "BAD_LOG"));
test("[HLC-C-log.plan_place] freeze, for a freeze that names no plan -> LOG_NOT_BOUND", lg((l) => { l.plan_place = "freeze"; }, "LOG_NOT_BOUND"));
test("[HLC-C-log.network] unknown -> BAD_LOG", lg((l) => { l.network = "proxy"; }, "BAD_LOG"));
test("[HLC-C-log.clock] unknown -> BAD_LOG", lg((l) => { l.clock = "ntp"; }, "BAD_LOG"));
test("[HLC-C-log.started_at] not UTC -> BAD_TIME", lg((l) => { l.started_at = "x"; }, "BAD_TIME"));
test("[HLC-C-log.captured_at] not the capture's -> LOG_NOT_BOUND", lg((l) => { l.captured_at = "2027-01-07T00:00:01Z"; }, "LOG_NOT_BOUND"));
test("[HLC-C-log.requests] not a list -> BAD_LOG", lg((l) => { l.requests = {}; }, "BAD_LOG"));
test("[HLC-C-log.options] a list -> BAD_LOG", lg((l) => { l.options = []; }, "BAD_LOG"));

// ── the CLI ──────────────────────────────────────────────────────────────────────────────────────────────────────
const CLI = join(ROOT, "scripts/host-loss-credit.mjs");
const cli = (...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: "utf8" });
const onDisk = (f) => {
  const d = mkdtempSync(join(tmpdir(), "hlc-"));
  for (const [k, n] of [["receipt", "receipt.json"], ["values", "values.json"], ["files", "files.json"], ["freeze", "freeze.json"], ["capture", "capture.json"], ["log", "capture-log.json"], ["pins", "pins.json"]]) writeFileSync(join(d, n), f[k]);
  writeFileSync(join(d, "subject.json"), JSON.stringify(SUBJECT));
  return { d, args: ["--receipt", join(d, "receipt.json"), "--values", join(d, "values.json"), "--files", join(d, "files.json"), "--freeze", join(d, "freeze.json"), "--capture", join(d, "capture.json"), "--log", join(d, "capture-log.json"), "--pins", join(d, "pins.json"), "--instrument-root", ROOT] };
};
test("[HLC-CLI-1] code: the sha256 of scripts/lib/host-loss-crediting.mjs", () => {
  const r = cli("code");
  assert.equal(r.status, 0);
  assert.ok(r.stdout.startsWith(`${sha(readFileSync(join(ROOT, "scripts/lib/host-loss-crediting.mjs")))}  scripts/lib/host-loss-crediting.mjs\n`));
});
test("[HLC-CLI-2] check: real-shaped PASS answers pass; TEST-ONLY without --allow-test-only is refused (exit 2)", () => {
  const a = cli("check", ...onDisk(R.pass).args);
  assert.equal(a.status, 0, a.stderr); assert.match(a.stdout, /^answer pass \(instrument PASS, attempt 1\)/);
  const b = cli("check", ...onDisk(T.pass).args);
  assert.equal(b.status, 2); assert.match(b.stderr, /^REFUSED TEST_ONLY/);
});
test("[HLC-CLI-3] convert writes a sealed receipt once; never overwrites", () => {
  const { d, args } = onDisk(R.fail);
  const out = join(d, "work-receipt.json");
  const a = cli("convert", ...args, "--subject", join(d, "subject.json"), "--out", out, "--receipt-id", RID, "--executed-at", AT);
  assert.equal(a.status, 0, a.stderr); assert.match(a.stdout, /NOTE: a fail receipt refutes the claim/);
  const r = JSON.parse(readFileSync(out, "utf8"));
  assert.equal(r.result, "fail"); assert.ok(isIntact(r)); assert.deepEqual(r, build(inp(R.fail)));
  const b = cli("convert", ...args, "--subject", join(d, "subject.json"), "--out", out, "--receipt-id", RID, "--executed-at", AT);
  assert.equal(b.status, 2);
});
test("[HLC-CLI-4] every input flag is required (no default)", () => {
  const { args } = onDisk(R.pass);
  for (let i = 0; i < args.length; i += 2) {
    const r = cli("check", ...args.slice(0, i), ...args.slice(i + 2));
    assert.equal(r.status, 2, args[i]); assert.match(r.stderr, /REFUSED MISSING_INPUT/);
  }
});
test("[HLC-CLI-5] --receipt-id without --executed-at is refused; unknown and repeated flags are refused", () => {
  const { d, args } = onDisk(R.pass);
  assert.equal(cli("convert", ...args, "--subject", join(d, "subject.json"), "--out", join(d, "o.json"), "--receipt-id", RID).status, 2);
  assert.equal(cli("check", ...args, "--yes").status, 2);
  assert.equal(cli("check", ...args, "--pins", join(d, "pins.json")).status, 2);
  assert.ok(!existsSync(join(d, "o.json")));
});
test("[HLC-CLI-6] an instrument root that is not the pinned instrument is refused", () => {
  const { args } = onDisk(R.pass);
  const other = mkdtempSync(join(tmpdir(), "hlc-ins-"));
  for (const p of ["scripts/lib", "scripts"]) spawnSync("mkdir", ["-p", join(other, p)]);
  writeFileSync(join(other, "scripts/lib/host-loss-core.mjs"), readFileSync(join(ROOT, "scripts/lib/host-loss-core.mjs"), "utf8") + "\n// changed\n");
  writeFileSync(join(other, "scripts/host-loss-001.mjs"), readFileSync(join(ROOT, "scripts/host-loss-001.mjs")));
  const r = cli("check", ...args.slice(0, -1), other);
  assert.equal(r.status, 2); assert.match(r.stderr, /REFUSED INSTRUMENT_MISMATCH/);
});

// ── the TEST-ONLY local-engine rehearsal ─────────────────────────────────────────────────────────────────────────
test("[HLC-REH-1] the rehearsal: verifier registered, PASS and FAIL recorded, INCONCLUSIVE refused; two runs byte-identical", () => {
  const run = () => spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/local-engine.mjs", "--no-demo", "--host-loss-rehearsal", "scripts/fixtures/host-loss-crediting", "--exit-after-rehearsal"], { cwd: ROOT, encoding: "utf8" });
  const a = run(), b = run();
  assert.equal(a.status, 0, a.stderr); assert.equal(b.status, 0, b.stderr);
  assert.equal(a.stdout, b.stdout);
  const o = a.stdout;
  assert.match(o, /verifier:host-loss-001 registered and admitted/);
  assert.match(o, /pass: milestone 2 met=true/);
  assert.match(o, /fail, one claim, review first: milestone 2 met=false met_at=null; answered_by_run met, accepted_by_reviewers unmet, curator_act met/);
  assert.match(o, /fail, one claim, receipt first: review .* REFUSED by the engine: claim-is-refuted/);
  assert.match(o, /fail, option \(b\): answer and review on two claims: milestone 2 met=true/);
  assert.match(o, /fail, option \(a\): revised block, review first: milestone 2 met=true/);
  assert.match(o, /fail, option \(a\): revised block, receipt first: milestone 2 met=false/);
  assert.match(o, /refused INCONCLUSIVE \(HL-F07\): INCONCLUSIVE/);
  assert.ok(!/NOT REFUSED/.test(o));
});

test("[HLC-NET] no test called fetch", () => assert.equal(fetchCalls, 0));
