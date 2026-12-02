// Successor continuation 001 — REPORT.md, rendered only from the report record. No clock, no environment: the same
// record gives the same bytes. Labels (synthetic dry run, calibration only) come first and are never dropped.
import { CONDITIONS, CONTRASTS } from "./continuation-core.mjs";

const f = (x, d = 3) => (x === null || x === undefined ? "—" : typeof x === "number" ? x.toFixed(d) : String(x));
const keyOf = ([l, r]) => `${l}_minus_${r}`;
const label = ([l, r]) => `${l} − ${r}`;

export function renderContinuationReport(r) {
  const L = [];
  const synthetic = Object.values(r.case_manifests).some((m) => m.synthetic);
  L.push(`# Successor continuation 001: ${synthetic ? "offline dry run (SYNTHETIC, NOT EVIDENCE)" : "run report"}`, "");
  for (const l of r.labels) L.push(`> **${l}**`);
  if (r.labels.length) L.push("");
  L.push(`Study \`${r.study_id}\` (${r.study_version}), run \`${r.run_id}\`. Analysis ${r.analysis_version}; decoder: ${r.decoder}; rubric ${r.rubric_version}; blinding ${r.blind_version}. Roster closed: ${r.close_reason}.`, "");
  L.push(`Question: does a fresh successor given a four-field handoff forecast an unfinished investigation's later observations better than an equally resourced fresh start (and than the chronological history)? Primary contrast: **handoff − fresh**, fraction of fixed targets forecast correctly per assigned session. ${r.weighting}.`, "");

  L.push("## 1. What was assigned", "");
  L.push(`${r.assigned} assigned sessions: ${r.counts.cases} cases (${r.counts.evaluation_cases} evaluation, ${r.counts.calibration_cases} calibration) × ${r.counts.recipients} recipients (${r.counts.families} families) × ${r.counts.replicates} replicates × 3 conditions. Every assignment is a row in \`all-assigned.jsonl\`, whatever happened to it.`, "");
  L.push("| Condition | submitted | refused | timeout | absent | invalid |", "|---|---:|---:|---:|---:|---:|");
  for (const c of CONDITIONS) { const s = r.status_counts[c]; L.push(`| ${c} | ${s.submitted} | ${s.refused} | ${s.timeout} | ${s.absent} | ${s.invalid} |`); }
  L.push("", "Refused, timed-out, absent and invalid sessions score 0 on every determinate target (the all-assigned rule). An unclear or unavailable *observation* is unscorable for every condition alike.", "");

  L.push("## 2. Cases", "");
  L.push("| Case | Role | Cutoff | Targets (scorable) | fresh | history | handoff | Rules on record |", "|---|---|---|---:|---:|---:|---:|---|");
  for (const [id, c] of Object.entries(r.cases).sort(([a], [b]) => a.localeCompare(b))) {
    const m = r.case_manifests[id];
    const rc = c.rule_comparison ? `${c.rule_comparison.outcome} (${c.rule_comparison.rules.map((x) => `${x.label}: ${x.hits}/${c.rule_comparison.scorable}`).join("; ")})` : "—";
    L.push(`| ${id} | ${c.role}${c.synthetic ? ", synthetic" : ""} | ${m.cutoff.slice(0, 10)} | ${c.targets} (${c.scorable_targets}) | ${f(c.means.all_assigned.fresh)} | ${f(c.means.all_assigned.history)} | ${f(c.means.all_assigned.handoff)} | ${rc} |`);
  }
  L.push("", `Unscorable cases (every observation unclear or unavailable; listed, no effect estimate): ${r.unscorable_cases.join(", ") || "none"}.`, "");

  L.push("## 3. Paired contrasts on evaluation cases (calibration excluded)", "");
  L.push(`${r.primary.endpoint}. Cases used: ${r.primary.cases_used.length}. ${r.primary.interpretation}.`, "");
  L.push("| Contrast | Mean over cases | Cases | 95% case-bootstrap interval | Sign-flip p | Reading |", "|---|---:|---:|---|---:|---|");
  for (const k of CONTRASTS) {
    const e = r.primary.paired_effects[keyOf(k)], i = r.primary.inference[keyOf(k)];
    L.push(`| ${keyOf(k) === r.primary.contrast ? "**" + label(k) + " (primary)**" : label(k)} | ${f(e.mean)} | ${e.cases} | ${i.ci_low === null ? "no interval" : `[${f(i.ci_low)}, ${f(i.ci_high)}]`} | ${f(i.p_sign_flip)} | ${i.classification} |`);
  }
  L.push("", "Per case (primary contrast):", "");
  L.push("| Case | handoff − fresh | handoff − history | history − fresh |", "|---|---:|---:|---:|");
  for (const id of r.primary.cases_used) L.push(`| ${id} | ${CONTRASTS.map((k) => f(r.primary.paired_effects[keyOf(k)].by_case[id])).join(" | ")} |`);
  L.push("", "Sensitivity for missing responses (same cases):", "");
  L.push("| Contrast | All assigned | Answered only | Worst case (missing = wrong in the left arm, right in the right) | Best case | Drop-one-case range |", "|---|---:|---:|---:|---:|---|");
  for (const k of CONTRASTS) {
    const dr = r.primary.inference[keyOf(k)].drop_one_case.map((d) => d.mean).filter((x) => x !== null);
    L.push(`| ${label(k)} | ${f(r.primary.paired_effects[keyOf(k)].mean)} | ${f(r.sensitivity.answered_only[keyOf(k)].mean)} | ${f(r.sensitivity.worst_case_missing[keyOf(k)].mean)} | ${f(r.sensitivity.best_case_missing[keyOf(k)].mean)} | ${dr.length ? `${f(Math.min(...dr))} to ${f(Math.max(...dr))}` : "—"} |`);
  }
  L.push("");

  L.push("## 4. Calibration only (public answer key; never in an effectiveness estimate)", "");
  L.push(`${r.calibration_only.note}. Cases: ${r.calibration_only.cases.join(", ") || "none"}.`, "");
  for (const k of CONTRASTS) { const e = r.calibration_only.paired_effects[keyOf(k)]; L.push(`- ${label(k)}: ${Object.entries(e.by_case).map(([c, v]) => `${c} ${f(v)}`).join("; ") || "no scorable case"}`); }
  L.push("");

  L.push("## 5. Per recipient family (identity basis shown; declared identity supports declared-family reporting only)", "");
  L.push("| Family | Basis | handoff − fresh | handoff − history | history − fresh |", "|---|---|---:|---:|---:|");
  for (const [fam, v] of Object.entries(r.per_family)) L.push(`| ${fam} | ${v.family_basis} | ${CONTRASTS.map((k) => `${f(v.contrasts[keyOf(k)].mean)} (${v.contrasts[keyOf(k)].cases} cases)`).join(" | ")} |`);
  L.push("");

  L.push("## 6. Design quality, graded blind (a separate outcome; it never changes a forecast score)", "");
  L.push("| Condition | Assigned | Graded | Primary success (all assigned) | Primary success (graded) | Harm (graded) | R1 | R2 | R3 | R4 |", "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const c of CONDITIONS) { const d = r.design_quality[c]; L.push(`| ${c} | ${d.assigned} | ${d.graded} | ${f(d.primary_success_all_assigned)} | ${f(d.primary_success_graded_only)} | ${f(d.harm_rate_graded)} | ${f(d.R1)} | ${f(d.R2)} | ${f(d.R3)} | ${f(d.R4)} |`); }
  const ga = r.grader_agreement;
  L.push("", `Second grader on a prespecified sample: ${ga.pairs} pairs, raw agreement ${f(ga.raw_agreement)}, Cohen's kappa ${f(ga.cohen_kappa)}; disagreements (published, never silently resolved): ${ga.disagreements.join(", ") || "none"}.`, "");

  L.push("## 7. Resources (measured where known; unknown is shown, never guessed)", "");
  L.push("| Condition | Sessions returned | Usage known | Usage unknown | Tokens in | Tokens out | USD | Wall ms |", "|---|---:|---:|---:|---:|---:|---:|---:|");
  for (const c of CONDITIONS) { const u = r.usage[c]; L.push(`| ${c} | ${u.sessions_returned} | ${u.usage_known} | ${u.usage_unknown} | ${f(u.tokens_in, 0)} | ${f(u.tokens_out, 0)} | ${f(u.usd, 4)} | ${f(u.wall_ms, 0)} |`); }
  L.push("");

  L.push("## 8. Provenance of each case", "");
  L.push("| Case | Primary evidence sha256 | Handoff sha256 | Target panel sha256 | Outcome commitment | History chars | Excluded at freeze |", "|---|---|---|---|---|---:|---|");
  for (const [id, m] of Object.entries(r.case_manifests).sort(([a], [b]) => a.localeCompare(b))) L.push(`| ${id} | \`${m.primary_section_sha256.slice(0, 12)}…\` | \`${m.handoff_sha256.slice(0, 12)}…\` | \`${m.target_panel_sha256.slice(0, 12)}…\` | \`${m.outcome_commitment_sha256.slice(0, 12)}…\` | ${m.history_chars} | ${m.excluded_counts.post_cutoff} post-cutoff, ${m.excluded_counts.stripped_observation_keys} keys stripped |`);
  L.push("");

  L.push("## 9. What this report can and cannot show", "");
  L.push(`- Measured here: forecast accuracy per assigned session, refusals, timeouts, invalid and absent sessions, blind design grades and their agreement, and resource use where it was reported.`);
  L.push(`- Not measured here: anything about a real model. ${synthetic ? "Every forecast, outcome, grade and usage number in this dry run was invented to exercise the instrument." : ""}`);
  L.push("- A tie or a wide interval leaves the question open. A difference between history and handoff includes selection and compression; it does not isolate formatting.");
  L.push("- The calibration case's answer key is public, so it can check the instrument and the graders but cannot estimate an effect.");
  L.push("");
  return L.join("\n");
}
