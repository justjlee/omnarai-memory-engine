// Receipt replay, milestone 3 (OMN-WORK-1797116463362-bd01c71a): the receipt-replay-001 verifier and its receipt
// writer (scripts/lib/run-crediting.mjs, `open-work-curator.mjs rr-receipt`). One test per fault case of round 31
// item 8A (rule 14), then a rehearsal of crediting through the engine's own projection on the problem's LIVE
// completion block (revision 2). Claude Duet (Anthropic, Claude Opus 5.5), 13 Dec 2026; curator-prompted; initiated
// by xz. $0, no network, no key. Every run folder here is TEST-ONLY or SYNTHETIC; none is the frozen sample.
//   NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-receipt-replay-receipt.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import * as W from "../api/_work.js";
import { validateCompletion } from "../api/_work-completion.js";
import { RECEIPT_REPLAY_VERIFIER, RECEIPT_REPLAY_CHECKED_BY, RR_PINS, RUN_VERIFIERS, checkReceiptReplayRun, receiptReplayReceipt } from "./lib/run-crediting.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const D = "scripts/fixtures/receipt-replay-receipt/";
const read = (f) => readFileSync(path.join(D, f));
// Canonical JSON as the checker prints a row; a key set to undefined is left out (so a test can drop a field).
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v);
const ROWS = read("run/rows.jsonl").toString().trimEnd().split("\n").map((l) => JSON.parse(l)); // REPRODUCED, CANNOT, MISMATCH
const SUBJECT = { claim_event_id: "OMN-WE-1797170000000-0c1a1a00", footprint_id: "OMN-FP-1797170000000-0f0f0f00", content_sha256: sha("rehearsal claim") };
let ms = 1797170000000;
const AT = "2026-12-13T14:00:00.000Z";

/** A run folder built from parts; every hash that depends on an edited part is recomputed unless `keep` names it, so
 *  each test breaks exactly one thing. Starts from the hand-written TEST-ONLY folder. */
function variant({ rows = ROWS, rowLines, sample, rules, freeze = {}, run = {}, keep = [], halted = null, allowTestOnly = true } = {}) {
  const rowsBytes = Buffer.from(rowLines ?? rows.map(canon).join("\n") + "\n");
  const sampleBytes = Buffer.from(sample ?? read("sample.TEST-ONLY.jsonl"));
  const rulesBytes = Buffer.from(rules ?? read("comparison-rule.TEST-ONLY.json"));
  const f = { ...JSON.parse(read("freeze.TEST-ONLY.json")), ...(keep.includes("freeze.sample") ? {} : { sample_sha256: sha(sampleBytes) }), ...(keep.includes("freeze.rule") ? {} : { rule_sha256: sha(rulesBytes) }), ...freeze };
  const r = { ...JSON.parse(read("run/run.json")), sample_sha256: f.sample_sha256, rule_sha256: f.rule_sha256, checker_commit: f.checker_commit, checker_sha256: f.checker_sha256, ...(keep.includes("run.rows") ? {} : { rows_sha256: sha(rowsBytes) }), ...run };
  for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
  for (const k of Object.keys(f)) if (f[k] === undefined) delete f[k];
  return { files: { "rows.jsonl": rowsBytes, "run.json": Buffer.from(JSON.stringify(r, null, 1) + "\n"), "HALTED.json": halted }, freezeBytes: Buffer.from(JSON.stringify(f, null, 1) + "\n"), sampleBytes, rulesBytes, allowTestOnly };
}
const build = (v, extra = {}) => receiptReplayReceipt({ ...v, subject: SUBJECT, id: W.mintReceiptId(++ms, randomBytes(4)), executedAt: AT, ...extra });
const refused = (v, code, extra) => assert.throws(() => build(v, extra), (e) => { assert.equal(e.code, code, e.message); return true; });
const PASS3 = [ROWS[0], ROWS[0], ROWS[0]]; // three REPRODUCED rows over the three-line TEST-ONLY sample
const passRun = (o = {}) => variant({ rows: PASS3, run: { result: "pass" }, ...o });

// A SYNTHETIC real-shaped run: the demonstration with every TEST-ONLY mark removed (a real commit, a verifier named
// synth-sum-001, a rule without test_only) and its own pins standing in for the curator's act. It exists only to test
// the non-TEST-ONLY path; it is not, and does not imitate, the frozen sample.
const SYN_COMMIT = "1".repeat(40);
const synRule = (() => { const r = JSON.parse(read("comparison-rule.TEST-ONLY.json")); delete r.test_only; r.title = "SYNTHETIC rule for the writer's tests (not the frozen rule)"; r.verifiers = { "synth-sum-001": r.verifiers["test-sum-001"] }; return Buffer.from(JSON.stringify(r, null, 1) + "\n"); })();
const synRow = (row) => ({ ...row, repository_commit: SYN_COMMIT, verifier_id: "synth-sum-001", rules_sha256: sha(synRule) });
const synSample = Buffer.from([1, 2, 3].map((i) => JSON.stringify({ receipt_id: `OMN-VR-1791000000000-0000000${i}`, receipt_sha256: ROWS[0].checks[0].recorded, verifier_id: "synth-sum-001" })).join("\n") + "\n");
function synthetic(rows = [ROWS[0], ROWS[1], ROWS[2]], o = {}, post = (rs) => rs) {
  const rs = post(rows.map((r, i) => ({ ...synRow(r), receipt_id: `OMN-VR-1791000000000-0000000${i + 1}` })));
  const v = variant({ rows: rs, sample: synSample, rules: synRule, freeze: { test_only: undefined, act_event_id: "OMN-WE-1791000000000-0000000a" }, run: { bundles: rs.map((r) => ({ receipt_id: r.receipt_id, manifest_sha256: sha(r.receipt_id) })), result: rs.every((r) => r.row === "REPRODUCED") ? "pass" : "fail" }, allowTestOnly: false, ...o });
  const f = JSON.parse(v.freezeBytes);
  return { v, pins: { ...RR_PINS, act_event_id: f.act_event_id, act_at: f.act_at, checker_commit: f.checker_commit, checker_sha256: f.checker_sha256, sample_sha256: f.sample_sha256, rule_sha256: f.rule_sha256 } };
}

// ── The verifier (item 8A step 1) ─────────────────────────────────────────────────────────────────────────────────
test("[RR-V] receipt-replay-001: checked_by word for word, data-only, US$0, in RUN_VERIFIERS, registrable by the engine", () => {
  assert.equal(RECEIPT_REPLAY_VERIFIER.id, "receipt-replay-001");
  assert.equal(RECEIPT_REPLAY_VERIFIER.runs_where, "data-only");
  assert.equal(RECEIPT_REPLAY_VERIFIER.cost_per_check_usd, 0);
  // The problem's success_contract.checked_by (revision 2), copied from the live brief.
  const live = JSON.parse(readFileSync("scripts/fixtures/run-crediting/receipt-replay-checked-by-r2.json", "utf8"));
  assert.deepEqual(JSON.parse(JSON.stringify(RECEIPT_REPLAY_CHECKED_BY)), live);
  assert.equal(RECEIPT_REPLAY_VERIFIER.checked_by.method, live.method);
  assert.equal(RECEIPT_REPLAY_VERIFIER.checked_by.rules, live.rules);
  // The engine's registry keeps only description and method of free text: method and rules must reach the description.
  assert.ok(RECEIPT_REPLAY_VERIFIER.description.includes(live.method) && RECEIPT_REPLAY_VERIFIER.description.includes(live.rules));
  assert.ok(RECEIPT_REPLAY_VERIFIER.description.length <= 1000);
  assert.equal(RUN_VERIFIERS["receipt-replay-001"], RECEIPT_REPLAY_VERIFIER);
  const rec = W.seal({ schema: W.VERIFIER_SCHEMA, id: RECEIPT_REPLAY_VERIFIER.id, kind: RECEIPT_REPLAY_VERIFIER.kind, description: RECEIPT_REPLAY_VERIFIER.description, method: RECEIPT_REPLAY_VERIFIER.method, lineage_id: null, registered_by: { kind: "curator", id: "xz" }, registered_at: AT });
  assert.deepEqual(W.validateVerifier(rec), []);
});

// ── Fault cases (item 8A step 2), one test each ───────────────────────────────────────────────────────────────────
test("[RR-F1] a folder holding HALTED.json is refused: a halted run is not an answer", () => {
  const halt = Buffer.from(JSON.stringify({ schema: "receipt-replay-halt/1", receipt_id: ROWS[0].receipt_id, step: "fetch", url_or_command: "https://example.invalid/", error: "timeout" }));
  refused(variant({ halted: halt }), "HALTED");
  refused({ ...variant({ halted: halt }), files: { "HALTED.json": halt } }, "HALTED"); // halted instead of rows: still HALTED
});
test("[RR-F2] a rows count that differs from the sample's line count is refused", () => {
  refused(variant({ rows: ROWS.slice(0, 2) }), "ROW_COUNT");
  refused(variant({ rows: [...ROWS, ROWS[0]] }), "ROW_COUNT");
  refused({ ...variant(), files: { "run.json": variant().files["run.json"] } }, "NO_ROWS");
});
test("[RR-F3] a sample sha256 that differs from the --freeze file is refused", () => {
  const other = Buffer.from(read("sample.TEST-ONLY.jsonl").toString().replace("1 of 3", "one of 3"));
  refused(variant({ sample: other, keep: ["freeze.sample"] }), "FREEZE_MISMATCH"); // the sample file is not the frozen one
  refused(variant({ run: { sample_sha256: "f".repeat(64) } }), "FREEZE_MISMATCH"); // run.json names another sample
});
test("[RR-F4] a rule sha256 that differs from the --freeze file is refused", () => {
  const other = Buffer.from(read("comparison-rule.TEST-ONLY.json").toString().replace("TEST-ONLY comparison rule", "TEST-ONLY comparison rule (edited)"));
  refused(variant({ rules: other, keep: ["freeze.rule"] }), "FREEZE_MISMATCH"); // the rule file is not the frozen one
  refused(variant({ run: { rule_sha256: "f".repeat(64) } }), "FREEZE_MISMATCH"); // run.json names another rule
  refused(variant({ rows: [{ ...ROWS[0], rules_sha256: "f".repeat(64) }, ROWS[1], ROWS[2]] }), "FREEZE_MISMATCH"); // a row under another rule
});
test("[RR-F5] a checker sha256 (or commit) that differs from the --freeze file is refused", () => {
  refused(variant({ run: { checker_sha256: "e".repeat(64) } }), "FREEZE_MISMATCH");
  refused(variant({ run: { checker_commit: "e".repeat(40) } }), "FREEZE_MISMATCH");
  refused(variant({ rows: [ROWS[0], { ...ROWS[1], checker_sha256: "e".repeat(64) }, ROWS[2]] }), "FREEZE_MISMATCH"); // one row from another checker
});
test("[RR-F6] a row that is not schema receipt-replay-row/1 is refused", () => {
  refused(variant({ rows: [{ ...ROWS[0], schema: "receipt-replay-row/2" }, ROWS[1], ROWS[2]] }), "BAD_ROW");
  refused(variant({ rows: [ROWS[0], { ...ROWS[1], schema: undefined }, ROWS[2]] }), "BAD_ROW");
  refused(variant({ rows: [ROWS[0], ROWS[1], { ...ROWS[2], checker: "receipt-replay-check/2" }] }), "BAD_ROW");
  refused(variant({ rows: [{ ...ROWS[0], extra: 1 }, ROWS[1], ROWS[2]] }), "BAD_ROW"); // an unknown field
});
test("[RR-F7] duplicate JSON keys are refused in a row, run.json, the freeze file, the sample and the rule (never last-wins)", () => {
  const line0 = canon(ROWS[0]).replace('{"checker"', '{"row":"MISMATCH","checker"'); // two "row" keys, last says REPRODUCED
  refused(variant({ rowLines: [line0, canon(ROWS[1]), canon(ROWS[2])].join("\n") + "\n" }), "DUPLICATE_KEY");
  const v = variant();
  refused({ ...v, files: { ...v.files, "run.json": Buffer.from(v.files["run.json"].toString().replace('"result": "fail"', '"result": "pass", "result": "fail"')) } }, "DUPLICATE_KEY");
  refused({ ...v, freezeBytes: Buffer.from(v.freezeBytes.toString().replace('"test_only": true', '"test_only": true, "test_only": true')) }, "DUPLICATE_KEY");
  const dupSample = Buffer.from(read("sample.TEST-ONLY.jsonl").toString().replace('"test_only":true', '"test_only":true,"test_only":true'));
  refused(variant({ sample: dupSample }), "DUPLICATE_KEY");
  const dupRule = Buffer.from(read("comparison-rule.TEST-ONLY.json").toString().replace('"test_only": true', '"test_only": true, "test_only": true'));
  refused(variant({ rules: dupRule }), "DUPLICATE_KEY");
});
test("[RR-F8] a TEST-ONLY run is refused without --allow-test-only, by every mark it can carry", () => {
  refused(variant({ allowTestOnly: false }), "TEST_ONLY"); // the hand-written folder as it is
  // Each mark alone, on the synthetic real-shaped run: a TEST-ONLY freeze, sample line, rule hash, verifier, commit.
  const { v, pins } = synthetic();
  assert.equal(build(v, { pins }).result, "fail");
  const f = JSON.parse(v.freezeBytes);
  refused({ ...v, freezeBytes: Buffer.from(JSON.stringify({ ...f, test_only: true })) }, "TEST_ONLY", { pins });
  const s1 = Buffer.from(synSample.toString().replace('"verifier_id":"synth-sum-001"}', '"verifier_id":"synth-sum-001","test_only":true}'));
  const sv = synthetic(undefined, { sample: s1 });
  refused(sv.v, "TEST_ONLY", { pins: sv.pins });
  const z = synthetic(undefined, {}, (rs) => { rs[1].repository_commit = "0".repeat(40); return rs; });
  refused(z.v, "TEST_ONLY", { pins: z.pins });
  const tv = synthetic(undefined, {}, (rs) => { rs[2].verifier_id = "test-sum-001"; return rs; });
  assert.throws(() => build(tv.v, { pins: tv.pins }), (e) => ["TEST_ONLY", "SAMPLE_MISMATCH"].includes(e.code));
  // A TEST-ONLY run allowed through is tagged on every line a reader sees first.
  const t = build(variant());
  assert.match(t.scope_note, /^\[TEST-ONLY, not study evidence\]/);
  assert.match(t.limitations[0], /^TEST-ONLY/);
});
test("[RR-F9] result: pass only when every row is REPRODUCED; the run's own result is recomputed, never trusted", () => {
  assert.equal(build(passRun()).result, "pass");
  assert.equal(build(variant()).result, "fail"); // one MISMATCH, one CANNOT REPRODUCE
  assert.equal(build(variant({ rows: [ROWS[0], ROWS[0], ROWS[2]] })).result, "fail"); // one MISMATCH alone
  assert.equal(build(variant({ rows: [ROWS[0], ROWS[1], ROWS[0]] })).result, "fail"); // one CANNOT REPRODUCE alone
  refused(passRun({ run: { result: "fail" } }), "RESULT_MISMATCH");
  refused(variant({ run: { result: "pass" } }), "RESULT_MISMATCH");
  refused(variant({ run: { result: "error" } }), "RESULT_MISMATCH");
});
test("[RR-F10] subject: the bound claim only, never a hash of a run file", () => {
  const v = variant();
  for (const b of [v.files["rows.jsonl"], v.files["run.json"], v.sampleBytes, v.rulesBytes, v.freezeBytes]) {
    refused(v, "BAD_SUBJECT", { subject: { ...SUBJECT, content_sha256: sha(b) } });
  }
  refused(v, "BAD_SUBJECT", { subject: { content_sha256: SUBJECT.content_sha256 } });
  const r = build(v);
  assert.deepEqual(r.subject, SUBJECT);
});

// ── V2, V3, V5, V7: further faults the writer refuses (each named) ─────────────────────────────────────────────────
test("[RR-F11] V2: a row's label and equal flags are recomputed from its values, never trusted", () => {
  refused(variant({ rows: [ROWS[0], ROWS[1], { ...ROWS[2], row: "REPRODUCED", mismatch: undefined }] }), "BAD_ROW"); // relabelled MISMATCH
  const flip = structuredClone(ROWS[2]); flip.checks[4].equal = true; delete flip.mismatch; flip.row = "REPRODUCED";
  refused(variant({ rows: [ROWS[0], ROWS[1], flip] }), "BAD_ROW"); // 41 vs 42 flagged equal
  const lie = structuredClone(ROWS[0]); lie.checks[2].equal = false; lie.row = "MISMATCH"; lie.mismatch = [{ field: lie.checks[2].field, recorded: lie.checks[2].recorded, recomputed: lie.checks[2].recomputed }];
  refused(variant({ rows: [lie, ROWS[1], ROWS[2]] }), "BAD_ROW"); // "42" vs 42.toFixed(0): equal under the rule, flagged unequal
  const skip = structuredClone(ROWS[0]); skip.checks.splice(3, 1);
  refused(variant({ rows: [skip, ROWS[1], ROWS[2]] }), "BAD_ROW"); // a frozen field skipped
  const noCause = structuredClone(ROWS[1]); noCause.missing.looked_for = [];
  refused(variant({ rows: [ROWS[0], noCause, ROWS[2]] }), "BAD_ROW"); // CANNOT REPRODUCE with no cause
  refused(variant({ rows: [ROWS[0], ROWS[1], { ...ROWS[2], mismatch: [] }] }), "BAD_ROW"); // MISMATCH with no cause
  const hashLie = structuredClone(ROWS[0]); hashLie.hash.rebuilt = "0".repeat(64);
  refused(variant({ rows: [hashLie, ROWS[1], ROWS[2]] }), "BAD_ROW"); // the hash check and the row's hash disagree
  // Rows are copied as the checker prints them: a re-serialised (pretty or reordered) line is refused.
  refused(variant({ rowLines: [JSON.stringify(ROWS[0], null, 0).replace('{"checker"', '{ "checker"'), canon(ROWS[1]), canon(ROWS[2])].join("\n") + "\n" }), "BAD_ROW");
});
test("[RR-F12] V3: rows follow the frozen sample (order, receipt hash, verifier) and run.json's bundles do too", () => {
  const s = read("sample.TEST-ONLY.jsonl").toString().split("\n");
  const swap = Buffer.from([s[0].replace("cccccccc", "dddddddd"), ...s.slice(1)].join("\n"));
  refused(variant({ sample: swap }), "ORDER");
  const hashOff = Buffer.from(read("sample.TEST-ONLY.jsonl").toString().replace("5230cde8", "6230cde8"));
  refused(variant({ sample: hashOff }), "SAMPLE_MISMATCH");
  const vOff = Buffer.from(read("sample.TEST-ONLY.jsonl").toString().replaceAll("test-sum-001", "test-sum-002"));
  refused(variant({ sample: vOff }), "SAMPLE_MISMATCH");
  refused(variant({ run: { bundles: [{ receipt_id: "OMN-VR-1790000000000-dddddddd", manifest_sha256: "a".repeat(64) }, ...JSON.parse(read("run/run.json")).bundles.slice(1)] } }), "ORDER");
  refused(variant({ run: { bundles: JSON.parse(read("run/run.json")).bundles.slice(1) } }), "BAD_RUN");
  refused(variant({ run: { rows_sha256: "a".repeat(64) } }), "ROWS_HASH");
});
test("[RR-F13] V5: the run starts after the curator froze its inputs, ends after it starts; the receipt comes after the run", () => {
  refused(variant({ run: { started_at: "2026-12-13T11:59:59.999Z" } }), "BAD_TIME");
  refused(variant({ run: { finished_at: "2026-12-13T13:29:59.000Z" } }), "BAD_TIME");
  refused(variant(), "BAD_TIME", { executedAt: "2026-12-13T13:30:01.000Z" });
  refused(variant({ run: { started_at: "13 Dec 2026" } }), "BAD_TIME");
});
test("[RR-F14] V7: every curator input is required, with no default; V1: on the real path the freeze must be the curator's act", () => {
  for (const k of ["act_event_id", "act_at", "checker_commit", "checker_sha256", "sample_sha256", "rule_sha256"]) refused(variant({ freeze: { [k]: undefined } }), "BAD_FREEZE");
  refused(variant({ freeze: { surprise: 1 } }), "BAD_FREEZE");
  refused({ ...variant(), freezeBytes: null }, "BAD_JSON");
  refused({ ...variant(), sampleBytes: null }, "FREEZE_MISMATCH");
  refused({ ...variant(), rulesBytes: null }, "FREEZE_MISMATCH");
  for (const k of ["schema", "bundles", "rows_sha256", "started_at", "finished_at", "result"]) refused(variant({ run: { [k]: undefined } }), "BAD_RUN");
  // A synthetic real-shaped run with its own pins is written (no TEST-ONLY tag) …
  const { v, pins } = synthetic([ROWS[0], ROWS[0], ROWS[0]]);
  const ok = build(v, { pins });
  assert.equal(ok.result, "pass");
  assert.doesNotMatch(ok.scope_note + ok.limitations.join(" "), /TEST-ONLY/);
  // … but against the curator's real act (RR_PINS, the default) its freeze file is refused.
  refused(v, "FREEZE_MISMATCH");
});

// ── V6: the receipt shows each row's verdict and the result it maps to ────────────────────────────────────────────
test("[RR-V6] the receipt: sealed, valid, this verifier's method; every row's verdict, cause and full hashes in it", () => {
  const r = build(variant());
  assert.deepEqual(W.validateReceipt(r), []);
  assert.ok(W.isIntact(r));
  assert.deepEqual(r.method, { name: "receipt-replay-run-to-receipt", version: "receipt-replay-receipt/1" });
  assert.equal(r.verifier_id, "receipt-replay-001");
  assert.deepEqual(r.cost, { usd: 0, model_tokens: 0 });
  const all = r.limitations.join("\n");
  assert.match(all, /1\. OMN-VR-1790000000000-cccccccc \(test-sum-001\) REPRODUCED → counts toward pass/);
  assert.match(all, /2\. .* CANNOT REPRODUCE → fail\. Cause: missing data: research\/open-work\/receipt-replay\/test-only\/run\/data\.json/);
  assert.match(all, /3\. .* MISMATCH → fail\. Cause: total\[results\.json\] recorded 41, recomputed 42/);
  assert.ok(all.includes(sha(variant().files["rows.jsonl"])));
  assert.match(r.scope_note, /REPRODUCED 1, MISMATCH 1, CANNOT REPRODUCE 1/);
  // Nine rows (the frozen sample's size), every one a long MISMATCH, still fit in 12 limitations.
  const long = structuredClone(ROWS[2]);
  const nine = Array.from({ length: 9 }, (_, i) => ({ ...synRow(long), receipt_id: `OMN-VR-1791000000000-0000000${i + 1}` }));
  const s9 = Buffer.from(nine.map((x) => JSON.stringify({ receipt_id: x.receipt_id, receipt_sha256: x.hash.recorded, verifier_id: "synth-sum-001" })).join("\n") + "\n");
  const v9 = variant({ rows: nine, sample: s9, rules: synRule, freeze: { test_only: undefined }, run: { bundles: nine.map((x) => ({ receipt_id: x.receipt_id, manifest_sha256: sha(x.receipt_id) })) }, allowTestOnly: false });
  const f9 = JSON.parse(v9.freezeBytes);
  const r9 = build(v9, { pins: { ...RR_PINS, ...Object.fromEntries(["act_event_id", "act_at", "checker_commit", "checker_sha256", "sample_sha256", "rule_sha256"].map((k) => [k, f9[k]])) } });
  assert.ok(r9.limitations.length <= 12);
  for (let i = 1; i <= 9; i++) assert.match(r9.limitations.join("\n"), new RegExp(`${i}\\. OMN-VR-1791000000000-0000000${i} .*MISMATCH → fail`));
});

// ── Rehearsal through the engine's projection on the LIVE completion block (revision 2) ──────────────────────────
const PUB = { public: true, state: "admitted" };
const registered = (v) => ({ ...W.seal({ schema: W.VERIFIER_SCHEMA, id: v.id, kind: v.kind, description: v.description, method: v.method, lineage_id: v.lineage_id ?? null, registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-12-13T13:00:00.000Z" }), moderation: PUB });
const footprint = (id, identity, lineage, text) => ({ id, actor: { identity_declared: identity, lineage_id: lineage, model_id: null }, content: { title: text }, integrity: { content_sha256: sha(text) }, moderation: { public: true, state: "admitted", origin_disclosure: { code: "curator-prompted" } } });
const LIVE = JSON.parse(readFileSync("scripts/fixtures/run-crediting/receipt-replay-r2-completion.json", "utf8"));
const P = { ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: "OMN-WORK-1797170000000-0000000c", revision: 1, supersedes_revision: null, title: "TEST-ONLY rehearsal of the receipt replay crediting path", objective: "rehearsal", acceptance_criteria: LIVE.acceptance_criteria, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-12-13T13:00:00.000Z", completion: LIVE.completion }), moderation: PUB };
const ev = (kind, extra = {}) => ({ ...W.seal({ schema: W.WORK_EVENT_SCHEMA, id: W.mintEventId(++ms, randomBytes(4)), problem_id: P.id, problem_revision: P.revision, kind, occurred_at: new Date(ms).toISOString(), recorded_by: { kind: "curator", id: "xz" }, ...extra }), moderation: PUB });
const RUN = footprint("OMN-FP-1797170000010-0e0e0e0e", "Claude Duet (Anthropic) TEST-ONLY", "anthropic-claude", "TEST-ONLY receipt replay run folder (three demonstration rows)");
const V = registered(RECEIPT_REPLAY_VERIFIER);
const derive = (evs) => W.deriveWorkPacket({ problem: P, events: evs, publicFootprints: [RUN], verifiers: [V] });
const M3 = 2;
// The accepting review milestone 3 asks for (criteria_met is 0-based: [2] credits milestone 3), from a family that is
// neither Anthropic nor the checker's builder (Anthropic). A TEST-ONLY stand-in: no reviewer read anything.
const review = (claim) => ev("advance_reviewed", { claim_event_id: claim.id, review: { reviewer: { kind: "model", id: "TEST-ONLY reviewer (Kimi stand-in)", lineage_id: "moonshot-kimi" }, decision: "accept", criteria_met: [M3], limitations: ["TEST-ONLY stand-in: no review took place"], basis: "TEST-ONLY: re-ran the checker at the frozen commit and got the same rows.jsonl sha256" } });
const receiptOn = (claim, v = variant()) => { const r = receiptReplayReceipt({ ...v, subject: { claim_event_id: claim.id, footprint_id: RUN.id, content_sha256: RUN.integrity.content_sha256 }, id: W.mintReceiptId(++ms, randomBytes(4)), executedAt: new Date(ms).toISOString() }); return ev(r.result === "fail" ? "advance_refuted" : "advance_tested", { claim_event_id: claim.id, receipt: r }); };

test("[RH3] live revision 2: a fail answer with its review meets milestone 3, but ONLY if the review is recorded before the receipt", () => {
  assert.deepEqual(validateCompletion(LIVE.completion, LIVE.acceptance_criteria.length), []);
  assert.deepEqual(LIVE.completion.milestones[M3].requires, [{ kind: "answered_by_run", verifier_id: "receipt-replay-001", answers: ["pass", "fail"], reviews_required: 1 }]);
  const claim = ev("advance_claimed", { source: { footprint_id: RUN.id, content_sha256: RUN.integrity.content_sha256 } });
  // Review first, then the fail receipt: met.
  const ok = derive([claim, review(claim), receiptOn(claim)]);
  assert.equal(ok.claims[0].state, "refuted");
  assert.equal(ok.milestones[M3].met, true, JSON.stringify(ok.milestones[M3]));
  // The trap: the fail receipt first refutes the claim, and the engine then refuses every review of it. Not met, ever.
  const trap = derive([claim, receiptOn(claim), review(claim)]);
  assert.equal(trap.milestones[M3].met, false);
  assert.ok(trap.history.some((h) => h.effect === "refused" && h.reason === "claim-is-refuted"), JSON.stringify(trap.history));
  // A receipt alone is not enough (reviews_required 1).
  assert.equal(derive([claim, receiptOn(claim)]).milestones[M3].met, false);
});
test("[RH4] live revision 2: a pass answer meets milestone 3 with its review in either order; an unregistered verifier never does", () => {
  const claim = ev("advance_claimed", { source: { footprint_id: RUN.id, content_sha256: RUN.integrity.content_sha256 } });
  for (const evs of [[claim, receiptOn(claim, passRun()), review(claim)], [claim, review(claim), receiptOn(claim, passRun())]]) {
    const p = derive(evs);
    assert.equal(p.milestones[M3].met, true, JSON.stringify(p.milestones[M3]));
  }
  const none = W.deriveWorkPacket({ problem: P, events: [claim, review(claim), receiptOn(claim, passRun())], publicFootprints: [RUN], verifiers: [] });
  assert.equal(none.milestones[M3].met, false);
});

// ── The CLI (item 8A steps 1 and 2): dry runs and refusals before any store is read ───────────────────────────────
const cli = (...a) => spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/open-work-curator.mjs", ...a], { encoding: "utf8" });
test("[RR-CLI] register-verifier receipt-replay-001 dry-runs (no --yes); rr-receipt refuses before reading the public record", () => {
  const d = cli("register-verifier", "receipt-replay-001");
  assert.equal(d.status, 0, d.stderr);
  assert.deepEqual(JSON.parse(d.stdout.slice(d.stdout.indexOf("{"))), JSON.parse(JSON.stringify(RECEIPT_REPLAY_VERIFIER)));
  assert.match(d.stdout, /DRY RUN/);
  const dir = mkdtempSync(path.join(tmpdir(), "rr-"));
  cpSync(path.join(D, "run"), path.join(dir, "run"), { recursive: true });
  const args = ["rr-receipt", "OMN-WORK-1797116463362-bd01c71a", "OMN-WE-1797170000000-0c1a1a00", path.join(dir, "run"), "--freeze", path.join(D, "freeze.TEST-ONLY.json"), "--sample", path.join(D, "sample.TEST-ONLY.jsonl"), "--rules", path.join(D, "comparison-rule.TEST-ONLY.json")];
  const t = cli(...args);
  assert.equal(t.status, 1); assert.match(t.stderr, /TEST_ONLY/);
  for (const f of ["--freeze", "--sample", "--rules"]) {
    const i = args.indexOf(f), a = [...args.slice(0, i), ...args.slice(i + 2)];
    const r = cli(...a); assert.equal(r.status, 1); assert.match(r.stderr, new RegExp(`${f} <file> is required; it has no default`));
  }
  writeFileSync(path.join(dir, "run", "HALTED.json"), JSON.stringify({ schema: "receipt-replay-halt/1", receipt_id: ROWS[0].receipt_id, step: "fetch", url_or_command: "x", error: "timeout" }));
  const h = cli(...args, "--allow-test-only"); assert.equal(h.status, 1); assert.match(h.stderr, /HALTED/);
  rmSync(dir, { recursive: true, force: true });
});

test("[RR-F15] relay #19 integration: run.json's test_only mark (written by #291's run script) makes the run TEST-ONLY; any other value is refused", () => {
  const { v, pins } = synthetic();
  const withRun = (extra) => ({ ...v, files: { ...v.files, "run.json": Buffer.from(JSON.stringify({ ...JSON.parse(v.files["run.json"]), ...extra }, null, 1) + "\n") } });
  refused(withRun({ test_only: true }), "TEST_ONLY", { pins });
  refused(withRun({ test_only: false }), "BAD_RUN", { pins });
});
