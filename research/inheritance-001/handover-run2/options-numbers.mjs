#!/usr/bin/env node
// Hand-over Run 2: the numbers behind OPTIONS.md. Claude Duet (Anthropic, Claude), round 30 item 8A.
// curator-prompted; initiated by xz. $0: arithmetic only, no call. Options only; nothing here is chosen.
//   node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run2/options-numbers.mjs
// Prices: scripts/inheritance-001/lib/prices.mjs, the file Run 1's run config freezes as its price sheet (#271 RUN-DAY
// section 2.7: prices.mjs at 2684654, sha256 88a65929...). Run 1's sheet lists only its producers; the consumer rows used
// here come from the same file at the same sha256. Input rule as Run 1: ceil(chars / 4 x 1.6).
// Token shape per block, measured on the fake run (run-fake.mjs, a 3-example string task): the control's prompt without
// records is ~370 input tokens by that rule; records add their tokens x 1.6 to the consumer's input; the control's extra
// room is about the records' tokens plus the amortized curation share (small; taken here as 0, see OPTIONS.md).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PRICES } from "../../../scripts/inheritance-001/lib/prices.mjs";
import { priceUsd } from "../handover-run1/harness.mjs";
import { exactOneSidedSignP } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";

const PRICES_FILE = fileURLToPath(new URL("../../../scripts/inheritance-001/lib/prices.mjs", import.meta.url));
const rate = (m) => { const r = PRICES[m].filter((x) => x.from <= "2026-12-12").at(-1); return { in_per_m: r.in, out_per_m: r.out }; };
const BASE_IN = 370, SCALE = 1.6;
export const CONSUMERS = { "claude-sonnet-5-5": rate("claude-sonnet-5-5"), "gpt-6.1-sol": rate("gpt-6.1-sol") };

// Worst case: every call bills its whole cap (consumer cap; control cap + extra). Expected: Pilot 002's planning figure of
// 900 output tokens per call (PILOT-002-BUDGET.md, Sonnet), for both arms and both consumers (an assumption for GPT).
export function cost({ consumers, blocks, cap, budget }) {
  let worst = 0, expected = 0, worstOut = 0, worstIn = 0;
  for (const m of consumers) {
    const p = CONSUMERS[m];
    const tinC = BASE_IN + Math.ceil(budget * SCALE), tinK = BASE_IN, extra = budget;
    worst += blocks * (priceUsd(p, tinC, cap) + priceUsd(p, tinK, cap + extra));
    expected += blocks * (priceUsd(p, tinC, 900) + priceUsd(p, tinK, 900));
    worstOut += blocks * (cap + cap + extra); worstIn += blocks * (tinC + tinK);
  }
  return { calls: consumers.length * blocks * 2, worst_input_tokens: worstIn, worst_output_tokens: worstOut, worst_usd: +worst.toFixed(2), expected_usd: +expected.toFixed(2) };
}

// Exact chance, per family cell, that the rule says "helped", if blocks were independent with control solve rate p0 and
// consumer solve rate p1 (independent arms within a block: more discordant blocks than real paired data, see OPTIONS.md).
function lgam(n) { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; }
export function chanceHelped({ n, p0, p1, test, alpha, min_difference }) {
  const pb = p1 * (1 - p0), pc = p0 * (1 - p1), pt = 1 - pb - pc;
  let prob = 0;
  for (let b = 0; b <= n; b++) for (let c = 0; b + c <= n; c++) {
    const w = Math.exp(lgam(n) - lgam(b) - lgam(c) - lgam(n - b - c) + (b ? b * Math.log(pb) : 0) + (c ? c * Math.log(pc) : 0) + (n - b - c ? (n - b - c) * Math.log(pt) : 0));
    const ok = test === "exact-sign-one-sided" ? b > c && exactOneSidedSignP(b, c) <= alpha : (b - c) / n >= min_difference - 1e-12;
    if (ok) prob += w;
  }
  return +prob.toFixed(3);
}

function main() {
  const out = { prices_mjs_sha256: createHash("sha256").update(readFileSync(PRICES_FILE)).digest("hex"), consumer_prices: CONSUMERS, cost: [], budget: [], chance: [] };
  const sets = [["claude-sonnet-5-5"], ["gpt-6.1-sol"], ["claude-sonnet-5-5", "gpt-6.1-sol"]];
  for (const consumers of sets) for (const blocks of [24, 48, 96]) for (const cap of [3000, 6000]) out.cost.push({ consumers: consumers.join(" + "), blocks, cap, budget: 1500, ...cost({ consumers, blocks, cap, budget: 1500 }) });
  for (const budget of [750, 1500, 3000]) out.budget.push({ consumers: "both", blocks: 48, cap: 3000, budget, ...cost({ consumers: sets[2], blocks: 48, cap: 3000, budget }) });
  const p0 = 34 / 48; // Pilot 002 A+ (cold, matched extra room): 34 of 48
  for (const n of [24, 48, 96]) for (const delta of [0, 0.1, 0.2]) {
    const p1 = p0 + delta;
    out.chance.push({ blocks: n, control_rate: +p0.toFixed(3), consumer_rate: +p1.toFixed(3),
      sign_alpha_05: chanceHelped({ n, p0, p1, test: "exact-sign-one-sided", alpha: 0.05 }), sign_alpha_10: chanceHelped({ n, p0, p1, test: "exact-sign-one-sided", alpha: 0.1 }),
      diff_at_least_010: chanceHelped({ n, p0, p1, test: "difference-at-least", min_difference: 0.1 }) });
  }
  console.log(JSON.stringify(out, null, 1));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
