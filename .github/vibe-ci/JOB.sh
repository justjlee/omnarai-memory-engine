#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "node $(node --version)"
echo "== file hashes =="
sha256sum scripts/withdrawn-evidence.mjs scripts/test-withdrawn-evidence.mjs research/open-work/withdrawn-evidence/values-template.json research/open-work/withdrawn-evidence/schemas/*.json
echo "== test suite run 1 (Node 24) =="
node --test scripts/test-withdrawn-evidence.mjs 2>&1 | tail -12
echo "== test suite run 2 (Node 24) =="
node --test scripts/test-withdrawn-evidence.mjs 2>&1 | tail -12
B=research/open-work/withdrawn-evidence/fixtures/test-only
for i in 1 2; do
  for d in pass fail inconclusive; do
    node scripts/withdrawn-evidence.mjs score \
      --cases $B/$d/cases.json --manifest $B/$d/manifest.json --key $B/$d/key.json \
      --values $B/$d/values.json --sealing $B/$d/sealing.json \
      --executed-at 2026-12-15T12:00:00.000Z --test-only > /tmp/we-$d-$i.out 2>/dev/null
    echo "run$i $d exit=$? stdout_sha=$(sha256sum /tmp/we-$d-$i.out | cut -d' ' -f1) $(node -p 'const o=JSON.parse(require("fs").readFileSync("/tmp/we-"+process.argv[1]+"-"+process.argv[2]+".out","utf8")); "verdict="+o.verdict+" result="+o.result_sha256+" table="+o.table_sha256' $d $i)"
  done
done
echo "== real path refusal check (no --test-only on TEST-ONLY fixtures, expect exit 2) =="
node scripts/withdrawn-evidence.mjs score \
  --cases $B/pass/cases.json --manifest $B/pass/manifest.json --key $B/pass/key.json \
  --values $B/pass/values.json --sealing $B/pass/sealing.json \
  --executed-at 2026-12-15T12:00:00.000Z > /tmp/we-real.out 2>&1
echo "realpath exit=$?"
head -2 /tmp/we-real.out
echo "== JOB DONE =="
