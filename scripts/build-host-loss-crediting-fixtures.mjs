#!/usr/bin/env node
// Writes the host-loss crediting fixtures (TEST-ONLY) to scripts/fixtures/host-loss-crediting/ and checks each instrument
// receipt is byte for byte the one #370's own `host-loss-001.mjs rehearse` scores for that scenario. $0, offline.
// Claude chat (Anthropic, Claude Opus 5.5), 20 Dec 2026, round 48 item 9A; curator-prompted; initiated by xz.
//   node scripts/build-host-loss-crediting-fixtures.mjs [--check]     --check: compare with the committed files, write nothing
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { canonicalJson } from "./lib/host-loss-core.mjs";
import { rehearse } from "./lib/host-loss-fake-network.mjs";
import { fixture, FIXTURE_IDS } from "./lib/host-loss-crediting-fixtures.mjs";
import { loadInstrument } from "./lib/host-loss-crediting-instrument.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIR = join(ROOT, "scripts/fixtures/host-loss-crediting");
const check = process.argv.includes("--check");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const ins = await loadInstrument(ROOT);
const reh = rehearse(ins);
const out = new Map();
for (const id of Object.values(FIXTURE_IDS)) {
  const f = fixture(id, ins);
  const want = reh.results.find((x) => x.id === id);
  if (canonicalJson(want.receipt) !== f.receipt.toString("utf8")) throw new Error(`${id}: the fixture's receipt is not #370's rehearsal receipt`);
  for (const k of ["values", "files", "freeze", "capture", "log", "receipt", "pins"]) out.set(`${id}/${k === "log" ? "capture-log" : k}.TEST-ONLY.json`, f[k]);
}
const sums = [...out].sort(([a], [b]) => (a < b ? -1 : 1)).map(([p, b]) => `${sha(b)}  ${p}\n`).join("");
out.set("SHA256SUMS", Buffer.from(sums));
let bad = 0;
for (const [p, b] of out) {
  const at = join(DIR, p);
  if (check) { const same = existsSync(at) && Buffer.compare(readFileSync(at), b) === 0; if (!same) { bad++; console.log(`DIFFERS ${p}`); } }
  else { mkdirSync(join(at, ".."), { recursive: true }); writeFileSync(at, b); }
}
console.log(`instrument_sha256 ${ins.sha256}`);
console.log(`${out.size - 1} fixture files; each receipt equals #370's rehearse receipt for its scenario; SHA256SUMS ${sha(out.get("SHA256SUMS"))}`);
if (check) { console.log(bad ? `${bad} file(s) differ` : "committed fixtures match"); process.exitCode = bad ? 1 : 0; }
