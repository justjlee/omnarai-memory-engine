#!/usr/bin/env node
// Relay audit, practice demo (DRAFT, not registered; DL-0072). No network, no model call, no file written.
//   node scripts/relay-audit.mjs practice [--seed <text>] [--K <n>]
//   node scripts/relay-audit.mjs power --modules 3 --repeats 2 --families 3 --K 12 --T 1 [--alpha 0.05] [--control yes|no]
//                                      [--pBest 0.5] [--spread 0.1] [--gaps 0,0.1,0.2] [--trials 2000] [--seed <text>]
//        the power sheet: what the registered design could detect ($0, a simulation under stated assumptions)
//   node scripts/relay-audit.mjs rehearse [--scenario complete|halt-ceiling|halt-retries|no-budget]
//        the whole crediting path on a TEST-ONLY run made without any model call
// Plants K faults in the TEST-ONLY practice module, prints the key (it is an OPEN key: practice only), then scores a
// demo candidate list built from the fault witnesses, so a reviewer can see every step and repeat it byte for byte.
import { readFileSync } from "node:fs";
import { canonical, parseCandidates, scoreArmRun, refuseTestOnly, sha256, RELAY_AUDIT_VERSION } from "./lib/relay-audit-core.mjs";
import { plantModule, evaluate, executeCandidates } from "./lib/relay-audit-run.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name, fallback) => { const j = rest.indexOf(`--${name}`); return j >= 0 ? rest[j + 1] : fallback; };

if (cmd === "power") {
  const { powerSheet } = await import("./lib/relay-audit-design.mjs");
  const need = (n) => { const v = flag(n); if (v === undefined) { console.error(`power: --${n} is required`); process.exit(2); } return Number(v); };
  const families = need("families"), nMod = need("modules");
  const panel = Array.from({ length: families }, (_, j) => `family-${j + 1}`);
  const registration = { modules: Array.from({ length: nMod }, (_, j) => ({ module_id: `module-${j + 1}` })), practice: { module_id: "practice" }, panel, repeats: need("repeats"), K: need("K"), threshold_faults: need("T"), alpha: Number(flag("alpha", "0.05")), control_arm: flag("control", "yes") === "yes", budget_ladder: [1], seed: "power-sheet" };
  const gaps = flag("gaps", panel.map((_, j) => (j * 0.1).toFixed(1)).join(",")).split(",").map(Number);
  const sheet = powerSheet({ registration, assumptions: { pBest: Number(flag("pBest", "0.5")), moduleSpread: Number(flag("spread", "0.1")), familyGaps: gaps }, advantages: [0, 0.5, 1, 1.5, 2, 3, 4], trials: Number(flag("trials", "2000")), seed: flag("seed", "power-sheet-1") });
  console.log(`relay-audit power sheet (a SIMULATION under stated assumptions, not data) · ${RELAY_AUDIT_VERSION}`);
  console.log(`design: ${nMod} modules × ${registration.repeats} repeats = ${sheet.blocks} blocks · ${families} families · ${sheet.arm_runs} scored arm runs · K ${registration.K} · T ${registration.threshold_faults} · alpha ${registration.alpha} · control ${registration.control_arm ? "yes" : "no"}`);
  console.log(`assumptions: best family finds ${sheet.assumptions.pBest * 100}% of faults alone (±${sheet.assumptions.moduleSpread * 100} by module); other families lower by ${gaps.join(", ")}; ${sheet.trials} simulated runs per row; seed ${JSON.stringify(sheet.seed)}`);
  console.log("\n  true advantage (faults)   WIN     NO WIN   INCONCLUSIVE");
  for (const r of sheet.rows) console.log(`  ${String(r.advantage).padEnd(24)}  ${(r.win * 100).toFixed(1).padStart(5)}%  ${(r.no_win * 100).toFixed(1).padStart(5)}%  ${(r.inconclusive * 100).toFixed(1).padStart(5)}%`);
  console.log(`\nSmallest true advantage called WIN at least 80% of the time: ${sheet.smallest_advantage_detected_80 ?? "none of those tried"}. WIN when there is no advantage: ${(sheet.false_win_rate_at_zero * 100).toFixed(1)}%.`);
  process.exit(0);
}

if (cmd === "rehearse") {
  const { buildRehearsal } = await import("./lib/relay-audit-rehearsal.mjs");
  const { sealedRelayAuditReceipt } = await import("./lib/relay-audit-verifier-receipt.mjs");
  const { scoreRun } = await import("./lib/relay-audit-run.mjs");
  const scenario = flag("scenario", "complete");
  const x = buildRehearsal({ seed: flag("seed", "rehearsal-1"), scenario, strength: { alpha: 0.7, beta: 0.5, gamma: 0.3 }, relayBonus: 0.35, K: 6, repeats: 3, moduleIds: ["rehearsal-a", "rehearsal-b"] });
  console.log(`relay-audit rehearsal (TEST-ONLY; no model call; scenario ${scenario}) · ${RELAY_AUDIT_VERSION}`);
  console.log(`1. registration built: sha256 ${sha256(x.registrationBytes)} · assignment sha256 ${x.registration.assignment_sha256}`);
  console.log(`2. run saved: ${x.runLog.phase1.records.length} practice records, ${x.runLog.records.length} scored records, halt ${x.runLog.halt ? x.runLog.halt.reason : "none"} · run log sha256 ${sha256(x.runLogBytes)}`);
  const { receipt, audit } = sealedRelayAuditReceipt({ registrationBytes: x.registrationBytes, runLogBytes: x.runLogBytes, practice: x.practice, rehearsal: true, id: "OMN-VR-0000000000000-00000000", executedAt: x.executedAt });
  console.log(`3. milestone 3 receipt (verifier ${receipt.verifier_id}): result ${receipt.result} · sealed sha256 ${receipt.integrity?.content_sha256 ?? "(sealed)"}`);
  console.log(`   ${receipt.scope_note}`);
  const s = scoreRun({ registrationBytes: x.registrationBytes, runLogBytes: x.runLogBytes, practice: x.practice, modules: x.modules, rehearsal: true });
  const v = s.result.verdict;
  console.log(`4. milestone 4 scoring: verdict ${v.verdict} (${v.reason})${v.mean_difference_per_relay_run !== undefined ? ` · mean difference ${v.mean_difference_per_relay_run.toFixed(3)} faults per relay run · p(no advantage) ${v.p_no_advantage} · p(advantage ≥ T) ${v.p_advantage_at_least_T}` : ""}`);
  console.log(`   budget ${audit.budget ?? "none"} · complete ${audit.complete} of ${audit.assigned} · unscored reference claims ${s.result.unscored_reference_claims.length} · results sha256 ${s.result_sha256}`);
  console.log("Not rehearsed here: binding a claim, registering the verifier and recording the receipt in the engine's store (the curator's steps).");
  process.exit(0);
}

if (cmd !== "practice") { console.error("usage: node scripts/relay-audit.mjs practice | power | rehearse   (see the comment at the top of this file)"); process.exit(2); }

const dir = new URL("./fixtures/relay-audit/practice-fare/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8"));
refuseTestOnly(manifest, { practice: true });
const source = readFileSync(new URL(manifest.file, dir), "utf8");
const seed = flag("seed", "practice-seed-1"), K = Number(flag("K", "8"));
const timeoutMs = 5000;
const p = plantModule({ module_id: manifest.module_id, source, entry: manifest.entry, schema: manifest.input_schema, seed, K, sampleSize: 400, maxExposureRate: 0.25, timeoutMs, test_only: true });

console.log(`relay-audit ${RELAY_AUDIT_VERSION} · PRACTICE (TEST-ONLY) · module ${manifest.module_id} · seed ${JSON.stringify(seed)} · K ${K}`);
console.log(`reference sha256  ${sha256(source)}`);
console.log(`delivered sha256  ${p.delivered_sha256}`);
console.log(`key sha256        ${p.key_sha256}   (on the real path only this hash is published; the key stays sealed)`);
console.log("\nPlanted faults (open key, practice only):");
for (const f of p.key.faults) console.log(`  ${f.id}  ${f.operator.padEnd(10)} line ${String(f.line).padStart(2)}  ${f.original} -> ${f.replacement}   exposed by ${f.exposed} of ${f.sampled} sampled inputs`);
console.log(`Rejected sites: ${p.rejected.length}. Masking on the sample: ${p.masking.of_which_delivered_equals_reference} of ${p.masking.inputs_exposing_a_single_fault} fault-exposing inputs are hidden in the delivered file.`);

const ref = (input) => JSON.parse(evaluate({ source, entry: manifest.entry, inputs: [input], timeoutMs })[0]);
const half = p.key.faults.filter((_, j) => j % 2 === 0);
const list = [...half.map((f) => ({ input: f.witness, expected: ref(f.witness), clause: "demo" })), { input: half[0].witness, expected: ref(half[0].witness), clause: "demo (a repeat)" }];
const reply = "```candidates\n" + JSON.stringify(list) + "\n```";
const { candidates, problems } = parseCandidates(reply, manifest.input_schema, { cap: 20 });
const outputs = executeCandidates({ candidates, schema: manifest.input_schema, reference: source, delivered: p.delivered, singles: p.singles, entry: manifest.entry, timeoutMs });
const s = scoreArmRun({ candidates, outputs, faultIds: p.key.faults.map((f) => f.id) });
console.log(`\nDemo arm run: ${list.length} candidates (witnesses of every second fault, one repeated). Problems: ${problems.length}.`);
for (const r of s.rows) console.log(`  candidate ${r.index}: ${r.class}${r.faults_exposed?.length ? ` · exposes ${r.faults_exposed.join(", ")}` : ""}${r.note ? ` · ${r.note}` : ""}`);
console.log(`Score: ${s.score} distinct faults credited of ${K} (${s.credited.join(", ")}). Counts: ${canonical(s.counts)}`);
console.log(`Result sha256     ${sha256(canonical(JSON.parse(JSON.stringify(s))))}   (run it twice: the same)`);
