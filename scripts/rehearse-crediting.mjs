#!/usr/bin/env node
// TEST-ONLY rehearsal of the Open Work crediting path on a LOCAL in-memory engine (2026-12-12; Claude Code, Anthropic,
// Claude Opus 5.5; curator-prompted; initiated by xz). $0: no key, no model call, no network after the snapshot, and
// nothing can reach production: every curator-tool command runs under scripts/lib/register-mem-blob.mjs (the in-memory
// stand-in for @vercel/blob, which also deletes every token from the environment), with scripts/lib/mem-blob-state.mjs
// carrying the in-memory store from one command to the next through a LOCAL file. No .env file is read; --env-file is
// refused by this script.
//
//   node scripts/rehearse-crediting.mjs [--work <empty dir>] [--report <file.md>]
//
// What it does, with the operator's own commands (scripts/open-work-curator.mjs, correction-relay-live.mjs at
// p6-runner-base 405d74e, receipt-live.mjs at duet/handover-run1-live c1f8799):
//   seed  The two problems at their LIVE revisions (Problem 6 r3, hand-over r4), rebuilt from the public read API
//         snapshot research/open-work/rehearsals/live-seed-2026-12-12.json plus each revision's completion block
//         (scripts/fixtures/run-crediting/*), and checked: the rebuilt record's content_sha256 must equal the live one.
//         The live run claims (P6 OMN-WE-1797083219815-2edecb79, hand-over OMN-WE-1797083224442-7983e952) are seeded
//         at their live ids on their live footprints (byte-identical, integrity checked), so every command below is the
//         one an operator types on the day.
//   P6    Milestone 3 (answered_by_run, correction-relay-001): pass (the runner's dry run), fail (a dry run halted by h3),
//         error (a summary edited to an unregistered stop), and a started run with no summary (killed mid-run).
//   HO    Milestone 1 (claim -> accepting review -> curator act) and milestone 2 (is1-data-only): the fake-network run,
//         receipt-live.mjs on it, TEST-ONLY receipts on Run 1's own claim with and without call-log.json/raw-run.json
//         beside them, and a synthetic live-shaped run through receipt-live.mjs and record-receipt.
// Each scenario starts from the same seeded store. Every step states what is expected and whether it happened.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync, copyFileSync, readdirSync, rmSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEED_FILE = path.join(ROOT, "research/open-work/rehearsals/live-seed-2026-12-12.json");
const P6 = "OMN-WORK-1796741280284-96c523a1", HO = "OMN-WORK-1795552340807-e0ede0c4";
const P6_CLAIM = "OMN-WE-1797083219815-2edecb79", HO_RUN_CLAIM = "OMN-WE-1797083224442-7983e952";
const HO_M1_FP = "OMN-FP-1797089785191-bf0e5e45";
const P6_COMMIT = "405d74ee99f81f6d6fb293f319ca1ba94d6f1c3a", HO_COMMIT = "c1f8799";
const HARNESS_COMMIT = "26846544a87224031ffb1c82efad0ef5994e6b08";
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const argv = process.argv.slice(2);
const opt = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

// ── Internal modes: each runs in a child under register-mem-blob.mjs (+ mem-blob-state.mjs for the store) ──────────
if (argv[0] === "--internal") {
  await internal(argv[1], argv.slice(2));
  process.exit(0);
}

async function internal(mode, rest) {
  const W = await import("../api/_work.js");
  if (mode === "seed") {
    if (!globalThis.__MEM_BLOB__) throw new Error("seed runs only on the in-memory store");
    const S = await import("../api/_work-store.js");
    const F = await import("../api/_footprints.js");
    const seed = JSON.parse(readFileSync(SEED_FILE, "utf8"));
    const store = S.getDefaultWorkStore();
    for (const { problem: live, completion_fixture } of seed.problems) {
      const { content_sha256, ...p } = live;
      const completion = JSON.parse(readFileSync(path.join(ROOT, completion_fixture), "utf8")).completion;
      const rec = W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: p.id, revision: p.revision, supersedes_revision: p.revision - 1, title: p.title, objective: p.objective,
        ...(p.why_it_matters ? { why_it_matters: p.why_it_matters } : {}), ...(p.success_contract ? { success_contract: p.success_contract } : {}), completion,
        acceptance_criteria: p.acceptance_criteria, exclusions: p.exclusions, open_questions: p.open_questions, known_failures: p.known_failures, evidence_refs: p.evidence_refs,
        registered_by: { kind: "curator", id: "xz" }, registered_at: p.registered_at });
      if (rec.integrity.content_sha256 !== content_sha256) throw new Error(`${p.id} r${p.revision}: rebuilt ${rec.integrity.content_sha256}, live ${content_sha256}: not a faithful seed`);
      const errs = W.validateProblem(rec);
      if (errs.length) throw new Error(`${p.id}: ${errs.join("; ")}`);
      await store.putOnce(`${S.PROBLEMS_PREFIX}${p.id}/r${p.revision}.json`, rec);
      await S.moderateWorkRecord({ record: `${p.id}@r${p.revision}`, action: "admit", curator: "xz", note: "rehearsal seed" });
      console.log(`seeded ${p.id} r${p.revision} content_sha256 ${content_sha256} (= live)`);
    }
    const fps = F.getDefaultStore();
    for (const served of seed.footprints) {
      const body = { ...served, moderation: { state: "pending", public: false } };
      if (!F.verifyIntegrity(body)) throw new Error(`${served.id}: integrity check failed`);
      await fps.putEvent(body);
      await F.appendReview({ footprint_id: body.id, action: "admit", reviewer: { kind: "curator", id: "xz" }, origin_disclosure: "curator-prompted" }, fps);
      console.log(`seeded footprint ${body.id} sha256 ${body.integrity.content_sha256} (integrity ok, admitted)`);
    }
    for (const c of seed.run_claims) {
      const ev = W.seal({ schema: W.WORK_EVENT_SCHEMA, id: c.claim_event_id, problem_id: c.problem_id, problem_revision: c.problem_revision, kind: "advance_claimed", occurred_at: c.claimed_at, recorded_by: { kind: "curator", id: "xz" }, source: { footprint_id: c.footprint_id, content_sha256: c.content_sha256 } });
      const errs = W.validateEvent(ev);
      if (errs.length) throw new Error(`${c.claim_event_id}: ${errs.join("; ")}`);
      await store.putOnce(`${S.EVENTS_PREFIX}${c.problem_id}/${ev.id}.json`, ev);
      await S.moderateWorkRecord({ record: ev.id, action: "admit", curator: "xz", note: "rehearsal seed: live run claim at its live id" });
      console.log(`seeded run claim ${c.claim_event_id} on ${c.problem_id} r${c.problem_revision} (footprint ${c.footprint_id})`);
    }
    return;
  }
  if (mode === "projection") {
    const S = await import("../api/_work-store.js");
    const [id] = rest;
    const pub = await S.loadPublicWork();
    const problem = pub.problems.find((p) => p.id === id);
    const pk = W.deriveWorkPacket({ problem, events: pub.events.filter((e) => e.problem_id === id), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
    console.log(JSON.stringify({
      problem: `${id} r${problem.revision}`, status: pk.status, rung: pk.progress_rung,
      milestones: pk.milestones.map((m, i) => `M${i + 1}:${m.met ? "MET" : "open"}`).join(" "),
      claims: pk.claims.map((c) => `${c.claim_event_id.slice(-8)}=${c.state}${c.tests.length ? `[tests:${c.tests.map((t) => t.result).join(",")}]` : ""}${c.reviews.length ? `[reviews:${c.reviews.length}]` : ""}`).join(" "),
      last_event: pk.history.length ? (({ kind, effect, reason }) => ({ kind, effect, ...(reason ? { reason } : {}) }))(pk.history.at(-1)) : null,
      verifiers: pub.verifiers.map((v) => v.id),
    }));
    return;
  }
  if (mode === "p6-halt" || mode === "p6-crash") {
    const [tree, out] = rest;
    const live = await import(path.join(tree, "scripts/correction-relay-live.mjs"));
    if (mode === "p6-halt") {
      // A transport outage from the 41st call on: 20 relays finish, then R_HALT relays in a row exhaust their retries (h3).
      const r = await live.dryRun({ outDir: out, behave: ({ n }) => (n > 40 ? { kind: "status", status: 503 } : null) });
      console.log(`DRY RUN halted: run_stop ${r.summary.run_stop}; ends ${JSON.stringify(r.summary.ends)}; ${r.summary.calls} calls; outputs in ${out}`);
    } else {
      // Killed on its 11th call (as P6-RUN-17): journal/ holds the finished relays, there is no summary.json.
      let n = 0;
      await live.dryRun({ outDir: out, wrapCaller: (c) => ({ ...c, call: async (a) => { if (++n === 11) process.kill(process.pid, "SIGKILL"); return c.call(a); } }) });
    }
    return;
  }
  if (mode === "ho-runs") {
    // Hand-over Run 1 on the FAKE network with the harness and verifier at c1f8799 (run-fake.mjs's own pieces).
    const [tree, subjectFile, out] = rest;
    const D = path.join(tree, "research/inheritance-001/handover-run1");
    const RF = await import(path.join(D, "run-fake.mjs"));
    const { buildArms } = await import(path.join(D, "prompts.mjs"));
    const { manifestForVerifier, buildRawRun } = await import(path.join(D, "harness.mjs"));
    const V = await import(path.join(tree, "scripts/inheritance-001/lib/open-work-verifier.mjs"));
    const { canonicalJSON } = await import("../api/_footprints.js");
    const reg = JSON.parse(readFileSync(path.join(D, "run1-curator-inputs.json"), "utf8"));
    const subject = JSON.parse(readFileSync(subjectFile, "utf8"));
    const { manifest, sealedIndex } = manifestForVerifier(buildArms());
    const put = (dir, f, text) => { mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, f), text); };
    // TEST-ONLY receipts on Run 1's OWN claim (subject from claim-subject), from the real verifier in dry-run mode. The
    // curator inputs are run-fake.mjs's placeholders with the four registered outcome rules (DL-0100) and, for the fail
    // case, gemini's locked baseline at 10/10 so the treatment cannot beat it (one family passing = fail).
    const testOnly = async (name, { scenario, gemini = null, registeredId = true, pasteLive = false }) => {
      const r = await RF.runScenario(scenario, { harnessCommit: HARNESS_COMMIT });
      const log = structuredClone(r.log);
      if (registeredId) log.config.run_id = reg.run_pin.run_id; // the registered run id, as on Run 1's day
      const rawBytes = registeredId ? buildRawRun(log).rawRunBytes : r.built.rawRunBytes;
      const inputs = RF.dryRunCuratorInputs({ manifest, harnessCommit: HARNESS_COMMIT, runId: log.config.run_id });
      for (const k of ["outcome_baseline_pass_control_not_beaten", "outcome_partial_family_pass", "outcome_instrument_fault", "outcome_api_errors_decisive"]) inputs[k] = reg[k];
      if (gemini != null) inputs.locked_baselines["gemini-4-carbon"].verified = gemini;
      const ev = V.verifyAndBuildStageAReceipt({ rawRunBytes: rawBytes, sealedIndex, curatorInputs: inputs, dryRun: true,
        receiptMeta: { receiptId: V.mintReceiptId(Date.parse(RF.FAKE_TIMES.executed), Buffer.from(sha256(name).slice(0, 8), "hex")), claimEventId: subject.claim_event_id, footprintId: subject.footprint_id, contentSha256: subject.content_sha256, executedAt: RF.FAKE_TIMES.executed, runId: log.config.run_id, cost: { usd: 0 }, formatName: "Handover/0.3" } });
      if (pasteLive) log.live = { version: "pasted", plan_sha256: "1".repeat(64), approval_sha256: "2".repeat(64), run_day: String(log.run_started_at).slice(0, 10), approved_by: "xz", registration_commit: "3".repeat(40) };
      const dir = path.join(out, name);
      put(dir, "receipt.json", canonicalJSON(ev.receipt) + "\n");
      put(dir, "raw-run.json", Buffer.from(rawBytes).toString("utf8"));
      put(dir, "call-log.json", canonicalJSON(log) + "\n");
      console.log(`${name}: TEST-ONLY receipt ${ev.receipt.id} result ${ev.receipt.result} on ${ev.receipt.subject.claim_event_id} (scenario ${scenario}, run ${log.config.run_id}${pasteLive ? ", live block pasted on the fake log" : ""}); call-log.json + raw-run.json beside it`);
    };
    await testOnly("fake-id-pass", { scenario: "E2E-1", registeredId: false });
    await testOnly("pass", { scenario: "E2E-1" });
    await testOnly("fail", { scenario: "E2E-1", gemini: 10 });
    await testOnly("inconclusive", { scenario: "FC-IF1" });
    await testOnly("pass-pasted-live", { scenario: "E2E-1", pasteLive: true });
    // SYNTHETIC live-shaped run: the fake network's replies under the REGISTERED run id, response ids rewritten and a
    // live block added (what runLive returns), raw-run.json from that log by the harness. Written twice: exactly as
    // run-live.mjs writes a run (call-log.json = canonicalJSON(log), sorted keys; raw-run.json = buildRawRun(log) of the
    // in-memory log), and with the log's own key order (JSON.stringify, as test-receipt-live.mjs RL3 passes it).
    {
      const r = await RF.runScenario("E2E-1", { harnessCommit: HARNESS_COMMIT });
      const log = structuredClone(r.log);
      log.config.run_id = reg.run_pin.run_id;
      log.config.study_id = "is1-handover-run1"; // as test-receipt-live.mjs RL3 (the fake config's study id is a fixture marker)
      log.calls.forEach((c, i) => { if (c?.response?.json?.id === "fake") c.response.json.id = `rehearsal-synthetic-${i}`; });
      log.live = { version: "rehearsal-synthetic", plan_sha256: "1".repeat(64), approval_sha256: "2".repeat(64), run_day: String(log.run_started_at).slice(0, 10), approved_by: "xz", registration_commit: "3".repeat(40) };
      const raw = buildRawRun(log);
      for (const [name, text] of [["synthetic-as-run-live-writes", canonicalJSON(log) + "\n"], ["synthetic-insertion-order", JSON.stringify(log)]]) {
        const dir = path.join(out, name);
        put(dir, "call-log.json", text);
        put(dir, "raw-run.json", Buffer.from(raw.rawRunBytes).toString("utf8"));
        const back = Buffer.from(buildRawRun(JSON.parse(text)).rawRunBytes);
        console.log(`${name}: call-log.json + raw-run.json (run ${log.config.run_id}, raw ${raw.raw_run_sha256.slice(0, 12)}…); the log read back rebuilds raw-run.json byte for byte: ${Buffer.compare(back, Buffer.from(raw.rawRunBytes)) === 0}`);
      }
    }
    return;
  }
  throw new Error(`unknown internal mode ${mode}`);
}

// ── Orchestrator ───────────────────────────────────────────────────────────────────────────────────────────
for (const k of ["BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"]) if (process.env[k] && !/mem|local/.test(process.env[k])) throw new Error(`${k} is set in this shell: refusing (the rehearsal never runs near a real store)`);
const WORK = path.resolve(opt("--work") || mkdtempSync(path.join(tmpdir(), "crediting-rehearsal-")));
mkdirSync(WORK, { recursive: true });
if (readdirSync(WORK).length) throw new Error(`--work ${WORK} is not empty`);
const REPORT = opt("--report");
const STATE = path.join(WORK, "state.json");
const MEMI = ["--import", "./scripts/lib/register-mem-blob.mjs"];
const env = { ...process.env, MEM_BLOB_STATE: STATE };
for (const k of Object.keys(env)) if (/API_KEY|BLOB_READ_WRITE_TOKEN|OPERATOR_/.test(k)) delete env[k];
const rel = (s) => String(s).split(WORK).join("$W").split(ROOT + "/").join("");

const steps = [];
let section = "";
function run(args, { cwd = ROOT, mem = true, show = null } = {}) {
  if (args.includes("--env-file")) throw new Error("--env-file is refused in a rehearsal");
  // mem: true = the shared in-memory store (state file); "bare" = in-memory, hermetic, no shared state; false = plain node.
  const full = [...(mem === true ? [...MEMI, "--import", "./scripts/lib/mem-blob-state.mjs"] : mem === "bare" ? MEMI : []), ...args];
  const r = spawnSync(process.execPath, full, { cwd, env, encoding: "utf8", maxBuffer: 64 << 20 });
  const out = `${r.stdout || ""}${r.stderr || ""}`.trim();
  const display = show || `${mem === true ? "$MEM " : mem === "bare" ? "node --import ./scripts/lib/register-mem-blob.mjs " : "node "}${args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(" ")}`;
  return { status: r.status, signal: r.signal, out, display: rel(display), where: cwd === ROOT ? "main" : rel(cwd) };
}
function projection(id) {
  const r = run(["scripts/rehearse-crediting.mjs", "--internal", "projection", id]);
  if (r.status !== 0) throw new Error(`projection failed: ${r.out}`);
  return JSON.parse(r.out.split("\n").at(-1));
}
const trim = (s, n = 900) => { const t = rel(s); return t.length > n ? `${t.slice(0, n)} …[${t.length - n} more chars]` : t; };
function step(title, args, { expect, opts = {}, before = null, after = null, note = null } = {}) {
  const pb = before ? projection(before) : null;
  const r = run(args, opts);
  const pa = after ? projection(after) : null;
  const verdict = expect(r, pa, pb);
  const ok = verdict === true || (verdict && verdict.ok);
  const rec = { section, n: steps.length + 1, title, command: r.display, where: r.where, exit: r.signal ? `signal ${r.signal}` : r.status, output: trim(r.out), before: pb, after: pa, pass: Boolean(ok), why: typeof verdict === "object" ? verdict.why : null, note };
  steps.push(rec);
  console.log(`${ok ? "PASS" : "FAIL"}  [${section}] ${rec.n}. ${title}  (exit ${rec.exit})`);
  return { ...r, pa, pb };
}
const exitIs = (code, re) => (r) => r.status === code && (!re || re.test(r.out));
const snap = (name) => copyFileSync(STATE, path.join(WORK, `${name}.state.json`));
const restore = (name) => copyFileSync(path.join(WORK, `${name}.state.json`), STATE);

// Trees at the pinned commits (same clone; node_modules shared through a git-ignored symlink).
function tree(name, commit) {
  const dir = path.join(WORK, name);
  const g = spawnSync("git", ["worktree", "add", "--detach", dir, commit], { cwd: ROOT, encoding: "utf8" });
  if (g.status !== 0) throw new Error(`git worktree add ${commit}: ${g.stderr}`);
  spawnSync("ln", ["-s", path.join(ROOT, "node_modules"), path.join(dir, "node_modules")]);
  return dir;
}
const P6T = tree("p6-tree", P6_COMMIT), HOT = tree("ho-tree", HO_COMMIT);
const P6_ASSIGNMENT = path.join(P6T, "research/open-work/correction-relay/registration-r21/assignment.json");

try {
  // ── Seed ───────────────────────────────────────────────────────────────────────────────────────────────
  section = "seed";
  step("Seed both problems at their live revisions, the live footprints and the two live run claims (in memory)", ["scripts/rehearse-crediting.mjs", "--internal", "seed"],
    { expect: exitIs(0, /seeded OMN-WORK-1796741280284-96c523a1 r3 content_sha256 277ff582[0-9a-f]+ \(= live\)[\s\S]*seeded OMN-WORK-1795552340807-e0ede0c4 r4 content_sha256 e939c871[0-9a-f]+ \(= live\)/), after: P6 });
  step("list (the curator tool's own view of the local engine)", ["scripts/open-work-curator.mjs", "list"], { expect: (r) => r.status === 0 && /96c523a1  open/.test(r.out) && /e0ede0c4  open/.test(r.out) });
  step("register-verifier correction-relay-001 (dry run: prints the record)", ["scripts/open-work-curator.mjs", "register-verifier", "correction-relay-001"], { expect: exitIs(0, /DRY RUN[\s\S]*correction-relay-001/) });
  step("register-verifier correction-relay-001 --yes", ["scripts/open-work-curator.mjs", "register-verifier", "correction-relay-001", "--yes"], { expect: exitIs(0, /registered and admitted verifier:correction-relay-001/) });
  step("register-verifier is1-data-only --yes", ["scripts/open-work-curator.mjs", "register-verifier", "is1-data-only", "--yes"], { expect: exitIs(0, /registered and admitted verifier:is1-data-only/), after: HO });
  snap("base");

  // ── Problem 6, milestone 3 ───────────────────────────────────────────────────────────────────────────────
  section = "P6 pass";
  const subj = step("claim-subject on Problem 6's live run claim", ["scripts/open-work-curator.mjs", "claim-subject", P6, P6_CLAIM],
    { expect: (r) => r.status === 0 && JSON.parse(r.out).content_sha256 === "b477be3aa10866ca29f5ca661f7986d5b9a55e10bdd87daba0928a804aa1d110" });
  writeFileSync(path.join(WORK, "p6-subject.json"), subj.out + "\n");
  const P6PASS = path.join(WORK, "p6-pass");
  step("runner dry run at p6-runner-base 405d74e ($0, fake network, TEST-ONLY set)", ["scripts/correction-relay-live.mjs", "dry-run", "--out", P6PASS], { opts: { cwd: P6T, mem: false }, expect: exitIs(0, /DRY RUN \(\$0[\s\S]*run stop none/) });
  step("p6-receipt with the documented defaults, from main (no --assignment)", ["scripts/open-work-curator.mjs", "p6-receipt", P6, P6_CLAIM, P6PASS],
    { expect: (r) => ({ ok: r.status === 1 && /ENOENT[\s\S]*registration-r21\/assignment\.json/.test(r.out), why: "the default assignment path is not on main (NOTE N1)" }) });
  step("p6-receipt --assignment <405d74e's assignment.json>, no --allow-test-only", ["scripts/open-work-curator.mjs", "p6-receipt", P6, P6_CLAIM, P6PASS, "--assignment", P6_ASSIGNMENT],
    { expect: exitIs(1, /TEST_ONLY/) });
  step("p6-receipt … --allow-test-only (rehearsal)", ["scripts/open-work-curator.mjs", "p6-receipt", P6, P6_CLAIM, P6PASS, "--assignment", P6_ASSIGNMENT, "--allow-test-only"],
    { expect: exitIs(0, /^pass receipt OMN-VR-[\s\S]*\[TEST-ONLY, not study evidence\][\s\S]*Relays run 24\/24/) });
  const R1 = path.join(P6PASS, "work-receipt.json");
  step("record-receipt without --allow-test-only", ["scripts/open-work-curator.mjs", "record-receipt", P6, P6_CLAIM, R1], { expect: exitIs(1, /TEST_ONLY/) });
  step("record-receipt --allow-test-only (dry run of the write)", ["scripts/open-work-curator.mjs", "record-receipt", P6, P6_CLAIM, R1, "--allow-test-only"], { expect: exitIs(0, /DRY RUN[\s\S]*record a pass receipt on OMN-WE-1797083219815-2edecb79 as advance_tested/) });
  step("record-receipt --allow-test-only --yes", ["scripts/open-work-curator.mjs", "record-receipt", P6, P6_CLAIM, R1, "--allow-test-only", "--yes"],
    { before: P6, after: P6, expect: (r, a, b) => r.status === 0 && /recorded pass receipt/.test(r.out) && /M3:open/.test(b.milestones) && /M3:MET/.test(a.milestones) && /2edecb79=tested/.test(a.claims) });

  section = "P6 fail (h3)";
  restore("base");
  const P6HALT = path.join(WORK, "p6-halt");
  step("runner dry run halted by h3 (fake 503s from call 41; dryRun() at 405d74e, as P6-RUN-5)", ["scripts/rehearse-crediting.mjs", "--internal", "p6-halt", P6T, P6HALT], { opts: { mem: "bare" }, expect: exitIs(0, /run_stop h3/) });
  step("p6-receipt … --allow-test-only on the halted run", ["scripts/open-work-curator.mjs", "p6-receipt", P6, P6_CLAIM, P6HALT, "--assignment", P6_ASSIGNMENT, "--allow-test-only"], { expect: exitIs(0, /^fail receipt[\s\S]*registered run rule h3/) });
  step("record-receipt --allow-test-only --yes (fail)", ["scripts/open-work-curator.mjs", "record-receipt", P6, P6_CLAIM, path.join(P6HALT, "work-receipt.json"), "--allow-test-only", "--yes"],
    { before: P6, after: P6, expect: (r, a) => r.status === 0 && /as advance_refuted/.test(r.out) && /M3:MET/.test(a.milestones) && /2edecb79=refuted/.test(a.claims) });

  section = "P6 error";
  restore("base");
  const P6ERR = path.join(WORK, "p6-error");
  cpSync(P6PASS, P6ERR, { recursive: true });
  rmSync(path.join(P6ERR, "work-receipt.json"));
  {
    // Hand-edited (no runner path writes this): the last relay unrun under an unregistered stop "h9".
    const s = JSON.parse(readFileSync(path.join(P6ERR, "summary.json"), "utf8"));
    const rec = JSON.parse(readFileSync(path.join(P6ERR, "records.json"), "utf8"));
    rec.relays.pop();
    const recBytes = JSON.stringify(rec, null, 1) + "\n";
    writeFileSync(path.join(P6ERR, "records.json"), recBytes);
    s.run_stop = "h9"; s.relays[23].end = null; s.relays[23].cause = "unrun (h9)"; s.records_sha256 = sha256(recBytes);
    writeFileSync(path.join(P6ERR, "summary.json"), JSON.stringify(s, null, 1) + "\n");
  }
  step("p6-receipt … --allow-test-only on a summary edited to run_stop h9, 23/24 run", ["scripts/open-work-curator.mjs", "p6-receipt", P6, P6_CLAIM, P6ERR, "--assignment", P6_ASSIGNMENT, "--allow-test-only"], { expect: exitIs(0, /^error receipt[\s\S]*not a registered ending/) });
  step("record-receipt --allow-test-only --yes (error)", ["scripts/open-work-curator.mjs", "record-receipt", P6, P6_CLAIM, path.join(P6ERR, "work-receipt.json"), "--allow-test-only", "--yes"],
    { before: P6, after: P6, expect: (r, a) => r.status === 0 && /M3:open/.test(a.milestones) });

  section = "P6 started run (no summary)";
  restore("base");
  const P6CRASH = path.join(WORK, "p6-crash");
  step("runner dry run killed on its 11th call (dryRun() at 405d74e, as P6-RUN-17)", ["scripts/rehearse-crediting.mjs", "--internal", "p6-crash", P6T, P6CRASH], { opts: { mem: "bare" }, expect: (r) => r.signal === "SIGKILL" && existsSync(path.join(P6CRASH, "journal/records.jsonl")) && !existsSync(path.join(P6CRASH, "summary.json")) });
  const act = step("act <P6> 3: the curator's act for a started run (DL-0095/DL-0100)", ["scripts/open-work-curator.mjs", "act", P6, "3", "--note", "Rehearsal: the run started (ledger confirmed) and ended without a summary; DL-0095/DL-0100", "--evidence", "rehearsal journal"],
    { expect: (r) => ({ ok: r.status === 1 && /milestone-has-no-curator-act/.test(r.out), why: "the engine has no event that can hold this act (NOTE N3)" }) });
  const FAKE_ACT = "OMN-WE-1797099999999-0000abcd";
  step("p6-receipt --started-act <an act id that exists nowhere>, no --allow-test-only, on a DRY-RUN journal", ["scripts/open-work-curator.mjs", "p6-receipt", P6, P6_CLAIM, P6CRASH, "--started-act", FAKE_ACT],
    { expect: (r) => ({ ok: r.status === 0 && /^fail receipt/.test(r.out) && !/TEST-ONLY/.test(readFileSync(path.join(P6CRASH, "work-receipt.json"), "utf8")), why: "accepted: the act id is not looked up and the dry-run journal is not marked TEST-ONLY (NOTE N2)" }) });
  step("record-receipt WITHOUT --allow-test-only --yes (the dry-run journal's fail receipt)", ["scripts/open-work-curator.mjs", "record-receipt", P6, P6_CLAIM, path.join(P6CRASH, "work-receipt.json"), "--yes"],
    { before: P6, after: P6, expect: (r, a) => ({ ok: r.status === 0 && /M3:MET/.test(a.milestones), why: "recorded and credited as fail, with no TEST-ONLY flag (NOTE N2)" }) });

  // ── Hand-over, milestone 1 ──────────────────────────────────────────────────────────────────────────────
  section = "HO M1";
  restore("base");
  const seed = JSON.parse(readFileSync(SEED_FILE, "utf8"));
  step("bind the milestone-1 footprint as a claim (dry run)", ["scripts/open-work-curator.mjs", "bind", HO, HO_M1_FP, "claim"], { expect: exitIs(0, /DRY RUN/) });
  const bound = step("bind … claim --yes", ["scripts/open-work-curator.mjs", "bind", HO, HO_M1_FP, "claim", "--yes"], { before: HO, after: HO, expect: exitIs(0, /bound OMN-FP-1797089785191-bf0e5e45 → OMN-WORK-1795552340807-e0ede0c4 as claim \(event OMN-WE-/) });
  const M1CLAIM = /event (OMN-WE-\d{13}-[0-9a-f]{8})/.exec(bound.out)[1];
  const lr = seed.handover_m1_live.review;
  const reviewDraft = path.join(WORK, "ho-m1-review.draft.json");
  writeFileSync(reviewDraft, JSON.stringify({ problem_id: HO, claim_event_id: M1CLAIM, source_footprint_id: lr.source_footprint_id, review: { reviewer: lr.reviewer, decision: lr.decision, criteria_met: lr.criteria_met, limitations: lr.limitations, ...(lr.basis ? { basis: lr.basis } : {}) } }, null, 1));
  step("review <draft> (the live Vibe review of record, re-pointed at the local claim; dry run)", ["scripts/open-work-curator.mjs", "review", reviewDraft], { expect: exitIs(0, /CREDITS MILESTONE 1[\s\S]*DRY RUN/) });
  step("review <draft> --yes", ["scripts/open-work-curator.mjs", "review", reviewDraft, "--yes"], { before: HO, after: HO, expect: (r, a) => r.status === 0 && /M1:open/.test(a.milestones) });
  const la = seed.handover_m1_live.act;
  step("act <HO> 1 (dry run)", ["scripts/open-work-curator.mjs", "act", HO, "1", "--note", la.note, "--evidence", la.evidence], { expect: exitIs(0, /curator_act on OMN-WORK-1795552340807-e0ede0c4 r4: effect applied[\s\S]*DRY RUN/) });
  step("act <HO> 1 --yes", ["scripts/open-work-curator.mjs", "act", HO, "1", "--note", la.note, "--evidence", la.evidence, "--yes"], { before: HO, after: HO, expect: (r, a, b) => r.status === 0 && /M1:open/.test(b.milestones) && /M1:MET/.test(a.milestones) });
  snap("ho-m1");

  // ── Hand-over, milestone 2 ──────────────────────────────────────────────────────────────────────────────
  section = "HO M2 fake run";
  const hs = step("claim-subject on Run 1's own claim", ["scripts/open-work-curator.mjs", "claim-subject", HO, HO_RUN_CLAIM], { expect: (r) => r.status === 0 && JSON.parse(r.out).footprint_id === "OMN-FP-1797083202074-8778e62a" });
  const HSUBJ = path.join(WORK, "ho-subject.json");
  writeFileSync(HSUBJ, hs.out + "\n");
  const HOFAKE = path.join(WORK, "ho-fake");
  step("run-fake.mjs --scenario E2E-1 at c1f8799 (fake network, $0)", ["research/inheritance-001/handover-run1/run-fake.mjs", "--harness-commit", HARNESS_COMMIT, "--scenario", "E2E-1", "--out", HOFAKE],
    { opts: { cwd: HOT, mem: "bare" }, expect: (r) => r.status === 0 && existsSync(path.join(HOFAKE, "E2E-1/receipt.json")) });
  const FAKE1 = path.join(HOFAKE, "E2E-1");
  const LIVEDIR = path.join(WORK, "ho-fake-for-receipt-live");
  mkdirSync(LIVEDIR);
  for (const f of ["call-log.json", "raw-run.json"]) copyFileSync(path.join(FAKE1, f), path.join(LIVEDIR, f));
  step("receipt-live.mjs on the fake run (Run-1-day receipt step)", ["research/inheritance-001/handover-run1/receipt-live.mjs", "--run-dir", LIVEDIR, "--inputs", "research/inheritance-001/handover-run1/run1-curator-inputs.json", "--subject", HSUBJ, "--decided-at", "2026-12-12T17:42:31Z"],
    { opts: { cwd: HOT, mem: false }, expect: exitIs(1, /NOT_LIVE/) });
  step("record-receipt on the fake run's own receipt.json --allow-test-only", ["scripts/open-work-curator.mjs", "record-receipt", HO, HO_RUN_CLAIM, path.join(FAKE1, "receipt.json"), "--allow-test-only"],
    { expect: exitIs(1, /the receipt is about OMN-WE-1797040000000-0d0e0a0d, not OMN-WE-1797083224442-7983e952/) });
  const HORUNS = path.join(WORK, "ho-runs");
  step("TEST-ONLY receipts on Run 1's own claim from the real verifier (dry-run mode), with the fake call-log.json and raw-run.json beside each", ["scripts/rehearse-crediting.mjs", "--internal", "ho-runs", HOT, HSUBJ, HORUNS],
    { opts: { mem: "bare" }, expect: exitIs(0, /pass: TEST-ONLY receipt[\s\S]*result pass[\s\S]*fail: TEST-ONLY receipt[\s\S]*result fail[\s\S]*inconclusive: TEST-ONLY receipt[\s\S]*result inconclusive/) });
  const code = (out) => (/\b([A-Z][A-Z_]{4,})\b:/.exec(out) || [])[1] || "none";
  const refusedBeside = (name, title, want) => step(title, ["scripts/open-work-curator.mjs", "record-receipt", HO, HO_RUN_CLAIM, path.join(HORUNS, name, "receipt.json"), "--allow-test-only", "--yes"],
    { before: HO, after: HO, expect: (r, a) => ({ ok: r.status === 1 && code(r.out) === want && /M2:open/.test(a.milestones), why: `refused ${code(r.out)}; --allow-test-only does not lift the call-log binding` }) });
  step("record-receipt (TEST-ONLY pass on the registered run id, call log beside) without --allow-test-only", ["scripts/open-work-curator.mjs", "record-receipt", HO, HO_RUN_CLAIM, path.join(HORUNS, "pass", "receipt.json")], { expect: exitIs(1, /TEST_ONLY/) });
  refusedBeside("fake-id-pass", "record-receipt (TEST-ONLY pass, run-fake's own run id, its call-log.json + raw-run.json beside) --allow-test-only --yes", "WRONG_RUN");
  refusedBeside("pass", "record-receipt (TEST-ONLY pass, registered run id, fake call-log.json + raw-run.json beside) --allow-test-only --yes", "NOT_LIVE");
  refusedBeside("pass-pasted-live", "record-receipt (same, the fake call log with a live block pasted on) --allow-test-only --yes", "FAKE_TRANSPORT");
  for (const name of ["pass", "fail", "inconclusive"]) {
    restore("ho-m1");
    const only = path.join(WORK, `ho-receipt-only-${name}`);
    mkdirSync(only);
    copyFileSync(path.join(HORUNS, name, "receipt.json"), path.join(only, "receipt.json"));
    section = `HO M2 TEST-ONLY ${name}`;
    step(`record-receipt (TEST-ONLY ${name}, receipt alone: no call log beside) --allow-test-only --yes`, ["scripts/open-work-curator.mjs", "record-receipt", HO, HO_RUN_CLAIM, path.join(only, "receipt.json"), "--allow-test-only", "--yes"],
      { before: HO, after: HO, expect: (r, a) => r.status === 0 && (name === "inconclusive" ? /M2:open/.test(a.milestones) : /M2:MET/.test(a.milestones)) && (name !== "fail" || /7983e952=refuted/.test(a.claims)) && /M1:MET/.test(a.milestones) });
  }

  section = "HO M2 synthetic live-shaped run";
  restore("ho-m1");
  step("RUN-DAY.md 4.3's claim-subject as written (under register-mem-blob, no store state): what it reads", ["scripts/open-work-curator.mjs", "claim-subject", HO, HO_RUN_CLAIM],
    { opts: { mem: "bare" }, expect: (r) => ({ ok: r.status === 1 && /is not a public problem/.test(r.out), why: "the in-memory store is empty: on the day this command must read the real store (NOTE N6)" }) });
  const SYN1 = path.join(HORUNS, "synthetic-as-run-live-writes"), SYN2 = path.join(HORUNS, "synthetic-insertion-order");
  const rl = (dir) => ["research/inheritance-001/handover-run1/receipt-live.mjs", "--run-dir", dir, "--inputs", "research/inheritance-001/handover-run1/run1-curator-inputs.json", "--subject", HSUBJ, "--decided-at", "2026-12-12T11:00:00.000Z"]; // before the fake clock's run start (12:00), as RL3
  step("receipt-live.mjs on a SYNTHETIC live-shaped run written exactly as run-live.mjs writes one (call-log.json = canonicalJSON(log))", rl(SYN1),
    { opts: { cwd: HOT, mem: false }, expect: (r) => ({ ok: r.status === 0, why: r.status === 0 ? null : "BLOCKING B1: refused CALL_LOG_MISMATCH: canonicalJSON sorts prompts.user_text_sha256's keys, which buildRawRun uses as the task order, so the call log run-live.mjs writes never rebuilds the raw-run.json it writes" }) });
  step("receipt-live.mjs on the same run with the log's own key order (JSON.stringify, as RL3)", rl(SYN2),
    { opts: { cwd: HOT, mem: false }, expect: (r) => ({ ok: r.status === 0 && /^pass: receipt OMN-VR-\d{13}-[0-9a-f]{8} on OMN-WE-1797083224442-7983e952/.test(r.out), why: "accepted: synthetic replies under the registered run id with a live block are indistinguishable from a provider's (NOTE N5)" }) });
  if (existsSync(path.join(SYN2, "receipt.json"))) {
    step("record-receipt (that receipt; call-log.json + raw-run.json beside) WITHOUT --allow-test-only (dry run)", ["scripts/open-work-curator.mjs", "record-receipt", HO, HO_RUN_CLAIM, path.join(SYN2, "receipt.json")],
      { expect: exitIs(0, /call log bound: call-log\.json [0-9a-f]{64}, raw-run\.json [0-9a-f]{64}, run day 2026-12-12[\s\S]*DRY RUN/) });
    step("record-receipt … --yes", ["scripts/open-work-curator.mjs", "record-receipt", HO, HO_RUN_CLAIM, path.join(SYN2, "receipt.json"), "--yes"],
      { before: HO, after: HO, expect: (r, a, b) => r.status === 0 && /M2:open/.test(b.milestones) && /M1:MET M2:MET/.test(a.milestones) && /7983e952=tested/.test(a.claims) });
  }
} finally {
  for (const t of [P6T, HOT]) spawnSync("git", ["worktree", "remove", "--force", t], { cwd: ROOT });
}

const passed = steps.filter((s) => s.pass).length;
console.log(`\n${passed}/${steps.length} steps as expected. Work folder: ${WORK}`);
if (REPORT) {
  const L = [];
  L.push(`Generated by \`node scripts/rehearse-crediting.mjs\` at ${new Date().toISOString()} (main ${spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim()}). \`$MEM\` = \`MEM_BLOB_STATE=$W/state.json node --import ./scripts/lib/register-mem-blob.mjs --import ./scripts/lib/mem-blob-state.mjs\`; \`$W\` = the rehearsal's work folder. Run from the repository root unless "where" says otherwise (p6-tree = 405d74e, ho-tree = c1f8799). PASS means the step did what the rehearsal expected, which for a refusal means it refused.`, "");
  let cur = null;
  for (const s of steps) {
    if (s.section !== cur) { cur = s.section; L.push(`### ${cur}`, ""); }
    L.push(`**${s.n}. ${s.title}** — **${s.pass ? "PASS" : "FAIL"}**${s.why ? ` (${s.why})` : ""}`, "", "```", `${s.where === "main" ? "" : `(in ${s.where}) `}${s.command}`, `exit ${s.exit}`, s.output, "```");
    if (s.before) L.push(`before: \`${s.before.milestones}\` · claims \`${s.before.claims}\``);
    if (s.after) L.push(`after: \`${s.after.milestones}\` · claims \`${s.after.claims}\` · last event \`${JSON.stringify(s.after.last_event)}\``);
    L.push("");
  }
  L.push(`**${passed}/${steps.length} steps as expected.**`);
  writeFileSync(REPORT, L.join("\n") + "\n");
}
process.exitCode = passed === steps.length ? 0 : 1;
