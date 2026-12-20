// sha256 of each HLC fixture's capture bytes (host-loss-capture/1) and receipt, from a checkout's rehearsal.
// Usage: node capture-hashes.mjs <repo root>
import { pathToFileURL } from "node:url";
const root = process.argv[2];
const core = await import(pathToFileURL(`${root}/scripts/lib/host-loss-core.mjs`).href);
const rh = await import(pathToFileURL(`${root}/scripts/lib/host-loss-capture-rehearsal.mjs`).href);
const r = await rh.rehearse(core.instrumentSha256());
for (const x of r.results.filter((x) => /^HLC-/.test(x.id))) console.log(x.id, x.capture_sha256, core.sha256(Buffer.from(JSON.stringify({ v: x.receipt.verdict, r: x.receipt.reasons, rows: x.receipt.rows }))));
