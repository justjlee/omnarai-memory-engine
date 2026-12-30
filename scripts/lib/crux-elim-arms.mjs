// Crux Milestone 1: the elimination check on the GATED arm wording (crux-elim-gate/1.2). Built by Claude Code
// (Anthropic), 2026-12-10, after crux gate run 1 cleared all four pairs (research/open-work/packages/crux-elim-gate/
// live/runs/run-1, GATE_PASS x4). The 1.2 protocol (Gemini, OMN-FP-1796676273299-33f04187, Section 6) clears a passing
// pair "for curator-authorized crux-reask on exact pinned hashes only". So an elimination of candidate k sends, to the
// registered crux-reask panel, pair k's two arms exactly as gated:
//   if_true  cell: stipulatedPrompt(<preamble> + " " + <arm A suffix>, true)
//   if_false cell: stipulatedPrompt(<preamble> + " " + <arm B suffix>, true)
// Each arm is stipulated TRUE and neither is negated (Omnai, OMN-FP-1796606249232-a2beffe2: "Pass each via
// stipulatedPrompt(fixture,true); do not negate the other arm"). The arms state the candidate's two sides, so a model
// that moves between them is moved by the candidate. Scoring is crux-check/1.0's own scoreElimination, unchanged: the
// candidate is eliminated when at most 1 model moves, with clear answers from at least 4.
// Before any call, every hash is checked three ways: the fixture's own arm_sha256, the hash recomputed from the bytes,
// and the hash the gate's receipt recorded for that pair; and the receipt must say GATE_PASS for the pair.
import { computeArmSha256, sha256Utf8, assertValidFixtures } from "../../research/open-work/packages/crux-elim-gate/gate-core.mjs";
import * as X from "./crux-core.mjs";

/** Gate pair → index of the candidate in the crux problem's success contract (checked by topic, 2026-12-10). */
export const PAIR_CANDIDATE = Object.freeze({ c0: 0, c1: 1, c2: 2, c3: 3 });
export const ELIM_ARMS_VERSION = "crux-elim-arms/1.0";

/** The two gated arms of one pair, refused unless the fixtures, the bytes and the gate receipt all agree and the pair passed. */
export function gatedPair({ pairId, fixtures, gateReceipt }) {
  if (!Object.hasOwn(PAIR_CANDIDATE, pairId)) throw new Error(`unknown gate pair ${JSON.stringify(pairId)} (c0-c3)`);
  assertValidFixtures(fixtures);
  if (gateReceipt?.protocol !== "crux-elim-gate/1.2") throw new Error("the gate receipt is not a crux-elim-gate/1.2 receipt");
  if (gateReceipt.preamble_sha256 !== fixtures.preamble_sha256 || sha256Utf8(fixtures.preamble) !== fixtures.preamble_sha256) throw new Error("the preamble's hash differs between the fixtures, its bytes and the gate receipt");
  const p = gateReceipt.pairs?.[pairId];
  if (!p || p.state !== "GATE_PASS" || p.spend_allowed !== true) throw new Error(`gate pair ${pairId} is ${p?.state ?? "missing"}: spend is cleared only for GATE_PASS`);
  const arm = (slot) => {
    const a = fixtures.arms.find((x) => x.pair_id === pairId && x.arm_slot === slot);
    if (!a) throw new Error(`no arm ${slot} for ${pairId}`);
    const text = `${fixtures.preamble} ${a.suffix}`;
    const sha = computeArmSha256(fixtures.preamble, a.suffix);
    const gated = slot === "A" ? p.arm_a_sha256 : p.arm_b_sha256;
    if (sha !== a.arm_sha256 || sha !== gated) throw new Error(`arm ${a.arm_id}: bytes ${sha}, fixture ${a.arm_sha256}, gate receipt ${gated}: they must all match`);
    return { arm_id: a.arm_id, text, sha256: sha, source_footprint: a.source_footprint };
  };
  return { pair_id: pairId, candidate: PAIR_CANDIDATE[pairId], arm_a: arm("A"), arm_b: arm("B") };
}

/** The exact prompts, for the plan and the records. */
export const armPrompts = (pair) => ({ if_true: X.stipulatedPrompt(pair.arm_a.text, true), if_false: X.stipulatedPrompt(pair.arm_b.text, true) });

/** One elimination check on a gated pair. askPanel is crux-check's (injected so this module has no I/O). */
export async function runGatedElimination({ askPanel, callModel, pair, onReply = () => {} }) {
  const prompts = armPrompts(pair);
  const [A, B] = await Promise.all([
    askPanel({ callModel, prompt: prompts.if_true, onReply: (r) => onReply({ ...r, condition: "if_true", arm_id: pair.arm_a.arm_id }) }),
    askPanel({ callModel, prompt: prompts.if_false, onReply: (r) => onReply({ ...r, condition: "if_false", arm_id: pair.arm_b.arm_id }) }),
  ]);
  const cells = Object.fromEntries(X.LABELS.map((l) => [l, { if_true: A.decisions[l], if_false: B.decisions[l] }]));
  const score = { ...X.scoreElimination({ cells }), premise_mode: "gated-arms", gate_pair: pair.pair_id, arm_sha256: { A: pair.arm_a.sha256, B: pair.arm_b.sha256 }, arms_version: ELIM_ARMS_VERSION };
  return { prompts, cells, score, cost_usd: A.cost_usd + B.cost_usd };
}
