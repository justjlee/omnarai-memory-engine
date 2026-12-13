#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1
echo "== VA.1: rerun-t4 tests =="
NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test research/inheritance-001/handover-run1-rerun/test-rerun-t4.mjs > /tmp/t1.txt 2>&1
echo "exit=$?"
grep -E "^# (tests|pass|fail)" /tmp/t1.txt
tail -5 /tmp/t1.txt
echo "== VA.1b: rerun-t4-package tests =="
NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test research/inheritance-001/handover-run1-rerun/test-rerun-t4-package.mjs > /tmp/t2.txt 2>&1
echo "exit=$?"
grep -E "^# (tests|pass|fail)" /tmp/t2.txt
tail -5 /tmp/t2.txt
echo "== VA.1c: Duet suite (test-handover-run1-rerun) =="
NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test research/inheritance-001/handover-run1-rerun/test-handover-run1-rerun.mjs > /tmp/t3.txt 2>&1
echo "exit=$?"
grep -E "^# (tests|pass|fail)" /tmp/t3.txt
tail -5 /tmp/t3.txt
echo "== VA.1d: Run 1 harness tests =="
NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test research/inheritance-001/handover-run1/test-harness.mjs > /tmp/t4.txt 2>&1
echo "exit=$?"
grep -E "^# (tests|pass|fail)" /tmp/t4.txt
tail -5 /tmp/t4.txt
echo "== VA.1e: verifier tests =="
NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test scripts/test-inheritance-verifier.mjs > /tmp/t5.txt 2>&1
echo "exit=$?"
grep -E "^# (tests|pass|fail)" /tmp/t5.txt
tail -5 /tmp/t5.txt
echo "== node version =="; node --version
echo "== JOB DONE =="