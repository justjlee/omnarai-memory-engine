// Relay audit: a FAKE provider for dry runs and tests. TEST-ONLY. It makes no network call and costs nothing real.
// It plays a "mind" that finds each planted fault with a stated probability, which it can only do because it is
// handed the fault keys. A real model never gets them. The harness refuses to run a real registration against it.
import { canonical, seededRandom } from "./relay-audit-core.mjs";
import { evaluate } from "./relay-audit-run.mjs";

/** materials: { module_id: { source, entry, key } } for the practice module AND the scored modules (test-only keys).
 *  strength: each family's chance of finding a fault with `fullTokens` or more to spend (scaled down below that).
 *  script: { "<arm_run_id>#<attempt>#<find|audit>": "error" | "refused" | "truncated" | "throw" | "garbage" } forces an outcome. */
export function makeFakeProvider({ materials, strength, relayBonus, fullTokens, minTokens, seed, costPerCall, worstCase, script }) {
  for (const [n, v] of [["fullTokens", fullTokens], ["minTokens", minTokens], ["costPerCall", costPerCall], ["worstCase", worstCase], ["relayBonus", relayBonus]]) if (typeof v !== "number") throw new Error(`makeFakeProvider: ${n} is required`);
  if (typeof seed !== "string" || !seed) throw new Error("makeFakeProvider: seed is required");
  const refCache = new Map(), calls = [];
  const refOf = (m, id, input) => { const k = id + canonical(input); if (!refCache.has(k)) refCache.set(k, JSON.parse(evaluate({ source: m.source, entry: m.entry, inputs: [input], timeoutMs: 5000 })[0])); return refCache.get(k); };
  const priorList = (messages) => {
    for (const m of [...messages].reverse()) {
      const blocks = [...String(m.content).matchAll(/```candidates[ \t]*\r?\n([\s\S]*?)\r?\n```/g)];
      // The instructions themselves mention the block marker; only a block that parses as a list counts.
      for (const b of blocks.reverse()) { try { const v = JSON.parse(b[1]); if (Array.isArray(v)) return v; } catch { /* not a list */ } }
    }
    return [];
  };
  return {
    kind: "fake", calls,
    worstCaseUsd: () => worstCase,
    call: async ({ family, model, system, messages, maxTokens, meta }) => {
      calls.push({ family, model, system, messages, maxTokens, meta });
      const forced = script && script[`${meta.arm_run_id}#${meta.attempt}#${meta.role}`];
      if (forced === "throw") throw new Error("simulated provider failure");
      if (forced === "garbage") return { text: 42, stop: "end" };
      if (forced === "error" || forced === "refused") return { text: "", stop: forced, output_tokens: 0, thinking_tokens: 0, cost_usd: costPerCall };
      if (forced === "truncated" || maxTokens < minTokens) return { text: `REASONING-MARKER-${family}: I ran out of room before finishing`, stop: "truncated", output_tokens: maxTokens, thinking_tokens: 0, cost_usd: costPerCall };
      const m = materials[meta.module_id];
      const rng = seededRandom(`${seed}|${meta.arm_run_id}|${meta.attempt}|${meta.role}`);
      const p = (strength[family] ?? 0) / 2 * Math.min(1, maxTokens / (fullTokens / 2)) + (meta.arm === "relay" && meta.role === "audit" ? relayBonus : 0);
      const found = m.key.faults.filter(() => rng.next() < p).map((f) => ({ input: f.witness, expected: refOf(m, meta.module_id, f.witness), clause: `sim: near line ${f.line}` }));
      const seen = new Set(), list = [];
      for (const c of [...priorList(messages), ...found]) { const k = canonical(c.input); if (!seen.has(k)) { seen.add(k); list.push(c); } }
      const text = `REASONING-MARKER-${family}: simulated reasoning that must never travel to another session.\n\`\`\`candidates\n${JSON.stringify(list)}\n\`\`\``;
      return { text, stop: "end", output_tokens: Math.min(maxTokens, 150 + 40 * list.length), thinking_tokens: 0, cost_usd: costPerCall };
    },
  };
}

/** The real provider is NOT built. This stub exists so the real path fails loudly and says what is missing. */
export function realProviderNotBuilt() {
  const no = () => { throw new Error("relay-audit: the real provider adapter is not built. It must return, for every call and every provider on the panel: the reply text; a stop reason mapped to end | truncated | refused | error; output tokens and thinking tokens as billed; and the cost. It must cap output plus thinking tokens, offer no tools, and be checked against each provider's current documentation and by another family before any paid call."); };
  return { kind: "real", worstCaseUsd: no, call: no };
}
