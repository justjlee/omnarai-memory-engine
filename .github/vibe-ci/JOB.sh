#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
echo "== node --test scripts/test-correction-relay-runner.mjs =="
node --test scripts/test-correction-relay-runner.mjs 2>&1 | tail -n 30
echo "runner-exit: ${PIPESTATUS[0]}"
echo "== node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-live-caller.mjs =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-live-caller.mjs 2>&1 | tail -n 30
echo "caller-exit: ${PIPESTATUS[0]}"
echo "== plan =="
node scripts/correction-relay-live.mjs plan 2>&1 | tail -n 20
echo "plan-exit: ${PIPESTATUS[0]}"
echo "== dry-run =="
node scripts/correction-relay-live.mjs dry-run --out /tmp/p6dry 2>&1 | tail -n 10
echo "dry-exit: ${PIPESTATUS[0]}"
echo "== JOB DONE =="

