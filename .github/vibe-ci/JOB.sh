#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== VB target =="; git log -1 --oneline
npm install --no-audit --no-fund >/dev/null 2>&1
echo "== VB.1 hashes (expect checker a21c9779..., sample 6388288d..., rule c2770dcd...) =="
sha256sum scripts/receipt-replay-check.mjs research/open-work/receipt-replay/sample-2026-12-12.jsonl research/open-work/receipt-replay/comparison-rule.json
echo "== VB.2 diff stat 4d45e1f..16ff45a =="
git diff 4d45e1f3b6cc288bab922ff565e56830a7a80720 16ff45a50643c1ce839eb890994bca9538941166 --stat
echo "== VB.2b rule file diff =="
git diff 4d45e1f3b6cc288bab922ff565e56830a7a80720 16ff45a50643c1ce839eb890994bca9538941166 -- research/open-work/receipt-replay/comparison-rule.json
echo "== VB.3 tests =="
node --test scripts/test-receipt-replay-real-rule.mjs scripts/test-receipt-replay-check.mjs 2>&1 | grep -E "^# (tests|pass|fail|suites)" 
echo "== VB.4 demos =="
for b in complete missing-input altered-value; do
  echo "--- bundle $b ---"
  node scripts/receipt-replay-check.mjs --bundle scripts/fixtures/receipt-replay/$b --rules scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json --test-only
  echo "exit=$?"
done
echo "== VB.5 real rule on real path (testOnly false) =="
node --input-type=module -e 'import {validateRules} from "./scripts/receipt-replay-check.mjs"; import fs from "node:fs"; validateRules(JSON.parse(fs.readFileSync("research/open-work/receipt-replay/comparison-rule.json","utf8")), {testOnly:false}); console.log("real rule: accepted")'
echo "exit=$?"
echo "== VB.6 fault VB-F1: rename open_values -> curator_values on a copy =="
node --input-type=module -e '
import {validateRules} from "./scripts/receipt-replay-check.mjs";
import fs from "node:fs";
const r = JSON.parse(fs.readFileSync("research/open-work/receipt-replay/comparison-rule.json","utf8"));
const rename = (o) => { for (const k of Object.keys(o)) { if (k === "open_values") { o["curator_values"] = o[k]; delete o[k]; } else if (typeof o[k] === "object" && o[k] !== null) rename(o[k]); } };
rename(r);
try { validateRules(r, {testOnly:false}); console.log("FAULT VB-F1: curator_values ACCEPTED (BAD)"); }
catch (e) { console.log("FAULT VB-F1 refused:", String(e.message).slice(0,300)); }
'
echo "== JOB DONE =="
