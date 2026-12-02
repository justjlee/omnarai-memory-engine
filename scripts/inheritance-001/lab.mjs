#!/usr/bin/env node
// Inheritance study 001 — one command-line entry point. Run it under the engine's hermetic loader:
//
//   node --import ./scripts/lib/register-mem-blob.mjs scripts/inheritance-001/lab.mjs <command> [options]
//   (or simply: node scripts/inheritance-001/demo.mjs — which does exactly that for the demo)
//
// Offline commands ($0, no network — the guard below refuses every socket):
//   demo [--world W] [--out DIR]          run the full offline pipeline and write plan/snapshot/trials/summary/REPORT
//   summarize --out DIR                   re-derive summary.json + REPORT.md from a run directory's records
//   verify --out DIR                      tamper check: every record sealed, every record in the hash chain
//   validate-instrument [--seeds N]       run every synthetic world over N seeds; detection and false-positive rates
//   budget [--study S]                    projected calls and dollars for a pilot (stand-in families); S = pilot-001
//                                         (default, writes pilot/PILOT-BUDGET.md) or pilot-002 (pilot/PILOT-002-BUDGET.md)
//   plan --world W --out FILE             write a demo plan only
// Gated commands (each takes --study pilot-001|pilot-002, default pilot-001; a sealed set, registration or approval made
// for one study is never accepted for another):
//   draw-sealed --out FILE [--exclude-sealed FILE]
//                                         draw the sealed held-out families from a fresh secret seed (FILE outside the repo),
//                                         never reusing a calibration op set, nor (if given) an earlier sealed set's
//   pilot-plan --sealed FILE --max-calls N --max-usd N
//                                         offline: the exact plan hash a live pilot with these caps would run, its projection,
//                                         and the public registries the preregistration needs (no sealed content printed)
//   run-models --sealed FILE --approval FILE --out DIR [--live --yes --experiment ID --max-usd N --max-calls N]
//                                         REFUSES unless every live-run condition holds (see lib/adapters.mjs)
//   probe [--probe ID] [--out DIR]        stage-0 calibration probe (default: the latest, IS1-PROBE-CAL-002): offline it
//                                         prints the plan, hash, per-model bounds and worst-case cost;
//         --live --yes --experiment ID --max-usd N --max-calls N --approval FILE --env-file FILE --out DIR
//                                         runs it (arm A, public calibration families) under the same gate, minus registration
import { mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync, appendFileSync } from "node:fs";
import { join, resolve, dirname, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { installNetworkGuard, guardState } from "./lib/hermetic.mjs";
import { runDemo, summarizeDir } from "./lib/pipeline.mjs";
import { verifyRunDir, exportRun } from "./lib/store.mjs";
import { buildPlan, outputCapFor } from "./lib/plan.mjs";
import { runStudy } from "./lib/runner.mjs";
import { createMemoryLabStore } from "./lib/store.mjs";
import { createMockAdapter } from "./lib/mock-model.mjs";
import { analyze } from "./lib/analyze.mjs";
import { simulatePower } from "./lib/stats.mjs";
import { demoStudy, WORLDS } from "./fixtures/worlds.mjs";
import { pilotStudy, projectionFamilies, PILOT_MODELS, SEALED_DRAW } from "./fixtures/pilot-001.mjs";
import * as PILOT_001 from "./fixtures/pilot-001.mjs";
import * as PILOT_002 from "./fixtures/pilot-002.mjs";
import { replaySpend } from "./lib/cap-replay.mjs";
import { VERIFIER } from "./lib/verify.mjs";
import { ORACLE } from "./lib/oracle.mjs";
import { drawFamilySet, setKey } from "./lib/families.mjs";
import { familyRecord } from "./lib/tasks.mjs";
import { checkLiveAuthorization, createLiveAdapter, createSpendGuard, remainingCaps, callWithRetries } from "./lib/adapters.mjs";
import { loadRun, buildResendPlan, runResend, summarizeResend } from "./lib/resend.mjs";
import { priceFor, PRICES_AS_OF } from "./lib/prices.mjs";
import { envValue } from "../lib/env-value.mjs";
import { buildProbe, runProbe, renderProbe, PROBES, LATEST_PROBE_ID, DEFAULT_PROBE_ID, calibrationOpSets } from "./lib/probe.mjs";
import { capFor, CAPS_READ_ON } from "./lib/caps.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const RESEARCH = join(ROOT, "research/inheritance-001");
const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (name, dflt = undefined) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : dflt; };
const insideRepo = (p) => { const r = relative(ROOT, resolve(p)); return !r.startsWith("..") && !isAbsolute(r); };
const out = (...a) => process.stdout.write(a.join(" ") + "\n");

// Each pilot has its own fixture, budget page, registration file and sealed set. Pilot 001 keeps its original paths.
const STUDIES = {
  "pilot-001": { fixture: PILOT_001, studyId: "IS1-STUDY-PILOT-001", budgetFile: "PILOT-BUDGET.md", projectionFile: "pilot-projection.json", registrationFile: "registration.json" },
  "pilot-002": { fixture: PILOT_002, studyId: PILOT_002.STUDY_ID, budgetFile: "PILOT-002-BUDGET.md", projectionFile: "pilot-002-projection.json", registrationFile: "registration-002.json" },
};
const STUDY_COMMANDS = ["budget", "draw-sealed", "pilot-plan", "run-models"];
const studyKey = opt("--study", "pilot-001");
if (STUDY_COMMANDS.includes(cmd) && !Object.hasOwn(STUDIES, studyKey)) { out(`unknown --study ${studyKey}; known: ${Object.keys(STUDIES).join(", ")}`); process.exit(2); }
const S = STUDIES[studyKey];
// A sealed set names the study it was drawn for (Pilot 001's predates that and names none); the fixture decides what it
// accepts (Pilot 002 refuses anything not drawn for it). → { study } or { refused }
function sealedStudyFor(sealed, opts) {
  if (sealed.study_id && sealed.study_id !== S.studyId) return { refused: `the sealed set was drawn for ${sealed.study_id}, not ${S.studyId}` };
  try { return { study: S.fixture.sealedPilotStudy(sealed, opts) }; } catch (e) { return { refused: e.message }; }
}

const OFFLINE = ["demo", "summarize", "verify", "validate-instrument", "budget", "plan", "draw-sealed", "pilot-plan", "continuation"];
// `continuation evidence --live` is the only continuation path that may reach a provider; every other one stays offline.
const continuationLive = cmd === "continuation" && argv[1] === "evidence" && argv.includes("--live");
if ((OFFLINE.includes(cmd) && !continuationLive) || ((cmd === "probe" || cmd === "resend") && !argv.includes("--live"))) installNetworkGuard();

async function demo() {
  const world = opt("--world", "positive-shared");
  const outDir = resolve(opt("--out", join(RESEARCH, "examples", `demo-${world}`)));
  const { report, verification, result } = await runDemo({ world, outDir, resamples: Number(opt("--resamples", 2000)) });
  out(`Inheritance Study 001 — offline demo, world "${world}". NOT EVIDENCE: a deterministic mock in a synthetic world.`);
  out(`  ${result.store.list("trial").length} trials, ${result.store.list("artifact").length} artifacts, ${result.store.list("snapshot").length} snapshots; spend $0; network attempts blocked: ${guardState.blocked.length}`);
  out(`  primary C−A+ = ${report.primary.estimate} [${report.primary.ci_low}, ${report.primary.ci_high}] (${report.primary.classification}); ratchet claim permitted: ${report.ratchet.claim_permitted}`);
  out(`  flags: ${report.flags.map((f) => f.code).join(", ") || "none"}`);
  out(`  tamper check: ${verification.ok ? "intact" : "FAILED " + verification.problems.slice(0, 3).join("; ")}`);
  out(`  outputs: ${outDir}/{plan.json, snapshot.json, trials.jsonl, summary.json, REPORT.md, events.ndjson}`);
  if (!verification.ok || guardState.blocked.length) process.exit(1);
}

async function validateInstrument() {
  const seeds = Number(opt("--seeds", 20));
  const resamples = Number(opt("--resamples", 500));
  const outDir = resolve(opt("--out", join(RESEARCH, "examples", "instrument-validation")));
  const rows = {};
  for (const world of Object.keys(WORLDS)) {
    const tally = {};
    for (let s = 1; s <= seeds; s++) {
      const { study, mockWorld } = demoStudy({ world, seed: 1000 + s, resamples });
      const r = await runStudy({ study, adapter: createMockAdapter(mockWorld) });
      const L = (k) => r.store.list(k);
      const { report } = analyze({ study: L("study")[0], plan: r.plan, trials: L("trial"), snapshots: L("snapshot"), artifacts: L("artifact"), evaluations: L("evaluation"), runs: L("run") });
      for (const [k, c] of Object.entries(report.contrasts.pooled)) {
        const t = (tally[k] ||= { positive: 0, negative: 0, "null-or-inconclusive": 0, "no-interval": 0, estimates: [] });
        t[c.classification]++; t.estimates.push(c.estimate);
      }
    }
    rows[world] = { truth: WORLDS[world].truth, seeds, contrasts: Object.fromEntries(Object.entries(tally).map(([k, t]) => [k, { positive_rate: +(t.positive / seeds).toFixed(3), negative_rate: +(t.negative / seeds).toFixed(3), null_rate: +(t["null-or-inconclusive"] / seeds).toFixed(3), mean_estimate: +(t.estimates.reduce((a, b) => a + b, 0) / seeds).toFixed(4) }])) };
    out(`  ${world}: C−A+ positive ${rows[world].contrasts["C-A+"].positive_rate}, negative ${rows[world].contrasts["C-A+"].negative_rate}; C−E positive ${rows[world].contrasts["C-E"].positive_rate}; E−A positive ${rows[world].contrasts["E-A"].positive_rate}`);
  }
  const power = [];
  for (const families of [8, 16, 24, 32]) for (const effect of [0, 0.1, 0.15, 0.2]) power.push(simulatePower({ families, tasksPerFamily: 3, consumers: 2, baseRate: 0.4, effect, familySd: 0.1, sims: 300, resamples: 300, seed: families * 100 + Math.round(effect * 100) }));
  mkdirSync(outDir, { recursive: true });
  const result = { note: "Synthetic worlds with known truth. Rates are over seeds (different tasks and mock orderings). Mock outcomes: NOT evidence about any model.", seeds, resamples, worlds: rows, power_parametric: power };
  writeFileSync(join(outDir, "instrument-validation.json"), JSON.stringify(result, null, 2) + "\n");
  const keys = ["C-A+", "C-A", "C-B", "C-D", "C-E", "A+-A", "E-A"];
  const md = [
    "# Instrument validation (synthetic worlds, NOT evidence)", "",
    `Each world fixes the true answer; the instrument is run ${seeds} times per world (different seeds → different tasks and mock orderings) without being told the world. Cells: share of runs whose 95% family-cluster interval was entirely above 0 / entirely below 0.`, "",
    `| World | Truth | ${keys.join(" | ")} |`, `|---|---|${keys.map(() => "---").join("|")}|`,
    ...Object.entries(rows).map(([w, r]) => `| ${w} | ${r.truth} | ${keys.map((k) => `${r.contrasts[k].positive_rate} / ${r.contrasts[k].negative_rate}`).join(" | ")} |`),
    "", "Reading it: in `inert` every contrast except those involving A+ has a true value of 0, so its positive/negative rates are the false-positive rate (expect about 0.025 each side, plus Monte Carlo noise at this number of seeds).", "",
    "## Parametric power of the cluster interval (Bernoulli outcomes, family random effect sd 0.1, base rate 0.4, 3 tasks × 2 consumers per family)", "",
    "| Held-out families | True effect | Power (interval above 0) | Wrong-sign rate |", "|---:|---:|---:|---:|",
    ...power.map((p) => `| ${p.families} | ${p.true_effect} | ${p.power} | ${p.wrong_sign_rate} |`), "",
  ].join("\n");
  writeFileSync(join(outDir, "INSTRUMENT-VALIDATION.md"), md);
  out(`  wrote ${outDir}/INSTRUMENT-VALIDATION.md`);
}

async function budget() {
  return studyKey === "pilot-002" ? budget002() : budget001();
}

// Pilot 001's page (registered plan 4a2364af…): unchanged, so `budget` with no --study still reproduces PILOT-BUDGET.md.
function budget001() {
  const families = projectionFamilies();
  const study = pilotStudy({ families, salt: "public-projection-only" });
  const { plan } = buildPlan(study);
  const outDir = resolve(opt("--out", join(RESEARCH, "pilot")));
  mkdirSync(outDir, { recursive: true });
  const probePlan = buildProbe().plan;
  const calibCalls = probePlan.calls.length, calibUsd = probePlan.projection.usd_worst;
  const P = plan.projection;
  const power = [0.1, 0.15, 0.2].map((effect) => simulatePower({ families: 8, tasksPerFamily: 3, consumers: 2, baseRate: 0.4, effect, sims: 400, resamples: 400, seed: 8 + effect * 100 }));
  // A probe that has already run was approved and reserved on its own, so it is not part of the pilot's cap.
  const probeRan = /^ran /.test(PROBES[LATEST_PROBE_ID].status);
  const capUsd = Math.ceil((P.usd_worst_first_attempts + (probeRan ? 0 : calibUsd)) * 1.25);
  const capCalls = P.calls_max_with_retries + (probeRan ? 0 : calibCalls);
  const proj = { projection_only: true, stand_in_families: "public draw 'public-projection-only' — the sealed set is drawn at registration", plan_sha256_of_projection: plan.plan_sha256, steps_per_family: SEALED_DRAW.steps, calibration_stage: { probe: probePlan.study_id, plan_sha256: probePlan.plan_sha256, calls: calibCalls, usd_worst: calibUsd }, projection: P, blocks: plan.blocks.length, producer_calls: plan.producer_calls.length, proposed_caps: { calls: capCalls, usd: capUsd }, output_bounds: plan.models.map((m) => { const c = capFor(m.model_id); return { model_id: m.model_id, field: c?.cap_field ?? null, enforced: c?.cap_enforced ?? false, controls: c?.controls ?? null, status: c?.status ?? "no entry" }; }), power_at_8_families: power };
  writeFileSync(join(outDir, "pilot-projection.json"), JSON.stringify(proj, null, 2) + "\n");
  const money = (x) => (x === null ? "unknown" : `$${x.toFixed(2)}`);
  const ctl = (c) => (c ? Object.entries(c).map(([k, v]) => `\`${k}: ${JSON.stringify(v).replace(/"/g, "")}\``).join(", ") : "—");
  const md = [
    "# Pilot 001: projected calls and dollars (PROJECTION, nothing has been spent)", "",
    `Prices: ${PRICES_AS_OF}; priced for a run on ${study.price_date} (Gemini 4 Carbon's higher December price). Output caps: ${study.params.max_output_tokens} tokens per call${study.params.max_output_tokens_by_model ? ` (${Object.entries(study.params.max_output_tokens_by_model).map(([m, v]) => `\`${m}\`: ${v}`).join(", ")}, raised by probe 2's pre-committed output-cap rule)` : ""}, each a bound its provider documents as covering all billed output, reasoning included. Expected output per call is each model's measured mean in calibration probe 2 (arm A, 4-step tasks), rounded up; Gemini's calls that stopped at 3,000 are counted at 4,500. Producers' and inheriting arms' outputs may run longer than arm A; the worst case does not depend on this. Input tokens are estimated at 4 characters per token, then scaled by the largest real/estimated ratio probe 2 measured per model (Claude about 1.55). Timeouts: 600 s, and a call that times out is charged at its worst case.`, "",
    "## Design", "",
    `- One transition: generation-0 producers (${PILOT_MODELS.producers.map((m) => `\`${m.model_id}\``).join(", ")}) → generation-1 consumers (${PILOT_MODELS.consumers.map((m) => `\`${m.model_id}\``).join(", ")}). No producer family is a consumer family. \`grok-4.7\` left the panel on 2026-11-20: xAI documents no request field that bounds its reasoning tokens (see PROVIDER-CAPS.md).`,
    `- Task families are ${SEALED_DRAW.steps}-step compositions (probe 1 found 3-step families too easy for the one fully measured consumer). The sealed draw excludes every calibration family's op set.`,
    `- ${families.filter((f) => f.role === "work").length} work families × ${study.tasks.per_work_family} tasks × ${PILOT_MODELS.producers.length} producers = ${plan.producer_calls.filter((c) => c.kind === "work").length} producer calls, plus ${plan.producer_calls.filter((c) => c.kind === "placebo").length} placebo-domain producer calls.`,
    `- ${families.filter((f) => f.role === "eval-anchor").length} held-out families × ${study.tasks.per_eval_family} tasks × ${PILOT_MODELS.consumers.length} consumers = ${plan.blocks.length} paired blocks × 6 arms = ${plan.blocks.length * 6} consumer calls. No ablations in this pilot.`,
    `- Stage 0 (before registration): calibration probe \`${probePlan.study_id}\`, arm A only, ${calibCalls} calls on public calibration families with this panel, worst case ${money(calibUsd)} (plan \`${probePlan.plan_sha256.slice(0, 12)}…\`): ${probeRan ? `**${PROBES[LATEST_PROBE_ID].status}**, approved and reserved on its own, so it is not part of the pilot cap below` : "not yet run"}.`, "",
    "## Per-call output bounds (checked by the live gate)", "",
    "| Model | Bound field | Cap per call | Reasoning controls sent | Documented status |", "|---|---|---:|---|---|",
    ...plan.models.map((m) => { const c = capFor(m.model_id); return `| \`${m.model_id}\` | \`${c?.cap_field ?? "none"}\` | ${outputCapFor(study.params, m.model_id)} | ${ctl(c?.controls)} | ${c?.status ?? "no entry: refused"} |`; }),
    "", `Docs read on ${CAPS_READ_ON}; sources and quotes in \`PROVIDER-CAPS.md\`.`, "",
    "## Money", "",
    "| Model | Role | Calls | Tokens in | Out (expected) | Out (cap) | $/M in, out | Expected | Worst (first attempts) | Worst (with retries) |", "|---|---|---:|---:|---:|---:|---|---:|---:|---:|",
    ...P.models.map((m) => `| \`${m.model_id}\` | ${Object.keys(m.by_kind).join(", ")} | ${m.calls} | ${m.tokens_in} | ${m.tokens_out_expected} | ${m.tokens_out_max} | ${m.price_per_m ? `${m.price_per_m.in}, ${m.price_per_m.out}` : "unknown"} | ${money(m.usd_expected)} | ${money(m.usd_worst_first_attempts)} | ${money(m.usd_worst_with_retries)} |`),
    `| **Total** | | **${P.calls_first_attempt}** (≤ ${P.calls_max_with_retries} with retries) | | | | | **${money(P.usd_expected)}** | **${money(P.usd_worst_first_attempts)}** | **${money(P.usd_worst_with_retries)}** |`, "",
    `Proposed hard caps for approval: **${capCalls} calls** and **$${capUsd}** (worst case of first attempts${probeRan ? "" : " plus the probe"}, plus 25%; the A+ arm's larger allowance is included). The spend guard stops before any call whose worst case would cross the cap, a timed-out call is charged at its worst case, and the shared $95 ledger reserve must also succeed. Retries happen only on rate limits and server errors, never on timeouts.`, "",
    "## What this pilot can and cannot show", "",
    "- It can show whether the machinery works on real providers (returned ids, usage, refusals, timeouts) and give first, descriptive estimates of C−A+, C−E, C−B and C−D.",
    "- It cannot confirm H1–H3: 8 held-out families is below the preregistered minimum of 10 clusters for inference, so every verdict is descriptive. It cannot test a ratchet at all (one transition).",
    "- Parametric power at 8 families (3 tasks × 2 consumers each, base rate 0.4):", "",
    "| True effect | Power | Wrong-sign rate |", "|---:|---:|---:|", ...power.map((p) => `| ${p.true_effect} | ${p.power} | ${p.wrong_sign_rate} |`), "",
  ].join("\n");
  writeFileSync(join(outDir, "PILOT-BUDGET.md"), md + "\n");
  out(`Pilot projection: ${P.calls_first_attempt} calls (≤ ${P.calls_max_with_retries} with retries) + ${calibCalls} probe calls; expected ${money(P.usd_expected)}, worst ${money(P.usd_worst_first_attempts)} (with retries ${money(P.usd_worst_with_retries)}); proposed cap $${capUsd}. Wrote ${outDir}/PILOT-BUDGET.md`);
}

// The cost of the Pilot 001 run that completed (attempt 2: 344 calls), as recorded in deviations.ndjson on 2026-11-20.
const PILOT_001_ATTEMPT_2_RECORDED_USD = 3.16;

async function budget002() {
  const F = PILOT_002;
  const families = F.projectionFamilies();
  const study = F.pilotStudy({ families, salt: "public-projection-only" });
  const { plan } = buildPlan(study);
  const outDir = resolve(opt("--out", join(RESEARCH, "pilot")));
  mkdirSync(outDir, { recursive: true });
  const P = plan.projection;
  const capUsd = Math.ceil(P.usd_worst_first_attempts * 1.25);
  const capCalls = P.calls_max_with_retries;
  const probes = F.CALIBRATION.probes.map((id) => ({ id, status: PROBES[id].status, plan_sha256: PROBES[id].plan_sha256 }));
  const nCons = F.PILOT_MODELS.consumers.length, perEval = study.tasks.per_eval_family;
  const power = [0.1, 0.15, 0.2].map((effect) => simulatePower({ families: 8, tasksPerFamily: perEval, consumers: nCons, baseRate: 0.4, effect, sims: 400, resamples: 400, seed: 8 + effect * 100 }));
  // What smaller caps would do: an offline replay through the real spend guard (lib/cap-replay.mjs), $0.
  const capsShown = [...new Set([6, 6.5, 7, 8, capUsd])].sort((a, b) => a - b);
  const replays = [];
  for (const m of [1, 1.25, 1.5]) {
    const r = await replaySpend(study, { outputMultiplier: m });
    replays.push({ output_multiplier: m, usd_total: r.usd_total, min_cap_to_finish: r.min_cap_to_finish, at_caps: capsShown.map((c) => r.atCap(c)) });
  }
  const p1Replay = await replaySpend(PILOT_001.pilotStudy({ families: PILOT_001.projectionFamilies(), salt: "public-projection-only" }), { outputMultiplier: 1 });
  const proj = { projection_only: true, study_id: plan.study_id, stand_in_families: "public draw 'public-projection-only' (the same stand-in as Pilot 001) — the sealed set is drawn at registration", plan_sha256_of_projection: plan.plan_sha256, steps_per_family: F.SEALED_DRAW.steps, producer_language: study.params.producer_language === true, calibration_stage: probes, projection: P, blocks: plan.blocks.length, producer_calls: plan.producer_calls.length, proposed_caps: { calls: capCalls, usd: capUsd }, output_bounds: plan.models.map((m) => { const c = capFor(m.model_id); return { model_id: m.model_id, field: c?.cap_field ?? null, enforced: c?.cap_enforced ?? false, controls: c?.controls ?? null, status: c?.status ?? "no entry" }; }), power_at_8_families: power, cap_replay: { note: "offline what-if on token counts through the real spend guard (lib/cap-replay.mjs); not a forecast of any model", runs: replays, pilot_001_same_replay_usd: p1Replay.usd_total, pilot_001_attempt_2_recorded_usd: PILOT_001_ATTEMPT_2_RECORDED_USD } };
  writeFileSync(join(outDir, S.projectionFile), JSON.stringify(proj, null, 2) + "\n");
  const money = (x) => (x === null ? "unknown" : `$${x.toFixed(2)}`);
  const ctl = (c) => (c ? Object.entries(c).map(([k, v]) => `\`${k}: ${JSON.stringify(v).replace(/"/g, "")}\``).join(", ") : "—");
  const prodIds = F.PILOT_MODELS.producers.map((m) => `\`${m.model_id}\``).join(", "), consIds = F.PILOT_MODELS.consumers.map((m) => `\`${m.model_id}\``).join(", ");
  const exp = study.params.expected_output_tokens_by_model, fac = study.params.input_token_factor_by_model;
  const cell = (a) => (a.completes ? `finishes (${money(a.usd_recorded)})` : `stops at ${a.calls_done}/${P.calls_first_attempt} calls; ${a.blocks_with_c_and_aplus}/${a.blocks} blocks have C and A+`);
  const md = [
    "# Pilot 002: projected calls and dollars (PROJECTION, nothing has been spent)", "",
    `**Status: proposed.** Built 2026-11-21 on xz's panel decision ("Yes, Gemini + GPT"). Not drawn, not registered, not approved, never run. Draft preregistration: \`${F.PREREGISTRATION_PATH}\`.`, "",
    `Prices: ${PRICES_AS_OF}; priced for a run on ${study.price_date} (Gemini 4 Carbon's higher December price). Output caps: ${study.params.max_output_tokens} tokens per call (${Object.entries(study.params.max_output_tokens_by_model).map(([m, v]) => `\`${m}\`: ${v}`).join(", ")}, raised by probe 2's pre-committed output-cap rule), each a bound its provider documents as covering all billed output, reasoning included. Expected output per call is each model's measured mean, rounded up to 100: \`claude-sonnet-5-5\` ${exp["claude-sonnet-5-5"]} (probe 2, arm A, 4-step), \`gemini-4-carbon\` ${exp["gemini-4-carbon"]} (probe 3) and \`gpt-6.1-sol\` ${exp["gpt-6.1-sol"]} (probe 4), the producers measured on the contribution request this pilot sends them. Input tokens are estimated at 4 characters per token, then scaled by the largest real/estimated ratio measured on the frame each model will see (${Object.entries(fac).map(([m, v]) => `\`${m}\` ${v}`).join(", ")}). Timeouts: ${study.params.timeout_ms / 1000} s, and a call that times out is charged at its worst case.`, "",
    "## Design", "",
    `- One transition: generation-0 producers (${prodIds}) → generation-1 consumer (${consIds}), the only consumer. No producer family is the consumer's family, so every inherited record is cross-family. Results speak only to Claude Sonnet 5.5 as an inheritor.`,
    "- What changed since Pilot 001, and why: Pilot 001 (registered d24005d) ran all 344 calls but could not test inheritance, because producers were never told the program step language: 0 of 51 producer records could be verified and arm C was empty (an instrument finding, not a null). Producers are now told the language (`params.producer_language`, `lib/language.mjs`); consumer frames (arms A to E) are unchanged. Producer probes 3 and 4 checked the fix before this pilot (their shares stay private). `deepseek-v4-pro` left the panel (its records did not verify with thinking off, and its thinking mode has no documented output bound); `gpt-6.1-sol` moved from consumer to producer.",
    `- Task families are ${F.SEALED_DRAW.steps}-step compositions. The sealed set is drawn from a fresh secret seed (\`lab.mjs draw-sealed --study pilot-002\`) and never reuses an op set from any calibration probe; given Pilot 001's sealed file (\`--exclude-sealed\`), it also avoids every Pilot 001 family.`,
    `- ${families.filter((f) => f.role === "work").length} work families × ${study.tasks.per_work_family} tasks × ${F.PILOT_MODELS.producers.length} producers = ${plan.producer_calls.filter((c) => c.kind === "work").length} producer calls, plus ${plan.producer_calls.filter((c) => c.kind === "placebo").length} placebo-domain producer calls.`,
    `- ${families.filter((f) => f.role === "eval-anchor").length} held-out families × ${perEval} tasks × ${nCons} consumer = ${plan.blocks.length} paired blocks × 6 arms = ${plan.blocks.length * 6} consumer calls (Pilot 001: 3 tasks × 2 consumers, the same 48 blocks). No ablations.`,
    `- Stage 0 (before registration): ${probes.map((p) => `\`${p.id}\`: ${p.status}`).join("; ")}. Each was approved and reserved on its own; none is part of this cap.`, "",
    "## Per-call output bounds (checked by the live gate)", "",
    "| Model | Bound field | Cap per call | Reasoning controls sent | Documented status |", "|---|---|---:|---|---|",
    ...plan.models.map((m) => { const c = capFor(m.model_id); return `| \`${m.model_id}\` | \`${c?.cap_field ?? "none"}\` | ${outputCapFor(study.params, m.model_id)} | ${ctl(c?.controls)} | ${c?.status ?? "no entry: refused"} |`; }),
    "", `Docs read on ${CAPS_READ_ON}; sources and quotes in \`PROVIDER-CAPS.md\`.`, "",
    "## Money", "",
    "| Model | Role | Calls | Tokens in | Out (expected) | Out (cap) | $/M in, out | Expected | Worst (first attempts) | Worst (with retries) |", "|---|---|---:|---:|---:|---:|---|---:|---:|---:|",
    ...P.models.map((m) => `| \`${m.model_id}\` | ${Object.keys(m.by_kind).join(", ")} | ${m.calls} | ${m.tokens_in} | ${m.tokens_out_expected} | ${m.tokens_out_max} | ${m.price_per_m ? `${m.price_per_m.in}, ${m.price_per_m.out}` : "unknown"} | ${money(m.usd_expected)} | ${money(m.usd_worst_first_attempts)} | ${money(m.usd_worst_with_retries)} |`),
    `| **Total** | | **${P.calls_first_attempt}** (≤ ${P.calls_max_with_retries} with retries) | | | | | **${money(P.usd_expected)}** | **${money(P.usd_worst_first_attempts)}** | **${money(P.usd_worst_with_retries)}** |`, "",
    `Proposed hard caps for approval: **${capCalls} calls** and **$${capUsd}** (worst case of first attempts plus 25%; the A+ arm's larger allowance is included). The spend guard stops before any call whose worst case would cross the cap, a timed-out call is charged at its worst case, and the shared $95 ledger must accept a reservation of the whole cap first. Retries happen only on rate limits and server errors, never on timeouts. The cap is part of the plan, so the plan hash xz approves fixes it.`, "",
    "## What a smaller cap would do (offline replay, not a forecast)", "",
    "The shared ledger holds each run's whole reservation for 30 days, and on 2026-11-21 it had about $6.58 of room (DECISIONS_REQUIRED.md D16). The same ledger pays for the site's Council, queries and longitudinal cron, so a reservation that fills the room pauses those until reservations age out. The spend guard does not stop at the worst case: it stops before any call whose worst case would carry the *recorded* spend past the cap. So a cap well below the worst case can still let the run finish when real outputs stay near the measured means. The table replays this pilot offline through the real spend guard, billing every call a multiple of its model's measured mean output (never past its cap; producers always leave verifiable records, so arm C carries a full context). A run that stops keeps everything it recorded before the stop, but a stopped pilot cannot be resumed: a re-run starts over.", "",
    `| Outputs vs measured means | Replay total | Smallest cap that finishes | ${capsShown.map((c) => `Cap ${money(c)}`).join(" | ")} |`, `|---|---:|---:|${capsShown.map(() => "---").join("|")}|`,
    ...replays.map((r) => `| ×${r.output_multiplier} | ${money(r.usd_total)} | ${money(r.min_cap_to_finish)} | ${r.at_caps.map(cell).join(" | ")} |`), "",
    `For calibration: the same replay predicts ${money(p1Replay.usd_total)} for Pilot 001's plan; Pilot 001's complete second attempt recorded ${money(PILOT_001_ATTEMPT_2_RECORDED_USD)} (deviations.ndjson). Pilot 001's arm C was empty, which kept its inputs small, so Pilot 002 need not come in as low.`, "",
    "## What this pilot can and cannot show", "",
    "- It can show whether producers told the language leave work a consumer can inherit, and give first, descriptive estimates of C−A+, C−E, C−B and C−D for one consumer family.",
    "- It speaks only to Claude Sonnet 5.5 as an inheritor. Every block is cross-family by construction, so H3 (the cross-family subset) is the same set of blocks as H1 here.",
    "- It cannot confirm H1–H3: 8 held-out families is below the preregistered minimum of 10 clusters for inference, so every verdict is descriptive. It cannot test a ratchet at all (one transition).",
    `- Parametric power at 8 families (${perEval} tasks × ${nCons} consumer each, base rate 0.4, an assumption, not a measured rate):`, "",
    "| True effect | Power | Wrong-sign rate |", "|---:|---:|---:|", ...power.map((p) => `| ${p.true_effect} | ${p.power} | ${p.wrong_sign_rate} |`), "",
  ].join("\n");
  writeFileSync(join(outDir, S.budgetFile), md + "\n");
  out(`Pilot 002 projection: ${P.calls_first_attempt} calls (≤ ${P.calls_max_with_retries} with retries); expected ${money(P.usd_expected)}, worst ${money(P.usd_worst_first_attempts)} (with retries ${money(P.usd_worst_with_retries)}); proposed cap $${capUsd}; at measured means the replay finishes under any cap ≥ ${money(replays[0].min_cap_to_finish)}. Wrote ${outDir}/${S.budgetFile}`);
}

function drawSealed() {
  const file = opt("--out");
  if (!file) { out("draw-sealed needs --out FILE (outside the repository)"); process.exit(2); }
  if (insideRepo(file)) { out(`REFUSED: ${file} is inside the repository. Sealed material must live outside it (e.g. Claude/omnarai-private/inheritance-001/).`); process.exit(2); }
  if (existsSync(file)) { out(`REFUSED: ${file} exists; sealed sets are never overwritten.`); process.exit(2); }
  // Never a family any calibration probe has already put in front of a model (op-set level, like the held-out split), and,
  // when an earlier sealed file is given, never one of its families either.
  const exclude = calibrationOpSets();
  const exclusions = { calibration_op_sets: exclude.size, earlier_sealed: [] };
  const earlierFile = opt("--exclude-sealed");
  if (earlierFile) {
    if (!existsSync(earlierFile)) { out(`REFUSED: ${earlierFile} does not exist. Nothing was drawn.`); process.exit(2); }
    if (insideRepo(realpathSync(earlierFile))) { out("REFUSED: the earlier sealed file is inside the repository. Nothing was drawn."); process.exit(2); }
    const prev = JSON.parse(readFileSync(earlierFile, "utf8"));
    const keys = (prev.families || []).filter((f) => f.domain === "str").map((f) => setKey(f.steps.map((s) => s.op)));
    if (!keys.length) { out("REFUSED: the earlier sealed file holds no families. Nothing was drawn."); process.exit(2); }
    for (const k of keys) exclude.add(k);
    exclusions.earlier_sealed.push({ study_id: prev.study_id ?? null, drawn_at: prev.drawn_at ?? null, op_sets: keys.length });
  }
  const seed = randomBytes(32).toString("hex"), salt = randomBytes(32).toString("hex");
  const families = drawFamilySet({ seed, ...S.fixture.SEALED_DRAW, exclude });
  const records = families.map((spec) => familyRecord(spec, { studyId: S.studyId, salt }));
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, JSON.stringify({ study_id: S.studyId, drawn_at: new Date().toISOString(), seed, salt, exclusions, families }, null, 2) + "\n", { mode: 0o600 });
  out(`Sealed set for ${S.studyId} written to ${file} (mode 600). Excluded: ${exclusions.calibration_op_sets} calibration op sets${exclusions.earlier_sealed.map((e) => `, ${e.op_sets} op sets of the sealed set drawn ${e.drawn_at ?? "earlier"}${e.study_id ? ` for ${e.study_id}` : ""}`).join("")}. Public commitments (safe to publish in the registration):`);
  for (const r of records) out(`  ${r.id} ${r.role} ${r.template_commitment_sha256}`);
}

function pilotPlanCmd() {
  const sealedFile = opt("--sealed");
  if (!sealedFile || !existsSync(sealedFile)) { out("pilot-plan needs --sealed FILE (from draw-sealed)"); process.exit(2); }
  if (insideRepo(realpathSync(sealedFile))) { out("REFUSED: the sealed file is inside the repository."); process.exit(2); }
  const sealed = JSON.parse(readFileSync(sealedFile, "utf8"));
  const { study, refused } = sealedStudyFor(sealed, { maxCalls: Number(opt("--max-calls", 0)), maxUsd: Number(opt("--max-usd", 0)) });
  if (refused) { out(`REFUSED: ${refused}`); process.exit(2); }
  const { plan } = buildPlan(study);
  const P = plan.projection;
  out(JSON.stringify({
    study_id: plan.study_id,
    ...(study.params.producer_language ? { producer_language: true } : {}),
    ...(sealed.exclusions ? { sealed_draw_exclusions: sealed.exclusions } : {}),
    plan_sha256: plan.plan_sha256,
    caps: plan.budget,
    calls_first_attempt: P.calls_first_attempt,
    calls_max_with_retries: P.calls_max_with_retries,
    usd_expected: P.usd_expected,
    usd_worst_first_attempts: P.usd_worst_first_attempts,
    models: plan.models,
    task_manifest_sha256: plan.task_manifest_sha256,
    family_template_commitments: plan.families.map((f) => ({ id: f.id, role: f.role, n_steps: f.n_steps, template_commitment_sha256: f.template_commitment_sha256 })),
    verifier_code_sha256: VERIFIER.code_sha256,
    oracle_code_sha256: ORACLE.code_sha256,
  }, null, 2));
}

const KEY_ENV = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY", xai: "XAI_API_KEY", deepseek: "DEEPSEEK_API_KEY" };

async function runModels() {
  const sealedFile = opt("--sealed"), approvalFile = opt("--approval"), outDir = opt("--out");
  const problems = [];
  if (!sealedFile || !existsSync(sealedFile)) problems.push("--sealed FILE (from draw-sealed) is required");
  else if (insideRepo(realpathSync(sealedFile))) problems.push("the sealed file is inside the repository");
  if (!outDir) problems.push("--out DIR for private results is required");
  else if (insideRepo(outDir)) problems.push("results of a live run are private until review: --out must be outside the repository");
  if (outDir && existsSync(join(resolve(outDir), "plan.json"))) problems.push("--out already holds a run; a new attempt writes to a new directory, never over an earlier one");
  if (problems.length) { out(`REFUSED: ${problems.join("; ")}`); process.exit(3); }
  const sealed = JSON.parse(readFileSync(sealedFile, "utf8"));
  // Each pilot has its own registration file; one registered for another study never counts.
  const regFile = join(RESEARCH, S.registrationFile);
  const registration = existsSync(regFile) ? JSON.parse(readFileSync(regFile, "utf8")) : { status: "draft_unregistered" };
  if (registration.status === "registered" && registration.study_id !== S.studyId) { out(`REFUSED: ${S.registrationFile} registers ${registration.study_id}, not ${S.studyId}. Nothing was reserved or called.`); process.exit(3); }
  const approval = approvalFile && existsSync(approvalFile) ? JSON.parse(readFileSync(approvalFile, "utf8")) : null;
  // The approved caps are part of the plan: the hash the approval names is the hash the run records.
  const { study, refused } = sealedStudyFor(sealed, { maxCalls: approval?.max_calls ?? 0, maxUsd: approval?.max_usd ?? 0, registration });
  if (refused) { out(`REFUSED: ${refused}. Nothing was reserved or called.`); process.exit(3); }
  const { plan } = buildPlan(study);
  const authorization = { approval, preregistration: registration, plan, planSha256: plan.plan_sha256, argv: process.argv, env: process.env };
  const missing = checkLiveAuthorization(authorization);
  if (missing.length) {
    out("REFUSED: no model was called and nothing was spent. Missing:");
    for (const m of missing) out(`  - ${m}`);
    out(`Plan ${plan.plan_sha256} projects ${plan.projection.calls_first_attempt} calls, worst case $${plan.projection.usd_worst_first_attempts}.`);
    process.exit(3);
  }
  // Every condition holds. Reserve the worst case on the shared ledger first (fails closed), then run.
  const envFile = opt("--env-file");
  const keys = {};
  // envValue: the engine's own reader (vercel env pull writes quoted values, some with a literal \n — see its header)
  if (!envFile || !existsSync(envFile)) { out("REFUSED: --env-file FILE with the provider keys is required. Nothing was reserved or called."); process.exit(3); }
  for (const line of readFileSync(envFile, "utf8").split("\n")) { const m = /^\s*([A-Z_]+)\s*=\s*(.*)$/.exec(line); if (m) keys[m[1]] = envValue(m[2]); }
  const needKeys = [...new Set(plan.models.map((m) => KEY_ENV[m.provider])), "BLOB_READ_WRITE_TOKEN"];
  const absent = needKeys.filter((k) => !keys[k]);
  if (absent.length) { out(`REFUSED: ${absent.join(", ")} not found in the env file. Nothing was reserved or called.`); process.exit(3); }
  // A re-run under the same approval names its earlier attempts; their recorded spend comes off every cap.
  const priorStates = [];
  for (const p of approval.prior_attempts || []) {
    const f = join(resolve(p.out_dir), "guard-state.json");
    if (!existsSync(f)) { out(`REFUSED: earlier attempt ${p.out_dir} has no guard-state.json; its spend cannot be counted. Nothing was reserved or called.`); process.exit(3); }
    priorStates.push(JSON.parse(readFileSync(f, "utf8")));
  }
  const caps = remainingCaps({ maxCalls: approval.max_calls, maxUsd: approval.max_usd, perProviderUsd: approval.per_provider_usd || {} }, priorStates);
  if (priorStates.length) out(`Earlier attempts: ${caps.prior.attempts}, $${caps.prior.usd} recorded, ${caps.prior.calls} calls. Left for this attempt: $${caps.maxUsd}, ${caps.maxCalls} calls.`);
  // The ledger reserve: a re-run whose approval names the reservation already made for this study does not reserve twice.
  const existing = approval.ledger_reservation;
  if (existing && existing.label === `inheritance-001 ${plan.study_id}` && Number(existing.usd) >= approval.max_usd) {
    out(`Ledger: using the reservation already made for this study ($${existing.usd}, ${existing.reserved_at}); nothing new reserved.`);
  } else {
    const reserve = spawnSync(process.execPath, [join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(approval.max_usd), "--label", `inheritance-001 ${plan.study_id}`], { env: { ...process.env, BLOB_READ_WRITE_TOKEN: keys.BLOB_READ_WRITE_TOKEN || "" }, stdio: "inherit" });
    if (reserve.status !== 0) { out("REFUSED: the shared budget ledger did not accept the reservation."); process.exit(3); }
  }
  const killFile = join(RESEARCH, "KILL");
  const guard = createSpendGuard({ maxCalls: caps.maxCalls, maxUsd: caps.maxUsd, perProviderUsd: caps.perProviderUsd, onDate: study.price_date, killSwitch: () => existsSync(killFile) });
  // Only the provider keys reach the adapter.
  const providerKeys = Object.fromEntries(Object.entries(keys).filter(([k]) => Object.values(KEY_ENV).includes(k)));
  const live = createLiveAdapter({ authorization, keys: providerKeys });
  // Every call is appended to calls.log.jsonl as it returns (metadata only, no model text), so the spend record survives
  // anything that happens later in the run.
  mkdirSync(resolve(outDir), { recursive: true });
  const callLog = join(resolve(outDir), "calls.log.jsonl");
  let n = 0;
  const adapter = { ...live, async call(req) {
    const r = await live.call(req);
    n++;
    appendFileSync(callLog, JSON.stringify({ n, at: new Date().toISOString(), tracing_id: req.tracing_id, model_id: req.model_id, max_output_tokens: req.max_output_tokens, returned: r.provider_returned_model_id ?? null, error: r.error?.code ?? null, usage: r.usage ?? null, stop: r.provider_response_metadata?.stop_reason || r.provider_response_metadata?.finish_reason || null, stop_details: r.provider_response_metadata?.stop_details ?? null, duration_ms: r.duration_ms ?? null }) + "\n");
    out(`  ${n} ${req.tracing_id} ${req.model_id} -> ${r.error ? r.error.code : "ok"} out=${r.usage?.out ?? "?"} (guard $${guard.state.usd.toFixed(4)})`);
    return r;
  } };
  // The caller holds the store, so a run that stops early (budget, kill switch, an unexpected error) is still exported.
  const store = createMemoryLabStore(), outputs = [];
  let result = null, failure = null;
  try {
    result = await runStudy({ study, adapter, guard, clock: () => new Date().toISOString(), timer: () => performance.now(), onProgress: (m) => out(`  [progress] ${m}`), store, outputs });
  } catch (e) {
    failure = { code: e.code || "ERROR", message: String(e.message).slice(0, 300) };
    out(`STOPPED EARLY: ${failure.code} ${failure.message}`);
  }
  exportRun(store, outDir, { plan: result?.plan ?? plan, sealed: { tasks: result?.sealed.tasks ?? [], outputs }, sealedDir: join(outDir, "sealed") });
  writeFileSync(join(resolve(outDir), "guard-state.json"), JSON.stringify({ ...guard.state, failure, finished_at: new Date().toISOString() }, null, 2) + "\n");
  if (result) {
    try { summarizeDir(outDir); } catch (e) { out(`summary failed (records are saved): ${String(e.message).slice(0, 200)}`); }
  }
  out(`Live run ${result ? "finished" : "STOPPED"}: ${guard.state.calls} calls, $${guard.state.usd.toFixed(4)} recorded (of which $${guard.state.assumedUsd.toFixed(4)} assumed for timeouts). Results (private): ${outDir}`);
  if (!result) process.exit(4);
}

async function probe() {
  const id = opt("--probe", DEFAULT_PROBE_ID);
  if (!Object.hasOwn(PROBES, id)) { out(`unknown probe ${id}; known: ${Object.keys(PROBES).join(", ")}`); process.exit(2); }
  const { plan, tasks, contexts } = buildProbe({ probe: PROBES[id] });
  const live = argv.includes("--live");
  const outDir = opt("--out");
  if (!live) {
    out(`Probe ${plan.study_id} (offline preview, nothing called; ${PROBES[id].status}): ${plan.calls.length} calls, arm ${plan.arm}, ${plan.families.length} public calibration families.`);
    out(`  plan_sha256 ${plan.plan_sha256}`);
    for (const m of plan.projection.by_model) { const c = capFor(m.model_id); out(`  ${m.model_id}${m.role ? ` (${m.role})` : ""}: ${m.calls} calls, worst case $${m.usd_worst}; bound ${c?.cap_field ?? "none"} = ${m.max_output_tokens_per_call ?? plan.params.max_output_tokens}${c ? `, ${c.cap_enforced ? "provider-enforced" : "NOT enforced"}` : ", no entry"}`); }
    out(`  worst case total $${plan.projection.usd_worst}; timeout ${plan.params.timeout_ms / 1000} s per call, timed-out calls charged at worst case`);
    if (outDir) { mkdirSync(resolve(outDir), { recursive: true }); writeFileSync(join(resolve(outDir), `${plan.study_id}-plan.json`), JSON.stringify(plan, null, 2) + "\n"); }
    return;
  }
  const approvalFile = opt("--approval"), envFile = opt("--env-file");
  const problems = [];
  if (!outDir || insideRepo(outDir)) problems.push("--out DIR outside the repository is required (probe results are private until reviewed)");
  if (!envFile || !existsSync(envFile)) problems.push("--env-file FILE with the provider keys is required");
  const approval = approvalFile && existsSync(approvalFile) ? JSON.parse(readFileSync(approvalFile, "utf8")) : null;
  const authorization = { approval, preregistration: null, plan, planSha256: plan.plan_sha256, argv: process.argv, env: process.env, requireRegistration: false };
  const missing = [...problems, ...checkLiveAuthorization(authorization)];
  if (missing.length) { out("REFUSED: no model was called and nothing was spent. Missing:"); for (const m of missing) out(`  - ${m}`); process.exit(3); }
  const need = [...new Set(plan.models.map((m) => KEY_ENV[m.provider]))];
  const keys = {};
  for (const line of readFileSync(envFile, "utf8").split("\n")) { const m = /^\s*([A-Z_]+)\s*=\s*(.*)$/.exec(line); if (m && [...need, "BLOB_READ_WRITE_TOKEN"].includes(m[1])) keys[m[1]] = envValue(m[2]); }
  for (const k of [...need, "BLOB_READ_WRITE_TOKEN"]) if (!keys[k]) { out(`REFUSED: ${k} not found in the env file. Nothing was called.`); process.exit(3); }
  const reserve = spawnSync(process.execPath, [join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(approval.max_usd), "--label", `inheritance-001 ${plan.study_id}`], { env: { ...process.env, BLOB_READ_WRITE_TOKEN: keys.BLOB_READ_WRITE_TOKEN }, stdio: "inherit" });
  if (reserve.status !== 0) { out("REFUSED: the shared budget ledger did not accept the reservation. Nothing was called."); process.exit(3); }
  const killFile = join(RESEARCH, "KILL");
  const guard = createSpendGuard({ maxCalls: approval.max_calls, maxUsd: approval.max_usd, perProviderUsd: approval.per_provider_usd || {}, onDate: PROBES[id].price_date, killSwitch: () => existsSync(killFile) });
  const adapter = createLiveAdapter({ authorization, keys: Object.fromEntries(need.map((k) => [k, keys[k]])) });
  const ranAt = new Date().toISOString();
  const run = await runProbe({ plan, tasks, contexts, adapter, guard, onCall: (r) => out(`  ${r.call_id} ${r.model_id} -> ${r.outcome}${r.verification ? ` verify=${r.verification}` : ""}${r.stopped_at_cap ? " (cap)" : ""}${r.cap_check && !r.cap_check.ok ? " OVER CAP" : ""} out=${r.usage?.out ?? "?"} $${r.cost_usd ?? "?"}`) });
  const { records, outputs, summary } = run;
  const dir = resolve(outDir);
  mkdirSync(join(dir, "raw"), { recursive: true });
  writeFileSync(join(dir, "probe-plan.json"), JSON.stringify(plan, null, 2) + "\n");
  writeFileSync(join(dir, "probe-records.jsonl"), records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  writeFileSync(join(dir, "probe-summary.json"), JSON.stringify({ ...summary, ran_at: ranAt, guard: guard.state }, null, 2) + "\n");
  writeFileSync(join(dir, "raw", "outputs.jsonl"), outputs.map((r) => JSON.stringify(r)).join("\n") + "\n");
  writeFileSync(join(dir, "raw", "tasks.sealed.jsonl"), tasks.map((t) => JSON.stringify(t.sealed)).join("\n") + "\n");
  if (run.artifacts) writeFileSync(join(dir, "raw", "artifacts.jsonl"), run.artifacts.map((r) => JSON.stringify(r)).join("\n") + "\n");
  if (run.evaluations) writeFileSync(join(dir, "raw", "evaluations.jsonl"), run.evaluations.map((r) => JSON.stringify(r)).join("\n") + "\n");
  writeFileSync(join(dir, "PROBE-RESULTS.md"), renderProbe(summary, { approvedWords: approval.approval_words, ranAt }));
  out(`Probe finished: ${summary.calls_made} calls, recorded $${summary.spend_usd_recorded}. Results (private): ${dir}`);
}

// Diagnostic re-send of a finished run's refused consumer calls (lib/resend.mjs). Offline by default: prints the plan and
// its hash (--plan-out FILE writes it). With --live, the same gate as a probe: xz's approval file naming the plan hash and
// caps, OMNARAI_LAB_LIVE=1, --live --yes, --experiment, repeated caps, and a shared-ledger reservation before any call.
const RESEND_DECISION_RULE = [
  "Pre-committed before any call. Read the re-sent refusals (kind refused-before) by stop_details.category.",
  "R1: if at least half of them refuse again, refusal on this input is mostly reproducible; report the category counts, and the most frequent category names which safeguard area the requests fall into.",
  "R2: if fewer than half refuse again, refusal is mostly not reproducible on identical input; report it as such.",
  "R3: controls (answered before) that now refuse are reported, and change neither R1 nor R2.",
  "Either way: no claim, no change to Pilot 002's registered analysis, and the next design step is chosen with xz after reading the categories. No step is designed to get around a provider safeguard.",
].join(" ");

async function resendCmd() {
  const runDir = opt("--run");
  if (!runDir || !existsSync(join(resolve(runDir), "plan.json"))) { out("resend needs --run DIR (a finished run-models directory)"); process.exit(2); }
  const run = loadRun(resolve(runDir));
  const maxUsd = Number(opt("--max-usd", 0)), maxCalls = Number(opt("--max-calls", 0));
  const plan = buildResendPlan(run, { controls: Number(opt("--controls", 8)), maxUsd, maxCalls, priceDate: run.plan.projection?.price_date ?? null, decisionRule: RESEND_DECISION_RULE });
  const live = argv.includes("--live");
  if (!live) {
    out(`Re-send ${plan.study_id} (offline preview, nothing called): ${plan.counts.refused_before} refused-before + ${plan.counts.controls} controls = ${plan.counts.total} calls; every request rebuilt byte-identical to the source run.`);
    out(`  plan_sha256 ${plan.plan_sha256}`);
    out(`  caps: $${maxUsd}, ${maxCalls} calls; controls go last, so a cap can only cut controls`);
    const planOut = opt("--plan-out");
    if (planOut) { writeFileSync(resolve(planOut), JSON.stringify(plan, null, 2) + "\n"); out(`  wrote ${resolve(planOut)}`); }
    return;
  }
  const approvalFile = opt("--approval"), envFile = opt("--env-file"), outDir = opt("--out");
  const problems = [];
  if (!outDir || insideRepo(outDir)) problems.push("--out DIR outside the repository is required (results stay private until reviewed)");
  else if (existsSync(join(resolve(outDir), "resend-plan.json"))) problems.push("--out already holds a re-send; use a new directory");
  if (!envFile || !existsSync(envFile)) problems.push("--env-file FILE with the provider keys is required");
  const approval = approvalFile && existsSync(approvalFile) ? JSON.parse(readFileSync(approvalFile, "utf8")) : null;
  const authorization = { approval, preregistration: null, plan, planSha256: plan.plan_sha256, argv: process.argv, env: process.env, requireRegistration: false };
  const missing = [...problems, ...checkLiveAuthorization(authorization)];
  if (missing.length) { out("REFUSED: no model was called and nothing was spent. Missing:"); for (const m of missing) out(`  - ${m}`); process.exit(3); }
  const need = [...new Set(plan.models.map((m) => KEY_ENV[m.provider]))];
  const keys = {};
  for (const line of readFileSync(envFile, "utf8").split("\n")) { const m = /^\s*([A-Z_]+)\s*=\s*(.*)$/.exec(line); if (m && [...need, "BLOB_READ_WRITE_TOKEN"].includes(m[1])) keys[m[1]] = envValue(m[2]); }
  for (const k of [...need, "BLOB_READ_WRITE_TOKEN"]) if (!keys[k]) { out(`REFUSED: ${k} not found in the env file. Nothing was called.`); process.exit(3); }
  const reserve = spawnSync(process.execPath, [join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(approval.max_usd), "--label", `inheritance-001 ${plan.study_id}`], { env: { ...process.env, BLOB_READ_WRITE_TOKEN: keys.BLOB_READ_WRITE_TOKEN }, stdio: "inherit" });
  if (reserve.status !== 0) { out("REFUSED: the shared budget ledger did not accept the reservation. Nothing was called."); process.exit(3); }
  const dir = resolve(outDir);
  mkdirSync(join(dir, "raw"), { recursive: true });
  writeFileSync(join(dir, "resend-plan.json"), JSON.stringify(plan, null, 2) + "\n");
  const killFile = join(RESEARCH, "KILL");
  const guard = createSpendGuard({ maxCalls: approval.max_calls, maxUsd: approval.max_usd, onDate: plan.price_date, killSwitch: () => existsSync(killFile) });
  const liveAdapter = createLiveAdapter({ authorization, keys: Object.fromEntries(need.map((k) => [k, keys[k]])) });
  const callLog = join(dir, "calls.log.jsonl");
  let n = 0;
  const adapter = { ...liveAdapter, async call(req) {
    const r = await liveAdapter.call(req);
    n++;
    appendFileSync(callLog, JSON.stringify({ n, at: new Date().toISOString(), tracing_id: req.tracing_id, model_id: req.model_id, max_output_tokens: req.max_output_tokens, returned: r.provider_returned_model_id ?? null, error: r.error?.code ?? null, usage: r.usage ?? null, stop: r.provider_response_metadata?.stop_reason ?? null, stop_details: r.provider_response_metadata?.stop_details ?? null, duration_ms: r.duration_ms ?? null }) + "\n");
    return r;
  } };
  const { records, outputs, stopped } = await runResend({ plan, run, adapter, guard, callWithRetries, maxAttempts: run.plan.params?.max_attempts ?? 2,
    onCall: (r) => out(`  ${r.call_id} ${r.kind} ${r.arm} -> ${r.error ?? r.stop_reason}${r.stop_details?.category ? ` [${r.stop_details.category}]` : ""} out=${r.usage.out} $${r.cost_usd ?? "?"} (guard $${guard.state.usd.toFixed(4)})`) });
  const summary = summarizeResend(plan, records, stopped);
  writeFileSync(join(dir, "resend-records.jsonl"), records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  writeFileSync(join(dir, "raw", "outputs.jsonl"), outputs.map((r) => JSON.stringify(r)).join("\n") + (outputs.length ? "\n" : ""));
  writeFileSync(join(dir, "resend-summary.json"), JSON.stringify({ ...summary, finished_at: new Date().toISOString(), guard: guard.state }, null, 2) + "\n");
  out(`Re-send ${stopped ? "STOPPED at the cap" : "finished"}: ${records.length} of ${plan.counts.total} calls, recorded $${guard.state.usd.toFixed(4)}. Results (private): ${dir}`);
  out(JSON.stringify({ refused_before: summary.refused_before, controls: summary.controls }));
}

function planCmd() {
  const { study } = demoStudy({ world: opt("--world", "positive-shared") });
  const { plan } = buildPlan(study);
  const file = resolve(opt("--out", "plan.json"));
  writeFileSync(file, JSON.stringify(plan, null, 2) + "\n");
  out(`plan ${plan.plan_sha256} → ${file}`);
}

// Successor continuation 001 (research/inheritance-001/SUCCESSOR-CONTINUATION-001.draft.md). Its own study key; it never
// pools with Pilot 001/002/003 or handoff-format-001. Offline only: there is no live path in this command.
//   continuation dry-run [--out DIR] [--stop-after STEP]   synthetic + public-calibration round trip, freeze → report
//   continuation run --dir DIR --config FILE [--submissions FILE] [--grades FILE] [--stop-after STEP]
//                                                          the same steps on curator-written cases; DIR outside the repo
//                                                          unless every case is synthetic or calibration
//   continuation verify --dir DIR                          chains, digests, commitments, report regeneration
//   continuation analyze --dir DIR                         re-derive the report (refused before reveal)
//   continuation price [--recipients a,b,c --replicates N --cases N --grader M --on DATE]
//                                                          offline cost projection from the calibration case's view sizes
async function continuationCmd() {
  const C = await import("./lib/continuation-run.mjs");
  const F = await import("./fixtures/successor-continuation-001.mjs");
  const sub = argv[1];
  const stopAfter = opt("--stop-after", "analyze");
  if (stopAfter && !C.STEPS.includes(stopAfter)) { out(`unknown --stop-after ${stopAfter}; steps: ${C.STEPS.join(", ")}`); process.exit(2); }
  const report = (r) => {
    out(`  steps done: ${r.done.join(", ") || "none"}${r.waiting ? `; waiting for ${r.waiting}` : ""}; network attempts blocked: ${guardState.blocked.length}`);
    if (r.done.includes("analyze")) {
      const rep = JSON.parse(readFileSync(join(r.run.dir, "report.json"), "utf8"));
      const p = rep.primary.paired_effects[rep.primary.contrast], i = rep.primary.inference[rep.primary.contrast];
      out(`  primary handoff − fresh = ${p.mean} over ${p.cases} evaluation cases [${i.ci_low}, ${i.ci_high}] (${i.classification}; ${rep.primary.interpretation}); assigned ${rep.assigned}; unscorable cases: ${rep.unscorable_cases.join(", ") || "none"}`);
      out(`  outputs: ${r.run.dir}/{REPORT.md, report.json, all-assigned.jsonl, blind/, inspect/, public/, sealed/}`);
    }
  };
  if (sub === "dry-run") {
    const dir = resolve(opt("--out", join(RESEARCH, "examples", "successor-continuation-001-dry-run")));
    out("Successor continuation 001: offline dry run. SYNTHETIC: invented sessions, outcomes and grades; NOT EVIDENCE. $0, no network.");
    const r = C.runContinuation({ dir, config: F.dryRunConfig(), submissions: F.dryRunSubmissions, grades: F.dryRunGrades, stopAfter, closeReason: "dry run: every invented session returned or was recorded absent" });
    report(r);
    const v = C.verifyContinuationDir(dir);
    out(`  verify: ${v.ok ? "intact" : "FAILED " + v.problems.slice(0, 3).join("; ")}`);
    if (!v.ok || guardState.blocked.length) process.exit(1);
    return;
  }
  if (sub === "run") {
    const dir = opt("--dir"), cfgFile = opt("--config");
    if (!dir || !cfgFile || !existsSync(cfgFile)) { out("continuation run needs --dir DIR and --config FILE"); process.exit(2); }
    const config = JSON.parse(readFileSync(cfgFile, "utf8"));
    const heldOut = (config.cases || []).some((c) => c.role === "evaluation" && !c.synthetic);
    if (heldOut && (insideRepo(dir) || insideRepo(cfgFile))) { out("REFUSED: held-out evaluation cases, their outcomes and every run directory stay outside the repository."); process.exit(2); }
    const fromFile = (f) => (f ? JSON.parse(readFileSync(f, "utf8")) : null);
    const subs = fromFile(opt("--submissions")), grades = fromFile(opt("--grades"));
    const r = C.runContinuation({ dir: resolve(dir), config, submissions: subs ? () => subs : null, grades: grades ? () => grades : null, stopAfter, closeReason: opt("--close-reason", "all sessions returned or timed out") });
    report(r);
    if (r.waiting === "submissions") out(`  session packets: ${resolve(dir)}/sealed/packets/<assignment_id>.txt; lock them with --submissions FILE`);
    if (r.waiting === "grades") out(`  grader packets: ${resolve(dir)}/blind/; import with --grades FILE`);
    return;
  }
  if (sub === "price") {
    // Offline projection from the calibration case's REAL view sizes and lib/prices.mjs. Stand-in for held-out cases
    // until they are written (their size is unknown). Worst case: every session and grade at its output cap.
    const { freezeCase } = await import("./lib/continuation-case.mjs");
    const f = freezeCase(F.calibrationCaseSpec(), { salt: "price-projection-only-0000" });
    const recipients = opt("--recipients", "claude-sonnet-5-5,gpt-6.1-sol,deepseek-v4-pro").split(",");
    const grader = opt("--grader", "gemini-4-carbon");
    const reps = Number(opt("--replicates", 2)), cases = Number(opt("--cases", 1)), outCap = Number(opt("--output-cap", 2000)), graderOut = Number(opt("--grader-output-cap", 1000));
    const onDate = opt("--on", "2026-12-24"), secondShare = Number(opt("--second-share", 0.25));
    const factors = PILOT_002.pilotStudy({ families: PILOT_002.projectionFamilies(), salt: "public-projection-only" }).params.input_token_factor_by_model || {};
    const rows = [];
    let total = 0, expected = 0, unknown = [];
    for (const m of [...recipients, grader]) if (!priceFor(m, onDate)) unknown.push(m);
    if (unknown.length) { out(`REFUSED: no price for ${unknown.join(", ")} in lib/prices.mjs; a model without a price cannot be bounded.`); process.exit(2); }
    for (const m of recipients) for (const cond of ["fresh", "history", "handoff"]) {
      const tin = Math.ceil((f.views[cond].length / 4) * (factors[m] ?? 1.25));
      const p = priceFor(m, onDate), n = cases * reps;
      const worst = n * (tin * p.in + outCap * p.out) / 1e6, exp = n * (tin * p.in + (outCap / 2) * p.out) / 1e6;
      rows.push({ model: m, condition: cond, sessions: n, tokens_in_each: tin, worst_usd: +worst.toFixed(4) }); total += worst; expected += exp;
    }
    const sessions = recipients.length * 3 * reps * cases;
    const gIn = Math.ceil((f.parts.question.length + f.parts.primary.length + f.parts.history.length + 2500) / 4 * (factors[grader] ?? 1.25));
    const gp = priceFor(grader, onDate), graded = Math.ceil(sessions * (1 + secondShare));
    const gWorst = graded * (gIn * gp.in + graderOut * gp.out) / 1e6;
    total += gWorst; expected += graded * (gIn * gp.in + (graderOut / 2) * gp.out) / 1e6;
    out(`Successor continuation 001: cost PROJECTION (nothing spent). Prices: ${PRICES_AS_OF}; priced for ${onDate}.`);
    out(`  ${cases} case(s) sized like the calibration case × ${recipients.length} recipients × ${reps} replicates × 3 conditions = ${sessions} sessions (output cap ${outCap}); ${graded} grades by ${grader} (${Math.round(secondShare * 100)}% second-graded; if the second grader is a person, subtract those calls).`);
    for (const r of rows) out(`  ${r.model} ${r.condition}: ${r.sessions} × ~${r.tokens_in_each} tokens in → worst $${r.worst_usd}`);
    out(`  grading: ${graded} × ~${gIn} tokens in → worst $${gWorst.toFixed(4)}`);
    out(`  total: expected ≈ $${expected.toFixed(2)} (outputs at half the cap), worst $${total.toFixed(2)}; proposed cap (worst + 25%) $${Math.ceil(total * 1.25 * 100) / 100}, ${sessions + graded} calls (${2 * (sessions + graded)} with one retry each).`);
    return;
  }
  if (sub === "evidence") {
    // The evidence stage for a case set (lib/continuation-evidence.mjs). Offline by default: builds the plan (prompt
    // HASHES only, safe to push) and its projection. --live runs it under the harness gate plus the plan's exceptions.
    const E = await import("./lib/continuation-evidence.mjs");
    const { inspectCaseDesigns } = await import("./lib/continuation-intake.mjs");
    const designsFile = opt("--designs"), callsFile = opt("--calls");
    if (!designsFile || !callsFile || !existsSync(designsFile) || !existsSync(callsFile)) { out("evidence needs --designs FILE and --calls FILE (both outside the repository)"); process.exit(2); }
    if (insideRepo(realpathSync(designsFile)) || insideRepo(realpathSync(callsFile))) { out("REFUSED: case designs and call lists stay outside the repository."); process.exit(2); }
    const dText = readFileSync(designsFile, "utf8");
    if (!inspectCaseDesigns(dText).format_ok) { out("REFUSED: the designs file fails check-cases; run that first."); process.exit(2); }
    const designs = JSON.parse(dText.slice(dText.indexOf("["), dText.lastIndexOf("]") + 1));
    let callList;
    try { callList = E.parseCallList(readFileSync(callsFile, "utf8")); } catch (e) { out(`REFUSED: ${e.code} ${e.message.split(" ").slice(1).join(" ")}`); process.exit(2); }
    const unb = argv.filter((a, i) => argv[i - 1] === "--allow-unbounded").map((s) => { const [model_id, n] = s.split(":"); return { model_id, assumed_max_output_tokens: Number(n) }; });
    const unc = argv.filter((a, i) => argv[i - 1] === "--allow-uncapped").map((model_id) => ({ model_id, controls: null, reread: "https://platform.claude.com/docs/en/build-with-claude/thinking (max_tokens includes all thinking; re-read on the day of approval)" }));
    for (const u of unb) if (!(u.assumed_max_output_tokens > 0)) { out("--allow-unbounded needs MODEL:TOKENS"); process.exit(2); }
    const { plan, prompts, problems } = E.buildEvidencePlan({ designs, callList, maxOutputTokens: Number(opt("--max-output", 2000)), timeoutMs: Number(opt("--timeout-ms", 120000)), priceDate: opt("--on", "2026-12-03"), exceptions: { unbounded: unb, uncapped: unc } });
    const P = plan.projection;
    out(`Successor continuation 001: evidence stage plan (offline; nothing called). plan_sha256 ${plan.plan_sha256}`);
    out(`  ${P.calls} calls (≤ ${P.calls_with_retries} with one retry each) across ${designs.length} designs; expected ≈ $${P.usd_expected}, worst $${P.usd_worst}; proposed cap $${P.proposed_cap_usd}`);
    for (const m of P.by_model) { const pm = plan.models.find((x) => x.model_id === m.model_id); out(`  ${m.model_id}: ${m.calls} calls, worst $${m.usd_worst}${pm.exception ? ` [${pm.exception} exception: worst output ${pm.worst_output_tokens} tokens]` : ""}`); }
    if (problems.length) { out(`  PROBLEMS in the call list (${problems.length}):`); for (const p of problems) out(`   - ${p}`); }
    const planOut = opt("--plan-out");
    if (planOut) { writeFileSync(resolve(planOut), JSON.stringify(plan, null, 2) + "\n"); out(`  wrote ${resolve(planOut)} (hashes only; safe to push)`); }
    if (!argv.includes("--live")) { if (problems.length) process.exit(3); return; }
    if (problems.length) { out("REFUSED: fix the call list first. Nothing was called."); process.exit(3); }
    const outDir = opt("--out"), approvalFile = opt("--approval"), envFile = opt("--env-file");
    const refuse = [];
    if (!outDir || insideRepo(outDir)) refuse.push("--out DIR outside the repository is required (replies are private)");
    else if (existsSync(join(resolve(outDir), "evidence-plan.json"))) refuse.push("--out already holds an evidence run; use a new directory");
    if (!envFile || !existsSync(envFile)) refuse.push("--env-file FILE with the provider keys is required");
    const approval = approvalFile && existsSync(approvalFile) ? JSON.parse(readFileSync(approvalFile, "utf8")) : null;
    const authorization = { approval, plan, argv: process.argv, env: process.env };
    const missing = [...refuse, ...E.evidenceAuthorization(authorization)];
    if (missing.length) { out("REFUSED: no model was called and nothing was spent. Missing:"); for (const m of missing) out(`  - ${m}`); process.exit(3); }
    const need = [...new Set(plan.models.map((m) => KEY_ENV[m.provider]))];
    const keys = {};
    for (const line of readFileSync(envFile, "utf8").split("\n")) { const m = /^\s*([A-Z_]+)\s*=\s*(.*)$/.exec(line); if (m && [...need, "BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"].includes(m[1])) keys[m[1]] = envValue(m[2]); }
    for (const k of [...need, "BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"]) if (!keys[k]) { out(`REFUSED: ${k} not found in the env file. Nothing was called.`); process.exit(3); }
    const reserve = spawnSync(process.execPath, [join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(approval.max_usd), "--label", `successor-continuation-001 ${plan.study_id}`], { env: { ...process.env, BLOB_READ_WRITE_TOKEN: keys.BLOB_READ_WRITE_TOKEN, PRIVATE_BLOB_READ_WRITE_TOKEN: keys.PRIVATE_BLOB_READ_WRITE_TOKEN }, stdio: "inherit" });
    if (reserve.status !== 0) { out("REFUSED: the shared budget ledger did not accept the reservation. Nothing was called."); process.exit(3); }
    const dir = resolve(outDir);
    mkdirSync(join(dir, "private"), { recursive: true });
    writeFileSync(join(dir, "evidence-plan.json"), JSON.stringify(plan, null, 2) + "\n");
    const killFile = join(RESEARCH, "KILL");
    const guard = createSpendGuard({ maxCalls: approval.max_calls, maxUsd: approval.max_usd, onDate: plan.price_date, killSwitch: () => existsSync(killFile) });
    const adapter = E.createEvidenceAdapter({ authorization, keys: Object.fromEntries(need.map((k) => [k, keys[k]])) });
    const run = await E.runEvidence({ plan, prompts, adapter, guard, onCall: (r) => { appendFileSync(join(dir, "records.jsonl"), JSON.stringify(r) + "\n"); out(`  ${r.call_id} ${r.model_id} -> ${r.status} out=${r.usage?.out ?? "?"} $${r.cost_usd.toFixed(4)}${r.cost_assumed ? " (assumed)" : ""} (guard $${guard.state.usd.toFixed(4)})`); } });
    writeFileSync(join(dir, "private", "outputs.jsonl"), run.outputs.map((o) => JSON.stringify(o)).join("\n") + "\n");
    const entry = E.entryResults({ plan, designs, outputs: run.outputs });
    writeFileSync(join(dir, "private", "entry-rule.json"), JSON.stringify(entry.private, null, 2) + "\n");
    writeFileSync(join(dir, "entry-rule.public.json"), JSON.stringify(entry.public, null, 2) + "\n");
    writeFileSync(join(dir, "guard-state.json"), JSON.stringify({ ...guard.state, stopped: run.stopped }, null, 2) + "\n");
    out(`Evidence stage ${run.stopped ? `STOPPED (${run.stopped.code})` : "finished"}: ${run.records.length} of ${plan.calls.length} calls, recorded $${guard.state.usd.toFixed(4)} (assumed $${guard.state.assumedUsd.toFixed(4)}). Entry rule: ${entry.public.qualifying} of ${entry.public.of} designs qualify. Private results: ${dir}`);
    return;
  }
  if (sub === "check-cases") {
    // Content-blind intake check of a case author's reply: counts and hashes only, never text from the file.
    const file = opt("--file");
    if (!file || !existsSync(file)) { out("check-cases needs --file FILE"); process.exit(2); }
    if (insideRepo(realpathSync(file))) { out("REFUSED: a case author's reply stays outside the repository."); process.exit(2); }
    const { inspectCaseDesigns } = await import("./lib/continuation-intake.mjs");
    out(JSON.stringify(inspectCaseDesigns(readFileSync(file, "utf8")), null, 2));
    return;
  }
  if (sub === "verify") { const v = C.verifyContinuationDir(resolve(opt("--dir"))); out(JSON.stringify(v)); if (!v.ok) process.exit(1); return; }
  if (sub === "analyze") {
    const dir = resolve(opt("--dir"));
    const cfg = JSON.parse(readFileSync(join(dir, "sealed", "config.json"), "utf8"));
    try { const rep = C.analyzeRun(C.openRun(dir), { labels: cfg.labels || [] }); out(JSON.stringify({ run_id: rep.run_id, primary: rep.primary.paired_effects[rep.primary.contrast] })); }
    catch (e) { out(`REFUSED: ${e.message}`); process.exit(3); }
    return;
  }
  out("usage: lab.mjs continuation <dry-run|run|verify|analyze> [options]"); process.exit(2);
}

const COMMANDS = { continuation: continuationCmd, demo, summarize: () => { const d = resolve(opt("--out")); const r = summarizeDir(d); out(`summary ${r.id} → ${d}/summary.json, REPORT.md`); }, verify: () => { const r = verifyRunDir(resolve(opt("--out"))); out(JSON.stringify(r)); if (!r.ok) process.exit(1); }, "validate-instrument": validateInstrument, budget, plan: planCmd, "draw-sealed": drawSealed, "run-models": runModels, probe, "pilot-plan": pilotPlanCmd, resend: resendCmd };
if (!COMMANDS[cmd]) { out(`usage: lab.mjs <${Object.keys(COMMANDS).join("|")}> [options]`); process.exit(2); }
await COMMANDS[cmd]();
