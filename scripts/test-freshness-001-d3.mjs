// Hermetic tests for Freshness 001 Deviation D3 (scripts/lib/freshness-001-d3.mjs and its wiring). No network, no spend.
//   node --test scripts/test-freshness-001-d3.mjs
// Each test names the reviewer finding it pins. A fake provider drives the registered run code; nothing is billed.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as core from "./lib/freshness-001-core.mjs";
import { createRunner, loadQuestions, readJsonl, judgesFile } from "./lib/freshness-001-run.mjs";
import {
  D3_CODE_FILES, D3_MANIFEST, parseManifest, checkCodeFiles, studyDayGate, reservationEnv, checkStudyMarker, acquireLock,
  recordGate, checkGate, auditSlots, auditRun, elicitationKeys, consumerKeys, runDaysD3, describeExposure, servedIds, d3Markdown,
} from "./lib/freshness-001-d3.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const Q = loadQuestions(ROOT);
const QS = { F: Q.B, G: Q.A };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "fresh-d3-"));
const STUDY_NOW = () => new Date("2026-12-13T12:00:00Z");
const KEYS = { ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "o", GEMINI_API_KEY: "g", XAI_API_KEY: "x", DEEPSEEK_API_KEY: "d" };
// A tree copy holding everything the CLI loads, for spawning it on edited copies.
function treeCopy() {
  const t = tmp();
  for (const d of ["scripts", "docs/freshness-001", "docs/utility-v2"]) fs.cpSync(path.join(ROOT, d), path.join(t, d), { recursive: true });
  for (const f of D3_CODE_FILES.filter((x) => x.startsWith("api/"))) { fs.mkdirSync(path.join(t, "api"), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(t, f)); }
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(t, "node_modules"));
  return t;
}
// An empty keys file. (Node itself refuses to start, exit 9, when the path after --env-file is missing or unreadable,
// so the file must exist; the order of reads is asserted from the source instead.)
function lockedKeys(t) { const f = path.join(t, "keys.env"); fs.writeFileSync(f, ""); return f; }
const SRC = fs.readFileSync(path.join(ROOT, "scripts/freshness-001.mjs"), "utf8");
const before = (a, b) => { const ia = SRC.indexOf(a), ib = SRC.indexOf(b); assert.ok(ia > 0 && ib > 0 && ia < ib, `${a} comes before ${b}`); };
const cli = (t, args, env = {}) => spawnSync(process.execPath, [path.join(t, "scripts/freshness-001.mjs"), ...args], { encoding: "utf8", cwd: t, env: { ...process.env, I_ACCEPT_SPEND: "", ...env } });

// Files Deviation D4 changed after D3-HASHES.txt was recorded (the CLI checks D4-HASHES.txt since then).
// D4 revision 5 (2026-12-07) adds the hold journal to the runner and the similarity step.
const D4_CHANGED = ["scripts/freshness-001.mjs", "scripts/lib/freshness-001-run.mjs", "scripts/lib/freshness-001-similarity.mjs", "scripts/test-freshness-001-d3.mjs"];
test("[D3-1] the checkout matches D3-HASHES.txt except the files Deviation D4 changed, and the manifest lists every code file", () => {
  // Since Deviation D4 (2026-12-06) the CLI checks docs/freshness-001/D4-HASHES.txt instead (test-freshness-001-d4.mjs,
  // D4-1). D3's manifest stays as recorded in the D3 text; only the harness and this test file differ from it.
  const r = checkCodeFiles(ROOT);
  assert.deepEqual(r.bad.map((b) => b.file).sort(), D4_CHANGED);
  const listed = parseManifest(fs.readFileSync(path.join(ROOT, D3_MANIFEST), "utf8"));
  for (const f of D3_CODE_FILES) assert.ok(listed[f], `${f} is pinned`);
});

test("[D3-2] Manus / Claude: an edited STUDY_DAY passes the D2 data pins but fails D3, before the env file is read", () => {
  const t = treeCopy();
  const coreF = path.join(t, "scripts/lib/freshness-001-core.mjs");
  fs.writeFileSync(coreF, fs.readFileSync(coreF, "utf8").replace('export const STUDY_DAY = "2026-12-13";', 'export const STUDY_DAY = "2026-12-14";'));
  const r = checkCodeFiles(t);
  assert.deepEqual(r.bad.map((b) => b.file).filter((f) => !D4_CHANGED.includes(f)), ["scripts/lib/freshness-001-core.mjs"]);
  const run = cli(t, ["--preflight", "--yes", "--env-file", lockedKeys(t)]);
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr, /code does not match its registered sha256 \(Deviation D3\): scripts\/lib\/freshness-001-core\.mjs/);
  before("checkPinnedInputs(ROOT)", "checkCodeFiles(ROOT,"); before("checkCodeFiles(ROOT,", "fs.readFileSync(envFile");
  // Claude's C2: raising the ceiling in a copy is caught the same way.
  const t2 = treeCopy();
  fs.appendFileSync(path.join(t2, "scripts/lib/utility-v2-core.mjs"), "\n// edit\n");
  assert.deepEqual(checkCodeFiles(t2).bad.map((b) => b.file).filter((f) => !D4_CHANGED.includes(f)), ["scripts/lib/utility-v2-core.mjs"]);
  fs.rmSync(t, { recursive: true, force: true }); fs.rmSync(t2, { recursive: true, force: true });
});

test("[D3-3] Cleo fault 1: before the study day the CLI stops before reading keys or reserving on the ledger", () => {
  assert.match(studyDayGate(new Date("2026-12-12T23:59:59Z")), /may not start before 2026-12-13/);
  assert.equal(studyDayGate(new Date("2026-12-13T00:00:00Z")), null);
  assert.equal(studyDayGate(new Date("2026-12-14T09:00:00Z")), null, "a later day is allowed and flagged at analysis (D2(3), D3(6))");
  if (new Date().toISOString().slice(0, 10) >= core.STUDY_DAY) return; // the CLI half only applies before the study day
  const t = treeCopy();
  const run = cli(t, ["--stage", "elicit", "--yes", "--env-file", lockedKeys(t)]);
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr, /may not start before 2026-12-13/);
  before("studyDayGate(new Date())", "fs.readFileSync(envFile"); before("studyDayGate(new Date())", "reserveLedgerOnce(KEYS);");
  assert.ok(!fs.existsSync(path.join(t, "analysis/freshness-001/run/ledger.json")), "nothing reserved");
  assert.ok(!fs.existsSync(path.join(t, "analysis/freshness-001/STUDY-RESERVATION.json")));
  fs.rmSync(t, { recursive: true, force: true });
});

test("[D3-4] Duet finding 2: the reservation subprocess never inherits I_ACCEPT_SPEND; the CLI refuses to start under it", () => {
  const env = reservationEnv({ PATH: "/bin", HOME: "/h", I_ACCEPT_SPEND: "1", OPENAI_API_KEY: "secret" }, { BLOB_READ_WRITE_TOKEN: "b", PRIVATE_BLOB_READ_WRITE_TOKEN: "p" });
  assert.deepEqual(env, { PATH: "/bin", HOME: "/h", BLOB_READ_WRITE_TOKEN: "b", PRIVATE_BLOB_READ_WRITE_TOKEN: "p" });
  const src = fs.readFileSync(path.join(ROOT, "scripts/freshness-001.mjs"), "utf8");
  assert.match(src, /env: reservationEnv\(process\.env, keys\)/);
  assert.doesNotMatch(src.split("function reserveLedgerOnce")[1].split("\n}\n")[0], /i-accept-spend/);
  if (new Date().toISOString().slice(0, 10) < core.STUDY_DAY) return; // before the day, the day gate stops first (D3-3)
  const t = treeCopy();
  const run = cli(t, ["--preflight", "--yes", "--env-file", lockedKeys(t)], { I_ACCEPT_SPEND: "1" });
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr, /I_ACCEPT_SPEND is set/);
  fs.rmSync(t, { recursive: true, force: true });
});

test("[D3-5] Cleo fault 1 (second half) / Claude: one reservation per study; a second run directory is refused", () => {
  const t = tmp(); const marker = path.join(t, "STUDY-RESERVATION.json");
  assert.equal(checkStudyMarker(marker, path.join(t, "run")), null, "no marker yet");
  fs.writeFileSync(marker, JSON.stringify({ reserved_usd: 30, at: "2026-12-13T10:00:00Z", run_dir: path.join(t, "run") }));
  assert.equal(checkStudyMarker(marker, path.join(t, "run")), null, "the same directory resumes");
  assert.match(checkStudyMarker(marker, path.join(t, "run2")), /second run directory would start a second ceiling/);
  assert.equal(checkStudyMarker(marker, path.join(t, "run2"), { secondRun: true }), null, "only with --second-run, after a recorded deviation");
});

test("[D3-6] Duet finding 1: one process per run directory (a second live process is refused; a stale lock is replaced)", () => {
  // D3's own lock function. Since Deviation D4 the CLI uses acquireLockD4, which never replaces a lock (test D4-3).
  const dir = tmp();
  const release = acquireLock(dir, { pid: 111, isAlive: () => true });
  assert.throws(() => acquireLock(dir, { pid: 222, isAlive: (p) => p === 111 }), /Another process \(pid 111/);
  const r2 = acquireLock(dir, { pid: 333, isAlive: () => false });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, ".lock"), "utf8")).pid, 333);
  release(); // the old holder's release must not remove the new holder's lock
  assert.ok(fs.existsSync(path.join(dir, ".lock")));
  r2();
  assert.ok(!fs.existsSync(path.join(dir, ".lock")));
});

test("[D3-7] Cleo fault 3: hand-written gate files are refused; harness-written ones pass only on their own figures", () => {
  const dir = tmp();
  const shapes = core.CONSUMERS.length + core.JUDGE_ORDER.length + core.B_PEERS.length;
  const pre = { date: "2026-12-13T10:00:00Z", all_pass: true, rows: Array.from({ length: shapes }, () => ({ pass: true, listed: true })) };
  const probe = { date: "2026-12-13T10:05:00Z", decision: "GO", incomplete: [], spent_so_far_usd: 0.6, projected_remaining_usd: 18.4, projected_total_usd: 19 };
  // Cleo's reproduction: {"all_pass": true} and {"decision": "GO"} written by hand.
  fs.writeFileSync(path.join(dir, "preflight.json"), JSON.stringify({ all_pass: true }));
  fs.writeFileSync(path.join(dir, "probe.json"), JSON.stringify({ decision: "GO" }));
  assert.match(checkGate(dir, "preflight.json"), /not recorded by the harness/);
  assert.match(checkGate(dir, "probe.json"), /not recorded by the harness/);
  // Recorded, then edited afterwards.
  fs.writeFileSync(path.join(dir, "preflight.json"), JSON.stringify(pre)); recordGate(dir, "preflight.json");
  assert.equal(checkGate(dir, "preflight.json"), null);
  fs.writeFileSync(path.join(dir, "preflight.json"), JSON.stringify({ ...pre, all_pass: true, rows: [] }));
  assert.match(checkGate(dir, "preflight.json"), /changed after the harness wrote it/);
  // Recorded but failing on its own figures.
  const put = (name, obj) => { fs.writeFileSync(path.join(dir, name), JSON.stringify(obj)); recordGate(dir, name); return checkGate(dir, name); };
  assert.match(put("preflight.json", { ...pre, date: "2026-12-06T10:00:00Z" }), /before the study day/);
  assert.match(put("preflight.json", { ...pre, rows: pre.rows.slice(1) }), /passing rows/);
  assert.equal(put("probe.json", probe), null);
  assert.match(put("probe.json", { ...probe, projected_total_usd: 26, projected_remaining_usd: 25.4 }), /above the \$25 GO rule/);
  assert.match(put("probe.json", { ...probe, projected_total_usd: 10 }), /does not equal its own spent \+ remaining/);
  assert.match(put("probe.json", { ...probe, incomplete: ["grok-4.7"] }), /did not complete/);
});

test("[D3-8] Cleo fault 2 / Duet: transcripts are audited slot by slot, so duplicates, strays and off-day rows stop the next stage", () => {
  const keys = elicitationKeys(Q.B);
  const row = (k, date = "2026-12-13T10:00:00Z") => { const [qid, model_id] = k.split("|"); return { qid, model_id, date, text: "t", attempts: [{ ok: true }] }; };
  assert.deepEqual(auditSlots("e", keys.map((k) => row(k)), keys, { requireAttempts: (r) => r.attempts?.length > 0 }), []);
  // Cleo: 120 rows, all one slot, "FABRICATED PEER TEXT". The registered predicate (rows.length >= 120) passes it.
  const fab = Array.from({ length: keys.length }, () => ({ ...row(keys[0]), text: "FABRICATED PEER TEXT" }));
  assert.ok(fab.length >= core.N_QUESTIONS * core.B_PEERS.length, "the registered row-count check passes this");
  const p = auditSlots("e", fab, keys);
  assert.ok(p.some((x) => /appears 120 times/.test(x)) && p.filter((x) => /missing/.test(x)).length === keys.length - 1);
  // Duet: a doubled run holds every slot plus repeats.
  assert.ok(auditSlots("e", [...keys.map((k) => row(k)), row(keys[3])], keys).some((x) => /appears 2 times/.test(x)));
  assert.ok(auditSlots("e", [...keys.map((k) => row(k)), row("PP-X|grok-4.7")], keys).some((x) => /unexpected slot/.test(x)));
  assert.ok(auditSlots("e", keys.map((k, i) => row(k, i ? undefined : "2026-12-06T10:00:00Z")), keys).some((x) => /before 2026-12-13/.test(x)));
  assert.ok(auditSlots("e", keys.map((k) => ({ ...row(k), attempts: [] })), keys, { requireAttempts: (r) => r.attempts?.length > 0 }).some((x) => /no recorded attempt/.test(x)));
  assert.equal(consumerKeys(Q.A).length, core.N_QUESTIONS * core.CONSUMERS.length);
});

test("[D3-9] Claude fault 3 / Cleo / Duet: run days come from every paid stage; F's gap is old-to-new, not consumer day", () => {
  const on = (d) => ({ date: `${d}T10:00:00Z` });
  const all13 = runDaysD3({ preflight: on("2026-12-13"), probe: on("2026-12-13"), elicF: [on("2026-12-13")], elicG: [on("2026-12-13")], consumers: [on("2026-12-13")] });
  assert.equal(all13.off_day, false); assert.equal(all13.f_old_to_new_gap_days, 30);
  // (a) elicitation on the 13th, consumers resumed on the 14th: the gap is still 30; the consumer rows are named.
  const a = runDaysD3({ preflight: on("2026-12-13"), elicF: [on("2026-12-13")], consumers: [on("2026-12-14"), on("2026-12-14")] });
  assert.equal(a.f_old_to_new_gap_days, 30); assert.equal(a.consumer_rows_off_day, 2); assert.equal(a.off_day, true);
  assert.doesNotMatch(a.consequence, /first paid step/); assert.match(a.consequence, /2 of 2 consumer instances/);
  // (b) elicitation resumed across midnight: two gaps, flagged.
  const b = runDaysD3({ preflight: on("2026-12-13"), elicF: [on("2026-12-13"), on("2026-12-14")], consumers: [on("2026-12-14")] });
  assert.deepEqual(b.f_old_to_new_gap_days, [30, 31]); assert.match(b.consequence, /more than one UTC day/);
  // Cleo: elicitation on the 13th with consumers past midnight must not be printed as "the run started on the 14th".
  assert.equal(b.first_paid_day, "2026-12-13");
  // Duet finding 3: the notice goes to the top of results.md, above the registered "30 days old" statements.
  assert.match(d3Markdown({ days: b }).top.join("\n"), /^> \*\*Run day/);
  assert.equal(runDaysD3({}), null);
});

test("[D3-10] Dot: exposure counts instances that requested peers; labs are compared apart from raw labels", () => {
  const rows = [
    { status: "ok", peers_shown: { stored: ["Claude", "GPT-4o", "Gemini", "Grok"], current: ["Claude", "GPT", "Gemini", "Grok"] } },
    { status: "failed", failed_arm: "baseline", peers_shown: { stored: ["GPT-4o"], current: ["GPT"] } },
    { status: "failed", failed_arm: "placebo", peers_shown: { stored: ["Claude"], current: ["Claude"] } },
    { status: "ok", peers_shown: { stored: ["Mystery"], current: ["Claude"] } },
  ];
  assert.deepEqual(describeExposure(rows, ["stored", "current"]), { planned_instances: 4, instances_with_peer_requests: 3, planned_raw_labels_differ: 2, labs_differ: 1, unknown_labels: 1 });
});

test("[D3-11] Gemini: served model ids are listed per requested model from consumer and judge transcripts", () => {
  const consumers = [{ model_id: "gpt-6.1-sol", calls: { baseline: [{ resolved: "gpt-6.1-sol-2026-12-05" }], placebo: [{ resolved: "gpt-6.1-sol-2026-12-05" }] } }];
  const judges = [{ judges: [{ judge: "claude-sonnet-5-5", attempts: [{ resolved: "claude-sonnet-5-5" }, { resolved: null }] }] }];
  assert.deepEqual(servedIds({ consumers, judges }), { "claude-sonnet-5-5": ["claude-sonnet-5-5"], "gpt-6.1-sol": ["gpt-6.1-sol-2026-12-05"] });
  const md = d3Markdown({ served: servedIds({ consumers, judges }), served13Nov: { "gpt-6.1-sol": ["gpt-6.1-sol"] } }).bottom.join("\n");
  assert.match(md, /\| gpt-6\.1-sol \| gpt-6\.1-sol-2026-12-05 \| gpt-6\.1-sol \|/);
});

// ── end to end: a full fake run, then --analyse on it, clean and with one duplicated consumer row ─────────
function fakeTransport() {
  return async ({ url, body, method }) => {
    if (method === "GET") return { status: 200, json: { data: [] } };
    const system = body.system ?? body.messages?.[0]?.content ?? body.systemInstruction?.parts?.[0]?.text ?? "";
    const user = body.messages?.at(-1)?.content ?? body.contents?.[0]?.parts?.[0]?.text ?? "";
    let text;
    if (system === core.JUDGE_SYS) { const X = user.split("REVISION_X:\n")[1].split("\n\nREVISION_Y:")[0]; const w = /REV-(new|current|old|stored)/.test(X) ? "X" : "Y"; text = JSON.stringify({ surfaces_new: w, calibration: w, overall: w, reason: "r" }); }
    else if (system === core.MEMBER_SYSTEM) text = "NEWMARK peer answer";
    else if (system === core.REVISE_SYS) text = !user.includes("Other AI models answered") ? "REV-placebo" : user.includes("NEWMARK") ? "REV-new" : user.includes("OLDMARK") ? "REV-old" : "REV-stored";
    else text = "A cold answer.";
    const inTok = Math.ceil(JSON.stringify(body).length / 4);
    if (url.includes("anthropic")) return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: inTok, output_tokens: 50 } } };
    if (url.includes("googleapis")) return { status: 200, json: { modelVersion: url.split("/models/")[1].split(":")[0], candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: inTok, candidatesTokenCount: 50, thoughtsTokenCount: 0 } } };
    return { status: 200, json: { model: body.model, choices: [{ finish_reason: "stop", message: { content: text } }], usage: { prompt_tokens: inTok, completion_tokens: 50, total_tokens: inTok + 50 } } };
  };
}
test("[D3-12] end to end: a clean full run analyses as complete; one duplicated consumer row removes the confirmatory verdict", async () => {
  const dir = tmp();
  const runner = createRunner({ runDir: dir, keys: KEYS, transport: fakeTransport(), backoffMs: 0, now: STUDY_NOW, perProviderConcurrency: 16 });
  const OLD = Object.fromEntries(Q.B.map((q) => [q.id, Object.fromEntries(core.B_PEERS.map((p) => [p.model_id, { text: `OLDMARK ${p.label}` }]))]));
  const [eF, eG] = await runner.elicitAll([{ questions: Q.B, file: runner.F("elicitation-F-new.jsonl") }, { questions: Q.A, file: runner.F("elicitation-G-current.jsonl") }]);
  const em = { F: runner.elicitedMap(eF), G: runner.elicitedMap(eG) };
  await runner.consumersAll([
    { substudy: "F", questions: Q.B, peersFor: { old: (q, lab) => core.peersOld(OLD[q.id], lab), new: (q, lab) => core.peersForB(em.F[q.id], lab) }, file: runner.F("consumers-F.jsonl") },
    { substudy: "G", questions: Q.A, peersFor: { stored: (q, lab) => core.peersForA(q, lab), current: (q, lab) => core.peersForB(em.G[q.id], lab) }, file: runner.F("consumers-G.jsonl") },
  ]);
  const qText = Object.fromEntries([...Q.A, ...Q.B].map((q) => [q.id, q.question]));
  await runner.judgesAll(core.COMPARISONS.map((c) => ({ comparisonId: c.id, instances: readJsonl(runner.F(`consumers-${c.substudy}.jsonl`)), questionText: (qid) => qText[qid], file: runner.F(judgesFile(c.id)) })));
  assert.deepEqual(auditRun({ runDir: dir, QS, readJsonl }), []);
  const analyse = () => { const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/freshness-001.mjs"), "--analyse", "--run-dir", dir], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return JSON.parse(fs.readFileSync(path.join(dir, "results.json"), "utf8")); };
  const clean = analyse();
  assert.equal(clean.complete, true); assert.ok(clean.statements); assert.deepEqual(clean.d3.audit, []);
  assert.equal(clean.d3.run_days.off_day, false);
  // Duet: a second process re-drew a slot; the file still has at least 216 rows, so the registered count check passes.
  const cf = path.join(dir, "consumers-F.jsonl");
  fs.appendFileSync(cf, fs.readFileSync(cf, "utf8").split("\n")[0] + "\n");
  const dup = analyse();
  assert.equal(dup.complete, false); assert.equal(dup.statements, null);
  assert.ok(dup.d3.audit.some((x) => /consumers-F\.jsonl: .* appears 2 times/.test(x)));
  assert.match(fs.readFileSync(path.join(dir, "results.md"), "utf8").split("\n").slice(0, 8).join("\n"), /Transcript slots do not match/);
  fs.rmSync(dir, { recursive: true, force: true });
});
