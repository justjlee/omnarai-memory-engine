#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund 2>&1 | tail -2
echo "node $(node --version)"
echo "== git log =="
git log --oneline -3
echo "== SHA256SUMS check =="
sha256sum -c research/open-work/do-not-rediscover-001/run-2026-12-19/SHA256SUMS
echo "== scorer hash at 52da946 (expect 1a0e117e...) =="
git show 52da946:scripts/dnr-001-score.mjs | sha256sum
echo "== scorer hash at HEAD =="
sha256sum scripts/dnr-001-score.mjs
echo "== re-score run 1 =="
node scripts/dnr-001-score.mjs --act research/open-work/do-not-rediscover-001/freeze/act.json --manifest research/open-work/do-not-rediscover-001/freeze/manifest.json --prompts research/open-work/do-not-rediscover-001/freeze/prompts.json --replies research/open-work/do-not-rediscover-001/run-2026-12-19/replies.json --threshold-t 0.2 --invalid-limit 0.2 --out /tmp/rescore1.json
echo "rescore1 exit=$?"
sha256sum /tmp/rescore1.json
echo "== re-score run 2 =="
node scripts/dnr-001-score.mjs --act research/open-work/do-not-rediscover-001/freeze/act.json --manifest research/open-work/do-not-rediscover-001/freeze/manifest.json --prompts research/open-work/do-not-rediscover-001/freeze/prompts.json --replies research/open-work/do-not-rediscover-001/run-2026-12-19/replies.json --threshold-t 0.2 --invalid-limit 0.2 --out /tmp/rescore2.json
echo "rescore2 exit=$?"
sha256sum /tmp/rescore2.json
echo "== published table =="
sha256sum research/open-work/do-not-rediscover-001/run-2026-12-19/table.json
echo "== rescore verdict =="
node -e 'const o=JSON.parse(require("fs").readFileSync("/tmp/rescore1.json","utf8")); console.log(JSON.stringify(o,null,2).substring(0,3000))'
echo "== cell count check =="
node -e 'const r=JSON.parse(require("fs").readFileSync("research/open-work/do-not-rediscover-001/run-2026-12-19/replies.json","utf8")); const cells = r.cells || r.replies || r; const arr = Array.isArray(cells)?cells:(cells.cells||[]); console.log("cells:", arr.length); if(arr[0]) console.log("first cell keys:", Object.keys(arr[0]).join(","));'
echo "== JOB DONE =="
