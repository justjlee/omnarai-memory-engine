#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== target =="; git log -1 --oneline
npm install --no-audit --no-fund >/dev/null 2>&1
echo "== Q1 sha256 of frozen files =="
sha256sum scripts/receipt-replay-check.mjs research/open-work/receipt-replay/sample-2026-12-12.jsonl research/open-work/receipt-replay/comparison-rule.json
echo "== Q2 demo rows =="
for b in complete missing-input altered-value; do
  echo "--- bundle: $b ---"
  node scripts/receipt-replay-check.mjs --bundle "scripts/fixtures/receipt-replay/$b" --rules scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json --test-only
  echo "exit=$?"
done
echo "== Q3 tests =="
node --test scripts/test-receipt-replay-check.mjs > /tmp/q3.txt 2>&1
echo "test-exit=$?"
tail -30 /tmp/q3.txt
echo "== Q4 rebuild fixtures =="
node scripts/build-receipt-replay-fixtures.mjs
echo "build-exit=$?"
echo "git status after rebuild:"; git status --short; echo "(end git status)"
echo "== Q5 fault cases on copies of complete/ =="
RULES=scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json
rm -rf /tmp/fc-a && cp -r scripts/fixtures/receipt-replay/complete /tmp/fc-a
rm /tmp/fc-a/files/research/open-work/receipt-replay/test-only/run/data.json
echo "--- fault a: deleted data.json, NOT declared missing in bundle.json ---"
node scripts/receipt-replay-check.mjs --bundle /tmp/fc-a --rules "$RULES" --test-only
echo "exit=$?"
rm -rf /tmp/fc-b && cp -r scripts/fixtures/receipt-replay/complete /tmp/fc-b
printf 'X' >> /tmp/fc-b/files/research/open-work/receipt-replay/test-only/run/data.json
echo "--- fault b: one byte appended to data.json ---"
node scripts/receipt-replay-check.mjs --bundle /tmp/fc-b --rules "$RULES" --test-only
echo "exit=$?"
rm -rf /tmp/fc-c && cp -r scripts/fixtures/receipt-replay/complete /tmp/fc-c
sed -i 's/0000000000000000000000000000000000000000/main/g' /tmp/fc-c/bundle.json
echo "--- fault c: commit fields replaced with main ---"
node scripts/receipt-replay-check.mjs --bundle /tmp/fc-c --rules "$RULES" --test-only
echo "exit=$?"
echo "== JOB DONE =="
