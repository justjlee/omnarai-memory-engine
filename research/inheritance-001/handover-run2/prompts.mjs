// Hand-over Run 2: the two arms' prompts. Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz.
//
// The frame is Pilot 002's consumer frame, unchanged (scripts/inheritance-001/lib/context.mjs): the same system prompt,
// instructions, data boundary sentence and field order, and an inherited-records block present in BOTH arms.
//   consumer arm: Run 1's verified Handover/0.3 records (record-source.mjs), filled whole (never cut) up to
//                 records_budget_tokens in a seeded order, base reasoning allowance, the consumer's own cap.
//   control arm:  no record (an empty records list), and the same extra room: allowance = base + extra, and the call's
//                 output cap = cap + extra, as Pilot 002's A+ arm (runner.mjs). extra follows control_matching:
//                   context-diff-only:                      tokens(consumer frame) - tokens(control frame at base)
//                   context-diff-plus-amortized-curation:   the same + ceil(production tokens of the records shown /
//                                                           planned consumer-arm calls)  (context.mjs aPlusExtra)
// A record's text is data: the boundary sentence says so, and no field of a record can change the task.
import { canonicalJSON, sha256, rng, shuffled, tokensFor, PROTOCOL } from "../../../scripts/inheritance-001/lib/canon.mjs";
import { STANDARD_INSTRUCTIONS, DATA_BOUNDARY, SYSTEM_PROMPT, aPlusExtra } from "../../../scripts/inheritance-001/lib/context.mjs";
import { publicView } from "../../../scripts/inheritance-001/lib/tasks.mjs";
import { RECORD_EVIDENCE } from "./record-source.mjs";

export const ARMS = Object.freeze(["consumer", "control"]);
export { SYSTEM_PROMPT };

export function frame(pub, allowance, records) {
  return {
    protocol: PROTOCOL,
    instructions: STANDARD_INSTRUCTIONS,
    reasoning_allowance_tokens: allowance,
    task: { examples: pub.prompt.examples, query: pub.prompt.query },
    inherited_records: { boundary: DATA_BOUNDARY, records },
  };
}
const view = (r) => ({ ref: "", origin: `Hand-over Run 1, producer family ${r.family}, on another task`, evidence: RECORD_EVIDENCE, text: r.raw_text });

// The consumer arm's records for one block: the pool in a seeded order, each kept whole, up to the budget.
export function selectRecords(pool, { budget, seed, family, task_id }) {
  const order = shuffled([...pool].sort((a, b) => (a.record_id < b.record_id ? -1 : 1)), rng(`${seed}|records|${family}|${task_id}`));
  const out = [];
  let used = 0;
  for (const r of order) {
    const t = tokensFor(canonicalJSON(view(r)).length);
    if (used + t > budget) continue;
    out.push(r); used += t;
  }
  return { records: out, tokens: used };
}

// Both arms of one block. plannedConsumerCalls: every consumer-arm call in the plan (for the amortized curation share).
export function buildBlock({ task, family, pool, config, plannedConsumerCalls }) {
  const pub = publicView(task);
  const base = config.base_reasoning_tokens;
  const sel = selectRecords(pool, { budget: config.records_budget_tokens, seed: config.pairing_seed, family, task_id: pub.id });
  const views = sel.records.map((r, i) => ({ ...view(r), ref: `R${i + 1}` }));
  const consumerText = canonicalJSON(frame(pub, base, views));
  const controlBaseText = canonicalJSON(frame(pub, base, []));
  let matching;
  if (config.control_matching === "context-diff-plus-amortized-curation") {
    if (sel.records.some((r) => !Number.isInteger(r.production_tokens))) throw Object.assign(new Error(`NO_PRODUCTION_TOKENS: a record shown for ${pub.id} has no usage in Run 1's call log`), { code: "NO_PRODUCTION_TOKENS" });
    matching = aPlusExtra({ cTokens: tokensFor(consumerText.length), aTokens: tokensFor(controlBaseText.length), cSelection: { items: sel.records.map((r) => ({ entry: { production_tokens: r.production_tokens } })) }, plannedCTrials: plannedConsumerCalls });
  } else if (config.control_matching === "context-diff-only") {
    const d = Math.max(0, tokensFor(consumerText.length) - tokensFor(controlBaseText.length));
    matching = { extra: d, c_context_tokens: tokensFor(consumerText.length), a_context_tokens: tokensFor(controlBaseText.length), curation_tokens: 0, amortized_curation_tokens: 0, planned_c_trials: plannedConsumerCalls };
  } else throw new Error(`CONTROL_MATCHING_UNKNOWN ${config.control_matching}`);
  const controlText = canonicalJSON(frame(pub, base + matching.extra, []));
  return {
    task_id: pub.id, domain: pub.domain, records_shown: sel.records.map((r) => r.record_id), records_tokens: sel.tokens, matching,
    consumer: { user: consumerText, allowance: base, extra: 0 },
    control: { user: controlText, allowance: base + matching.extra, extra: matching.extra },
  };
}
export const promptHashes = () => ({ system_sha256: sha256(SYSTEM_PROMPT), instructions_sha256: sha256(STANDARD_INSTRUCTIONS), boundary_sha256: sha256(DATA_BOUNDARY), evidence_sha256: sha256(RECORD_EVIDENCE) });
