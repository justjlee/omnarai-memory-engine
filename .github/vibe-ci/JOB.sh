#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
echo "== engine team-rounds tests @ ae1e5e7 (PR #219) =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-team-rounds.mjs 2>&1 | tail -n 30
echo "team-exit: ${PIPESTATUS[0]}"
echo "== omnarai-mcp PR #30 (155ea62) npm test =="
git clone --depth 1 --branch team-round-feed https://github.com/justjlee/omnarai-mcp /tmp/omcp >/dev/null 2>&1 || { echo "clone FAILED"; exit 9; }
cd /tmp/omcp
echo "mcp head: $(git rev-parse HEAD)"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "mcp npm install FAILED"; exit 9; }
npm test 2>&1 | tail -n 12
echo "mcp-exit: ${PIPESTATUS[0]}"
echo "== JOB DONE =="
