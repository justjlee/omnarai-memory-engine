#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
echo "== TARGET: $(cat .github/vibe-ci/TARGET) =="
echo "== hand-over Run 1 tests (expect 28/28) =="
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs 2>&1 | tail -n 60
echo "handover-tests-exit: ${PIPESTATUS[0]}"
echo "== verifier suite (expect 27/27) =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-open-work-verifier.mjs 2>&1 | tail -n 60
echo "verifier-tests-exit: ${PIPESTATUS[0]}"
echo "== fake-network run 1 =="
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs --harness-commit 87fc41c126640bc9dd3d4a32ba79a81d29be2876 --scenario E2E-1 --out /tmp/fake-run1 > /tmp/fake1.json 2>&1
echo "fake1-exit: $?"
sha256sum /tmp/fake-run1/E2E-1/raw-run.json /tmp/fake-run1/E2E-1/sidecar.json /tmp/fake-run1/E2E-1/call-log.json /tmp/fake-run1/E2E-1/receipt.json /tmp/fake-run1/E2E-1/evaluation.json
echo "== fake-network run 2 (byte-identical check) =="
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs --harness-commit 87fc41c126640bc9dd3d4a32ba79a81d29be2876 --scenario E2E-1 --out /tmp/fake-run2 > /tmp/fake2.json 2>&1
echo "fake2-exit: $?"
sha256sum /tmp/fake-run2/E2E-1/raw-run.json /tmp/fake-run2/E2E-1/sidecar.json /tmp/fake-run2/E2E-1/call-log.json /tmp/fake-run2/E2E-1/receipt.json /tmp/fake-run2/E2E-1/evaluation.json
echo "== byte-identical diff =="
diff /tmp/fake-run1/E2E-1/raw-run.json /tmp/fake-run2/E2E-1/raw-run.json && echo "raw-run: IDENTICAL"
diff /tmp/fake-run1/E2E-1/sidecar.json /tmp/fake-run2/E2E-1/sidecar.json && echo "sidecar: IDENTICAL"
diff /tmp/fake-run1/E2E-1/call-log.json /tmp/fake-run2/E2E-1/call-log.json && echo "call-log: IDENTICAL"
diff /tmp/fake-run1/E2E-1/receipt.json /tmp/fake-run2/E2E-1/receipt.json && echo "receipt: IDENTICAL"
diff /tmp/fake-run1/E2E-1/evaluation.json /tmp/fake-run2/E2E-1/evaluation.json && echo "evaluation: IDENTICAL"
echo "== sha256sum -c SHA256SUMS =="
cd research/inheritance-001/handover-run1 && sha256sum -c SHA256SUMS 2>&1
echo "sha-check-exit: $?"
echo "== JOB DONE =="
