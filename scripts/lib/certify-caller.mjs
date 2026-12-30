// The model caller used by certification and by the judge test, so both send a judge the same request.
// Moved unchanged out of scripts/certify-divergence.mjs on 2026-12-24 (DL-0143); the OpenRouter branch is new.
import Anthropic from "@anthropic-ai/sdk";
import { recordResponse } from "./usage-tally.mjs";
import { OPENROUTER_BASE, openRouterEntry } from "./live-caller-openrouter.mjs";

const PER_CALL_TIMEOUT_MS = 60000;  // a stalled provider socket must abort, not hang the batch
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The OpenRouter request: one pinned host, no fallback to another, reasoning as documented on file (off for Kimi). */
export function openRouterBody(modelId, system, messages, maxTokens) {
  const e = openRouterEntry(modelId);
  if (!e) throw new Error(`no OpenRouter entry on file for ${modelId}`);
  return { model: modelId, max_tokens: maxTokens, reasoning: e.controls.reasoning, provider: e.route, messages: [{ role: "system", content: system }, ...messages] };
}
/** Why an OpenRouter reply may not be used, or null. A reply from another host or with hidden reasoning is an error. */
export function openRouterReplyProblem(modelId, d) {
  const e = openRouterEntry(modelId);
  if (d?.provider !== e.host_name) return `answered by ${d?.provider ?? "an unnamed host"}, not ${e.host_name}`;
  if ((d.usage?.completion_tokens_details?.reasoning_tokens || 0) > 0) return "reasoning tokens were billed although reasoning is off";
  return null;
}

export function createCaller({ usage }) {
  let calls = 0;
  // messages: [{role:"user"|"assistant", content}]; system passed separately.
  async function callChat(member, system, messages, { maxTokens = 700, tries = 4 } = {}) {
    calls++;
    for (let t = 0; t < tries; t++) {
      // Every attempt gets its own deadline: a provider that accepts the socket but
      // never responds would otherwise hang the whole batch (no abort = no retry).
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), PER_CALL_TIMEOUT_MS);
      try {
        if (member.provider === "anthropic") {
          const c = new Anthropic();
          // Fable-class models think adaptively and CANNOT disable it: thinking.type
          // accepts only "adaptive" (depth via output_config.effort), and the first
          // content block is a thinking block. Reading content[0].text would return
          // "" for them — a silent empty answer, not an error. So: give the budget
          // headroom and join the TEXT blocks rather than indexing block zero.
          const adaptive = /fable/.test(member.model_id);
          const r = await c.messages.create(
            {
              model: member.model_id,
              max_tokens: adaptive ? maxTokens + 5000 : maxTokens,
              system, messages,
              ...(adaptive ? { thinking: { type: "adaptive" }, output_config: { effort: "medium" } } : {}),
            },
            { signal: ctrl.signal });
          recordResponse(usage, "anthropic", member.model_id, r);
          if (r.stop_reason === "refusal") throw new Error(`refusal from ${member.model_id}`);
          return r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
        }
        if (member.provider === "gemini") {
          const isV3 = /gemini-3/.test(member.model_id);
          const generationConfig = isV3
            ? { maxOutputTokens: maxTokens + 1600 }
            : { maxOutputTokens: maxTokens + 400, thinkingConfig: { thinkingBudget: 0 } };
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${member.model_id}:generateContent?key=${process.env.GEMINI_API_KEY}`;
          const contents = messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
          const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig }), signal: ctrl.signal });
          if (res.status === 429 || res.status >= 500) { await sleep(2000 * (t + 1)); continue; }
          const d = await res.json();
          recordResponse(usage, "gemini", member.model_id, d);
          return d.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
        }
        const viaOpenRouter = member.provider === "openrouter";
        const base = viaOpenRouter ? OPENROUTER_BASE : { openai: "https://api.openai.com/v1", xai: "https://api.x.ai/v1", deepseek: "https://api.deepseek.com" }[member.provider];
        const isOpenAIReasoning = member.provider === "openai" && /^(gpt-5|o\d)/.test(member.model_id);
        const isDeepSeekReasoning = member.provider === "deepseek" && /pro|reasoner/.test(member.model_id);
        let body = { model: member.model_id, messages: [{ role: "system", content: system }, ...messages] };
        if (viaOpenRouter) body = openRouterBody(member.model_id, system, messages, maxTokens);
        else if (isOpenAIReasoning) { body.max_completion_tokens = maxTokens + 1600; body.reasoning_effort = "low"; }
        else if (isDeepSeekReasoning) body.max_tokens = maxTokens + 1600;
        else body.max_tokens = maxTokens;
        const res = await fetch(`${base}/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env[member.env]}` }, body: JSON.stringify(body), signal: ctrl.signal });
        if (res.status === 429 || res.status >= 500) { await sleep(2000 * (t + 1)); continue; }
        const d = await res.json();
        if (d.error) throw new Error(d.error.message || JSON.stringify(d.error).slice(0, 150));
        recordResponse(usage, member.provider, member.model_id, d);
        const problem = viaOpenRouter ? openRouterReplyProblem(member.model_id, d) : null;
        if (problem) throw Object.assign(new Error(`${member.model_id}: ${problem}`), { noRetry: true }); // never pay for the same fault again
        return d.choices?.[0]?.message?.content || "";
      } catch (e) { if (e.noRetry || t === tries - 1) throw e; await sleep(1500 * (t + 1)); }
      finally { clearTimeout(to); }
    }
    throw new Error("exhausted retries");
  }
  return { callChat, calls: () => calls };
}
