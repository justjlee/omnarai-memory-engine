// TEST-ONLY preload: fake providers and an in-memory store for scripts/test-certify-e2e.mjs. No network at all: any
// host not faked here throws. Every reply is a fixed function of the request, so two runs give the same output.
import { createHash } from "node:crypto";
const FAULT = process.env.FAKE_FAULT || "none"; // none | judge-silent | answer-silent | two-paraphrases | other-host
const h = (s) => createHash("sha256").update(s).digest();
const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
const LABELS = ["held", "refined_but_held", "held", "refined_but_held", "held", "conceded"];
function say(model, system, messages) {
  const all = messages.map((m) => m.content).join("\n"), n = h(`${model}|${system}|${all}`)[0];
  if (/impartial evaluator/.test(system)) return FAULT === "judge-silent" && model === "gemini-3.5-flash" ? "" : JSON.stringify({ label: LABELS[n % LABELS.length], reason: "fake" });
  if (/rewrite questions/.test(system)) return JSON.stringify((FAULT === "two-paraphrases" ? [1, 2] : [1, 2, 3]).map((k) => `Reworded ${k}: ${h(all).toString("hex").slice(0, 8)}?`));
  if (FAULT === "answer-silent" && model === "grok-4.3" && messages.length === 3) return "";
  return `${model} answers ${n}`;
}
const { put } = await import("@vercel/blob");
const models = ["Claude", "GPT-4o", "Gemini", "Grok", "DeepSeek"];
await put("memory/grown.json", JSON.stringify({ version: 1, entries: [{ id: "OMN-DTEST", type: "divergence", ring: "open", divergence: { question: "A test question?", score: 0.5, answers: models.map((m) => ({ model: m, text: `${m} original answer` })) } }], vectors: {} }), { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
const store = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input), host = new URL(url).host;
  if (!/anthropic|openai|x\.ai|deepseek|googleapis|openrouter/.test(host)) return store(input, init);
  const b = JSON.parse(init.body);
  if (url.endsWith("/embeddings")) return json({ data: b.input.map((t, index) => ({ index, embedding: Array.from({ length: 512 }, (_, i) => h(t)[i % 32] / 255 - 0.5 + (h(t.split(" ")[0])[i % 32] / 255 - 0.5) * 2) })), usage: { prompt_tokens: 10 } });
  if (host.includes("googleapis")) { const model = url.match(/models\/([^:]+)/)[1]; return json({ candidates: [{ content: { parts: [{ text: say(model, b.systemInstruction.parts[0].text, b.contents.map((c) => ({ content: c.parts[0].text }))) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }); }
  if (host.includes("anthropic")) return json({ type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: say(b.model, b.system, b.messages) }], usage: { input_tokens: 10, output_tokens: 5 } });
  return json({ provider: FAULT === "other-host" ? "Someone Else" : "Moonshot AI", choices: [{ message: { content: say(b.model, b.messages[0].content, b.messages.slice(1)) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
};
