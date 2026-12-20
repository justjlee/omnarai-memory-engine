// Loads the frozen host-loss instrument for the crediting path (scripts/lib/host-loss-crediting.mjs, V1/V2).
// Claude chat (Anthropic, Claude Opus 5.5), 20 Dec 2026, round 48 item 9A; curator-prompted; initiated by xz. $0.
//
// `root` is a checkout of the frozen commit (on run day: the milestone-1 freeze's instrument commit). The two instrument
// files are hashed HERE, as the instrument manifest is written by host-loss-core.mjs instrumentSha256 ("<sha256>  <path>\n"
// per file, in INSTRUMENT_FILES order), so the sha256 compared with the curator's pin is never the loaded module's own
// claim about itself. Only then is the core imported from that same checkout, to re-score.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const HOST_LOSS_INSTRUMENT_FILES = Object.freeze(["scripts/lib/host-loss-core.mjs", "scripts/host-loss-001.mjs"]);
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

export function instrumentManifest(root) {
  const manifest = HOST_LOSS_INSTRUMENT_FILES.map((p) => `${sha256(readFileSync(join(root, p)))}  ${p}\n`).join("");
  return { manifest, sha256: sha256(manifest) };
}

export async function loadInstrument(root) {
  if (typeof root !== "string" || !root) { const e = new Error("INSTRUMENT_MISMATCH: --instrument-root <checkout of the frozen commit> is required (no default)"); e.code = "INSTRUMENT_MISMATCH"; throw e; }
  const abs = resolve(root);
  const { sha256: h, manifest } = instrumentManifest(abs);
  const core = await import(pathToFileURL(join(abs, HOST_LOSS_INSTRUMENT_FILES[0])).href);
  // The module just imported must still be the bytes hashed above (a file changed in between is refused).
  if (instrumentManifest(abs).sha256 !== h) { const e = new Error("INSTRUMENT_MISMATCH: the instrument files changed while loading"); e.code = "INSTRUMENT_MISMATCH"; throw e; }
  return Object.freeze({ sha256: h, manifest, root: abs, scoreRun: core.scoreRun, canonicalJson: core.canonicalJson });
}
