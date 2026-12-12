#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
echo "== hand-over suite full tail =="
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs > /tmp/ho.txt 2>&1
echo "handover-exit: $?"
grep -E "^# " /tmp/ho.txt | tail -n 12
echo "-- failures, if any:"
grep -E "not ok" /tmp/ho.txt | head -n 20
echo "== verifier suite full tail =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-open-work-verifier.mjs > /tmp/vf.txt 2>&1
echo "verifier-exit: $?"
grep -E "^# " /tmp/vf.txt | tail -n 12
echo "-- failures, if any:"
grep -E "not ok" /tmp/vf.txt | head -n 20
echo "== node version =="
node --version
echo "== JOB DONE =="
