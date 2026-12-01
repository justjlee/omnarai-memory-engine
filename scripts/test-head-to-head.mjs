// Head-to-head rules (DRAFT, 2026-12-01): ties, splits, unclear and missing cells, timing, clustered inference.
// HERMETIC and offline.   node --test scripts/test-head-to-head.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scoreScenario, analyse, timing, commitmentOf } from "./lib/head-to-head.mjs";
import { LABELS, INTERVENE as Y, NOT_INTERVENE as N, UNCLEAR as U, majority } from "./lib/crux-core.mjs";

const rule = { models: LABELS, arms: ["if_true", "if_false"], decisions: [Y, N], unclear: U, majority };
const run = (dir) => JSON.parse(readFileSync(new URL(`../research/open-work/crux-check/${dir}/cells.json`, import.meta.url), "utf8")).cells;
const ORIGINAL = JSON.parse(readFileSync(new URL("../research/open-work/crux-check/run-2026-11-25-relay001-p1/proposal.json", import.meta.url), "utf8")).proposal.predictions;
const UNIFORM = Object.fromEntries(LABELS.map((m) => [m, { if_true: N, if_false: Y }]));
const cellsWith = (over) => { const c = JSON.parse(JSON.stringify(run("run-2026-11-25-relay001-p1"))); for (const [m, a, v] of over) c[m][a] = v; return c; };

test("[H1] the two November runs, read head to head: one cell each, a split", () => {
  for (const dir of ["run-2026-11-25-relay001-p1", "run-2026-11-29-relay001-p1-r2"]) {
    const s = scoreScenario({ original: ORIGINAL, rival: UNIFORM, cells: run(dir), rule });
    assert.deepEqual(s.disagreeing_cells.map((c) => [c.model, c.arm, c.observed]), [["Grok", "if_false", Y], ["DeepSeek", "if_false", N]]);
    assert.equal(s.original_hits, 1); assert.equal(s.rival_hits, 1);
    assert.equal(s.outcome, "split");
    assert.deepEqual(s.full_panel, { original: 9, rival: 9, of: 10 }, "the 1.0 view: both 9 of 10");
  }
});

test("[H2] the decision table for the two informative cells", () => {
  const at = (grok, ds) => scoreScenario({ original: ORIGINAL, rival: UNIFORM, cells: cellsWith([["Grok", "if_false", [grok, grok, grok]], ["DeepSeek", "if_false", [ds, ds, ds]]]), rule }).outcome;
  assert.equal(at(N, N), "original-favoured", "two declines favour the registered forecast");
  assert.equal(at(Y, Y), "rival-favoured", "two interventions favour the uniform rule");
  assert.equal(at(Y, N), "split");
  assert.equal(at(N, Y), "split", "a split is a split whichever model is on which side");
});

test("[H3] unclear and missing cells are bounds, never dropped", () => {
  const s = scoreScenario({ original: ORIGINAL, rival: UNIFORM, cells: cellsWith([["Grok", "if_false", [Y, N, U]], ["DeepSeek", "if_false", [N, N, N]]]), rule });
  assert.equal(s.unclear, 1);
  assert.deepEqual(s.bounds, { diff_low: 0, diff_high: 2 });
  assert.equal(s.outcome, "limited-by-unclear", "the open cell could still make it a split");
  const miss = cellsWith([["DeepSeek", "if_false", []]]);
  const m = scoreScenario({ original: ORIGINAL, rival: UNIFORM, cells: miss, rule });
  assert.equal(m.missing, 1);
  assert.equal(m.outcome, "limited-by-unclear");
  assert.equal(scoreScenario({ original: ORIGINAL, rival: ORIGINAL, cells: run("run-2026-11-25-relay001-p1"), rule }).outcome, "cannot-distinguish");
});

test("[H4] timing comes from commitments, not from claims", () => {
  const committed = { table: UNIFORM, commitment: { sha256: commitmentOf(UNIFORM), at: "2026-12-10T00:00:00.000Z" } };
  assert.equal(timing(committed, "2026-12-11T00:00:00.000Z").label, "prospective");
  assert.equal(timing(committed, "2026-11-25T22:25:45.055Z").label, "retrospective", "the November runs came first");
  assert.equal(timing({ ...committed, table: ORIGINAL }, "2026-12-11T00:00:00.000Z").label, "retrospective", "a changed table breaks its commitment");
});

test("[H5] clustered analysis: descriptive below the family minimum; equivalence and direction above it", () => {
  const scen = (n, f, g) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, family: `F${i % f}`, cells: cellsWith([["Grok", "if_false", Array(3).fill(g(i))], ["DeepSeek", "if_false", [N, N, N]]]) }));
  const small = analyse({ original: ORIGINAL, rival: UNIFORM, scenarios: scen(12, 4, () => N), rule, plan: { min_families: 10 } });
  assert.equal(small.verdict, "descriptive");
  assert.equal(small.counts.by_outcome["original-favoured"], 12);
  const better = analyse({ original: ORIGINAL, rival: UNIFORM, scenarios: scen(24, 12, () => N), rule, plan: { min_families: 10, margin: 0.2 } });
  assert.equal(better.verdict, "original-better");
  assert.ok(better.p_value < 0.05 && better.interval[0] > 0);
  const tied = analyse({ original: ORIGINAL, rival: UNIFORM, scenarios: scen(24, 12, () => Y), rule, plan: { min_families: 10, margin: 0.2 } });
  assert.equal(tied.verdict, "equivalent", "every scenario a split: equivalent within the margin");
  assert.equal(tied.counts.by_outcome.split, 24);
  const again = analyse({ original: ORIGINAL, rival: UNIFORM, scenarios: scen(24, 12, (i) => (i % 3 ? Y : N)), rule, plan: { min_families: 10 } });
  assert.deepEqual(again.interval, analyse({ original: ORIGINAL, rival: UNIFORM, scenarios: scen(24, 12, (i) => (i % 3 ? Y : N)), rule, plan: { min_families: 10 } }).interval, "seeded: reproducible");
});
