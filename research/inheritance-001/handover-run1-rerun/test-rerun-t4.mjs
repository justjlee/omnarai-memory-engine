// Hand-over Run 1 re-registration with the curator's choice (xz, 13 Dec 2026, relay #20; DL-0116): option T4 (Gemini
// 9,700 / DeepSeek 12,000) with a FRESH US$5.00 budget (Run 1's billed spend not carried). Claude Code (Anthropic).
// curator-prompted; initiated by xz. $0: fake network and fake post only; no key, no provider, no socket.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1-rerun/test-rerun-t4.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildArms } from "../handover-run1/prompts.mjs";
import { manifestForVerifier } from "../handover-run1/harness.mjs";
import { liveProblems, runConfigSha256 } from "../handover-run1/live.mjs";
import { makeFakePost, SCENARIOS } from "../handover-run1/fake-network.mjs";
import { fakeClock } from "../handover-run1/run-fake.mjs";
import { loadOptions, validateRerunConfig, preRunCheckRerun, runStageARerun, worstCaseByOption, RUN1_BILLED, RERUN_CONFIG_KEYS } from "./rerun.mjs";
import { liveProblemsRerun, runLiveRerun, rerunRegistrationProblems } from "./live-rerun.mjs";
import { makeFakeSendForCaps, RERUN_SCENARIOS } from "./fake-rerun.mjs";
import { fakeRerun, worstCaseLine } from "./run-fake-rerun.mjs";

const HC = "0123456789abcdef0123456789abcdef01234567"; // test-only harness commit
const SEED = "f".repeat(64); // test-only seed (64 hex, as the signed file's sha256 is)
const ARMS = buildArms();
const { manifest: MANIFEST } = manifestForVerifier(ARMS);
const OPTIONS = loadOptions();
const T4 = Object.freeze({ "gemini-4-carbon": 9700, "deepseek-v4-pro": 12000 });

// Run 1's registered run config (research/inheritance-001/handover-run1-live/run-config.json at cbe517f, sha256
// 3245632c…c117), every value kept, with the curator's re-registration values: T4, prior billed 0 ("fresh"), and the
// output ceiling 20 x 12,000 + 20 x 9,700 = 434,000; and the re-run's own run id, is1-handover-run1-002.
const RUN1_CONFIG = Object.freeze({
  study_id: "is1-handover-run1", run_id: "is1-handover-run1-001", harness_commit: "26846544a87224031ffb1c82efad0ef5994e6b08",
  task_manifest_sha256: "0c0d55d8bffa342d7bac15b1d182aba128dbb121558f5cbdfc28ee8e0301a71f", pairing_seed: "bb82ec3a6daaa82b68f8708c0c26ec308b3f12e3644a6af2939a63cd72540d0c", timeout_ms: 600000,
  families: [
    { family: "gemini-4-carbon", model_id: "gemini-4-carbon", provider: "gemini", controls: { thinking_level: "low" } },
    { family: "deepseek-v4-pro", model_id: "deepseek-v4-pro", provider: "deepseek", controls: { thinking: { type: "disabled" } } }],
  price_sheet: { sheet_id: "scripts/inheritance-001/lib/prices.mjs at 2684654, sha256 88a65929e2fab35d4facdebd185ce3405e3d3d1b153bcbf21686bfb85b77bbbd",
    prices: { "gemini-4-carbon": { in_per_m: 4, out_per_m: 20 }, "deepseek-v4-pro": { in_per_m: 1.32, out_per_m: 3.96 } }, non_token_fees: [] },
  input_token_rule: { "gemini-4-carbon": { chars_per_token: 4, scale: 1.6 }, "deepseek-v4-pro": { chars_per_token: 4, scale: 1.6 } },
  prior_billed: { input_tokens: 0, output_tokens: 0, usd: 0 },
  ceilings: { input_tokens: 446464, output_tokens: 360000, usd: 5 },
});
const RERUN_ID = "is1-handover-run1-002";
const t4Config = (over = {}) => ({ ...structuredClone(RUN1_CONFIG), run_id: RERUN_ID, harness_commit: HC, pairing_seed: SEED, ceilings: { input_tokens: 446464, output_tokens: 434000, usd: 5 },
  truncation_fix: { option_id: "T4", producer_cap_tokens_by_model: { ...T4 } }, prior_billed_basis: "fresh", ...over });

test("[T4-ROW] the curator's choice is exactly row T4 of truncation-options.json; the config carries both new keys", () => {
  assert.deepEqual(OPTIONS.options.find((o) => o.option_id === "T4").producer_cap_tokens_by_model, T4);
  assert.deepEqual(RERUN_CONFIG_KEYS.slice(-2), ["truncation_fix", "prior_billed_basis"]);
  const v = validateRerunConfig(t4Config());
  assert.deepEqual(v.errors, []);
  assert.equal(v.option_id, "T4"); assert.equal(v.prior_billed_basis, "fresh");
  assert.deepEqual({ ...v.capTable }, T4);
  assert.deepEqual(Object.keys(v.base).sort(), Object.keys(RUN1_CONFIG).sort(), "Run 1's validator sees Run 1's eleven keys only");
});

test("[T4-COST] worst case from the harness's own plan, T4, prior billed 0: 40 calls, 434,000 output, US$4.983797 <= US$5.00", () => {
  const pre = preRunCheckRerun(t4Config());
  assert.equal(pre.ok, true);
  assert.deepEqual(pre.worst, { calls: 40, input_tokens: 57668, output_tokens: 434000, usd: 4.983797 });
  assert.equal(pre.worst_output_sum, "20 x 12000 + 20 x 9700");
  assert.deepEqual(pre.worst_usd_by_family, { "gemini-4-carbon": 3.995336, "deepseek-v4-pro": 0.988461 });
  assert.ok(pre.worst.usd <= 5);
  // The same figure as Duet's table row T4 and as worstCaseByOption at Run 1's registered config.
  const row = worstCaseByOption(RUN1_CONFIG).find((r) => r.option_id === "T4");
  assert.equal(row.worst.usd, 4.983797); assert.equal(row.smallest_output_ceiling, 434000);
  assert.deepEqual(row.max_call_reserve_usd, { "gemini-4-carbon": 0.20106, "deepseek-v4-pro": 0.04985 });
  assert.match(worstCaseLine(t4Config()).line, /T4: 40 calls, 434000 output tokens \(20 x 12000 \+ 20 x 9700\), 57668 input tokens, worst case US\$4\.983797 .* fits$/);
});

test("[T4-CEIL] the output ceiling 434,000 is the smallest that starts; 433,999 refuses (call named), nothing sent", async () => {
  const tight = t4Config({ ceilings: { input_tokens: 446464, output_tokens: 433999, usd: 5 } });
  const pre = preRunCheckRerun(tight);
  assert.equal(pre.ok, false);
  assert.match(pre.fails.join(), /output: worst case 434000 \(20 x 12000 \+ 20 x 9700\) > ceiling 433999; the call that would cross it is call 40/);
  const fake = makeFakeSendForCaps({ arms: ARMS, scenario: RERUN_SCENARIOS["R32-CLEAN"], caps: T4 });
  await assert.rejects(runStageARerun({ config: tight, send: fake.send, clock: fakeClock() }), (e) => e.code === "PRE_RUN_NO_GO");
  assert.equal(fake.sent.length, 0);
});

const BASIS_BAD = {
  "T4-BASIS-1 prior_billed_basis missing": [(c) => { const { prior_billed_basis, ...r } = c; return r; }, /missing run config "prior_billed_basis" \(no default\)/],
  "T4-BASIS-2 prior_billed_basis null": [(c) => ({ ...c, prior_billed_basis: null }), /missing run config "prior_billed_basis"/],
  "T4-BASIS-3 another value": [(c) => ({ ...c, prior_billed_basis: "carried" }), /prior_billed_basis "carried" is not "fresh" or "run1-carried"/],
  "T4-BASIS-4 fresh with Run 1's spend in prior_billed": [(c) => ({ ...c, prior_billed: { ...RUN1_BILLED } }), /does not match prior_billed_basis "fresh"/],
  "T4-BASIS-5 fresh with a partial carry (US$ only)": [(c) => ({ ...c, prior_billed: { input_tokens: 0, output_tokens: 0, usd: 1.08 } }), /does not match prior_billed_basis "fresh"/],
  "T4-BASIS-6 run1-carried with prior_billed 0": [(c) => ({ ...c, prior_billed_basis: "run1-carried" }), /does not match prior_billed_basis "run1-carried"/],
  "T4-BASIS-7 fresh with an extra prior_billed key": [(c) => ({ ...c, prior_billed: { input_tokens: 0, output_tokens: 0, usd: 0, note: 0 } }), /does not match prior_billed_basis "fresh"/],
};
for (const [name, [mutate, re]] of Object.entries(BASIS_BAD)) {
  test(`[${name}]: refused before any send`, async () => {
    const cfg = mutate(t4Config());
    assert.match(validateRerunConfig(cfg).errors.join("; "), re);
    const fake = makeFakeSendForCaps({ arms: ARMS, scenario: RERUN_SCENARIOS["R32-CLEAN"], caps: T4 });
    await assert.rejects(runStageARerun({ config: cfg, send: fake.send, clock: fakeClock() }), (e) => e.code === "INVALID_RERUN_CONFIG" && re.test(e.message));
    assert.throws(() => preRunCheckRerun(cfg), (e) => e.code === "INVALID_RERUN_CONFIG");
    assert.equal(fake.sent.length, 0);
  });
}

test("[T4-CARRY] the road not taken: T4 with Run 1's US$1.08 carried does not start (US$6.064310 > US$5.00), nothing sent", async () => {
  const cfg = t4Config({ prior_billed: { ...RUN1_BILLED }, prior_billed_basis: "run1-carried", ceilings: { input_tokens: 446464 + 39308, output_tokens: 434000 + 74829, usd: 5 } });
  assert.deepEqual(validateRerunConfig(cfg).errors, []);
  const pre = preRunCheckRerun(cfg);
  assert.equal(pre.ok, false); assert.equal(pre.worst.usd, 6.06431);
  const fake = makeFakeSendForCaps({ arms: ARMS, scenario: RERUN_SCENARIOS["R32-CLEAN"], caps: T4 });
  await assert.rejects(runStageARerun({ config: cfg, send: fake.send, clock: fakeClock() }), (e) => e.code === "PRE_RUN_NO_GO" && /usd: worst case 6\.064310 > ceiling 5/.test(e.message));
  assert.equal(fake.sent.length, 0);
});

test("[T4-DRY] the whole re-run on the fake network at T4: 40 sends at 9,700 / 12,000; clean -> no fault; two TRUNCATED in one cell -> INSTRUMENT_FAULT (inconclusive)", async () => {
  const clean = await fakeRerun(t4Config(), "R32-CLEAN");
  assert.equal(clean.sends, 40); assert.equal(clean.calls, 40); assert.equal(clean.stopped, null);
  assert.deepEqual(clean.caps_sent, { "gemini-4-carbon": [9700], "deepseek-v4-pro": [12000] });
  assert.notEqual(clean.reason_code, "INSTRUMENT_FAULT");
  for (const sc of ["R32-IF-G", "R32-IF-D", "R32-IF-MIX"]) {
    const r = await fakeRerun(t4Config(), sc);
    assert.equal(r.sends, 40, sc);
    assert.deepEqual(Object.values(r.truncated_by_cell), [2], sc);
    assert.equal(r.reason_code, "INSTRUMENT_FAULT", sc);
    assert.equal(r.result, "inconclusive", sc); // the signed OUTCOME_FAULT
    assert.equal(r.spend_gate_passed, false, sc);
    assert.equal(r.truncation_fix.option_id, "T4"); assert.equal(r.prior_billed_basis, "fresh");
  }
  const one = await fakeRerun(t4Config(), "R32-ONE-PER-CELL");
  assert.equal(Object.values(one.truncated_by_cell).reduce((s, n) => s + n, 0), 3);
  assert.notEqual(one.reason_code, "INSTRUMENT_FAULT");
});

// ---- The re-run's live gate (live-rerun.mjs): Run 1's live.mjs with the re-run's checks; the REAL transport, a fake post.
const KEYS = { GEMINI_API_KEY: "AIzaFAKE-test-key-0000000000000000000", DEEPSEEK_API_KEY: "sk-FAKE-test-key-00000000000000000000" };
const RUN_DAY = "2026-12-12"; // fakeClock starts 2026-12-12T12:00:01Z
function liveSetup(over = {}) {
  const config = over.config ?? t4Config();
  const approval = over.approval ?? { study_id: config.study_id, plan_sha256: runConfigSha256(config), approved_by: "xz", approved_at: `${RUN_DAY}T09:00:00.000Z`,
    approval_words: "TEST-ONLY placeholder, not xz's words", run_day: RUN_DAY, models: config.families.map((f) => f.model_id), max_calls: 40, max_usd: config.ceilings.usd };
  const registration = over.registration ?? { status: "registered", registered_commit_sha: "abcdef1", study_id: config.study_id, run_id: config.run_id, pairing_seed: config.pairing_seed, harness_commit: config.harness_commit, truncation_option_id: config.truncation_fix?.option_id, prior_billed_basis: config.prior_billed_basis };
  const argv = ["--live", "--yes", "--experiment", config.study_id, "--max-usd", String(approval.max_usd), "--max-calls", String(approval.max_calls)];
  const env = { OMNARAI_LAB_LIVE: "1", ...KEYS };
  const fake = makeFakePost({ arms: ARMS, scenario: SCENARIOS["E2E-1"], keys: KEYS });
  return { config, approval, registration, fake, args: { config, approval, registration, argv, env, clock: fakeClock(), head: over.head ?? config.harness_commit, dirty: false, post: fake.post } };
}

test("[T4-LIVE-0] gate passes with every check met: 40 posts through the real transport at Gemini 9,700 / DeepSeek 12,000; the call log carries T4 and fresh", async () => {
  const s = liveSetup();
  const g = liveProblemsRerun({ ...s.args, now: "2026-12-12T12:00:00.000Z" });
  assert.deepEqual(g.problems, []);
  assert.equal(g.pre.worst.usd, 4.983797);
  const log = await runLiveRerun(s.args);
  assert.equal(s.fake.posts.length, 40);
  for (const p of s.fake.posts) assert.equal(p.max_output_tokens, p.provider === "gemini" ? 9700 : 12000);
  assert.equal(log.live.plan_sha256, runConfigSha256(s.config));
  assert.deepEqual(log.truncation_fix, { option_id: "T4", producer_cap_tokens_by_model: T4 });
  assert.equal(log.prior_billed_basis, "fresh");
  assert.equal(log.config.run_id, RERUN_ID);
  assert.doesNotMatch(JSON.stringify(log), /FAKE-test-key/);
});

const LIVE_BAD = [
  ["T4-LIVE-1", "Run 1's registered config (no truncation_fix) on the re-run's command", () => ({ config: { ...structuredClone(RUN1_CONFIG), harness_commit: HC } }), /missing run config "truncation_fix"/],
  ["T4-LIVE-1b", "the re-run config carrying Run 1's run id (is1-handover-run1-001)", () => { const config = t4Config({ run_id: RUN1_CONFIG.run_id }); return { config }; }, /run_id is1-handover-run1-001 is Run 1's/],
  ["T4-LIVE-2", "a placeholder pairing seed", () => ({ config: t4Config({ pairing_seed: "PAIRING_SEED_AT_SIGNING" }) }), /pairing_seed must be the signed file's sha256/],
  ["T4-LIVE-3", "registration names another seed", () => { const s = liveSetup(); return { registration: { ...s.registration, pairing_seed: "e".repeat(64) } }; }, /registration pairing_seed/],
  ["T4-LIVE-4", "registration names Run 1's harness commit", () => { const s = liveSetup(); return { registration: { ...s.registration, harness_commit: RUN1_CONFIG.harness_commit } }; }, /registration harness_commit/],
  ["T4-LIVE-5", "registration names another option", () => { const s = liveSetup(); return { registration: { ...s.registration, truncation_option_id: "T1" } }; }, /registration truncation_option_id/],
  ["T4-LIVE-6", "registration names the carried budget", () => { const s = liveSetup(); return { registration: { ...s.registration, prior_billed_basis: "run1-carried" } }; }, /registration prior_billed_basis/],
  ["T4-LIVE-7", "registration still run-started (Run 1's)", () => { const s = liveSetup(); return { registration: { ...s.registration, status: "run-started" } }; }, /preregistration is not registered/],
  ["T4-LIVE-8", "approval for Run 1's US$ figure but T4's plan changed after the yes", () => { const s = liveSetup(); return { approval: { ...s.approval, plan_sha256: runConfigSha256({ ...s.config, prior_billed_basis: "run1-carried" }) } }; }, /plan_sha256 mismatch/],
];
for (const [id, what, mk, re] of LIVE_BAD) {
  test(`[${id}] ${what}: LIVE_NOT_AUTHORIZED, no post`, async () => {
    const s = liveSetup(mk());
    await assert.rejects(runLiveRerun(s.args), (e) => e.code === "LIVE_NOT_AUTHORIZED" && re.test(e.message));
    assert.equal(s.fake.posts.length, 0);
  });
}

test("[T4-LIVE-9] Run 1's own gate refuses the T4 config (unknown key), so Run 1's command cannot run the re-run", () => {
  const s = liveSetup();
  const g = liveProblems({ ...s.args, now: "2026-12-12T12:00:00.000Z" });
  assert.match(g.problems.join(), /unknown run config key truncation_fix/);
  assert.deepEqual(rerunRegistrationProblems(s.config, s.registration), []);
});

test("[T4-NET] the new files hold no network code and no key", () => {
  for (const f of ["rerun.mjs", "live-rerun.mjs", "run-fake-rerun.mjs"]) {
    const src = readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /\bfetch\(|from "node:(https?|net|tls|dgram)"|createHttpsTransport|API_KEY|process\.env/, f);
  }
  const cli = readFileSync(new URL("./run-live-rerun.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(cli, /from "node:(https?|net|tls|dgram)"|createHttpsTransport|API_KEY/);
});

test("[T4-CLI] run-live-rerun.mjs --check, as RUN-DAY-RERUN.md 3.1 runs it (no keys): exit 3, never sends, prints T4's worst case and the plan hash", () => {
  const dir = mkdtempSync(join(tmpdir(), "t4-cli-"));
  const config = t4Config();
  const files = { config: join(dir, "run-config.json"), approval: join(dir, "approval.json"), registration: join(dir, "registration.json") };
  writeFileSync(files.config, JSON.stringify(config));
  writeFileSync(files.approval, readFileSync(new URL("../handover-run1/approval.TEMPLATE.json", import.meta.url)));
  writeFileSync(files.registration, JSON.stringify(liveSetup().registration));
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/API_KEY|TOKEN/.test(k)));
  const r = spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "research/inheritance-001/handover-run1-rerun/run-live-rerun.mjs", "--check",
    "--config", files.config, "--approval", files.approval, "--registration", files.registration, "--live", "--yes", "--experiment", config.study_id, "--max-usd", "5", "--max-calls", "40"],
  { cwd: root, env: { ...env, NODE_OPTIONS: "" }, encoding: "utf8" });
  assert.equal(r.status, 3, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.may_run, false);
  assert.equal(out.plan_sha256, runConfigSha256(config));
  assert.deepEqual(out.pre_run.worst, { calls: 40, input_tokens: 57668, output_tokens: 434000, usd: 4.983797 });
  assert.ok(out.problems.some((p) => /GEMINI_API_KEY is not set/.test(p)));
  assert.ok(out.problems.some((p) => /is not the run config's harness_commit/.test(p)));
});
