#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
git checkout -q c1f87999a9a0c64aeceab11350d3fd373e333ff7 2>/dev/null || echo "checkout c1f8799 FAILED"
echo "== suites at c1f8799 =="
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs research/inheritance-001/handover-run1/test-receipt-live.mjs 2>&1 | tail -30
echo "== single-file counts =="
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs 2>&1 | grep -E "^# (tests|suites|pass|fail|cancelled)" || true
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-receipt-live.mjs 2>&1 | grep -E "^# (tests|suites|pass|fail|cancelled)" || true
echo "== stale-phrase hit location check at 55ca272 =="
git checkout -q 55ca272b325795dde7cac3307862d94d1b0e85f2 2>/dev/null || echo "checkout 55ca272 FAILED"
grep -n "16–18 Dec 2026" research/open-work/drafts/handover-run1-SIGNING-TEXT-r4-filled.md || echo "no en-dash 16–18 hit"
grep -n "16-18 Dec 2026" research/open-work/drafts/handover-run1-SIGNING-TEXT-r4-filled.md || echo "no hyphen 16-18 hit"
echo "== JOB DONE =="
