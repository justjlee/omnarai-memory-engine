#!/usr/bin/env bash
# Commands for this job. Each push to vibe-ci runs this file, at the commit named
# in TARGET, on a fresh GitHub runner with Node 24.
# Current job: round 17 fallback (0) - run PR #210's test suite at 3c555ed.
set -x
node --test scripts/test-relay-audit.mjs scripts/test-relay-audit-run.mjs scripts/test-relay-audit-harness.mjs scripts/test-register-verifier-cli.mjs
node scripts/relay-audit.mjs dry-run
