// Loads the pinned Inheritance Test instrument for the crediting path (scripts/lib/inheritance-crediting.mjs, V1/V2).
// Claude (Anthropic, Claude Opus 5.6, Claude chat), 29 Dec 2026, round 53 item 9A; curator-prompted; initiated by xz.
// $0, offline. Every pinned file is hashed BEFORE the scorer is imported, so a changed scorer is never executed.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// The instrument's own list and manifest form (inheritance-test-core.mjs INSTRUMENT_FILES, instrumentSha256).
export const IT_INSTRUMENT_FILES = Object.freeze([
  "scripts/lib/inheritance-test-core.mjs", "scripts/lib/inheritance-test-harness.mjs", "scripts/lib/inheritance-test-fixtures.mjs", "scripts/inheritance-test.mjs",
  "research/open-work/inheritance-test/packet-format.json",
  ...["gate-arm-a", "arm-a", "arm-b", "arm-c"].map((n) => `research/open-work/inheritance-test/prompts/${n}.txt`),
]);
export const IT_INSTRUMENT_SHA256 = "9816aa458956c16ee5fc18db7a2b90669b236d6e007a721f25bf7dc9dbd91d59";
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const refusal = (msg) => { const e = new Error(`INSTRUMENT_MISMATCH: ${msg}`); e.code = "INSTRUMENT_MISMATCH"; return e; };

export function hashInstrument(root) {
  try { return sha256(IT_INSTRUMENT_FILES.map((p) => `${sha256(readFileSync(join(root, p)))}  ${p}`).join("\n") + "\n"); }
  catch (e) { throw refusal(`the instrument's files cannot be read under ${root} (${e.code || e.message})`); }
}
export async function loadInheritanceInstrument(root) {
  if (typeof root !== "string" || !root) throw refusal("--instrument-root <checkout> is required (no default)");
  const abs = resolve(root), h = hashInstrument(abs);
  if (h !== IT_INSTRUMENT_SHA256) throw refusal(`the files under ${abs} hash to ${h.slice(0, 12)}, not the pinned ${IT_INSTRUMENT_SHA256.slice(0, 12)}`);
  const m = await import(pathToFileURL(join(abs, IT_INSTRUMENT_FILES[0])).href);
  if (hashInstrument(abs) !== h || m.instrumentSha256().sha256 !== h) throw refusal("the instrument changed while loading, or hashes itself differently");
  return Object.freeze({ sha256: h, scoreGate: m.scoreGate, scoreRun: m.scoreRun, canonicalJson: m.canonicalJson, parse: m.parseStrictJson, computeReceiptHash: m.computeReceiptHash });
}
