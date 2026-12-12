#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== TARGET: $(cat .github/vibe-ci/TARGET) =="
git rev-parse HEAD
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }

echo "== file hashes =="
sha256sum research/inheritance-001/handover-run1/live.mjs research/inheritance-001/handover-run1/run-live.mjs research/inheritance-001/handover-run1/harness.mjs research/inheritance-001/handover-run1/fake-network.mjs research/inheritance-001/handover-run1/run-fake.mjs research/inheritance-001/handover-run1/test-handover-run1.mjs scripts/inheritance-001/lib/adapters.mjs

echo "== 1. hand-over suite (expect 45 pass) =="
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs 2>&1 | grep -E "^# (pass|fail|tests|cancelled)" 
echo "handover-suite-exit: ${PIPESTATUS[0]}"

echo "== 2. verifier suite (expect 27 pass) =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-open-work-verifier.mjs 2>&1 | grep -E "^# (pass|fail|tests|cancelled)"
echo "verifier-suite-exit: ${PIPESTATUS[0]}"

echo "== 3. fake run twice, byte-identical =="
rm -rf /tmp/fake1 /tmp/fake2
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs --harness-commit 93d13819c22ee25e4420ff03e0bbc66bfacaac84 --scenario all --out /tmp/fake1 > /tmp/fake1-report.json 2>&1
echo "fake1-exit: $?"
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs --harness-commit 93d13819c22ee25e4420ff03e0bbc66bfacaac84 --scenario all --out /tmp/fake2 > /tmp/fake2-report.json 2>&1
echo "fake2-exit: $?"
diff -r /tmp/fake1 /tmp/fake2 && echo "FAKE-RUN-BYTE-IDENTICAL: yes"
diff /tmp/fake1-report.json /tmp/fake2-report.json && echo "FAKE-REPORT-IDENTICAL: yes"

echo "== 4. sha256sum -c SHA256SUMS =="
cd research/inheritance-001/handover-run1 && sha256sum -c SHA256SUMS 2>&1 | tail -n 5
sha256sum -c SHA256SUMS >/dev/null 2>&1; echo "sha-check-exit: $?"
cd "${GITHUB_WORKSPACE:-.}"

echo "== 5. preRunCheck worst case at placeholders =="
node --import ./scripts/lib/register-mem-blob.mjs --input-type=module -e '
import { dryRunConfig } from "./research/inheritance-001/handover-run1/run-fake.mjs";
import { preRunCheck, manifestForVerifier, validateRunConfig } from "./research/inheritance-001/handover-run1/harness.mjs";
import { buildArms } from "./research/inheritance-001/handover-run1/prompts.mjs";
const arms = buildArms();
const { manifest } = manifestForVerifier(arms);
const cfg = dryRunConfig({ harnessCommit: "93d13819c22ee25e4420ff03e0bbc66bfacaac84", manifestSha: manifest.manifest_sha256 });
console.log("config errors:", JSON.stringify(validateRunConfig(cfg)));
const pre = preRunCheck(cfg);
console.log("pre.ok:", pre.ok, "worst:", JSON.stringify(pre.worst), "byFamily:", JSON.stringify(pre.worst_usd_by_family), "ceilings:", JSON.stringify(pre.ceilings));
'

echo "== 6. run-live.mjs --check with NO keys (expect exit 3, may_run false, no send) =="
node --import ./scripts/lib/register-mem-blob.mjs --input-type=module -e '
import { dryRunConfig } from "./research/inheritance-001/handover-run1/run-fake.mjs";
import { manifestForVerifier } from "./research/inheritance-001/handover-run1/harness.mjs";
import { buildArms } from "./research/inheritance-001/handover-run1/prompts.mjs";
import { writeFileSync } from "node:fs";
const arms = buildArms();
const { manifest } = manifestForVerifier(arms);
const cfg = dryRunConfig({ harnessCommit: "93d13819c22ee25e4420ff03e0bbc66bfacaac84", manifestSha: manifest.manifest_sha256 });
writeFileSync("/tmp/cfg.json", JSON.stringify(cfg));
writeFileSync("/tmp/approval.json", JSON.stringify({ study_id: cfg.study_id, plan_sha256: "0".repeat(64), approved_by: "xz", approved_at: "2026-12-12T09:00:00.000Z", approval_words: "TEST placeholder", run_day: "2026-12-12", models: ["gemini-4-carbon","deepseek-v4-pro"], max_calls: 40, max_usd: cfg.ceilings.usd }));
writeFileSync("/tmp/reg.json", JSON.stringify({ status: "registered", registered_commit_sha: "abcdef1", study_id: cfg.study_id }));
console.log("wrote /tmp/cfg.json /tmp/approval.json /tmp/reg.json");
'
env -u GEMINI_API_KEY -u DEEPSEEK_API_KEY -u OMNARAI_LAB_LIVE node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-live.mjs --check --config /tmp/cfg.json --approval /tmp/approval.json --registration /tmp/reg.json 2>&1 | head -n 40
echo "run-live-check-exit: ${PIPESTATUS[0]}"

echo "== JOB DONE =="
