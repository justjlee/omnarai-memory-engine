#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== baseline check on main: the 4 implicated suites =="
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
check() {
  n="$1"; shift
  out=$("$@" 2>&1); rc=$?
  echo "=== $n @ main: exit $rc ==="
  echo "$out" | grep -E "^(ℹ|#) (tests|pass|fail|skipped) "
  echo "$out" | grep "✖" | head -n 8
}
check "test-freshness-001-verifier" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-freshness-001-verifier.mjs
check "test-grown-guard" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-grown-guard.mjs
check "test-q5-record-fixes" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-q5-record-fixes.mjs
check "test-q5-record-fixes-2" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-q5-record-fixes-2.mjs
echo "== JOB DONE =="
