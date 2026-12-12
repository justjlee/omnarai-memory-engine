// Hand-over Run 1: both Stage A arms, built by code from frozen files. Claude Duet (Anthropic, Claude), round 22 item 8A.
// curator-prompted; initiated by xz. $0: no network, no keys.
//   control   = CAL-003 exactly as probe.mjs builds it (buildProbe(PROBE_3)): SYSTEM_PROMPT + the task's user text.
//   treatment = the same frame with contribution_request = CAL-003's request + "\n" + treatment-addendum.txt, serialized the
//               same way (context.mjs serialize = canonicalJSON). Same SYSTEM_PROMPT. Nothing else differs.
// Hashes (NOTE-R21-2 allows either): per-domain sha256 of each arm's contribution_request, per-task sha256 of each arm's
// user text, and one bundle sha256 = sha256(canonicalJSON({system, control:{task_id: text}, treatment:{task_id: text}})).
//   node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/prompts.mjs [--emit <dir>]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildProbe, PROBE_3 } from "../../../scripts/inheritance-001/lib/probe.mjs";
import { SYSTEM_PROMPT, serialize } from "../../../scripts/inheritance-001/lib/context.mjs";
import { canonicalJSON } from "../../../api/_footprints.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
export const ADDENDUM_PATH = join(HERE, "treatment-addendum.txt");
export const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
export const fileSha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

export function buildArms({ addendum = readFileSync(ADDENDUM_PATH, "utf8") } = {}) {
  const { plan, tasks, contexts } = buildProbe({ probe: PROBE_3 });
  const control = new Map(), treatment = new Map(), requests = { control: {}, treatment: {} };
  for (const c of plan.calls) {
    const ctx = contexts.get(c.call_id);
    const ctrlText = ctx.text;
    const treatedReq = `${ctx.context.contribution_request}\n${addendum}`;
    const trtText = serialize({ ...ctx.context, contribution_request: treatedReq });
    for (const [m, t] of [[control, ctrlText], [treatment, trtText]]) {
      if (m.has(c.task_id) && m.get(c.task_id) !== t) throw new Error(`ARM_TEXT_DIFFERS_BY_MODEL ${c.task_id}`);
      m.set(c.task_id, t);
    }
    for (const [arm, r] of [["control", ctx.context.contribution_request], ["treatment", treatedReq]]) {
      const d = c.domain;
      if (requests[arm][d] !== undefined && requests[arm][d] !== r) throw new Error(`REQUEST_DIFFERS_IN_DOMAIN ${arm} ${d}`);
      requests[arm][d] = r;
    }
  }
  const taskIds = plan.tasks.map((t) => t.id);
  const obj = (m) => Object.fromEntries(taskIds.map((id) => [id, m.get(id)]));
  const bundle = { system: SYSTEM_PROMPT, control: obj(control), treatment: obj(treatment) };
  const hashes = {
    addendum_sha256: sha(addendum),
    system_prompt_sha256: sha(SYSTEM_PROMPT),
    contribution_request_sha256: Object.fromEntries(["control", "treatment"].map((a) => [a, Object.fromEntries(Object.entries(requests[a]).sort().map(([d, r]) => [d, sha(r)]))])),
    user_text_sha256: Object.fromEntries(taskIds.map((id) => [id, { control: sha(control.get(id)), treatment: sha(treatment.get(id)) }])),
    user_text_chars: Object.fromEntries(taskIds.map((id) => [id, { control: control.get(id).length, treatment: treatment.get(id).length }])),
    bundle_rule: "sha256(canonicalJSON({system, control:{task_id:user_text}, treatment:{task_id:user_text}}))",
    bundle_sha256: sha(canonicalJSON(bundle)),
  };
  return { plan, tasks, taskIds, system: SYSTEM_PROMPT, control, treatment, requests, hashes };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = buildArms();
  const i = process.argv.indexOf("--emit");
  if (i > 0) {
    const dir = process.argv[i + 1];
    mkdirSync(dir, { recursive: true });
    for (const d of Object.keys(a.requests.treatment)) writeFileSync(join(dir, `treatment-contribution-request.${d}.txt`), a.requests.treatment[d]);
    for (const id of a.taskIds) writeFileSync(join(dir, `treatment-user.${id}.txt`), a.treatment.get(id));
  }
  console.log(JSON.stringify(a.hashes, null, 2));
}
