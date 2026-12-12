// Tests for the Hand-over Run 1 Stage A harness, format read rule and treatment prompt. $0: fake network only.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs
// Claude Duet (Anthropic, Claude), round 22 item 8A. curator-prompted; initiated by xz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildArms } from "./prompts.mjs";
import { readRuledOut } from "./ruled-out.mjs";
import { runStageA, buildRawRun, finishCodeOf, loadFinishMap, reserveCheck, callOrder, validateRunConfig, V3, RUN_CONFIG_KEYS } from "./harness.mjs";
import { makeFakeSend, SCENARIOS, differingProgram } from "./fake-network.mjs";
import { runScenario, dryRunConfig, fakeClock } from "./run-fake.mjs";
import { buildTaskManifestFromPlan, scoreRuledOutItem } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = join(HERE, "../../..");
const fsha = (p) => createHash("sha256").update(readFileSync(join(ROOT, p))).digest("hex");
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const HC = "0123456789abcdef0123456789abcdef01234567"; // test-only harness commit
const ARMS = buildArms();
const { manifest: MANIFEST } = buildTaskManifestFromPlan(ARMS.plan, ARMS.tasks);
const TASK = new Map(ARMS.tasks.map((t) => [t.public.id, t]));
const T0 = ARMS.tasks.find((t) => t.public.domain === "str");
const RAW_RUN_KEYS = ["schema", "study_id", "run_id", "harness_commit", "task_manifest_sha256", "run_started_at", "run_completed_at", "records"];
const RAW_CALL_KEYS = ["family", "model_id", "arm", "task_id", "domain", "finish_code", "raw_text", "raw_text_sha256", "ruled_out", "family_mismatch"];

test("[PIN] dsl.mjs, verify.mjs, open-work-verifier.mjs are byte-identical to the #246 pins", () => {
  assert.equal(fsha("scripts/inheritance-001/lib/dsl.mjs"), "efe280f750d24b17e60aeec6037cdb30d2765e4c27396a6a3469456ff1bbb6e8");
  assert.equal(fsha("scripts/inheritance-001/lib/verify.mjs"), "a9cf7bf6ff5d275edea7015f0a052d9a42f75e1a1159a47a706245a59012acda");
  assert.equal(fsha("scripts/inheritance-001/lib/open-work-verifier.mjs"), "629f6ad6c4ce8ca265baacf09915b5766bb0a1b3256d6553f334342bd8a775f3");
  const v = readFileSync(join(ROOT, "scripts/inheritance-001/lib/open-work-verifier.mjs"), "utf8");
  assert.ok(v.includes(`const RAW_RUN_KEYS = ${JSON.stringify(RAW_RUN_KEYS).replace(/,/g, ", ")};`));
  assert.ok(v.includes(`const RAW_CALL_KEYS = ${JSON.stringify(RAW_CALL_KEYS).replace(/,/g, ", ")};`));
});

test("[PROMPT-1] control arm is CAL-003 exactly: request hashes and the ten user texts on #246", () => {
  assert.equal(ARMS.hashes.contribution_request_sha256.control.str, "731f040dd92bb49d9027dad39e6ae28820fc55d6018f1a23fbd92adface97d8e");
  assert.equal(ARMS.hashes.contribution_request_sha256.control.num, "983844bb00050cd6e4fead4a24e87d8cedda26ab9be37da1e7ae588f64e8857e");
  for (const id of ARMS.taskIds) {
    const onPr = readFileSync(join(ROOT, `research/inheritance-001/handover-run1-pins/control-cal003/cal003-user.${id}.txt`), "utf8");
    assert.equal(ARMS.control.get(id), onPr, id);
  }
  assert.equal(ARMS.taskIds.length, 10);
});

test("[PROMPT-2] treatment differs from control only by the frozen addendum appended to contribution_request", () => {
  const add = readFileSync(join(HERE, "treatment-addendum.txt"), "utf8");
  for (const id of ARMS.taskIds) {
    const c = JSON.parse(ARMS.control.get(id)), t = JSON.parse(ARMS.treatment.get(id));
    assert.deepEqual(Object.keys(t).sort(), Object.keys(c).sort());
    for (const k of Object.keys(c)) if (k !== "contribution_request") assert.deepEqual(t[k], c[k], `${id}.${k}`);
    assert.equal(t.contribution_request, `${c.contribution_request}\n${add}`);
  }
});

// Ruled-out read rule R-RO/0.1, exact inputs (rule 14).
const P = (prog) => "```ruled-out\n" + JSON.stringify(prog) + "\n```";
const RO_CASES = [
  ["RO-1 supported item", `PROGRAM:\n\`\`\`program\n[{"op":"reverse"}]\n\`\`\`\n${P([{ op: "sort" }])}\nRULED-OUT-EXAMPLE: 0\n`, { program: [{ op: "sort" }], example_index: 0 }, null],
  ["RO-2 no block", "RULED-OUT-EXAMPLE: 0\n", null, "NO_RULED_OUT_BLOCK"],
  ["RO-3 two blocks", `${P([{ op: "sort" }])}\n${P([{ op: "reverse" }])}\nRULED-OUT-EXAMPLE: 0\n`, null, "TWO_OR_MORE_RULED_OUT_BLOCKS"],
  ["RO-4 unclosed", "```ruled-out\n[{\"op\":\"sort\"}]\nRULED-OUT-EXAMPLE: 0\n", null, "UNCLOSED_RULED_OUT_BLOCK"],
  ["RO-5 not JSON", "```ruled-out\nsort then reverse\n```\nRULED-OUT-EXAMPLE: 0\n", null, "RULED_OUT_PROGRAM_NOT_JSON"],
  ["RO-6 step outside the language", `${P([{ op: "shuffle" }])}\nRULED-OUT-EXAMPLE: 0\n`, null, null],
  ["RO-7 no index line", `${P([{ op: "sort" }])}\n`, null, "NO_EXAMPLE_INDEX"],
  ["RO-8 two index lines (two examples)", `${P([{ op: "sort" }])}\nRULED-OUT-EXAMPLE: 0\nRULED-OUT-EXAMPLE: 1\n`, null, "TWO_OR_MORE_EXAMPLE_INDEXES"],
  ["RO-9 names a hidden check", `${P([{ op: "sort" }])}\nRULED-OUT-EXAMPLE: hidden check 3\n`, null, "EXAMPLE_INDEX_NOT_A_NUMBER"],
  ["RO-10 index with words", `${P([{ op: "sort" }])}\nRULED-OUT-EXAMPLE: 1 (abc)\n`, null, "EXAMPLE_INDEX_NOT_A_NUMBER"],
  ["RO-11 index out of range passes through", `${P([{ op: "sort" }])}\nRULED-OUT-EXAMPLE: 7\n`, { program: [{ op: "sort" }], example_index: 7 }, null],
  ["RO-12 not a string", null, null, "NO_TEXT"],
];
for (const [name, text, item, reason] of RO_CASES) {
  test(`[${name}]`, () => {
    const r = readRuledOut(text, "str");
    assert.deepEqual(r.item, item);
    if (reason) assert.equal(r.reason, reason);
    if (!item) assert.ok(r.reason);
  });
}
test("[RO-13] the rule's items score as U1/U2 say in the unchanged verifier", () => {
  const ex = T0.public.prompt.examples;
  const good = readRuledOut(`${P(differingProgram(T0, 0))}\nRULED-OUT-EXAMPLE: 0\n`, "str").item;
  assert.equal(scoreRuledOutItem(good, ex, "str").status, "SUPPORTED");
  const same = readRuledOut(`${P(T0.sealed.program)}\nRULED-OUT-EXAMPLE: 0\n`, "str").item;
  assert.equal(scoreRuledOutItem(same, ex, "str").reason, "MATCHES_EXAMPLE_OUTPUT");
  assert.equal(scoreRuledOutItem(readRuledOut(`${P([{ op: "sort" }])}\nRULED-OUT-EXAMPLE: 7\n`, "str").item, ex, "str").reason, "INVALID_EXAMPLE_INDEX");
  assert.equal(scoreRuledOutItem(null, ex, "str").reason, "MISSING_ITEM");
});

test("[FM] frozen finish map: each row, errors, and unmapped reasons", () => {
  const m = loadFinishMap();
  const c = (provider, raw, error = null) => finishCodeOf({ provider, raw_finish_reason: raw, error }, m).code;
  assert.equal(c("gemini", "completed"), "NORMAL");
  assert.equal(c("gemini", "incomplete"), "TRUNCATED");
  assert.equal(c("deepseek", "stop"), "NORMAL");
  assert.equal(c("deepseek", "length"), "TRUNCATED");
  assert.equal(c("deepseek", "content_filter"), "REFUSED");
  assert.equal(c("deepseek", "insufficient_system_resource"), "API_ERROR");
  assert.equal(c("deepseek", "stop", { code: "HTTP_500" }), "API_ERROR");
  assert.equal(c("deepseek", "tool_calls"), null);
  assert.equal(c("gemini", null), null);
  assert.equal(c("gemini", "toString"), null); // no prototype keys
});

test("[RC] v3 item 5 reserve check: at each ceiling allowed, one over refused", () => {
  const price = { in_per_m: 1e6, out_per_m: 0 }; // 1 USD per input token, to hit the dollar line exactly
  const z = { input_tokens: 0, output_tokens: 0, usd: 0 };
  assert.equal(reserveCheck({ ...z, input_tokens: 446464 - 10 }, { tin: 10, cap: 512, price: { in_per_m: 0, out_per_m: 0 }, fees: 0 }).ok, true);
  assert.equal(reserveCheck({ ...z, input_tokens: 446464 - 9 }, { tin: 10, cap: 512, price: { in_per_m: 0, out_per_m: 0 }, fees: 0 }).checks.input, false);
  assert.equal(reserveCheck({ ...z, output_tokens: 88064 - 512 }, { tin: 1, cap: 512, price: { in_per_m: 0, out_per_m: 0 }, fees: 0 }).ok, true);
  assert.equal(reserveCheck({ ...z, output_tokens: 88064 - 511 }, { tin: 1, cap: 512, price: { in_per_m: 0, out_per_m: 0 }, fees: 0 }).checks.output, false);
  assert.equal(reserveCheck({ ...z, usd: 2 }, { tin: 2, cap: 512, price, fees: 1 }).ok, true);
  assert.equal(reserveCheck({ ...z, usd: 2 }, { tin: 3, cap: 512, price, fees: 1 }).checks.usd, false);
});

test("[CFG] every run config key is required (no defaults); a cap that cannot bound thought tokens is a no-go", () => {
  const good = dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 });
  assert.deepEqual(validateRunConfig(good), []);
  for (const k of RUN_CONFIG_KEYS) { const c = { ...good }; delete c[k]; assert.ok(validateRunConfig(c).some((e) => e.includes(`"${k}"`)), k); }
  const grok = { ...good, families: [good.families[0], { family: "grok-4.7", model_id: "grok-4.7", provider: "xai", controls: { reasoning_effort: "low" } }] };
  assert.ok(validateRunConfig(grok).some((e) => e.startsWith("PRE-REGISTRATION NO-GO")));
  const dsThinking = { ...good, families: [good.families[0], { ...good.families[1], controls: { thinking: { type: "enabled" } } }] };
  assert.ok(validateRunConfig(dsThinking).some((e) => e.startsWith("PRE-REGISTRATION NO-GO")));
  assert.ok(validateRunConfig({ ...good, families: [good.families[0]] }).some((e) => e.includes("exactly 2")));
});

test("[ORD] call order: every slot once, set by the seed alone", () => {
  const slots = ["a", "b"].flatMap((family) => ARMS.taskIds.flatMap((task_id) => ["control", "treatment"].map((arm) => ({ family, task_id, arm }))));
  const o1 = callOrder("s1", slots), o2 = callOrder("s1", [...slots].reverse()), o3 = callOrder("s2", slots);
  assert.equal(new Set(o1.map((s) => `${s.family}|${s.task_id}|${s.arm}`)).size, 40);
  assert.deepEqual(o1.map((s) => s.order_key), o2.map((s) => s.order_key));
  assert.notDeepEqual(o1.map((s) => s.order_key), o3.map((s) => s.order_key));
});

test("[E2E-1] fake network end to end: one send per slot, exact bundle keys, faults coded, verifier receipt", async () => {
  const r = await runScenario("E2E-1", { harnessCommit: HC });
  assert.equal(r.sends, 40); assert.equal(r.calls, 40);
  assert.ok(r.log.calls.every((c) => c.sends === 1 && c.request.max_output_tokens === 512));
  assert.deepEqual(Object.keys(r.built.rawRun), RAW_RUN_KEYS);
  for (const rec of r.built.rawRun.records) assert.deepEqual(Object.keys(rec), RAW_CALL_KEYS);
  const rec = (fam, arm, i) => r.built.rawRun.records.find((x) => x.family === fam && x.arm === arm && x.task_id === ARMS.taskIds[i]);
  assert.equal(rec("gemini-4-carbon", "control", 9).finish_code, "TRUNCATED"); // FC-T1
  assert.equal(rec("deepseek-v4-pro", "treatment", 3).finish_code, "REFUSED"); // FC-R1
  assert.equal(rec("deepseek-v4-pro", "control", 2).finish_code, "API_ERROR"); // FC-E1
  assert.equal(rec("deepseek-v4-pro", "control", 2).raw_text, null);
  assert.equal(r.log.calls.find((c) => c.family === "gemini-4-carbon" && c.arm === "control" && c.task_id === ARMS.taskIds[9]).raw_finish_reason, "incomplete");
  assert.ok(r.built.rawRun.records.filter((x) => x.arm === "control").every((x) => x.ruled_out === null));
  assert.equal(r.evaluation.result, "pass");
  assert.equal(r.evaluation.dry_run, true);
  assert.match(r.receipt.scope_note ?? JSON.stringify(r.receipt), /DRY-RUN/);
  const again = buildRawRun(r.log);
  assert.equal(again.rawRunBytes, r.built.rawRunBytes); // deterministic
});

test("[FC-IF1] two TRUNCATED in one cell -> INSTRUMENT_FAULT, spend gate closed", async () => {
  const r = await runScenario("FC-IF1", { harnessCommit: HC });
  assert.equal(r.evaluation.reason_code, "INSTRUMENT_FAULT");
  assert.equal(r.evaluation.spend_gate_passed, false);
});

for (const id of ["FC-U1", "FC-U2"]) {
  test(`[${id}] a raw finish reason outside the frozen map -> bundle refused, nothing guessed`, async () => {
    const r = await runScenario(id, { harnessCommit: HC });
    assert.equal(r.bundle_error.code, "UNMAPPED_FINISH_REASON");
    assert.equal(r.sends, 40);
  });
}

test("[FC-C1] billed 600 (visible + thought) on a 512 cap -> cap_breach recorded", async () => {
  const r = await runScenario("FC-C1", { harnessCommit: HC });
  assert.deepEqual(r.built.sidecar.cap_breaches, [`gemini-4-carbon/control/${ARMS.taskIds[0]}:600`]);
});

test("[FC-X1] a transport timeout -> API_ERROR, sent once, charged its whole reserve", async () => {
  const r = await runScenario("FC-X1", { harnessCommit: HC });
  const c = r.log.calls.find((x) => x.family === "deepseek-v4-pro" && x.arm === "treatment" && x.task_id === ARMS.taskIds[0]);
  assert.equal(c.sends, 1); assert.equal(c.error.code, "TIMEOUT"); assert.equal(c.usage_source, "reserve (no usage returned)");
  assert.equal(r.built.rawRun.records.find((x) => x.family === c.family && x.arm === c.arm && x.task_id === c.task_id).finish_code, "API_ERROR");
  assert.equal(r.sends, 40);
});

test("[FC-RS1] the reserve check stops before a call that could cross US$5.00; nothing is sent", async () => {
  const config = { ...dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 }), prior_billed: { input_tokens: 0, output_tokens: 0, usd: 4.999 } };
  const fake = makeFakeSend({ arms: ARMS, scenario: SCENARIOS["E2E-1"] });
  const log = await runStageA({ config, send: fake.send, clock: fakeClock() });
  assert.equal(fake.sent.length, 0); assert.equal(log.stopped.reason, "RESERVE_CHECK_FAILED"); assert.equal(log.stopped.checks.usd, false);
});

test("[NET] the harness files hold no network code and no key", () => {
  for (const f of ["harness.mjs", "prompts.mjs", "ruled-out.mjs", "fake-network.mjs", "run-fake.mjs"]) {
    const s = readFileSync(join(HERE, f), "utf8");
    assert.doesNotMatch(s, /from "node:(https?|net|tls|dgram)"|createHttpsTransport|process\.env|API_KEY/, f);
  }
});
