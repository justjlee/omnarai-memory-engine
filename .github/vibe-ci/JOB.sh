#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== vibe-ci round-18 regression check at b3de73c (the head the round-18 review accepted) =="
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
echo "npm install ok"
B=b682125ae158277aae3ab6d492546cbb6e15dc55
curl -fsSL -o scripts/test-crux-r18-money.mjs "https://raw.githubusercontent.com/justjlee/omnarai-memory-engine/$B/scripts/test-crux-r18-money.mjs" || { echo "fetch money FAILED"; exit 9; }
curl -fsSL -o scripts/test-live-caller-manus.mjs "https://raw.githubusercontent.com/justjlee/omnarai-memory-engine/$B/scripts/test-live-caller-manus.mjs" || { echo "fetch manus FAILED"; exit 9; }
echo "fetched both test files verbatim from $B"
check() {
  n="$1"; expp="$2"; expf="$3"; shift 3
  out=$("$@" 2>&1); rc=$?
  p=$(echo "$out" | grep -c '\u2714' || true); f=$(echo "$out" | grep -c '\u2716' || true)
  echo "=== $n: pass $p fail $f (expected pass $expp fail $expf), exit $rc ==="
  echo "$out" | grep -E '^. (tests|pass|fail|skipped) ' || true
  echo "$out" | grep '\u2716' | head -n 12 || true
  echo "$out" | tail -n 4
  if [ "$p" = "$expp" ] && [ "$f" = "$expf" ]; then echo "REGRESSION_CONFIRMED $n"; else echo "REGRESSION_UNEXPECTED $n"; fi
}
check "crux-r18-money-at-b3de73c" 0 5 node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-r18-money.mjs
check "live-caller-manus-at-b3de73c" 4 3 node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-live-caller-manus.mjs
