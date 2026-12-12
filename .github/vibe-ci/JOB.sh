#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs > /tmp/ho.txt 2>&1
echo "handover-exit: $?"
grep -E '^# (tests|pass|fail)' /tmp/ho.txt | tail -n 6
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-open-work-verifier.mjs > /tmp/vf.txt 2>&1
echo "verifier-exit: $?"
grep -E '^# (tests|pass|fail)' /tmp/vf.txt | tail -n 6
cd research/inheritance-001/handover-run1
sha256sum -c SHA256SUMS > /tmp/sha.txt 2>&1; echo "sha-exit: $?"; grep -c ': OK' /tmp/sha.txt; grep -v ': OK' /tmp/sha.txt | head -n 5
node run-fake.mjs > /tmp/f1.txt 2>&1; echo "fake1-exit: $?"
rm -rf /tmp/fake-run-1 && cp -r fake-run /tmp/fake-run-1
node run-fake.mjs > /tmp/f2.txt 2>&1; echo "fake2-exit: $?"
diff -r /tmp/fake-run-1 fake-run > /tmp/diff.txt 2>&1; echo "fake-diff-exit: $?"
node run-live.mjs --check > /tmp/check.txt 2>&1; echo "check-exit: $?"; head -n 40 /tmp/check.txt
echo "== JOB DONE =="
