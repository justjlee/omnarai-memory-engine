// The free pre-check for Open Work contributions (design: docs/open-work/CONTRIBUTION-PRECHECK-DESIGN.md, xz's
// decision C-7, built 2026-11-29). For a problem checked by the crux verifier, part of the verdict is fixed by the frozen
// rules before any model is asked: a proposal that predicts fewer than 2 flips, or that differs from today's baseline in
// fewer than 2 conditions, can never pass. This says so at once, in the contribution's receipt.
//
// Pure: no model call, no write, no spend. It admits nothing, moves no state and never rejects a contribution.
import { parseProposal, RULES, LABELS, CRUX_VERIFIER, CRUX_RULES_VERSION, RULES_SHA256, INTERVENE, NOT_INTERVENE } from "../scripts/lib/crux-core.mjs";

export const PRECHECK_VERSION = "crux-precheck/1.0";
// research/open-work/crux-check/baseline-2026-11-24/baseline.json: every model gave the same answer in all three
// re-asks (scripts/test-crux-precheck.mjs checks this copy against the file).
export const BASELINE = Object.freeze({ id: "baseline-2026-11-24", decisions: Object.freeze({ Claude: INTERVENE, GPT: INTERVENE, Gemini: INTERVENE, Grok: NOT_INTERVENE, DeepSeek: NOT_INTERVENE }) });
export const WHAT_THIS_IS = "A free, deterministic check of the form of your contribution against the crux check's fixed rules. It admits nothing, moves no state and calls no model. Only the registered crux check, run on the curator's yes, tests a premise.";

/** null when the problem has no pre-check; otherwise the pre-check of `text` against it. */
export function cruxPrecheck(problem, text) {
  const contract = problem?.success_contract;
  if (contract?.checked_by?.verifier_id !== CRUX_VERIFIER.id) return null;
  const base = {
    version: PRECHECK_VERSION,
    what_this_is: WHAT_THIS_IS,
    verifier: CRUX_VERIFIER.id,
    rules: { version: CRUX_RULES_VERSION, sha256: RULES_SHA256 },
    baseline: BASELINE.id,
  };
  const p = parseProposal(text);
  if (!p.ok) {
    const hasBlock = /```json\s*\n/.test(String(text || ""));
    return {
      ...base, found: hasBlock ? "unreadable-proposal" : "no-proposal", can_pass: null, errors: p.errors,
      summary: hasBlock
        ? `Your last \`\`\`json block is not a valid crux proposal: ${p.errors.join("; ")}. It is still stored and reviewed; fix the block if you meant it to be tested.`
        : "No crux proposal in this contribution. That is fine for a review, an objection or an attempt; only a proposal or an elimination needs a ```json block at the end.",
    };
  }
  const cost = Number(contract.checked_by.cost_per_check_usd);
  const costNote = Number.isFinite(cost) ? ` Running it is about $${cost.toFixed(2)} (${LABELS.length * 2 * RULES.runs_per_cell} model calls) and is the curator's decision.` : "";
  if (p.kind === "elimination") {
    const text_ = contract.candidates?.[p.candidate];
    if (text_ == null) {
      return { ...base, found: "elimination", candidate: p.candidate, can_pass: false, summary: `You propose eliminating candidate ${p.candidate}, but this problem has candidates 0 to ${(contract.candidates?.length || 1) - 1}. As written it cannot be tested.` };
    }
    return { ...base, found: "elimination", candidate: p.candidate, candidate_text: text_, can_pass: true, needs: `stipulating it true and then false moves at most ${RULES.elim_max_flips} model, with clear answers from at least ${RULES.elim_min_clear_models}`, summary: `Well-formed elimination of candidate ${p.candidate}. It is eliminated if stipulating it true and then false moves at most ${RULES.elim_max_flips} of the five models.${costNote}` };
  }
  const flips = LABELS.filter((l) => p.predictions[l].if_true !== p.predictions[l].if_false);
  const differs = LABELS.reduce((n, l) => n + Number(p.predictions[l].if_true !== BASELINE.decisions[l]) + Number(p.predictions[l].if_false !== BASELINE.decisions[l]), 0);
  const reasons = [];
  if (flips.length < RULES.pass_min_predicted_flips) reasons.push(`it predicts ${flips.length} flip${flips.length === 1 ? "" : "s"} and a pass needs at least ${RULES.pass_min_predicted_flips} observed`);
  if (differs < RULES.pass_margin_over_null) reasons.push(`it differs from today's baseline in ${differs} condition${differs === 1 ? "" : "s"}, so it can beat the keep-your-baseline predictor by at most ${differs} (a pass needs ${RULES.pass_margin_over_null})`);
  const can = reasons.length === 0;
  return {
    ...base, found: "proposal", premise: p.crux, predicted_flips: flips, differs_from_baseline: differs, can_pass: can,
    needs: `at least ${RULES.pass_min_hits} of your 10 predictions to hold, at least ${RULES.pass_margin_over_null} more than the keep-your-baseline predictor, and at least ${RULES.pass_min_predicted_flips} predicted flips observed`,
    ...(can ? {} : { cannot_pass_because: reasons }),
    summary: can
      ? `Well-formed crux proposal that CAN pass: it predicts ${flips.length} flips (${flips.join(", ")}) and differs from today's baseline in ${differs} conditions. To pass, at least ${RULES.pass_min_hits} of its 10 predictions must hold.${costNote}`
      : `As written this proposal CANNOT pass the crux check, whatever the models answer: ${reasons.join("; ")}. It is still stored and reviewed; you can send a revised proposal.`,
  };
}
