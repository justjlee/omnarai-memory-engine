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
//
// Transcripts go to analysis/freshness-001/run/ (override with --run-dir). Every stage resumes where it stopped.
// No paid call starts before 2026-12-13 UTC (the design's 30-day gap). Spend: every call reserves its worst case
// first (input bounded by bytes); no call starts that could take the study past $30, and a call billed above its own
// reservation halts the run (exit 3, HALTED, permanent for the run directory). The
// first paid step reserves $30 on the engine's shared 30-day ledger (scripts/budget-preflight.mjs), once.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { envValue } from "./lib/env-value.mjs";
import { B_PEERS, CEILING_USD, N_QUESTIONS, COMPARISONS, CONSUMERS, HaltError, peersForA, peersForB, peersOld, freezeOldAnswers, checkFrozen, sha256, costUsd, STUDY_DAY } from "./lib/freshness-001-core.mjs";
import { createRunner, loadQuestions, analyseRun, readJsonl, judgesFile } from "./lib/freshness-001-run.mjs";
import { checkPinnedInputs, checkOldKeys, d2Descriptives, runDayCheck, d2Markdown } from "./lib/freshness-001-d2.mjs";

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

function reserveLedgerOnce(keys) {
  const f = path.join(RUN_DIR, "ledger.json");
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  // The ledger is private storage since DL-0043 (2026-11-23): both tokens are needed.
  if (!keys.BLOB_READ_WRITE_TOKEN || !keys.PRIVATE_BLOB_READ_WRITE_TOKEN) { console.error("--env-file needs BLOB_READ_WRITE_TOKEN and PRIVATE_BLOB_READ_WRITE_TOKEN to reserve on the shared ledger, so nothing is spent."); process.exit(1); }
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(CEILING_USD), "--label", `freshness-001 study (ceiling $${CEILING_USD})`], { stdio: "inherit", env: { ...process.env, BLOB_READ_WRITE_TOKEN: keys.BLOB_READ_WRITE_TOKEN, PRIVATE_BLOB_READ_WRITE_TOKEN: keys.PRIVATE_BLOB_READ_WRITE_TOKEN }, cwd: ROOT });
  if (r.status !== 0) { console.error("shared ledger refused the reservation: nothing spent."); process.exit(1); }
  const rec = { reserved_usd: CEILING_USD, at: new Date().toISOString(), label: "freshness-001 study" };
  fs.mkdirSync(RUN_DIR, { recursive: true });
  fs.writeFileSync(f, JSON.stringify(rec, null, 1) + "\n");
  return rec;
}

function resultsMarkdown(res, spend) {
  const L = [];
  const f3 = (x) => (x == null ? "n/a" : x.toFixed(3));
  L.push("# Freshness 001: results", "", `Generated ${new Date().toISOString()} by \`node scripts/freshness-001.mjs --analyse\`. Rules: docs/freshness-001-preregistration.md §3–§4.`, "");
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
  const res = analyseRun(RUN_DIR);
  const simF = path.join(RUN_DIR, "similarity.json");
  if (fs.existsSync(simF)) res.similarity = JSON.parse(fs.readFileSync(simF, "utf8")).summary;
  const spendF = path.join(RUN_DIR, "spend.json");
  const spend = fs.existsSync(spendF) ? JSON.parse(fs.readFileSync(spendF, "utf8")) : null;
  // Deviation D2(2)/(3): descriptive peer sets and lengths, and the run day's real gap. No verdict uses them.
  const consumerRows = ["consumers-F.jsonl", "consumers-G.jsonl"].map((n) => path.join(RUN_DIR, n)).filter((f) => fs.existsSync(f)).flatMap((f) => readJsonl(f));
  const day = runDayCheck(consumerRows);
  const d2 = fs.existsSync(OLD_FILE) ? d2Descriptives({ runDir: RUN_DIR, old: JSON.parse(fs.readFileSync(OLD_FILE, "utf8")), questionsA: loadQuestions(ROOT).A, readJsonl }) : null;
  fs.writeFileSync(path.join(RUN_DIR, "results.json"), JSON.stringify({ generated: new Date().toISOString(), ...res, spend, d2_descriptives: d2, run_day: day }, null, 1) + "\n");
  fs.writeFileSync(path.join(RUN_DIR, "results.md"), resultsMarkdown(res, spend) + (d2Markdown(d2, day).length ? "\n" + d2Markdown(d2, day).join("\n") : ""));
  if (day?.off_day) console.log(day.consequence);
  for (const c of res.cells) console.log(`${c.cell.padEnd(30)} first ${c.firstQs} / second ${c.secondQs} / tied ${c.tiedQs}  score ${c.score?.toFixed(3)} (≤ ${c.score_upper_95?.toFixed(3)})  holm=${c.p_holm.toFixed(4)}  → ${c.verdict}`);
  console.log(res.complete ? res.statements.flagship.join("\n") : `INCOMPLETE: ${res.completeness.missing.join("; ")}`);
  process.exit(0);
}
if (!has("--yes")) { console.error(`Paid modes need --yes (consent to spend; the study ceiling is $${CEILING_USD}).`); process.exit(2); }
const envFile = val("--env-file");
if (!envFile) { console.error("Paid modes need --env-file <path> (provider keys)."); process.exit(2); }
const KEYS = {};
for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "XAI_API_KEY", "DEEPSEEK_API_KEY", "BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"].includes(m[1])) KEYS[m[1]] = envValue(m[2]);
}
// Deviation D2(1): every pinned input must match, byte for byte, before anything is read or reserved.
const pinBad = checkPinnedInputs(ROOT);
if (pinBad.length) { for (const b of pinBad) console.error(`input does not match its registered sha256 (Deviation D2): ${b.file} expected ${b.expected.slice(0, 12)}… got ${b.got ? b.got.slice(0, 12) + "…" : "missing"}`); console.error("Stopped before any spend. Restore the registered files; do not regenerate them."); process.exit(1); }
const Q = loadQuestions(ROOT);
const qText = Object.fromEntries([...Q.A, ...Q.B].map((q) => [q.id, q.question]));
const OLD = loadOld(Q);
const runner = createRunner({ runDir: RUN_DIR, keys: KEYS, log });
const need = (file, test, msg) => { const f = path.join(RUN_DIR, file); if (!fs.existsSync(f) || !test(JSON.parse(fs.readFileSync(f, "utf8")))) { console.error(msg); process.exit(1); } };
const QS = { F: Q.B, G: Q.A };
try {
  reserveLedgerOnce(KEYS);
  if (has("--preflight")) {
    const r = await runner.preflight(OLD.resolved_then);
    for (const x of r.rows.sort((a, b) => a.role.localeCompare(b.role))) console.log(`${x.pass && x.listed ? "ok  " : "FAIL"} ${x.role.padEnd(34)} ${x.model_id.padEnd(22)} listed=${x.listed} resolved=${x.resolved} ${x.error ? "error=" + x.error : ""}`);
    console.log(`identity: ${r.identity.all_same ? "every peer resolves as on 13 Nov" : "CHANGED: " + r.identity.consequence}`);
    console.log(`preflight ${r.all_pass ? "PASSED" : "FAILED"}; spent $${r.spend.spent_usd.toFixed(4)}`);
    process.exit(r.all_pass ? 0 : 1);
  }
  need("preflight.json", (p) => p.all_pass, "Run --preflight first (it must pass).");
  if (has("--probe")) { const p = await runner.probe(Q.probe, OLD.probe[Q.probe.id]); console.log(JSON.stringify(p, null, 1)); process.exit(p.decision === "GO" ? 0 : 1); }
  need("probe.json", (p) => p.decision === "GO", "The cost probe must have run and said GO.");
  const stage = val("--stage");
  const elicFile = (s) => runner.F(s === "F" ? "elicitation-F-new.jsonl" : "elicitation-G-current.jsonl");
  if (stage === "elicit") {
    const out = await runner.elicitAll(["F", "G"].map((S) => ({ questions: QS[S], file: elicFile(S) })));
    ["F", "G"].forEach((S, i) => console.log(`${S} elicitation ${out[i].length}/${N_QUESTIONS * B_PEERS.length}; absent ${out[i].filter((r) => r.absent).length}; truncated ${out[i].filter((r) => r.truncated).length}`));
    console.log(`spent $${runner.guard.spentUsd.toFixed(4)}`);
  } else if (stage === "consumers") {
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
    const inst = {};
    for (const S of ["F", "G"]) {
      inst[S] = readJsonl(runner.F(`consumers-${S}.jsonl`));
      if (inst[S].length < N_QUESTIONS * CONSUMERS.length) { console.error(`consumers-${S} is not complete.`); process.exit(1); }
    }
    const out = await runner.judgesAll(COMPARISONS.map((c) => ({ comparisonId: c.id, instances: inst[c.substudy], questionText: (qid) => qText[qid], file: runner.F(judgesFile(c.id)) })));
    COMPARISONS.forEach((c, i) => console.log(`${c.id}: judged ${out[i].length}; failed ${out[i].filter((r) => r.status !== "ok").length}`));
    console.log(`spent $${runner.guard.spentUsd.toFixed(4)}`);
  } else if (stage === "similarity") {
    const em = runner.elicitedMap(readJsonl(elicFile("F")));
    const pairs = [];
    for (const [qid, byModel] of Object.entries(OLD.answers)) for (const [m, a] of Object.entries(byModel)) if (em[qid]?.[m]?.text) pairs.push({ qid, model_id: m, old: a.text, new: em[qid][m].text });
    const { embedPairs } = await import("./lib/freshness-001-similarity.mjs");
    const out = await embedPairs(pairs, { key: KEYS.OPENAI_API_KEY, guard: runner.guard });
    fs.writeFileSync(runner.F("similarity.json"), JSON.stringify(out, null, 1) + "\n"); runner.saveSpend();
    console.log(`similarity: mean ${out.summary.mean.toFixed(3)} over ${out.summary.n} pairs; spent $${runner.guard.spentUsd.toFixed(4)}`);
  } else { console.error("unknown mode; see --help"); process.exit(2); }
} catch (e) {
  if (e instanceof HaltError) { runner.saveSpend(); console.error(`HALTED: ${e.message}`); process.exit(3); }
  throw e;
}
