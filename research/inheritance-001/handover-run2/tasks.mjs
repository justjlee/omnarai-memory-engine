// Hand-over Run 2: the held-out tasks. Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz.
//
// Milestone 3 asks for non-pilot held-out tasks. A task is refused (TASK_NOT_HELD_OUT) when any of these holds:
//   its id or sealed commitment is one of Run 1's tasks; its program's op set is one Run 1 used, or one any calibration
//   probe used (probe.mjs calibrationOpSets); or the curator's held_out_exclusions name its id, its commitment or its op
//   set. Pilot 002's sealed draw is not in this repository (sealed/README.md), so "non-pilot" is enforced only through
//   held_out_exclusions: the curator lists Pilot 002's task ids, commitments and op sets there from the private plan.
// The tasks file is pinned by the sha256 of its bytes and bound by a manifest hash (V3, the verifier's own manifest shape).
// On the real path the file must sit outside the repository (sealed/README.md) and may not be TEST-ONLY (V4).
import { readFileSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseStrictJson, buildTaskManifestFromPlan, computeSealedTaskCommitment } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { calibrationOpSets } from "../../../scripts/inheritance-001/lib/probe.mjs";
import { setKey } from "../../../scripts/inheritance-001/lib/families.mjs";

export const TASKS_SCHEMA = "handover-run2-tasks/0.1-draft";
export const REPO_ROOT = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const HIDDEN_CHECKS = 8;

export class TaskSourceError extends Error {
  constructor(code, detail) { super(`${code}: ${detail}`); this.code = code; }
}
export const opSetOf = (sealed) => setKey((sealed.program || []).map((s) => s.op));

// bytes: the tasks file's exact bytes. path: where it was read from (null for in-memory TEST-ONLY tasks).
export function loadHeldOutTasks({ bytes, path = null, config, source, realPath }) {
  const ts = config.task_source;
  const got = sha(bytes);
  if (got !== ts.tasks_sha256) throw new TaskSourceError("TASKS_PIN_MISMATCH", `tasks file sha256 ${got} != pinned ${ts.tasks_sha256}`);
  const file = parseStrictJson(bytes, "tasks file");
  const keys = ["schema", "test_only", "draw_id", "draw_sha256", "tasks"];
  for (const k of Object.keys(file)) if (!keys.includes(k)) throw new TaskSourceError("TASKS_MALFORMED", `unknown key ${k}`);
  if (file.schema !== TASKS_SCHEMA || typeof file.test_only !== "boolean" || !Array.isArray(file.tasks)) throw new TaskSourceError("TASKS_MALFORMED", "schema, test_only and tasks are required");
  if ((ts.kind === "test-only-generated") !== file.test_only) throw new TaskSourceError("TASKS_KIND", `task_source.kind ${ts.kind} but file test_only ${file.test_only}`);
  if (realPath) {
    if (file.test_only || ts.kind !== "sealed-file") throw new TaskSourceError("TEST_ONLY_ON_REAL_PATH", "TEST-ONLY tasks are refused on the real path (V4)");
    if (!path) throw new TaskSourceError("TASKS_PATH", "the real path reads the sealed tasks from a file");
    const real = realpathSync(path);
    if (real === REPO_ROOT || real.startsWith(REPO_ROOT + sep)) throw new TaskSourceError("SEALED_IN_REPO", "the sealed tasks file is inside the repository (sealed/README.md)");
  }
  let built;
  try { built = buildTaskManifestFromPlan({ study_id: file.draw_id, plan_sha256: file.draw_sha256 }, file.tasks); }
  catch (e) { throw new TaskSourceError("TASKS_MALFORMED", e.message); }
  if (built.manifest.manifest_sha256 !== ts.manifest_sha256) throw new TaskSourceError("TASK_MANIFEST_MISMATCH", `built ${built.manifest.manifest_sha256} != pinned ${ts.manifest_sha256}`);

  const ex = config.held_out_exclusions;
  const cal = calibrationOpSets();
  const refused = [];
  const ids = new Set();
  for (const t of file.tasks) {
    const id = t.public.id, s = t.sealed, why = [];
    if (s.task_id !== id) why.push("sealed.task_id differs from public.id");
    if (ids.has(id)) why.push("duplicate task id");
    ids.add(id);
    if (!Array.isArray(s.checks) || s.checks.length !== HIDDEN_CHECKS) why.push(`needs ${HIDDEN_CHECKS} hidden checks`);
    const commit = computeSealedTaskCommitment(s), ops = opSetOf(s);
    if (source.run1_task_ids.has(id)) why.push("is a Run 1 task");
    if (source.run1_commitments.has(commit)) why.push("has a Run 1 task's sealed commitment");
    if (source.run1_op_sets.has(ops)) why.push(`op set ${ops} was a Run 1 task's`);
    if (cal.has(ops)) why.push(`op set ${ops} is a calibration probe's`);
    if (ex.task_ids.includes(id)) why.push("named in held_out_exclusions.task_ids");
    if (ex.sealed_commitments.includes(commit)) why.push("named in held_out_exclusions.sealed_commitments");
    if (ex.op_sets.includes(ops)) why.push(`op set ${ops} named in held_out_exclusions.op_sets`);
    if (why.length) refused.push(`${id}: ${why.join("; ")}`);
  }
  if (refused.length) throw Object.assign(new TaskSourceError("TASK_NOT_HELD_OUT", refused.join(" | ")), { refused });
  if (file.tasks.length < config.blocks_per_family) throw new TaskSourceError("TOO_FEW_TASKS", `${file.tasks.length} tasks < blocks_per_family ${config.blocks_per_family}`);
  return { file, test_only: file.test_only, tasks: file.tasks, manifest: built.manifest, sealedIndex: built.sealedIndex };
}
