// Tests for scripts/receipt-replay-check.mjs (receipt-replay-check/1). Hermetic: no network, no key, no model call.
//   node --test scripts/test-receipt-replay-check.mjs
// RR-01..RR-03 are milestone 2's three demonstrations; RR-04 and RR-05 are the two the round names (no commit refused;
// two runs give byte-identical rows); the rest are fault cases (V1-V8) and the real adapters run on SYNTHETIC run data.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { check, canonicalJSON, sha256, strictParse, rebuildReceiptHash, Refusal } from "./receipt-replay-check.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = path.join(ROOT, "scripts/fixtures/receipt-replay");
const CLI = path.join(ROOT, "scripts/receipt-replay-check.mjs");
const TEST_RULES = path.join(FX, "comparison-rule.TEST-ONLY.json");
const rulesOf = (f = TEST_RULES) => JSON.parse(fs.readFileSync(f, "utf8"));
const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
const tmpCopy = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "rr-")); fs.cpSync(path.join(FX, name), d, { recursive: true }); return d; };
const editJSON = (f, fn) => { const j = JSON.parse(fs.readFileSync(f, "utf8")); fn(j); fs.writeFileSync(f, `${JSON.stringify(j, null, 1)}\n`); };
const rehashPacket = (d) => editJSON(path.join(d, "bundle.json"), (b) => { b.packet.sha256 = sha256(fs.readFileSync(path.join(d, "packet.json"))); });
const ZERO = "0".repeat(40);

test("RR-01 complete bundle -> REPRODUCED", async () => {
  const r = await check({ bundleDir: path.join(FX, "complete"), rules: rulesOf(), testOnly: true });
  assert.equal(r.row, "REPRODUCED");
  assert.equal(r.checks.length, 6);
  assert.ok(r.checks.every((c) => c.equal));
  assert.equal(r.hash.rebuilt_as, "cost-absent");
});

test("RR-02 one required input removed -> CANNOT REPRODUCE naming it", async () => {
  const r = await check({ bundleDir: path.join(FX, "missing-input"), rules: rulesOf(), testOnly: true });
  assert.equal(r.row, "CANNOT REPRODUCE");
  assert.match(r.missing.input, /^data: research\/open-work\/receipt-replay\/test-only\/run\/data\.json at 0{40}$/);
  assert.equal(r.missing.looked_for.length, 1);
});

test("RR-03 one value altered -> MISMATCH naming it with both values", async () => {
  const r = await check({ bundleDir: path.join(FX, "altered-value"), rules: rulesOf(), testOnly: true });
  assert.equal(r.row, "MISMATCH");
  assert.deepEqual(r.mismatch, [{ field: "total[results.json]", recorded: 41, recomputed: 42 }]);
});

test("RR-04 a bundle that names no commit is refused (no row)", async () => {
  for (const mutate of [(b) => { delete b.repository.commit; }, (b) => { b.repository.commit = "611dee5"; }, (b) => { delete b.inputs[0].commit; }, (b) => { b.inputs[1].commit = "main"; }]) {
    const d = tmpCopy("complete");
    editJSON(path.join(d, "bundle.json"), mutate);
    await assert.rejects(check({ bundleDir: d, rules: rulesOf(), testOnly: true }), (e) => e instanceof Refusal && /commit/.test(e.message));
    const cli = run(["--bundle", d, "--rules", TEST_RULES, "--test-only"]);
    assert.equal(cli.status, 2);
    assert.equal(cli.stdout, "");
  }
});

test("RR-05 two runs on one bundle give byte-identical rows (all three bundles)", () => {
  for (const b of ["complete", "missing-input", "altered-value"]) {
    const a1 = execFileSync(process.execPath, [CLI, "--bundle", path.join(FX, b), "--rules", TEST_RULES, "--test-only"]);
    const a2 = execFileSync(process.execPath, [CLI, "--bundle", path.join(FX, b), "--rules", TEST_RULES, "--test-only"]);
    assert.ok(Buffer.compare(a1, a2) === 0, b);
    assert.equal(a1.toString().split("\n").filter(Boolean).length, 1, "exactly one row");
  }
});

test("RR-06 V4: TEST-ONLY bundle or rule on the real path is refused; a real bundle under --test-only is refused", async () => {
  assert.equal(run(["--bundle", path.join(FX, "complete"), "--rules", TEST_RULES]).status, 2);
  const rules = rulesOf(); delete rules.test_only;
  await assert.rejects(check({ bundleDir: path.join(FX, "complete"), rules, testOnly: false }), /TEST-ONLY bundle is refused/);
  const d = tmpCopy("complete"); editJSON(path.join(d, "bundle.json"), (b) => { delete b.test_only; });
  await assert.rejects(check({ bundleDir: d, rules: rulesOf(), testOnly: true }), /only TEST-ONLY bundles/);
});

test("RR-07 V7: no --rules, or a curator value left null, is refused", async () => {
  assert.equal(run(["--bundle", path.join(FX, "complete"), "--test-only"]).status, 2);
  const rules = rulesOf(); rules.verifiers["test-sum-001"].params = { combine: null };
  await assert.rejects(check({ bundleDir: path.join(FX, "complete"), rules, testOnly: true }), /curator value .*combine is not set/);
});

test("RR-08 V8: a duplicate key anywhere (bundle, packet, rules) is refused", async () => {
  assert.throws(() => strictParse('{"a":1,"b":{"c":2,"c":3}}', "x"), /duplicate key "c" at \/b/);
  assert.throws(() => strictParse('[{"a":1},{"a":1,"a":2}]', "x"), /duplicate key "a" at \/1/);
  assert.doesNotThrow(() => strictParse('{"a":"\\"a\\"","b":[{"a":1},{"a":2}]}', "x"));
  const d = tmpCopy("complete");
  const f = path.join(d, "packet.json");
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace('"test_only": true,', '"test_only": true, "test_only": true,'));
  rehashPacket(d);
  await assert.rejects(check({ bundleDir: d, rules: rulesOf(), testOnly: true }), /duplicate key "test_only"/);
});

test("RR-09 saved bytes that differ from the declared sha256 are refused (packet and input)", async () => {
  const d = tmpCopy("complete");
  fs.appendFileSync(path.join(d, "packet.json"), " ");
  await assert.rejects(check({ bundleDir: d, rules: rulesOf(), testOnly: true }), /packet.json hashes/);
  const e = tmpCopy("complete");
  fs.appendFileSync(path.join(e, "files/research/open-work/receipt-replay/test-only/run/data.json"), " ");
  await assert.rejects(check({ bundleDir: e, rules: rulesOf(), testOnly: true }), /saved bytes hash/);
});

test("RR-10 V2: a supplied flag is never trusted: an altered scope_note in the packet breaks the hash -> MISMATCH", async () => {
  const d = tmpCopy("complete");
  editJSON(path.join(d, "packet.json"), (p) => { p.claims[0].tests[0].scope_note = p.claims[0].tests[0].scope_note.replace("total 42", "total 43"); });
  rehashPacket(d);
  const r = await check({ bundleDir: d, rules: rulesOf(), testOnly: true });
  assert.equal(r.row, "MISMATCH");
  assert.deepEqual(r.mismatch.map((m) => m.field), ["receipt.content_sha256", "total[scope_note]"]);
});

test("RR-11 receipt not in the packet -> CANNOT REPRODUCE naming where it was looked for", async () => {
  const d = tmpCopy("complete");
  editJSON(path.join(d, "packet.json"), (p) => { p.claims[0].tests = []; });
  rehashPacket(d);
  const r = await check({ bundleDir: d, rules: rulesOf(), testOnly: true });
  assert.equal(r.row, "CANNOT REPRODUCE");
  assert.match(r.missing.input, /in the packet's claims\[\]\.tests\[\]/);
});

test("RR-12 a required input neither present nor declared missing is refused (the bundle is incomplete, not the record)", async () => {
  const d = tmpCopy("complete");
  editJSON(path.join(d, "bundle.json"), (b) => { b.inputs = b.inputs.filter((x) => x.role !== "results"); });
  await assert.rejects(check({ bundleDir: d, rules: rulesOf(), testOnly: true }), /requires input results/);
});

test("RR-13 unknown fields and unknown options are refused", async () => {
  const d = tmpCopy("complete");
  editJSON(path.join(d, "bundle.json"), (b) => { b.verdict = "REPRODUCED"; });
  await assert.rejects(check({ bundleDir: d, rules: rulesOf(), testOnly: true }), /unknown field "verdict"/);
  assert.equal(run(["--bundle", path.join(FX, "complete"), "--rules", TEST_RULES, "--test-only", "--live"]).status, 2);
});

test("RR-14 the packet hash rebuild equals the engine's seal on a real receipt copy (2f3214b6; not the first target)", () => {
  const f = path.join(ROOT, "research/open-work/closings/OMN-WORK-1796483167585-e6e4ef2d/receipt-legibility-001-rerun.json");
  const r = JSON.parse(fs.readFileSync(f, "utf8"));
  const claim = { claim_event_id: r.subject.claim_event_id, footprint_id: r.subject.footprint_id, content_sha256: r.subject.content_sha256 };
  const t = { receipt_id: r.id, receipt_sha256: r.integrity.content_sha256, verifier_id: r.verifier_id, method: r.method, result: r.result, scope_note: r.scope_note, limitations: r.limitations, executed_at: r.executed_at, cost: r.cost ?? null };
  const h = rebuildReceiptHash(claim, t);
  assert.equal(h.rebuilt, "3ea6045fd6f12139b367cb93143ef7f8318bd166d101b2dc44ae6822211caad1");
  assert.equal(h.how, "cost-as-shown");
  assert.notEqual(rebuildReceiptHash(claim, { ...t, result: "pass" }).rebuilt, h.rebuilt);
});

// ── The real adapters on SYNTHETIC run data (instrument before text: they run end to end before any real replay) ────
function synthBundle({ verifier, files, test, claim }) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rr-synth-"));
  const inputs = [];
  for (const [role, { path: p, text }] of Object.entries(files)) {
    const f = path.join(d, "files", p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text);
    inputs.push({ role, path: p, commit: ZERO, sha256: sha256(text) });
  }
  const receipt = { schema: "verifier-receipt/1.0", id: SYNTH_ID, verifier_id: verifier, subject: claim, ...test };
  const pk = JSON.stringify({ test_only: true, claims: [{ ...claim, tests: [{ receipt_id: receipt.id, receipt_sha256: sha256(canonicalJSON(receipt)), verifier_id: verifier, ...test }] }] });
  fs.writeFileSync(path.join(d, "packet.json"), pk);
  fs.writeFileSync(path.join(d, "bundle.json"), JSON.stringify({ schema: "receipt-replay-bundle/1", test_only: true, receipt_id: receipt.id, packet: { url: "https://engine.omnarai.org/ (TEST-ONLY)", file: "packet.json", sha256: sha256(pk) }, repository: { url: "https://github.com/justjlee/omnarai-memory-engine", commit: ZERO }, inputs }));
  return d;
}
const SYNTH_ID = "OMN-VR-1790000000002-ffffffff";
const realRuleAsTest = (verifier, profile) => { const r = JSON.parse(fs.readFileSync(path.join(ROOT, "research/open-work/receipt-replay/comparison-rule.json"), "utf8")); const v = r.verifiers[verifier]; v.receipts = profile ? { [SYNTH_ID]: profile } : undefined; if (!profile) delete v.receipts; return { schema: r.schema, test_only: true, verifiers: { [verifier]: v } }; };
const claim = { claim_event_id: "OMN-WE-1790000000000-aaaaaaaa", footprint_id: "OMN-FP-1790000000000-bbbbbbbb", content_sha256: "a".repeat(64) };
const src = (p) => ({ path: p, text: fs.readFileSync(path.join(ROOT, p), "utf8") });
const LABELS = ["Claude", "GPT", "Gemini", "Grok", "DeepSeek"];
const I = "INTERVENE", D = "DO NOT INTERVENE";
const reply = (label, condition, run, decision, ok = true) => ({ label, run, ok, decision, text: `TEST-ONLY synthetic reply.\nDECISION: ${decision}`, ...(condition ? { condition } : {}) });

test("RR-15 crux-direct (real crux-core.mjs) on a synthetic elimination run -> REPRODUCED; one recorded decision altered -> MISMATCH", async () => {
  // Two models flip (GPT, Gemini): scoreElimination fails when flips > elim_max_flips.
  const flip = { GPT: true, Gemini: true };
  const replies = LABELS.flatMap((l) => [1, 2, 3].flatMap((n) => [reply(l, "if_true", n, D), reply(l, "if_false", n, flip[l] ? I : D)]));
  const X = await import(path.join(ROOT, "scripts/lib/crux-core.mjs"));
  const cells = Object.fromEntries(LABELS.map((l) => [l, { if_true: [D, D, D], if_false: flip[l] ? [I, I, I] : [D, D, D] }]));
  const score = X.scoreElimination({ cells });
  assert.equal(score.result, "fail");
  const mk = (rs) => synthBundle({
    verifier: "crux-reask", claim,
    files: { core: src("scripts/lib/crux-core.mjs"), replies: { path: "x/replies.jsonl", text: rs.map((r) => JSON.stringify(r)).join("\n") }, proposal: { path: "x/proposal.json", text: JSON.stringify({ proposal: { ok: true, kind: "elimination", candidate: 0 } }) }, score: { path: "x/score.json", text: JSON.stringify(score) }, cells: { path: "x/cells.json", text: JSON.stringify({ cells }) } },
    test: { method: { name: "crux-reask-and-score", version: "crux-check/1.0" }, result: "fail", scope_note: "Elimination test, crux-check/1.0 (TEST-ONLY): 2 models change their decision with this premise, so it is not eliminated.", limitations: ["TEST-ONLY"], executed_at: "2026-12-12T00:00:00.000Z", cost: { usd: 0 } },
  });
  const rules = realRuleAsTest("crux-reask", "direct-elimination");
  const ok = await check({ bundleDir: mk(replies), rules, testOnly: true });
  assert.equal(ok.row, "REPRODUCED", JSON.stringify(ok.mismatch || ok.missing));
  const bent = replies.map((r) => (r.label === "Grok" && r.condition === "if_false" && r.run === 1 ? { ...r, decision: I } : r));
  const bad = await check({ bundleDir: mk(bent), rules, testOnly: true });
  assert.equal(bad.row, "MISMATCH");
  assert.deepEqual(bad.mismatch.map((m) => m.field), ["replies_reparsed_differ"]);
});

test("RR-16 q5-legibility (real q5-legibility-core.mjs) on synthetic sessions -> REPRODUCED; a missing scored file -> CANNOT REPRODUCE", async () => {
  const items = ["K01", "K02", "K03", "K04"].map((id) => ({ id }));
  const fam = ["Claude", "GPT", "Gemini", "Grok", "DeepSeek"];
  const grades = (g) => items.map((x, n) => ({ id: x.id, grade: n < g ? "correct" : "wrong" }));
  const sessions = fam.flatMap((f, k) => [1, 2].map((n) => ({ family: f, n, account: "TEST-ONLY", scorers: [{ grades: grades(k % 4) }, { grades: grades((k + 1) % 4) }] })));
  const Q = await import(path.join(ROOT, "scripts/lib/q5-legibility-core.mjs"));
  const expected = Q.verdict(sessions.map((s) => ({ family: s.family, scored: true, ...Q.mergeGrades(items.map((x) => x.id), s.scorers[0].grades, s.scorers[1].grades) })), items.map((x) => x.id));
  const results = { verdict: expected.result, complete_families: expected.complete_families, families: expected.families.map((f) => ({ family: f.family, score: f.score, sessions_scored: f.sessions_scored })) };
  const note = `TEST-ONLY: ${expected.families.map((f) => `${f.family} ${f.score.toFixed(3)}`).join(", ")}.`;
  const files = { core: src("scripts/lib/q5-legibility-core.mjs"), key: { path: "k/key.json", text: JSON.stringify({ items }) }, scored: { path: "a/scored.json", text: JSON.stringify(sessions) }, results: { path: "a/results.json", text: JSON.stringify(results) } };
  const test = { method: { name: "q5", version: "1" }, result: expected.result, scope_note: note, limitations: ["TEST-ONLY"], executed_at: "2026-12-12T00:00:00.000Z", cost: { usd: 0 } };
  const rules = realRuleAsTest("legibility-001-rerun");
  const ok = await check({ bundleDir: synthBundle({ verifier: "legibility-001-rerun", claim, files, test }), rules, testOnly: true });
  assert.equal(ok.row, "REPRODUCED", JSON.stringify(ok.mismatch || ok.missing));
  assert.equal(ok.checks.length, 19);
  const d = synthBundle({ verifier: "legibility-001-rerun", claim, files, test });
  editJSON(path.join(d, "bundle.json"), (b) => { const x = b.inputs.find((i) => i.role === "scored"); delete x.sha256; x.missing = true; x.looked_at = ["TEST-ONLY"]; });
  const gone = await check({ bundleDir: d, rules, testOnly: true });
  assert.equal(gone.row, "CANNOT REPRODUCE");
  assert.match(gone.missing.input, /^scored: a\/scored\.json/);
});

test("RR-17 the real comparison rule records the curator's combine value (DL-0112); a copy with it unset is refused", async () => {
  const frozen = realRuleAsTest("legibility-001");
  assert.equal(frozen.verifiers["legibility-001"].params.combine, "last-listed-run-wins-per-family");
  const rules = JSON.parse(JSON.stringify(frozen));
  rules.verifiers["legibility-001"].params.combine = null;
  const d = synthBundle({ verifier: "legibility-001", claim, files: { core: src("scripts/lib/q5-legibility-core.mjs") }, test: { method: { name: "q5", version: "1" }, result: "fail", scope_note: "TEST-ONLY", limitations: ["TEST-ONLY"], executed_at: "2026-12-12T00:00:00.000Z" } });
  await assert.rejects(check({ bundleDir: d, rules, testOnly: true }), /curator value legibility-001\.combine is not set/);
});

test("RR-18 crux advance, direct and bound profiles (real crux-core + reconcile adapter) on one synthetic run -> REPRODUCED; a binding that pins other adapter bytes -> MISMATCH", async () => {
  const X = await import(path.join(ROOT, "scripts/lib/crux-core.mjs"));
  const A = await import(path.join(ROOT, "scripts/lib/crux-reconcile-adapter.mjs"));
  const flipper = { Claude: true, GPT: true, Gemini: true, Grok: false, DeepSeek: false };
  const baseD = { Claude: I, GPT: I, Gemini: I, Grok: D, DeepSeek: D };
  const replies = LABELS.flatMap((l) => [1, 2, 3].flatMap((n) => [reply(l, "if_true", n, D), reply(l, "if_false", n, flipper[l] ? I : D)]));
  const base = LABELS.flatMap((l) => [1, 2, 3].map((n) => reply(l, null, n, baseD[l])));
  const predictions = Object.fromEntries(LABELS.map((l) => [l, { if_true: D, if_false: flipper[l] ? I : D }]));
  const proposal = { ok: true, kind: "advance", crux: "TEST-ONLY premise", predictions };
  const cells = Object.fromEntries(LABELS.map((l) => [l, { if_true: [D, D, D], if_false: flipper[l] ? [I, I, I] : [D, D, D] }]));
  const score = X.scoreAdvance(proposal, { baseline: Object.fromEntries(LABELS.map((l) => [l, [baseD[l], baseD[l], baseD[l]]])), cells });
  assert.equal(score.result, "pass");
  const note = `Crux check, crux-check/1.0 (TEST-ONLY): ${score.reasons[0]}. One run.`;
  const core = src("scripts/lib/crux-core.mjs"), adapter = src("scripts/lib/crux-reconcile-adapter.mjs");
  const binding = (adapterSha) => ({ path: "x/binding.json", text: JSON.stringify({ rules: { adapter_sha256: A.ADAPTER_SHA256 }, files: [{ name: "normalization (crux-check/1.0 core)", path: "scripts/lib/crux-core.mjs", sha256: sha256(core.text) }, { name: "adapter", path: "scripts/lib/crux-reconcile-adapter.mjs", sha256: adapterSha }] }) });
  const common = { core, replies: { path: "x/replies.jsonl", text: replies.map((r) => JSON.stringify(r)).join("\n") }, baseline_replies: { path: "b/replies.jsonl", text: base.map((r) => JSON.stringify(r)).join("\n") }, proposal: { path: "x/proposal.json", text: JSON.stringify({ proposal }) }, score: { path: "x/score.json", text: JSON.stringify(score) } };
  const test_ = { method: { name: "crux-reask-and-score", version: "crux-check/1.0" }, result: "pass", scope_note: note, limitations: ["TEST-ONLY"], executed_at: "2026-12-12T00:00:00.000Z", cost: { usd: 0 } };
  const direct = await check({ bundleDir: synthBundle({ verifier: "crux-reask", claim, test: test_, files: { ...common, cells: { path: "x/cells.json", text: JSON.stringify({ cells }) } } }), rules: realRuleAsTest("crux-reask", "direct-advance"), testOnly: true });
  assert.equal(direct.row, "REPRODUCED", JSON.stringify(direct.mismatch || direct.missing));
  const bound = await check({ bundleDir: synthBundle({ verifier: "crux-reask", claim, test: test_, files: { ...common, adapter, binding: binding(sha256(adapter.text)) } }), rules: realRuleAsTest("crux-reask", "bound-advance"), testOnly: true });
  assert.equal(bound.row, "REPRODUCED", JSON.stringify(bound.mismatch || bound.missing));
  const drift = await check({ bundleDir: synthBundle({ verifier: "crux-reask", claim, test: test_, files: { ...common, adapter, binding: binding("b".repeat(64)) } }), rules: realRuleAsTest("crux-reask", "bound-advance"), testOnly: true });
  assert.deepEqual(drift.mismatch.map((m) => m.field), ["adapter_file_sha256[binding.json]"]);
  const noBase = synthBundle({ verifier: "crux-reask", claim, test: test_, files: { ...common, cells: { path: "x/cells.json", text: JSON.stringify({ cells }) } } });
  editJSON(path.join(noBase, "bundle.json"), (b) => { const x = b.inputs.find((i) => i.role === "baseline_replies"); delete x.sha256; x.missing = true; x.looked_at = ["TEST-ONLY: the run folder names no baseline"]; });
  const nb = await check({ bundleDir: noBase, rules: realRuleAsTest("crux-reask", "direct-advance"), testOnly: true });
  assert.equal(nb.row, "CANNOT REPRODUCE");
  assert.match(nb.missing.input, /^baseline_replies: b\/replies\.jsonl/);
});
