/**
 * providers.mjs — Pluggable LLM / embedding adapter contract and spend estimator/guard.
 *
 * Design notes:
 *   1. Opt-in spend guard: pass a `createBudgetGuard(...)` instance to an adapter to
 *      enforce a pre-call spend check (`beforeCall`) *before* dispatching the request
 *      that would cross `maxUsd`, plus post-call reconciliation from provider-reported
 *      token usage when `pricing` (`{ [model]: { inputPer1M, outputPer1M } }`) is supplied.
 *      When pricing is not supplied, spend tracking falls back to the flat `estUsdPerCall`
 *      estimate and reports `accounting: "estimated"`.
 *   2. Provider agnosticism: callers supply any object implementing
 *      `complete({ model, system, messages, maxTokens }) -> { text, usage? }`
 *      and optionally `embed({ model, texts, dimensions }) -> number[][]`.
 */

export class BudgetExceededError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "BudgetExceededError";
    this.details = details;
  }
}

export function createBudgetGuard({ maxUsd = 10, estUsdPerCall = 0.01, pricing = {} } = {}) {
  if (typeof maxUsd !== "number" || !Number.isFinite(maxUsd) || maxUsd < 0) {
    throw new RangeError("maxUsd must be a non-negative finite number");
  }
  if (typeof estUsdPerCall !== "number" || !Number.isFinite(estUsdPerCall) || estUsdPerCall < 0) {
    throw new RangeError("estUsdPerCall must be a non-negative finite number");
  }
  let spentUsd = 0;
  let calls = 0;
  let meteredCalls = 0;
  let estimatedCalls = 0;

  return {
    preflight(plannedCalls, label = "eval batch") {
      const est = plannedCalls * estUsdPerCall;
      if (est > maxUsd + 1e-12) {
        throw new BudgetExceededError(
          `Preflight blocked "${label}": estimated $${est.toFixed(2)} (${plannedCalls} calls × $${estUsdPerCall}) exceeds ceiling $${maxUsd.toFixed(2)}.`,
          { plannedCalls, estUsd: est, maxUsd, label },
        );
      }
      return { ok: true, estimated_usd: +est.toFixed(4), max_usd: maxUsd };
    },
    /**
     * Check BEFORE dispatching a request whether the next call's estimated cost
     * would exceed `maxUsd`.
     */
    beforeCall(nextEstUsd = estUsdPerCall, label = "provider call") {
      if (spentUsd + nextEstUsd > maxUsd + 1e-12) {
        throw new BudgetExceededError(
          `Pre-call budget ceiling blocked "${label}": spent $${spentUsd.toFixed(4)} + est $${nextEstUsd.toFixed(4)} > ceiling $${maxUsd.toFixed(2)}.`,
          { calls, spentUsd, nextEstUsd, maxUsd, label },
        );
      }
    },
    /**
     * Record a completed call using provider-reported token usage when available
     * and priced in `pricing[model]`, otherwise falling back to `usd` / `estUsdPerCall`.
     */
    record({ model = null, usage = null, usd = null } = {}) {
      calls++;
      const rates = model && pricing[model] ? pricing[model] : null;
      const inTok = usage?.prompt_tokens ?? usage?.input_tokens ?? null;
      const outTok = usage?.completion_tokens ?? usage?.output_tokens ?? 0;

      let cost;
      if (rates && typeof inTok === "number") {
        cost = (inTok / 1e6) * (rates.inputPer1M ?? 0) + (outTok / 1e6) * (rates.outputPer1M ?? 0);
        meteredCalls++;
      } else {
        cost = usd ?? estUsdPerCall;
        estimatedCalls++;
      }

      spentUsd += cost;
      if (spentUsd > maxUsd + 1e-12) {
        throw new BudgetExceededError(
          `Post-call budget ceiling exceeded after ${calls} calls: $${spentUsd.toFixed(4)} > $${maxUsd.toFixed(2)}.`,
          { calls, spentUsd, maxUsd },
        );
      }
      return cost;
    },
    summary() {
      const accounting = meteredCalls > 0 && estimatedCalls === 0
        ? "provider-reported"
        : meteredCalls > 0
          ? "mixed"
          : "estimated";
      return {
        calls,
        metered_calls: meteredCalls,
        estimated_calls: estimatedCalls,
        accounting,
        spent_usd: +spentUsd.toFixed(6),
        max_usd: maxUsd,
        remaining_usd: +Math.max(0, maxUsd - spentUsd).toFixed(6),
      };
    },
  };
}

/**
 * Minimal OpenAI-compatible HTTP provider adapter (works with OpenAI, xAI, DeepSeek,
 * OpenRouter, or any local OpenAI-compatible gateway such as Ollama/vLLM).
 */
export function createOpenAICompatibleAdapter({
  baseUrl = "https://api.openai.com/v1",
  apiKey = process.env.OPENAI_API_KEY,
  timeoutMs = 60000,
  retries = 3,
  budget = null,
} = {}) {
  if (!apiKey) {
    throw new Error("createOpenAICompatibleAdapter requires an apiKey (or OPENAI_API_KEY)");
  }

  async function postJson(path, body) {
    for (let attempt = 0; attempt < retries; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (res.status === 429 || res.status >= 500) {
          if (attempt === retries - 1) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
          continue;
        }
        const data = await res.json();
        if (data.error) throw new Error(data.error.message || JSON.stringify(data.error).slice(0, 200));
        return data;
      } catch (err) {
        if (attempt === retries - 1) throw err;
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error("exhausted retries");
  }

  return {
    async complete({ model, system = "", messages = [], maxTokens = 700, temperature = undefined }) {
      if (budget) budget.beforeCall(undefined, `complete:${model}`);
      const payload = {
        model,
        messages: system ? [{ role: "system", content: system }, ...messages] : messages,
        max_tokens: maxTokens,
      };
      if (temperature !== undefined) payload.temperature = temperature;
      const data = await postJson("/chat/completions", payload);
      if (budget) budget.record({ model, usage: data.usage ?? null });
      return {
        text: data.choices?.[0]?.message?.content ?? "",
        usage: data.usage ?? null,
      };
    },
    async embed({ model = "text-embedding-3-small", texts, dimensions = 512 }) {
      if (budget) budget.beforeCall(0.0005, `embed:${model}`);
      const data = await postJson("/embeddings", { model, input: texts, dimensions });
      if (budget) budget.record({ model, usage: data.usage ?? null, usd: 0.0005 });
      return data.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
    },
  };
}

/**
 * Zero-spend deterministic adapter for offline tests, dry runs, and CI smoke checks.
 */
export function createMockAdapter({ completeFn, embedFn } = {}) {
  return {
    async complete(req) {
      if (completeFn) return completeFn(req);
      return { text: `[mock:${req.model}] ${req.messages?.at(-1)?.content?.slice(0, 80) ?? ""}`, usage: null };
    },
    async embed({ texts, dimensions = 8 }) {
      if (embedFn) return embedFn(texts, dimensions);
      return texts.map((text) => {
        const vec = new Array(dimensions).fill(0);
        for (let i = 0; i < text.length; i++) {
          vec[i % dimensions] += ((text.charCodeAt(i) * (i + 1)) % 97) / 97;
        }
        const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0)) || 1;
        return vec.map((x) => x / norm);
      });
    },
  };
}
