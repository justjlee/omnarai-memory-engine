#!/usr/bin/env node
// Builds the TEST-ONLY fake public record that receipt-replay-run.mjs is rehearsed on (round 31 item 9A). Deterministic:
// run it twice and every byte is the same. Nothing here is a real receipt, run or commit (the all-zero commit marks
// them synthetic). It reuses the frozen TEST-ONLY comparison rule (scripts/fixtures/receipt-replay/
// comparison-rule.TEST-ONLY.json) and the synthetic verifier test-sum-001; it changes no frozen file.
//   node scripts/build-receipt-replay-run-fixtures.mjs        (writes scripts/fixtures/receipt-replay-run/)
// Three receipts on one synthetic problem, one per row kind:
//   A  every input served                        -> REPRODUCED
//   B  run-b/data.json answers HTTP 404           -> CANNOT REPRODUCE naming data
//   C  run-c/results.json records total 41, not 42 -> MISMATCH naming total[results.json] (recorded 41, recomputed 42)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalJSON, sha256 } from "./receipt-replay-check.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "scripts/fixtures/receipt-replay-run");
const ZERO = "0".repeat(40);
const PROBLEM = "OMN-WORK-1790000000000-eeeeeeee";
const ENGINE = "https://engine.test-only.invalid";
const REPO = "justjlee/omnarai-memory-engine";
const P = "research/open-work/receipt-replay/test-only";
const FROZEN = { checker_commit: "4d45e1f3b6cc288bab922ff565e56830a7a80720", checker_sha256: "a21c97792b1a7a2f3224cf4601fcba9d6d77251500062c00c098185126b96465" };
const TEST_RULE = path.join(ROOT, "scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json");

const RULE = `// TEST-ONLY synthetic verifier test-sum-001: pass when the items sum to at least 40.
export const THRESHOLD = 40;
export function score(items) {
  const total = items.reduce((a, b) => a + b, 0);
  return { result: total >= THRESHOLD ? "pass" : "fail", total, count: items.length };
}
`;
const DATA = `${JSON.stringify({ test_only: true, items: [10, 15, 17] }, null, 1)}\n`;
const RESULTS = (total) => `${JSON.stringify({ test_only: true, result: "pass", total, count: 3 }, null, 1)}\n`;
const RECEIPTS = [
  { key: "a", id: "OMN-VR-1790000000001-aaaaaaa1", claim: "OMN-WE-1790000000001-0000000a", fp: "OMN-FP-1790000000001-0000000a", data: true, results: 42 },
  { key: "b", id: "OMN-VR-1790000000002-bbbbbbb2", claim: "OMN-WE-1790000000002-0000000b", fp: "OMN-FP-1790000000002-0000000b", data: false, results: 42 },
  { key: "c", id: "OMN-VR-1790000000003-ccccccc3", claim: "OMN-WE-1790000000003-0000000c", fp: "OMN-FP-1790000000003-0000000c", data: true, results: 41 },
];

function claimOf(r) {
  const claim = { claim_event_id: r.claim, footprint_id: r.fp, content_sha256: sha256(`TEST-ONLY synthetic claim ${r.key}`) };
  const t = {
    receipt_id: r.id, verifier_id: "test-sum-001", method: { name: "test-sum", version: "1" }, result: "pass",
    scope_note: "TEST-ONLY synthetic receipt: total 42 from 3 items; the rule passes at 40 or more.",
    limitations: ["TEST-ONLY: a fixture for the receipt replay run, not a record of any run."],
    executed_at: "2026-12-13T00:00:00.000Z",
  };
  const receipt = { schema: "verifier-receipt/1.0", id: t.receipt_id, verifier_id: t.verifier_id, subject: claim, result: t.result, method: t.method, scope_note: t.scope_note, limitations: t.limitations, executed_at: t.executed_at };
  const sealed = sha256(canonicalJSON(receipt));
  return { sealed, claim: { ...claim, state: "claimed", tests: [{ event_id: `OMN-WE-179000000000${r.key === "a" ? 4 : r.key === "b" ? 5 : 6}-dddddddd`, ...t, receipt_sha256: sealed, verifier_kind: "deterministic-test", cost: null, results: null, recorded_by: "TEST-ONLY" }] } };
}

fs.rmSync(OUT, { recursive: true, force: true });
const put = (rel, text) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return rel; };
const urls = {};
const raw = (p) => `https://raw.githubusercontent.com/${REPO}/${ZERO}/${p}`;
const built = RECEIPTS.map((r) => ({ r, ...claimOf(r) }));
const packet = { test_only: true, schema: "TEST-ONLY synthetic Open Work packet (only the fields the checker reads)", problem: { id: PROBLEM }, claims: built.map((b) => b.claim) };
urls[`${ENGINE}/api/open-work?id=${PROBLEM}`] = { status: 200, file: put("record/packet.json", `${JSON.stringify(packet, null, 1)}\n`) };
urls[raw(`${P}/test-sum-rule.mjs`)] = { status: 200, file: put(`record/${P}/test-sum-rule.mjs`, RULE) };
const sample = [];
for (const { r, sealed } of built) {
  const dir = `${P}/run-${r.key}/`;
  if (r.data) urls[raw(`${dir}data.json`)] = { status: 200, file: put(`record/${dir}data.json`, DATA) };
  else urls[raw(`${dir}data.json`)] = { status: 404 };
  urls[raw(`${dir}results.json`)] = { status: 200, file: put(`record/${dir}results.json`, RESULTS(r.results)) };
  sample.push({ test_only: true, receipt_id: r.id, receipt_sha256: sealed, verifier_id: "test-sum-001", problem_id: PROBLEM, milestone: "TEST-ONLY", result: "pass", run_files: { commit: ZERO, where: "TEST-ONLY synthetic record", paths: [dir] } });
}
const sampleText = sample.map((l) => JSON.stringify(l)).join("\n") + "\n";
put("sample.TEST-ONLY.jsonl", sampleText);
put("record.json", `${JSON.stringify({ test_only: true, note: "TEST-ONLY fake public record for receipt-replay-run.mjs --fake-record; a URL not listed answers 404", urls }, null, 1)}\n`);
put("freeze.TEST-ONLY.json", `${JSON.stringify({
  schema: "receipt-replay-freeze/1", test_only: true,
  note: "TEST-ONLY: the real frozen checker's commit and sha256 (DL-0113) with the TEST-ONLY sample and the frozen TEST-ONLY comparison rule",
  ...FROZEN, sample_sha256: sha256(sampleText), rule_sha256: sha256(fs.readFileSync(TEST_RULE)),
}, null, 1)}\n`);
console.log(`wrote ${path.relative(ROOT, OUT)}: record/, record.json, sample.TEST-ONLY.jsonl, freeze.TEST-ONLY.json`);
