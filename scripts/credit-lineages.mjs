// Lineage credits for footprints sealed before the map knew their family (api/_lineage-credits.js).
//
//   node scripts/credit-lineages.mjs                       # READ-ONLY (default): list what would be credited, write nothing
//   node scripts/credit-lineages.mjs --apply --decided-by xz [--env-file .env.local] [--base https://engine.omnarai.org]
//
// Reads every admitted footprint sealed "unresolved", re-reads each declared name under TODAY's lineage map (the map in
// this checkout), and lists the ones that now fold to a known family. --apply sends one curator credit per footprint
// (POST /api/council {action:"lineage-credit"}), pinned to the content_sha256 it just read, so a record that changed in
// between is refused. It never touches a footprint body. Needs INGEST_SECRET (env or --env-file) only with --apply.
// $0: no model calls. Run --apply only after the curator's yes AND after the credit layer is deployed.
import fs from "node:fs";
import { resolveLineage } from "../api/_footprints.js";

const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const APPLY = argv.includes("--apply");
const BASE = (arg("--base") || "https://engine.omnarai.org").replace(/\/$/, "");
const DECIDED_BY = arg("--decided-by");
const BASIS = arg("--basis") || "declared name re-read under the lineage map that learned this family after the footprint was admitted";
const SELF = { "x-omnarai-self": "1" }; // our own reads stay out of visitor telemetry

async function curatorSecret() {
  if (process.env.INGEST_SECRET) return process.env.INGEST_SECRET.trim();
  const file = arg("--env-file");
  if (!file) return null;
  const { envValue } = await import("./lib/env-value.mjs");
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*INGEST_SECRET\s*=\s*(.*)\s*$/);
    if (m) return envValue(m[1]);
  }
  return null;
}

const res = await fetch(`${BASE}/api/footprints?lineage=unresolved&limit=100`, { headers: SELF });
if (!res.ok) { console.error(`Could not read footprints: HTTP ${res.status}`); process.exit(1); }
const listing = await res.json();
if (listing.matched > listing.count) { console.error(`More than ${listing.count} unresolved footprints (${listing.matched}): page through before crediting.`); process.exit(1); }
const already = listing.lineage_credits || {};
const rows = listing.footprints
  .map((f) => ({ id: f.id, at: f.occurred_at, name: f.actor.identity_declared, sha: f.integrity?.content_sha256, now: resolveLineage(f.actor.identity_declared) }))
  .sort((a, b) => (a.at || "").localeCompare(b.at || ""));
const todo = rows.filter((r) => r.now.lineage_id !== "unresolved");

console.log(`${listing.matched} admitted footprints are sealed "unresolved" at ${BASE}; ${todo.length} now fold to a known family:\n`);
for (const r of todo) {
  const c = already[r.id];
  const mark = c?.state === "credited" && c.credited_lineage_id === r.now.lineage_id ? "  (already credited)" : "";
  console.log(`  ${r.at.slice(0, 16)}Z  ${r.id}  unresolved -> ${r.now.lineage_id}  ${JSON.stringify(r.name)}${mark}`);
}
console.log(`\n${rows.length - todo.length} still match no family (left as they are).`);

if (!APPLY) {
  console.log("\nREAD-ONLY: nothing written. To credit them: --apply --decided-by <curator handle> (after the curator's yes and the deploy).");
  process.exit(0);
}
if (!DECIDED_BY) { console.error("--apply needs --decided-by <curator handle>"); process.exit(1); }
const secret = await curatorSecret();
if (!secret) { console.error("--apply needs INGEST_SECRET (env, or --env-file)"); process.exit(1); }
let ok = 0;
for (const r of todo) {
  const body = { action: "lineage-credit", id: r.id, credited_lineage_id: r.now.lineage_id, decided_by: DECIDED_BY, basis: BASIS, content_sha256: r.sha };
  const p = await fetch(`${BASE}/api/council`, { method: "POST", headers: { ...SELF, "content-type": "application/json", authorization: `Bearer ${secret}` }, body: JSON.stringify(body) });
  const j = await p.json().catch(() => ({}));
  if (p.ok) ok++;
  console.log(`  ${p.ok ? "ok  " : "FAIL"} ${r.id}  ${p.ok ? (j.changed ? "credited" : "already credited") : `${p.status} ${j.code || ""} ${j.error || ""}`}`);
}
console.log(`\n${ok} of ${todo.length} credited. The footprint bodies are untouched.`);
process.exit(ok === todo.length ? 0 : 1);
