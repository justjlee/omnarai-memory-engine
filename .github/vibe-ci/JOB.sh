#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1
echo "== VB.3 tests full tail =="
node --test scripts/test-receipt-replay-real-rule.mjs scripts/test-receipt-replay-check.mjs > /tmp/t.txt 2>&1
echo "exit=$?"
grep -E "^# " /tmp/t.txt
tail -12 /tmp/t.txt
echo "== node version =="; node --version
echo "== JOB DONE =="
