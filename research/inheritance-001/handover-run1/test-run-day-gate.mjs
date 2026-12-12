// Hand-over Run 1: run-day gate rehearsal, HR-RD-0..HR-RD-10. $0: NO real key, NO network, NO live run.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-run-day-gate.mjs
// Claude (Anthropic, Claude chat; Claude Opus 5.5), round 26 item 9A. curator-prompted; initiated by xz.
// Work OMN-WORK-1795552340807-e0ede0c4 (problem milestone 2). Companion to RUN-DAY.md in this folder.
//
// What these tests add to LIVE-1..10 in test-handover-run1.mjs: those call live.mjs in-process with an injected clock,
// HEAD and tree state. These run the OPERATOR'S OWN COMMAND, run-live.mjs, as a child process in a throwaway clone:
// the real `git rev-parse HEAD`, the real `git status`, the real clock, the real argv and environment, and the same
// --import preload the usage line names. Each fault case changes ONE thing from a configuration that HR-RD-0 shows the
// gate accepts, and asserts that the command prints LIVE_NOT_AUTHORIZED naming exactly that thing, exits 3, writes no
// --out directory, and that nothing tried to open a socket, resolve a name or call fetch (a guard preload blocks and
// logs every such attempt; HR-RD-G shows the guard sees the import style adapters.mjs uses).
//
// Safety: the child gets an explicit environment (PATH and HOME only, plus what each case sets). No key from the
// machine running the tests can reach it. The two keys it sees are fake strings containing "FAKE-HR-RD-TEST-ONLY".
// "--live --yes" is passed only because the gate checks for it; every case that passes it is one the gate refuses, and
// the network is blocked regardless. The one case where the gate passes (HR-RD-0) uses --check, which never sends.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync, appendFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildArms } from "./prompts.mjs";
import { dryRunConfig } from "./run-fake.mjs";
import { runConfigSha256 } from "./live.mjs";
import { buildTaskManifestFromPlan } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = join(HERE, "../../..");
const HARNESS = "research/inheritance-001/handover-run1";
const STUDY = "HR-RD-TEST-ONLY";
const FAKE = Object.freeze({ GEMINI_API_KEY: "AIzaFAKE-HR-RD-TEST-ONLY-00000000000", DEEPSEEK_API_KEY: "sk-FAKE-HR-RD-TEST-ONLY-0000000000000" });
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

// Blocks and logs every way the child could reach a network: http/https request and get, net and tls connect, DNS,
// fetch. Loaded AFTER register-mem-blob.mjs (which installs its own fetch shim), so it wraps last.
const GUARD_SRC = `// HR-RD network guard (test-only)
import { appendFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import http from "node:http"; import https from "node:https"; import net from "node:net"; import tls from "node:tls"; import dns from "node:dns";
const LOG = process.env.HR_RD_NET_LOG;
const block = (what) => function () { appendFileSync(LOG, what + "\\n"); throw Object.assign(new Error("HR-RD net guard: " + what + " blocked"), { code: "HR_RD_NET_BLOCKED" }); };
for (const [m, name, fns] of [[http, "http", ["request", "get"]], [https, "https", ["request", "get"]], [net, "net", ["connect", "createConnection"]], [tls, "tls", ["connect"]], [dns, "dns", ["lookup", "resolve", "resolve4", "resolve6"]]]) for (const f of fns) m[f] = block(name + "." + f);
globalThis.fetch = block("fetch");
syncBuiltinESMExports();
`;

let T, WT, HEAD, PARENT, GUARD;
before(() => {
  // A run started in the last 30 s of a UTC day would see "today" change under it; wait it out.
  const msToMidnight = 86400000 - (Date.now() % 86400000);
  if (msToMidnight < 30000) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, msToMidnight + 1000);
  T = mkdtempSync(join(tmpdir(), "hr-rd-"));
  WT = join(T, "wt");
  const head = git(ROOT, "rev-parse", "HEAD");
  // A throwaway clone at this repository's committed HEAD: the operator's checkout, clean. The tests never touch ROOT.
  execFileSync("git", ["clone", "-q", "--shared", "--no-checkout", ROOT, WT]);
  git(WT, "-c", "advice.detachedHead=false", "checkout", "-q", "--detach", head);
  symlinkSync(join(ROOT, "node_modules"), join(WT, "node_modules"), "dir"); // untracked, outside the watched paths
  HEAD = git(WT, "rev-parse", "HEAD");
  PARENT = git(WT, "rev-parse", "HEAD~1");
  GUARD = join(T, "hr-rd-net-guard.mjs");
  writeFileSync(GUARD, GUARD_SRC);
});
after(() => { if (T) rmSync(T, { recursive: true, force: true }); });

// The configuration the gate accepts (HR-RD-0). Run config: the dry-run shape with a test-only study and run id.
function valid() {
  const arms = buildArms();
  const { manifest } = buildTaskManifestFromPlan(arms.plan, arms.tasks);
  const config = { ...dryRunConfig({ harnessCommit: HEAD, manifestSha: manifest.manifest_sha256 }), study_id: STUDY, run_id: "HR-RD-TEST-ONLY-run" };
  const today = utcDay(Date.now());
  const approval = {
    study_id: STUDY, plan_sha256: runConfigSha256(config), approved_by: "xz", approved_at: `${today}T00:00:00.000Z`,
    approval_words: "TEST-ONLY placeholder, not xz's words", run_day: today, models: config.families.map((f) => f.model_id),
    max_calls: 40, max_usd: config.ceilings.usd,
  };
  const registration = { status: "registered", registered_commit_sha: HEAD, study_id: STUDY };
  const env = { OMNARAI_LAB_LIVE: "1", MEM_BLOB_KEEP_ENV: "1", ...FAKE };
  return { config, approval, registration, env };
}

// Runs the operator's command. `check` adds --check (never sends). Files go in a case folder OUTSIDE the clone.
function runCli(s, { check = false } = {}) {
  const dir = mkdtempSync(join(T, "case-"));
  for (const k of ["config", "approval", "registration"]) writeFileSync(join(dir, `${k}.json`), JSON.stringify(s[k], null, 2) + "\n");
  const out = join(dir, "out"), netlog = join(dir, "net.log");
  const argv = [
    "--import", "./scripts/lib/register-mem-blob.mjs", "--import", pathToFileURL(GUARD).href,
    `${HARNESS}/run-live.mjs`, ...(check ? ["--check"] : []),
    "--config", join(dir, "config.json"), "--approval", join(dir, "approval.json"), "--registration", join(dir, "registration.json"),
    "--out", out, "--live", "--yes", "--experiment", STUDY,
    "--max-usd", String(s.flagUsd ?? s.approval.max_usd), "--max-calls", String(s.approval.max_calls),
  ];
  const r = spawnSync(process.execPath, argv, { cwd: WT, env: { PATH: process.env.PATH, HOME: process.env.HOME, ...s.env, HR_RD_NET_LOG: netlog }, encoding: "utf8", timeout: 60000 });
  const all = `${r.stdout}\n${r.stderr}`;
  const m = all.match(/^\{[\s\S]*\}\s*$/m);
  return { status: r.status, all, json: m ? JSON.parse(m[0]) : null, netlog: existsSync(netlog) ? readFileSync(netlog, "utf8") : "", outExists: existsSync(out) };
}

function assertRefused(r, expect) {
  assert.equal(r.status, 3, `exit code (output: ${r.all.slice(0, 600)})`);
  assert.ok(r.json, "a JSON refusal is printed");
  assert.equal(r.json.code, "LIVE_NOT_AUTHORIZED");
  assert.match(r.all, /LIVE_NOT_AUTHORIZED/);
  assert.equal(r.json.problems.length, expect.length, `problems: ${JSON.stringify(r.json.problems)}`);
  for (const re of expect) assert.ok(r.json.problems.some((p) => re.test(p)), `no problem matches ${re}: ${JSON.stringify(r.json.problems)}`);
  assert.equal(r.netlog, "", "nothing tried to reach a network");
  assert.equal(r.outExists, false, "no --out directory was written");
  assert.doesNotMatch(r.all, /FAKE-HR-RD-TEST-ONLY/, "no key text printed");
}

test("[HR-RD-G] the network guard blocks and logs https.request (default and named import, adapters.mjs's style), fetch and DNS", () => {
  const netlog = join(T, "guard-self.log");
  const src = `import https from "node:https"; import { request } from "node:https"; import dns from "node:dns";
    for (const f of [() => https.request({ hostname: "example.invalid", method: "POST" }), () => request({ hostname: "example.invalid" }), () => fetch("https://example.invalid"), () => dns.lookup("example.invalid", () => {})])
      { try { f(); console.log("NOT BLOCKED"); } catch (e) { console.log(e.code); } }`;
  const r = spawnSync(process.execPath, ["--import", pathToFileURL(GUARD).href, "--input-type=module", "-e", src], { env: { PATH: process.env.PATH, HR_RD_NET_LOG: netlog }, encoding: "utf8" });
  assert.equal(r.stdout.trim().split("\n").filter((l) => l === "HR_RD_NET_BLOCKED").length, 4, r.stdout + r.stderr);
  assert.deepEqual(readFileSync(netlog, "utf8").trim().split("\n"), ["https.request", "https.request", "fetch", "dns.lookup"]);
});

test("[HR-RD-0] control: with every check met, run-live.mjs --check says may_run true, no problems, worst case US$3.503797 (40 calls, 360,000 output tokens)", () => {
  const r = runCli(valid(), { check: true });
  assert.equal(r.status, 0, r.all.slice(0, 800));
  assert.equal(r.json.may_run, true);
  assert.deepEqual(r.json.problems, []);
  assert.deepEqual(r.json.pre_run.worst, { calls: 40, input_tokens: 57668, output_tokens: 360000, usd: 3.503797 });
  assert.equal(r.netlog, "");
  assert.doesNotMatch(r.all, /FAKE-HR-RD-TEST-ONLY/);
});

// Each case: one change from valid(); the exact problems the gate must name. setup/teardown change the clone itself.
const today = () => utcDay(Date.now());
const yesterday = () => utcDay(Date.now() - 86400000);
const CASES = [
  ["HR-RD-1", "approval.run_day is not today (yesterday's yes, given yesterday)",
    (s) => { s.approval = { ...s.approval, run_day: yesterday(), approved_at: `${yesterday()}T09:00:00.000Z` }; },
    [/^approval run_day \d{4}-\d{2}-\d{2} is not today \(\d{4}-\d{2}-\d{2} UTC\)/]],
  ["HR-RD-2", "approval.approved_at is in the future (later today)",
    (s) => { s.approval = { ...s.approval, approved_at: `${today()}T23:59:59.999Z` }; },
    [/^approval\.approved_at is after now$/]],
  ["HR-RD-3", "approval.plan_sha256 does not match the run config (the config changed after the yes)",
    (s) => { s.approval = { ...s.approval, plan_sha256: runConfigSha256({ ...s.config, pairing_seed: "changed after the yes" }) }; },
    [/plan_sha256 mismatch/]],
  ["HR-RD-4", "an uncommitted change to a tracked file under the harness",
    null, [/^uncommitted changes under the harness/],
    () => appendFileSync(join(WT, HARNESS, "HANDOVER-0.3-FORMAT.md"), "\n"),
    () => git(WT, "checkout", "--", `${HARNESS}/HANDOVER-0.3-FORMAT.md`)],
  ["HR-RD-5", "checked-out HEAD is not the harness commit (the run config pins HEAD~1)",
    (s) => { s.config = { ...s.config, harness_commit: PARENT }; s.approval = { ...s.approval, plan_sha256: runConfigSha256(s.config) }; },
    [/^checked-out HEAD [0-9a-f]{40} is not the run config's harness_commit [0-9a-f]{40}$/]],
  ["HR-RD-6", "approval.max_usd (4.99, repeated on the command line) is not ceilings.usd (5)",
    (s) => { s.approval = { ...s.approval, max_usd: 4.99 }; },
    [/^approval\.max_usd 4\.99 must equal the run config's ceilings\.usd 5$/]],
  ["HR-RD-7", "DEEPSEEK_API_KEY missing",
    (s) => { const { DEEPSEEK_API_KEY, ...rest } = s.env; s.env = rest; },
    [/^DEEPSEEK_API_KEY is not set$/]],
  ["HR-RD-7b", "GEMINI_API_KEY present but blank",
    (s) => { s.env = { ...s.env, GEMINI_API_KEY: "   " }; },
    [/^GEMINI_API_KEY is not set$/]],
  ["HR-RD-8", "the approval file saved inside the harness folder (an untracked file there makes the tree dirty)",
    null, [/^uncommitted changes under the harness/],
    () => writeFileSync(join(WT, HARNESS, "approval.json"), "{}\n"),
    () => unlinkSync(join(WT, HARNESS, "approval.json"))],
  ["HR-RD-9", "the usage line's command as written: both keys set, but register-mem-blob.mjs deletes them (no MEM_BLOB_KEEP_ENV=1)",
    (s) => { const { MEM_BLOB_KEEP_ENV, ...rest } = s.env; s.env = rest; },
    [/^GEMINI_API_KEY is not set$/, /^DEEPSEEK_API_KEY is not set$/]],
  ["HR-RD-10", "approval.max_usd copied from the template as a string (\"5.00\")",
    (s) => { s.approval = { ...s.approval, max_usd: "5.00" }; s.flagUsd = "5.00"; },
    [/^approval lacks a USD cap$/, /^--max-usd must repeat the approved cap$/, /^approval\.max_usd 5\.00 must equal the run config's ceilings\.usd 5$/]],
];

for (const [id, what, change, expect, setup, teardown] of CASES) {
  test(`[${id}] ${what}: run-live.mjs prints LIVE_NOT_AUTHORIZED, exits 3, no network attempt, no --out`, () => {
    const s = valid();
    if (change) change(s);
    if (setup) setup();
    try { assertRefused(runCli(s), expect); }
    finally { if (teardown) teardown(); }
    assert.equal(git(WT, "status", "--porcelain", "--", HARNESS), "", "the clone is clean again after the case");
  });
}
