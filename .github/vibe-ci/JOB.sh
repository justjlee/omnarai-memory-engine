#!/usr/bin/env bash
# Current job: round 17 fallback (0) - fault-case probes for the PR #210 review at 3c555ed.
set -x
npm install --no-audit --no-fund
cat > probe-fc.mjs <<'PROBE_EOF'
import { readFileSync } from "node:fs";
import { parseCandidates, scoreArmRun, findFaultSites, applyFaults } from "./scripts/lib/relay-audit-core.mjs";
import { plantModule, executeCandidates, evaluate, purityProblems } from "./scripts/lib/relay-audit-run.mjs";

const DIR = new URL("./scripts/fixtures/relay-audit/practice-fare/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", DIR), "utf8"));
const source = readFileSync(new URL(manifest.file, DIR), "utf8");
const schema = manifest.input_schema;
const PLANT = { module_id: manifest.module_id, source, entry: manifest.entry, schema, seed: "practice-seed-1", K: 8, sampleSize: 400, maxExposureRate: 0.25, timeoutMs: 5000, test_only: true };
const planted = plantModule(PLANT);
const run = (src, inputs) => evaluate({ source: src, entry: manifest.entry, inputs, timeoutMs: 5000 });
const faultIds = planted.key.faults.map((x) => x.id);
const f = planted.key.faults.find((x) => run(planted.delivered, [x.witness])[0] !== run(source, [x.witness])[0]);
if (!f) { console.log("FC-1: no exposing fault found (unexpected)"); process.exit(1); }
const refW = JSON.parse(run(source, [f.witness])[0]);
const delW = JSON.parse(run(planted.delivered, [f.witness])[0]);
const block = (list) => "Here.\n```candidates\n" + JSON.stringify(list) + "\n```\n";
const mk = (expected) => ({ input: f.witness, expected, clause: "c" });
const trial = (list) => {
  const { candidates } = parseCandidates(block(list), schema, { cap: 50 });
  const outputs = executeCandidates({ candidates, schema, reference: source, delivered: planted.delivered, singles: planted.singles, entry: manifest.entry, timeoutMs: 5000 });
  const s = scoreArmRun({ candidates, outputs, faultIds });
  return { classes: s.rows.map((r) => r.class), score: s.score };
};
console.log("FC-1 witness input:", JSON.stringify(f.witness));
console.log("FC-1 reference output:", JSON.stringify(refW), "delivered output:", JSON.stringify(delW));
console.log("FC-1 order A (wrong-expected first, then verified):", JSON.stringify(trial([mk(delW), mk(refW)])));
console.log("FC-1 order B (verified first, then wrong-expected):", JSON.stringify(trial([mk(refW), mk(delW)])));

const src2 = 'export function calc(i) {\n  if (i.a > 1) /fee&&due/.test(i.s);\n  const fee = i.a + i.b;\n  return { fee };\n}\n';
const sites = findFaultSites(src2);
console.log("FC-2 sites:", JSON.stringify(sites.map((s) => ({ line: s.line, original: s.original, replacement: s.replacement, operator: s.operator }))));
const andSite = sites.find((s) => s.original === "&&");
if (andSite) {
  const planted2 = applyFaults(src2, [andSite]);
  console.log("FC-2 planted module line 2 after applyFaults:", JSON.stringify(planted2.split("\n")[1]));
  console.log("FC-2 purityProblems of the planted module:", JSON.stringify(purityProblems(planted2)));
  console.log("FC-2 module loads and runs:", JSON.stringify(run(planted2, [{ a: 2, b: 3, s: "fee and due" }])));
} else {
  console.log("FC-2: no && site found inside the regex (gap closed)");
}
PROBE_EOF
node probe-fc.mjs
PROBE_EXIT=$?
rm -f probe-fc.mjs
exit $PROBE_EXIT
