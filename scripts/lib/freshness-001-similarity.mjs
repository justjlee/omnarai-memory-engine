// FRESHNESS 001 — descriptive only (registration §6): how different is a peer's `new` answer from its `old` one?
// Embedding cosine, text-embedding-3-small at 512 dimensions (Utility v2's method). No claim rests on this.
import { httpsTransport } from "./utility-v2-run.mjs";
import { costUsd, inputTokenBound } from "./freshness-001-core.mjs";

const cosine = (a, b) => { let d = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return d / Math.sqrt(na * nb); };

export async function embedPairs(pairs, { key, guard, transport = httpsTransport, batch = 64 }) {
  const texts = pairs.flatMap((p) => [p.old, p.new]);
  const vecs = [];
  for (let i = 0; i < texts.length; i += batch) {
    const input = texts.slice(i, i + batch);
    const worst = costUsd("text-embedding-3-small", inputTokenBound({ input }), 0);   // bytes bound tokens (core)
    const reserved = guard.reserve(worst, "text-embedding-3-small");
    const r = await transport({ url: "https://api.openai.com/v1/embeddings", method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: { model: "text-embedding-3-small", input, dimensions: 512 } });
    if (r.status !== 200 || !r.json?.data) { guard.settle(reserved, "text-embedding-3-small", null, { outcome: "http_error" }); throw new Error(`embeddings failed: ${r.status} ${String(r.text || "").slice(0, 160)}`); }
    guard.settle(reserved, "text-embedding-3-small", { in: r.json.usage?.prompt_tokens || 0, out: 0 });
    for (const d of r.json.data.sort((a, b) => a.index - b.index)) vecs.push(d.embedding);
  }
  const rows = pairs.map((p, i) => ({ qid: p.qid, model_id: p.model_id, cosine: cosine(vecs[2 * i], vecs[2 * i + 1]) }));
  const cs = rows.map((r) => r.cosine);
  return { method: "text-embedding-3-small, 512 dims, cosine of old vs new answer per (question, peer)", rows, summary: { n: cs.length, mean: cs.reduce((s, x) => s + x, 0) / (cs.length || 1), min: Math.min(...cs), max: Math.max(...cs) } };
}
