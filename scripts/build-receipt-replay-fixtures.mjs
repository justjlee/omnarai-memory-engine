#!/usr/bin/env node
// Builds the receipt replay checker's three demonstration bundles (TEST-ONLY, synthetic) and the TEST-ONLY comparison
// rule they run under. Deterministic: run it twice and every byte is the same. Nothing here is a real receipt, a real
// run or a real commit; the all-zero commit marks the files as synthetic.
//   node scripts/build-receipt-replay-fixtures.mjs        (writes scripts/fixtures/receipt-replay/)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalJSON, sha256 } from "./receipt-replay-check.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "scripts/fixtures/receipt-replay");
const ZERO = "0".repeat(40);
const RECEIPT_ID = "OMN-VR-1790000000000-cccccccc";
const P = "research/open-work/receipt-replay/test-only";

const RULE = `// TEST-ONLY synthetic verifier test-sum-001: pass when the items sum to at least 40.
export const THRESHOLD = 40;
export function score(items) {
  const total = items.reduce((a, b) => a + b, 0);
  return { result: total >= THRESHOLD ? "pass" : "fail", total, count: items.length };
}
`;
const DATA = `${JSON.stringify({ test_only: true, items: [10, 15, 17] }, null, 1)}\n`;
const RESULTS = (total) => `${JSON.stringify({ test_only: true, result: "pass", total, count: 3 }, null, 1)}\n`;

function packet() {
  const claim = { claim_event_id: "OMN-WE-1790000000000-aaaaaaaa", footprint_id: "OMN-FP-1790000000000-bbbbbbbb", content_sha256: sha256("TEST-ONLY synthetic claim") };
  const t = {
    receipt_id: RECEIPT_ID, verifier_id: "test-sum-001", method: { name: "test-sum", version: "1" }, result: "pass",
    scope_note: "TEST-ONLY synthetic receipt: total 42 from 3 items; the rule passes at 40 or more.",
    limitations: ["TEST-ONLY: a fixture for the receipt replay checker, not a record of any run."],
    executed_at: "2026-12-12T00:00:00.000Z",
  };
  // The receipt as the engine would seal it (no cost key); the packet then shows cost: null (api/_work.js `?? null`).
  const receipt = { schema: "verifier-receipt/1.0", id: t.receipt_id, verifier_id: t.verifier_id, subject: claim, result: t.result, method: t.method, scope_note: t.scope_note, limitations: t.limitations, executed_at: t.executed_at };
  const test = { event_id: "OMN-WE-1790000000001-dddddddd", ...t, receipt_sha256: sha256(canonicalJSON(receipt)), verifier_kind: "deterministic-test", cost: null, results: null, recorded_by: "TEST-ONLY" };
  return { test_only: true, schema: "TEST-ONLY synthetic Open Work packet (only the fields the checker reads)", problem: { id: "OMN-WORK-1790000000000-eeeeeeee" }, claims: [{ ...claim, state: "claimed", tests: [test] }] };
}

function writeBundle(name, { results = RESULTS(42), missingData = false, note }) {
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  const put = (rel, text) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return sha256(text); };
  const pk = `${JSON.stringify(packet(), null, 1)}\n`;
  const inputs = [
    { role: "rule", path: `${P}/test-sum-rule.mjs`, commit: ZERO, sha256: put(`files/${P}/test-sum-rule.mjs`, RULE) },
    missingData
      ? { role: "data", path: `${P}/run/data.json`, commit: ZERO, missing: true, looked_at: [`https://github.com/justjlee/omnarai-memory-engine/blob/${ZERO}/${P}/run/data.json (TEST-ONLY: synthetic location)`] }
      : { role: "data", path: `${P}/run/data.json`, commit: ZERO, sha256: put(`files/${P}/run/data.json`, DATA) },
    { role: "results", path: `${P}/run/results.json`, commit: ZERO, sha256: put(`files/${P}/run/results.json`, results) },
  ];
  const bundle = {
    schema: "receipt-replay-bundle/1", test_only: true, receipt_id: RECEIPT_ID,
    saved_by: "build-receipt-replay-fixtures.mjs (TEST-ONLY)", note,
    packet: { url: "https://engine.omnarai.org/api/open-work?id=OMN-WORK-1790000000000-eeeeeeee (TEST-ONLY: synthetic)", file: "packet.json", sha256: put("packet.json", pk) },
    repository: { url: "https://github.com/justjlee/omnarai-memory-engine", commit: ZERO },
    inputs,
  };
  put("bundle.json", `${JSON.stringify(bundle, null, 1)}\n`);
}

const RULES = {
  schema: "receipt-replay-rule/1", test_only: true,
  title: "TEST-ONLY comparison rule for the three demonstration bundles (synthetic verifier test-sum-001)",
  never_compared: ["receipt id", "executed_at", "event ids", "recorded_by", "signatures"],
  verifiers: {
    "test-sum-001": {
      adapter: "test-sum",
      rule_source: [{ path: `${P}/test-sum-rule.mjs`, what: "score(items): pass at 40 or more" }],
      inputs: [{ role: "rule" }, { role: "data" }, { role: "results" }],
      fields: [
        { name: "result", recorded: { from: "packet_test", pointer: "/result" } },
        { name: "total[scope_note]", recompute_as: "total", recorded: { from: "scope_note", regex: "total (\\d+) from (\\d+) items", group: 1, type: "number" } },
        { name: "count[scope_note]", recompute_as: "count", recorded: { from: "scope_note", regex: "total (\\d+) from (\\d+) items", group: 2, type: "number" } },
        { name: "total[results.json]", recompute_as: "total", recorded: { from: "input", role: "results", pointer: "/total" } },
        { name: "count[results.json]", recompute_as: "count", recorded: { from: "input", role: "results", pointer: "/count" } },
      ],
    },
  },
};

fs.mkdirSync(OUT, { recursive: true });
writeBundle("complete", { note: "TEST-ONLY demonstration 1 of 3: every input present. Expected row: REPRODUCED." });
writeBundle("missing-input", { missingData: true, note: "TEST-ONLY demonstration 2 of 3: the run file data.json removed (declared missing). Expected row: CANNOT REPRODUCE naming it." });
writeBundle("altered-value", { results: RESULTS(41), note: "TEST-ONLY demonstration 3 of 3: results.json's recorded total altered from 42 to 41. Expected row: MISMATCH naming total[results.json]." });
fs.writeFileSync(path.join(OUT, "comparison-rule.TEST-ONLY.json"), `${JSON.stringify(RULES, null, 1)}\n`);
console.log(`wrote ${path.relative(ROOT, OUT)}: complete, missing-input, altered-value, comparison-rule.TEST-ONLY.json`);
