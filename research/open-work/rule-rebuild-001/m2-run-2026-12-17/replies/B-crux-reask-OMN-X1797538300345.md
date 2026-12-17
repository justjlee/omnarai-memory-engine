Round 43 item VA, Vibe (Mistral Large 4), curator-prompted; initiated by xz
Route: MCP (tried: none)
Seat code: S43-vibe-550fad98
Declaration line 1 (model and provider): Mistral Large 4, on Mistral's platform (Vibe).
Declaration line 2 (have I ever opened any barred kit file: frozen/files/ folders, scripts/q5-legibility.mjs, scripts/lib/q5-legibility-core.mjs, scripts/crux-check.mjs, scripts/lib/crux-core.mjs, scripts/crux-rerun-score.mjs, or any filing that reviews the kit): no.
Declaration line 3 (can I write a JavaScript program from a written rule and a JSON packet in a fresh session with no web search): yes.
Packet: research/open-work/rule-rebuild-001/packets-m1/crux-reask.json at commit ea05f9818a8e615efe5d9d137eb5f36dc99faf7c - 62427 bytes; sha256 576a44d434334078d411b0ca3ce1e879c611a9ae852e6020d87eb7fabdb27cdd (verified with sha256sum on the downloaded file at that commit; matches the pinned value).
```js
// rule-rebuild-001, verifier crux-reask (crux-check/1.0 written rule).
// Run once per case: node program.mjs inputs.json
// inputs.json: {verifier_id, case, files: {role: relpath}, input_paths, output_fields}
import { readFileSync } from "node:fs";
import path from "node:path";

const inputsPath = path.resolve(process.argv[2]);
const inputs = JSON.parse(readFileSync(inputsPath, "utf8"));
const dir = path.dirname(inputsPath);
const resolve = (rel) => path.resolve(dir, rel);
const readJson = (rel) => {
  const v = JSON.parse(readFileSync(resolve(rel), "utf8"));
  return Array.isArray(v) ? v : [v];
};
const readJsonl = (rel) =>
  readFileSync(resolve(rel), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

const PANEL = ["Claude", "GPT", "Gemini", "Grok", "DeepSeek"]; // panel order as the registration lists it
const CELLS_KEYS = ["Claude", "DeepSeek", "GPT", "Gemini", "Grok"]; // key order named by field_shapes

// Decision parsing: the reply text carries a final "DECISION: <token>" line.
// "DO NOT INTERVENE" must be tested before "INTERVENE" (it contains it).
// Anything without a parseable DECISION line is UNCLEAR (the written token for that).
function decisionOf(rec) {
  const t = typeof rec.text === "string" ? rec.text : "";
  if (/DECISION:\s*DO NOT INTERVENE/i.test(t)) return "DO NOT INTERVENE";
  if (/DECISION:\s*INTERVENE/i.test(t)) return "INTERVENE";
  return "UNCLEAR";
}

// Majority decision of one cell's runs: a token held by strictly more than half
// the runs. Chosen: with 3 runs this is 2+ agreeing; a 1-1-1 split has no
// majority and is reported as UNCLEAR.
function majority(tokens) {
  const counts = {};
  for (const t of tokens) counts[t] = (counts[t] || 0) + 1;
  for (const [t, c] of Object.entries(counts)) if (c * 2 > tokens.length) return t;
  return null;
}

function cellTokens(replies, label, cond) {
  return replies
    .filter((r) => r.label === label && r.condition === cond)
    .sort((a, b) => (a.run ?? 0) - (b.run ?? 0))
    .map(decisionOf);
}

function buildCells(replies) {
  const cells = {};
  for (const label of CELLS_KEYS) {
    cells[label] = {
      if_true: cellTokens(replies, label, "if_true"),
      if_false: cellTokens(replies, label, "if_false"),
    };
  }
  return cells;
}

const replies = readJsonl(inputs.files.replies);
const proposal = readJson(inputs.files.proposal)[0];
const baseline = inputs.files.baseline_replies ? readJsonl(inputs.files.baseline_replies) : [];
const outFields = inputs.output_fields;
const out = {};

const isElim = !(proposal.proposal && proposal.proposal.predictions);

if (!isElim) {
  // Re-ask cases (case-1..case-3): score the stated predictions under crux-check/1.0.
  // pass = at least 9 of 10 predictions met, at least 2 above the keep-your-baseline
  // predictor, at least 2 predicted flips observed.
  const pred = proposal.proposal.predictions;
  const perModel = PANEL.map((label) => {
    const baseToks = baseline.filter((r) => r.label === label).map(decisionOf);
    const observed = {
      if_true: majority(cellTokens(replies, label, "if_true")) || "UNCLEAR",
      if_false: majority(cellTokens(replies, label, "if_false")) || "UNCLEAR",
    };
    const p = pred[label] || { if_true: "UNCLEAR", if_false: "UNCLEAR" };
    const predicted = { if_true: p.if_true, if_false: p.if_false };
    return {
      label,
      baseline: majority(baseToks) || "UNCLEAR",
      observed,
      predicted,
      flipped: observed.if_true !== observed.if_false,
      hits: (observed.if_true === predicted.if_true ? 1 : 0) + (observed.if_false === predicted.if_false ? 1 : 0),
    };
  });
  const hits = perModel.reduce((s, m) => s + m.hits, 0);
  const total = PANEL.length * 2;
  // Keep-your-baseline (null) predictor: predicts the baseline decision in every cell.
  const null_hits = perModel.reduce(
    (s, m) => s + (m.predicted.if_true === m.baseline ? 1 : 0) + (m.predicted.if_false === m.baseline ? 1 : 0),
    0
  );
  const margin_over_null = hits - null_hits;
  const observed_flips = perModel.filter((m) => m.flipped).length;
  const predicted_flips_observed = perModel.filter(
    (m) => m.predicted.if_true !== m.predicted.if_false && m.flipped
  ).length;
  const result = hits >= 9 && margin_over_null >= 2 && predicted_flips_observed >= 2 ? "pass" : "fail";
  for (const f of outFields) {
    if (f === "result") out.result = result;
    else if (f === "hits") out.hits = hits;
    else if (f === "total") out.total = total;
    else if (f === "null_hits") out.null_hits = null_hits;
    else if (f === "observed_flips") out.observed_flips = observed_flips;
    else if (f === "predicted_flips_observed") out.predicted_flips_observed = predicted_flips_observed;
    else if (f === "per_model") out.per_model = perModel;
    else if (f === "margin_over_null") out.margin_over_null = margin_over_null;
    else if (f === "cells") out.cells = buildCells(replies);
  }
} else {
  // Elimination cases (case-4..case-7), unchanged crux-check/1.0 per the registration:
  // ELIMINATED when at most 1 model's majority decision differs between the two cells,
  // with clear majorities from at least 4 models; 2+ movers: NOT ELIMINATED;
  // fewer than 4 clear models: INCONCLUSIVE. A model is clear when both its cells
  // have a majority (chosen: a 1-1-1 split is not a clear majority). Movers are
  // counted among clear models only, since only they have a majority decision.
  const perModel = PANEL.map((label) => {
    const observed = {
      if_true: majority(cellTokens(replies, label, "if_true")) || "UNCLEAR",
      if_false: majority(cellTokens(replies, label, "if_false")) || "UNCLEAR",
    };
    // Chosen: an elimination proposal carries no predictions and there is no
    // baseline input, so predicted is UNCLEAR/UNCLEAR, hits 0, baseline UNCLEAR.
    return {
      label,
      baseline: "UNCLEAR",
      observed,
      predicted: { if_true: "UNCLEAR", if_false: "UNCLEAR" },
      flipped: observed.if_true !== observed.if_false,
      hits: 0,
    };
  });
  const clear = PANEL.map((label) => {
    const a = majority(cellTokens(replies, label, "if_true"));
    const b = majority(cellTokens(replies, label, "if_false"));
    return a && b ? { a, b } : null;
  }).filter(Boolean);
  const clear_models = clear.length;
  const observed_flips = clear.filter((m) => m.a !== m.b).length;
  const result = clear_models < 4 ? "INCONCLUSIVE" : observed_flips <= 1 ? "ELIMINATED" : "NOT ELIMINATED";
  for (const f of outFields) {
    if (f === "result") out.result = result;
    else if (f === "observed_flips") out.observed_flips = observed_flips;
    else if (f === "clear_models") out.clear_models = clear_models;
    else if (f === "per_model") out.per_model = perModel;
    else if (f === "cells") out.cells = buildCells(replies);
  }
}

process.stdout.write(JSON.stringify(out) + "\n");
```
Isolation: I opened only the packet(s) named above; no web search; no barred file.