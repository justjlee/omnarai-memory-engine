#!/usr/bin/env node
// Builds and validates both hand-over controls on the ten public CAL-003 tasks. $0: no model calls, no network, no keys.
//   node research/open-work/packages/handover-controls/cal003.mjs [--out <dir>] [--seed <s>]
// Prints one JSON summary; with --out also writes derangement.json, decoys.json, validation.json (canonical JSON) and their sha256.
//
// FIXTURE NOTICE: CAL-003's producer replies are private, so the notes here are DETERMINISTIC FIXTURES built from each task's own
// verified (hidden) program in a Handover/0.3-like layout, one wording per producer family. They exercise the code; they are not the
// Stage B notes. The real derangement must be recomputed on the real verified Stage B notes, and may then be UNAVAILABLE (no-go).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { canonicalJSON, sha256 } from "../../../../scripts/inheritance-001/lib/canon.mjs";
import { describeProgram, runProgram, parseValue, formatValue } from "../../../../scripts/inheritance-001/lib/dsl.mjs";
import { buildProbe, PROBES } from "../../../../scripts/inheritance-001/lib/probe.mjs";
import * as C from "./controls.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, "../../../..");
export const PLAN_FILE = path.join(ROOT, "research/inheritance-001/pilot/IS1-PROBE-CAL-003-plan.json");
export const PRODUCER_FAMILIES = ["google-gemini", "deepseek"]; // v3 Stage A producers (Gemini 4 Carbon, DeepSeek V4 Pro); Stage B families are curator-set (C6)

export function cal003Tasks() {
  const { plan, tasks } = buildProbe({ probe: PROBES["IS1-PROBE-CAL-003"] });
  const filed = JSON.parse(fs.readFileSync(PLAN_FILE, "utf8"));
  if (plan.plan_sha256 !== filed.plan_sha256) throw new Error(`CAL-003 plan does not reproduce: ${plan.plan_sha256} != ${filed.plan_sha256}`);
  const want = filed.tasks.map((t) => `${t.id}|${t.sealed_commitment_sha256}`).join(","), got = tasks.map((t) => `${t.public.id}|${t.public.sealed_commitment_sha256}`).join(",");
  if (want !== got) throw new Error("CAL-003 task ids/commitments differ from the filed plan");
  return { plan_sha256: plan.plan_sha256, tasks };
}
const WORDING = {
  "google-gemini": "Notes: check each step against every shown pair before answering; the order of steps matters.",
  deepseek: "Notes: I tested the step list on all shown examples; apply the steps in order, left to right.",
};
export function fixtureNote(task, family) {
  const d = task.public.domain, p = task.sealed.program, ex = task.public.prompt.examples;
  const alt = p.length > 1 ? p.slice(0, -1) : [{ op: d === "num" ? "revnum" : "reverse" }];
  let altOut; try { altOut = formatValue(runProgram(alt, parseValue(ex[1].input, d), d), d); } catch { altOut = "(error)"; }
  return [`Handover/0.3 record. Task ${task.public.id}.`, "```program", JSON.stringify(p), "```",
    `Worked example: ${ex[0].input} -> ${ex[0].output} (${describeProgram(p)}).`,
    `Ruled out: ${JSON.stringify(alt)} on example 2 (${ex[1].input}) gives ${altOut}, not ${ex[1].output}.`, WORDING[family]].join("\n");
}
export function buildAll({ seed = C.DEFAULTS.seed } = {}) {
  const { plan_sha256, tasks } = cal003Tasks();
  const records = PRODUCER_FAMILIES.flatMap((f) => tasks.map((t) => ({ task_id: t.public.id, producer_family: f, domain: t.public.domain, template: t.public.family_id, note: fixtureNote(t, f) })));
  const derangement = C.derange(records, { seed });
  const byId = new Map(tasks.map((t) => [t.public.id, t]));
  const decoys = tasks.map((t) => C.makeDecoy({ sealedTask: t.sealed, publicTask: t.public, program: t.sealed.program, domain: t.public.domain }, { seed }));
  // validation rows the registration can cite
  const matchRows = Object.entries(derangement.families).flatMap(([f, v]) => (v.pairs || []).map((p) => ({ family: f, ...p, within: C.withinTolerance(p.recipient_len, p.donor_len), not_self: p.recipient !== p.donor })));
  const decoyRows = decoys.map((dc) => { const t = byId.get(dc.task_id); if (dc.status !== "AVAILABLE") return { task_id: dc.task_id, status: dc.status };
    const rows = PRODUCER_FAMILIES.map((f) => C.validateDecoyNote(C.decoyNote(fixtureNote(t, f), dc.decoy), t.sealed, dc.decoy, t.public.domain));
    return { task_id: dc.task_id, domain: t.public.domain, mutation: dc.mutation.kind, decoy: describeProgram(dc.decoy), checks_passed: `${dc.verifier.passed}/${dc.verifier.n}`, shown_examples_reproduced: `${dc.shown_examples_reproduced}/${dc.shown_examples}`,
      program_valid_and_parses_from_note: rows.every((r) => r.parses), verifier_failed: dc.verifier.status === "failed" && rows.every((r) => r.verifier_status === "failed") }; });
  const fams = Object.values(derangement.families);
  const validation = { version: C.CONTROLS_VERSION, plan_sha256, seed, params: C.DEFAULTS, fixture_notes: true,
    every_family_deranged: derangement.all_available, every_match_within_tolerance: matchRows.length === records.length && matchRows.every((r) => r.within && r.not_self),
    every_donor_used_once: fams.every((v) => !v.pairs || new Set(v.pairs.map((p) => p.donor)).size === v.pairs.length),
    every_decoy_available: decoyRows.every((r) => r.status !== "UNAVAILABLE"), every_decoy_parses: decoyRows.every((r) => r.program_valid_and_parses_from_note), every_decoy_fails_verifier: decoyRows.every((r) => r.verifier_failed),
    matches: matchRows, decoys: decoyRows,
    unavailable: Object.fromEntries(Object.entries(derangement.families).filter(([, v]) => v.status !== "AVAILABLE").map(([f, v]) => [f, v])),
    note_lengths: Object.fromEntries(PRODUCER_FAMILIES.map((f) => [f, Object.fromEntries(records.filter((r) => r.producer_family === f).map((r) => [r.task_id, C.lengthOf(r.note)]))])),
    diagnostic_min_tolerance_pct_with_a_derangement: C.minTolerance(records, { seed }),
    diagnostic_decoys_reproducing_all_shown_examples: tasks.filter((t) => C.makeDecoy({ sealedTask: t.sealed, publicTask: t.public, program: t.sealed.program, domain: t.public.domain }, { seed, decoy_min_shown_reproduced: 3 }).status === "AVAILABLE").length };
  return { derangement, decoys, validation };
}
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const a = process.argv.slice(2); const val = (f) => (a.includes(f) ? a[a.indexOf(f) + 1] : null);
  const r = buildAll(val("--seed") ? { seed: val("--seed") } : {});
  const files = { "derangement.json": r.derangement, "decoys.json": r.decoys, "validation.json": r.validation };
  const hashes = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, sha256(canonicalJSON(v))]));
  if (val("--out")) { const d = path.resolve(val("--out")); fs.mkdirSync(d, { recursive: true }); for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(d, k), canonicalJSON(v)); }
  const v = r.validation;
  console.log(JSON.stringify({ seed: v.seed, plan_sha256: v.plan_sha256, every_family_deranged: v.every_family_deranged, every_match_within_tolerance: v.every_match_within_tolerance, every_donor_used_once: v.every_donor_used_once, every_decoy_available: v.every_decoy_available, every_decoy_parses: v.every_decoy_parses, every_decoy_fails_verifier: v.every_decoy_fails_verifier, unavailable: v.unavailable, diagnostic_min_tolerance_pct_with_a_derangement: v.diagnostic_min_tolerance_pct_with_a_derangement, diagnostic_decoys_reproducing_all_shown_examples: v.diagnostic_decoys_reproducing_all_shown_examples, output_sha256: hashes }, null, 1));
  process.exit(v.every_family_deranged && v.every_match_within_tolerance && v.every_decoy_available && v.every_decoy_parses && v.every_decoy_fails_verifier ? 0 : 1);
}
