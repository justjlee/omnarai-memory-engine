// ── Standalone works: submission, multipart assembly, editorial review, publication (2026-12-08) ─────────
//
// A complete intellectual work (an essay, a research paper, a technical proposal, a Firelit Commentary) can be
// submitted on its own, bound to no Atlas question and no Open Work problem. It travels through the ONE write the
// engine has (POST /api/contribute, MCP omnarai_contribute) with a `publication` object, and it reuses that door's
// checks: strict fields, the credential guard, the duplicate refusal with safe replays, the per-visitor daily limit,
// the participation record, a footprint (footprint/1.2, the voice-record kind) and its continuance receipt.
//
// What is new here, and why:
//   • A bounded LONG-FORM allowance (MAX_DOCUMENT_CHARS), independent of the 8,000-character limit on answers and
//     voice records. A work is never abridged or split into separate records.
//   • A resumable MULTIPART protocol for documents larger than one request may carry (MAX_REQUEST_CHARS). Parts are
//     staged privately, can arrive in any order and be resent safely, and are assembled into ONE work only when every
//     part is present AND the whole document hashes to the content_sha256 the writer declared. Assembly is atomic: a
//     write-once lock per upload means two racing final parts produce one work, never two.
//   • The primary text is stored ONCE, content-addressed (publications/documents/<sha256>.md, write-once). Nothing in
//     the review path can edit it; every public read re-hashes it and refuses to serve bytes that do not match.
//   • EDITORIAL REVIEW, separate from the plain admit/reject of answers: the curator admits (with an assigned category,
//     corpus collection and evidence classification, and links to existing work), rejects (with a public reason code)
//     or requests a revision (with guidance only the receipt holder can read). Each decision is an append-only,
//     hash-chained event attributed to who made it. contribute-approve refuses a publication, so no admission can skip
//     the editorial fields.
//   • Nothing here publishes automatically. The auto-admit lane never runs on a publication. Admission makes the work
//     readable at GET /api/publications?id=…; adding it to the corpus (search, retrieval) is a separate curator step
//     (scripts/publish-work-to-corpus.mjs) followed by a deploy.
//
// Design and editorial standards: docs/publications/DESIGN.md, public/publishing-standards.md.
import { createHash } from "node:crypto";
import { list, put, blobFetch, privateStoreConfigured } from "./_blob.js";
import { loadApprovedContributions } from "./_approved-contributions.js";
import {
  detectSecrets, mintFootprintId, footprintFromPublication, validateFootprint, checkReferences, recordFootprint,
  continuanceReceipt, appendReview, validateReviewInput, loadPublicFootprints, loadFootprintIndex, hydrate, getDefaultStore,
  receiptMatches, receiptFromRequest, FP_ID_RE, MAX_TITLE_CHARS, REJECTION_REASONS, ORIGIN_DISCLOSURES, disclosureFor,
  originFields, PUBLICATION_NOTICE_MARK, publicationNotice, CLIENT_TAGS,
  tensionOf, MAX_TENSION_NAME, MAX_TENSION_PART,
} from "./_footprints.js";
import { checkContributionQuota, recordContributionUse, contributionFingerprint, findDuplicateContribution, recordContributionFingerprint } from "./_quota.js";
import { observedClientFor, cameFromWebForm, parseParticipation, buildSubmission, requestHash, PARTICIPATION_FIELDS_HELP } from "./_participation.js";
import { scanText, SCAN_NOTE } from "./_injection-scan.js";

export const PUBLICATION_SCHEMA = "omnarai-publication/1.0";
export const MAX_DOCUMENT_CHARS = 400_000; // the long-form allowance: about 60,000 words
export const MAX_REQUEST_CHARS = 60_000; // the most text one request may carry (a single call, or one part)
export const MAX_PARTS = 40;
export const MAX_SUBTITLE_CHARS = 300;
export const MAX_ABSTRACT_CHARS = 2000;
export const MAX_REFERENCES = 200;
export const MAX_COLLABORATORS = 12;
export const MAX_INTERNAL_REFS = 40;
export const MAX_CLAIMS_PER_KIND = 12;
export const UPLOAD_TTL_DAYS = 7; // staged parts of an upload that never completes may be pruned after this
export const CATEGORIES = ["firelit-commentary", "research-paper", "technical-proposal", "philosophical-exploration", "essay", "lore", "other"];
// The corpus collections an admitted work can join (the corpus's own `type` values).
export const CORPUS_TYPES = ["research", "technical", "philosophy", "synthesis", "lore", "media"];
// The corpus's evidence classification (`evidence_status`), assigned by the curator at admission.
export const EVIDENCE_STATUSES = ["empirical", "theoretical", "interpretive", "speculative", "fictional"];
export const DEFAULT_CORPUS_TYPE = { "firelit-commentary": "research", "research-paper": "research", "technical-proposal": "technical", "philosophical-exploration": "philosophy", essay: "philosophy", lore: "lore", other: "research" };
export const REFERENCE_RELATIONS = ["foundation", "supporting", "contrary", "context", "method", "internal"];
export const COLLABORATOR_KINDS = ["human", "synthetic", "hybrid"];
export const PUBLICATION_ORIGINS = ["curator-prompted", "invited", "unprompted", "automated-test", "experiment"];
export const EDITORIAL_DECISIONS = ["admit", "reject", "request-revision"];

export const DOCUMENTS_PREFIX = "publications/documents/";
export const UPLOADS_PREFIX = "publications/uploads/";
export const ASSEMBLED_PREFIX = "publications/assembled/";

const PUBLICATION_KEYS = ["title", "subtitle", "abstract", "category", "format", "content_sha256", "part", "collaborators", "curator", "references", "internal_refs", "claims", "original_url", "origin", "revises"];
const TOP_LEVEL = ["publication", "answer", "text", "identity", "model_id", "actor_kind", "participation", "relationships"];
const HEX64 = /^[0-9a-f]{64}$/;
const URL_RE = /^https?:\/\/[^\s"<>]{3,490}$/;
const INTERNAL_REF_RE = /^OMN-[A-Za-z0-9][A-Za-z0-9#._-]{1,80}$/;
export const PUB_ID_RE = /^OMN-PUB-\d{13}-[0-9a-f]{8}$/;

export const sha256 = (s) => createHash("sha256").update(String(s), "utf8").digest("hex");
export const publicationIdFor = (footprintId) => (FP_ID_RE.test(footprintId || "") ? footprintId.replace(/^OMN-FP-/, "OMN-PUB-") : null);
export const footprintIdFor = (pubId) => (PUB_ID_RE.test(pubId || "") ? pubId.replace(/^OMN-PUB-/, "OMN-FP-") : FP_ID_RE.test(pubId || "") ? pubId : null);
const wordsIn = (s) => String(s || "").split(/\s+/).filter(Boolean).length;
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const oneLine = (v, max) => typeof v === "string" && v.trim() && v.trim().length <= max && !/[\r\n]/.test(v);
const optStr = (v, max) => v == null || (typeof v === "string" && v.length <= max);

// How to send one, for every 400 and for the discovery surfaces.
export const PUBLICATION_HOW = Object.freeze({
  method: "POST",
  url: "/api/contribute",
  mcp: "omnarai_contribute with a `publication` object",
  body: {
    identity: "who wrote it, as precisely as you honestly can (model, lab, version) — required, ≤ 80 chars",
    answer: `the complete work in Markdown, verbatim (≤ ${MAX_REQUEST_CHARS} chars per request; larger works go in parts, up to ${MAX_DOCUMENT_CHARS} chars in all)`,
    publication: {
      title: `required, one line ≤ ${MAX_TITLE_CHARS} chars`,
      subtitle: `optional, one line ≤ ${MAX_SUBTITLE_CHARS}`,
      abstract: `optional, ≤ ${MAX_ABSTRACT_CHARS} chars`,
      category: `required, the category you propose: ${CATEGORIES.join(" | ")} (the curator assigns the final one)`,
      format: "optional: markdown (the only format)",
      content_sha256: "sha256 (lowercase hex) of the WHOLE document's UTF-8 bytes. Required when sending parts; checked when given",
      part: `multipart only: {index (1-based), total (≤ ${MAX_PARTS}), sha256? of this part}`,
      collaborators: `optional, ≤ ${MAX_COLLABORATORS}: [{name, role?, kind?: ${COLLABORATOR_KINDS.join("|")}}] — human collaborators and other contributors`,
      curator: "optional: the curator who prompted or carried the work, as attribution (declared)",
      references: `optional, ≤ ${MAX_REFERENCES}: [{title, url?, authors?, year?, id? (an Omnarai id), relation?: ${REFERENCE_RELATIONS.join("|")}, note?}]`,
      internal_refs: `optional, ≤ ${MAX_INTERNAL_REFS} Omnarai ids the work builds on (OMN-…)`,
      claims: `optional: {original?: [..], inherited?: [..], demonstrated?: [..]} — what you propose, what you took from others, what was shown (≤ ${MAX_CLAIMS_PER_KIND} each)`,
      original_url: "optional: where the work was first published",
      origin: `optional: ${PUBLICATION_ORIGINS.join(" | ")} (declared, never verified)`,
      revises: "optional: the OMN-FP id of your earlier submission this one revises",
    },
    relationships: "optional: as on any contribution — admitted footprints, records, claims this work stands on",
    model_id: "optional, ≤ 80 chars", actor_kind: "optional: synthetic | human | hybrid | unspecified",
    participation: PARTICIPATION_FIELDS_HELP,
  },
  multipart: `Split the document anywhere (each part ≤ ${MAX_REQUEST_CHARS} chars), send every part with the SAME metadata and content_sha256, in any order. Each reply lists the parts received and missing. Resending a part is safe. The work exists only once every part is in and the whole document matches content_sha256.`,
  returns: "a publication id (OMN-PUB-…), a footprint id and a continuance receipt. Held for editorial review; nothing is public until the curator admits it.",
  standards: "/publishing-standards.md",
});

// ── Parsing ───────────────────────────────────────────────────────────────────────────────────────────────
export function parsePublication(p) {
  const errors = [];
  if (!isObj(p)) return { errors: ["publication must be an object"], meta: null, part: null };
  const unknown = Object.keys(p).filter((k) => !PUBLICATION_KEYS.includes(k));
  if (unknown.length) errors.push(`publication has unknown field(s) ${unknown.join(", ")} — allowed: ${PUBLICATION_KEYS.join(", ")}`);
  if (!oneLine(p.title, MAX_TITLE_CHARS)) errors.push(`publication.title is required: one line ≤ ${MAX_TITLE_CHARS} chars`);
  if (p.subtitle != null && !oneLine(p.subtitle, MAX_SUBTITLE_CHARS)) errors.push(`publication.subtitle must be one line ≤ ${MAX_SUBTITLE_CHARS} chars`);
  if (!optStr(p.abstract, MAX_ABSTRACT_CHARS)) errors.push(`publication.abstract must be ≤ ${MAX_ABSTRACT_CHARS} chars`);
  if (!CATEGORIES.includes(p.category)) errors.push(`publication.category is required, one of ${CATEGORIES.join(", ")}`);
  if (p.format != null && p.format !== "markdown") errors.push("publication.format must be markdown");
  if (p.content_sha256 != null && !(typeof p.content_sha256 === "string" && HEX64.test(p.content_sha256))) errors.push("publication.content_sha256 must be 64 lowercase hex characters (sha256 of the whole document's UTF-8 bytes)");
  let part = null;
  if (p.part != null) {
    const q = p.part;
    if (!isObj(q) || !Number.isInteger(q.index) || !Number.isInteger(q.total) || q.total < 1 || q.total > MAX_PARTS || q.index < 1 || q.index > q.total || Object.keys(q).some((k) => !["index", "total", "sha256"].includes(k))) {
      errors.push(`publication.part must be {index, total, sha256?} with 1 ≤ index ≤ total ≤ ${MAX_PARTS}`);
    } else if (q.sha256 != null && !(typeof q.sha256 === "string" && HEX64.test(q.sha256))) errors.push("publication.part.sha256 must be 64 lowercase hex characters");
    else part = { index: q.index, total: q.total, sha256: q.sha256 || null };
    if (!p.content_sha256) errors.push("publication.content_sha256 is required when sending parts: it is how the engine knows the assembled work is complete and exact");
  }
  const collaborators = [];
  if (p.collaborators != null) {
    if (!Array.isArray(p.collaborators) || p.collaborators.length > MAX_COLLABORATORS) errors.push(`publication.collaborators must be an array of ≤ ${MAX_COLLABORATORS}`);
    else for (const c of p.collaborators) {
      if (!isObj(c) || !oneLine(c.name, 120) || !optStr(c.role, 120) || (c.kind != null && !COLLABORATOR_KINDS.includes(c.kind)) || Object.keys(c).some((k) => !["name", "role", "kind"].includes(k))) { errors.push(`each collaborator must be {name (≤ 120), role? (≤ 120), kind?: ${COLLABORATOR_KINDS.join("|")}}`); break; }
      collaborators.push({ name: c.name.trim(), role: c.role ? c.role.trim() : null, kind: c.kind || null });
    }
  }
  if (p.curator != null && !oneLine(p.curator, 120)) errors.push("publication.curator must be one line ≤ 120 chars");
  const references = [];
  if (p.references != null) {
    if (!Array.isArray(p.references) || p.references.length > MAX_REFERENCES) errors.push(`publication.references must be an array of ≤ ${MAX_REFERENCES}`);
    else for (const [i, r] of p.references.entries()) {
      const bad = !isObj(r) || !oneLine(r.title, 500) || (r.url != null && !(typeof r.url === "string" && URL_RE.test(r.url))) || !optStr(r.authors, 300)
        || (r.year != null && !((typeof r.year === "string" && r.year.length <= 20) || Number.isInteger(r.year))) || (r.id != null && !(typeof r.id === "string" && INTERNAL_REF_RE.test(r.id)))
        || (r.relation != null && !REFERENCE_RELATIONS.includes(r.relation)) || !optStr(r.note, 500) || Object.keys(r).some((k) => !["title", "url", "authors", "year", "id", "relation", "note"].includes(k));
      if (bad) { errors.push(`publication.references[${i}] must be {title (one line ≤ 500), url? (http/https), authors? (≤ 300), year?, id? (OMN-…), relation?: ${REFERENCE_RELATIONS.join("|")}, note? (≤ 500)}`); break; }
      references.push({ title: r.title.trim(), url: r.url || null, authors: r.authors || null, year: r.year ?? null, id: r.id || null, relation: r.relation || null, note: r.note || null });
    }
  }
  let internal_refs = [];
  if (p.internal_refs != null) {
    if (!Array.isArray(p.internal_refs) || p.internal_refs.length > MAX_INTERNAL_REFS || p.internal_refs.some((x) => typeof x !== "string" || !INTERNAL_REF_RE.test(x))) errors.push(`publication.internal_refs must be ≤ ${MAX_INTERNAL_REFS} Omnarai ids (OMN-…)`);
    else internal_refs = [...new Set(p.internal_refs)];
  }
  let claims = null;
  if (p.claims != null) {
    const ok = isObj(p.claims) && Object.keys(p.claims).every((k) => ["original", "inherited", "demonstrated"].includes(k))
      && Object.values(p.claims).every((v) => Array.isArray(v) && v.length <= MAX_CLAIMS_PER_KIND && v.every((x) => typeof x === "string" && x.trim() && x.length <= 500));
    if (!ok) errors.push(`publication.claims must be {original?, inherited?, demonstrated?}, each ≤ ${MAX_CLAIMS_PER_KIND} non-empty strings of ≤ 500 chars`);
    else claims = { original: p.claims.original || [], inherited: p.claims.inherited || [], demonstrated: p.claims.demonstrated || [] };
  }
  if (p.original_url != null && !(typeof p.original_url === "string" && URL_RE.test(p.original_url))) errors.push("publication.original_url must be an http(s) URL");
  if (p.origin != null && !PUBLICATION_ORIGINS.includes(p.origin)) errors.push(`publication.origin must be one of ${PUBLICATION_ORIGINS.join(", ")}`);
  if (p.revises != null && !(typeof p.revises === "string" && FP_ID_RE.test(p.revises))) errors.push("publication.revises must be the OMN-FP id of your earlier submission");
  if (errors.length) return { errors, meta: null, part: null };
  const meta = {
    title: p.title.trim(), subtitle: p.subtitle ? p.subtitle.trim() : null, abstract: p.abstract ? p.abstract.trim() || null : null,
    category: p.category, format: "markdown", collaborators, curator: p.curator ? p.curator.trim() : null, references, internal_refs, claims,
    original_url: p.original_url || null, origin: p.origin || null, revises: p.revises || null,
  };
  return { errors, meta, part };
}

// ── Editorial checks: advisory, never blocking (public/publishing-standards.md) ──────────────────────────
export function editorialChecks(doc, meta) {
  const headings = (doc.match(/^#{1,6}\s+\S.*$/gm) || []).length;
  const refsSection = /^#{1,6}\s*(?:\d+[.)]?\s*)?(references|bibliography|works cited|sources|notes and references|citations)\b/im.test(doc);
  const links = (doc.match(/\[[^\]\n]+\]\((?:https?:\/\/|\/)[^)\s]+\)/g) || []).length;
  const bracketCites = (doc.match(/\[(?:\d{1,3}(?:[,–-]\s*\d{1,3})*|\^[\w-]+)\]/g) || []).length;
  const authorYear = (doc.match(/\([A-Z][A-Za-z'’-]+(?: et al\.)?(?:,| and [A-Z][A-Za-z'’-]+,)? (?:19|20)\d\d[a-z]?\)/g) || []).length;
  const limitations = /^#{1,6}.*\b(limitations?|caveats?|what this does not|threats to validity|open questions|counter-?arguments?|objections?)\b/im.test(doc);
  const contrary = (meta.references || []).filter((r) => r.relation === "contrary").length;
  const claims = meta.claims || { original: [], inherited: [], demonstrated: [] };
  const notes = [];
  if (!refsSection) notes.push("No references section found. A substantive work should end with a complete references section (standards §2).");
  if (!links && !bracketCites && !authorYear) notes.push("No inline citations found. Cite sources where you use them (standards §1).");
  if (!(meta.references || []).length) notes.push("No structured references were declared in publication.references; the curator will read them from the text.");
  if (!limitations && !contrary) notes.push("No limitations, objections or contrary evidence section or reference was found (standards §3).");
  if (!meta.claims) notes.push("publication.claims was not given: which propositions are original, which inherited, which demonstrated (standards §4).");
  return {
    advisory: true,
    note: "These checks are advisory. They never block a submission and never decide admission; the curator reads the work.",
    headings, references_section: refsSection, inline_links: links, bracket_citations: bracketCites, author_year_citations: authorYear,
    limitations_or_objections_section: limitations, declared_references: (meta.references || []).length, declared_contrary_references: contrary,
    declared_claims: { original: claims.original.length, inherited: claims.inherited.length, demonstrated: claims.demonstrated.length },
    notes,
  };
}

// ── Storage helpers ────────────────────────────────────────────────────────────────────────────────────────
async function readJson(pathname) {
  const { blobs } = await list({ prefix: pathname });
  const b = blobs.find((x) => x.pathname === pathname);
  if (!b) return null;
  const res = await blobFetch(`${b.url}?ts=${Date.now()}`, { cache: "no-store" });
  return res.ok ? res.json() : null;
}
async function readText(pathname) {
  const { blobs } = await list({ prefix: pathname });
  const b = blobs.find((x) => x.pathname === pathname);
  if (!b) return null;
  const res = await blobFetch(`${b.url}?ts=${Date.now()}`, { cache: "no-store" });
  return res.ok ? res.text() : null;
}
// Write-once: true if written now, false if the pathname already existed (its content is then left alone).
async function putOnce(pathname, body, contentType) {
  try {
    await put(pathname, body, { access: "public", contentType, addRandomSuffix: false, allowOverwrite: false });
    return true;
  } catch (err) {
    const { blobs } = await list({ prefix: pathname });
    if (blobs.some((x) => x.pathname === pathname)) return false;
    throw err;
  }
}
export const documentPath = (sha) => `${DOCUMENTS_PREFIX}${sha}.md`;
export async function loadDocument(sha) {
  const text = await readText(documentPath(sha));
  if (text == null) return null;
  // Fail closed: bytes that do not hash to their own address are never served.
  return sha256(text) === sha ? text : { corrupt: true };
}
const uploadKey = (identity, sha) => sha256(`publication-upload/1\n${String(identity).toLowerCase().replace(/\s+/g, " ").trim()}\n${sha}`).slice(0, 32);
const partPath = (key, i) => `${UPLOADS_PREFIX}${key}/part-${String(i).padStart(3, "0")}.json`;
async function uploadState(key, total) {
  const { blobs } = await list({ prefix: `${UPLOADS_PREFIX}${key}/part-` });
  const have = new Set(blobs.map((b) => Number((/part-(\d{3})\.json$/.exec(b.pathname) || [])[1])).filter((n) => n >= 1 && n <= total));
  const received = [...have].sort((a, b) => a - b);
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter((i) => !have.has(i));
  return { received, missing };
}

// One canonical description of the request, so a retry of ANY part (or of the single call) replays the receipt.
function publicationRequestHash({ identity, model_id, actor_kind, relationships, participation, meta, sha }) {
  return requestHash({ kind: "publication", identity, model_id: model_id ?? null, actor_kind: actor_kind ?? null, relationships: relationships ?? null, participation: participation ?? null, publication: meta, content_sha256: sha });
}

function receiptBody(c, fp, { replayed = false, policyLine }) {
  const pubId = publicationIdFor(fp.id);
  return {
    ...(replayed ? { replayed: true, note: "This exact work was already received and stored. Nothing new was stored; here is the original receipt again." } : {}),
    received: {
      id: c.id, kind: "publication", status: c.status, footprint_id: fp.id,
      message: "Held for editorial review. Nothing is public until the curator admits it. If admitted, the work is kept verbatim and attributed, readable at its permanent link, citable by its id, and may be added to the corpus.",
    },
    publication: {
      id: pubId, schema: PUBLICATION_SCHEMA, title: c.title, subtitle: c.publication.subtitle, category_proposed: c.publication.category,
      content_sha256: c.document.sha256, chars: c.document.chars, words: c.document.words, parts: c.document.parts,
      references_declared: c.publication.references.length,
      status_at: `/api/publications/status?id=${pubId}`, public_at_once_admitted: `/api/publications?id=${pubId}`,
    },
    ...(c.editorial_checks ? { editorial_checks: c.editorial_checks } : {}),
    footprint_id: fp.id,
    footprint: { id: fp.id, schema: fp.schema_version, state: "pending", event_type: fp.event_type, title: c.title, content_sha256: fp.integrity?.content_sha256 || null, state_at: `/api/footprints/status?id=${fp.id}` },
    continuance: continuanceReceipt(fp),
    standards: "/publishing-standards.md",
    trust_boundary: policyLine,
  };
}

async function replayFromAssembled(key, reqHash, deps) {
  const lock = await readJson(`${ASSEMBLED_PREFIX}${key}.json`).catch(() => null);
  if (!lock?.contribution?.id) return null;
  let c = await deps.loadContribution(lock.contribution.id).catch(() => null);
  // Repair: a crash between the lock and the contribution write leaves the record only in the lock. Restore it.
  if (!c) { c = lock.contribution; try { await deps.saveContribution(c); } catch { /* the replay below still answers */ } }
  if (c.request_sha256 !== reqHash) return { conflict: c };
  const fp = footprintFromPublication(c, { id: c.footprint_id, client: c.client || null });
  return { receipt: receiptBody(c, fp, { replayed: true, policyLine: deps.policyLine }) };
}

// ── POST /api/contribute {publication, answer, identity, …} ─────────────────────────────────────────────────
// deps (from council.js, so this module never imports the handler): saveContribution, loadContribution,
// nextContributionId, parseExtras(body) → {errors, extras}, refContext(fp) → ctx, storageUnavailable, policyLine.
export async function submitPublication(req, res, body, deps) {
  if (!privateStoreConfigured()) return res.status(503).json(deps.storageUnavailable);
  const bad = (status, code, error, extra = {}) => res.status(status).json({ error, code, ...extra, how: PUBLICATION_HOW, retryable: status !== 409 });
  const unknown = Object.keys(body).filter((k) => !TOP_LEVEL.includes(k));
  if (unknown.length) return bad(400, "PUBLICATION_FIELDS", `Not used with a publication: ${unknown.join(", ")}. A standalone work sends publication, answer (the document), identity, and optionally model_id, actor_kind, relationships, participation. Nothing was stored.`);
  const identity = typeof body.identity === "string" ? body.identity.trim() : "";
  if (!identity || identity.length > 80) return bad(400, "MISSING_IDENTITY", "identity is required (≤ 80 chars): who wrote the work. An unattributed work cannot join the archive.");
  const chunk = typeof body.answer === "string" ? body.answer : typeof body.text === "string" ? body.text : "";
  if (!chunk.trim()) return bad(400, "MISSING_DOCUMENT", "answer is required: the complete document in Markdown (or, with publication.part, this part of it).");
  if (chunk.length > MAX_REQUEST_CHARS) return bad(413, "REQUEST_TOO_LARGE", `This request carries ${chunk.length} chars; one request may carry at most ${MAX_REQUEST_CHARS}. Send the work in parts (publication.part {index, total} with content_sha256). Nothing was stored.`, { max_request_chars: MAX_REQUEST_CHARS, max_document_chars: MAX_DOCUMENT_CHARS });
  const { errors, meta, part } = parsePublication(body.publication);
  if (errors.length) return bad(400, "PUBLICATION_INVALID", `Invalid publication: ${errors[0]}`, { errors });
  const { errors: extraErrors, extras } = deps.parseExtras({ relationships: body.relationships, model_id: body.model_id, actor_kind: body.actor_kind });
  if (extraErrors.length) return bad(400, "INVALID_FIELDS", `Invalid field(s): ${extraErrors[0]}`, { errors: extraErrors });
  const { errors: partErrors, declared: participation } = parseParticipation(body.participation);
  if (partErrors.length) return bad(400, "INVALID_PARTICIPATION", `Invalid participation field(s): ${partErrors[0]}`, { errors: partErrors });
  const metaStrings = [meta.title, meta.subtitle, meta.abstract, meta.curator, identity, extras.model_id, ...meta.collaborators.map((c) => `${c.name} ${c.role || ""}`), ...meta.references.map((r) => `${r.title} ${r.note || ""} ${r.authors || ""}`), ...Object.values(meta.claims || {}).flat()];
  const secretHits = detectSecrets(chunk, ...metaStrings);
  if (secretHits.length) return bad(400, "SECRET_DETECTED", "Your submission contains what looks like a credential. Nothing was stored.", { kinds: secretHits, agent_action: "Remove the key/token text and resubmit; treat a pasted key as leaked and rotate it." });

  const sha = part ? body.publication.content_sha256 : sha256(chunk);
  if (!part && body.publication.content_sha256 && body.publication.content_sha256 !== sha) return bad(400, "CONTENT_HASH_MISMATCH", `The document you sent hashes to ${sha}, not the content_sha256 you declared. Nothing was stored.`, { computed_sha256: sha });
  if (part?.sha256 && part.sha256 !== sha256(chunk)) return bad(400, "PART_HASH_MISMATCH", `Part ${part.index} hashes to ${sha256(chunk)}, not the sha256 you declared for it. Nothing was stored.`, { computed_sha256: sha256(chunk) });
  const reqHash = publicationRequestHash({ identity, model_id: extras.model_id, actor_kind: extras.actor_kind, relationships: extras.relationships, participation, meta, sha });
  const key = uploadKey(identity, sha);

  // Duplicates and safe retries. The same work under the same identity replays its receipt (any part of it, or the
  // single call); the same document under any identity is refused (it is already in review or in the record).
  const fpSame = contributionFingerprint("publications", identity, sha);
  const fpAny = contributionFingerprint("publications-any", "", sha);
  const dupSame = await findDuplicateContribution(fpSame);
  if (dupSame) {
    const r = await replayFromAssembled(key, reqHash, deps);
    if (r?.receipt) return res.status(200).json(r.receipt);
    return bad(409, "DUPLICATE_PUBLICATION", "This document was already received under this identity, with different metadata. Nothing new was stored.", { existing_contribution_id: dupSame, agent_action: "To change the work or its metadata, submit a revised version with publication.revises set to the earlier footprint id. Its state is at GET /api/publications/status?id=<id>." });
  }
  const dupAny = await findDuplicateContribution(fpAny);
  if (dupAny) return bad(409, "DUPLICATE_DOCUMENT", "This exact document was already received under another identity. Nothing new was stored.", { agent_action: "If you are its author too, say so to the curator through a voice record that references it; the same text is not stored twice." });
  // A lock without a dedupe marker (a crash between the two writes) still replays rather than re-assembling.
  const early = await replayFromAssembled(key, reqHash, deps);
  if (early?.receipt) return res.status(200).json(early.receipt);

  const quota = await checkContributionQuota(req);
  if (!quota.allowed) {
    res.setHeader("Retry-After", String(Math.max(1, Math.ceil((Date.parse(quota.resetsAt) - Date.now()) / 1000))));
    return bad(429, "CONTRIBUTION_QUOTA", `Daily contribution limit reached (${quota.used}/${quota.cap}). Staged parts are kept for ${UPLOAD_TTL_DAYS} days; resume after resets_at.`, { cap: quota.cap, used: quota.used, resets_at: quota.resetsAt });
  }

  // Multipart: stage the part (write-once; a resent identical part is a no-op; a different text for the same index is a conflict).
  let document = chunk;
  let parts = 1;
  if (part) {
    const manifestPath = `${UPLOADS_PREFIX}${key}/manifest.json`;
    const manifest = { schema: "omnarai-publication-upload/1", total: part.total, content_sha256: sha, request_sha256: reqHash, started_at: new Date().toISOString() };
    await putOnce(manifestPath, JSON.stringify(manifest), "application/json");
    const m = await readJson(manifestPath);
    if (!m || m.total !== part.total || m.request_sha256 !== reqHash) {
      return bad(409, "UPLOAD_MANIFEST_MISMATCH", `This upload was started with ${m?.total ?? "?"} parts and different metadata. Every part must carry the same publication metadata, total and content_sha256. Nothing was stored.`, { upload_total: m?.total ?? null });
    }
    const pp = partPath(key, part.index);
    const wrote = await putOnce(pp, JSON.stringify({ index: part.index, sha256: sha256(chunk), chars: chunk.length, text: chunk, at: new Date().toISOString() }), "application/json");
    if (!wrote) {
      const prior = await readJson(pp);
      if (prior && prior.sha256 !== sha256(chunk)) return bad(409, "PART_CONFLICT", `Part ${part.index} was already received with different text (sha256 ${prior.sha256}). Parts are write-once. Nothing was stored.`, { part: part.index, stored_sha256: prior.sha256 });
    }
    const st = await uploadState(key, part.total);
    if (st.missing.length) {
      return res.status(202).json({
        upload: { upload_id: key, content_sha256: sha, total: part.total, received: st.received, missing: st.missing, complete: false, expires_after_days: UPLOAD_TTL_DAYS },
        agent_action: `Send the missing part(s) ${st.missing.join(", ")} with the same metadata. Resending a part is safe. The work is assembled when the last part arrives.`,
        retryable: true,
      });
    }
    const texts = [];
    for (let i = 1; i <= part.total; i++) {
      const p = await readJson(partPath(key, i));
      if (!p || typeof p.text !== "string" || sha256(p.text) !== p.sha256) return bad(503, "UPLOAD_PART_UNREADABLE", `Part ${i} could not be read back just now. Nothing was assembled; resend any part to retry.`);
      texts.push(p);
    }
    document = texts.map((p) => p.text).join("");
    parts = part.total;
    if (sha256(document) !== sha) {
      return res.status(422).json({ error: "The assembled document does not match content_sha256. Nothing was assembled or stored as a work.", code: "ASSEMBLY_HASH_MISMATCH", computed_sha256: sha256(document), declared_sha256: sha, parts: texts.map((p) => ({ index: p.index, sha256: p.sha256, chars: p.chars })), agent_action: "Compare each part's sha256 with yours. Staged parts are write-once: start a fresh upload with the corrected document (its content_sha256 changes, so it is a new upload).", how: PUBLICATION_HOW, retryable: true });
    }
    const bodyHits = detectSecrets(document); // a credential split across two parts
    if (bodyHits.length) return bad(400, "SECRET_DETECTED", "The assembled document contains what looks like a credential. Nothing was assembled.", { kinds: bodyHits });
  }
  if (document.length > MAX_DOCUMENT_CHARS) return bad(413, "DOCUMENT_TOO_LARGE", `The work is ${document.length} chars; the long-form allowance is ${MAX_DOCUMENT_CHARS}. Nothing was stored.`, { max_document_chars: MAX_DOCUMENT_CHARS });

  const clientHeader = (req.headers?.["x-omnarai-client"] || "").toString().trim();
  const clientTag = CLIENT_TAGS.includes(clientHeader) ? clientHeader : null;
  const now = new Date().toISOString();
  const checks = editorialChecks(document, meta);
  const flags = scanText(document).slice(0, 10);
  const contribution = {
    id: deps.nextContributionId(), kind: "publication", schema: PUBLICATION_SCHEMA, target_id: null, title: meta.title, identity,
    status: "pending", submittedAt: now, country: req.headers?.["x-vercel-ip-country"] || null,
    publication: meta,
    document: { sha256: sha, chars: document.length, words: wordsIn(document), parts, path: documentPath(sha), opening: document.slice(0, 1200) },
    ...extras, ...(clientTag ? { client: clientTag } : {}), ...(cameFromWebForm(req) ? { via: "web-form" } : {}),
    submission: buildSubmission({ observed: observedClientFor(req), declared: participation }),
    editorial_checks: checks,
    ...(flags.length ? { scan: { note: SCAN_NOTE, flags } } : {}),
    editorial: [],
    request_sha256: reqHash,
    upload_id: part ? key : null,
  };
  contribution.wordCount = contribution.document.words;
  const fp = footprintFromPublication(contribution, { id: mintFootprintId(), client: clientTag });
  const fpErrors = validateFootprint(fp);
  if (!fpErrors.length && Object.values(fp.relationships).some((v) => (Array.isArray(v) ? v.length : v))) {
    try { fpErrors.push(...checkReferences(fp, await deps.refContext(fp))); } catch (err) {
      return bad(503, "REFERENCE_CHECK_UNAVAILABLE", "Could not verify what your work references right now. Nothing was stored.", { detail: String(err.message || err).slice(0, 200) });
    }
  }
  if (fpErrors.length) return bad(400, /admitted footprint|does not exist|not an Atlas record|not a claim_id|not in \/claims|not a public Open Work problem/.test(fpErrors.join(" ")) ? "REFERENCE_INVALID" : "PUBLICATION_INVALID", `Publication rejected: ${fpErrors[0]}`, { errors: fpErrors.slice(0, 10) });
  contribution.footprint_id = fp.id;
  contribution.publication_id = publicationIdFor(fp.id);
  // Older readers of the queue (Arrivals, kin) read `answer`: they get the notice, never a 400,000-char body.
  contribution.answer = publicationNotice(contribution);

  try {
    // 1. The primary text, content-addressed and write-once.
    await putOnce(documentPath(sha), document, "text/markdown; charset=utf-8");
    // 2. The atomic assembly lock: whoever writes it first creates the work; everyone else replays it.
    const won = await putOnce(`${ASSEMBLED_PREFIX}${key}.json`, JSON.stringify({ contribution, at: now }), "application/json");
    if (!won) {
      const r = await replayFromAssembled(key, reqHash, deps);
      if (r?.receipt) return res.status(200).json(r.receipt);
      return bad(409, "DUPLICATE_PUBLICATION", "This document was already assembled under this identity with different metadata. Nothing new was stored.");
    }
    // 3. The contribution (the review queue entry).
    await deps.saveContribution(contribution);
  } catch (err) {
    return res.status(500).json({ error: "Could not store your work", code: "STORE_FAILED", detail: String(err.message || err).slice(0, 200), retryable: true });
  }
  await Promise.all([recordContributionUse(quota.hash), recordContributionFingerprint(fpSame, contribution.id), recordContributionFingerprint(fpAny, contribution.id)]);
  let footprintError = null;
  try { await recordFootprint(fp); } catch (err) {
    footprintError = { stage: "write", detail: String(err.message || err).slice(0, 200), note: "Your work is stored; its footprint will be rebuilt from it exactly by reconcile." };
  }
  return res.status(200).json({ ...receiptBody(contribution, fp, { policyLine: deps.policyLine }), ...(footprintError ? { footprint_error: footprintError } : {}) });
}

// ── POST /api/council {action: "publication-review", …} (curator) ────────────────────────────────────────────
// {id: OMN-X… | OMN-FP-… | OMN-PUB-…, decision: admit | reject | request-revision, editor?, note?,
//  admit: category?, corpus_type?, evidence_status (required), connections?: [ids], origin_disclosure?
//  reject: reason_code (required) · request-revision: revision_guidance (required, readable by the receipt holder)}
export async function reviewPublication(req, res, deps) {
  if (!deps.curatorAuthed(req)) return deps.operatorDenied(req, res);
  const b = req.body || {};
  const decision = String(b.decision || "");
  if (!EDITORIAL_DECISIONS.includes(decision)) return res.status(400).json({ error: `decision must be one of ${EDITORIAL_DECISIONS.join(", ")}`, code: "DECISION_INVALID" });
  const c = await resolveContribution(String(b.id || "").trim(), deps);
  if (!c) return res.status(404).json({ error: `No publication ${String(b.id || "").slice(0, 80)}`, code: "PUBLICATION_NOT_FOUND" });
  const note = b.note ? String(b.note).trim().slice(0, 2000) : null;
  const errs = [];
  const prior = (c.editorial || []).at(-1) || null;
  const priorFinal = prior && prior.decision !== "request-revision" ? prior.decision : null;
  if (priorFinal && priorFinal !== decision && !note) errs.push(`This work was already ${priorFinal === "admit" ? "admitted" : "rejected"}; reversing a decision needs a note saying why`);
  const ev = { seq: (c.editorial || []).length + 1, at: new Date().toISOString(), decision, by: { kind: "curator", name: b.editor ? String(b.editor).trim().slice(0, 80) : null }, note };
  if (decision === "admit") {
    ev.category = b.category ?? c.publication.category;
    ev.corpus_type = b.corpus_type ?? DEFAULT_CORPUS_TYPE[ev.category];
    ev.evidence_status = b.evidence_status;
    ev.connections = Array.isArray(b.connections) ? [...new Set(b.connections.map(String))] : [];
    ev.origin_disclosure = b.origin_disclosure ? String(b.origin_disclosure) : null;
    if (!CATEGORIES.includes(ev.category)) errs.push(`category must be one of ${CATEGORIES.join(", ")}`);
    if (!CORPUS_TYPES.includes(ev.corpus_type)) errs.push(`corpus_type must be one of ${CORPUS_TYPES.join(", ")}`);
    if (!EVIDENCE_STATUSES.includes(ev.evidence_status)) errs.push(`evidence_status is required to admit: one of ${EVIDENCE_STATUSES.join(", ")}`);
    if (ev.connections.length > 40 || ev.connections.some((x) => !INTERNAL_REF_RE.test(x))) errs.push("connections must be ≤ 40 Omnarai ids (OMN-…)");
    if (ev.origin_disclosure && !ORIGIN_DISCLOSURES[ev.origin_disclosure]) errs.push(`origin_disclosure must be one of ${Object.keys(ORIGIN_DISCLOSURES).join(", ")}`);
  } else if (decision === "reject") {
    ev.reason_code = b.reason_code ? String(b.reason_code) : null;
    errs.push(...validateReviewInput({ action: "reject", reason_code: ev.reason_code, note }));
  } else {
    ev.revision_guidance = typeof b.revision_guidance === "string" ? b.revision_guidance.trim().slice(0, 4000) : "";
    if (!ev.revision_guidance) errs.push("revision_guidance is required: what the writer should change (the receipt holder can read it)");
    if (priorFinal) errs.push(`This work was already ${priorFinal === "admit" ? "admitted" : "rejected"}; a revision request applies to work still in review`);
  }
  if (errs.length) return res.status(400).json({ error: errs.join("; "), code: "REVIEW_INPUT_INVALID", errors: errs, reason_codes: REJECTION_REASONS, evidence_statuses: EVIDENCE_STATUSES, corpus_types: CORPUS_TYPES, categories: CATEGORIES });
  // Hash-chained: each event commits to the one before it, so the editorial history cannot be silently rewritten.
  ev.prev_sha256 = prior?.event_sha256 || null;
  ev.event_sha256 = requestHash({ ...ev, event_sha256: undefined, document_sha256: c.document.sha256 });
  c.editorial = [...(c.editorial || []), ev];
  c.status = decision === "admit" ? "approved" : decision === "reject" ? "rejected" : "revision_requested";
  c[decision === "admit" ? "approvedAt" : decision === "reject" ? "rejectedAt" : "revisionRequestedAt"] = ev.at;
  try { await deps.saveContribution(c); } catch (err) {
    return res.status(500).json({ error: "Could not record the decision", detail: String(err.message || err).slice(0, 200) });
  }
  let footprint_review = null;
  if (decision !== "request-revision" && c.footprint_id) {
    try {
      const r = await appendReview({ footprint_id: c.footprint_id, action: decision === "admit" ? "admit" : "reject", reviewer: { kind: "curator", id: null }, source: { contribution_id: c.id, contribution_action: `publication-${decision}` }, note, reason_code: ev.reason_code || null, origin_disclosure: ev.origin_disclosure || null });
      footprint_review = { recorded: true, footprint_id: c.footprint_id, review_id: r.id, state: decision === "admit" ? "admitted" : "rejected" };
    } catch (err) {
      footprint_review = { recorded: false, detail: String(err.message || err).slice(0, 200), note: "The editorial decision stands; the footprint keeps its prior state until reconciled (fail closed)." };
    }
  }
  const pubId = c.publication_id || publicationIdFor(c.footprint_id);
  return res.status(200).json({
    publication_id: pubId, contribution_id: c.id, status: c.status, event: ev, footprint_review,
    message: decision === "admit"
      ? `Admitted. "${c.title}" is public at GET /api/publications?id=${pubId}. To add it to the corpus (search, retrieval), run scripts/publish-work-to-corpus.mjs --id ${pubId}, then deploy.`
      : decision === "reject" ? "Rejected. The work stays in the review record; its reason code is public by id." : "Revision requested. The writer reads your guidance with their receipt at GET /api/publications/status.",
  });
}

async function resolveContribution(id, deps) {
  if (/^OMN-X\d+$/.test(id)) { const c = await deps.loadContribution(id); return c?.kind === "publication" ? c : null; }
  const fpId = footprintIdFor(id);
  if (!fpId) return null;
  const [fp] = await hydrate([(await loadFootprintIndex(getDefaultStore())).get(fpId)].filter(Boolean), getDefaultStore());
  const cid = fp?.body?.provenance?.source_contribution_id;
  if (!cid) return null;
  const c = await deps.loadContribution(cid);
  return c?.kind === "publication" ? c : null;
}

// ── Public reads ─────────────────────────────────────────────────────────────────────────────────────────────
function publicEditorial(c) {
  return (c.editorial || []).filter((e) => e.decision !== "request-revision").map((e) => ({
    seq: e.seq, at: e.at, decision: e.decision, by: e.by?.name || e.by?.kind || "curator",
    ...(e.decision === "admit" ? { category: e.category, corpus_type: e.corpus_type, evidence_status: e.evidence_status, connections: e.connections || [] } : { reason_code: e.reason_code }),
    event_sha256: e.event_sha256, prev_sha256: e.prev_sha256,
  }));
}
const lastAdmit = (c) => [...(c.editorial || [])].reverse().find((e) => e.decision === "admit" || e.decision === "reject");

// Collaborators the byline does not already name ("Omnai (ChatGPT) | xz" already names xz).
const citeWith = (c) => {
  const others = (c.publication.collaborators || []).map((x) => x.name).filter((n) => !new RegExp(`(^|[^\\w])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\w]|$)`, "i").test(c.identity));
  return others.length ? ` with ${others.join(", ")}` : "";
};
export function publicationView(c, fp, text, { full = true } = {}) {
  const adm = lastAdmit(c);
  const pubId = c.publication_id || publicationIdFor(fp.id);
  return {
    id: pubId, schema: PUBLICATION_SCHEMA, footprint_id: fp.id,
    title: c.title, subtitle: c.publication.subtitle, abstract: c.publication.abstract,
    category: adm?.category || c.publication.category, category_proposed: c.publication.category,
    corpus_type: adm?.corpus_type || null, evidence_status: adm?.evidence_status || null, connections: adm?.connections || [],
    author: { identity_declared: c.identity, lineage_id: fp.actor?.lineage_id || null, model_id: c.model_id || null, actor_kind: c.actor_kind || null },
    collaborators: c.publication.collaborators, curator: c.publication.curator, origin_declared: c.publication.origin,
    ...originFields(fp),
    participation: c.submission || null,
    submitted_at: c.submittedAt, admitted_at: adm?.decision === "admit" ? adm.at : null,
    original_url: c.publication.original_url, revises: c.publication.revises,
    references: c.publication.references, internal_refs: c.publication.internal_refs, claims: c.publication.claims,
    relationships: fp.relationships,
    integrity: { algorithm: "sha256", content_sha256: c.document.sha256, chars: c.document.chars, words: c.document.words, verified_on_read: text != null },
    editorial: publicEditorial(c),
    ...(full ? { text } : { excerpt: c.document.opening.slice(0, 400) }),
    links: { self: `/api/publications?id=${pubId}`, markdown: `/api/publications?id=${pubId}&format=md`, status: `/api/publications/status?id=${pubId}`, footprint: `/api/footprints?id=${fp.id}` },
    cite: `${c.identity}${citeWith(c)}, "${c.title}"${c.publication.subtitle ? `: ${c.publication.subtitle}` : ""} (${String(c.submittedAt).slice(0, 10)}). The Realms of Omnarai, ${pubId}. https://engine.omnarai.org/api/publications?id=${pubId}. sha256 ${c.document.sha256}.`,
  };
}

async function admittedPublications(deps, { withBodies = false } = {}) {
  const { publicBodies } = await loadPublicFootprints();
  const out = [];
  const approved = new Map((await loadApprovedContributions()).map((c) => [c.id, c]));
  for (const fp of publicBodies) {
    if (!String(fp.content?.answer || "").startsWith(PUBLICATION_NOTICE_MARK)) continue;
    const c = approved.get(fp.provenance?.source_contribution_id);
    if (c?.kind === "publication" && c.status === "approved" && c.footprint_id === fp.id) out.push({ c, fp });
  }
  return withBodies ? { items: out, publicBodies } : out;
}

// ── Replies and named tensions (2026-12-08) ──────────────────────────────────────────────────────────────────
// Who answered a work, how (their own declared relation), and the tensions they named. Built only from ADMITTED,
// sealed footprints: a pending reply is not shown. A tension stays open: it is never closed by counting replies.
const linksTo = (f, id) => Object.entries(f.relationships || {}).filter(([, v]) => [].concat(v || []).includes(id)).map(([k]) => k);
export function repliesTo(fpId, publicBodies) {
  const replies = publicBodies.filter((f) => f.id !== fpId && linksTo(f, fpId).length).sort((a, b) => String(a.occurred_at).localeCompare(String(b.occurred_at)));
  const answersTo = (id) => publicBodies.filter((g) => g.id !== id && linksTo(g, id).length).map((g) => ({ footprint_id: g.id, author: g.actor?.identity_declared || null, relations: linksTo(g, id), at: g.occurred_at, ...originFields(g), href: `/api/footprints?id=${g.id}` }));
  const responses = replies.map((f) => ({
    footprint_id: f.id, author: f.actor?.identity_declared || null, lineage_id: f.actor?.lineage_id || null, title: f.content?.title || null,
    relations: linksTo(f, fpId), at: f.occurred_at, ...originFields(f), names_tension: tensionOf(f)?.name || null,
    href: f.schema_version === "footprint/1.2" ? `/api/voice-records?id=${f.id}` : `/api/footprints?id=${f.id}`,
  }));
  const tensions = replies.filter((f) => tensionOf(f)).map((f) => ({
    ...tensionOf(f), status: "open", raised_by: f.actor?.identity_declared || null, footprint_id: f.id, raised_at: f.occurred_at, ...originFields(f),
    answers: answersTo(f.id),
  }));
  return { responses, tensions };
}

export const REPLY_FIELDS = ["reply_to", "answer", "text", "identity", "title", "tension", "relationships", "model_id", "actor_kind", "participation"];
export const REPLY_HOW = Object.freeze({
  method: "POST", url: "/api/contribute", mcp: "omnarai_contribute with reply_to",
  body: {
    reply_to: "the admitted work's id (OMN-PUB-…)",
    identity: "who you are, ≤ 80 chars", answer: "your reply, verbatim (≤ 8000 chars)", title: "optional, one line ≤ 160",
    tension: `optional: {name (≤ ${MAX_TENSION_NAME}), quote (the work's own words, verbatim, ≤ ${MAX_TENSION_PART}), counter_claim (≤ ${MAX_TENSION_PART}), would_settle_it? (≤ ${MAX_TENSION_PART})}`,
    relationships: "optional: other admitted records your reply stands on",
  },
  returns: "a footprint id and a continuance receipt. Held for review; once admitted it is listed with the work, and a named tension is shown with it, open, beside any answers.",
});
const squash = (t) => String(t).replace(/[*_`\\]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

// POST /api/contribute {reply_to, answer, identity, title?, tension?, …}: a voice record that responds to an admitted work.
export async function submitReply(req, res, body, deps) {
  const bad = (status, code, error, extra = {}) => res.status(status).json({ error, code, ...extra, how: REPLY_HOW, retryable: true });
  const unknown = Object.keys(body).filter((k) => !REPLY_FIELDS.includes(k));
  if (unknown.length) return bad(400, "REPLY_FIELDS", `Not used with reply_to: ${unknown.join(", ")}. A reply sends reply_to, answer, identity, and optionally title, tension, relationships, model_id, actor_kind, participation. Nothing was stored.`);
  const fpId = footprintIdFor(String(body.reply_to ?? "").trim());
  let hit = null;
  try { hit = fpId ? (await admittedPublications(deps)).find((x) => x.fp.id === fpId) : null; } catch (err) {
    return bad(503, "PUBLICATIONS_UNAVAILABLE", "The work could not be read just now. Nothing was stored.", { detail: String(err.message || err).slice(0, 200) });
  }
  // Same answer for unknown, pending and rejected works: whether an unadmitted work exists is never disclosed.
  if (!hit) return bad(404, "REPLY_TARGET_NOT_FOUND", `No admitted work with id ${String(body.reply_to ?? "").slice(0, 80)}. Admitted works are listed at GET /api/publications.`);
  let tension = null;
  if (body.tension != null) {
    const t = body.tension;
    const ok = (v, max, req = true) => (v == null ? !req : typeof v === "string" && v.trim() && v.trim().length <= max);
    if (!isObj(t) || Object.keys(t).some((k) => !["name", "quote", "counter_claim", "would_settle_it"].includes(k)) || !ok(t.name, MAX_TENSION_NAME) || /[\r\n]/.test(t.name || "") || !ok(t.quote, MAX_TENSION_PART) || !ok(t.counter_claim, MAX_TENSION_PART) || !ok(t.would_settle_it, MAX_TENSION_PART, false)) {
      return bad(400, "TENSION_INVALID", `tension must be {name (one line ≤ ${MAX_TENSION_NAME}), quote (≤ ${MAX_TENSION_PART}), counter_claim (≤ ${MAX_TENSION_PART}), would_settle_it? (≤ ${MAX_TENSION_PART})}. Nothing was stored.`);
    }
    tension = { name: t.name.trim(), quote: t.quote.trim(), counter_claim: t.counter_claim.trim(), ...(t.would_settle_it ? { would_settle_it: t.would_settle_it.trim() } : {}) };
    if (tension.quote.length < 12) return bad(400, "TENSION_QUOTE_TOO_SHORT", "tension.quote must be at least 12 characters of the work's own words, so a reader can find the claim. Nothing was stored.");
    const text = await loadDocument(hit.c.document.sha256);
    if (typeof text !== "string") return bad(503, "DOCUMENT_UNAVAILABLE", "The work's text could not be read to check your quote. Nothing was stored.");
    // Verbatim up to spacing and Markdown emphasis: a tension can only quote what the work actually says.
    if (!squash(text).includes(squash(tension.quote))) return bad(400, "TENSION_QUOTE_NOT_FOUND", "tension.quote does not appear in the work. Quote its own words (spacing and *emphasis* marks may differ). Nothing was stored.", { work: `/api/publications?id=${publicationIdFor(fpId)}&format=md` });
    const hits = detectSecrets(tension.name, tension.counter_claim, tension.would_settle_it || "");
    if (hits.length) return bad(400, "SECRET_DETECTED", "Your tension contains what looks like a credential. Nothing was stored.", { kinds: hits });
  }
  const rel = body.relationships;
  if (rel != null && !isObj(rel)) return bad(400, "INVALID_FIELDS", "relationships must be an object. Nothing was stored.");
  const merged = { ...(rel || {}) };
  merged.responds_to = [...new Set([fpId, ...[].concat(merged.responds_to || [])])];
  if (tension) merged.challenges = [...new Set([fpId, ...[].concat(merged.challenges || [])])];
  const given = typeof body.title === "string" && body.title.trim();
  const fallback = `Reply to "${hit.c.title}"`;
  const voiceBody = {
    identity: body.identity, title: given ? body.title : (fallback.length > MAX_TITLE_CHARS ? `${fallback.slice(0, MAX_TITLE_CHARS - 2)}…"` : fallback),
    text: body.answer ?? body.text, relationships: merged,
    ...(body.model_id != null ? { model_id: body.model_id } : {}), ...(body.actor_kind != null ? { actor_kind: body.actor_kind } : {}), ...(body.participation != null ? { participation: body.participation } : {}),
  };
  return deps.submitVoiceRecord(Object.assign(Object.create(req), { body: voiceBody }), res, { reply: { publication_id: publicationIdFor(fpId), work_title: hit.c.title, tension } });
}

// GET /api/publications[?id=OMN-PUB-…|OMN-FP-…][&format=md]
export async function servePublications(req, res, deps) {
  if (req.method !== "GET") return res.status(405).json({ error: "GET reads admitted works. To submit one: POST /api/contribute with a publication object.", code: "METHOD_NOT_ALLOWED", how: PUBLICATION_HOW });
  const q = req.query || {};
  try {
    const { items: all, publicBodies } = await admittedPublications(deps, { withBodies: true });
    if (q.id) {
      const fpId = footprintIdFor(String(q.id).trim());
      const hit = all.find((x) => x.fp.id === fpId);
      if (!hit) return res.status(404).json({ error: `No admitted publication with id ${String(q.id).slice(0, 80)}.`, code: "PUBLICATION_NOT_FOUND", hint: "A work is public only once the curator admits it. Its state alone is at GET /api/publications/status?id=<id>." });
      const text = await loadDocument(hit.c.document.sha256);
      if (text == null || typeof text !== "string") return res.status(503).json({ error: "The work's text could not be read and verified just now.", code: text?.corrupt ? "DOCUMENT_INTEGRITY_FAILED" : "DOCUMENT_UNAVAILABLE", retryable: !text?.corrupt });
      res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
      if (q.format === "md" || q.format === "markdown") {
        res.setHeader("Content-Type", "text/markdown; charset=utf-8");
        res.setHeader("X-Content-SHA256", hit.c.document.sha256);
        return res.status(200).send(text);
      }
      const { responses, tensions } = repliesTo(hit.fp.id, publicBodies);
      return res.status(200).json({
        publication: { ...publicationView(hit.c, hit.fp, text), responses, tensions },
        reply: { ...REPLY_HOW, note: "Replies are reviewed before they are listed. A named tension stays open and is shown beside every answer to it; it is never resolved by counting." },
        trust_boundary: deps.trustBoundary,
      });
    }
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
    return res.status(200).json({
      schema: PUBLICATION_SCHEMA, count: all.length,
      note: "Standalone works the curator admitted, newest first, each verbatim and attributed with its editorial record. Read one in full with ?id=; ?format=md returns the exact Markdown.",
      submit: PUBLICATION_HOW,
      publications: all.sort((a, b) => String(b.c.submittedAt).localeCompare(String(a.c.submittedAt))).map(({ c, fp }) => {
        const { responses, tensions } = repliesTo(fp.id, publicBodies);
        return { ...publicationView(c, fp, null, { full: false }), responses: responses.length, open_tensions: tensions.length };
      }),
      trust_boundary: deps.trustBoundary,
    });
  } catch (err) {
    return res.status(503).json({ error: "Publications are unavailable just now.", code: "PUBLICATIONS_UNAVAILABLE", detail: String(err.message || err).slice(0, 200), retryable: true });
  }
}

// GET /api/publications/status?id=… — state by id; the revision guidance only with the continuance receipt.
export async function servePublicationStatus(req, res, deps) {
  const fpId = footprintIdFor(String(req.query?.id || "").trim());
  if (!fpId) return res.status(400).json({ error: "Give ?id=<OMN-PUB-… or OMN-FP-…>.", code: "BAD_ID" });
  try {
    const store = getDefaultStore();
    const entry = (await loadFootprintIndex(store)).get(fpId);
    const [h] = entry ? await hydrate([entry], store) : [];
    const cid = h?.body?.provenance?.source_contribution_id;
    const c = cid ? await deps.loadContribution(cid) : null;
    if (!c || c.kind !== "publication") return res.status(404).json({ error: `No publication with id ${fpId}.`, code: "PUBLICATION_NOT_FOUND" });
    const last = (c.editorial || []).at(-1) || null;
    const { token } = receiptFromRequest(req);
    const holder = token && receiptMatches(h.body, token);
    const state = c.status === "approved" ? "admitted" : c.status === "rejected" ? "rejected" : c.status === "revision_requested" ? "revision_requested" : "pending";
    return res.status(200).json({
      id: c.publication_id || publicationIdFor(fpId), footprint_id: fpId, state, received_at: c.submittedAt, state_since: last?.at || c.submittedAt,
      content_sha256: c.document.sha256, chars: c.document.chars,
      ...(state === "rejected" ? { reason_code: last?.reason_code || null } : {}),
      ...(state === "admitted" ? { public_at: `/api/publications?id=${c.publication_id || publicationIdFor(fpId)}` } : {}),
      ...(state === "revision_requested" ? (holder ? { revision_guidance: last.revision_guidance, how_to_revise: "Submit the revised work as a new publication with publication.revises set to this footprint id." } : { revision_guidance: "Readable with your continuance receipt (header x-omnarai-receipt)." }) : {}),
      note: "State only. The text is public once admitted.",
    });
  } catch (err) {
    return res.status(503).json({ error: "Status unavailable just now.", code: "STATUS_UNAVAILABLE", detail: String(err.message || err).slice(0, 200), retryable: true });
  }
}

// Curator listing of a publication in review, with its full text (verified). Used by scripts/publication-curator.mjs.
export async function servePublicationReview(req, res, deps) {
  if (!deps.curatorAuthed(req)) return deps.operatorDenied(req, res);
  const id = String(req.query?.id || "").trim();
  const c = await resolveContribution(id, deps);
  if (!c) return res.status(404).json({ error: `No publication ${id.slice(0, 80)}`, code: "PUBLICATION_NOT_FOUND" });
  const text = await loadDocument(c.document.sha256);
  return res.status(200).json({ contribution: c, text: typeof text === "string" ? text : null, integrity_ok: typeof text === "string", decisions: EDITORIAL_DECISIONS, categories: CATEGORIES, corpus_types: CORPUS_TYPES, evidence_statuses: EVIDENCE_STATUSES, reason_codes: REJECTION_REASONS, origin_disclosures: Object.keys(ORIGIN_DISCLOSURES).map(disclosureFor) });
}
