// Round 18 (Duet 8A, Crux M1): tests for the four NOTEs left open on #214/#217 after Grok Bot's round 17 reviews.
// Every network exchange here is FAKE; no key is read, nothing is sent anywhere. $0.
// Run: node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-gate-live-r18.mjs
//
// Each test names its fault case. Every one fails on the old heads (#217 b3de73c, which holds #214 bb83db5) and passes
// here. The modules are imported as namespaces, so on the old heads a missing export is undefined and the test fails on
// its assertion, not on the import.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as L from "./crux-gate-live.mjs";
import * as C from "./lib/live-caller.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const { sheet, bytes, sheet_sha256 } = L.loadSheet();
const AT = "2026-12-09T20:00:00.000Z";
const goodArgv = ["run", "--live", "--yes", "--experiment", sheet.study_id, "--max-usd", String(sheet.usd_cap), "--max-calls", String(sheet.max_calls)];
const KEYS = { ANTHROPIC_API_KEY: "TEST-ONLY-anthropic-key", DEEPSEEK_API_KEY: "TEST-ONLY-deepseek-key", OPENROUTER_API_KEY: "TEST-ONLY-openrouter-key" };
const prereg = { status: "registered", registered_commit_sha: "abc1234", study_id: sheet.study_id };
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cgl18-")), "out");
const approval = () => L.approvalFrom({ sheet, sheet_sha256, words: "TEST-ONLY", at: AT });
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const live = (post, o = {}) => ({ sheet, sheet_sha256, approval: approval(), preregistration: prereg, argv: goodArgv, env: { OMNARAI_LAB_LIVE: "1" }, keys: KEYS, post, outDir: tmp(), ...o });

// ── V1: summary.json records what code ran ──────────────────────────────────────────────────────────────────────────
test("DUET-R18-V1a summary.json records the git HEAD, a dirty-tree flag and the sha256 of the files the live path runs on", async () => {
  const post = await L.fakeNetwork();
  const args = live(post);
  const r = await L.runLive(args);
  const code = r.summary.code;
  assert.ok(code && typeof code === "object", "summary.code is present");
  assert.equal(code.git_head, git(ROOT, "rev-parse", "HEAD"));
  assert.equal(typeof code.dirty, "boolean");
  const named = ["scripts/lib/live-caller.mjs", "scripts/lib/live-caller-openrouter.mjs", "scripts/lib/live-caller-thinking.mjs",
    "research/open-work/packages/crux-elim-gate/gate-core.mjs", "research/open-work/packages/crux-elim-gate/fixtures.json"];
  for (const f of named) assert.equal(code.files[f], sha(fs.readFileSync(path.join(ROOT, f))), f);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(args.outDir, "summary.json"), "utf8")).code, code, "the written summary.json holds it");
});

test("DUET-R18-V1b the dirty flag is true when a tracked file differs from HEAD, false when only an untracked file is added", () => {
  assert.equal(typeof L.codeManifest, "function", "codeManifest is exported");
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "cgl18-git-"));
  git(repo, "init", "-q"); git(repo, "config", "user.email", "t@t"); git(repo, "config", "user.name", "t");
  for (const f of L.CODE_FILES) { fs.mkdirSync(path.join(repo, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), `// ${f}\n`); }
  git(repo, "add", "."); git(repo, "commit", "-qm", "code");
  const clean = L.codeManifest(repo);
  assert.deepEqual([clean.git_head, clean.dirty], [git(repo, "rev-parse", "HEAD"), false]);
  fs.writeFileSync(path.join(repo, "notes.txt"), "untracked");
  assert.equal(L.codeManifest(repo).dirty, false);
  fs.appendFileSync(path.join(repo, "scripts/lib/live-caller.mjs"), "// edited\n");
  const dirty = L.codeManifest(repo);
  assert.equal(dirty.dirty, true);
  assert.equal(dirty.files["scripts/lib/live-caller.mjs"], sha(fs.readFileSync(path.join(repo, "scripts/lib/live-caller.mjs"))));
  assert.notEqual(dirty.files["scripts/lib/live-caller.mjs"], clean.files["scripts/lib/live-caller.mjs"]);
  const none = L.codeManifest(fs.mkdtempSync(path.join(os.tmpdir(), "cgl18-nogit-")));
  assert.deepEqual([none.git_head, none.dirty], [null, null]);
});

// ── V8: the approval file and the run sheet are parsed strictly ──────────────────────────────────────────────────────
const approvalText = (a) => JSON.stringify(a, null, 1);

test("DUET-R18-V8a an approval file with a key given twice is refused, also when the second spelling uses an escape", () => {
  assert.equal(typeof L.readApproval, "function", "readApproval is exported");
  const plain = approvalText(approval()).replace(/\n}$/, ',\n "max_usd": 150\n}');
  const escaped = approvalText(approval()).replace(/\n}$/, ',\n "max_\\u0075sd": 150\n}');
  assert.equal(JSON.parse(plain).max_usd, 150, "JSON.parse alone keeps the last value: $150 would be approved");
  assert.equal(JSON.parse(escaped).max_usd, 150);
  assert.throws(() => L.readApproval(Buffer.from(plain)), /duplicate key "max_usd"/);
  assert.throws(() => L.readApproval(Buffer.from(escaped)), /duplicate key "max_usd"/);
  const nested = '{"a":{"b":1,"b":2}}';
  assert.throws(() => L.parseStrictJSON(nested, "x"), /duplicate key "b"/);
  assert.deepEqual(L.readApproval(Buffer.from(approvalText(approval()))), approval());
});

test("DUET-R18-V8b an approval file with a missing or extra key, a wrong type, a byte-order mark or bad UTF-8 is refused", () => {
  assert.equal(typeof L.readApproval, "function", "readApproval is exported");
  const a = approval();
  const { max_calls, ...noCalls } = a; void max_calls;
  const cases = [
    [approvalText(noCalls), /missing max_calls/],
    [approvalText({ ...a, note: "and $150 more" }), /unexpected note/],
    [approvalText({ ...a, max_usd: "1.5" }), /max_usd must be a positive number/],
    [approvalText({ ...a, plan_sha256: "abc" }), /plan_sha256/],
    [approvalText({ ...a, models: [] }), /models/],
    ["[1,2]", /not a JSON object/],
    ["{", /malformed JSON/],
  ];
  for (const [t, re] of cases) assert.throws(() => L.readApproval(Buffer.from(t)), re, re.source);
  assert.throws(() => L.readApproval(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(approvalText(a))])), /byte-order mark/);
  assert.throws(() => L.readApproval(Buffer.concat([Buffer.from('{"study_id":"'), Buffer.from([0xff]), Buffer.from('"}')])), /not valid UTF-8/);
});

test("DUET-R18-V8c run mode refuses a duplicate-key approval file before it reads anything else (the CLI path)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cgl18-cli-"));
  const file = path.join(dir, "approval.json");
  fs.writeFileSync(file, approvalText(L.approvalFrom({ sheet, sheet_sha256, words: "Yes, run it", at: AT })).replace(/\n}$/, ',\n "max_usd": 150\n}'));
  const r = spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/crux-gate-live.mjs", "run", "--approval", file, "--registered-commit", "abc1234", "--out", path.join(dir, "out")],
    { cwd: ROOT, encoding: "utf8", env: { PATH: process.env.PATH } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /duplicate key "max_usd"/);
  assert.ok(!fs.existsSync(path.join(dir, "out")), "no output folder");
});

test("DUET-R18-V8d a run sheet with a key given twice is refused", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cgl18-sheet-"));
  fs.mkdirSync(path.join(root, path.dirname(L.SHEET_PATH)), { recursive: true });
  fs.writeFileSync(path.join(root, L.SHEET_PATH), bytes.toString("utf8").replace('"usd_cap": 1.5,', '"usd_cap": 1.5,\n "usd_cap": 150,'));
  assert.throws(() => L.loadSheet(root), /duplicate key "usd_cap"/);
});

// ── R6: gateTransport takes no default reasoning label or output cap ─────────────────────────────────────────────────
const fakeCaller = (calls = []) => ({ panel: [{ model_id: "deepseek-v4-pro", provider: "deepseek" }], worstCaseUsd: () => 0.01,
  call: async (q) => { calls.push(q); return { http_status: 200, provider_stop: "stop", stop: "end", input_tokens: 1, output_tokens: 1, thinking_tokens: 0, text: "ok", cost_status: "priced", cost_usd: 0.001 }; } });
const coder = (o) => ({ family: "DeepSeek", model_id: "deepseek-v4-pro", send_temperature_zero: false, estimated_call_usd: 1, ...o });

test("DUET-R18-R6a a coder with no reasoning label is refused, not run at the gate's \"lowest\"", () => {
  assert.throws(() => C.gateTransport({ caller: fakeCaller(), coders: [coder({ max_output_tokens: 4096 })], reasoningLabels: { "deepseek-v4-pro": "lowest" }, longestPromptChars: 2400 }),
    /no reasoning label/);
});

test("DUET-R18-R6b a coder with no max_output_tokens is refused, not run at the gate's 4096", () => {
  assert.throws(() => C.gateTransport({ caller: fakeCaller(), coders: [coder({ reasoning: "thinking-disabled" })], reasoningLabels: { "deepseek-v4-pro": "thinking-disabled" }, longestPromptChars: 2400 }),
    /no max_output_tokens/);
  for (const bad of [0, -1, 4096.5, "4096", null]) {
    assert.throws(() => C.gateTransport({ caller: fakeCaller(), coders: [coder({ reasoning: "r", max_output_tokens: bad })], reasoningLabels: { "deepseek-v4-pro": "r" }, longestPromptChars: 2400 }),
      /no max_output_tokens/, String(bad));
  }
});

test("DUET-R18-R6c the transport refuses a request whose cap or label is not the checked coder's, and sends nothing", async () => {
  const calls = [];
  const t = C.gateTransport({ caller: fakeCaller(calls), coders: [coder({ reasoning: "r", max_output_tokens: 2048 })], reasoningLabels: { "deepseek-v4-pro": "r" }, longestPromptChars: 2400 });
  await assert.rejects(t({ model_id: "deepseek-v4-pro", system_prompt: "S", user_prompt: "U", max_output_tokens: 4096, reasoning: "r" }), (e) => e.code === "NOT_THE_CHECKED_SETTINGS");
  await assert.rejects(t({ model_id: "deepseek-v4-pro", system_prompt: "S", user_prompt: "U", max_output_tokens: 2048, reasoning: "lowest" }), (e) => e.code === "NOT_THE_CHECKED_SETTINGS");
  assert.equal(calls.length, 0);
  await t({ model_id: "deepseek-v4-pro", system_prompt: "S", user_prompt: "U", max_output_tokens: 2048, reasoning: "r" });
  assert.equal(calls.length, 1);
});

test("DUET-R18-R6d the run sheet states both for every coder, and the gate is sent exactly those", async () => {
  for (const c of sheet.primary_coders) {
    assert.equal(c.reasoning, sheet.reasoning_labels[c.model_id], c.model_id);
    assert.ok(Number.isSafeInteger(c.max_output_tokens) && c.max_output_tokens > 0, `${c.model_id} max_output_tokens`);
  }
  const post = await L.fakeNetwork();
  const r = await L.runLive(live(post));
  for (const rec of r.calls) assert.equal(rec.max_tokens, sheet.primary_coders.find((c) => c.model_id === rec.model_id).max_output_tokens);
});

// ── Vibe's condition: a Kimi reply from an unpinned host stops the run after that one call ──────────────────────────
async function hostNetwork(providerField) {
  const post = await L.fakeNetwork();
  const wrapped = async (url, headers, body) => {
    const res = await post(url, headers, body);
    if (url.includes("openrouter")) { const json = structuredClone(res.json); if (providerField === undefined) delete json.provider; else json.provider = providerField; return { ...res, json }; }
    return res;
  };
  wrapped.sent = post.sent;
  return wrapped;
}

for (const [id, field] of [["DUET-R18-VIBE-1 (host field missing)", undefined], ["DUET-R18-VIBE-2 (another host named)", "Other Host AI"], ["DUET-R18-VIBE-3 (host field not a string)", { name: "Moonshot AI" }]]) {
  test(`${id}: the run stops after the first Kimi reply, before any further call; the summary names the cause`, async () => {
    const post = await hostNetwork(field);
    const r = await L.runLive(live(post));
    const firstKimi = post.sent.findIndex((s) => s.url.includes("openrouter"));
    assert.ok(firstKimi >= 0, "Kimi was called");
    assert.equal(post.sent.length, firstKimi + 1, `no call after the first Kimi reply (sent ${post.sent.length}, first Kimi at ${firstKimi + 1})`);
    assert.equal(post.sent.filter((s) => s.url.includes("openrouter")).length, 1);
    assert.equal(r.summary.halted_reason, "COST_INVALID");
    assert.match(String(r.summary.stop_cause), /^WRONG_HOST: moonshotai\/kimi-k3\.1-pro served by .*pinned Moonshot AI/);
    assert.ok(!Object.values(r.summary.pairs).includes("GATE_PASS"), JSON.stringify(r.summary.pairs));
    assert.ok(r.summary.usd_spent <= sheet.usd_cap);
  });
}

test("DUET-R18-VIBE-4 outside the gate too, a wrong host stops that model: the next call is refused before anything is sent", async () => {
  const post = await hostNetwork("Other Host AI");
  const recs = [];
  const caller = C.createLiveCaller({ authorization: { approval: approval(), preregistration: prereg, plan: { study_id: sheet.study_id, models: sheet.models }, planSha256: sheet_sha256, argv: goodArgv, env: { OMNARAI_LAB_LIVE: "1" } },
    panel: sheet.models, keys: KEYS, post, priceDate: sheet.price_date, inputTokensPerChar: sheet.input_tokens_per_char, timeoutMs: 1000, onRecord: (x) => recs.push(x), now: () => AT });
  const ask = () => caller.call({ model_id: "moonshotai/kimi-k3.1-pro", system: null, messages: [{ role: "user", content: "Hi" }], temperature: 0, max_tokens: 100 });
  assert.equal((await ask()).error_code, "WRONG_HOST");
  const second = await ask();
  assert.equal(second.error_code, "WRONG_HOST_EARLIER");
  assert.deepEqual([second.cost_usd, second.cost_status, post.sent.length], [0, "not-sent", 1]);
});
