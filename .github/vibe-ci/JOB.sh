#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "npm install FAILED"; exit 9; }
node --import ./scripts/lib/register-mem-blob.mjs --input-type=module -e "
import { RULES_SHA256, IS1_INTERPRETER_SHA256, IS1_VERIFIER_SELF_SHA256, buildTaskManifestFromPlan, computeTaskManifestSha256 } from './scripts/inheritance-001/lib/open-work-verifier.mjs';
import { buildArms } from './research/inheritance-001/handover-run1/prompts.mjs';
console.log('RULES_SHA256', RULES_SHA256);
console.log('INTERPRETER', IS1_INTERPRETER_SHA256);
console.log('VERIFIER_SELF', IS1_VERIFIER_SELF_SHA256);
const ARMS = buildArms();
const { manifest } = buildTaskManifestFromPlan(ARMS.plan, ',');
console.log('manifest_sha256', manifest.manifest_sha256, 'tasks', manifest.tasks.length);
console.log('plan_sha256', ARMS.plan.plan_sha256);
"
echo "== JOB DONE =="
