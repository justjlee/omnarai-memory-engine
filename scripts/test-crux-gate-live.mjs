// Tests for scripts/crux-gate-live.mjs. Every network exchange here is FAKE; no key is read, nothing is sent.
// Run: node --test scripts/test-crux-gate-live.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { loadSheet, approvalFrom, preregistrationFrom, fakeNetwork, runLive, SHEET_PATH, httpsPost, checkRunAuthority } from "./crux-gate-live.mjs";

const { sheet, bytes, sheet_sha256 } = loadSheet();
const AT = "2026-12-09T20:00:00.000Z";
const goodArgv = ["run", "--live", "--yes", "--experiment", sheet.study_id, "--max-usd", String(sheet.usd_cap), "--max-calls", String(sheet.max_calls)];
const KEYS = { ANTHROPIC_API_KEY: "TEST-ONLY-anthropic-key", DEEPSEEK_API_KEY: "TEST-ONLY-deepseek-key", OPENROUTER_API_KEY: "TEST-ONLY-openrouter-key" };
const prereg = { status: "registered", registered_commit_sha: "abc1234", study_id: sheet.study_id };
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cgl-")), "out");
const base = async (o = {}) => {
  const post = await fakeNetwork();
  const reserved = [];
  const args = { sheet, sheet_sha256, approval: approvalFrom({ sheet, sheet_sha256, words: "TEST-ONLY", at: AT }), preregistration: prereg, argv: goodArgv,
    env: { OMNARAI_LAB_LIVE: "1" }, keys: KEYS, post, outDir: tmp(), reserve: (usd) => reserved.push({ usd, callsBefore: post.sent.length }), ...o };
  return { args, post, reserved };
};

test("C1 the run sheet pins the roster the gate needs: three coder families, none excluded, Sonnet not Opus, $1.50, 132 calls", () => {
  assert.equal(SHEET_PATH, "research/open-work/packages/crux-elim-gate/live/RUN-SHEET-1.json");
  assert.deepEqual(sheet.primary_coders.map((c) => c.family), ["Anthropic", "DeepSeek", "Moonshot"]);
  assert.deepEqual(sheet.primary_coders.map((c) => c.model_id), ["claude-sonnet-5-5", "deepseek-v4-pro", "moonshotai/kimi-k3.1-pro"]);
  assert.deepEqual([sheet.usd_cap, sheet.max_calls, sheet.run_number], [1.5, 132, 1]);
  const fixtures = JSON.parse(fs.readFileSync(new URL("../research/open-work/packages/crux-elim-gate/fixtures.json", import.meta.url), "utf8"));
  for (const c of sheet.primary_coders) assert.ok(!fixtures.excluded_author_families.includes(c.family), c.family);
});

test("C2 the whole live path on a fake network: 33 calls, the ceiling reserved once BEFORE the first call, outputs written, no key in them", async () => {
  const { args, post, reserved } = await base();
  const r = await runLive(args);
  assert.equal(post.sent.length, 33);
  assert.deepEqual(reserved, [{ usd: 1.5, callsBefore: 0 }]);
  assert.deepEqual(r.summary.pairs, { c0: "GATE_PASS", c1: "GATE_PASS", c2: "GATE_PASS", c3: "GATE_PASS" });
  assert.deepEqual([r.summary.errors, r.summary.served_by, r.summary.halted_reason], [[], ["Moonshot AI"], null]);
  for (const f of ["receipt.json", "calls.jsonl", "summary.json"]) {
    const t = fs.readFileSync(path.join(args.outDir, f), "utf8");
    for (const k of Object.values(KEYS)) assert.ok(!t.includes(k), `${f} holds no key`);
  }
  assert.equal(r.summary.run_sheet_sha256, sheet_sha256);
});

test("C3 refused before the reservation and before any call: wrong sheet hash, missing flags, other caps, no live switch, a used output folder", async () => {
  const cases = [
    [{ approval: { ...approvalFrom({ sheet, sheet_sha256, words: "TEST-ONLY", at: AT }), plan_sha256: "0".repeat(64) } }, /different plan/],
    [{ approval: { ...approvalFrom({ sheet, sheet_sha256, words: "TEST-ONLY", at: AT }), max_usd: 5 } }, /--max-usd must repeat the approved cap/],
    [{ argv: goodArgv.filter((a) => a !== "--yes") }, /--live --yes/],
    [{ env: {} }, /OMNARAI_LAB_LIVE/],
    [{ preregistration: { status: "draft" } }, /not registered/],
    [{ keys: { ANTHROPIC_API_KEY: KEYS.ANTHROPIC_API_KEY, DEEPSEEK_API_KEY: KEYS.DEEPSEEK_API_KEY } }, /no key given for provider openrouter/],
  ];
  for (const [patch, re] of cases) {
    const { args, post, reserved } = await base(patch);
    await assert.rejects(runLive(args), (e) => re.test(e.message), re.source);
    assert.deepEqual([post.sent.length, reserved.length], [0, 0], re.source);
  }
  const { args, post, reserved } = await base();
  fs.mkdirSync(args.outDir, { recursive: true }); fs.writeFileSync(path.join(args.outDir, "old.json"), "{}");
  await assert.rejects(runLive(args), /not empty/);
  assert.deepEqual([post.sent.length, reserved.length], [0, 0]);
});

test("C4 a ledger refusal stops the run with zero calls", async () => {
  const { args, post } = await base({ reserve: () => { throw new Error("the budget ledger refused the reservation: nothing spent"); } });
  await assert.rejects(runLive(args), /ledger refused/);
  assert.equal(post.sent.length, 0);
});

test("C5 the approval is the curator's words bound to this run sheet's bytes; the preregistration is a pushed commit holding them", () => {
  assert.throws(() => approvalFrom({ sheet, sheet_sha256, words: "", at: AT }), /own words/);
  const a = approvalFrom({ sheet, sheet_sha256, words: "Yes, run it", at: AT });
  assert.deepEqual([a.plan_sha256, a.max_usd, a.max_calls, a.models.length, a.approved_by], [sheet_sha256, 1.5, 132, 3, "xz"]);
  // a scratch repository with no remote: the commit holds the sheet, but it was never pushed
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "cgl-git-"));
  const git = (...x) => execFileSync("git", x, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  git("init", "-q"); git("config", "user.email", "t@t"); git("config", "user.name", "t");
  fs.mkdirSync(path.join(repo, path.dirname(SHEET_PATH)), { recursive: true });
  fs.writeFileSync(path.join(repo, SHEET_PATH), bytes); git("add", "."); git("commit", "-qm", "sheet");
  const head = git("rev-parse", "HEAD");
  assert.throws(() => preregistrationFrom({ commit: head, sheet, bytes, root: repo }), /not on any pushed branch/);
  assert.throws(() => preregistrationFrom({ commit: head, sheet, bytes: Buffer.concat([bytes, Buffer.from(" ")]), root: repo }), /differs from the one in commit/);
  assert.throws(() => preregistrationFrom({ commit: "not-a-sha", sheet, bytes, root: repo }), /must be a commit sha/);
});

// Round 17 2A (Grok Bot, xAI): V4/V5 and GB-F1. Each fails on a0ab143 (the functions did not exist or did not check).
test("C6 run mode refuses a TEST-ONLY approval, the all-zero placeholder commit, and an approval dated in the future or before the registration", () => {
  const ok = { approval: approvalFrom({ sheet, sheet_sha256, words: "Yes, run it", at: AT }), preregistration: prereg, registeredAt: "2026-12-09T19:37:31Z", nowIso: "2026-12-10T09:00:00Z" };
  assert.deepEqual(checkRunAuthority(ok), []);
  const bad = (patch, re) => { const p = checkRunAuthority({ ...ok, ...patch }); assert.ok(p.some((x) => re.test(x)), `${re} in ${JSON.stringify(p)}`); };
  bad({ approval: approvalFrom({ sheet, sheet_sha256, words: "TEST-ONLY dry run, not an approval", at: AT }) }, /TEST-ONLY/);
  bad({ preregistration: { ...prereg, registered_commit_sha: "0000000" } }, /all zeros/);
  bad({ approval: approvalFrom({ sheet, sheet_sha256, words: "Yes", at: "2099-01-01T00:00:00Z" }) }, /in the future/);
  bad({ approval: approvalFrom({ sheet, sheet_sha256, words: "Yes", at: "2026-12-01T00:00:00Z" }) }, /before the registration commit/);
  bad({ registeredAt: "" }, /could not be read/);
});

test("C7 httpsPost's timeout is a total deadline: a reply trickled byte by byte is cut off with TIMEOUT (GB-F1)", async () => {
  let timer;
  const request = (opts, onRes) => {
    const req = new EventEmitter();
    req.setTimeout = () => {};                       // the idle timer never fires: a byte arrives every 20 ms
    req.destroy = () => { clearInterval(timer); };
    req.end = () => { const res = new EventEmitter(); res.statusCode = 200; res.headers = {}; onRes(res); timer = setInterval(() => res.emit("data", Buffer.from(" ")), 20); };
    return req;
  };
  const t0 = Date.now();
  await assert.rejects(httpsPost("https://example.invalid/x", {}, "{}", 300, { request }), (e) => e.code === "TIMEOUT");
  assert.ok(Date.now() - t0 < 1000, "cut off near the deadline, not when the trickle ends");
  clearInterval(timer);
});
