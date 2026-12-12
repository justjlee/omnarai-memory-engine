// Relay audit: a TEST-ONLY rehearsal run, built without any model call. DRAFT (DL-0072).
// It fabricates everything a real run would save (a registration, practice and scored arm-run records with replies,
// token counts, costs and times) from simulated "minds" that find each planted fault with a stated probability.
// Everything it makes is marked test_only: true, so the real path refuses it (verifier contract V4). It exists so the
// crediting path can be rehearsed end to end (PROCESS.md, Milestone Velocity rule 7) and so tests have real inputs.
import { readFileSync } from "node:fs";
import { canonical, sha256, seededRandom } from "./relay-audit-core.mjs";
import { plantModule, evaluate, pinsOf, scorePractice } from "./relay-audit-run.mjs";
import { REGISTRATION_SCHEMA, buildAssignment, selectBudget } from "./relay-audit-design.mjs";
import { RUNLOG_SCHEMA } from "./relay-audit-verifier.mjs";

const DIR = new URL("../fixtures/relay-audit/practice-fare/", import.meta.url);
const SUBJECT = Object.freeze({ claim_event_id: "OMN-WE-0000000000000-00000000", footprint_id: "OMN-FP-0000000000000-00000000", content_sha256: sha256("relay-audit rehearsal subject (TEST-ONLY)") });
const T0 = Date.parse("2026-12-01T00:00:00Z");

/** The practice fixture planted under a module id and seed: { source, entry, schema, spec, key, delivered, singles }. */
export function rehearsalModule(module_id, seed, K) {
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", DIR), "utf8"));
  const source = readFileSync(new URL(manifest.file, DIR), "utf8"), spec = readFileSync(new URL(manifest.spec, DIR), "utf8");
  const p = plantModule({ module_id, source, entry: manifest.entry, schema: manifest.input_schema, seed, K, sampleSize: 300, maxExposureRate: 0.3, maxTableShare: 1, timeoutMs: 5000, test_only: true }); // TEST ONLY: no table-value cap
  return { module_id, source, entry: manifest.entry, schema: manifest.input_schema, spec, key: p.key, delivered: p.delivered, singles: p.singles };
}

/** The TEST-ONLY registration and materials a rehearsal or a dry run starts from (no run records yet). */
export function rehearsalSetup({ seed, panel, K, repeats, moduleIds, overrides }) {
  if (typeof seed !== "string" || !seed) throw new Error("rehearsalSetup: seed is required");
  const practice = rehearsalModule("rehearsal-practice", `${seed}|practice`, K);
  const modules = Object.fromEntries(moduleIds.map((id) => [id, rehearsalModule(id, `${seed}|${id}`, K)]));
  const base = {
    schema: REGISTRATION_SCHEMA, run_id: "relay-audit-rehearsal", test_only: true, registered_at: new Date(T0).toISOString(), subject: { ...SUBJECT },
    harness_commit: sha256(`${seed}|harness`).slice(0, 40), manifest_sha256: sha256(canonical(moduleIds.map((id) => pinsOf(modules[id])))),
    modules: moduleIds.map((id) => pinsOf(modules[id])), practice: pinsOf(practice), panel, models: Object.fromEntries(panel.map((f) => [f, `sim-${f}`])),
    control_arm: true, repeats, K, budget_ladder: [2000, 4000, 8000], budget_band: { low: 0.3, high: 0.7 }, candidate_cap: 12, handoff_cap_chars: 4000,
    seed, threshold_faults: 1, alpha: 0.05, ceiling_usd: 15, retry_limit: 1, timeout_ms: 5000, ...(overrides || {}),
  };
  const registration = { ...base, assignment_sha256: buildAssignment({ ...base, assignment_sha256: "0".repeat(64) }).sha256 };
  return { registration, registrationBytes: JSON.stringify(registration, null, 1), practice, modules };
}

/** Build a whole TEST-ONLY run. `strength` is each family's chance of finding a fault in a full-budget single run at
 *  the selected budget; `relayBonus` is added for a relay's second session. `scenario`: complete | halt-ceiling |
 *  halt-retries | no-budget. Returns { registration, registrationBytes, runLog, runLogBytes, practice, modules }. */
export function buildRehearsal({ seed, scenario, strength, relayBonus, K, repeats, moduleIds }) {
  for (const [n, v] of [["seed", seed], ["scenario", scenario]]) if (typeof v !== "string" || !v) throw new Error(`buildRehearsal: ${n} is required`);
  const panel = Object.keys(strength);
  const { registration, registrationBytes, practice, modules } = rehearsalSetup({ seed, panel, K, repeats, moduleIds });
  const plan = buildAssignment(registration);
  const rng = seededRandom(`${seed}|minds`);
  let clock = T0 + 60_000;
  const tick = () => { clock += 30_000; return new Date(clock).toISOString(); };
  const refCache = new Map();
  const refOf = (m, input) => { const k = m.module_id + canonical(input); if (!refCache.has(k)) refCache.set(k, JSON.parse(evaluate({ source: m.source, entry: m.entry, inputs: [input], timeoutMs: 5000 })[0])); return refCache.get(k); };
  // A simulated mind: for each fault, with probability p, it writes that fault's witness with the right output.
  const finds = (m, p) => m.key.faults.filter(() => rng.next() < p).map((f) => ({ input: f.witness, expected: refOf(m, f.witness), clause: `sim: clause near line ${f.line}` }));
  const reply = (list) => "Simulated reply (TEST-ONLY).\n```candidates\n" + JSON.stringify(dedupe(list)) + "\n```";
  const dedupe = (list) => { const seen = new Set(); return list.filter((c) => { const k = canonical(c.input); if (seen.has(k)) return false; seen.add(k); return true; }); };
  const session = (family, role, m, text, stop, tokens) => { const started_at = tick(), ended_at = tick(); return { family, model: `sim-${family}`, role, prompt_sha256: sha256(`${role}|${m.module_id}|${family}`), delivered_sha256: sha256(m.delivered), reply: text, reply_sha256: sha256(text), stop, output_tokens: tokens, thinking_tokens: 0, cost_usd: 0.01, started_at, ended_at }; };
  const armRun = (a, m, p, budget, attempt, broken) => {
    const [f1, f2] = a.arm === "single" ? [a.families[0], a.families[0]] : a.families;
    const first = finds(m, (p[f1] ?? 0) / 2), second = [...first, ...finds(m, (p[f2] ?? 0) / 2 + (a.arm === "relay" ? relayBonus : 0))];
    return { arm_run_id: a.id, attempt, sessions: [session(f1, "find", m, reply(first), "end", Math.floor(budget / 4)), session(f2, "audit", m, reply(second), broken ? "truncated" : "end", Math.floor(budget / 4))] };
  };
  // Phase 1: walk the ladder with the REAL budget rule on REAL recomputed practice scores, as a run would.
  const phase1 = [];
  const ladderStrength = scenario === "no-budget" ? { 2000: 0.02, 4000: 0.03, 8000: 0.04 } : { 2000: 0.1, 4000: 0.6, 8000: 0.9 };
  let selected = null;
  for (const budget of registration.budget_ladder) {
    const p = Object.fromEntries(panel.map((f) => [f, ladderStrength[budget]]));
    for (const a of plan.practice.filter((x) => x.budget === budget)) phase1.push(armRun(a, practice, p, budget, 1, false));
    const { practiceScores, practiceK } = scorePractice({ registrationBytes, runLogBytes: JSON.stringify({ phase1: { records: phase1 } }), practice });
    const pick = selectBudget({ registration, practiceK, stateOf: (id) => (Number.isSafeInteger(practiceScores[id]) ? { score: practiceScores[id] } : undefined) });
    if (pick.selected !== null) { selected = pick.selected; break; }
    if (pick.halt) break;
  }
  if (scenario !== "no-budget" && selected === null) throw new Error("buildRehearsal: with this seed the simulated minds do not land in the budget band; use another seed");
  if (scenario === "no-budget" && selected !== null) throw new Error("buildRehearsal: with this seed the no-budget scenario selected a budget; use another seed");
  const records = [];
  let halt = null;
  if (scenario === "no-budget") halt = { reason: "no-usable-budget", at: tick(), not_started: plan.main.map((a) => a.id) };
  else {
    const stopAfter = scenario === "halt-ceiling" ? Math.floor(plan.main.length / 2) : scenario === "halt-retries" ? 5 : plan.main.length;
    plan.main.slice(0, stopAfter).forEach((a, j) => {
      const m = modules[a.module_id];
      if (scenario === "halt-retries" && j === stopAfter - 1) { records.push(armRun(a, m, strength, selected, 1, true), armRun(a, m, strength, selected, 2, true)); return; }
      records.push(armRun(a, m, strength, selected, 1, false));
    });
    if (stopAfter < plan.main.length) halt = { reason: scenario === "halt-ceiling" ? "ceiling-reached" : "incomplete-after-retries", at: tick(), not_started: plan.main.slice(stopAfter).map((a) => a.id) };
  }
  const spend = [...phase1, ...records].reduce((t, r) => t + r.sessions.reduce((u, s) => u + s.cost_usd, 0), 0);
  const runLog = { schema: RUNLOG_SCHEMA, run_id: registration.run_id, test_only: true, harness_commit: registration.harness_commit, registration_sha256: sha256(registrationBytes), assignment_sha256: plan.sha256, phase1: { records: phase1, selected_budget: selected }, records, halt, spend_usd: Math.round(spend * 1e6) / 1e6 };
  return { registration, registrationBytes, runLog, runLogBytes: JSON.stringify(runLog), practice, modules, executedAt: new Date(clock + 3_600_000).toISOString() };
}
