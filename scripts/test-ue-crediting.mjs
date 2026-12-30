// "Unreachable endings" milestone 2: the crediting path (scripts/lib/ue-crediting.mjs). Claude Code (Anthropic), 30 Dec
// 2026, relay #42; curator-prompted; initiated by xz. $0, no network, no key. Results here are INVENTED or come from the
// TEST-ONLY controls. The real pool is never audited by this file: only its freeze (hashes) is read.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-ue-crediting.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as W from "../api/_work.js";
import * as UE from "./unreachable-endings.mjs";
import { RUN_VERIFIERS, receiptEventKind, isTestOnlyReceipt } from "./lib/run-crediting.mjs";
import { UE_REQUIRED, UE_SUMS, UNREACHABLE_ENDINGS_VERIFIER as V, pinsFromAct, checkFreeze, checkUeRun, packPairs, ueReceipt } from "./lib/ue-crediting.mjs";

const J = (o) => Buffer.from(UE.canonical(o)), S = "REACHABLE-ONLY-WITH-SECOND-CLAIM";
const refused = (code, fn) => assert.throws(fn, (e) => { assert.equal(e.code, code, e.message); return true; });
const VALUES = { schema: "unreachable-endings-values/1", values: { K: 1, solved_and_retired_counted: true, second_claim_counted_as_unreachable: true, review_cutoffs: { milestone_2: "2027-01-17" } } };
function made(labels, { values = VALUES, test_only = false, edit = () => {} } = {}) {
  const poolBytes = J({ schema: "x", test_only, entries: [] }), valuesBytes = J(values);
  const rows = labels.map((row, i) => ({ control_id: null, problem_id: "OMN-WORK-1797627048880-b1c4537d", revision: 1, milestone: i, answer: "fail", row, ...(row === S ? { layout: "second live claim for reviews" } : {}) }));
  const res = { run: "OK", test_only, rows };
  const out = { ...UE.verdictOf(res, values.values), pool_sha256: UE.sha256(poolBytes), values_sha256: UE.sha256(valuesBytes), ...res };
  edit(out);
  return { resultBytes: J(out), rerunBytes: J(out), poolBytes, valuesBytes };
}
const ACT = { milestone: 0, event_id: "OMN-WE-1798700000000-0a0a0a0a", occurred_at: "2026-12-31T10:00:00.000Z", evidence: `Freeze commit ${"a".repeat(40)}; SHA256SUMS ${"b".repeat(64)}` };
const receiptOf = (run, over = {}) => ueReceipt({ run, pins: pinsFromAct(ACT), freeze: { files: 26, auditor_sha256: "c".repeat(64), projection_sha256: "d".repeat(64) }, verifier: { id: V.id, method: { ...V.method }, registered_at: "2026-12-31T10:05:00.000Z" }, claim: { claim_event_id: "OMN-WE-1798700600000-0b0b0b0b", footprint_id: "OMN-FP-1798700500000-0c0c0c0c", content_sha256: "e".repeat(64), claimed_at: "2026-12-31T10:20:00.000Z" }, id: "OMN-VR-1798700700000-0d0d0d0d", executedAt: "2026-12-31T10:30:00.000Z", ...over });

test("PASS at exactly K, FAIL above it; the receipt is sealed and valid, and a FAIL refutes its claim", () => {
  for (const [labels, want, kind] of [[["REACHABLE", S], "pass", "advance_tested"], [["REACHABLE", S, "UNREACHABLE"], "fail", "advance_refuted"]]) {
    const r = receiptOf(checkUeRun(made(labels)));
    assert.equal(r.result, want); assert.ok(W.isIntact(r)); assert.deepEqual(W.validateReceipt(r), []);
    assert.equal(receiptEventKind(r), kind); assert.equal(isTestOnlyReceipt(r), false);
  }
});
test("an INCONCLUSIVE run, a rerun mismatch, other inputs and a TEST-ONLY pool get no receipt", () => {
  refused("INCONCLUSIVE", () => checkUeRun(made(["REACHABLE"], { edit: (o) => { o.run = "INCONCLUSIVE"; o.verdict = "INCONCLUSIVE"; } })));
  refused("RERUN_MISMATCH", () => checkUeRun({ ...made(["REACHABLE"]), rerunBytes: made([S]).resultBytes }));
  refused("RERUN_MISMATCH", () => checkUeRun({ ...made(["REACHABLE"]), rerunBytes: Buffer.alloc(0) }));
  refused("INPUT_MISMATCH", () => checkUeRun({ ...made(["REACHABLE"]), poolBytes: J({ other: 1 }) }));
  refused("TEST_ONLY", () => checkUeRun(made(["REACHABLE"], { test_only: true })));
});
test("the verdict is recomputed from the rows: an edited verdict, count, K or row label is refused even when the rerun agrees", () => {
  const bad = (code, edit) => refused(code, () => checkUeRun(made([S, S], { edit })));
  bad("VERDICT_MISMATCH", (o) => { o.verdict = "PASS"; });
  bad("VERDICT_MISMATCH", (o) => { o.counted_unreachable = 1; });
  bad("VERDICT_MISMATCH", (o) => { o.K = 2; });
  bad("VERDICT_MISMATCH", (o) => { o.pairs = 3; });
  bad("BAD_ROWS", (o) => { o.rows[0].row = "INCONCLUSIVE"; });
  bad("BAD_ROWS", (o) => { o.rows[1] = { ...o.rows[0] }; });
});
test("the act names exactly one commit and one sums hash, on milestone 1", () => {
  assert.equal(pinsFromAct(ACT).freeze_commit, "a".repeat(40));
  refused("ACT_NOT_PUBLIC", () => pinsFromAct({ ...ACT, milestone: 1 }));
  refused("ACT_MISMATCH", () => pinsFromAct({ ...ACT, evidence: "a".repeat(40) }));
  refused("ACT_MISMATCH", () => pinsFromAct({ ...ACT, evidence: `${ACT.evidence} ${"f".repeat(40)}` }));
});
test("the committed freeze candidate checks out; a changed file, sums file or missing pin is refused", () => {
  const read = (f) => readFileSync(f), sums = read(UE_SUMS), pins = { sums_sha256: UE.sha256(sums) };
  assert.ok(checkFreeze(pins, read).files >= UE_REQUIRED.length);
  refused("SUMS_MISMATCH", () => checkFreeze({ sums_sha256: "0".repeat(64) }, read));
  refused("FILE_MISMATCH", () => checkFreeze(pins, (f) => (f === "api/_work.js" ? Buffer.from("x") : read(f))));
  const less = Buffer.from(sums.toString().split("\n").filter((l) => !l.endsWith("  api/_work.js")).join("\n"));
  refused("BAD_SUMS", () => checkFreeze({ sums_sha256: UE.sha256(less) }, (f) => (f === UE_SUMS ? less : read(f))));
});
test("the receipt needs the registered verifier, the run's own later claim, and the cutoff", () => {
  const run = checkUeRun(made(["REACHABLE"]));
  refused("VERIFIER_NOT_REGISTERED", () => receiptOf(run, { verifier: undefined }));
  refused("BAD_SUBJECT", () => receiptOf(run, { claim: { claim_event_id: "OMN-WE-1798600000000-0b0b0b0b", footprint_id: "OMN-FP-1798600000000-0c0c0c0c", content_sha256: "e".repeat(64), claimed_at: "2026-12-30T10:00:00.000Z" } }));
  refused("LATE", () => receiptOf(run, { executedAt: "2027-01-18T00:00:00.000Z" }));
  assert.equal(receiptOf(run, { executedAt: "2027-01-17T23:59:59.000Z" }).result, "pass");
});
test("59 counted pairs still fit a valid receipt, and what does not fit is said", () => {
  const r = receiptOf(checkUeRun(made(Array(59).fill(S))));
  assert.ok(r.limitations.length <= 12); assert.match(r.limitations.join(" "), /M59 fail|more, in the result file/);
  assert.match(packPairs(Array(500).fill({ problem_id: "OMN-WORK-1797627048880-b1c4537d", revision: 1, milestone: 1, answer: "fail", row: "UNREACHABLE" }), 3).at(-1), /and \d+ more/);
});
test("on this problem's own registered milestone 2: review, then the FAIL receipt, meets it", async () => {
  assert.equal(RUN_VERIFIERS[V.id], V);
  const block = JSON.parse(readFileSync("research/open-work/drafts/unreachable-endings-001.json", "utf8")).drafts[0].completion;
  const verifiers = [{ id: V.id, kind: V.kind, method: { ...V.method }, lineage_id: null }];
  const res = await UE.auditPool({ schema: "unreachable-endings-pool/1", test_only: true, entries: ["pass", "fail"].map((answer) => ({ control_id: `own-${answer}`, problem_id: "OMN-WORK-1700000000000-0000abcd", revision: 1, milestone: 1, answer, completion: block, verifiers })) });
  assert.equal(res.run, "OK", JSON.stringify(res.reasons));
  for (const r of res.rows) assert.equal(r.row, "REACHABLE", JSON.stringify(r));
  const order = res.rows[1].order.join(" | ");
  assert.ok(order.indexOf("review") < order.indexOf("receipt fail"), order);
});
