#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1
echo "== VA.1d: Run 1 harness (test-handover-run1) =="
NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test research/inheritance-001/handover-run1/test-handover-run1.mjs > /tmp/t4.txt 2>&1
echo "exit=$?"
grep -E "^# (tests|pass|fail)" /tmp/t4.txt
tail -3 /tmp/t4.txt
echo "== VA.1e: receipt-live =="
NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test research/inheritance-001/handover-run1/test-receipt-live.mjs > /tmp/t5.txt 2>&1
echo "exit=$?"
grep -E "^# (tests|pass|fail)" /tmp/t5.txt
tail -3 /tmp/t5.txt
echo "== VA.1f: run-day gate =="
NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test research/inheritance-001/handover-run1/test-run-day-gate.mjs > /tmp/t6.txt 2>&1
echo "exit=$?"
grep -E "^# (tests|pass|fail)" /tmp/t6.txt
tail -3 /tmp/t6.txt
echo "== VA.1g: verifier (test-inheritance-001) =="
NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test scripts/test-inheritance-001.mjs > /tmp/t7.txt 2>&1
echo "exit=$?"
grep -E "^# (tests|pass|fail)" /tmp/t7.txt
tail -3 /tmp/t7.txt
echo "== node version =="; node --version
echo "== JOB DONE =="