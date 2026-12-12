#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
echo "== TARGET: $(cat .github/vibe-ci/TARGET) =="
echo "== sha256sum -c SHA256SUMS at PR head =="
cd research/inheritance-001/handover-run1 && sha256sum -c SHA256SUMS 2>&1
echo "sha-check-exit: $?"
echo "== also run all scenarios =="
cd "${GITHUB_WORKSPACE:-.}"
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs --harness-commit 617c29873a075affdba253f7a482df5390131c1f --scenario all 2>&1 | tail -n 80
echo "all-scenarios-exit: $?"
echo "== JOB DONE =="
