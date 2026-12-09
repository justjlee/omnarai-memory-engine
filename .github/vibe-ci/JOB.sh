#!/usr/bin/env bash
# Commands for this job. Each push to vibe-ci runs this file, at the commit named
# in TARGET, on a fresh GitHub runner with Node 24.
# Current job: round 17 fallback (0) - run PR #210's test suite at 3c555ed.
# v2: install dependencies first (fresh runners have no node_modules).
set -x
npm install --no-audit --no-fund
node --test scripts/test-relay-audit.mjs scripts/test-relay-audit-run.mjs scripts/test-relay-audit-harness.mjs scripts/test-register-verifier-cli.mjs
node scripts/relay-audit.mjs dry-run
