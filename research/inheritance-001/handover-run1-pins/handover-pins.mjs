// Round 21 item 8A (Claude Duet): recompute the hand-over Run 1 $0 pins from the repository.
// Usage: node --import ./scripts/lib/register-mem-blob.mjs <this file> <repo root at the commit> [--emit-texts <dir>]
// $0: no provider is called, no key is read, no network.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(process.argv[2] || ".");
const emitIdx = process.argv.indexOf("--emit-texts");
const emitDir = emitIdx > 0 ? resolve(process.argv[emitIdx + 1]) : null;
const imp = (p) => import(pathToFileURL(join(root, p)).href);
const fileSha = (p) => createHash("sha256").update(readFileSync(join(root, p))).digest("hex");
const textSha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

const { canonicalJSON } = await imp("api/_footprints.js");
const { sha256: canonSha } = await imp("scripts/inheritance-001/lib/canon.mjs");
const probe = await imp("scripts/inheritance-001/lib/probe.mjs");
const { SYSTEM_PROMPT } = await imp("scripts/inheritance-001/lib/context.mjs");
const V = await imp("scripts/inheritance-001/lib/open-work-verifier.mjs");

const PLAN_PATH = "research/inheritance-001/pilot/IS1-PROBE-CAL-003-plan.json";
const files = [PLAN_PATH,
  "scripts/inheritance-001/lib/open-work-verifier.mjs", "scripts/inheritance-001/lib/dsl.mjs",
  "scripts/inheritance-001/lib/verify.mjs", "scripts/inheritance-001/lib/probe.mjs",
  "scripts/inheritance-001/lib/context.mjs", "scripts/inheritance-001/lib/language.mjs",
  "scripts/inheritance-001/lib/canon.mjs", "api/_footprints.js",
  "scripts/test-inheritance-001-open-work-verifier.mjs", "research/inheritance-001/IS1-DATA-ONLY-VERIFIER.md"];
const out = { schema: "handover-run1-pins/round21", files: {} };
for (const f of files) out.files[f] = fileSha(f);

// (4a) plan_sha256: three ways
const disk = JSON.parse(readFileSync(join(root, PLAN_PATH), "utf8"));
const { plan_sha256: diskStated, ...diskBody } = disk;
const recomputedFromFile = canonSha(diskBody); // sha256(canonicalJSON(plan without plan_sha256)), as plan.mjs/probe.mjs build it
const { plan, tasks, contexts } = probe.buildProbe({ probe: probe.PROBE_3 });
out.plan = {
  stated_in_file: diskStated,
  recomputed_from_file_body: recomputedFromFile,
  rebuilt_from_seed_buildProbe_PROBE_3: plan.plan_sha256,
  constant_in_probe_mjs: probe.PROBE_3.plan_sha256,
  rebuilt_body_equals_file_body: canonicalJSON(diskBody) === canonicalJSON((({ plan_sha256, ...b }) => b)(plan)),
  rule: "plan_sha256 = sha256(canonicalJSON(plan object without its plan_sha256 key)), canonicalJSON = sorted-keys-json/1 (api/_footprints.js)",
};
// (4b) task composition
const comp = (arr) => arr.reduce((m, t) => ((m[t.domain] = (m[t.domain] || 0) + 1), m), {});
out.composition = { from_file_tasks: comp(disk.tasks), n_tasks_file: disk.tasks.length, from_rebuilt_tasks: comp(tasks.map((t) => t.public)), n_families: disk.families.length, families_by_domain: comp(disk.families), calls_in_plan: disk.calls.length, models_in_plan: disk.models.map((m) => m.model_id) };
// (4c) manifest
const { manifest } = V.buildTaskManifestFromPlan(plan, tasks);
const recomputedManifest = textSha(canonicalJSON({ manifest_id: manifest.manifest_id, plan_sha256: manifest.plan_sha256, tasks: manifest.tasks }));
out.task_manifest = { ...manifest, manifest_sha256_recomputed_by_rule: recomputedManifest,
  rule: "manifest_sha256 = sha256(canonicalJSON({manifest_id, plan_sha256, tasks})), tasks = [{task_id, domain, checks_sha256, examples_sha256, sealed_commitment_sha256}] in plan order",
  task_ids_equal_file_order: JSON.stringify(manifest.tasks.map((t) => t.task_id)) === JSON.stringify(disk.tasks.map((t) => t.id)) };
// verifier constants
out.verifier = { IS1_VERIFIER_VERSION: V.IS1_VERIFIER_VERSION, IS1_INTERPRETER_SHA256: V.IS1_INTERPRETER_SHA256,
  IS1_HISTORICAL_INTERPRETER_SHA256: V.IS1_HISTORICAL_INTERPRETER_SHA256, IS1_VERIFIER_SELF_SHA256: V.IS1_VERIFIER_SELF_SHA256,
  RULES_SHA256: V.RULES_SHA256, STAGE_A_RAW_SCHEMA: V.STAGE_A_RAW_SCHEMA,
  interpreter_rule_check: textSha(readFileSync(join(root, "scripts/inheritance-001/lib/verify.mjs"), "utf8") + readFileSync(join(root, "scripts/inheritance-001/lib/dsl.mjs"), "utf8")) };
// (3) control: the CAL-003 request, as code rebuilds it
const byDomain = {};
for (const c of plan.calls) { const ctx = contexts.get(c.call_id); (byDomain[c.domain] ||= new Set()).add(ctx.context.contribution_request); }
const req = {}; for (const d of Object.keys(byDomain)) { const arr = [...byDomain[d]]; req[d] = { distinct_texts: arr.length, sha256: textSha(arr[0]), chars: arr[0].length }; if (emitDir) { mkdirSync(emitDir, { recursive: true }); writeFileSync(join(emitDir, `cal003-contribution-request.${d}.txt`), arr[0]); } }
const perTask = {};
for (const c of plan.calls) { const t = contexts.get(c.call_id).text; (perTask[c.task_id] ||= new Set()).add(textSha(t)); }
const userTexts = Object.fromEntries(Object.entries(perTask).map(([k, s]) => [k, [...s]]));
if (emitDir) { writeFileSync(join(emitDir, "cal003-system-prompt.txt"), SYSTEM_PROMPT);
  // both models get the same user text for a task (checked below), so one file per task
  for (const c of plan.calls) writeFileSync(join(emitDir, `cal003-user.${c.task_id}.txt`), contexts.get(c.call_id).text); }
out.control_prompt_cal003 = {
  system_prompt_sha256: textSha(SYSTEM_PROMPT), system_prompt_chars: SYSTEM_PROMPT.length,
  contribution_request_by_domain: req,
  plan_recorded_contribution_request_sha256: disk.params.contribution_request_sha256,
  matches_plan: Object.keys(req).every((d) => req[d].sha256 === disk.params.contribution_request_sha256[d]),
  user_text_sha256_by_task: userTexts,
  user_text_same_for_both_models_every_task: Object.values(userTexts).every((a) => a.length === 1),
  call_shape: "input = { system: SYSTEM_PROMPT, user: buildProducerContext(...).text } (probe.mjs runProducerProbe)",
  probe3_params: disk.params,
};
console.log(JSON.stringify(out, null, 2));
