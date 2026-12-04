// Successor continuation 001 — the evidence stage: real panel answers for each case design, collected BEFORE any cutoff,
// then the entry rule (qualifyCase). CONTENT-BLIND by construction:
//   • the PLAN (public, pushed before any call) carries call ids, case ids, models, prompt HASHES and the projection —
//     never a prompt;
//   • prompts and replies live only in the private run directory (outside the repository);
//   • every summary returned here holds counts, statuses, costs and yes/no results, never text.
// Live calls go through the harness's own gate (lib/adapters.mjs) plus two explicit, approved exceptions:
//   • a model whose output cannot be bounded (grok-4.7) runs only if the plan names an assumed worst case and a timeout,
//     and the approval repeats exactly that exception;
//   • a model with no entry in lib/caps.mjs (claude-opus-5-5) runs only under an exception that names the controls sent
//     and the source to re-read on the day.
import { sha256, canonicalJSON, hexId } from "./canon.mjs";
import { priceFor } from "./prices.mjs";
import { capFor, controlsFor } from "./caps.mjs";
import { checkLiveAuthorization, callWithRetries, createHttpsTransport, parseProviderResponse, redact, SpendRefusedError } from "./adapters.mjs";
import { qualifyCase, ENTRY_RULE, ContinuationError } from "./continuation-core.mjs";

export const EVIDENCE_STUDY_ID = "IS1-STUDY-SC-001-EVIDENCE";
export const EVIDENCE_VERSION = "sc-evidence/0.1";
export const PROVIDER_OF = Object.freeze({ "claude-opus-5-5": "anthropic", "claude-sonnet-5-5": "anthropic", "gpt-6.1-sol": "openai", "gemini-4-carbon": "gemini", "grok-4.7": "xai", "deepseek-v4-pro": "deepseek" });
export const MAX_CALLS_PER_DESIGN = 30;

// The author's call list: [{case_id, evidence_calls: [{model, prompt, replies, counts_for_entry_rule}]}].
export function parseCallList(text) {
  const t = String(text ?? "");
  const a = t.indexOf("["), b = t.lastIndexOf("]");
  if (a < 0 || b < a) throw new ContinuationError("CALL_LIST_NOT_FOUND", "no JSON array in the file");
  let xs;
  try { xs = JSON.parse(t.slice(a, b + 1)); } catch (e) { const m = /position (\d+)/.exec(String(e.message)); throw new ContinuationError("CALL_LIST_NOT_JSON", m ? `near character ${a + Number(m[1])}` : ""); }
  if (!Array.isArray(xs)) throw new ContinuationError("CALL_LIST_NOT_JSON", "not an array");
  return xs;
}

/**
 * designs: the case designs (for ids, question and vocabulary); callList: parsed author call list.
 * options: { maxOutputTokens, timeoutMs, priceDate, exceptions: { unbounded: [{model_id, assumed_max_output_tokens}],
 *            uncapped: [{model_id, controls, reread}] } }
 * → { plan (public, hashes only), prompts (private Map call_id → prompt), problems[] }
 */
export function buildEvidencePlan({ designs, callList, maxOutputTokens = 2000, timeoutMs = 120000, priceDate, exceptions = { unbounded: [], uncapped: [] } }) {
  const problems = [];
  const byId = new Map(designs.map((d) => [d.case_id, d]));
  const listed = new Map(callList.map((c) => [c?.case_id, c]));
  for (const id of byId.keys()) if (!listed.has(id)) problems.push(`${id}: no call list`);
  for (const id of listed.keys()) if (!byId.has(id)) problems.push(`call list names an unknown case ${String(id).slice(0, 8)}`);
  const calls = [], prompts = new Map();
  for (const d of [...byId.values()].sort((x, y) => x.case_id.localeCompare(y.case_id))) {
    const items = listed.get(d.case_id)?.evidence_calls;
    if (!Array.isArray(items)) { problems.push(`${d.case_id}: evidence_calls missing`); continue; }
    let n = 0, entryByModel = {};
    items.forEach((it, k) => {
      const provider = PROVIDER_OF[it?.model];
      if (!provider) { problems.push(`${d.case_id} item ${k + 1}: model not in the panel table`); return; }
      if (!Number.isInteger(it.replies) || it.replies < 1 || it.replies > 10) { problems.push(`${d.case_id} item ${k + 1}: replies must be 1..10`); return; }
      if (typeof it.prompt !== "string" || it.prompt.trim().length < 5) { problems.push(`${d.case_id} item ${k + 1}: prompt missing`); return; }
      const forEntry = it.counts_for_entry_rule === true;
      if (forEntry && it.prompt.trim() !== String(d.question).trim()) problems.push(`${d.case_id} item ${k + 1}: an entry-rule call must ask the design's question verbatim`);
      if (forEntry) entryByModel[it.model] = (entryByModel[it.model] || 0) + it.replies;
      for (let r = 1; r <= it.replies; r++) {
        const call_id = `IS1-SCE-${hexId(["evidence-call", d.case_id, k, r, it.model], 16)}`;
        prompts.set(call_id, it.prompt);
        calls.push({ call_id, case_id: d.case_id, item: k + 1, reply: r, provider, model_id: it.model, prompt_sha256: sha256(it.prompt), counts_for_entry_rule: forEntry, tokens_in_est: Math.ceil(it.prompt.length / 4) });
        n++;
      }
    });
    if (n > MAX_CALLS_PER_DESIGN) problems.push(`${d.case_id}: ${n} calls (at most ${MAX_CALLS_PER_DESIGN})`);
    for (const m of d.panel || []) if ((entryByModel[m] || 0) < 4) problems.push(`${d.case_id}: ${m} gets fewer than 4 entry-rule replies`);
  }
  const unbounded = (exceptions.unbounded || []).map((e) => ({ model_id: e.model_id, assumed_max_output_tokens: e.assumed_max_output_tokens, timeout_ms: timeoutMs }));
  const uncapped = (exceptions.uncapped || []).map((e) => ({ model_id: e.model_id, controls: e.controls, reread: e.reread }));
  const models = [...new Set(calls.map((c) => c.model_id))].sort().map((model_id) => {
    const unb = unbounded.find((e) => e.model_id === model_id), unc = uncapped.find((e) => e.model_id === model_id);
    return { model_id, provider: PROVIDER_OF[model_id], controls: unc ? unc.controls : controlsFor(model_id), max_output_tokens: maxOutputTokens, worst_output_tokens: unb ? unb.assumed_max_output_tokens : maxOutputTokens, exception: unb ? "unbounded" : unc ? "uncapped" : null };
  });
  // Projection: expected output = a short answer plus modest reasoning (500 tokens); worst = every call at its worst output.
  const byModel = models.map((m) => {
    const cs = calls.filter((c) => c.model_id === m.model_id), p = priceFor(m.model_id, priceDate);
    const tin = cs.reduce((s, c) => s + c.tokens_in_est * 2, 0); // ×2: the guard's own input margin
    return { model_id: m.model_id, calls: cs.length, price_per_m: p, usd_expected: p ? +((tin * p.in + cs.length * 500 * p.out) / 1e6).toFixed(4) : null, usd_worst: p ? +((tin * p.in + cs.length * m.worst_output_tokens * p.out) / 1e6).toFixed(4) : null };
  });
  const sum = (k) => +byModel.reduce((s, m) => s + (m[k] ?? NaN), 0).toFixed(4);
  const body = {
    study_id: EVIDENCE_STUDY_ID, version: EVIDENCE_VERSION, price_date: priceDate, timeout_ms: timeoutMs, max_attempts: 2,
    designs_sha256: sha256(canonicalJSON(designs)), call_list_sha256: sha256(canonicalJSON(callList)),
    entry_rule: ENTRY_RULE, models, exceptions: { unbounded, uncapped }, calls,
    projection: { calls: calls.length, calls_with_retries: calls.length * 2, by_model: byModel, usd_expected: sum("usd_expected"), usd_worst: sum("usd_worst"), proposed_cap_usd: Math.ceil(sum("usd_worst") * 1.25 * 100) / 100 },
    decode_rule: "a reply counts as a vocabulary word when, after trimming quotes, asterisks and final punctuation, it IS that word, or when exactly one vocabulary word appears in it as a whole word; anything else is unclear",
  };
  return { plan: { ...body, plan_sha256: sha256(canonicalJSON(body)) }, prompts, problems };
}

// The harness gate, plus the plan's two kinds of exception, each honoured only if the approval repeats it exactly.
export function evidenceAuthorization({ approval, plan, argv, env }) {
  const missing = checkLiveAuthorization({ approval, preregistration: null, plan, planSha256: plan.plan_sha256, argv, env, requireRegistration: false });
  const same = (a, b) => canonicalJSON(a ?? []) === canonicalJSON(b ?? []);
  const okUnbounded = approval && same(approval.exceptions?.unbounded, plan.exceptions.unbounded);
  const okUncapped = approval && same(approval.exceptions?.uncapped, plan.exceptions.uncapped);
  const excused = (msg) => (okUnbounded && plan.exceptions.unbounded.some((e) => msg.startsWith(`${e.model_id}: output cap is not provider-enforced`) || msg.startsWith(`${e.model_id}: the plan's reasoning controls`)))
    || (okUncapped && plan.exceptions.uncapped.some((e) => msg.includes(`on file for ${e.model_id}`) || msg.startsWith(`${e.model_id}: the plan's reasoning controls`)));
  const out = missing.filter((m) => !excused(m));
  if (approval && !okUnbounded && plan.exceptions.unbounded.length) out.push("the approval does not repeat the plan's unbounded-model exception exactly");
  if (approval && !okUncapped && plan.exceptions.uncapped.length) out.push("the approval does not repeat the plan's uncapped-model exception exactly");
  if (approval && !/^[0-9a-f]{7,40}$/.test(approval.plan_commit_sha || "")) out.push("the approval must name the commit that pushed this plan publicly (plan_commit_sha)");
  for (const m of plan.models) if (!m.exception && !capFor(m.model_id)) out.push(`${m.model_id}: no cap entry and no approved exception`);
  return out;
}

// The live adapter for this stage: the same transport and parsing as lib/adapters.mjs createLiveAdapter, constructed only
// after evidenceAuthorization() finds nothing missing (that gate already includes the harness's own checks).
export function createEvidenceAdapter({ authorization, keys, transport = null }) {
  const missing = evidenceAuthorization(authorization);
  if (missing.length) throw new SpendRefusedError(missing);
  const send = transport || createHttpsTransport(keys);
  const secrets = Object.values(keys || {});
  return {
    kind: "live",
    billable: true,
    async call(req) {
      try {
        const r = parseProviderResponse(req.provider, await send(req));
        if (r.error?.detail) r.error.detail = redact(r.error.detail, secrets);
        return r;
      } catch (e) {
        return { error: { code: e.code === "TIMEOUT" ? "TIMEOUT" : "TRANSPORT_ERROR", detail: redact(e.message, secrets), retryable: e.code !== "TIMEOUT" }, provider_returned_model_id: null, usage: null };
      }
    },
  };
}

export function decodeAnswer(reply, vocabulary) {
  const t = String(reply ?? "").trim().replace(/^["'`*\s]+|["'`*.!\s]+$/g, "");
  const exact = vocabulary.find((v) => v.toLowerCase() === t.toLowerCase());
  if (exact) return exact;
  const hits = vocabulary.filter((v) => new RegExp(`\\b${v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t));
  return hits.length === 1 ? hits[0] : "unclear";
}

/**
 * Run the plan. → { records (public: no text), outputs (PRIVATE: call_id → text), stopped }
 * The adapter is the live one (gated) or a mock in tests; the guard is the harness's spend guard.
 */
export async function runEvidence({ plan, prompts, adapter, guard, onCall = () => {} }) {
  const records = [], outputs = [];
  let stopped = null;
  for (const c of plan.calls) {
    const m = plan.models.find((x) => x.model_id === c.model_id);
    const req = { provider: c.provider, model_id: c.model_id, input: { user: prompts.get(c.call_id) }, max_output_tokens: m.max_output_tokens, timeout_ms: plan.timeout_ms, tracing_id: c.call_id, tokens_in_est: c.tokens_in_est };
    let r;
    try {
      // The guard's worst case uses the model's WORST output (an unbounded model's assumed maximum), not the cap sent.
      const g = { ...guard, precheck: (x) => guard.precheck({ ...x, maxOut: m.worst_output_tokens }) };
      r = await callWithRetries(adapter, req, { maxAttempts: plan.max_attempts, guard: g });
    } catch (e) { stopped = { code: e.code || "ERROR", at: c.call_id }; break; }
    const last = r.attempts.at(-1);
    const rec = { call_id: c.call_id, case_id: c.case_id, model_id: c.model_id, status: r.result.error ? (last?.status ?? "error") : "ok", returned_model_id: r.result.provider_returned_model_id ?? null, usage: r.result.usage ?? null, cost_usd: r.attempts.reduce((s, a) => s + (a.cost_usd || 0), 0), cost_assumed: r.attempts.some((a) => a.cost_status === "assumed-worst-case"), attempts: r.attempts.length, output_sha256: r.result.output ? sha256(r.result.output) : null };
    records.push(rec);
    if (r.result.output) outputs.push({ call_id: c.call_id, output: r.result.output });
    onCall(rec);
  }
  return { records, outputs, stopped };
}

// The entry rule per design, from the private outputs. Public result: yes/no and numbers only (no answer words).
export function entryResults({ plan, designs, outputs }) {
  const out = new Map(outputs.map((o) => [o.call_id, o.output]));
  const pub = {}, priv = {};
  for (const d of designs) {
    const replies = plan.calls.filter((c) => c.case_id === d.case_id && c.counts_for_entry_rule && out.has(c.call_id)).map((c) => ({ model: c.model_id, answer: decodeAnswer(out.get(c.call_id), d.question_vocabulary) }));
    const q = qualifyCase(replies, d.question_vocabulary);
    priv[d.case_id] = q;
    const counts = Object.values(q.counts);
    pub[d.case_id] = { qualifies: q.qualifies, replies: replies.length, clear: q.clear, distinct_answers: counts.filter((n) => n > 0).length, majority_share: q.clear ? +(Math.max(...counts) / q.clear).toFixed(3) : null, reasons: q.reasons };
  }
  return { public: { rule: ENTRY_RULE.version, qualifying: Object.values(pub).filter((x) => x.qualifies).length, of: designs.length, by_case: pub }, private: priv };
}
