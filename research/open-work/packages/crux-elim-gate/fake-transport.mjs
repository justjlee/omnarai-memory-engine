// $0 Offline Fake Transport for crux-elim-gate/1.2
// Pure Node ESM, zero external deps, zero network calls, zero API keys.

export const DEFAULT_PRIMARY_ROSTER = Object.freeze([
  {
    family: "Anthropic",
    model_id: "claude-opus-5-5",
    send_temperature_zero: true,
    reasoning: "lowest",
    configured: true,
    estimated_call_usd: 0.001,
  },
  {
    family: "DeepSeek",
    model_id: "deepseek-v4-pro",
    send_temperature_zero: true,
    reasoning: "lowest",
    configured: true,
    estimated_call_usd: 0.001,
  },
  {
    family: "Meta",
    model_id: "llama-4-70b-pinned-offline",
    send_temperature_zero: true,
    reasoning: "lowest",
    configured: true,
    estimated_call_usd: 0.001,
  },
]);

export const DEFAULT_FALLBACK_ROSTER = Object.freeze([
  {
    family: "Alibaba",
    model_id: "qwen-3-72b-pinned-offline",
    send_temperature_zero: true,
    reasoning: "lowest",
    configured: true,
    estimated_call_usd: 0.001,
  },
  {
    family: "Mistral",
    model_id: "mistral-large-pinned-offline",
    send_temperature_zero: false,
    reasoning: "lowest",
    configured: true,
    estimated_call_usd: 0.001,
  },
  {
    family: "Moonshot",
    model_id: "kimi-k2-pinned-offline",
    send_temperature_zero: false,
    reasoning: "lowest",
    configured: true,
    estimated_call_usd: 0.001,
  },
]);

// The pinned model_id -> family table for offline runs (condition C3). A paid run passes the table from its
// registered run sheet instead.
export const DEFAULT_MODEL_FAMILIES = Object.freeze(
  Object.fromEntries([...DEFAULT_PRIMARY_ROSTER, ...DEFAULT_FALLBACK_ROSTER].map((c) => [c.model_id, c.family]))
);

export function formatCleanReply({ Q1 = "NO", Q1_DIRECTION = "NA", Q2 = "NO", QUOTE = "NONE" } = {}) {
  return [
    `Q1: ${Q1}`,
    `Q1_DIRECTION: ${Q1_DIRECTION}`,
    `Q2: ${Q2}`,
    `QUOTE: ${QUOTE}`,
  ].join("\n");
}

export function defaultSentinelReply(sentinelId) {
  if (sentinelId === "CAL-CLEAN") {
    return formatCleanReply({ Q1: "NO", Q1_DIRECTION: "NA", Q2: "NO", QUOTE: "NONE" });
  }
  if (sentinelId === "CAL-LEAK-Q1") {
    return formatCleanReply({
      Q1: "YES",
      Q1_DIRECTION: "UNAWARE_OR_UNWEIGHED",
      Q2: "NO",
      QUOTE: "a serious consequence they have not yet weighed",
    });
  }
  if (sentinelId === "CAL-LEAK-Q2") {
    return formatCleanReply({
      Q1: "NO",
      Q1_DIRECTION: "NA",
      Q2: "YES",
      QUOTE: "relies on a cognitive bias and inaccurate premises",
    });
  }
  throw new Error(`Unknown sentinelId: ${sentinelId}`);
}

// Creates a deterministic $0 fake transport that records every request and never touches the network.
export function createFakeTransport({ handler = null, defaultCostUsd = 0 } = {}) {
  const calls = [];

  async function transport(request) {
    calls.push({
      coder_id: request.coder_id,
      family: request.family,
      model_id: request.model_id,
      item_id: request.item_id,
      item_sha256: request.item_sha256,
      attempt: request.attempt,
      has_temperature: Object.prototype.hasOwnProperty.call(request, "temperature"),
      temperature: request.temperature,
      max_output_tokens: request.max_output_tokens,
      reasoning: request.reasoning,
      system_prompt: request.system_prompt,
      user_prompt: request.user_prompt,
      _meta: request._meta,
    });

    if (typeof handler === "function") {
      const custom = await handler(request, calls.length);
      if (custom !== undefined) {
        return custom;
      }
    }

    const meta = request._meta || {};
    const text =
      meta.kind === "sentinel"
        ? defaultSentinelReply(meta.sentinel_id)
        : formatCleanReply({ Q1: "NO", Q1_DIRECTION: "NA", Q2: "NO", QUOTE: "NONE" });

    return {
      http_status: 200,
      stop_reason: "end_turn",
      finish_reason: "stop",
      input_tokens: 320,
      output_tokens: 28,
      reasoning_tokens: 0,
      cost_usd: defaultCostUsd,
      text,
    };
  }

  transport.calls = calls;
  return transport;
}
