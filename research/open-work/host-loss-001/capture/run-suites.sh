#!/bin/sh
# Host loss capture step: the whole check, on Node 22 and Node 24, twice each, plain and with the network blocked.
# $0, offline: no request leaves the machine. Writes one summary per run under results/.
# Claude Duet (Anthropic, Claude), round 46 item 8A; round 47 item 8A (base #370 bce07fd); curator-prompted; initiated by xz.
# Relay #35 milestone-1 freeze (Claude Code, Anthropic): Antigravity N-1, no hard-coded Node path. Each Node is found as
#   1. the environment override HL_NODE22 / HL_NODE24 (a path to that Node's binary), else
#   2. `node22` / `node24` on PATH, else
#   3. `node` on PATH,
# and is used only if its major version is the one asked for (a wrong-version override is refused, never relabelled).
#   sh run-suites.sh           run everything (needs both Nodes)
#   sh run-suites.sh --which   print the Node chosen for each version and exit (0 if both found, 1 otherwise)
# BASE (default: the instrument commit with N47-1, 990387e) is the commit the "changed files" list is taken against.
set -u

resolve_node() { # $1 = major version; prints the binary, or a reason on stderr and returns 1
  eval "o=\${HL_NODE$1:-}"
  if [ -n "$o" ]; then
    if [ ! -x "$o" ]; then echo "HL_NODE$1=$o is not an executable" >&2; return 1; fi
    v=$("$o" -p 'process.versions.node.split(".")[0]' 2>/dev/null) || { echo "HL_NODE$1=$o does not run" >&2; return 1; }
    if [ "$v" != "$1" ]; then echo "HL_NODE$1=$o is Node $v, not Node $1" >&2; return 1; fi
    echo "$o"; return 0
  fi
  for name in "node$1" node; do
    c=$(command -v "$name" 2>/dev/null) || continue
    [ -n "$c" ] && [ -x "$c" ] || continue
    v=$("$c" -p 'process.versions.node.split(".")[0]' 2>/dev/null) || continue
    if [ "$v" = "$1" ]; then echo "$c"; return 0; fi
  done
  echo "no Node $1: set HL_NODE$1 to its binary, or put node$1 (or a Node $1 node) on PATH" >&2
  return 1
}

if [ "${1:-}" = "--which" ]; then
  rc=0
  for N in 22 24; do
    if p=$(resolve_node $N); then echo "node$N $p"; else echo "node$N NOT FOUND"; rc=1; fi
  done
  exit $rc
fi
if [ $# -gt 0 ]; then echo "usage: sh run-suites.sh [--which]" >&2; exit 2; fi

NODE22=$(resolve_node 22) || exit 1
NODE24=$(resolve_node 24) || exit 1
BASE=${BASE:-990387e}
cd "$(dirname "$0")/../../../.."
OUT=research/open-work/host-loss-001/capture/results
mkdir -p "$OUT"
for N in 22 24; do
  eval "NODE=\$NODE$N"
  for RUN in 1 2; do
    F="$OUT/node$N-run$RUN.txt"
    {
      echo "node $($NODE --version), run $RUN, head $(git rev-parse HEAD)"
      echo "== capture suite (plain)"
      $NODE --test --test-reporter=tap scripts/test-host-loss-capture.mjs 2>&1 | grep -E '^not ok|^# (tests|pass|fail)'
      echo "== capture suite (network blocked: --import register-mem-blob)"
      $NODE --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-host-loss-capture.mjs 2>&1 | grep -E '^not ok|^# (tests|pass|fail)'
      echo "== instrument suite (plain)"
      $NODE --test --test-reporter=tap scripts/test-host-loss-001.mjs 2>&1 | grep -E '^not ok|^# (tests|pass|fail)'
      echo "== instrument suite (network blocked)"
      $NODE --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-host-loss-001.mjs 2>&1 | grep -E '^not ok|^# (tests|pass|fail)'
      echo "== capture rehearse"
      $NODE scripts/host-loss-capture.mjs rehearse | tail -4
      echo "== instrument rehearse"
      $NODE scripts/host-loss-001.mjs rehearse | tail -2
      echo "== capture instrument"
      $NODE scripts/host-loss-capture.mjs instrument
    } > "$F" 2>&1
    echo "wrote $F"
  done
done
echo "== files changed against $BASE (A = added)"
git diff --name-status "$BASE" -- . ':(exclude)research/open-work/host-loss-001/capture/results' | tee "$OUT/changed-files.txt"
git status --porcelain --untracked-files=all -- . ':(exclude)research/open-work/host-loss-001/capture/results' | tee -a "$OUT/changed-files.txt"
