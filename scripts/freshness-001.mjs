// FRESHNESS 001 — archive vs re-elicitation, stored vs current package. Registration: docs/freshness-001-preregistration.md.
// Open Work problem OMN-WORK-1795552344199-f00030cc. Built on Utility v2 (scripts/utility-v2.mjs), whose instrument
// it reuses unchanged; what is new is listed in the registration §2.
//
//   node scripts/freshness-001.mjs --freeze                               no calls: freeze the 13 Nov answers (old arm)
//   node scripts/freshness-001.mjs --plan                                 no calls: projected cost from v2's recorded calls
//   node scripts/freshness-001.mjs --preflight --yes --env-file <f>       model lists, one tiny call per shape, identity check
//   node scripts/freshness-001.mjs --probe --yes --env-file <f>           F's whole pipeline once on v2's throwaway question
//   node scripts/freshness-001.mjs --stage elicit --yes --env-file <f>      `new` (F) and `current` (G), one shuffled order
//   node scripts/freshness-001.mjs --stage consumers --yes --env-file <f>   both sub-studies, one shuffled order
//   node scripts/freshness-001.mjs --stage judges --yes --env-file <f>      all four comparisons, one shuffled order
//            (stages run in this order because each needs the last one's output; within a stage, the sub-studies
//            and comparisons are interleaved: registration §2 "Execution", r3)
//   node scripts/freshness-001.mjs --stage similarity --yes --env-file <f>  old vs new text similarity (embeddings, cents)
//   node scripts/freshness-001.mjs --analyse                              registration §3–§4, writes results.{json,md}
//   node scripts/freshness-001.mjs --reconcile --env-file <f>             $0: resolve a reservation whose outcome is unknown
//
// Transcripts go to analysis/freshness-001/run/ (override with --run-dir). Every stage resumes where it stopped.
// No paid call starts before 2026-12-13 UTC (the design's 30-day gap). Spend: every call reserves its worst case
// first (input bounded by bytes); no call starts that could take the study past $30, and a call billed above its own
// reservation halts the run (exit 3, HALTED, permanent for the run directory). The
// first paid step reserves $30 on the engine's shared 30-day ledger (scripts/budget-preflight.mjs), once.
// Deviation D3 (2026-12-06): before keys are read, every paid mode checks the data pins (D2), every code file against
// docs/freshness-001/D3-HASHES.txt, the study day, and that I_ACCEPT_SPEND is unset. One reservation per study
// (analysis/freshness-001/STUDY-RESERVATION.json; a second run directory needs a recorded deviation and --second-run),
// one process per run directory, gate files checked against gates.json, transcripts checked slot by slot.
// Deviation D4 (2026-12-06): the code check reads docs/freshness-001/D4-HASHES.txt (D3's list plus the D4 files). One
// study-level lock (analysis/freshness-001/STUDY.lock) is held from before the marker is read until the process ends,
// so only one paid process runs at a time; locks are published whole and never removed by the harness; a reservation
// whose outcome was never recorded (STUDY-RESERVATION.pending.json) stops every later paid start; the run-day report
// reads the judge stage too. D4 revision (after review): only a ledger exit of 0 is a known outcome; any other exit
// keeps the pending record, and --reconcile resolves it by a fixed rule from a read of the ledger. Revision 2: each
// attempt reserves its own amount ($30 plus 1-999 micro-dollars), so its ledger entry can be identified.
// Run-day checklist: docs/freshness-001/RUN-DAY.md.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { envValue } from "./lib/env-value.mjs";
import { B_PEERS, CEILING_USD, N_QUESTIONS, COMPARISONS, CONSUMERS, HaltError, peersForA, peersForB, peersOld, freezeOldAnswers, checkFrozen, sha256, costUsd, STUDY_DAY } from "./lib/freshness-001-core.mjs";
import { createRunner, loadQuestions, analyseRun, readJsonl, judgesFile } from "./lib/freshness-001-run.mjs";
import { checkPinnedInputs, checkOldKeys, d2Descriptives, runDayCheck, d2Markdown } from "./lib/freshness-001-d2.mjs";
import { checkCodeFiles, studyDayGate, reservationEnv, checkStudyMarker, recordGate, auditRun, auditSlots, elicitationKeys, servedIds, d3Markdown } from "./lib/freshness-001-d3.mjs";
import { D4_CODE_FILES, D4_MANIFEST, acquireLockD4, releaseOnExit, checkPendingReservation, reserveWithPending, writeReservationRecords, reconcilePending, newLedgerAmount, usedLedgerAmounts, runDaysD4, d4RunDaysLine, checkGateD4, describeExposureD4 } from "./lib/freshness-001-d4.mjs";
import { analyse } from "./lib/freshness-001-core.mjs";
import { assembleInstances } from "./lib/freshness-001-run.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
if (has("--help") || !argv.length) { const src = fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n"); console.log(src.slice(0, src.findIndex((l) => l.startsWith("import "))).join("\n")); process.exit(0); }

const RUN_DIR = path.resolve(val("--run-dir") || path.join(ROOT, "analysis/freshness-001/run"));
const V2_RUN = path.join(ROOT, "analysis/utility-v2/run");
const OLD_FILE = path.join(ROOT, "docs/freshness-001/old-answers.json");
const log = (s) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}`);

// ── --freeze ($0): the old arm, byte-for-byte from v2's public run files ─────────────
function freeze() {
  // Deviation D2(1): the old arm is a registered input. Never regenerate it over the registered file.
  if (fs.existsSync(OLD_FILE)) { console.error(`${path.relative(ROOT, OLD_FILE)} is registered (Deviation D2): --freeze will not overwrite it.`); process.exit(1); }
  const srcMain = path.join(V2_RUN, "elicitation-B.jsonl"), srcProbe = path.join(V2_RUN, "probe-elicitation.jsonl");
  const main = readJsonl(srcMain), probe = readJsonl(srcProbe);
  const answers = freezeOldAnswers(main), probeAnswers = freezeOldAnswers(probe);
  const expected = {};
  for (const r of main) { const res = r.attempts?.at(-1)?.resolved; if (res) (expected[r.model_id] ||= new Set()).add(res); }
  const resolvedThen = Object.fromEntries(Object.entries(expected).map(([m, s]) => [m, [...s].length === 1 ? [...s][0] : [...s].join("|")]));
  const out = {
    study: "freshness-001", arm: "old", frozen_at: new Date().toISOString(),
    source: { main: "analysis/utility-v2/run/elicitation-B.jsonl", main_sha256: sha256(fs.readFileSync(srcMain, "utf8")), probe: "analysis/utility-v2/run/probe-elicitation.jsonl", probe_sha256: sha256(fs.readFileSync(srcProbe, "utf8")), registered_by: "Utility v2, commit 721fad8 (registration); run 2026-11-13" },
    rule: "Every non-absent row, text byte-for-byte, sha256 per answer; the harness refuses to run if any hash fails.",
    resolved_then: resolvedThen,
    count: Object.values(answers).reduce((s, m) => s + Object.keys(m).length, 0),
    answers, probe: probeAnswers,
  };
  fs.mkdirSync(path.dirname(OLD_FILE), { recursive: true });
  fs.writeFileSync(OLD_FILE, JSON.stringify(out, null, 1) + "\n");
  console.log(`froze ${out.count} old answers (${Object.keys(answers).length} questions) + ${Object.values(probeAnswers).reduce((s, m) => s + Object.keys(m).length, 0)} probe answers → ${path.relative(ROOT, OLD_FILE)}`);
  console.log(`resolved ids on 13 Nov: ${JSON.stringify(resolvedThen)}`);
}
function loadOld(Q) {
  if (!fs.existsSync(OLD_FILE)) { console.error("Run --freeze first."); process.exit(1); }
  // Deviation D2(1): the whole file's bytes against the registered digest come first (with the three runtime inputs,
  // checked at the top of every paid mode). A per-answer hash alone passes a row that was deleted or re-hashed.
  const o = JSON.parse(fs.readFileSync(OLD_FILE, "utf8"));
  const bad = [...checkFrozen(o.answers), ...checkFrozen(o.probe)];
  if (bad.length) { console.error(`old answers fail their hashes: ${bad.join(", ")}`); process.exit(1); }
  const slots = checkOldKeys(o, Q.B, Q.probe.id);
  if (slots.length) { console.error(`old answers do not hold exactly the registered slots (Deviation D2): ${slots.slice(0, 5).join("; ")}`); process.exit(1); }
  return o;
}

// ── --plan ($0): projection from Utility v2's recorded per-call costs ───────────────
function plan() {
  const sum = (a) => (a || []).reduce((s, x) => s + (x.cost_usd || 0), 0);
  const reprice = (m, usd, inTok, outTok) => (inTok != null ? costUsd(m, inTok, outTok, STUDY_DAY) : usd);
  const callsCost = (m, calls) => (calls || []).reduce((s, a) => s + reprice(m, a.cost_usd, a.usage?.in, a.usage?.out), 0);
  const elic = readJsonl(path.join(V2_RUN, "elicitation-B.jsonl"));
  const elicPerQ = elic.reduce((s, r) => s + callsCost(r.model_id, r.attempts), 0) / N_QUESTIONS;
  const armMean = (S, k) => { const rows = readJsonl(path.join(V2_RUN, `consumers-${S}.jsonl`)); return rows.reduce((s, r) => s + callsCost(r.model_id, r.calls?.[k]), 0) / rows.length; };
  const judgeMean = (S) => { const rows = readJsonl(path.join(V2_RUN, `judges-${S}.jsonl`)); return rows.reduce((s, r) => s + (r.judges || []).reduce((t, j) => t + (j.attempts || []).reduce((u, a) => u + reprice(j.judge, a.cost_usd, a.usage?.in, a.usage?.out), 0), 0), 0) / rows.length; };
  const pairs = CONSUMERS.length * N_QUESTIONS;
  const F = pairs * (armMean("B", "baseline") + armMean("B", "placebo") + 2 * armMean("B", "treatment") + 2 * judgeMean("B")) + N_QUESTIONS * elicPerQ;
  const G = pairs * (armMean("A", "baseline") + armMean("A", "placebo") + armMean("A", "treatment") + armMean("B", "treatment") + 2 * judgeMean("A")) + N_QUESTIONS * elicPerQ;
  console.log(`projection from Utility v2's recorded calls, repriced at ${STUDY_DAY} prices (no calls made):`);
  console.log(`  F (when)                $${F.toFixed(2)}`);
  console.log(`  G (who / which)         $${G.toFixed(2)}`);
  console.log(`  expected total          $${(F + G).toFixed(2)}   ×1.5 = $${((F + G) * 1.5).toFixed(2)}   ceiling $${CEILING_USD}`);
  console.log(`  calls ≈ ${pairs * 2 * 4 + 2 * N_QUESTIONS * B_PEERS.length + pairs * 4 * 3} (+ retries): consumers ${pairs * 2 * 4}, elicitation ${2 * N_QUESTIONS * B_PEERS.length}, judges ${pairs * 4 * 3}`);
}

// Deviation D3(3): one reservation per study, recorded at study level, not per run directory.
const STUDY_MARKER = path.join(ROOT, "analysis/freshness-001/STUDY-RESERVATION.json");
// Deviation D4(2)/(3): the study-level lock, and the record of a reservation whose outcome is not yet recorded.
const STUDY_LOCK = path.join(ROOT, "analysis/freshness-001/STUDY.lock");
const PENDING = path.join(ROOT, "analysis/freshness-001/STUDY-RESERVATION.pending.json");
function reserveLedgerOnce(keys) {
  const f = path.join(RUN_DIR, "ledger.json");
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  // The ledger is private storage since DL-0043 (2026-11-23): both tokens are needed.
  if (!keys.BLOB_READ_WRITE_TOKEN || !keys.PRIVATE_BLOB_READ_WRITE_TOKEN) { console.error("--env-file needs BLOB_READ_WRITE_TOKEN and PRIVATE_BLOB_READ_WRITE_TOKEN to reserve on the shared ledger, so nothing is spent."); process.exit(1); }
  // D4 revision 2: this attempt's own ledger amount ($30 plus 1-999 micro-dollars, never reused), logged before asking.
  const { ledger_usd } = newLedgerAmount(CEILING_USD, usedLedgerAmounts(RECONCILE_LOG));
  const at = new Date().toISOString();
  fs.mkdirSync(path.dirname(RECONCILE_LOG), { recursive: true });
  fs.appendFileSync(RECONCILE_LOG, JSON.stringify({ at, decision: "attempt", ledger_usd, attempt_at: at, run_dir: RUN_DIR, pid: process.pid }) + "\n");
  const out = reserveWithPending(PENDING, { reserved_usd: CEILING_USD, ledger_usd, at, run_dir: RUN_DIR, pid: process.pid },
    // D3(3): an explicit environment (never I_ACCEPT_SPEND) and no override flag, so exit 0 can only mean "recorded".
    // D4 revision 2: a time limit, so a hung ledger call ends (as an unknown outcome) instead of outliving the run.
    () => spawnSync(process.execPath, [path.join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", ledger_usd.toFixed(6), "--label", `freshness-001 study (ceiling $${CEILING_USD})`], { stdio: "inherit", env: reservationEnv(process.env, keys), cwd: ROOT, timeout: 5 * 60 * 1000, killSignal: "SIGKILL" }),
    () => writeReservationRecords({ runDir: RUN_DIR, studyMarker: STUDY_MARKER, rec: { reserved_usd: CEILING_USD, ledger_usd, at: new Date().toISOString(), label: "freshness-001 study", run_dir: RUN_DIR } }));
  // D4 revision: only exit 0 is a known outcome. Anything else keeps the pending record and stops (resolve with --reconcile).
  if (!out.ok) { console.error(out.message); process.exit(1); }
  return out.rec;
}
const RECONCILE_LOG = path.join(ROOT, "analysis/freshness-001/RESERVATION-LOG.jsonl");
// Revision 8: D3's gate check, plus finite, non-negative probe dollars (Kimi F3).
const gate = (name) => { const err = checkGateD4(RUN_DIR, name); if (err) { console.error(err); process.exit(1); } };

function resultsMarkdown(res, spend, top = []) {
  const L = [];
  const f3 = (x) => (x == null ? "n/a" : x.toFixed(3));
  L.push("# Freshness 001: results", "", `Generated ${new Date().toISOString()} by \`node scripts/freshness-001.mjs --analyse\`. Rules: docs/freshness-001-preregistration.md §3–§4.`, "");
  L.push(...top); // Deviation D3(6): the run-day and slot notices come first, above any statement they qualify.
  if (!res.complete) L.push(`**Incomplete run: no confirmatory verdict** (registration §4). ${res.completeness.halted ? "The spend ceiling halted the run. " : ""}Missing: ${res.completeness.missing.join("; ") || "none"}. Every estimate below is descriptive.`, "");
  if (res.statements) for (const t of ["flagship", "small"]) { L.push(`## What this run shows: ${t} tier (registered statements)`, ""); for (const x of res.statements[t]) L.push(`- ${x}`); L.push(""); }
  L.push(`F's estimand: ${res.f_wording}.${res.identity ? ` Peer ids on the day: ${res.identity.all_same ? "all resolve as on 13 Nov" : res.identity.consequence}` : ""}`, "");
  L.push("## Cells (one Holm family of eight exact sign tests)", "", "Score and its upper bound are descriptive only.", "", "| Cell | Instances (failed) | First Qs | Second Qs | Tied Qs | Score (95% upper) | one-sided p | Holm p | Agreement | Verdict | If failed → first / second |", "|---|---|---|---|---|---|---|---|---|---|---|");
  for (const c of res.cells) L.push(`| ${c.cell} | ${c.instances} (${c.failed}) | ${c.firstQs} | ${c.secondQs} | ${c.tiedQs} | ${f3(c.score)} (${f3(c.score_upper_95)}) | ${c.p_one_sided.toFixed(4)} | ${c.p_holm.toFixed(4)} | ${f3(c.agreement)} | **${c.verdict}** | ${c.verdict_if_failed_first} / ${c.verdict_if_failed_second} |`);
  L.push("", `Instrument check (${res.instrument_check.positive_control}): ${res.instrument_check.verdict}${res.instrument_check.suspect ? ". " + res.instrument_check.consequence : " (passes)."}`, "");
  L.push("## Claude harm check (claude-opus-5-5, two-sided, descriptive)", "");
  for (const h of res.claude_harm_check) L.push(`- ${h.comparison}: first ${h.first}, second ${h.second}, tie ${h.tie}, p = ${h.p_two_sided_uncorrected.toFixed(4)}`);
  L.push("", "## Per consumer (exploratory, uncorrected)", "", "| Comparison | Model | Tier | First | Second | Tie | two-sided p |", "|---|---|---|---|---|---|---|");
  for (const r of res.per_consumer_exploratory) L.push(`| ${r.comparison} | ${r.model_id} | ${r.tier} | ${r.first} | ${r.second} | ${r.tie} | ${r.p_two_sided_uncorrected.toFixed(4)} |`);
  if (res.similarity) L.push("", "## Old vs new answer similarity (descriptive)", "", `Mean cosine ${res.similarity.mean.toFixed(3)} over ${res.similarity.n} pairs (min ${res.similarity.min.toFixed(3)}).`);
  if (spend) { L.push("", "## Spend", "", `Total $${spend.spent_usd.toFixed(4)} of the $${spend.ceiling_usd} ceiling over ${spend.calls} HTTP calls. Calls billed above their reservation: ${(spend.overruns || []).length}${(spend.overruns || []).length ? ` (${spend.overruns.map((o) => `${o.model_id} $${o.billed_usd} > $${o.reserved_usd}`).join("; ")})` : ""}.`, "", "| Model | Calls | USD |", "|---|---|---|"); for (const [id, m] of Object.entries(spend.by_model).sort((a, b) => b[1].usd - a[1].usd)) L.push(`| ${id} | ${m.calls} | ${m.usd.toFixed(4)} |`); }
  return L.join("\n") + "\n";
}

// ── dispatch ──────────────────────────────────────────────────────────────────
if (has("--freeze")) { freeze(); process.exit(0); }
if (has("--plan")) { plan(); process.exit(0); }
if (has("--analyse")) {
  let res = analyseRun(RUN_DIR);
  // Deviation D3(5): every transcript slot exactly once. A duplicate or missing slot makes the run incomplete, so it gets
  // no confirmatory verdict (registration §4), however many rows the files hold.
  const QA = loadQuestions(ROOT);
  const audit = auditRun({ runDir: RUN_DIR, QS: { F: QA.B, G: QA.A }, readJsonl });
  if (audit.length && res.complete) {
    const pf = path.join(RUN_DIR, "preflight.json");
    const identity = fs.existsSync(pf) ? JSON.parse(fs.readFileSync(pf, "utf8")).identity ?? null : null;
    const completeness = { ...res.completeness, complete: false, missing: [...res.completeness.missing, `transcript slots (Deviation D3(5)): ${audit.length} problem(s)`] };
    res = { ...analyse(assembleInstances(RUN_DIR), { identity, complete: false }), completeness, instances_total: res.instances_total };
  }
  const simF = path.join(RUN_DIR, "similarity.json");
  if (fs.existsSync(simF)) res.similarity = JSON.parse(fs.readFileSync(simF, "utf8")).summary;
  const spendF = path.join(RUN_DIR, "spend.json");
  const spend = fs.existsSync(spendF) ? JSON.parse(fs.readFileSync(spendF, "utf8")) : null;
  // Deviation D2(2)/(3): descriptive peer sets and lengths, and the run day's real gap. No verdict uses them.
  const rd = (n) => (fs.existsSync(path.join(RUN_DIR, n)) ? readJsonl(path.join(RUN_DIR, n)) : []);
  const rj = (n) => (fs.existsSync(path.join(RUN_DIR, n)) ? JSON.parse(fs.readFileSync(path.join(RUN_DIR, n), "utf8")) : null);
  const consumerRows = [...rd("consumers-F.jsonl"), ...rd("consumers-G.jsonl")];
  const day = runDayCheck(consumerRows);
  const d2 = fs.existsSync(OLD_FILE) ? d2Descriptives({ runDir: RUN_DIR, old: JSON.parse(fs.readFileSync(OLD_FILE, "utf8")), questionsA: loadQuestions(ROOT).A, readJsonl }) : null;
  // Deviation D3(6): run days across every paid stage, exposure as requested (not as planned), served ids. Descriptive.
  // Deviation D4(4): the judge stage is part of the run's days.
  const judgeRows = COMPARISONS.flatMap((c) => rd(judgesFile(c.id)));
  const days = runDaysD4({ preflight: rj("preflight.json"), probe: rj("probe.json"), elicF: rd("elicitation-F-new.jsonl"), elicG: rd("elicitation-G-current.jsonl"), consumers: consumerRows, judges: judgeRows });
  const exposure = consumerRows.length ? { F: describeExposureD4(rd("consumers-F.jsonl"), ["old", "new"]), G: describeExposureD4(rd("consumers-G.jsonl"), ["stored", "current"]) } : null;
  const served = consumerRows.length ? servedIds({ consumers: consumerRows, judges: judgeRows }) : null;
  const v2 = (n) => readJsonl(path.join(V2_RUN, n));
  const served13Nov = served && fs.existsSync(V2_RUN) ? servedIds({ consumers: [...v2("consumers-A.jsonl"), ...v2("consumers-B.jsonl")], judges: [...v2("judges-A.jsonl"), ...v2("judges-B.jsonl")] }) : null;
  const d3 = d3Markdown({ days, exposure, served, served13Nov, audit });
  if (days) { const k = d3.bottom.findIndex((l) => l.startsWith("First paid step")); d3.bottom.splice(k + 1, 0, ...d4RunDaysLine(days)); }
  fs.writeFileSync(path.join(RUN_DIR, "results.json"), JSON.stringify({ generated: new Date().toISOString(), ...res, spend, d2_descriptives: d2, run_day: day, d3: { audit, run_days: days, exposure, served_ids: served, served_ids_13_nov: served13Nov } }, null, 1) + "\n");
  const d2md = d2Markdown(d2, day).filter((l, i, a) => !(day?.off_day && i < 4)); // D3(6) moves D2(3)'s run-day notice to the top
  fs.writeFileSync(path.join(RUN_DIR, "results.md"), resultsMarkdown(res, spend, d3.top) + (d2md.length ? "\n" + d2md.join("\n") : "") + (d3.bottom.length ? "\n" + d3.bottom.join("\n") : ""));
  if (audit.length) console.log(`TRANSCRIPT SLOTS: ${audit.length} problem(s), no confirmatory verdict. First: ${audit.slice(0, 3).join("; ")}`);
  if (days?.off_day) console.log(days.consequence);
  else if (day?.off_day) console.log(day.consequence);
  for (const c of res.cells) console.log(`${c.cell.padEnd(30)} first ${c.firstQs} / second ${c.secondQs} / tied ${c.tiedQs}  score ${c.score?.toFixed(3)} (≤ ${c.score_upper_95?.toFixed(3)})  holm=${c.p_holm.toFixed(4)}  → ${c.verdict}`);
  console.log(res.complete ? res.statements.flagship.join("\n") : `INCOMPLETE: ${res.completeness.missing.join("; ")}`);
  process.exit(0);
}
if (!has("--yes") && !has("--reconcile")) { console.error(`Paid modes need --yes (consent to spend; the study ceiling is $${CEILING_USD}).`); process.exit(2); }
// Deviation D2(1): every pinned input must match, byte for byte, before anything is read or reserved.
const pinBad = checkPinnedInputs(ROOT);
if (pinBad.length) { for (const b of pinBad) console.error(`input does not match its registered sha256 (Deviation D2): ${b.file} expected ${b.expected.slice(0, 12)}… got ${b.got ? b.got.slice(0, 12) + "…" : "missing"}`); console.error("Stopped before any spend. Restore the registered files; do not regenerate them."); process.exit(1); }
// Deviations D3(1)/D4: every code file the paid path loads must match D4-HASHES.txt, before keys are read.
{
  const code = checkCodeFiles(ROOT, D4_CODE_FILES, D4_MANIFEST);
  if (code.bad.length) { for (const b of code.bad) console.error(`code does not match its registered sha256 (Deviation D3): ${b.file} expected ${String(b.expected).slice(0, 12)}… got ${b.got ? b.got.slice(0, 12) + "…" : "missing"}`); console.error("Stopped before any spend. Check out the registered commit; do not edit the harness on the study day."); process.exit(1); }
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" });
  log(`code matches D4-HASHES.txt (manifest sha256 ${code.manifest_sha256}); commit ${head.status === 0 ? head.stdout.trim() : "unknown (not a git checkout)"}`);
}

// ── --reconcile ($0, reads the shared ledger, never writes to it) ───────────────
// D4 revision: resolves STUDY-RESERVATION.pending.json by reconcilePending's fixed rule, under the study lock. It needs
// no --yes and no study day (it spends nothing), but the same pins and code check as a paid mode.
if (has("--reconcile")) {
  const rf = val("--env-file");
  if (!rf) { console.error("--reconcile needs --env-file <path> with BLOB_READ_WRITE_TOKEN and PRIVATE_BLOB_READ_WRITE_TOKEN."); process.exit(2); }
  const keys = {};
  for (const line of fs.readFileSync(rf, "utf8").split("\n")) { const m = line.match(/^\s*(BLOB_READ_WRITE_TOKEN|PRIVATE_BLOB_READ_WRITE_TOKEN)\s*=\s*(.*)\s*$/); if (m) keys[m[1]] = envValue(m[2]); }
  if (!keys.BLOB_READ_WRITE_TOKEN || !keys.PRIVATE_BLOB_READ_WRITE_TOKEN) { console.error("--env-file needs BLOB_READ_WRITE_TOKEN and PRIVATE_BLOB_READ_WRITE_TOKEN to read the shared ledger."); process.exit(1); }
  const releases = [];
  releaseOnExit(releases);
  try { releases.push(acquireLockD4(STUDY_LOCK, { what: "freshness-001 --reconcile" })); } catch (e) { console.error(e.message); process.exit(1); }
  process.env.BLOB_READ_WRITE_TOKEN = keys.BLOB_READ_WRITE_TOKEN;
  process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = keys.PRIVATE_BLOB_READ_WRITE_TOKEN;
  const listLedger = async (days) => {
    const { list } = await import("../api/_blob.js");
    const names = [];
    for (const day of days) {
      let cursor;
      do { const page = await list({ prefix: `budget/spend/${day}/`, cursor, limit: 1000 }); names.push(...page.blobs.map((b) => b.pathname)); cursor = page.hasMore ? page.cursor : undefined; } while (cursor);
    }
    return names;
  };
  const r = await reconcilePending({ pendingFile: PENDING, studyMarker: STUDY_MARKER, logFile: RECONCILE_LOG, listLedger });
  (r.decision === "stop" ? console.error : console.log)(`reconcile: ${r.decision.toUpperCase()}. ${r.message}`);
  process.exit(r.decision === "stop" ? 1 : 0);
}
// Deviation D3(2): the study day is checked here, before keys are read or anything is reserved (it was only inside callModel).
{ const dayErr = studyDayGate(new Date()); if (dayErr) { console.error(dayErr); process.exit(1); } }
// Deviation D3(3): the shell's spend override must not reach the ledger reservation.
if (process.env.I_ACCEPT_SPEND) { console.error("I_ACCEPT_SPEND is set in this shell. Freshness 001 never runs under a spend override: unset it and start again (Deviation D3(3))."); process.exit(1); }
const envFile = val("--env-file");
if (!envFile) { console.error("Paid modes need --env-file <path> (provider keys)."); process.exit(2); }
const KEYS = {};
for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "XAI_API_KEY", "DEEPSEEK_API_KEY", "BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"].includes(m[1])) KEYS[m[1]] = envValue(m[2]);
}
const Q = loadQuestions(ROOT);
const qText = Object.fromEntries([...Q.A, ...Q.B].map((q) => [q.id, q.question]));
const OLD = loadOld(Q);
// Deviations D3(3)/D4(1)-(3): one paid process per study at a time (the study lock is taken BEFORE the marker is read
// and held until exit), no start while a reservation's outcome is unknown, one reservation per study, one process per
// run directory. Locks are released on exit, Ctrl-C and termination.
const releases = [];
releaseOnExit(releases);
try { releases.push(acquireLockD4(STUDY_LOCK, { what: `freshness-001 paid run on ${RUN_DIR}` })); } catch (e) { console.error(e.message); process.exit(1); }
{ const pend = checkPendingReservation(PENDING); if (pend) { console.error(pend); process.exit(1); } }
{ const markErr = checkStudyMarker(STUDY_MARKER, RUN_DIR, { secondRun: has("--second-run") }); if (markErr) { console.error(markErr); process.exit(1); } }
try { releases.push(acquireLockD4(path.join(RUN_DIR, ".lock"), { what: "this run directory" })); } catch (e) { console.error(e.message); process.exit(1); }
const runner = createRunner({ runDir: RUN_DIR, keys: KEYS, log });
const QS = { F: Q.B, G: Q.A };
// Deviation D3(5): a transcript feeds the next paid stage only if it holds every registered slot exactly once.
const requireSlots = (problems, what) => { if (problems.length) { console.error(`${what} does not hold exactly the registered slots (Deviation D3(5)): ${problems.length} problem(s), first: ${problems.slice(0, 5).join("; ")}`); console.error("Stopped before any spend in this stage."); process.exit(1); } };
try {
  reserveLedgerOnce(KEYS);
  if (has("--preflight")) {
    const late = new Date().toISOString() >= `${STUDY_DAY}T22:30:00Z` && new Date().toISOString().slice(0, 10) === STUDY_DAY;
    if (late) console.warn(`WARNING: it is after 22:30 UTC on ${STUDY_DAY}. Utility v2 took about 30 minutes from elicitation to judging; a run that crosses midnight UTC is flagged as off-day (Deviation D3(6)).`);
    const r = await runner.preflight(OLD.resolved_then);
    recordGate(RUN_DIR, "preflight.json");
    for (const x of r.rows.sort((a, b) => a.role.localeCompare(b.role))) console.log(`${x.pass && x.listed ? "ok  " : "FAIL"} ${x.role.padEnd(34)} ${x.model_id.padEnd(22)} listed=${x.listed} resolved=${x.resolved} ${x.error ? "error=" + x.error : ""}`);
    console.log(`identity: ${r.identity.all_same ? "every peer resolves as on 13 Nov" : "CHANGED: " + r.identity.consequence}`);
    console.log(`preflight ${r.all_pass ? "PASSED" : "FAILED"}; spent $${r.spend.spent_usd.toFixed(4)}`);
    process.exit(r.all_pass ? 0 : 1);
  }
  gate("preflight.json");
  if (has("--probe")) { const p = await runner.probe(Q.probe, OLD.probe[Q.probe.id]); recordGate(RUN_DIR, "probe.json"); console.log(JSON.stringify(p, null, 1)); process.exit(p.decision === "GO" ? 0 : 1); }
  gate("probe.json");
  const stage = val("--stage");
  const elicFile = (s) => runner.F(s === "F" ? "elicitation-F-new.jsonl" : "elicitation-G-current.jsonl");
  if (stage === "elicit") {
    const out = await runner.elicitAll(["F", "G"].map((S) => ({ questions: QS[S], file: elicFile(S) })));
    ["F", "G"].forEach((S, i) => console.log(`${S} elicitation ${out[i].length}/${N_QUESTIONS * B_PEERS.length}; absent ${out[i].filter((r) => r.absent).length}; truncated ${out[i].filter((r) => r.truncated).length}`));
    console.log(`spent $${runner.guard.spentUsd.toFixed(4)}`);
  } else if (stage === "consumers") {
    requireSlots(auditRun({ runDir: RUN_DIR, QS, readJsonl, stages: ["elicit"] }), "The elicitation transcripts");
    const em = {};
    for (const S of ["F", "G"]) {
      const rows = readJsonl(elicFile(S));
      if (rows.length < N_QUESTIONS * B_PEERS.length) { console.error(`${S} elicitation is not complete.`); process.exit(1); }
      em[S] = runner.elicitedMap(rows);
    }
    const peersFor = {
      F: { old: (q, lab) => peersOld(OLD.answers[q.id], lab), new: (q, lab) => peersForB(em.F[q.id], lab) },
      G: { stored: (q, lab) => peersForA(q, lab), current: (q, lab) => peersForB(em.G[q.id], lab) },
    };
    const out = await runner.consumersAll(["F", "G"].map((S) => ({ substudy: S, questions: QS[S], peersFor: peersFor[S], file: runner.F(`consumers-${S}.jsonl`) })));
    ["F", "G"].forEach((S, i) => console.log(`${S}: ${out[i].length}/${N_QUESTIONS * CONSUMERS.length} instances, failed ${out[i].filter((r) => r.status !== "ok").length}`));
    console.log(`spent $${runner.guard.spentUsd.toFixed(4)}`);
  } else if (stage === "judges") {
    requireSlots(auditRun({ runDir: RUN_DIR, QS, readJsonl, stages: ["consumers"] }), "The consumer transcripts");
    const inst = {};
    for (const S of ["F", "G"]) {
      inst[S] = readJsonl(runner.F(`consumers-${S}.jsonl`));
      if (inst[S].length < N_QUESTIONS * CONSUMERS.length) { console.error(`consumers-${S} is not complete.`); process.exit(1); }
    }
    const out = await runner.judgesAll(COMPARISONS.map((c) => ({ comparisonId: c.id, instances: inst[c.substudy], questionText: (qid) => qText[qid], file: runner.F(judgesFile(c.id)) })));
    COMPARISONS.forEach((c, i) => console.log(`${c.id}: judged ${out[i].length}; failed ${out[i].filter((r) => r.status !== "ok").length}`));
    console.log(`spent $${runner.guard.spentUsd.toFixed(4)}`);
  } else if (stage === "similarity") {
    requireSlots(auditSlots("elicitation-F-new.jsonl", readJsonl(elicFile("F")), elicitationKeys(QS.F), { requireAttempts: (r) => Array.isArray(r.attempts) && r.attempts.length > 0 }), "F's elicitation transcript");
    const em = runner.elicitedMap(readJsonl(elicFile("F")));
    const pairs = [];
    for (const [qid, byModel] of Object.entries(OLD.answers)) for (const [m, a] of Object.entries(byModel)) if (em[qid]?.[m]?.text) pairs.push({ qid, model_id: m, old: a.text, new: em[qid][m].text });
    const { embedPairs } = await import("./lib/freshness-001-similarity.mjs");
    const out = await embedPairs(pairs, { key: KEYS.OPENAI_API_KEY, guard: runner.guard, journal: runner.journal }); // D4 revision 5
    fs.writeFileSync(runner.F("similarity.json"), JSON.stringify(out, null, 1) + "\n"); runner.saveSpend();
    console.log(`similarity: mean ${out.summary.mean.toFixed(3)} over ${out.summary.n} pairs; spent $${runner.guard.spentUsd.toFixed(4)}`);
  } else { console.error("unknown mode; see --help"); process.exit(2); }
} catch (e) {
  if (e instanceof HaltError) { runner.saveSpend(); console.error(`HALTED: ${e.message}`); process.exit(3); }
  throw e;
}
