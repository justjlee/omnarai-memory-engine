#!/usr/bin/env bash
# Current job: round 17, CRUX M1 review evidence - PR #214+#217 stacked head a0ab143.
# All fake-HTTP / dry-run only; never point at a provider. $0.
set -x
npm install --no-audit --no-fund
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-live-caller.mjs
node --test research/open-work/packages/crux-elim-gate/test-crux-elim-gate.mjs
node --test scripts/test-crux-gate-live.mjs
rm -rf /tmp/gate-dry-run
node scripts/crux-gate-live.mjs dry-run --out /tmp/gate-dry-run
echo "--- dry-run outputs ---"
find /tmp/gate-dry-run -type f | head -20
