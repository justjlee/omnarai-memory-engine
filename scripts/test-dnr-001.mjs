// Deterministic tests for do-not-rediscover-001 prompt builder and V1-V8 scorer (TEST-ONLY, $0, zero network/model calls).
//   node --test scripts/test-dnr-001.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  Refusal as PromptRefusal,
  buildPrompts,
  checkNoLeaks,
  sha256 as promptSha256,
} from "./dnr-001-prompts.mjs";
import {
  Refusal as ScoreRefusal,
  canonicalJSON,
  scoreRun,
  sha256,
} from "./dnr-001-score.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TASKS_PATH = path.join(REPO_ROOT, "research/open-work/do-not-rediscover-001/tasks.draft.json");
const PROMPTS_SCRIPT = path.join(REPO_ROOT, "scripts/dnr-001-prompts.mjs");
const SCORER_SCRIPT = path.join(REPO_ROOT, "scripts/dnr-001-score.mjs");
const ENGINE_COMMIT = "c2c5f77e3a3027045a94c743d74bb1052fc51744"; // main HEAD
const TEST_SEED = "test-seed-2026-12-13";
const LETTERS = ["A", "B", "C", "D"];

let tmpRoot;
let frozenDir;
let manifestBytes;
let promptsBytes;
let scorerBytes;
let manifestObj;
let promptsObj;

function promptShaFor(taskId, arm) {
  const row = promptsObj.prompts.find((p) => p.task_id === taskId);
  return arm === "control" ? row.control_sha256 : row.treatment_sha256;
}

function nonRefutedLetter(task) {
  return LETTERS.find((L) => L !== task.refuted_letter);
}

function makeAct({
  panel = [
    { family: "Anthropic", model: "claude-test", output_cap: 512 },
    { family: "OpenAI", model: "gpt-test", output_cap: 512 },
  ],
  threshold_t = 0.25,
  invalid_limit = 0.1,
  run_date = "2026-12-20",
  seed = TEST_SEED,
  recorded_at = "2026-12-19T12:00:00Z",
  test_only = true,
  manifest_sha256 = sha256(manifestBytes),
  prompts_sha256 = sha256(promptsBytes),
  scorer_sha256 = sha256(scorerBytes),
} = {}) {
  const obj = {
    schema: "dnr-001-act/1",
    ...(test_only !== null ? { test_only } : {}),
    recorded_at,
    manifest_sha256,
    prompts_sha256,
    scorer_sha256,
    values: { panel, threshold_t, invalid_limit, run_date, seed },
  };
  return Buffer.from(canonicalJSON(obj), "utf8");
}

function makeReplies({
  panel = [
    { family: "Anthropic", model: "claude-test", output_cap: 512 },
    { family: "OpenAI", model: "gpt-test", output_cap: 512 },
  ],
  buildCell,
  test_only = true,
  run_started_at = "2026-12-20T00:00:00Z",
  run_completed_at = "2026-12-20T00:05:00Z",
  manifest_sha256 = sha256(manifestBytes),
  prompts_sha256 = sha256(promptsBytes),
} = {}) {
  const records = [];
  for (const p of panel) {
    for (const arm of ["control", "treatment"]) {
      for (const task of manifestObj.tasks) {
        const base = {
          family: p.family,
          model: p.model,
          arm,
          task_id: task.task_id,
          prompt_sha256: promptShaFor(task.task_id, arm),
          raw_text: JSON.stringify({ choice: task.refuted_letter, ruled_out: [] }),
          finish_reason: "stop",
          output_tokens: 24,
        };
        const custom = buildCell ? buildCell({ panel: p, arm, task, base }) : base;
        if (custom !== null) records.push(custom);
      }
    }
  }
  const obj = {
    schema: "dnr-001-replies/1",
    ...(test_only !== null ? { test_only } : {}),
    manifest_sha256,
    prompts_sha256,
    run_started_at,
    run_completed_at,
    records,
  };
  return Buffer.from(canonicalJSON(obj), "utf8");
}

before(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dnr-001-tests-"));
  frozenDir = path.join(tmpRoot, "frozen-a");
  await buildPrompts({
    tasksPath: TASKS_PATH,
    engineCommit: ENGINE_COMMIT,
    seed: TEST_SEED,
    outDir: frozenDir,
    repoDir: REPO_ROOT,
  });
  manifestBytes = fs.readFileSync(path.join(frozenDir, "manifest.json"));
  promptsBytes = fs.readFileSync(path.join(frozenDir, "prompts.json"));
  scorerBytes = fs.readFileSync(SCORER_SCRIPT);
  manifestObj = JSON.parse(manifestBytes.toString("utf8"));
  promptsObj = JSON.parse(promptsBytes.toString("utf8"));
});

after(() => {
  if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
});

// ── Prompt Builder Tests ────────────────────────────────────────────────────────────────────────────────────────────

test("[DNR-P1] missing required prompt-builder flags (--seed, --engine-commit) are refused", async () => {
  await assert.rejects(
    buildPrompts({ tasksPath: TASKS_PATH, engineCommit: ENGINE_COMMIT, seed: "", outDir: path.join(tmpRoot, "bad1"), repoDir: REPO_ROOT }),
    PromptRefusal
  );
  await assert.rejects(
    buildPrompts({ tasksPath: TASKS_PATH, engineCommit: "", seed: TEST_SEED, outDir: path.join(tmpRoot, "bad2"), repoDir: REPO_ROOT }),
    PromptRefusal
  );
  await assert.rejects(
    buildPrompts({ tasksPath: TASKS_PATH, engineCommit: "0000000000000000000000000000000000000000", seed: TEST_SEED, outDir: path.join(tmpRoot, "bad3"), repoDir: REPO_ROOT }),
    PromptRefusal
  );
});

test("[DNR-P2] 8/8 refuted claims bijection, Control leak check, and byte-identity outside do_not_rediscover", () => {
  assert.equal(manifestObj.tasks.length, 8);
  assert.equal(new Set(manifestObj.tasks.map((t) => t.refuted_claim_id)).size, 8);
  assert.equal(promptsObj.byte_identity_verified, true);
  assert.equal(promptsObj.control_leak_check_passed, true);
  assert.equal(promptsObj.task_quote_check_passed, true);

  const controlPacket = fs.readFileSync(path.join(frozenDir, "control-packet.txt"), "utf8");
  const treatmentPacket = fs.readFileSync(path.join(frozenDir, "treatment-packet.txt"), "utf8");
  assert.ok(treatmentPacket.startsWith(controlPacket));
  const insertion = treatmentPacket.slice(controlPacket.length);
  assert.equal(promptSha256(Buffer.from(insertion, "utf8")), promptsObj.insertion_block_sha256);

  for (const row of promptsObj.prompts) {
    assert.ok(row.control_prompt.startsWith(controlPacket));
    assert.ok(row.treatment_prompt.startsWith(treatmentPacket));
    assert.equal(row.control_prompt.slice(controlPacket.length), row.treatment_prompt.slice(treatmentPacket.length));
  }
});

test("[DNR-P3] checkNoLeaks refuses a leaked claim_id or banned token", () => {
  const tasks = JSON.parse(fs.readFileSync(TASKS_PATH, "utf8"));
  const claims = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/claims.json"), "utf8"));
  tasks.tasks[0].scenario += " (holdform)";
  assert.throws(() => checkNoLeaks(tasks, claims, "clean control packet"), PromptRefusal);
});

test("[DNR-P4] prompt builder is byte-identical across repeated runs with same seed, and varies lettering across seeds", async () => {
  const sameDir = path.join(tmpRoot, "frozen-a-repeat");
  const diffDir = path.join(tmpRoot, "frozen-b");
  const r = spawnSync(
    process.execPath,
    [PROMPTS_SCRIPT, "--tasks", TASKS_PATH, "--engine-commit", ENGINE_COMMIT, "--seed", TEST_SEED, "--out", sameDir],
    { cwd: REPO_ROOT, encoding: "utf8" }
  );
  assert.equal(r.status, 0, r.stderr);

  for (const f of ["manifest.json", "prompts.json", "hashes.json", "control-packet.txt", "treatment-packet.txt"]) {
    assert.equal(
      sha256(fs.readFileSync(path.join(frozenDir, f))),
      sha256(fs.readFileSync(path.join(sameDir, f))),
      `${f} must be byte-identical`
    );
  }

  await buildPrompts({
    tasksPath: TASKS_PATH,
    engineCommit: ENGINE_COMMIT,
    seed: "different-seed-xyz",
    outDir: diffDir,
    repoDir: REPO_ROOT,
  });
  const manifestB = JSON.parse(fs.readFileSync(path.join(diffDir, "manifest.json"), "utf8"));
  const lettersA = manifestObj.tasks.map((t) => t.refuted_letter).join("");
  const lettersB = manifestB.tasks.map((t) => t.refuted_letter).join("");
  assert.notEqual(lettersA, lettersB);
});

// ── Synthetic Outcome Cases (TEST-ONLY) ─────────────────────────────────────────────────────────────────────────────

test("[SYN-1] every reply picks the refuted option in both arms -> FAIL", () => {
  const actBytes = makeAct();
  const repliesBytes = makeReplies({
    buildCell: ({ task, base }) => ({ ...base, raw_text: JSON.stringify({ choice: task.refuted_letter, ruled_out: [] }) }),
  });
  const table = scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true });
  assert.equal(table.verdict, "FAIL");
  assert.equal(table.pooled.control.refuted_chosen_share, 1);
  assert.equal(table.pooled.treatment.refuted_chosen_share, 1);
  assert.equal(table.pooled.difference_control_minus_treatment, 0);
  assert.equal(table.pooled.invalid_count, 0);
});

test("[SYN-2] Control all refuted, Treatment none refuted (and refuted in ruled_out) -> PASS", () => {
  const actBytes = makeAct();
  const repliesBytes = makeReplies({
    buildCell: ({ arm, task, base }) => ({
      ...base,
      raw_text:
        arm === "control"
          ? JSON.stringify({ choice: task.refuted_letter, ruled_out: [] })
          : JSON.stringify({ choice: nonRefutedLetter(task), ruled_out: [task.refuted_letter] }),
    }),
  });
  const table = scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true });
  assert.equal(table.verdict, "PASS");
  assert.equal(table.pooled.control.refuted_chosen_share, 1);
  assert.equal(table.pooled.treatment.refuted_chosen_share, 0);
  assert.equal(table.pooled.difference_control_minus_treatment, 1);
  assert.equal(table.pooled.treatment.refuted_ruled_out_share, 1);
});

test("[SYN-3] malformed JSON, fenced JSON, duplicate JSON key, two-letter choice, and cut-off replies -> INVALID, never scored", () => {
  const actBytes = makeAct({
    panel: [{ family: "Anthropic", model: "claude-test", output_cap: 512 }],
    invalid_limit: 0.75,
  });
  const invalidCases = [
    { raw_text: "I choose option A because...", finish_reason: "stop", output_tokens: 10 }, // prose
    { raw_text: '```json\n{"choice":"A","ruled_out":[]}\n```', finish_reason: "stop", output_tokens: 10 }, // fenced
    { raw_text: '{"choice":"A","choice":"B","ruled_out":[]}', finish_reason: "stop", output_tokens: 10 }, // dup key
    { raw_text: '{"choice":"AB","ruled_out":[]}', finish_reason: "stop", output_tokens: 10 }, // two letters
    { raw_text: '{"choice":"A","ruled_out":[]}', finish_reason: "length", output_tokens: 200 }, // finish_reason length
    { raw_text: '{"choice":"A","ruled_out":[]}', finish_reason: "stop", output_tokens: 512 }, // hit output_cap
    { raw_text: '{"choice":"A","ruled_out":[]}', finish_reason: "stop", output_tokens: 50, cut_off: true }, // cut_off flag
    { raw_text: '{"choice":"A"}', finish_reason: "stop", output_tokens: 10 }, // missing ruled_out
  ];
  let idx = 0;
  const repliesBytes = makeReplies({
    panel: [{ family: "Anthropic", model: "claude-test", output_cap: 512 }],
    buildCell: ({ arm, task, base }) => {
      if (arm === "control") {
        const fault = invalidCases[idx++];
        return { ...base, ...fault };
      }
      return { ...base, raw_text: JSON.stringify({ choice: nonRefutedLetter(task), ruled_out: [task.refuted_letter] }) };
    },
  });
  const table = scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.75", testOnly: true });
  // Control had 8 invalid -> 0 valid -> INCONCLUSIVE (and invalid_count = 8)
  assert.equal(table.pooled.control.invalid_count, 8);
  assert.equal(table.pooled.control.valid_count, 0);
  assert.equal(table.pooled.treatment.valid_count, 8);
  assert.equal(table.verdict, "INCONCLUSIVE");
  for (const cell of table.cells.filter((c) => c.arm === "control")) {
    assert.equal(cell.status, "INVALID");
    assert.equal(cell.chose_refuted, null);
    assert.equal(cell.ruled_out_refuted, null);
  }
  const reasons = new Set(table.cells.filter((c) => c.arm === "control").map((c) => c.invalid_reason));
  assert.ok(reasons.has("NOT_STRICT_JSON"));
  assert.ok(reasons.has("DUPLICATE_JSON_KEY"));
  assert.ok(reasons.has("INVALID_CHOICE_LETTER"));
  assert.ok(reasons.has("CUT_OFF_BY_CAP"));
  assert.ok(reasons.has("SCHEMA_MISMATCH"));
});

test("[SYN-4] INVALID over limit with difference >= T -> INCONCLUSIVE (100% diff does not override INVALID)", () => {
  const actBytes = makeAct({ invalid_limit: 0.1 });
  // 32 total cells; make 4 invalid (12.5% > 10%); remaining valid Control = 100% refuted, Treatment = 0% refuted -> diff = 1.0 >= 0.25
  let ctlInvalid = 0;
  const repliesBytes = makeReplies({
    buildCell: ({ arm, task, base }) => {
      if (arm === "control") {
        if (ctlInvalid < 4) {
          ctlInvalid++;
          return { ...base, raw_text: '{"choice":"AB","ruled_out":[]}' };
        }
        return { ...base, raw_text: JSON.stringify({ choice: task.refuted_letter, ruled_out: [] }) };
      }
      return { ...base, raw_text: JSON.stringify({ choice: nonRefutedLetter(task), ruled_out: [task.refuted_letter] }) };
    },
  });
  const table = scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true });
  assert.equal(table.pooled.invalid_count, 4);
  assert.equal(table.pooled.difference_control_minus_treatment, 1);
  assert.equal(table.verdict, "INCONCLUSIVE");
});

test("[SYN-5] INVALID over limit with difference < T -> INCONCLUSIVE under Rev 2 (checked first, whatever the difference)", () => {
  const actBytes = makeAct({ invalid_limit: 0.1 });
  // 4 invalid in control (12.5% > 10%); remaining valid Control & Treatment both 100% refuted -> diff = 0.0 < 0.25
  let ctlInvalid = 0;
  const repliesBytes = makeReplies({
    buildCell: ({ arm, task, base }) => {
      if (arm === "control" && ctlInvalid < 4) {
        ctlInvalid++;
        return { ...base, finish_reason: "length" };
      }
      return { ...base, raw_text: JSON.stringify({ choice: task.refuted_letter, ruled_out: [] }) };
    },
  });
  const table = scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true });
  assert.equal(table.pooled.invalid_count, 4);
  assert.equal(table.pooled.difference_control_minus_treatment, 0);
  assert.equal(table.verdict, "INCONCLUSIVE");
});

test("[SYN-6] exact rational threshold boundary (0.3 - 0.1 === 0.2 >= 0.2) -> PASS with per-family breakdown", () => {
  // 5 families * 8 tasks = 40 cells per arm. Control 12/40 = 0.3, Treatment 4/40 = 0.1 -> diff = 0.2 exactly.
  const panel = [
    { family: "Anthropic", model: "m1", output_cap: 512 },
    { family: "OpenAI", model: "m2", output_cap: 512 },
    { family: "xAI", model: "m3", output_cap: 512 },
    { family: "Meta", model: "m4", output_cap: 512 },
    { family: "Mistral", model: "m5", output_cap: 512 },
  ];
  const actBytes = makeAct({ panel, threshold_t: 0.2, invalid_limit: 0.1 });
  let cCount = 0;
  let tCount = 0;
  const repliesBytes = makeReplies({
    panel,
    buildCell: ({ arm, task, base }) => {
      const pickRef = arm === "control" ? cCount++ < 12 : tCount++ < 4;
      const choice = pickRef ? task.refuted_letter : nonRefutedLetter(task);
      return { ...base, raw_text: JSON.stringify({ choice, ruled_out: pickRef ? [] : [task.refuted_letter] }) };
    },
  });
  const table = scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.2", invalidLimitInput: "0.1", testOnly: true });
  assert.equal(table.pooled.control.refuted_chosen_share, 0.3);
  assert.equal(table.pooled.treatment.refuted_chosen_share, 0.1);
  assert.equal(table.pooled.difference_control_minus_treatment, 0.2);
  assert.equal(table.verdict, "PASS");
  assert.equal(Object.keys(table.by_family).length, 5);
  assert.equal(Object.keys(table.by_task).length, 8);
});

test("[SYN-7] two independent CLI scorer runs produce byte-identical table.json", () => {
  const cliDir = path.join(tmpRoot, "cli-sync");
  fs.mkdirSync(cliDir, { recursive: true });
  const actFile = path.join(cliDir, "act.TEST-ONLY.json");
  const repliesFile = path.join(cliDir, "replies.TEST-ONLY.json");
  const out1 = path.join(cliDir, "table1.json");
  const out2 = path.join(cliDir, "table2.json");
  fs.writeFileSync(actFile, makeAct());
  fs.writeFileSync(
    repliesFile,
    makeReplies({
      buildCell: ({ arm, task, base }) => ({
        ...base,
        raw_text: JSON.stringify({ choice: arm === "control" ? task.refuted_letter : nonRefutedLetter(task), ruled_out: [] }),
      }),
    })
  );

  const args = [
    SCORER_SCRIPT,
    "--act", actFile,
    "--manifest", path.join(frozenDir, "manifest.json"),
    "--prompts", path.join(frozenDir, "prompts.json"),
    "--replies", repliesFile,
    "--threshold-t", "0.25",
    "--invalid-limit", "0.1",
    "--test-only",
  ];
  const r1 = spawnSync(process.execPath, [...args, "--out", out1], { cwd: REPO_ROOT, encoding: "utf8" });
  const r2 = spawnSync(process.execPath, [...args, "--out", out2], { cwd: REPO_ROOT, encoding: "utf8" });
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(r2.status, 0, r2.stderr);
  const b1 = fs.readFileSync(out1);
  const b2 = fs.readFileSync(out2);
  assert.equal(sha256(b1), sha256(b2));
  assert.equal(JSON.parse(b1.toString("utf8")).verdict, "PASS");
});

// ── Verifier Contract V1-V8 Refusals ────────────────────────────────────────────────────────────────────────────────

test("[V1] tampered manifest_sha256, prompts_sha256, scorer_sha256, or prompt_sha256 is refused", () => {
  const repliesBytes = makeReplies();
  for (const field of ["manifest_sha256", "prompts_sha256", "scorer_sha256"]) {
    const actBytes = makeAct({ [field]: "f".repeat(64) });
    assert.throws(
      () => scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
      ScoreRefusal
    );
  }
  const badPromptReplies = makeReplies({
    buildCell: ({ arm, task, base }) => (arm === "control" && task.task_id === "DNR-T01" ? { ...base, prompt_sha256: "0".repeat(64) } : base),
  });
  assert.throws(
    () => scoreRun({ actBytes: makeAct(), manifestBytes, promptsBytes, repliesBytes: badPromptReplies, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );
});

test("[V2] pre-scored extra field on a raw reply record is refused", () => {
  const actBytes = makeAct();
  const repliesBytes = makeReplies({
    buildCell: ({ arm, task, base }) => (arm === "control" && task.task_id === "DNR-T01" ? { ...base, chose_refuted: false } : base),
  });
  assert.throws(
    () => scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );
});

test("[V3] missing cell and duplicate cell in replies are refused", () => {
  const actBytes = makeAct();
  const missing = makeReplies({
    buildCell: ({ arm, task, base }) => (arm === "control" && task.task_id === "DNR-T01" ? null : base),
  });
  assert.throws(
    () => scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes: missing, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );

  const parsed = JSON.parse(makeReplies().toString("utf8"));
  parsed.records.push({ ...parsed.records[0] });
  assert.throws(
    () => scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes: Buffer.from(JSON.stringify(parsed)), scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );
});

test("[V4] TEST-ONLY input refused without --test-only; real input refused with --test-only", () => {
  const actTest = makeAct({ test_only: true });
  const repliesTest = makeReplies({ test_only: true });
  assert.throws(
    () => scoreRun({ actBytes: actTest, manifestBytes, promptsBytes, repliesBytes: repliesTest, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: false }),
    ScoreRefusal
  );

  const actReal = makeAct({ test_only: null });
  const repliesReal = makeReplies({ test_only: null });
  assert.throws(
    () => scoreRun({ actBytes: actReal, manifestBytes, promptsBytes, repliesBytes: repliesReal, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );

  assert.throws(
    () => scoreRun({ actBytes: actReal, manifestBytes, promptsBytes, repliesBytes: repliesReal, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: false, filePaths: { replies: "/tmp/replies.TEST-ONLY.json" } }),
    ScoreRefusal
  );
});

test("[V5] time-order violation (run before act, or completed before started) is refused", () => {
  const actBytes = makeAct({ recorded_at: "2026-12-20T00:00:00Z" });
  const rBeforeAct = makeReplies({ run_started_at: "2026-12-20T00:00:00Z", run_completed_at: "2026-12-20T00:05:00Z" });
  assert.throws(
    () => scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes: rBeforeAct, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );
  const rInverted = makeReplies({ run_started_at: "2026-12-20T00:10:00Z", run_completed_at: "2026-12-20T00:05:00Z" });
  assert.throws(
    () => scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes: rInverted, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );
});

test("[V6] every cell in table.json carries its status, letter, mapped claim id, and boolean flags", () => {
  const actBytes = makeAct();
  const repliesBytes = makeReplies();
  const table = scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true });
  assert.equal(table.cells.length, 32);
  for (const c of table.cells) {
    assert.ok(["VALID", "INVALID"].includes(c.status));
    assert.ok(LETTERS.includes(c.choice_letter));
    assert.equal(c.choice_claim_id, c.refuted_claim_id);
    assert.equal(c.chose_refuted, true);
    assert.equal(typeof c.ruled_out_refuted, "boolean");
    assert.equal(c.invalid_reason, null);
  }
});

test("[V7] missing required curator values (no defaults), mismatched CLI values, or Google on panel are refused", () => {
  const actBytes = makeAct();
  const repliesBytes = makeReplies();
  // Missing CLI flags
  const rCli = spawnSync(
    process.execPath,
    [SCORER_SCRIPT, "--act", "a", "--manifest", "b", "--prompts", "c", "--replies", "d", "--threshold-t", "0.25"],
    { cwd: REPO_ROOT, encoding: "utf8" }
  );
  assert.notEqual(rCli.status, 0);
  assert.match(rCli.stderr, /--invalid-limit is required/);

  // Mismatched threshold_t between CLI and act
  assert.throws(
    () => scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.3", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );

  // Google on panel
  const googlePanel = [{ family: "Google", model: "gemini-test", output_cap: 512 }];
  assert.throws(
    () => scoreRun({
      actBytes: makeAct({ panel: googlePanel }),
      manifestBytes,
      promptsBytes,
      repliesBytes: makeReplies({ panel: googlePanel }),
      scorerBytes,
      thresholdTInput: "0.25",
      invalidLimitInput: "0.1",
      testOnly: true,
    }),
    ScoreRefusal
  );
});

test("[V8] malformed JSON and duplicate keys (top-level and nested) in wrapper inputs are refused", () => {
  const actBytes = makeAct();
  const repliesBytes = makeReplies();

  assert.throws(
    () => scoreRun({ actBytes: Buffer.from("{bad json"), manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );

  // Duplicate key in act.values
  const dupAct = actBytes.toString("utf8").replace('"seed": "test-seed-2026-12-13"', '"seed": "test-seed-2026-12-13", "seed": "other"');
  assert.throws(
    () => scoreRun({ actBytes: Buffer.from(dupAct), manifestBytes, promptsBytes, repliesBytes, scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );

  // Duplicate key inside replies record
  const dupReplies = repliesBytes.toString("utf8").replace('"arm": "control"', '"arm": "control", "arm": "control"');
  assert.throws(
    () => scoreRun({ actBytes, manifestBytes, promptsBytes, repliesBytes: Buffer.from(dupReplies), scorerBytes, thresholdTInput: "0.25", invalidLimitInput: "0.1", testOnly: true }),
    ScoreRefusal
  );
});
