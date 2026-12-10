#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== REVIEW (CRUX M1, gated elimination #232) at 2a50e5b on vibe-ci =="
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
echo "npm install ok"
check() {
  n="$1"; expp="$2"; expf="$3"; shift 3
  out=$("$@" 2>&1); rc=$?
  p=$(echo "$out" | grep -c '\u2714' || true); f=$(echo "$out" | grep -c '\u2716' || true)
  echo "=== $n: pass $p fail $f (expected pass $expp fail $expf), exit $rc ==="
  echo "$out" | grep -E '^. (tests|pass|fail|skipped) ' || true
  echo "$out" | grep '\u2716' | head -n 12 || true
  echo "$out" | tail -n 4
}
check "test-crux-elim-arms (expect 4 pass)" 4 0 node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-elim-arms.mjs
check "test-crux-check (expect 8 pass)" 8 0 node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-check.mjs
check "test-crux-precheck (expect 7 pass)" 7 0 node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-precheck.mjs
check "test-crux-elim-gate (expect 22 pass)" 22 0 node --test research/open-work/packages/crux-elim-gate/test-crux-elim-gate.mjs
for c in c0 c1 c2 c3; do
  echo "=== plan --gate-pair $c ==="
  node scripts/crux-check.mjs plan --gate-pair $c --gate-receipt research/open-work/packages/crux-elim-gate/live/runs/run-1/receipt.json > /tmp/plan-$c.txt 2>&1
  echo "plan exit $?"
  cat /tmp/plan-$c.txt
  echo "--- diff vs committed plan-$c.txt (no output = exact match) ---"
  diff /tmp/plan-$c.txt research/open-work/crux-check/elim-gated-2026-12-10/plan-$c.txt && echo "PLAN_MATCH $c"
done
echo "== JOB DONE =="
