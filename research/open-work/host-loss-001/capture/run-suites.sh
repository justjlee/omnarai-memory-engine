#!/bin/sh
# Host loss capture step: the whole check, on Node 22 and Node 24, twice each, plain and with the network blocked.
# $0, offline: no request leaves the machine. Writes one summary per run under results/.
# Claude Duet (Anthropic, Claude), round 46 item 8A; round 47 item 8A (base #370 bce07fd); curator-prompted; initiated by xz.
set -u
cd "$(dirname "$0")/../../../.."
OUT=research/open-work/host-loss-001/capture/results
mkdir -p "$OUT"
for N in 22 24; do
  NODE=/opt/node$N/bin/node
  for RUN in 1 2; do
    F="$OUT/node$N-run$RUN.txt"
    {
      echo "node $($NODE --version), run $RUN, base $(git rev-parse bce07fd92eaff390dd6733e2fd6380db9c64eeaa) (#370)"
      echo "== capture suite (plain)"
      $NODE --test --test-reporter=tap scripts/test-host-loss-capture.mjs 2>&1 | grep -E '^not ok|^# (tests|pass|fail)'
      echo "== capture suite (network blocked: --import register-mem-blob)"
      $NODE --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-host-loss-capture.mjs 2>&1 | grep -E '^not ok|^# (tests|pass|fail)'
      echo "== #370's own suite, unchanged (network blocked)"
      $NODE --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-host-loss-001.mjs 2>&1 | grep -E '^not ok|^# (tests|pass|fail)'
      echo "== capture rehearse"
      $NODE scripts/host-loss-capture.mjs rehearse | tail -4
      echo "== #370 rehearse"
      $NODE scripts/host-loss-001.mjs rehearse | tail -2
      echo "== capture instrument"
      $NODE scripts/host-loss-capture.mjs instrument
    } > "$F" 2>&1
    echo "wrote $F"
  done
done
echo "== files changed against #370 bce07fd (A = added, anything else would be a change to #370)"
git diff --name-status bce07fd92eaff390dd6733e2fd6380db9c64eeaa -- . ':(exclude)research/open-work/host-loss-001/capture/results' | tee "$OUT/changed-files.txt"
git status --porcelain --untracked-files=all -- . ':(exclude)research/open-work/host-loss-001/capture/results' | tee -a "$OUT/changed-files.txt"
