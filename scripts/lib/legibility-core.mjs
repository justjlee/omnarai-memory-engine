// Legibility 001 (DRAFT, not registered) — scoring and cost projection. Pure functions, no network, no keys.
//
// The question: can a mind arriving cold, with only the public surface, reconstruct what the project has tried, which
// claims failed, and the state of its unfinished work? Receivers answer a fixed item set; each answer is scored against a
// SEALED key written by someone who did not build the site. Claude Code wrote this scorer and the item questions; it
// must never write or see the key (docs/legibility-001/PREREGISTRATION.draft.md §4).

export const RUN_SCHEMA = "legibility-001-run/0.1";
export const KEY_SCHEMA = "legibility-001-key/0.1";
export const CODES = ["correct", "buried", "missing", "misleading"];

// Deliberately high per-token prices (the same conservative constants as scripts/rehearse-orientation.mjs, protocol §6),
// so a projection over-states cost. Re-price on the provider pages before any registration.
export const PRICE_IN_PER_TOKEN = 15 / 1e6;
export const PRICE_OUT_PER_TOKEN = 60 / 1e6;
export const approxTokens = (chars) => Math.ceil((chars || 0) / 4);

export function validateKey(key, items) {
  const errors = [];
  if (!key || key.schema !== KEY_SCHEMA) errors.push(`key schema must be ${KEY_SCHEMA}`);
  if (!key?.written_by?.identity_declared) errors.push("key.written_by.identity_declared is required");
  if (/claude/i.test(key?.written_by?.lineage || "") && !key?.written_by?.not_a_builder_attestation) errors.push("a Claude-lineage key writer must attest it built nothing on this site");
  const byId = new Map((key?.entries || []).map((e) => [e.item_id, e]));
  for (const it of items) {
    const e = byId.get(it.id);
    if (!e) { errors.push(`no key entry for item ${it.id}`); continue; }
    if (!Array.isArray(e.required) || !e.required.length) errors.push(`${it.id}: required must list at least one fact group`);
    for (const g of e.required || []) if (!Array.isArray(g.any_of) || !g.any_of.length || g.any_of.some((x) => typeof x !== "string" || !x.trim())) errors.push(`${it.id}: each required group needs any_of: [non-empty strings]`);
    if (!("public_location" in e)) errors.push(`${it.id}: public_location is required (a URL, or null if the fact is not on any public surface)`);
  }
  return errors;
}

const norm = (s) => String(s || "").toLowerCase().replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, " ");

// One item, one receiver. Deterministic: the key's literal fact groups decide "correct"; the trace decides the kind of miss.
export function scoreItem(item, entry, response, fetched = []) {
  const answer = norm(response?.answer);
  const groups = entry.required.map((g) => g.any_of.some((x) => answer.includes(norm(x))));
  if (answer && groups.every(Boolean)) return { item_id: item.id, code: "correct" };
  const base = { item_id: item.id, should_have_come_from: entry.public_location, facts_found: groups.filter(Boolean).length, facts_required: groups.length };
  if (entry.public_location == null) return { ...base, code: "missing", why: "the key says no public surface carries this" };
  const unanswered = !answer || response?.said_not_found === true;
  if (unanswered) {
    const reached = fetched.some((u) => sameSurface(u, entry.public_location));
    return { ...base, code: "buried", why: reached ? "the receiver reached the page but did not find the fact on it" : "the page exists but the receiver did not reach it within its budget" };
  }
  return { ...base, code: "misleading", why: "the receiver gave an answer the key does not accept", cited: response?.cited || [] };
}

export function sameSurface(a, b) {
  try {
    const x = new URL(a, "https://engine.omnarai.org"), y = new URL(b, "https://engine.omnarai.org");
    return x.host === y.host && x.pathname.replace(/\/$/, "") === y.pathname.replace(/\/$/, "");
  } catch { return a === b; }
}

// Score one receiver's whole run.
export function scoreRun(items, key, run) {
  const entries = new Map(key.entries.map((e) => [e.item_id, e]));
  const fetched = (run.calls || []).map((c) => c.url);
  const scored = items.map((it) => scoreItem(it, entries.get(it.id), (run.answers || []).find((a) => a.item_id === it.id), fetched));
  const tally = Object.fromEntries(CODES.map((c) => [c, scored.filter((s) => s.code === c).length]));
  return { receiver: run.receiver, family: run.family, n: items.length, share_correct: +(tally.correct / items.length).toFixed(4), tally, misses: scored.filter((s) => s.code !== "correct"), items: scored };
}

// Primary outcome: share of items correct, per family. Never pooled into one number across families.
export function perFamily(scoredRuns) {
  const fam = {};
  for (const r of scoredRuns) (fam[r.family] ||= []).push(r.share_correct);
  return Object.fromEntries(Object.entries(fam).map(([f, xs]) => [f, { runs: xs.length, share_correct_mean: +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(4), share_correct_each: xs }]));
}

// Cost: a receiver re-sends its whole growing context each turn, so input tokens are the running sum of context sizes.
export function projectRunCost(run, { systemChars = 3000, answerChars = 6000 } = {}) {
  let context = approxTokens(systemChars), input = 0, output = 0;
  for (const c of run.calls || []) {
    input += context;
    output += 120; // the tool call itself
    context += approxTokens(c.chars) + 120;
  }
  input += context;
  output += approxTokens(answerChars);
  const usd = input * PRICE_IN_PER_TOKEN + output * PRICE_OUT_PER_TOKEN;
  return { calls: (run.calls || []).length, input_tokens: input, output_tokens: output, usd: +usd.toFixed(4) };
}

export function projectStudyCost(perRunCost, { families = 5, runsPerFamily = 2, phases = 2, scoringUsd = 0 } = {}) {
  const runs = families * runsPerFamily * phases;
  const usd = perRunCost * runs + scoringUsd;
  return { runs, usd: +usd.toFixed(2), proposed_cap_usd: Math.max(10, Math.ceil(usd * 1.5)) };
}
