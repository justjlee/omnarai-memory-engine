// Tests for the Hand-over Run 1 Stage A harness, format read rule and treatment prompt. $0: fake network only.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs
// Claude Duet (Anthropic, Claude), round 22 item 8A; round 23 item 8A (ceilings, live gate); round 24 item 8A (the
// per-family cap of DL-0091: DeepSeek V4 Pro 12,000, Gemini 4 Carbon 6,000). curator-prompted; initiated by xz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildArms } from "./prompts.mjs";
import { readRuledOut } from "./ruled-out.mjs";
import { runStageA, buildRawRun, finishCodeOf, loadFinishMap, reserveCheck, callOrder, validateRunConfig, preRunCheck, manifestForVerifier, producerCapOf, V3, RUN_CONFIG_KEYS } from "./harness.mjs";
import { makeFakeSend, makeFakePost, SCENARIOS, differingProgram } from "./fake-network.mjs";
import { runLive, liveProblems, runConfigSha256 } from "./live.mjs";
import { runScenario, dryRunConfig, fakeClock } from "./run-fake.mjs";
import { buildTaskManifestFromPlan, scoreRuledOutItem, validateCuratorInputs } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";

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
  assert.equal(c("deepseek", "tool_calls"), "API_ERROR"); // xz 12 Dec, values sheet row 14
  assert.equal(c("gemini", "failed"), "API_ERROR");
  assert.equal(c("gemini", "cancelled"), "API_ERROR");
  assert.equal(c("gemini", "blocked"), null); // any status not in the map stays unmapped
  assert.equal(c("deepseek", "function_call"), null);
  assert.equal(c("gemini", null), null);
  assert.equal(c("gemini", "toString"), null); // no prototype keys
});

test("[RC] v3 item 5 reserve check against the run config's ceilings: at each ceiling allowed, one over refused", () => {
  const price = { in_per_m: 1e6, out_per_m: 0 }; // 1 USD per input token, to hit the dollar line exactly
  const z = { input_tokens: 0, output_tokens: 0, usd: 0 };
  const ceilings = { input_tokens: 446464, output_tokens: 360000, usd: 5 };
  const free = { in_per_m: 0, out_per_m: 0 };
  assert.deepEqual(V3.producer_cap_tokens_by_model, { "deepseek-v4-pro": 12000, "gemini-4-carbon": 6000 }); // DL-0091
  assert.equal(reserveCheck({ ...z, input_tokens: 446464 - 10 }, { tin: 10, cap: 6000, price: free, fees: 0, ceilings }).ok, true);
  assert.equal(reserveCheck({ ...z, input_tokens: 446464 - 9 }, { tin: 10, cap: 6000, price: free, fees: 0, ceilings }).checks.input, false);
  assert.equal(reserveCheck({ ...z, output_tokens: 360000 - 12000 }, { tin: 1, cap: 12000, price: free, fees: 0, ceilings }).ok, true);
  assert.equal(reserveCheck({ ...z, output_tokens: 360000 - 11999 }, { tin: 1, cap: 12000, price: free, fees: 0, ceilings }).checks.output, false);
  assert.equal(reserveCheck({ ...z, output_tokens: 360000 - 11999 }, { tin: 1, cap: 6000, price: free, fees: 0, ceilings }).ok, true); // a Gemini call still fits
  assert.equal(reserveCheck({ ...z, usd: 2 }, { tin: 2, cap: 6000, price, fees: 1, ceilings }).ok, true);
  assert.equal(reserveCheck({ ...z, usd: 2 }, { tin: 3, cap: 6000, price, fees: 1, ceilings }).checks.usd, false);
  assert.throws(() => reserveCheck(z, { tin: 1, cap: 6000, price: free, fees: 0 }), /no default/);
});

// Walks the dry-run call order (the seed's order) and returns the first call whose whole cap no longer fits `ceiling`,
// using reserveCheck itself, independently of preRunCheck's own arithmetic.
function firstCallThatCannotFit(ceiling) {
  const cfg = dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 });
  const slots = callOrder(cfg.pairing_seed, cfg.families.flatMap((f) => ARMS.taskIds.flatMap((task_id) => ["control", "treatment"].map((arm) => ({ family: f.family, model_id: f.model_id, task_id, arm })))));
  const ceilings = { input_tokens: 446464, output_tokens: ceiling, usd: 5 };
  const free = { in_per_m: 0, out_per_m: 0 };
  let billed = { input_tokens: 0, output_tokens: 0, usd: 0 };
  for (let i = 0; i < slots.length; i++) {
    const cap = producerCapOf(slots[i].model_id);
    if (!reserveCheck(billed, { tin: 1, cap, price: free, fees: 0, ceilings }).ok) return i + 1;
    billed = { ...billed, output_tokens: billed.output_tokens + cap };
  }
  return null;
}

test("[RC-88] v3's 88,064 output aggregate (sized for 512) under DL-0091's caps: call 11 can never be made, so the run cannot start", () => {
  assert.equal(firstCallThatCannotFit(88064), 11);
  const config = { ...dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 }), ceilings: { input_tokens: 446464, output_tokens: 88064, usd: 5 } };
  const pre = preRunCheck(config);
  assert.equal(pre.ok, false);
  assert.match(pre.fails.join(";"), /output: worst case 360000 \(20 x 12000 \+ 20 x 6000\) > ceiling 88064; the call that would cross it is call 11/);
});

test("[RC-240] DL-0090's 240,000 output aggregate (40 x 6,000) kept under DL-0091's caps: call 29 can never be made", () => {
  assert.equal(firstCallThatCannotFit(240000), 29);
  const config = { ...dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 }), ceilings: { input_tokens: 446464, output_tokens: 240000, usd: 5 } };
  const pre = preRunCheck(config);
  assert.equal(pre.ok, false);
  assert.match(pre.fails.join(";"), /output: worst case 360000 \(20 x 12000 \+ 20 x 6000\) > ceiling 240000; the call that would cross it is call 29/);
  assert.equal(firstCallThatCannotFit(360000), null); // DL-0091's 360,000: every call fits
  assert.equal(firstCallThatCannotFit(359999), 40);
});

test("[PRE] pre-run worst case at the dry-run placeholders fits: 40 calls, 20 x 12,000 + 20 x 6,000 = 360,000 output, US$3.503797", () => {
  const pre = preRunCheck(dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 }));
  assert.equal(pre.ok, true);
  assert.equal(pre.worst.calls, 40);
  assert.equal(pre.worst.input_tokens, 57668);
  assert.equal(pre.worst.output_tokens, 360000);
  assert.equal(pre.worst_output_sum, "20 x 12000 + 20 x 6000");
  assert.deepEqual(pre.worst_output_tokens_by_family, { "gemini-4-carbon": 120000, "deepseek-v4-pro": 240000 });
  // DL-0091's "about US$3.50": round 23's US$3.028597 plus 20 x 6,000 more DeepSeek output tokens at US$3.96 per million.
  assert.equal(pre.worst.usd, 3.503797);
  assert.equal(+(3.028597 + 20 * 6000 * 3.96 / 1e6).toFixed(6), 3.503797);
  assert.deepEqual(pre.worst_usd_by_family, { "gemini-4-carbon": 2.515336, "deepseek-v4-pro": 0.988461 });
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
  assert.ok(validateRunConfig({ ...good, ceilings: { ...good.ceilings, usd: 5.01 } }).some((e) => e.startsWith("ceilings.usd")));
  assert.ok(validateRunConfig({ ...good, ceilings: { ...good.ceilings, output_tokens: 11999 } }).some((e) => e.startsWith("ceilings.output_tokens"))); // below DeepSeek's 12,000
  // DL-0091: a family whose model has no per-call cap cannot run (here a model caps.mjs allows, but DL-0091 does not name).
  const claude = { ...good, families: [good.families[0], { family: "claude-sonnet-5-5", model_id: "claude-sonnet-5-5", provider: "anthropic", controls: { output_config: { effort: "medium" } } }],
    price_sheet: { ...good.price_sheet, prices: { ...good.price_sheet.prices, "claude-sonnet-5-5": { in_per_m: 1, out_per_m: 1 } } },
    input_token_rule: { ...good.input_token_rule, "claude-sonnet-5-5": { chars_per_token: 4, scale: 1.6 } } };
  assert.deepEqual(validateRunConfig(claude), ["NO_PRODUCER_CAP: claude-sonnet-5-5 has no DL-0091 per-call cap"]);
  assert.throws(() => producerCapOf("claude-sonnet-5-5"), (e) => e.code === "NO_PRODUCER_CAP");
  assert.throws(() => producerCapOf("toString"), (e) => e.code === "NO_PRODUCER_CAP"); // no prototype keys
  assert.ok(validateRunConfig({ ...good, ceilings: { ...good.ceilings, extra: 1 } }).some((e) => e.includes("unknown ceilings key")));
  const { usd, ...noUsd } = good.ceilings;
  assert.ok(validateRunConfig({ ...good, ceilings: noUsd }).some((e) => e.startsWith("ceilings.usd")));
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
  assert.ok(r.log.calls.every((c) => c.sends === 1 && c.request.max_output_tokens === { "deepseek-v4-pro": 12000, "gemini-4-carbon": 6000 }[c.model_id]));
  assert.equal(r.log.calls.filter((c) => c.request.max_output_tokens === 12000).length, 20);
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

test("[FC-C1] billed 6,100 (visible 5,900 + thought 200) on a 6,000 cap -> cap_breach recorded", async () => {
  const r = await runScenario("FC-C1", { harnessCommit: HC });
  assert.deepEqual(r.built.sidecar.cap_breaches, [`gemini-4-carbon/control/${ARMS.taskIds[0]}:6100`]);
});

test("[FC-T1-6000] a truncated Gemini reply bills exactly its 6,000 cap (5,880 + 120 thought) and is no breach", async () => {
  const r = await runScenario("FC-IF1", { harnessCommit: HC });
  const t = r.log.calls.filter((c) => c.raw_finish_reason === "incomplete");
  assert.equal(t.length, 3);
  assert.ok(t.every((c) => c.usage.out === 6000 && !c.cap_breach));
});

test("[FC-IF2] the probe-3 pattern at the new cap: two DeepSeek control replies end \"length\" at 12,000 in one cell -> INSTRUMENT_FAULT, no breach", async () => {
  const r = await runScenario("FC-IF2", { harnessCommit: HC });
  const t = r.log.calls.filter((c) => c.family === "deepseek-v4-pro" && c.raw_finish_reason === "length");
  assert.equal(t.length, 2);
  assert.ok(t.every((c) => c.arm === "control" && c.usage.out === 12000 && c.request.max_output_tokens === 12000 && !c.cap_breach));
  assert.equal(r.evaluation.reason_code, "INSTRUMENT_FAULT");
  assert.deepEqual(r.built.sidecar.cap_breaches, []);
});

test("[FC-C2] each family is held to its own cap: DeepSeek 9,000 is no breach (it was one at 6,000), DeepSeek 12,100 is", async () => {
  const r = await runScenario("FC-C2", { harnessCommit: HC });
  const at = (i) => r.log.calls.find((c) => c.family === "deepseek-v4-pro" && c.arm === "treatment" && c.task_id === ARMS.taskIds[i]);
  assert.equal(at(1).usage.out, 9000); assert.equal(at(1).cap_breach, false);
  assert.equal(at(2).usage.out, 12100); assert.equal(at(2).cap_breach, true);
  assert.deepEqual(r.built.sidecar.cap_breaches, [`deepseek-v4-pro/treatment/${ARMS.taskIds[2]}:12100`]);
});

test("[FC-X1] a transport timeout -> API_ERROR, sent once, charged its whole reserve", async () => {
  const r = await runScenario("FC-X1", { harnessCommit: HC });
  const c = r.log.calls.find((x) => x.family === "deepseek-v4-pro" && x.arm === "treatment" && x.task_id === ARMS.taskIds[0]);
  assert.equal(c.sends, 1); assert.equal(c.error.code, "TIMEOUT"); assert.equal(c.usage_source, "reserve (no usage returned)");
  assert.equal(r.log.calls.length, 40);
  assert.equal(c.request.max_output_tokens, 12000); // charged its own family's whole cap
  assert.equal(r.built.rawRun.records.find((x) => x.family === c.family && x.arm === c.arm && x.task_id === c.task_id).finish_code, "API_ERROR");
  assert.equal(r.sends, 40);
});

test("[FC-RS1] prior spend of US$4.999: the pre-run no-go refuses to start; nothing is sent", async () => {
  const config = { ...dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 }), prior_billed: { input_tokens: 0, output_tokens: 0, usd: 4.999 } };
  const fake = makeFakeSend({ arms: ARMS, scenario: SCENARIOS["E2E-1"] });
  await assert.rejects(runStageA({ config, send: fake.send, clock: fakeClock() }), (e) => e.code === "PRE_RUN_NO_GO" && /usd: worst case/.test(e.message));
  assert.equal(fake.sent.length, 0);
});

test("[FC-RS2] a call billed far above its input estimate: the in-run reserve check stops the run before the call that could cross", async () => {
  const r = await runScenario("FC-RS2", { harnessCommit: HC });
  assert.equal(r.stopped.reason, "RESERVE_CHECK_FAILED");
  assert.equal(r.stopped.checks.input, false);
  assert.equal(r.sends, r.stopped.seq); // nothing sent at or after the refused call
  assert.ok(r.sends < 40);
  assert.ok(r.billed.input_tokens <= 446464);
  assert.equal(r.built.sidecar.missing_calls, 40 - r.sends);
});

test("[MAN-1] Antigravity NOTE-1: #246's pins manifest passed raw is refused (V8); the verifier gets the four keys, same sha", () => {
  const pins = JSON.parse(readFileSync(join(ROOT, "research/inheritance-001/handover-run1-pins/HANDOVER-RUN1-PINS.json"), "utf8"));
  const base = { verified: 9, assigned: 10, source: "test", task_manifest_sha256: MANIFEST.manifest_sha256 };
  const inputs = (task_manifest) => ({
    policy_decided_at: "2026-12-12T11:00:00.000Z",
    run_pin: { run_id: "IS1-HANDOVER-RUN1-FAKE-dry-run", expected_interpreter_sha256: "a".repeat(64), expected_verifier_sha256: "b".repeat(64), harness_commit: HC },
    task_manifest, expected_tasks_per_family: 10, locked_baselines: { "gemini-4-carbon": base, "deepseek-v4-pro": { ...base, verified: 0 } },
    min_families_beating_baseline: 2, outcome_baseline_pass_control_not_beaten: "inconclusive", outcome_partial_family_pass: "inconclusive",
    outcome_instrument_fault: "inconclusive", outcome_api_errors_decisive: "inconclusive", ruled_out_min_supported: 6,
  });
  const raw = validateCuratorInputs(inputs(pins.task_manifest), { dryRun: true });
  for (const k of ["manifest_sha256_recomputed_by_rule", "rule", "task_ids_equal_file_order"]) assert.ok(raw.some((e) => e.includes(k)), k);
  const { manifest } = manifestForVerifier(ARMS);
  assert.deepEqual(Object.keys(manifest), ["manifest_id", "plan_sha256", "tasks", "manifest_sha256"]);
  assert.equal(manifest.manifest_sha256, "0c0d55d8bffa342d7bac15b1d182aba128dbb121558f5cbdfc28ee8e0301a71f");
  assert.equal(manifest.manifest_sha256, pins.task_manifest.manifest_sha256);
  assert.deepEqual(manifest.tasks, pins.task_manifest.tasks);
  assert.deepEqual(validateCuratorInputs(inputs(manifest), { dryRun: true }).filter((e) => e.includes("task_manifest")), []);
});

// ---- LIVE path (live.mjs): the REAL createHttpsTransport with a fake post; the gate refuses before any transport. ----
const KEYS = { GEMINI_API_KEY: "AIzaFAKE-test-key-0000000000000000000", DEEPSEEK_API_KEY: "sk-FAKE-test-key-00000000000000000000" };
const RUN_DAY = "2026-12-12"; // fakeClock starts 2026-12-12T12:00:01Z
function liveSetup(over = {}) {
  const config = over.config ?? dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 });
  const approval = "approval" in over ? over.approval : {
    study_id: config.study_id, plan_sha256: runConfigSha256(config), approved_by: "xz", approved_at: `${RUN_DAY}T09:00:00.000Z`,
    approval_words: "TEST-ONLY placeholder, not xz's words", run_day: RUN_DAY, models: config.families.map((f) => f.model_id), max_calls: 40, max_usd: config.ceilings.usd,
  };
  const registration = { status: "registered", registered_commit_sha: "abcdef1", study_id: config.study_id };
  const argv = over.argv ?? ["--live", "--yes", "--experiment", config.study_id, "--max-usd", String(approval?.max_usd), "--max-calls", String(approval?.max_calls)];
  const env = over.env ?? { OMNARAI_LAB_LIVE: "1", ...KEYS };
  const fake = makeFakePost({ arms: ARMS, scenario: SCENARIOS["E2E-1"], keys: KEYS });
  return { config, approval, registration, argv, env, fake, args: { config, approval, registration, argv, env, clock: fakeClock(), head: over.head ?? HC, dirty: over.dirty ?? false, post: fake.post } };
}

test("[LIVE-5] gate passed: 40 posts through the real transport, per-family caps (Gemini 6,000, DeepSeek 12,000) in each provider's field, documented controls, key only in a header, same bundle as the fake send", async () => {
  const s = liveSetup();
  const log = await runLive(s.args);
  assert.equal(s.fake.posts.length, 40);
  for (const p of s.fake.posts) {
    assert.equal(p.max_output_tokens, p.provider === "gemini" ? 6000 : 12000);
    assert.equal(p.key_in_header, true); assert.equal(p.key_in_url_or_body, false);
    if (p.provider === "gemini") { assert.equal(p.url, "https://generativelanguage.googleapis.com/v1beta/interactions"); assert.deepEqual(p.controls, { thinking_level: "low" }); assert.ok(p.header_names.includes("x-goog-api-key")); }
    else { assert.equal(p.url, "https://api.deepseek.com/chat/completions"); assert.deepEqual(p.controls, { thinking: { type: "disabled" } }); assert.ok(p.header_names.includes("authorization")); }
  }
  assert.equal(log.live.plan_sha256, runConfigSha256(s.config));
  assert.doesNotMatch(JSON.stringify(log), /FAKE-test-key/);
  // Same records as the fake-send run (the live run reads the clock once more, for the run-day check, so its timestamps
  // are one tick later; nothing else differs).
  const viaSend = await runScenario("E2E-1", { harnessCommit: HC });
  const live = buildRawRun(log).rawRun;
  assert.deepEqual(live.records, viaSend.built.rawRun.records);
  for (const k of ["schema", "study_id", "run_id", "harness_commit", "task_manifest_sha256"]) assert.equal(live[k], viaSend.built.rawRun[k], k);
});

const refused = [
  ["LIVE-1", "no approval file", { approval: null }, /no approval file/],
  ["LIVE-2", "approval run_day is another day (yesterday's yes)", { approval: "yesterday" }, /run_day 2026-12-11 is not today/],
  ["LIVE-2b", "approval without run_day", { approval: "no-run-day" }, /lacks run_day/],
  ["LIVE-3", "DeepSeek key missing", { env: { OMNARAI_LAB_LIVE: "1", GEMINI_API_KEY: KEYS.GEMINI_API_KEY } }, /DEEPSEEK_API_KEY is not set/],
  ["LIVE-4", "OMNARAI_LAB_LIVE not set", { env: { ...KEYS } }, /OMNARAI_LAB_LIVE=1 not set/],
  ["LIVE-6", "checked-out HEAD is not the harness commit", { head: "f".repeat(40) }, /is not the run config's harness_commit/],
  ["LIVE-6b", "uncommitted changes under the harness", { dirty: true }, /uncommitted changes/],
  ["LIVE-7", "approval max_usd differs from ceilings.usd", { approval: "usd" }, /must equal the run config's ceilings.usd/],
  ["LIVE-8", "the run config changed after the yes (plan_sha256 mismatch)", { approval: "stale-plan" }, /plan_sha256 mismatch/],
  ["LIVE-9", "--live --yes not given", { argv: [] }, /--live --yes not given/],
  ["LIVE-10", "v3's 88,064 output aggregate kept at signing", { config: "88064" }, /PRE_RUN_NO_GO output/],
];
for (const [id, what, over, re] of refused) {
  test(`[${id}] ${what}: LIVE_NOT_AUTHORIZED, no post`, async () => {
    const base = liveSetup();
    const o = { ...over };
    if (over.config === "88064") { o.config = { ...base.config, ceilings: { ...base.config.ceilings, output_tokens: 88064 } }; }
    const s0 = liveSetup({ config: o.config });
    if (typeof over.approval === "string") {
      const a = s0.approval;
      o.approval = over.approval === "yesterday" ? { ...a, run_day: "2026-12-11", approved_at: "2026-12-11T09:00:00.000Z" }
        : over.approval === "no-run-day" ? (({ run_day, ...rest }) => rest)(a)
        : over.approval === "usd" ? { ...a, max_usd: 4 }
        : { ...a, plan_sha256: runConfigSha256({ ...s0.config, pairing_seed: "changed" }) };
    }
    const s = liveSetup(o);
    await assert.rejects(runLive(s.args), (e) => e.code === "LIVE_NOT_AUTHORIZED" && re.test(e.message) && !/FAKE-test-key/.test(e.message));
    assert.equal(s.fake.posts.length, 0);
  });
}

test("[NET] the harness files hold no network code and no key", () => {
  for (const f of ["harness.mjs", "prompts.mjs", "ruled-out.mjs", "fake-network.mjs", "run-fake.mjs"]) {
    const s = readFileSync(join(HERE, f), "utf8");
    assert.doesNotMatch(s, /from "node:(https?|net|tls|dgram)"|createHttpsTransport|process\.env|API_KEY/, f);
  }
  // live.mjs: the only file that makes a transport; no socket module of its own, no environment read of its own.
  const live = readFileSync(join(HERE, "live.mjs"), "utf8");
  assert.doesNotMatch(live, /from "node:(https?|net|tls|dgram)"|process\.env/);
  assert.equal(live.match(/createHttpsTransport\(/g).length, 1);
});
