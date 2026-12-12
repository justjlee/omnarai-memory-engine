#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs > /tmp/ho.txt 2>&1
echo "handover-exit: $?"
grep -E '^ℹ (tests|pass|fail)' /tmp/ho.txt | tail -n 4
echo "ho-not-ok: $(grep -c '^not ok ' /tmp/ho.txt)"
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-open-work-verifier.mjs > /tmp/vf.txt 2>&1
echo "verifier-exit: $?"
grep -E '^ℹ (tests|pass|fail)' /tmp/vf.txt | tail -n 4
echo "vf-not-ok: $(grep -c '^not ok ' /tmp/vf.txt)"
cd research/inheritance-001/handover-run1
sha256sum -c SHA256SUMS > /tmp/sha.txt 2>&1; echo "sha-exit: $?"; echo "sha-ok: $(grep -c ': OK' /tmp/sha.txt)"
cd "${GITHUB_WORKSPACE:-.}"
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs --harness-commit ac00d013f9d8c137ee11e45a482961ad751751ab --out /tmp/fakeA > /tmp/f1.txt 2>&1; echo "fake1-exit: $?"
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs --harness-commit ac00d013f9d8c137ee11e45a482961ad751751ab --out /tmp/fakeB > /tmp/f2.txt 2>&1; echo "fake2-exit: $?"
diff -r /tmp/fakeA /tmp/fakeB > /tmp/diff.txt 2>&1; echo "fake-diff-exit: $?"
node --import ./scripts/lib/register-mem-blob.mjs --input-type=module -e "
import { dryRunConfig } from './research/inheritance-001/handover-run1/run-fake.mjs';
import { writeFileSync } from 'node:fs';
const cfg = dryRunConfig({ harnessCommit: 'ac00d013f9d8c137ee11e45a482961ad751751ab', manifestSha: '0c0d55d8bffa342d7bac15b1d182aba128dbb121558f5cbdfc28ee8e0301a71f' });
cfg.run_id = 'is1-handover-run1-001';
cfg.study_id = 'IS1-HANDOVER-RUN1';
writeFileSync('/tmp/run-config.json', JSON.stringify(cfg));
writeFileSync('/tmp/approval.json', JSON.stringify({ run_day: '2026-12-12', approved_at: '2026-12-12T10:00:00.000Z', approved_by: 'xz', max_calls: 40, max_usd: 5.0, plan_sha256: 'placeholder' }));
writeFileSync('/tmp/registration.json', JSON.stringify({ registered_commit_sha: '0e3a37f929867b9e3c4dffe5b6e621923257b7b8' }));
"
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-live.mjs --check --config /tmp/run-config.json --approval /tmp/approval.json --registration /tmp/registration.json > /tmp/check.txt 2>&1; echo "check-exit: $?"; head -n 45 /tmp/check.txt
echo "== JOB DONE =="
