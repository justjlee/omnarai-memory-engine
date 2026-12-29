// Counts Blob operations per call for every public read, against a stand-in store at roughly production size.
// No network, no real store, no cost.
//
//   node --import ./scripts/lib/register-mem-blob.mjs scripts/measure-blob-reads.mjs [--json]
//
// "first" is a brand-new server with nothing remembered; "warm" is the same server asked again.
// A read is one stored file fetched; a list is one page of file names. Both are billed.
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { createHash } from "node:crypto";
import { seedStore, PUBLIC_READS, SIZES } from "./lib/blob-read-fixture.mjs";

process.env.OMNARAI_OPEN_WORK = "1"; process.env.OMNARAI_SIGNALS = "1";
const snap = await import("../api/_public-snapshot.js").catch(() => null);
const settle = async () => { await snap?.snapshotWritesSettled?.(); await new Promise((r) => setTimeout(r, 15)); };
async function count(url) {
  mem.__resetOps();
  const r = await call(url);
  await settle();
  // The answer itself, without the clock: --answers compares two versions of the code (same store, same answers).
  const body = JSON.stringify(r.body).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, (t) => (Math.abs(Date.parse(t) - Date.now()) < 6e5 ? "NOW" : t));
  return { status: r.status, answer: createHash("sha256").update(body).digest("hex").slice(0, 16), reads: mem.__ops.reads, lists: mem.__ops.lists };
}
const rows = [];
for (const [name, url] of PUBLIC_READS) {
  seedStore();
  snap?.__resetSnapshotMemory?.();
  const first = await count(url);
  const warm = await count(url);
  snap?.__resetSnapshotMemory?.(); // another server starts; the stored snapshot is already there
  const next = await count(url);
  rows.push({ name, url, status: warm.status, first, warm, next });
}
rows.sort((a, b) => b.warm.reads + b.warm.lists - a.warm.reads - a.warm.lists);
if (process.argv.includes("--json")) console.log(JSON.stringify({ sizes: SIZES, rows }, null, 1));
else for (const r of rows) console.log(`${String(r.warm.reads).padStart(5)} reads +${String(r.warm.lists).padStart(3)} lists warm | new server ${String(r.next.reads).padStart(5)} +${String(r.next.lists).padStart(3)} | ${r.status} ${r.name}  ${r.url}`);
