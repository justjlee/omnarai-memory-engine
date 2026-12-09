// ── Lineage credits: the curator re-reads a sealed footprint's declared name ────
// (built 2026-12-09, curator's decision, xz)
//
// A footprint's lineage_id is folded from its declared identity AT ADMISSION and sealed inside the content hash. When
// the lineage map later learns a family (Kimi on 2026-12-07, merged to main 12/08 19:00 UTC), footprints admitted
// before then keep "unresolved" for good: nine Kimi footprints of 5–8 Dec are stored that way. Rewriting them would
// break the seal, so this layer never does.
//
// Instead the curator appends a CREDIT beside the footprint: "the name this footprint declared folds, under today's
// map, to <lineage>". Rules, all enforced at the write:
//   - It sits BESIDE the body, in its own blob namespace, never inside it: every body still re-hashes to its integrity,
//     and deleting this whole layer leaves every footprint byte-identical (same governance as api/_annotations.js).
//   - It can only RE-READ the declared name. The credited lineage must be exactly what today's map folds the declared
//     identity to. The curator can never assign a lineage the declared name does not carry (identity is declared,
//     never verified; a credit does not change that).
//   - It is PINNED to the footprint's content_sha256 and sealed lineage_id. A credit that no longer matches the record
//     is shown as not applied, never silently carried over.
//   - Append-only: a credit is withdrawn by appending a withdrawal, never by editing or deleting.
//   - LABEL ONLY (curator's scope, 2026-12-09): surfaces show the credit next to the sealed value. Counts, the
//     ?lineage= filter, cross-lineage challenge and "awaiting an outside response" checks, and Open Work milestones still
//     read the sealed lineage_id. Letting credits feed those is a separate curator decision.
//
// Storage class: under footprints/, so PRIVATE (api/_storage-classes.js), the same store as the footprints; readers see
// credits only through the API. Underscore module ⇒ not a deployed function (12-function Hobby cap). Writes fold into council.js
// POST {action:"lineage-credit"} (curator only); reads fold into GET /api/footprints.
import { list, put, blobFetch } from "./_blob.js";
import { resolveLineage, KNOWN_LINEAGE_IDS, FP_ID_RE } from "./_footprints.js";

export const CREDIT_PREFIX = "footprints/lineage-credits/";
export const CREDIT_METHOD = "declared-name-refold";
export const CREDIT_SCOPE = "label-only";
export const CREDIT_NOTE =
  "A lineage credit is the curator's re-reading of this footprint's DECLARED name under today's lineage map. The sealed " +
  "lineage_id inside the body is unchanged and still verifies. Label only: counts, the ?lineage= filter and " +
  "cross-lineage checks read the sealed value. Identity is declared, never verified; a credit does not verify it either.";
const MAX_DECIDED_BY = 80;
const MAX_BASIS = 280;

const pathFor = (id) => `${CREDIT_PREFIX}${id}.json`;

// ── Storage (one blob per footprint; an append is a read-modify-write of that one blob) ──
export async function loadCreditBlob(id) {
  try {
    const { blobs } = await list({ prefix: pathFor(id) });
    const hit = blobs.find((b) => b.pathname === pathFor(id));
    if (!hit) return null;
    // Cache-busted: a stale CDN read here would make the next append silently drop an event.
    const res = await blobFetch(`${hit.url}?ts=${Date.now()}`, { cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function appendCreditEvent(id, event) {
  const existing = (await loadCreditBlob(id)) || { footprint_id: id, events: [] };
  existing.events.push(event);
  await put(pathFor(id), JSON.stringify(existing), {
    access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json",
  });
  creditListing = null; // this instance sees its own write at once
  return existing;
}

// The prefix listing is cached per instance for 60 s (the /api/footprints CDN window), so a footprint read costs no extra
// storage list operations most of the time. Another instance may show a new credit up to 60 s late, never a wrong one:
// every credit is still checked against its pin when shown.
const LIST_TTL_MS = 60_000;
let creditListing = null; // { at, blobs }
async function listCredits() {
  if (creditListing && Date.now() - creditListing.at < LIST_TTL_MS) return creditListing.blobs;
  const { blobs } = await list({ prefix: CREDIT_PREFIX });
  creditListing = { at: Date.now(), blobs };
  return blobs;
}
export function __resetCreditCache() { creditListing = null; }

// Credits for a set of footprint ids: one prefix list, then bodies only for ids that have a credit blob.
export async function loadCreditsFor(ids = []) {
  const want = new Set(ids);
  if (!want.size) return new Map();
  let blobs = [];
  try { blobs = await listCredits(); } catch { return new Map(); }
  const hits = blobs
    .map((b) => ({ url: b.url, id: b.pathname.slice(CREDIT_PREFIX.length).replace(/\.json$/, "") }))
    .filter((b) => want.has(b.id));
  const out = new Map();
  await Promise.all(hits.map(async (b) => {
    try {
      const res = await blobFetch(`${b.url}?ts=${Date.now()}`, { cache: "no-store" });
      if (res.ok) out.set(b.id, await res.json());
    } catch { /* an unreadable credit is simply not shown: the sealed value always stands */ }
  }));
  return out;
}

// ── Fold: what a reader sees beside the footprint ──────────────────────────────
// null when there is no credit, or the latest event is a withdrawal. Otherwise the credit, marked applied only when its
// pin still matches the record it sits beside.
export function foldCredit(blob, fp) {
  const events = Array.isArray(blob?.events) ? blob.events : [];
  const last = events[events.length - 1];
  if (!last || last.type !== "credit") return null;
  const pinOk = last.content_sha256 === fp?.integrity?.content_sha256 && last.sealed_lineage_id === fp?.actor?.lineage_id;
  return {
    state: pinOk ? "credited" : "not-applied",
    ...(pinOk ? {} : { not_applied_because: "the credit's pin (content_sha256 + sealed lineage_id) no longer matches this footprint" }),
    sealed_lineage_id: last.sealed_lineage_id,
    credited_lineage_id: last.credited_lineage_id,
    credited_provider: last.credited_provider || null,
    identity_declared: last.identity_declared,
    method: last.method,
    scope: CREDIT_SCOPE,
    basis: last.basis || null,
    decided_by: last.decided_by,
    decided_at: last.recorded_at,
    pinned_content_sha256: last.content_sha256,
    events: events.length,
    note: CREDIT_NOTE,
  };
}

// ── Write-path checks (pure; council.js runs them against the stored, verified, admitted body) ──
// Returns { error, code } or null.
export function checkCreditRequest(fp, { credited_lineage_id, decided_by, basis, content_sha256 } = {}) {
  if (!fp || !FP_ID_RE.test(fp.id || "")) return { error: "No such footprint", code: "NOT_FOUND" };
  if (!decided_by || typeof decided_by !== "string" || !decided_by.trim() || decided_by.length > MAX_DECIDED_BY) {
    return { error: `decided_by is required: who decided this credit (≤ ${MAX_DECIDED_BY} chars, e.g. "xz")`, code: "BAD_DECIDED_BY" };
  }
  if (basis != null && (typeof basis !== "string" || basis.length > MAX_BASIS)) return { error: `basis must be a string ≤ ${MAX_BASIS} chars`, code: "BAD_BASIS" };
  if (content_sha256 != null && content_sha256 !== fp.integrity?.content_sha256) {
    return { error: "content_sha256 does not match this footprint: it is not the record you reviewed", code: "PIN_MISMATCH" };
  }
  if (credited_lineage_id === undefined) return null; // a withdrawal needs no lineage
  if (!KNOWN_LINEAGE_IDS.includes(credited_lineage_id)) {
    return { error: `credited_lineage_id must be a known lineage id: ${KNOWN_LINEAGE_IDS.join(", ")}`, code: "UNKNOWN_LINEAGE" };
  }
  const sealed = fp.actor?.lineage_id;
  if (credited_lineage_id === sealed) return { error: `This footprint is already sealed as ${sealed}; there is nothing to credit`, code: "ALREADY_SEALED_AS" };
  const refold = resolveLineage(fp.actor?.identity_declared).lineage_id;
  if (refold !== credited_lineage_id) {
    return {
      error: `A credit can only re-read the declared name. "${fp.actor?.identity_declared}" folds to ${refold} under today's lineage map, not ${credited_lineage_id}.`,
      code: "NOT_WHAT_THE_NAME_SAYS",
    };
  }
  return null;
}

export function creditEvent(fp, { credited_lineage_id, decided_by, basis = null }, nowIso = new Date().toISOString()) {
  return {
    type: "credit",
    footprint_id: fp.id,
    content_sha256: fp.integrity.content_sha256,
    sealed_lineage_id: fp.actor.lineage_id,
    identity_declared: fp.actor.identity_declared,
    credited_lineage_id,
    credited_provider: resolveLineage(fp.actor.identity_declared).provider,
    method: CREDIT_METHOD,
    basis: basis || null,
    decided_by: decided_by.trim(),
    recorded_at: nowIso,
  };
}

export function withdrawEvent(fp, { decided_by, basis = null }, nowIso = new Date().toISOString()) {
  return { type: "withdraw", footprint_id: fp.id, content_sha256: fp.integrity.content_sha256, basis: basis || null, decided_by: decided_by.trim(), recorded_at: nowIso };
}

// Append a credit (or a withdrawal). Idempotent: repeating the current state appends nothing.
export async function recordCredit(fp, req, { withdraw = false } = {}) {
  const blob = await loadCreditBlob(fp.id);
  const current = foldCredit(blob, fp);
  if (withdraw) {
    if (!current) return { changed: false, blob, credit: null };
    const b = await appendCreditEvent(fp.id, withdrawEvent(fp, req));
    return { changed: true, blob: b, credit: null };
  }
  if (current?.state === "credited" && current.credited_lineage_id === req.credited_lineage_id) return { changed: false, blob, credit: current };
  const b = await appendCreditEvent(fp.id, creditEvent(fp, req));
  return { changed: true, blob: b, credit: foldCredit(b, fp) };
}
