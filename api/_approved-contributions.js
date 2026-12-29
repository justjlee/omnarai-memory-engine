// Approved contributions, public fields only, without re-reading every contribution (2026-12-29).
//
// One Atlas record used to read every contribution ever filed (more than 1,000 files) to find the few approved for it.
// A contribution's status sits inside its file, and every change rewrites the file, so its ETag changes too. The files
// are listed fresh on every call; an unchanged file keeps the standing it had. For one that is not approved, this
// server remembers only "version X of this file is not approved": no text, no name, and never in the stored snapshot.
import { list, blobFetch } from "./_blob.js";
import { createSnapshot, versionOf, sameVersion } from "./_public-snapshot.js";

const CONTRIB_PREFIX = "contributions/";
const CONCURRENCY = 24;
const snapshot = createSnapshot("contributions", { concurrency: CONCURRENCY, check: (key, v) => v?.status === "approved" && key === `${CONTRIB_PREFIX}${v.id}.json` });
const notApproved = new Map(); // file → version

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
/** The fields public pages show, and nothing else: no curator notes, client data, decision history or revision requests. */
export function publicContribution(c) {
  return {
    ...pick(c, ["id", "kind", "status", "identity", "target_id", "question", "title", "answer", "submittedAt", "approvedAt", "footprint_id", "originDisclosure", "publication_id", "model_id", "actor_kind", "submission"]),
    ...(c.position?.stance ? { position: { stance: c.position.stance } } : {}),
    ...(c.kind === "publication" ? {
      publication: pick(c.publication, ["subtitle", "abstract", "category", "collaborators", "curator", "origin", "original_url", "revises", "references", "internal_refs", "claims"]),
      document: pick(c.document, ["sha256", "chars", "words", "opening"]),
      editorial: (c.editorial || []).filter((e) => e.decision === "admit" || e.decision === "reject").map((e) => ({
        ...pick(e, ["seq", "at", "decision", "category", "corpus_type", "evidence_status", "connections", "reason_code", "event_sha256", "prev_sha256"]), by: pick(e.by, ["name", "kind"]),
      })),
    } : {}),
  };
}

async function items() {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: CONTRIB_PREFIX, limit: 1000, cursor });
    blobs.push(...(page.blobs || []));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs.map((b) => ({ key: b.pathname, version: versionOf(b), url: b.url }));
}
const maybeApproved = (its) => its.filter((it) => !(it.version && notApproved.get(it.key) === it.version));

async function read(it) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await blobFetch(`${it.url}?ts=${Date.now()}`, { cache: "no-store" });
      if (res.ok) {
        const c = await res.json();
        const current = sameVersion(it.version, res.headers.get("etag"));
        if (c?.status === "approved") return { value: publicContribution(c), keep: current };
        if (current && it.version) notApproved.set(it.key, it.version);
        return { value: null, keep: false };
      }
      if (res.status !== 429 && res.status < 500) break;
    } catch { /* retried */ }
    await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
  }
  return { value: null, keep: false, unread: true };
}

/** Every approved contribution. Throws when the files cannot be listed; one unreadable file is left out, and read again next time. */
export async function loadApprovedContributions() {
  const listed = await items();
  const there = new Set(listed.map((it) => it.key));
  for (const k of notApproved.keys()) if (!there.has(k)) notApproved.delete(k);
  // Only files known to be approved are offered when the stored file is rewritten.
  const values = await snapshot.load(maybeApproved(listed), read, { relist: async () => maybeApproved(await items()) });
  return values.filter(Boolean);
}
/** After a contribution stops being approved, or is redacted: take its text out of the stored snapshot. (file name, or a test) */
export const purgeContribution = (which) => snapshot.purge(which);
