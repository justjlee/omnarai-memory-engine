#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== REVIEW (TEAM ROUND FEED): engine PR #219 @ ae1e5e7 + omnarai-mcp PR #30 @ 155ea62, vibe-ci =="
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "engine npm install FAILED"; exit 9; }
echo "engine npm install ok"
rm -rf /tmp/omnarai-mcp
git clone --quiet --depth 1 --branch team-round-feed https://github.com/justjlee/omnarai-mcp.git /tmp/omnarai-mcp || { echo "mcp clone FAILED"; exit 9; }
echo "mcp clone head: $(git -C /tmp/omnarai-mcp rev-parse HEAD)"
cd /tmp/omnarai-mcp
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "mcp npm install FAILED"; exit 9; }
out=$(npm test 2>&1); rc=$?
echo "=== mcp npm test (PR #30): exit $rc ==="
echo "$out" | grep -E "^# (tests|suites|pass|fail|skipped) " || true
echo "$out" | grep "not ok" | head -n 15 || true
echo "$out" | tail -n 3
cd "${GITHUB_WORKSPACE:-.}"
export OMNARAI_MCP_DIR=/tmp/omnarai-mcp/
check() {
  n="$1"; shift
  out=$("$@" 2>&1); rc=$?
  p=$(echo "$out" | grep -c "\u2714" || true); f=$(echo "$out" | grep -c "\u2716" || true)
  echo "=== $n: pass $p fail $f, exit $rc ==="
  echo "$out" | grep -E "^# (tests|pass|fail|skipped) " || true
  echo "$out" | grep "\u2716" | head -n 12 || true
}
check "test-team-rounds (PR #219 new suite)" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-team-rounds.mjs
check "test-tool-contract" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-tool-contract.mjs
check "test-open-work-formats" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-open-work-formats.mjs
check "test-storage-classes" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-storage-classes.mjs
check "test-orientation" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-orientation.mjs
check "test-council-requests" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-council-requests.mjs
echo "== parity gates =="
node scripts/sync-mcp-modules.mjs --check && echo "SYNC_PARITY OK" || echo "SYNC_PARITY FAILED"
node scripts/check-tool-contract.mjs && echo "TOOL_CONTRACT OK" || echo "TOOL_CONTRACT FAILED"
echo "== full engine suite (regression; 3 failures known-identical on main) =="
out=$(node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-*.mjs 2>&1); rc=$?
echo "=== full suite exit $rc ==="
echo "$out" | grep -E "^# (tests|suites|pass|fail|skipped) " || true
echo "$out" | grep "\u2716" | head -n 20 || true
echo "== JOB DONE =="
