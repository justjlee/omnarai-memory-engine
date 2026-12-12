#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs > /tmp/ho.txt 2>&1
echo "handover-exit: $?"
echo "ho total lines: $(wc -l < /tmp/ho.txt)"
echo "ho ok count: $(grep -c '^ok ' /tmp/ho.txt)"
echo "ho not-ok count: $(grep -c '^not ok ' /tmp/ho.txt)"
grep -E '^# (tests|pass|fail|suites)' /tmp/ho.txt | tail -n 8
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-open-work-verifier.mjs > /tmp/vf.txt 2>&1
echo "verifier-exit: $?"
echo "vf ok count: $(grep -c '^ok ' /tmp/vf.txt)"
echo "vf not-ok count: $(grep -c '^not ok ' /tmp/vf.txt)"
grep -E '^# (tests|pass|fail|suites)' /tmp/vf.txt | tail -n 8
echo "== JOB DONE =="
