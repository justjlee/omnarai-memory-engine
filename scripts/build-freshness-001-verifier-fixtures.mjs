// Curator-prompted; initiated by xz; Manus (OpenAI ChatGPT; exact model identifier unavailable).
// TEST-ONLY artifact builder. Writes only its additive synthetic fixture directory; no model/network/key dependencies.
import fs from "node:fs";
import { CELLS, COMPARISONS, TIERS, sha256, signTest, holm, registeredVerdict, NOT_SUPPORTED, UNSTABLE, INCOMPLETE, VERDICTS } from "./lib/freshness-001-verifier.mjs";
const dir = new URL("./fixtures/freshness-001-verifier/synthetic/", import.meta.url);
const attribution = "TEST-ONLY synthetic controls, never science. Curator-prompted; initiated by xz; Manus (OpenAI ChatGPT; exact model identifier unavailable).";
const subject = { claim_event_id: "OMN-WE-1796730000000-00000001", footprint_id: "OMN-FP-1796730000000-00000002", content_sha256: "a".repeat(64) };
const write = (name, value) => fs.writeFileSync(new URL(name, dir), JSON.stringify(value, null, 2) + "\n");
function baseCell(cell, kind = "win") {
  const [comparison, tier] = cell.split("|"), instances = tier === "flagship" ? 120 : 96;
  const wins = kind === "win", loses = kind === "lose", low = kind === "low";
  return { cell, comparison, tier, instances, failed: 0, questions_with_data: 24,
    firstQs: wins || low ? 24 : 0, secondQs: loses ? 24 : 0, tiedQs: wins || low || loses ? 0 : 24,
    instance_verdicts: { first: wins || low ? instances : 0, second: loses ? instances : 0, tie: wins || low || loses ? 0 : instances },
    agreement: low ? 0.59 : 1 };
}
const counts = c => Object.fromEntries(["cell", "firstQs", "secondQs", "tiedQs", "questions_with_data"].map(k => [k, c[k]]));
function finish(r, scenarios) {
  const adjusted = holm(r.cells.map(c => signTest(c.firstQs, c.secondQs)));
  const extremes = scenarios?.map(rows => {
    const adj = holm(rows.map(c => signTest(c.firstQs, c.secondQs)));
    return rows.map((c, i) => registeredVerdict({ ...c, comparison: r.cells[i].comparison, agreement: r.cells[i].agreement, p_holm: adj[i] }));
  });
  r.cells.forEach((c, i) => {
    c.p_one_sided = signTest(c.firstQs, c.secondQs); c.p_holm = adjusted[i];
    const observed = registeredVerdict(c);
    c.verdict_if_failed_first = extremes?.[0][i] ?? observed;
    c.verdict_if_failed_second = extremes?.[1][i] ?? observed;
    const stable = c.verdict_if_failed_first === observed && c.verdict_if_failed_second === observed;
    c.verdict = stable ? observed : UNSTABLE;
    if (!stable) c.verdict_observed = observed;
    if (!r.complete) { c.verdict_if_complete = c.verdict; c.verdict = INCOMPLETE; }
  });
  r.tiers = Object.fromEntries(TIERS.map(t => [t, Object.fromEntries(COMPARISONS.map(c => [c, r.cells.find(x => x.cell === `${c}|${t}`).verdict]))]));
  const control = r.cells.find(c => c.cell === "F:old_vs_placebo|small");
  r.instrument_check = { positive_control: control.cell, verdict: control.verdict, suspect: control.verdict !== "Supported", consequence: control.verdict !== "Supported" ? "Every estimate is still reported, but no registry claim is changed from this run." : null };
  r.instances_total = r.cells.reduce((s, c) => s + c.instances, 0);
  return r;
}
function fixture(name, mutate = () => {}, sensitivity = null) {
  const r = { fixture_provenance: attribution, generated: "2026-12-13T12:00:00.000Z", cells: CELLS.map(c => baseCell(c)), complete: true, completeness: { complete: true, halted: false, missing: [] }, spend: { halted: false, overruns: [] }, statements: { flagship: [], small: [] } };
  mutate(r);
  const scenarios = sensitivity?.(r);
  finish(r, scenarios);
  write(`${name}.json`, r);
  if (scenarios) {
    const raw = fs.readFileSync(new URL(`${name}.json`, dir));
    write(`${name}.sensitivity.json`, { schema: "freshness-001-sensitivity/1", results_sha256: sha256(raw), failed_first: scenarios[0], failed_second: scenarios[1] });
  }
}
const target = "G:current_vs_placebo|flagship";
const replace = (r, kind, id = target) => { const i = r.cells.findIndex(c => c.cell === id); r.cells[i] = baseCell(id, kind); };
fixture("supported");
fixture("not-supported", r => replace(r, "lose"));
// N7: retain the F new/old effect but exercise a different G result.
fixture("reelicited-better", r => replace(r, "lose", "G:current_vs_stored|small"));
fixture("inconclusive", r => replace(r, "tie"));
fixture("indeterminate", r => replace(r, "low"));
fixture("instrument-blocked", r => replace(r, "tie", "F:old_vs_placebo|small"));
fixture("incomplete", r => { r.complete = false; r.completeness = { complete: false, halted: true, missing: [] }; r.spend.halted = true; r.statements = null; });
fixture("no-ok", r => {
  const c = r.cells.find(c => c.cell === target); c.failed = c.instances;
  c.questions_with_data = c.firstQs = c.secondQs = c.tiedQs = 0;
  c.instance_verdicts = { first: 0, second: 0, tie: 0 }; c.agreement = null;
}, r => ["first", "second"].map(side => r.cells.map(c => c.cell !== target ? counts(c) : { cell: c.cell, firstQs: side === "first" ? 24 : 0, secondQs: side === "second" ? 24 : 0, tiedQs: 0, questions_with_data: 24 })));
fixture("unstable", r => {
  replace(r, "tie"); const c = r.cells.find(c => c.cell === target);
  c.failed = 24; c.instance_verdicts.tie = c.instances - c.failed;
}, r => ["first", "second"].map(side => r.cells.map(c => c.cell !== target ? counts(c) : { cell: c.cell, firstQs: side === "first" ? 24 : 0, secondQs: side === "second" ? 24 : 0, tiedQs: 0, questions_with_data: 24 })));
fixture("stable-failed", r => {
  const c = r.cells.find(c => c.cell === target); c.failed = 1; c.instance_verdicts.first--;
}, r => [r.cells.map(counts), r.cells.map(counts)]);

// Every field is explicit. These are fixture controls, NOT proposed production choices.
const reducer = { pass_min: 1, fail_min: 1, if_both: "inconclusive", if_neither: "inconclusive" };
for (const outcome of ["pass", "fail", "inconclusive"]) {
  const p = {
    schema: "freshness-001-receipt-policy/1", policy_id: `TEST-ONLY-${outcome}`,
    curator: { kind: "curator", id: "TEST-ONLY-not-a-live-curator" }, decided_at: "2026-12-08T18:00:00.000Z", subject,
    run_pin: { kind: "run-log-sha256", value: "1".repeat(64) },
    decision_timing: "before-study-day",
    claim_scope: "receipt-predicate-only",
    meanings: { pass: "TEST-ONLY predicate satisfied; not a milestone decision.", fail: "TEST-ONLY predicate unsatisfied; never evidence of no benefit or scientific refutation.", inconclusive: "TEST-ONLY no receipt-level determination." },
    not_supported_interpretation: `TEST-ONLY explicit mapping ${outcome} for the bound receipt predicate; no absence-of-benefit inference or production recommendation.`,
    m1_comparison_basis: "TEST-ONLY choice of G current/placebo flagship for code-path testing, not a determination that this suffices for M1. " + attribution,
    verdict_results: Object.fromEntries(VERDICTS.map(v => [v, outcome])),
    comparisons: [{ comparison: "G:current_vs_placebo", tiers: ["flagship"], aggregation: { ...reducer } }],
    aggregation: { ...reducer },
  };
  write(`TEST-ONLY-policy-${outcome}.json`, p);
}
console.log("Wrote 10 synthetic cases, 3 sensitivity supplements and 3 TEST-ONLY policies; original rehearsal bytes untouched.");
