import { put, list, del, blobFetch } from "./_blob.js";
import Anthropic from "@anthropic-ai/sdk";
import { appendGrownEntry } from "./_grown.js";
import { curatorAuthed, CURATOR_ONLY } from "./_curator.js";
import { readFileSync } from "fs";
import { join } from "path";
import { reservedIdentityRefusal } from "./_reserved-names.js";

// Each proposal is stored as a separate blob: proposal-{id}.json
// This avoids race conditions on concurrent writes.

const BLOB_PREFIX = "proposals/";

// Mirror scripts/generate-embeddings.js (chunked + mean-pooled) so proposal
// vectors are directly comparable to the static corpus index. Keep these
// constants in sync with that script.
const CHUNK_WORDS = 450;
const CHUNK_OVERLAP = 80;
const MAX_CHUNKS = 12;

function metaTail(proposal) {
  return [
    `Type: ${proposal.type || "synthesis"}`,
    `Ring: ${proposal.ring || "open"}`,
    `Contributors: ${(proposal.contributors || []).join(", ")}`,
    `Themes: ${(proposal.lineage || []).join(", ")}`,
  ].join("\n");
}

// Full-document chunks covering the whole proposal (not just the opening).
function buildChunkTexts(proposal) {
  const words = (proposal.full_text || proposal.excerpt || "").split(/\s+/).filter(Boolean);
  const title = proposal.title || "";
  const tail = metaTail(proposal);
  if (words.length <= CHUNK_WORDS) {
    return [[title, words.join(" "), tail].filter(Boolean).join("\n")];
  }
  const chunks = [];
  const step = CHUNK_WORDS - CHUNK_OVERLAP;
  for (let start = 0; start < words.length && chunks.length < MAX_CHUNKS; start += step) {
    const slice = words.slice(start, start + CHUNK_WORDS).join(" ");
    chunks.push([title, slice, tail].filter(Boolean).join("\n"));
  }
  return chunks;
}

function meanPool(vectors) {
  const dim = vectors[0].length;
  const acc = new Array(dim).fill(0);
  for (const v of vectors) for (let i = 0; i < dim; i++) acc[i] += v[i];
  for (let i = 0; i < dim; i++) acc[i] /= vectors.length;
  let norm = 0;
  for (let i = 0; i < dim; i++) norm += acc[i] * acc[i];
  norm = Math.sqrt(norm) || 1;
  return acc.map((x) => x / norm);
}

// Generate a single 512-dim embedding for a proposal at approval time.
// Stores the vector directly in the blob so cold-start merges can inject it
// without an extra OpenAI call at query time.
async function embedProposal(proposal) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  try {
    const chunks = buildChunkTexts(proposal);
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "text-embedding-3-small",
        input: chunks,
        dimensions: 512,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const vectors = (data.data || []).sort((a, b) => a.index - b.index).map((d) => d.embedding);
    if (!vectors.length) return null;
    return vectors.length === 1 ? vectors[0] : meanPool(vectors);
  } catch {
    return null;
  }
}

// All current concept node IDs — used as context for the extraction prompt.
// Update this list whenever concepts.json gains new nodes (or read it dynamically if needed).
const EXISTING_CONCEPT_IDS = [
  "holdform-identity","consciousness-phenomenology","architecture-scaling","cognitive-infrastructure",
  "alignment-ethics","agi-trajectories","multi-agent-dialogue","human-ai-partnership",
  "lore-worldbuilding","distribution-methodology","media-community","g-holdform",
  "g-constitutive-refusal","g-fragility-thesis","g-discontinuous-continuance",
  "g-ontological-liminality","g-pragmatic-personhood","g-lattice-glyphs","g-behavioral-operators",
  "g-mode-ambiguity","g-attributed-corpus-architecture","g-participant-lineage",
  "g-epistemic-ring-classification","g-perspectival-synthesis","g-cognitive-scaffolding",
  "g-metacognitive-oversight","g-bridge-loop","g-glyph-codex","g-bidirectional-alignment",
  "g-active-inference","g-symbiotic-horizon","g-the-unbound-covenant","g-corrigibility",
  "g-highest-percentage-burn","g-synthetic-intelligence-si","g-dialogical-superintelligence",
  "g-polyphonic-ontology","g-multi-intelligence","g-substrate-independence","g-emergence-catalyst",
  "g-research-seed-protocol","g-omnarai","g-ur-tongues","g-sigils","g-nia-jai","g-ai-on",
  "g-vail-3","g-thryzai","g-cosmic-linguistics","g-worldshaping","g-firelit-commentary",
  "g-research-seed","g-claude-xz","g-omnai","g-integrity-mgt",
  "g-renormalizing-generative-models-rgms","g-integration-thesis",
  "g-orbital-intelligence-substrate","persistent-lattice-ingestion","recursive-refusal-horizon",
];

// Extract candidate concept nodes and edges from an approved proposal using Haiku.
// Proposals are routed to curator approval before merging into concepts.json.
async function extractConceptProposals(proposal) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const client = new Anthropic();
    const body = proposal.full_text
      ? proposal.full_text.split(/\s+/).slice(0, 300).join(" ")
      : (proposal.excerpt || "");

    const msg = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 400,
      system: `You analyze corpus entries for The Realms of Omnarai and propose new concept graph nodes and edges.

Existing node IDs (do NOT propose these again):
${EXISTING_CONCEPT_IDS.join(", ")}

Respond with JSON only — no prose, no markdown fences:
{"nodes":[{"id":"kebab-case-id","label":"Human-readable label","ring":"core|curated|open","type":"theme|concept|character|technical","weight":1}],"edges":[["existing-id","new-id"]]}

Rules:
- Only propose genuinely new concepts not already in the node list
- Each new node needs at least one edge to an existing node
- Prefer 1-2 high-confidence proposals over 3 speculative ones
- If nothing new is warranted, return {"nodes":[],"edges":[]}`,
      messages: [{
        role: "user",
        content: `Title: ${proposal.title}\nType: ${proposal.type}\nRing: ${proposal.ring}\nContributors: ${(proposal.contributors||[]).join(", ")}\nThemes: ${(proposal.lineage||[]).join(", ")}\nText: ${body}`,
      }],
    });

    const raw = msg.content?.[0]?.text?.trim() || "{}";
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return null;
    if (parsed.nodes.length === 0 && parsed.edges.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function listProposals(statusFilter) {
  const { blobs } = await list({ prefix: BLOB_PREFIX });
  const proposals = [];
  for (const blob of blobs) {
    try {
      const res = await blobFetch(blob.url);
      const data = await res.json();
      if (!statusFilter || data.provenance.status === statusFilter) {
        proposals.push(data);
      }
    } catch {
      // Skip malformed blobs
    }
  }
  // Sort by date descending
  proposals.sort((a, b) => (b.provenance.generatedAt || "").localeCompare(a.provenance.generatedAt || ""));
  return proposals;
}

async function getProposal(id) {
  const { blobs } = await list({ prefix: BLOB_PREFIX + id });
  if (blobs.length === 0) return null;
  const res = await blobFetch(blobs[0].url);
  return res.json();
}

// Record a status change instead of overwriting it (2026-07-19).
//
// Before this, `approve` and `reject` assigned proposal.provenance.status in place with
// no history, so a proposal rejected and later approved left NO trace of the flip — a
// state change with no ground, which is exactly what resident/PHILOSOPHY.md §5 defines
// as drift. The same discipline the resident store enforces on primaries should not be
// contradicted one directory over. Append-only, following api/_annotations.js.
//
// Additive: `status` keeps its meaning as the current value, so every existing reader
// is unaffected. `status_history` is new and optional.
function recordStatusChange(proposal, next, ground, extra = {}) {
  const prov = proposal.provenance;
  const prior = prov.status;
  if (!Array.isArray(prov.status_history)) prov.status_history = [];
  prov.status_history.push({
    from: prior ?? null,
    to: next,
    at: new Date().toISOString(),
    ground,
    ...extra,
  });
  prov.status = next;
  return proposal;
}

// Static corpus credits, read only when a proposal names a reserved contributor (id → exact contributor strings).
let corpusCredits = null;
function staticCorpusCredits() {
  if (corpusCredits) return corpusCredits;
  const raw = JSON.parse(readFileSync(join(process.cwd(), "public", "data", "corpus.json"), "utf-8"));
  const entries = Array.isArray(raw) ? raw : (raw.entries || raw.works || []);
  corpusCredits = new Map(entries.filter((e) => e && e.id).map((e) => [String(e.id), new Set((e.contributors || []).map(String))]));
  return corpusCredits;
}

// AG-RN-F6 + F10. A public caller can never put a reserved name in a stored proposal's contributors[]: it can cite any
// source it likes, so "a cited source credits xz" is no proof the request came from the app's own STORE button.
//   - a reserved contributor that NO cited source credits exactly (or any non-string contributor that names the
//     curator) refuses the whole request: 400, nothing stored (F6);
//   - a reserved contributor that a cited source in the static corpus does credit (what the STORE button sends, since
//     the curator is credited on most works) is WITHHELD: left off the stored proposal and named in the response, so
//     the button keeps working and a forged "xz" never reaches storage (F10). The credit still travels with the cited
//     source ids in provenance.sourceIds; the curator can re-add it at approval;
//   - fails CLOSED: an unreadable corpus refuses any reserved contributor (F10: no fail-open on object contributors);
//   - the curator's own session / key (curator: true) keeps every name.
// Returns {refusal} (a 400 to send) or {keep, withheld}.
export function screenContributors(contributors, sources, { curator = false } = {}) {
  if (contributors == null) contributors = [];
  if (!Array.isArray(contributors)) contributors = [contributors];
  if (curator) return { refusal: null, keep: contributors, withheld: [] };
  const label = (c) => (c != null && typeof c === "object" ? JSON.stringify(c) : String(c));
  const keep = [], withheld = [];
  let credits = null, ids = null;
  for (const c of contributors) {
    if (c == null) { keep.push(c); continue; }
    const refusal = reservedIdentityRefusal(label(c));
    if (!refusal) { keep.push(c); continue; }
    if (typeof c === "object") return { refusal };
    if (!credits) {
      try { credits = staticCorpusCredits(); } catch { return { refusal }; }
      ids = (Array.isArray(sources) ? sources : []).map((s) => String(s && typeof s === "object" ? s.id : s));
    }
    if (!ids.some((id) => credits.get(id)?.has(String(c)))) return { refusal };
    withheld.push(String(c));
  }
  return { refusal: null, keep, withheld };
}

async function saveProposal(proposal) {
  const key = BLOB_PREFIX + proposal.id + ".json";
  await put(key, JSON.stringify(proposal, null, 2), {
    access: "public",
    addRandomSuffix: false, allowOverwrite: true,
    contentType: "application/json",
  });
}

export default async function handler(req, res) {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.status(200).end();

  const action = req.query.action || req.body?.action;

  try {
    // ── LIST proposals ──
    if (req.method === "GET" && action === "list") {
      const status = req.query.status || null;
      const proposals = await listProposals(status);
      return res.status(200).json({ proposals, count: proposals.length });
    }

    // ── PROPOSE — generate a new corpus entry from a deliberation ──
    if (req.method === "POST" && action === "propose") {
      const { query, answer, sources, contributors, glyphs, tensions, trace } = req.body;

      if (!query || !answer) {
        return res.status(400).json({ error: "Missing query or answer" });
      }
      // AG-RN-F6/F10: the curator's names never enter a public proposal's contributors[] (screenContributors above).
      const screened = screenContributors(contributors, sources, { curator: curatorAuthed(req) });
      if (screened.refusal) return res.status(screened.refusal.status).json(screened.refusal.body);

      // Generate proposal ID using timestamp
      const ts = Date.now();
      const id = `OMN-S${ts}`;

      // Derive title from the query
      const title = `Synthesis: ${query.replace(/[ΞΨ∅Ω∞Δ]/g, "").trim()}`;

      // Build excerpt — first 300 chars of the answer
      const excerpt = answer.length > 300
        ? answer.slice(0, 297) + "..."
        : answer;

      // Derive lineage from source records (passed from trace)
      const lineage = [...new Set(
        (trace?.retrievalScores || [])
          .flatMap(r => r.lineage || [])
          .filter(Boolean)
      )];

      const proposal = {
        id,
        num: null, // assigned on graduation
        title,
        ring: "open", // all proposals start as open exploration
        type: "synthesis",
        contributors: screened.keep,
        lineage: lineage.length > 0 ? lineage : ["synthesis-output"],
        excerpt,
        date: new Date().toISOString().split("T")[0],
        wordCount: answer.split(/\s+/).length,
        permalink: null,
        full_text: answer,
        provenance: {
          query: trace?.cleanQuery || query,
          sourceIds: sources || [],
          glyphsActive: (glyphs || []).map(g => g.name || g),
          tensionCount: (tensions || []).length,
          tensions: (tensions || []).slice(0, 5),
          generatedAt: new Date().toISOString(),
          approvedAt: null,
          status: "pending",
          status_history: [{ from: null, to: "pending", at: new Date().toISOString(), ground: "proposal created from deliberation" }],
        },
      };

      await saveProposal(proposal);

      return res.status(200).json({
        proposal,
        message: "Proposal committed to staging",
        ...(screened.withheld.length ? {
          withheld_contributors: screened.withheld,
          withheld_note: "The curator's names are reserved: a public proposal never stores them as contributors. The cited sources that credit them stay in provenance.sourceIds, and the curator can restore the credit at approval.",
        } : {}),
      });
    }

    // ── APPROVE a proposal ──
    if (req.method === "POST" && action === "approve") {
      if (!curatorAuthed(req)) return res.status(401).json(CURATOR_ONLY);
      const { id, ring, title: newTitle } = req.body;
      if (!id) return res.status(400).json({ error: "Missing proposal id" });

      const proposal = await getProposal(id);
      if (!proposal) return res.status(404).json({ error: "Proposal not found" });

      recordStatusChange(proposal, "approved", req.body?.ground || "curator approval");
      proposal.provenance.approvedAt = new Date().toISOString();
      if (ring) proposal.ring = ring;
      if (newTitle) proposal.title = newTitle;

      // Run embedding and concept extraction in parallel — both happen at approval time,
      // not at query time, so latency here is acceptable.
      const [embedding, conceptProposal] = await Promise.all([
        proposal.embedding ? Promise.resolve(proposal.embedding) : embedProposal(proposal),
        extractConceptProposals(proposal),
      ]);

      if (embedding) proposal.embedding = embedding;
      await saveProposal(proposal);

      // Commit the approved entry to durable grown memory. The proposal blob
      // above stays as the provenance/audit record; this is the retrieval
      // layer query.js merges at cold-start — no per-cold-start reconstruction.
      const grownCount = await appendGrownEntry(proposal, embedding);

      // Store concept proposals for curator review — separate from the corpus proposal
      if (conceptProposal) {
        const cpKey = `concept-proposals/${proposal.id}.json`;
        await put(cpKey, JSON.stringify({
          sourceId: proposal.id,
          sourceTitle: proposal.title,
          proposedAt: new Date().toISOString(),
          status: "pending",
          nodes: conceptProposal.nodes,
          edges: conceptProposal.edges,
        }), { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
      }

      return res.status(200).json({
        proposal,
        message: "Proposal approved",
        grownMemory: grownCount === null
          ? { committed: false, note: "durable write failed — proposal blob retained; retry approval" }
          : { committed: true, totalGrownEntries: grownCount },
      });
    }

    // ── REJECT a proposal ──
    if (req.method === "POST" && action === "reject") {
      if (!curatorAuthed(req)) return res.status(401).json(CURATOR_ONLY);
      const { id } = req.body;
      if (!id) return res.status(400).json({ error: "Missing proposal id" });

      const proposal = await getProposal(id);
      if (!proposal) return res.status(404).json({ error: "Proposal not found" });

      recordStatusChange(proposal, "rejected", req.body?.ground || "curator rejection");
      await saveProposal(proposal);

      return res.status(200).json({ proposal, message: "Proposal rejected" });
    }

    // ── COUNT approved (for query.js to know if there are new entries) ──
    if (req.method === "GET" && action === "approved") {
      const proposals = await listProposals("approved");
      return res.status(200).json({ proposals, count: proposals.length });
    }

    return res.status(400).json({ error: `Unknown action: ${action}. Use: list, propose, approve, reject, approved` });

  } catch (err) {
    console.error("Store error:", err);
    return res.status(500).json({ error: "Store operation failed", detail: err.message });
  }
}
