#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== node =="; node --version
echo "== target =="; git log -1 --oneline
npm ci --no-audit --no-fund >/dev/null 2>&1 || { echo "npm ci failed; npm install"; npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "NPM INSTALL FAILED"; exit 9; }; }
echo "== file sha256 at target =="
sha256sum scripts/fixtures/relay-audit/practice-fare/module.mjs scripts/fixtures/relay-audit/practice-fare/SPEC.md scripts/fixtures/relay-audit/practice-fare/manifest.json scripts/relay-audit.mjs
echo "== suites (tail) =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-relay-audit.mjs scripts/test-relay-audit-run.mjs scripts/test-relay-audit-harness.mjs scripts/test-relay-audit-planter.mjs scripts/test-relay-audit-pair.mjs 2>&1 | tail -25
echo "== suites summary counts =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-relay-audit.mjs scripts/test-relay-audit-run.mjs scripts/test-relay-audit-harness.mjs scripts/test-relay-audit-planter.mjs scripts/test-relay-audit-pair.mjs 2>&1 | grep -E "^# (tests|suites|pass|fail|cancelled|skipped|todo) " || echo "no summary lines"
echo "== practice run 1 =="
node --import ./scripts/lib/register-mem-blob.mjs scripts/relay-audit.mjs practice > /tmp/p1.txt 2>&1; echo "exit1=$?"
echo "sha256 run1:"; sha256sum /tmp/p1.txt
echo "== practice run 2 =="
node --import ./scripts/lib/register-mem-blob.mjs scripts/relay-audit.mjs practice > /tmp/p2.txt 2>&1; echo "exit2=$?"
echo "sha256 run2:"; sha256sum /tmp/p2.txt
if diff -q /tmp/p1.txt /tmp/p2.txt >/dev/null; then echo "PRACTICE RUNS BYTE-IDENTICAL"; else echo "PRACTICE RUNS DIFFER"; diff /tmp/p1.txt /tmp/p2.txt | head -30; fi
echo "== practice output (run 1) =="
cat /tmp/p1.txt
echo "== witness script =="
cat > vibe-witness-va.mjs <<'WSEOF'
import { readFileSync } from "node:fs";
import { sha256, canonical } from "./scripts/lib/relay-audit-core.mjs";
import { plantModule, evaluate } from "./scripts/lib/relay-audit-run.mjs";
const manifestText = readFileSync("scripts/fixtures/relay-audit/practice-fare/manifest.json", "utf8");
const manifest = JSON.parse(manifestText);
const source = readFileSync("scripts/fixtures/relay-audit/practice-fare/" + manifest.file, "utf8");
const spec = readFileSync("scripts/fixtures/relay-audit/practice-fare/SPEC.md", "utf8");
const timeoutMs = 5000;
console.log("HASH reference(module.mjs)", sha256(source));
console.log("HASH SPEC.md", sha256(spec));
console.log("HASH manifest.json", sha256(manifestText));
console.log("HASH relay-audit.mjs", sha256(readFileSync("scripts/relay-audit.mjs", "utf8")));
const p = plantModule({ module_id: manifest.module_id, source, entry: manifest.entry, schema: manifest.input_schema, seed: "practice-seed-1", K: 8, sampleSize: 400, maxExposureRate: 0.25, maxTableShare: 1, timeoutMs, test_only: true });
console.log("HASH delivered", p.delivered_sha256);
console.log("HASH key", p.key_sha256);
console.log("COUNT faults", p.key.faults.length, "rejected", p.rejected.length, "masking", JSON.stringify(p.masking));
for (const f of p.key.faults) {
  const w = f.witness;
  const refOut = evaluate({ source, entry: manifest.entry, inputs: [w], timeoutMs })[0];
  const singleOut = evaluate({ source: p.singles[f.id], entry: manifest.entry, inputs: [w], timeoutMs })[0];
  const delOut = evaluate({ source: p.delivered, entry: manifest.entry, inputs: [w], timeoutMs })[0];
  console.log("FAULT " + f.id + " kind=" + f.operator + " line=" + f.line + (f.end_line ? "-" + f.end_line : "") + " exposed=" + f.exposed + "/" + f.sampled);
  console.log("  edit: " + JSON.stringify(f.original) + " -> " + JSON.stringify(f.replacement));
  console.log("  witness: " + canonical(w));
  console.log("  reference:  " + refOut);
  console.log("  singleFault:" + singleOut + "  DIFFERS=" + (refOut !== singleOut));
  console.log("  delivered:  " + delOut);
}
WSEOF
node --import ./scripts/lib/register-mem-blob.mjs vibe-witness-va.mjs 2>&1
echo "== JOB DONE =="
