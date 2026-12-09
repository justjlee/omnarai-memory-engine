#!/usr/bin/env node
// Relay audit, practice demo (DRAFT, not registered; DL-0072). No network, no model call, no file written.
//   node scripts/relay-audit.mjs practice [--seed <text>] [--K <n>]
// Plants K faults in the TEST-ONLY practice module, prints the key (it is an OPEN key: practice only), then scores a
// demo candidate list built from the fault witnesses, so a reviewer can see every step and repeat it byte for byte.
import { readFileSync } from "node:fs";
import { canonical, parseCandidates, scoreArmRun, refuseTestOnly, sha256, RELAY_AUDIT_VERSION } from "./lib/relay-audit-core.mjs";
import { plantModule, evaluate, executeCandidates } from "./lib/relay-audit-run.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name, fallback) => { const j = rest.indexOf(`--${name}`); return j >= 0 ? rest[j + 1] : fallback; };
if (cmd !== "practice") { console.error("usage: node scripts/relay-audit.mjs practice [--seed <text>] [--K <n>]"); process.exit(2); }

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
