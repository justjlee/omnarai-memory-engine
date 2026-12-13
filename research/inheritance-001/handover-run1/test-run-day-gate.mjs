// Hand-over Run 1: run-day gate rehearsal, HR-RD-0..HR-RD-14. $0: NO real key, NO network, NO live run.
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
import { createHash } from "node:crypto";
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
  ["HR-RD-11", "the registration was already used: status \"run-started\" after a first live run (Buffy round 27 BLOCKING A; RUN-DAY 3.5)",
    (s) => { s.registration = { ...s.registration, status: "run-started", started_at: `${today()}T00:00:01.000Z` }; },
    [/^preregistration is not registered with a pushed commit sha$/]],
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

// ---- RUN-DAY.md as written (revision 2, Buffy round 27 12A): the commands and expectations in the file itself. ----
const RUN_DAY = () => readFileSync(join(HERE, "RUN-DAY.md"), "utf8");
// The indented command block that follows a numbered step ("3.1.", "3.3."), joined across "\" line ends.
function stepCommand(md, step) {
  const at = md.indexOf(`\n${step} `);
  if (at < 0) return null;
  const next = md.slice(at + 1).search(/\n\d\.\d+\. /);
  const body = next < 0 ? md.slice(at + 1) : md.slice(at + 1, at + 1 + next);
  const lines = body.split("\n").filter((l) => /^ {4,}\S/.test(l));
  return lines.length ? lines.map((l) => l.trim()).join(" ").replace(/\\ /g, " ") : null;
}

test("[HR-RD-12] RUN-DAY 3.1 and 3.3 as written carry the five flags the gate requires; 3.3's command, run as written, says may_run true (Buffy BLOCKING B)", () => {
  const md = RUN_DAY();
  for (const step of ["3.1.", "3.3."]) {
    const cmd = stepCommand(md, step);
    assert.ok(cmd, `RUN-DAY ${step} shows a command`);
    for (const f of ["--live", "--yes", "--experiment is1-handover-run1", "--max-usd 5", "--max-calls 40", "--check"]) assert.ok(cmd.includes(f), `RUN-DAY ${step} lacks ${f}: ${cmd}`);
  }
  // Run 3.3's own argument list (the study id swapped for the test-only one, $LIVE for a case folder).
  const s = valid();
  const dir = mkdtempSync(join(T, "rd12-"));
  for (const k of ["config", "approval", "registration"]) writeFileSync(join(dir, `${k}.json`), JSON.stringify(s[k], null, 2) + "\n");
  const words = stepCommand(md, "3.3.").replace(/\$LIVE\/run-config\.json/g, join(dir, "config.json")).replace(/\$LIVE\/approval\.json/g, join(dir, "approval.json"))
    .replace(/\$LIVE\/registration\.json/g, join(dir, "registration.json")).replace(/is1-handover-run1/g, STUDY).split(/\s+/);
  assert.equal(words[0], "node");
  const argv = words.slice(1);
  argv.splice(argv.indexOf("--import") + 2, 0, "--import", pathToFileURL(GUARD).href);
  const netlog = join(dir, "net.log");
  const r = spawnSync(process.execPath, argv, { cwd: WT, env: { PATH: process.env.PATH, HOME: process.env.HOME, ...s.env, HR_RD_NET_LOG: netlog }, encoding: "utf8", timeout: 60000 });
  const all = `${r.stdout}\n${r.stderr}`;
  const j = JSON.parse(all.match(/^\{[\s\S]*\}\s*$/m)[0]);
  assert.equal(r.status, 0, all.slice(0, 800));
  assert.equal(j.may_run, true, JSON.stringify(j.problems));
  assert.deepEqual(j.problems, []);
  assert.equal(existsSync(netlog) ? readFileSync(netlog, "utf8") : "", "");
});

test("[HR-RD-13] RUN-DAY 1.7 names exactly the SHA256SUMS lines that fail at HARNESS_COMMIT (Buffy BLOCKING C)", () => {
  const md = RUN_DAY();
  const hc = md.match(/^ *HC=([0-9a-f]{40})/m)[1];
  const sums = git(ROOT, "show", `${hc}:${HARNESS}/SHA256SUMS`).split("\n").filter(Boolean).map((l) => l.trim().split(/\s+\*?/));
  const failing = sums.filter(([want, file]) => {
    const got = createHash("sha256").update(execFileSync("git", ["show", `${hc}:${HARNESS}/${file}`], { cwd: ROOT })).digest("hex");
    return got !== want;
  }).map(([, file]) => file).sort();
  const row = md.split("\n").find((l) => l.startsWith("| 1.7 |"));
  assert.ok(row, "RUN-DAY has a 1.7 row");
  const must = row.split("|")[4];
  const named = [...must.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((f) => sums.some(([, file]) => file === f)).sort();
  assert.deepEqual(named, failing, `1.7 must name exactly the stale lines at ${hc.slice(0, 7)}: ${failing.join(", ")}`);
  if (failing.length) assert.match(must, new RegExp(`exactly ${["zero", "one", "two", "three", "four", "five", "six"][failing.length]} FAILED`));
});

// ---- Kimi round 28 BLOCKING D: a $0 pre-call refusal must not use up the registration (RUN-DAY 3.5 + §5 GATE REFUSED). ----
// What RUN-DAY 3.5, as written, tells the operator to do after 4.2 ends with `code`: mark "run-started" or not.
function step35Marks(md, code) {
  const at = md.indexOf("\n3.5. ");
  const end = md.indexOf("\n## 4.", at);
  const body = md.slice(at, end).replace(/\s+/g, " ");
  if (/whatever the ending/i.test(body)) return true;
  const except = body.match(/EXCEPT the \$0 pre-call ones \(([^)]*)\)/);
  return !(except && except[1].includes(code));
}

test("[HR-RD-14] a $0 pre-call refusal (LIVE_NOT_AUTHORIZED) followed by RUN-DAY 3.5 as written leaves the registration usable: the fixed re-check says may_run true (Kimi BLOCKING D)", () => {
  const md = RUN_DAY();
  for (const code of ["LIVE_NOT_AUTHORIZED", "TASK_MANIFEST_MISMATCH", "INVALID_RUN_CONFIG", "PRE_RUN_NO_GO"])
    assert.equal(step35Marks(md, code), false, `RUN-DAY 3.5 marks the registration used after a $0 ${code}`);
  assert.match(md.slice(md.indexOf("\n3.5. "), md.indexOf("\n## 4.")).replace(/\s+/g, " "), /exit 2\)/, "3.5 also exempts the exit-2 usage error");
  // 4.2 refused at $0: the approval was saved with a typo (no USD cap).
  const s = valid();
  const good = s.approval;
  s.approval = { ...good, max_usd: "5.00" }; s.flagUsd = "5.00";
  const first = runCli(s);
  assertRefused(first, [/^approval lacks a USD cap$/, /^--max-usd must repeat the approved cap$/, /^approval\.max_usd 5\.00 must equal the run config's ceilings\.usd 5$/]);
  // 3.5 as written, for that ending.
  if (step35Marks(md, first.json.code)) s.registration = { ...s.registration, status: "run-started", started_at: `${today()}T00:00:01.000Z` };
  // §5 GATE REFUSED: fix only what the refusal names, repeat 3.3 the same UTC day under the same registration.
  s.approval = good; delete s.flagUsd;
  const again = runCli(s, { check: true });
  assert.equal(again.status, 0, again.all.slice(0, 800));
  assert.equal(again.json.may_run, true, JSON.stringify(again.json.problems));
  assert.deepEqual(again.json.problems, []);
  assert.equal(again.netlog, "", "nothing tried to reach a network");
});
