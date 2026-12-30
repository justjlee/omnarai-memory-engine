// Hand-over Run 1 re-registration: tests for the truncation options (round 32 item 8A). Fake network only: no key, no
// provider, no socket, $0. Claude Duet (Anthropic, Claude). curator-prompted; initiated by xz.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1-rerun/test-handover-run1-rerun.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { parseStrictJson, verifyAndBuildStageAReceipt, mintReceiptId } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { buildArms } from "../handover-run1/prompts.mjs";
import { buildRawRun, manifestForVerifier, preRunCheck, runStageA } from "../handover-run1/harness.mjs";
import { dryRunConfig, dryRunCuratorInputs, fakeClock, FAKE_TIMES } from "../handover-run1/run-fake.mjs";
import { loadOptions, validateRerunConfig, preRunCheckRerun, runStageARerun, worstCaseByOption, OPTIONS_PATH, RERUN_CONFIG_KEYS } from "./rerun.mjs";
import { makeFakeSendForCaps, RERUN_SCENARIOS } from "./fake-rerun.mjs";

const HC = "0123456789abcdef0123456789abcdef01234567"; // test-only harness commit
const ARMS = buildArms();
const { manifest: MANIFEST, sealedIndex: SEALED } = manifestForVerifier(ARMS);
const OPTIONS = loadOptions();
const IDS = OPTIONS.options.map((o) => o.option_id);
const capsOf = (id) => ({ ...OPTIONS.options.find((o) => o.option_id === id).producer_cap_tokens_by_model });
const sum = (o) => Object.values(o).reduce((s, x) => s + x, 0);
// A dry-run config (placeholders from run-fake.mjs) carrying one option; the output ceiling is the option's smallest.
// Relay #20 (Claude Code): it also carries prior_billed_basis "fresh" (prior_billed 0), now a required key; R32-PRIOR
// carries "run1-carried".
function rerunConfig(id, over = {}) {
  const base = dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 });
  const caps = capsOf(id);
  return { ...base, ceilings: { ...base.ceilings, output_tokens: 20 * sum(caps) }, truncation_fix: { option_id: id, producer_cap_tokens_by_model: caps }, prior_billed_basis: "fresh", ...over };
}

async function runAndVerify(id, scenario) {
  const caps = capsOf(id);
  const fake = makeFakeSendForCaps({ arms: ARMS, scenario: RERUN_SCENARIOS[scenario], caps });
  const config = rerunConfig(id);
  const log = await runStageARerun({ config, send: fake.send, clock: fakeClock() });
  const built = buildRawRun(log);
  const ev = verifyAndBuildStageAReceipt({
    rawRunBytes: built.rawRunBytes, sealedIndex: SEALED, curatorInputs: dryRunCuratorInputs({ manifest: MANIFEST, harnessCommit: HC, runId: config.run_id }), dryRun: true,
    receiptMeta: { receiptId: mintReceiptId(Date.parse(FAKE_TIMES.executed), Buffer.from("0d0e0a32", "hex")), claimEventId: "OMN-WE-1797040000000-0d0e0a32", footprintId: "OMN-FP-1797040000000-0d0e0a32", contentSha256: built.raw_run_sha256, executedAt: FAKE_TIMES.executed, runId: config.run_id, cost: { usd: 0 }, formatName: "Handover/0.3" },
  });
  return { fake, log, built, evaluation: ev.evaluation };
}

// Run 1's numbers (call-log.json at 24d13c3, sha256 a0d35fb5…): the largest billed output of a call that ended normally.
const RUN1_NORMAL_MAX = { "gemini-4-carbon": 4690, "deepseek-v4-pro": 2929 };

test("[R32-OPT] six option rows, read with the strict parser; every cap is above Run 1's largest normal reply; none is a default", () => {
  assert.deepEqual(IDS, ["T1", "T2", "T3", "T4", "T5", "T6"]);
  assert.equal(Object.hasOwn(OPTIONS, "default"), false);
  for (const o of OPTIONS.options) {
    assert.deepEqual(Object.keys(o.producer_cap_tokens_by_model).sort(), ["deepseek-v4-pro", "gemini-4-carbon"]);
    for (const [m, c] of Object.entries(o.producer_cap_tokens_by_model)) assert.ok(c > RUN1_NORMAL_MAX[m], `${o.option_id} ${m}`);
    assert.ok(o.producer_cap_tokens_by_model["gemini-4-carbon"] > 6000, `${o.option_id} raises Gemini's cap`);
  }
  assert.ok(RERUN_CONFIG_KEYS.includes("truncation_fix"));
});

test("[R32-MISS] no truncation_fix (Run 1's own config shape): refused before any send, and the pre-run check refuses too", async () => {
  const caps = capsOf("T1");
  const fake = makeFakeSendForCaps({ arms: ARMS, scenario: RERUN_SCENARIOS["R32-CLEAN"], caps });
  const run1Shape = dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 });
  assert.match(validateRerunConfig(run1Shape).errors.join(), /missing run config "truncation_fix" \(no default\)/);
  await assert.rejects(runStageARerun({ config: run1Shape, send: fake.send, clock: fakeClock() }), (e) => e.code === "INVALID_RERUN_CONFIG" && /truncation_fix/.test(e.message));
  assert.throws(() => preRunCheckRerun(run1Shape), (e) => e.code === "INVALID_RERUN_CONFIG");
  for (const v of [null, undefined]) await assert.rejects(runStageARerun({ config: { ...run1Shape, truncation_fix: v }, send: fake.send, clock: fakeClock() }), (e) => e.code === "INVALID_RERUN_CONFIG");
  assert.equal(fake.sent.length, 0);
});

const BAD = {
  "R32-BAD-1 unknown option id": (c) => ({ ...c, truncation_fix: { ...c.truncation_fix, option_id: "T9" } }),
  "R32-BAD-2 a cap that is not the row's": (c) => ({ ...c, truncation_fix: { ...c.truncation_fix, producer_cap_tokens_by_model: { ...c.truncation_fix.producer_cap_tokens_by_model, "gemini-4-carbon": 9999 } } }),
  "R32-BAD-3 caps of another row under this id": (c) => ({ ...c, truncation_fix: { option_id: "T1", producer_cap_tokens_by_model: capsOf("T6") } }),
  "R32-BAD-4 an extra key in truncation_fix": (c) => ({ ...c, truncation_fix: { ...c.truncation_fix, note: "x" } }),
  "R32-BAD-5 caps missing": (c) => ({ ...c, truncation_fix: { option_id: c.truncation_fix.option_id } }),
  "R32-BAD-6 a third model in the caps": (c) => ({ ...c, truncation_fix: { ...c.truncation_fix, producer_cap_tokens_by_model: { ...c.truncation_fix.producer_cap_tokens_by_model, "claude-sonnet-5-5": 8000 } } }),
  "R32-BAD-7 caps as a string": (c) => ({ ...c, truncation_fix: { ...c.truncation_fix, producer_cap_tokens_by_model: "9000" } }),
  "R32-BAD-8 an unknown top-level key": (c) => ({ ...c, truncation_fix_default: "T1" }),
  "R32-BAD-9 Gemini thinking changed from caps.mjs": (c) => ({ ...c, families: c.families.map((f) => (f.model_id === "gemini-4-carbon" ? { ...f, controls: { thinking_level: "medium" } } : f)) }),
};
for (const [name, mutate] of Object.entries(BAD)) {
  test(`[${name}]: refused before any send`, async () => {
    const fake = makeFakeSendForCaps({ arms: ARMS, scenario: RERUN_SCENARIOS["R32-CLEAN"], caps: capsOf("T3") });
    const cfg = mutate(rerunConfig("T3"));
    assert.ok(validateRerunConfig(cfg).errors.length > 0);
    await assert.rejects(runStageARerun({ config: cfg, send: fake.send, clock: fakeClock() }), (e) => e.code === "INVALID_RERUN_CONFIG");
    assert.equal(fake.sent.length, 0);
  });
}

test("[R32-DUP] V8: a duplicate key in the options file or in a config text is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "r32-"));
  const p = join(dir, "opts.json");
  writeFileSync(p, readFileSync(OPTIONS_PATH, "utf8").replace('"option_id": "T1",', '"option_id": "T1", "option_id": "T2",'));
  assert.throws(() => loadOptions(p), (e) => e.code === "MALFORMED_OR_DUPLICATE_KEY_JSON");
  const txt = JSON.stringify(rerunConfig("T1")).replace('"truncation_fix":', '"truncation_fix":{"option_id":"T6"},"truncation_fix":');
  assert.throws(() => parseStrictJson(txt, "run-config"), (e) => e.code === "MALFORMED_OR_DUPLICATE_KEY_JSON");
  writeFileSync(p, JSON.stringify({ options: [{ option_id: "T1", producer_cap_tokens_by_model: { "gemini-4-carbon": 7000, "deepseek-v4-pro": 12000 } }, { option_id: "T1", producer_cap_tokens_by_model: { "gemini-4-carbon": 8000, "deepseek-v4-pro": 12000 } }] }));
  assert.throws(() => loadOptions(p), /OPTIONS_INVALID: option_id T1/);
});

// Worst cases at the dry-run placeholders (December prices from prices.mjs, the same figures as Run 1's frozen sheet;
// input rule 4 chars per token x 1.6; prior billed 0; US$5.00). Run 1's DL-0091 table gives US$3.503797 on the same plan.
const WORST = { T1: [380000, 3.903797], T2: [250000, 3.870197], T3: [420000, 4.703797], T4: [434000, 4.983797], T5: [320000, 4.628597], T6: [300000, 4.870197] };
test("[R32-COST] each option's worst case from the harness's own pre-run plan; Run 1's path still gives US$3.503797", () => {
  for (const id of IDS) {
    const pre = preRunCheckRerun(rerunConfig(id));
    assert.equal(pre.ok, true, id);
    assert.deepEqual([pre.worst.output_tokens, pre.worst.usd], WORST[id], id);
    assert.equal(pre.worst.calls, 40); assert.equal(pre.worst.input_tokens, 57668);
  }
  const run1 = preRunCheck(dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 }));
  assert.deepEqual([run1.worst.output_tokens, run1.worst.usd], [360000, 3.503797]);
  // An output ceiling one token under the option's sum: the run cannot start.
  const tight = rerunConfig("T3"); tight.ceilings = { ...tight.ceilings, output_tokens: 419999 };
  assert.equal(preRunCheckRerun(tight).ok, false);
});

test("[R32-PRIOR] if Run 1's billed totals are carried as prior_billed, only T1 and T2 fit US$5.00; T3 refuses to start, nothing sent", async () => {
  const prior = { input_tokens: 39308, output_tokens: 74829, usd: 1.0805134400000003 };
  const rows = worstCaseByOption({ ...rerunConfig("T1"), prior_billed: prior });
  assert.deepEqual(rows.map((r) => [r.option_id, r.ok_at_usd_ceiling, r.worst.usd]), [["T1", true, 4.98431], ["T2", true, 4.95071], ["T3", false, 5.78431], ["T4", false, 6.06431], ["T5", false, 5.70911], ["T6", false, 5.95071]]);
  const fake = makeFakeSendForCaps({ arms: ARMS, scenario: RERUN_SCENARIOS["R32-CLEAN"], caps: capsOf("T3") });
  const cfg = rerunConfig("T3", { prior_billed: prior, prior_billed_basis: "run1-carried" }); cfg.ceilings = { ...cfg.ceilings, output_tokens: 494829 };
  await assert.rejects(runStageARerun({ config: cfg, send: fake.send, clock: fakeClock() }), (e) => e.code === "PRE_RUN_NO_GO" && /usd: worst case 5\.784310/.test(e.message));
  assert.equal(fake.sent.length, 0);
});

for (const id of ["T1", "T2", "T3", "T4", "T5", "T6"]) {
  for (const sc of ["R32-IF-G", "R32-IF-D", "R32-IF-MIX"]) {
    test(`[${sc}/${id}] two TRUNCATED calls in one cell under option ${id} -> INSTRUMENT_FAULT, spend gate closed`, async () => {
      const r = await runAndVerify(id, sc);
      assert.equal(r.fake.sent.length, 40);
      const caps = capsOf(id);
      for (const s of r.fake.sent) assert.equal(s.max_output_tokens, caps[s.model_id]);
      const trunc = r.built.rawRun.records.filter((x) => x.finish_code === "TRUNCATED");
      assert.equal(trunc.length, 2);
      assert.equal(new Set(trunc.map((x) => `${x.family}/${x.arm}`)).size, 1);
      assert.equal(r.evaluation.reason_code, "INSTRUMENT_FAULT");
      assert.equal(r.evaluation.spend_gate_passed, false);
      assert.equal(r.log.truncation_fix.option_id, id);
      assert.equal(r.built.sidecar.cap_breaches.length, 0);
    });
  }
  test(`[R32-CLEAN/${id}] no truncation, and [R32-ONE-PER-CELL/${id}] one TRUNCATED in each of three cells: no instrument fault`, async () => {
    const clean = await runAndVerify(id, "R32-CLEAN");
    assert.notEqual(clean.evaluation.reason_code, "INSTRUMENT_FAULT");
    const one = await runAndVerify(id, "R32-ONE-PER-CELL");
    const trunc = one.built.rawRun.records.filter((x) => x.finish_code === "TRUNCATED");
    assert.equal(trunc.length, 3);
    assert.notEqual(one.evaluation.reason_code, "INSTRUMENT_FAULT");
  });
}

test("[R32-RUN1] Run 1's own path is unchanged: no cap table passed, it sends Gemini 6,000 and DeepSeek 12,000", async () => {
  const sent = [];
  const fake = makeFakeSendForCaps({ arms: ARMS, scenario: RERUN_SCENARIOS["R32-CLEAN"], caps: { "gemini-4-carbon": 6000, "deepseek-v4-pro": 12000 } });
  const log = await runStageA({ config: dryRunConfig({ harnessCommit: HC, manifestSha: MANIFEST.manifest_sha256 }), send: async (q) => { sent.push(q.max_output_tokens); return fake.send(q); }, clock: fakeClock() });
  assert.equal(log.calls.length, 40);
  assert.deepEqual([...new Set(sent)].sort((a, b) => a - b), [6000, 12000]);
});

test("[R32-NET] the new files hold no network code and no key", () => {
  for (const f of ["rerun.mjs", "fake-rerun.mjs", "abnormal-finishes.mjs", "run-options.mjs"]) {
    const s = readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(s, /\bfetch\(|node:https|node:http\b|node:net|API_KEY|process\.env/, f);
  }
});
