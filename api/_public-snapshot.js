// Public snapshots (2026-12-29): read a public collection without re-reading every file in it.
//
// Why: each public list used to fetch every admitted record, and its review, on every request: about 2,200 Blob reads for
// the site figures and 3,400 for one Atlas record. Blob reads became 96% of the bill.
//
// How. The LIST of file names is still taken fresh on EVERY request, and it alone decides what is public: a review's
// action is in its file name, and each file's ETag changes when its content does. Only the CONTENT of records that are
// public right now is remembered, by file name + version:
//   1. in this server's memory, and
//   2. in one stored file per collection (snapshots/<name>.json, private store), so a new server needs one read.
// So there is no expiry time to wait out. A retraction or redaction changes the listing, and the next request on any
// server stops serving the record, whatever any snapshot still holds.
//
// Rules, tested in scripts/test-blob-read-budget.mjs:
//   • Only what a caller marks public is kept. Pending, rejected and withdrawn records are never put in a snapshot.
//   • A failed read is never remembered, and never replaced by an older copy.
//   • The stored file is only a shortcut. Missing, unreadable, altered or old: the records are read one by one.
//   • Records that stop being public are dropped from memory on the next request, and purge() removes them from the
//     stored file. purge() always writes, so a server that listed the store before a redaction cannot put the content
//     back: its conditional write is refused.
import { put as blobPut, readPrivate, BlobPreconditionFailedError } from "./_blob.js";

export const SNAPSHOT_PREFIX = "snapshots/";
export const SNAPSHOT_SCHEMA = "public-snapshot/1";
const pathOf = (name) => `${SNAPSHOT_PREFIX}${name}.json`;
const bareEtag = (e) => String(e || "").replace(/^W\//, "").replace(/^"|"$/g, "");

/** The version of a listed file. null (no ETag) means: never remember it. */
export const versionOf = (blob) => bareEtag(blob?.etag) || null;
/** Was the body we were handed the version we listed? An unknown ETag on the read is accepted. */
export const sameVersion = (listed, readEtag) => !readEtag || bareEtag(readEtag) === listed;

const copy = (v) => structuredClone(v); // callers may change what they get; the remembered copy must not change
const DONE = Symbol("stored file already used");
const pending = new Set();
/** Tests and scripts: wait for background snapshot writes. */
export async function snapshotWritesSettled() { while (pending.size) await Promise.allSettled([...pending]); }
const all = new Set();
/** Tests: behave like a server that has just started. */
export function __resetSnapshotMemory() { for (const s of all) s.reset(); }

async function mapPool(items, limit, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) await fn(items[next++]); }));
}

/**
 * One collection.
 *   check(key, value)   is a value from the STORED file sound? (integrity hashes) false → the record is read again
 *   io                  { read() → {data, etag}|null, write(data, etag|null) }; the default is the private store
 */
export function createSnapshot(name, { check = () => true, io = defaultIo(name), concurrency = 24 } = {}) {
  let memory = new Map(); // key → { version, value }
  let stored = null; // the one read of the stored file this server makes; requests that arrive together share it
  const reading = new Map(); // key + version → a read already under way (same bytes, whoever asked)

  /**
   * The content of every item, in order. items: [{ key, version, ... }], exactly the records that are public now.
   * read(item) → { value, keep }: `keep` true only when the record was read whole and is public.
   * relist() → the items as they are at that moment, used just before the stored file is written.
   */
  async function load(items, read, { relist = null } = {}) {
    const now = new Map(items.map((it) => [it.key, it.version]));
    for (const k of memory.keys()) if (!now.has(k)) memory.delete(k);
    const known = (it) => { const m = it.version ? memory.get(it.key) : null; return m && m.version === it.version ? m : null; };
    let missing = items.filter((it) => !known(it));
    if (missing.length && stored !== DONE) {
      stored ||= io.read().catch(() => null);
      const got = await stored;
      stored = DONE;
      if (got?.data?.schema === SNAPSHOT_SCHEMA && got.data.name === name) {
        for (const it of missing) {
          const e = got.data.entries?.[it.key];
          let sound = false;
          try { sound = Boolean(!known(it) && it.version && e && e.version === it.version && check(it.key, e.value)); } catch { /* read it again */ }
          if (sound) memory.set(it.key, { version: e.version, value: e.value });
        }
      }
      missing = items.filter((it) => !known(it));
    }
    // Hold this request's own answers: another request may change `memory` while this one is reading.
    const out = new Map();
    for (const it of items) { const m = known(it); if (m) out.set(it.key, copy(m.value)); }
    let learned = 0;
    await mapPool(missing, concurrency, async (it) => {
      const id = it.version && `${it.key}\n${it.version}`;
      let job = id && reading.get(id);
      if (!job) {
        job = read(it);
        if (id) { reading.set(id, job); const done = () => reading.delete(id); job.then(done, done); }
      }
      const { value, keep } = await job;
      out.set(it.key, copy(value));
      if (keep && it.version) { memory.set(it.key, { version: it.version, value: copy(value) }); learned++; }
    });
    if (learned && relist) background(store(relist));
    return items.map((it) => out.get(it.key));
  }

  // Order matters: read the stored file's ETag, THEN list, then write on condition that the file has not changed.
  // Anything withdrawn before the list is left out; anything withdrawn after it is purged by a write that this one
  // either precedes (and purge removes it) or loses to.
  async function store(relist) {
    const cur = await io.read().catch(() => undefined);
    if (cur === undefined) return;
    const items = await relist();
    const old = cur?.data?.schema === SNAPSHOT_SCHEMA ? cur.data.entries || {} : {};
    const entries = {};
    let changed = 0;
    for (const it of items) {
      const m = memory.get(it.key);
      if (it.version && m?.version === it.version) entries[it.key] = { version: m.version, value: m.value };
      else if (it.version && old[it.key]?.version === it.version) entries[it.key] = old[it.key];
      if (entries[it.key] && old[it.key]?.version !== it.version) changed++;
    }
    const dropped = Object.keys(old).some((k) => !entries[k]);
    if (!dropped && !changed) return;
    await io.write({ schema: SNAPSHOT_SCHEMA, name, serial: (cur?.data?.serial || 0) + 1, entries }, cur?.etag || null);
  }

  /**
   * Remove records from memory and from the stored file: a key, several, or (key, value) → true to remove.
   * True once the stored file certainly does not hold them.
   */
  async function purge(which) {
    const gone = typeof which === "function" ? which : (k) => [].concat(which).includes(k);
    for (const [k, m] of memory) if (gone(k, m.value)) memory.delete(k);
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const cur = await io.read();
        const entries = Object.fromEntries(Object.entries(cur?.data?.entries || {}).filter(([k, e]) => !gone(k, e?.value)));
        await io.write({ schema: SNAPSHOT_SCHEMA, name, serial: (cur?.data?.serial || 0) + 1, entries }, cur?.etag || null);
        return true;
      } catch { await new Promise((r) => setTimeout(r, 100 * (attempt + 1))); }
    }
    return false;
  }

  const snap = { name, load, purge, reset() { memory = new Map(); stored = null; }, __keys: () => [...memory.keys()], __values: () => [...memory.values()].map((m) => m.value) };
  all.add(snap);
  return snap;
}

function background(promise) {
  const p = promise.catch((e) => { if (!(e instanceof BlobPreconditionFailedError)) console.warn(`[snapshot] not stored: ${String(e?.message || e).slice(0, 120)}`); }).finally(() => pending.delete(p));
  pending.add(p);
  // On Vercel a function may be frozen once it has answered; waitUntil keeps it alive for the write.
  import("@vercel/functions").then(({ waitUntil }) => waitUntil(p)).catch(() => {});
}

function defaultIo(name) {
  return {
    async read() {
      const r = await readPrivate(pathOf(name));
      if (!r) return null;
      let data = null;
      try { data = JSON.parse(r.text); } catch { /* damaged: treated as empty, and the next write replaces it */ }
      return { data, etag: r.etag?.replace(/^W\//, "") || null };
    },
    // First write: refused if the file already exists. Later writes: refused unless it is still the version we read.
    async write(data, etag) {
      await blobPut(pathOf(name), JSON.stringify(data), { access: "private", addRandomSuffix: false, contentType: "application/json", ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }) });
    },
  };
}
