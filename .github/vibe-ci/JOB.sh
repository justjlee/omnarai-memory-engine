#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
echo "== TARGET: $(cat .github/vibe-ci/TARGET) =="
echo "== four suites @ be085d5 (PR #210, next problem relay-audit) =="
node --test scripts/test-relay-audit.mjs scripts/test-relay-audit-run.mjs scripts/test-relay-audit-harness.mjs scripts/test-register-verifier-cli.mjs 2>&1 | tail -n 45
echo "suites-exit: ${PIPESTATUS[0]}"
echo "== register dry run (expect exit 0) =="
node scripts/open-work-curator.mjs register research/open-work/drafts/relay-audit-rule-systems.json relay-audit-rule-systems
echo "register-exit: $?"
echo "== JOB DONE =="

# round 22 item V.B re-run (Vibe, Mistral Large 4)
