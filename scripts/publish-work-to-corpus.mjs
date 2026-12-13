#!/usr/bin/env node
// Add an ADMITTED standalone work to the corpus (search, retrieval, inheritance), surgically (2026-12-08).
//
// The editorial decision happens on the engine (POST /api/council {action: "publication-review", decision: "admit"});
// this step only copies an admitted work into the static corpus, so it can be searched, retrieved, cited and built on.
// It refuses anything the engine does not serve as admitted, and it re-hashes the text before writing it.
//
// Idempotent. Touches ONLY the new record:
//   - appends the full record to public/data/corpus.json         (engine retrieval source)
//   - appends the record without full_text to src/data/corpus.json (site list)
//   - embeds ONLY this record (generate-embeddings.js's chunk + mean-pool recipe) into public/data/embeddings.json,
//     leaving every existing vector byte-for-byte untouched. --no-embed skips this (the engine then embeds the record
//     at query time, which costs a little on every search, so embed before deploying when a key is available).
//
//   node scripts/publish-work-to-corpus.mjs --id OMN-PUB-…                 # dry run: prints the record, writes nothing
//   node scripts/publish-work-to-corpus.mjs --id OMN-PUB-… --yes           # writes
//   options: --base <engine origin> (default https://engine.omnarai.org) · --from <publication.json> (an offline copy of
//            GET /api/publications?id=…) · --root <repo dir> · --no-embed · --lineage theme1,theme2 · --env-file <path>
// After --yes: run the count sync (python3 scripts/sync-doc-counts.py) and node scripts/check-surface-currency.mjs,
// commit, and deploy. Nothing is live until the deploy.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const ROOT = path.resolve(arg("--root") || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const BASE = arg("--base", "https://engine.omnarai.org");
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

export function corpusRecordFor(p, { lineage = [] } = {}) {
  if (!p || !p.id || typeof p.text !== "string") throw new Error("not a publication with text");
  if (sha(p.text) !== p.integrity?.content_sha256) throw new Error(`text does not hash to ${p.integrity?.content_sha256}; refusing to write it`);
  const admit = [...(p.editorial || [])].reverse().find((e) => e.decision === "admit");
  if (!admit || !p.admitted_at) throw new Error(`${p.id} is not admitted; the corpus takes only admitted works`);
  const firstPara = p.text.split(/\n\s*\n/).map((x) => x.trim()).find((x) => x && !x.startsWith("#") && !x.startsWith(">")) || "";
  return {
    id: p.id,
    num: null,
    title: p.subtitle ? `${p.title}: ${p.subtitle}` : p.title,
    ring: "open",
    type: admit.corpus_type,
    // A byline like "Omnai (ChatGPT) | xz" names two contributors; list each once, as the rest of the corpus does.
    contributors: [...String(p.author.identity_declared).split(/\s+\|\s+/), ...(p.collaborators || []).map((c) => c.name)].map((x) => x.trim()).filter((x, i, a) => x && a.indexOf(x) === i),
    lineage,
    excerpt: (p.abstract || firstPara).slice(0, 600),
    date: String(p.submitted_at).slice(0, 10),
    wordCount: p.integrity.words,
    permalink: `https://engine.omnarai.org/api/publications?id=${p.id}`,
    full_text: p.text,
    evidence_status: admit.evidence_status,
    evidence_status_source: `Curator editorial admission ${admit.at} (event ${admit.event_sha256}); the work's own claims are the author's, not verified by admission.`,
    publication: {
      schema: p.schema, footprint_id: p.footprint_id, content_sha256: p.integrity.content_sha256, category: admit.category,
      author: p.author, collaborators: p.collaborators || [], curator: p.curator || null, origin_disclosure: p.origin_disclosure || null,
      references: p.references || [], internal_refs: p.internal_refs || [], connections: admit.connections || [], claims: p.claims || null,
      original_url: p.original_url || null, revises: p.revises || null, admitted_at: p.admitted_at,
    },
  };
}

// generate-embeddings.js's recipe, verbatim in effect: overlapping 450-word chunks, mean-pooled, L2-normalised.
const CHUNK_WORDS = 450, CHUNK_OVERLAP = 80, MAX_CHUNKS = 12;
export function chunkTexts(e) {
  const words = (e.full_text || e.excerpt || "").split(/\s+/).filter(Boolean);
  const tail = [`Type: ${e.type || "unknown"}`, `Ring: ${e.ring || "open"}`, `Contributors: ${(e.contributors || []).join(", ")}`, `Themes: ${(e.lineage || []).join(", ")}`].join("\n");
  if (words.length <= CHUNK_WORDS) return [[e.title, words.join(" "), tail].filter(Boolean).join("\n")];
  const out = [];
  for (let s = 0; s < words.length && out.length < MAX_CHUNKS; s += CHUNK_WORDS - CHUNK_OVERLAP) out.push([e.title, words.slice(s, s + CHUNK_WORDS).join(" "), tail].filter(Boolean).join("\n"));
  return out;
}
function meanPool(vs) {
  const acc = new Array(vs[0].length).fill(0);
  for (const v of vs) for (let i = 0; i < v.length; i++) acc[i] += v[i] / vs.length;
  const n = Math.sqrt(acc.reduce((a, x) => a + x * x, 0)) || 1;
  return acc.map((x) => x / n);
}

async function main() {
  const id = arg("--id");
  if (!id && !arg("--from")) { console.error("usage: --id OMN-PUB-… [--yes] [--no-embed] [--from file] [--base url] [--root dir]"); process.exit(2); }
  const envFile = arg("--env-file");
  if (envFile) for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) { let v = m[2].trim(); if (/^["'].*["']$/.test(v)) v = v.slice(1, -1); process.env[m[1]] = v.replace(/\\n$/, "").trim(); }
  }
  const pubJson = arg("--from") ? JSON.parse(fs.readFileSync(arg("--from"), "utf8")) : await (await fetch(`${BASE}/api/publications?id=${encodeURIComponent(id)}`, { headers: { "x-omnarai-self": "1" } })).json();
  const p = pubJson.publication || pubJson;
  if (!p?.id) { console.error(`not found or not admitted: ${JSON.stringify(pubJson).slice(0, 300)}`); process.exit(1); }
  const rec = corpusRecordFor(p, { lineage: (arg("--lineage") || "").split(",").map((x) => x.trim()).filter(Boolean) });
  const rj = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
  // Keep each file's own layout (indent, final newline) so the diff is the new record and nothing else.
  const wj = (f, o) => {
    const prev = fs.readFileSync(path.join(ROOT, f), "utf8");
    const indent = (/^[[{]\r?\n( +)/.exec(prev) || [])[1]?.length || 0;
    fs.writeFileSync(path.join(ROOT, f), `${JSON.stringify(o, null, indent || undefined)}${prev.endsWith("\n") ? "\n" : ""}`);
  };
  const corpus = rj("public/data/corpus.json"), src = rj("src/data/corpus.json"), emb = rj("public/data/embeddings.json");
  const state = { corpus: corpus.some((e) => e.id === rec.id), src: src.some((e) => e.id === rec.id), embeddings: Boolean(emb.vectors?.[rec.id]) };
  console.log(`${rec.id} "${rec.title}" · ${rec.type} · ${rec.evidence_status} · ${rec.wordCount} words · sha256 ${p.integrity.content_sha256}`);
  console.log(`state: ${JSON.stringify(state)} (corpus n=${corpus.length})`);
  if (!has("--yes")) { console.log("DRY RUN: nothing written. Add --yes to write."); return; }
  if (!state.corpus) { corpus.push(rec); wj("public/data/corpus.json", corpus); console.log(`+ public/data/corpus.json (n=${corpus.length})`); }
  if (!state.src) { const { full_text, ...stripped } = rec; src.push(stripped); wj("src/data/corpus.json", src); console.log(`+ src/data/corpus.json (n=${src.length})`); }
  if (!state.embeddings && !has("--no-embed")) {
    const key = (process.env.OPENAI_API_KEY || "").trim();
    if (!key) { console.log("! no OPENAI_API_KEY: vector not written (rerun with --env-file, or the engine embeds it at query time)"); }
    else {
      const res = await fetch("https://api.openai.com/v1/embeddings", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: emb.model || "text-embedding-3-small", input: chunkTexts(rec), dimensions: emb.dimensions || 512 }) });
      if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
      emb.vectors[rec.id] = meanPool((await res.json()).data.sort((a, b) => a.index - b.index).map((d) => d.embedding));
      emb.count = Object.keys(emb.vectors).length;
      wj("public/data/embeddings.json", emb);
      console.log(`+ public/data/embeddings.json vector[${rec.id}] (count ${emb.count})`);
    }
  }
  console.log("done. Next: python3 scripts/sync-doc-counts.py · node scripts/check-surface-currency.mjs · commit · deploy.");
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message || e); process.exit(1); });
