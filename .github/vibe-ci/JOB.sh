#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1
echo "== VA detailed test counts =="
for t in research/inheritance-001/handover-run1-rerun/test-rerun-t4.mjs research/inheritance-001/handover-run1-rerun/test-rerun-t4-package.mjs research/inheritance-001/handover-run1-rerun/test-handover-run1-rerun.mjs research/inheritance-001/handover-run1/test-handover-run1.mjs research/inheritance-001/handover-run1/test-receipt-live.mjs research/inheritance-001/handover-run1/test-run-day-gate.mjs scripts/test-inheritance-001.mjs; do
  echo "--- $t ---"
  NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs" node --test "$t" 2>&1 | grep -E "^(# tests|# pass|# fail|not ok)" | head -5
done
echo "== node version =="; node --version
echo "== JOB DONE =="