#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== TARGET head =="; git rev-parse HEAD
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }

F=research/open-work/drafts/handover-run1-SIGNING-TEXT-r4-filled.md
echo "== 1. sha256sum signing text (expect bb82ec3a...) =="
sha256sum "$F"
echo "== 2. grep -c full stale hash 93d13819... (FC-V26-1: must be 0) =="
grep -c 93d13819c22ee25e4420ff03e0bbc66bfacaac84 "$F" || echo "0 (no match)"
echo "== 3. stale-literal scan: WAS-only phrases must be absent (want 0 each) =="
while IFS= read -r p; do c=$(grep -c -F "$p" "$F" || true); echo "  [$c] $p"; done <<'EOF'
at the sitting, 16–18 Dec 2026
the ceiling is unset until the curator writes a figure into this line at signing
plus the excess of at most one call billed above its reservation
changed-format cycling cannot run past the stop rule
the pilot half of problem milestone 2
Owner [OWNER_VERIFIER] records, curator accepts
prior billed totals read from the budget ledger on the run day
93d13819c22ee25e4420ff03e0bbc66bfacaac84
EOF
echo "== 4. [NAME] resolution vs section 0 =="
node --input-type=module -e '
import { readFileSync } from "node:fs";
const t = readFileSync(process.argv[1], "utf8");
const s0 = t.slice(0, t.indexOf("## §0b"));
const body = t.slice(t.indexOf("## §0b"));
const names = [...new Set([...body.matchAll(/\[([A-Z][A-Z0-9_]{2,})\]/g)].map(m => m[1]))].filter(n => !n.endsWith("_"));
const rows = [...s0.matchAll(/\|\s*([A-Z][A-Z0-9_/ ]+?)\s*\|/g)].map(m => m[1]);
const missing = names.filter(n => ![...rows].some(r => r.includes(n)));
console.log("names found:", names.length, "| missing from section 0:", JSON.stringify(missing));
' "$F"
echo "== 5. commits resolvable =="
for c in 55ca272b325795dde7cac3307862d94d1b0e85f2 0e3a37f 26846544a87224031ffb1c82efad0ef5994e6b08 c1f87999a9a0c64aeceab11350d3fd373e333ff7 ac00d013f9d8c137ee11e45a482961ad751751ab e63780e9ff542fa08c702d7ca43e580428e9a686; do
  if git cat-file -e "$c^{commit}" 2>/dev/null; then echo "  OK $c"; else echo "  MISSING $c"; fi
done

echo "== 6. harness at c1f8799 (#254): hashes, HARNESS-PINS, SHA256SUMS =="
git checkout -q c1f87999a9a0c64aeceab11350d3fd373e333ff7 2>/dev/null || echo "checkout c1f8799 FAILED"
sha256sum research/inheritance-001/handover-run1/finish-map.json research/inheritance-001/handover-run1/HANDOVER-0.3-FORMAT.md research/inheritance-001/handover-run1-pins/HANDOVER-RUN1-PINS.json scripts/inheritance-001/lib/prices.mjs
echo "expect: finish-map 7dc4e266977b58115203356901d0bab826ed234ecddbd9aad9d00a54e7a9a4c8 | format 421e5b403b13270373f47f7fd186464556daf88ea15588b12dcbfe486bc6469c | prices 88a65929e2fab35d4facdebd185ce3405e3d3d1b153bcbf21686bfb85b77bbbd"
grep -n "HARNESS_COMMIT" research/inheritance-001/handover-run1/HARNESS-PINS.md | head -2
(cd research/inheritance-001/handover-run1 && sha256sum -c SHA256SUMS 2>&1 | grep -v ": OK" | head -10; echo "SHA256SUMS non-OK lines above (empty = all OK)")
echo "== 7. suites at c1f8799 (expect 52/52 across both files) =="
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs research/inheritance-001/handover-run1/test-receipt-live.mjs 2>&1 | grep -E "^# (tests|pass|fail)" 

echo "== 8. RUN_CONFIG + run-live.mjs --check at 2684654 =="
git checkout -q 26846544a87224031ffb1c82efad0ef5994e6b08 2>/dev/null || echo "checkout 2684654 FAILED"
node --import ./scripts/lib/register-mem-blob.mjs --input-type=module -e '
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { canonicalJSON } from "./api/_footprints.js";
import { OUTPUT_CAPS } from "./scripts/inheritance-001/lib/caps.mjs";
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const g = OUTPUT_CAPS["gemini-4-carbon"], d = OUTPUT_CAPS["deepseek-v4-pro"];
const config = {
  study_id: "is1-handover-run1",
  run_id: "is1-handover-run1-001",
  harness_commit: "26846544a87224031ffb1c82efad0ef5994e6b08",
  task_manifest_sha256: "0c0d55d8bffa342d7bac15b1d182aba128dbb121558f5cbdfc28ee8e0301a71f",
  pairing_seed: "round27-VA-recheck",
  timeout_ms: 600000,
  families: [
    { family: "gemini-4-carbon", model_id: "gemini-4-carbon", provider: g.provider, controls: g.controls },
    { family: "deepseek-v4-pro", model_id: "deepseek-v4-pro", provider: d.provider, controls: d.controls }
  ],
  price_sheet: { sheet_id: "prices.mjs December rows", prices: { "gemini-4-carbon": { in_per_m: 4, out_per_m: 20 }, "deepseek-v4-pro": { in_per_m: 1.32, out_per_m: 3.96 } }, non_token_fees: [] },
  input_token_rule: { "gemini-4-carbon": { chars_per_token: 4, scale: 1.6 }, "deepseek-v4-pro": { chars_per_token: 4, scale: 1.6 } },
  prior_billed: { input_tokens: 0, output_tokens: 0, usd: 0 },
  ceilings: { input_tokens: 446464, output_tokens: 360000, usd: 5.00 }
};
writeFileSync("/tmp/run-config.json", JSON.stringify(config, null, 2));
const planSha = sha(canonicalJSON(config));
writeFileSync("/tmp/approval.json", JSON.stringify({ study_id: "is1-handover-run1", plan_sha256: planSha, approved_by: "xz", approved_at: new Date().toISOString(), approval_words: "round-27 VA re-check only; no live run", max_calls: 40, max_usd: 5.00, models: ["gemini-4-carbon", "deepseek-v4-pro"], run_day: new Date().toISOString().slice(0, 10) }, null, 2));
writeFileSync("/tmp/registration.json", JSON.stringify({ status: "registered", registered_commit_sha: "55ca272", study_id: "is1-handover-run1" }, null, 2));
console.log("plan_sha256", planSha);
' || echo "config build FAILED"
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-live.mjs --check --config /tmp/run-config.json --approval /tmp/approval.json --registration /tmp/registration.json; echo "check exit: $?"
echo "== JOB DONE =="
