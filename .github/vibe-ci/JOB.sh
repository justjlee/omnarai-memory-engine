#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== REVIEW (TEAM ROUND FEED) v2: correct reporter greps =="
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "engine npm install FAILED"; exit 9; }
rm -rf /tmp/omnarai-mcp
git clone --quiet --depth 1 --branch team-round-feed https://github.com/justjlee/omnarai-mcp.git /tmp/omnarai-mcp
echo "mcp head: $(git -C /tmp/omnarai-mcp rev-parse HEAD)"
cd /tmp/omnarai-mcp && npm install --no-audit --no-fund >/dev/null 2>&1
out=$(npm test 2>&1); echo "=== mcp npm test exit $? ==="
echo "$out" | grep -E "^(ℹ|#) (tests|suites|pass|fail|skipped) "
echo "$out" | grep -E "✖|not ok" | head -n 15
cd "${GITHUB_WORKSPACE:-.}"
export OMNARAI_MCP_DIR=/tmp/omnarai-mcp/
check() {
  n="$1"; shift
  out=$("$@" 2>&1); rc=$?
  echo "=== $n: exit $rc ==="
  echo "$out" | grep -E "^(ℹ|#) (tests|pass|fail|skipped) "
  echo "$out" | grep "✖" | head -n 12
}
check "test-team-rounds" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-team-rounds.mjs
check "test-tool-contract" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-tool-contract.mjs
check "test-open-work-formats" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-open-work-formats.mjs
check "test-storage-classes" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-storage-classes.mjs
check "test-orientation" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-orientation.mjs
check "test-council-requests" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-council-requests.mjs
node scripts/sync-mcp-modules.mjs --check && echo "SYNC_PARITY OK" || echo "SYNC_PARITY FAILED"
node scripts/check-tool-contract.mjs >/dev/null 2>&1 && echo "TOOL_CONTRACT OK" || echo "TOOL_CONTRACT FAILED"
out=$(node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-*.mjs 2>&1); echo "=== FULL SUITE exit $? ==="
echo "$out" | grep -E "^(ℹ|#) (tests|suites|pass|fail|skipped) "
echo "$out" | grep "✖" | head -n 30
echo "== JOB DONE =="
