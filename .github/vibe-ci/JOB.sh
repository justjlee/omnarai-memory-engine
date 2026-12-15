#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/tmp/npm.log 2>&1; echo "npm exit=$?"
echo "== TEST-PROTOCOL at main 6742fcf =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-protocol.mjs 2>&1 | grep -E "^ℹ (tests|pass|fail)"
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-protocol.mjs 2>&1 | grep -E "^not ok" | head -5
echo "== JOB DONE =="
