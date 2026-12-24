#!/bin/sh
# Round 47 item 5A (Dot R47-F1): the settle suite and every budget suite the diff touches, one run, on the node
# first on PATH. From the repository root:
#   sh docs/budget-settle/round47/run-suites.sh > out.txt 2>&1
# Hermetic: the in-memory blob store for every suite that reads a ledger; no key, no network, $0.
L=./scripts/lib/register-mem-blob.mjs
echo "node $(node --version) | HEAD $(git rev-parse HEAD) | tree $(git diff --quiet HEAD && echo clean || echo dirty)"
run() { echo; echo "=== $*"; "$@"; echo "=== exit $?"; }
run node --import $L --test scripts/test-budget-settle.mjs
run node scripts/test-budget.mjs
run node --import $L scripts/test-spend-gaps.mjs
run node --import $L --test scripts/test-council-requests.mjs
run node --import $L --test scripts/test-private-move.mjs
run node --import $L --test scripts/test-storage-classes.mjs
run node --test scripts/test-correction-relay-runner.mjs
run node scripts/check-storage-classes.mjs
