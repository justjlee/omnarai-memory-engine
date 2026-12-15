// Tests for the do-not-rediscover-001 runner (scripts/dnr-001-live.mjs). $0: fake network only, TEST-ONLY.
//   node --test scripts/test-dnr-001-live.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadFrozen, panelFrom, runCells, fakePost, writeOutputs, planFigures, HALT_USD, FREEZE, ACT_SHA256 } from "./dnr-001-live.mjs";
import { sameModel } from "./lib/live-caller.mjs";
import { scoreRun } from "./dnr-001-score.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEYS = { OPENAI_API_KEY: "sk-test-openai-123456", XAI_API_KEY: "xai-test-123456", DEEPSEEK_API_KEY: "ds-test-123456" };
const frozen = loadFrozen(ROOT);
const panel = panelFrom(frozen.act);
const run = (behave, extra = {}) => runCells({ frozen, panel, keys: KEYS, post: fakePost({ frozen, behave }), priceDate: "2026-12-19", testOnly: true, sleep: async () => {}, ...extra });
const score = (replies) => {
  const r = scoreRun({ actBytes: Buffer.from(JSON.stringify({ ...frozen.act, test_only: true })), manifestBytes: frozen.bytes.manifest, promptsBytes: frozen.bytes.prompts,
    repliesBytes: Buffer.from(JSON.stringify(replies)), scorerBytes: frozen.bytes.scorer, thresholdTInput: frozen.act.values.threshold_t, invalidLimitInput: frozen.act.values.invalid_limit, testOnly: true });
  return JSON.stringify(r);
};

test("frozen inputs match the act; a changed prompt is refused before anything runs", () => {
  assert.equal(frozen.manifest.tasks.length, 8);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dnr-live-"));
  fs.mkdirSync(path.join(tmp, FREEZE), { recursive: true });
  fs.mkdirSync(path.join(tmp, "scripts"), { recursive: true });
  for (const f of ["act.json", "manifest.json"]) fs.copyFileSync(path.join(ROOT, FREEZE, f), path.join(tmp, FREEZE, f));
  fs.copyFileSync(path.join(ROOT, "scripts/dnr-001-score.mjs"), path.join(tmp, "scripts/dnr-001-score.mjs"));
  const p = JSON.parse(frozen.bytes.prompts); p.prompts[0].treatment_prompt += " ";
  fs.writeFileSync(path.join(tmp, FREEZE, "prompts.json"), JSON.stringify(p));
  assert.throws(() => loadFrozen(tmp), /prompts.json differs from the act/);
});

test("panel: grok-4.7 is the one allowed uncapped model; any other cap problem is refused", () => {
  assert.deepEqual(panel.map((m) => [m.model, m.uncapped]), [["gpt-6.1-sol", false], ["grok-4.7", true], ["deepseek-v4-pro", false]]);
  assert.throws(() => panelFrom({ values: { panel: [{ family: "OpenAI", model: "gpt-unknown-9", output_cap: 4000 }] } }), /refused/);
  assert.throws(() => panelFrom({ values: { panel: [{ family: "Google", model: "gemini-4-carbon", output_cap: 4000 }] } }), /no provider/);
});

test("plan: 48 calls and the sum of pre-call worst cases stays under the $5 stop", () => {
  const f = planFigures(frozen, panel, "2026-12-19");
  assert.equal(f.cells, 48);
  assert.ok(f.worst <= HALT_USD, `worst ${f.worst}`);
});

test("a full run: every cell once, single-turn, no output_tokens field, and the frozen scorer reads it (PASS direction)", async () => {
  const sent = [];
  const base = fakePost({ frozen });
  const r = await runCells({ frozen, panel, keys: KEYS, post: async (u, h, b, t) => { sent.push(JSON.parse(b)); return base(u, h, b, t); }, priceDate: "2026-12-19", testOnly: true, sleep: async () => {} });
  assert.equal(r.replies.records.length, 48);
  assert.equal(r.run_stop, null);
  for (const b of sent) { assert.equal(b.messages.length, 1); assert.equal(b.messages[0].role, "user"); assert.equal(b.temperature, undefined); assert.equal(b.tools, undefined); }
  assert.ok(r.replies.records.every((x) => !("output_tokens" in x)));
  assert.match(score(r.replies), /"verdict":"PASS"/);
});

test("FAIL direction: treatment still picks the refuted option", async () => {
  // treatment equals control: both arms pick the refuted letter
  const letter = new Map(frozen.manifest.tasks.map((t) => [t.task_id, t.refuted_letter]));
  const same = await run(({ task }) => ({ text: JSON.stringify({ choice: letter.get(task), ruled_out: [] }) }));
  assert.equal(same.replies.records.length, 48);
  assert.match(score(same.replies), /"verdict":"FAIL"/);
});

test("errors are never votes: HTTP 500 retried once then INVALID; wrong model id INVALID; a length stop is cut_off", async () => {
  let calls500 = 0;
  const r = await run(({ task, arm, model }) => {
    if (task === "DNR-T01" && arm === "control" && model === "gpt-6.1-sol") { calls500++; return { status: 500 }; }
    if (task === "DNR-T02" && arm === "control" && model === "deepseek-v4-pro") return { model: "deepseek-chat" };
    if (task === "DNR-T03" && arm === "treatment" && model === "grok-4.7") return { finish: "length" };
    return null;
  });
  assert.equal(calls500, 2);
  const rec = (t, a, m) => r.replies.records.find((x) => x.task_id === t && x.arm === a && x.model === m);
  assert.equal(rec("DNR-T01", "control", "gpt-6.1-sol").raw_text, "");
  assert.match(rec("DNR-T01", "control", "gpt-6.1-sol").finish_reason, /^error: http 500/);
  assert.equal(rec("DNR-T02", "control", "deepseek-v4-pro").raw_text, "");
  assert.equal(rec("DNR-T03", "treatment", "grok-4.7").cut_off, true);
  assert.match(score(r.replies), /INVALID/);
});

test("the $5 stop: grok-4.7 reasoning far above its allowance halts the run before the limit is passed by more than one call", async () => {
  const r = await run(({ model }) => (model === "grok-4.7" ? { reasoning: 150000 } : null));
  assert.equal(r.run_stop, "halt-budget");
  assert.ok(r.replies.records.length < 48);
  const lastGrok = r.calls.filter((c) => c.model === "grok-4.7").at(-1).cost_usd;
  assert.ok(r.spent <= HALT_USD + lastGrok, `spent ${r.spent}`);
});

test("no key ever reaches the outputs", async () => {
  const r = await run(() => null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dnr-live-out-"));
  writeOutputs({ outDir: path.join(dir, "ok"), out: r, keys: KEYS, summaryExtra: {} });
  const leaky = { ...r, calls: [...r.calls, { reply_text: KEYS.XAI_API_KEY }] };
  assert.throws(() => writeOutputs({ outDir: path.join(dir, "bad"), out: leaky, keys: KEYS, summaryExtra: {} }), /key appeared/);
});

test("journal: one line per cell, written before the next call starts (a crash keeps every paid call)", async () => {
  const lines = [];
  const base = fakePost({ frozen });
  let callsSeen = 0;
  const r = await runCells({ frozen, panel, keys: KEYS, priceDate: "2026-12-19", testOnly: true, sleep: async () => {}, journal: (o) => lines.push(o),
    post: async (u, h, b, t) => { assert.equal(lines.length, callsSeen, "every earlier cell is journaled before this call"); callsSeen++; return base(u, h, b, t); } });
  assert.equal(lines.length, 48);
  assert.ok(lines.every((l) => l.kind === "cell" && l.record && l.calls.length >= 1));
  assert.deepEqual(lines.map((l) => l.record), r.replies.records);
});

test("[B1] act.json itself is pinned: a one-byte committed edit (output_cap 4000 -> 4100) is refused first, naming act.json", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dnr-live-act-"));
  fs.mkdirSync(path.join(tmp, FREEZE), { recursive: true });
  fs.mkdirSync(path.join(tmp, "scripts"), { recursive: true });
  for (const f of ["manifest.json", "prompts.json"]) fs.copyFileSync(path.join(ROOT, FREEZE, f), path.join(tmp, FREEZE, f));
  fs.copyFileSync(path.join(ROOT, "scripts/dnr-001-score.mjs"), path.join(tmp, "scripts/dnr-001-score.mjs"));
  const act = frozen.bytes.act.toString("utf8");
  assert.ok(act.includes('"output_cap": 4000'), "fixture: the registered cap");
  fs.writeFileSync(path.join(tmp, FREEZE, "act.json"), act.replace('"output_cap": 4000', '"output_cap": 4100'));
  assert.throws(() => loadFrozen(tmp), /act\.json differs from the registered act/);
  fs.writeFileSync(path.join(tmp, FREEZE, "act.json"), act.replace("20261213", "20261214"));
  assert.throws(() => loadFrozen(tmp), /act\.json differs from the registered act/);
  fs.writeFileSync(path.join(tmp, FREEZE, "act.json"), frozen.bytes.act);
  assert.equal(loadFrozen(tmp).bytes.act.equals(frozen.bytes.act), true, "the registered bytes load");
  assert.match(ACT_SHA256, /^8714874e/);
});

test("[B2] a dated model id names its base model: grok-4.7-1212 is grok-4.7; other models and non-dates are not", async () => {
  assert.equal(sameModel("grok-4.7", "grok-4.7-1212"), true);
  assert.equal(sameModel("grok-4.7", "grok-4.7-20261201"), true);
  assert.equal(sameModel("grok-4.7", "grok-4.7-2026-11-02"), true);
  assert.equal(sameModel("grok-4.7", "grok-4.8-1212"), false);
  assert.equal(sameModel("grok-4.7", "grok-4.7-1399"), false, "not a real month and day");
  assert.equal(sameModel("grok-4.7", "grok-4.7-mini"), false);
  // end to end: every grok reply carries a short dated id; the run still scores as it would with the plain id
  const dated = await run(({ model }) => (model === "grok-4.7" ? { model: "grok-4.7-1212" } : null));
  assert.equal(dated.replies.records.length, 48);
  assert.equal(dated.replies.records.filter((r) => r.model === "grok-4.7" && r.raw_text === "").length, 0, "no grok reply turned INVALID by its dated id");
  assert.match(score(dated.replies), /"verdict":"PASS"/, "the same replies score PASS, as with the plain id");
});
