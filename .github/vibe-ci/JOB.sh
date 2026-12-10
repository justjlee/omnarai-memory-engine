#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== vibe-ci round-18 re-check battery =="
echo "TARGET: $(cat .github/vibe-ci/TARGET)"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
echo "npm install ok"
FAIL=0
run() {
  n="$1"; shift
  out=$("$@" 2>&1); rc=$?
  echo "=== $n (exit $rc) ==="
  echo "$out" | grep -E '^# (tests|suites|pass|fail|cancelled|skipped|todo)' || true
  echo "$out" | tail -n 3
  [ "$rc" -eq 0 ] || FAIL=1
}
run "crux-r18-money" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-r18-money.mjs
run "live-caller-manus" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-live-caller-manus.mjs
run "live-caller" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-live-caller.mjs
run "crux-gate-live" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-gate-live.mjs
run "crux-gate-live-r18" node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-gate-live-r18.mjs
run "crux-elim-gate" node --test research/open-work/packages/crux-elim-gate/test-crux-elim-gate.mjs
echo "=== dry-run ==="
D=$(mktemp -d)
out=$(node --import ./scripts/lib/register-mem-blob.mjs scripts/crux-gate-live.mjs dry-run --out "$D/r18-dry" 2>&1); rc=$?
echo "dry-run exit $rc"
echo "$out" | tail -n 25
[ "$rc" -eq 0 ] || FAIL=1
echo "=== dry-run output files ==="
find "$D" -type f | head -n 10
for f in $(find "$D" -name 'summary.json' | head -n 3); do echo "--- $f"; head -c 1500 "$f"; echo; done
grep -rhoE 'GATE_PASS|GATE_FAIL' "$D" 2>/dev/null | sort | uniq -c || true
echo "OVERALL_FAIL=$FAIL"
exit $FAIL
