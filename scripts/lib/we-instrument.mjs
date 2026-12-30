// Loads the frozen withdrawn-evidence instrument for the crediting path (scripts/lib/we-crediting.mjs, V1/V2).
// Claude Code (Anthropic), 23 Dec 2026, relay #41; curator-prompted; initiated by xz. $0, offline.
//
// `root` is a checkout of the frozen commit. Every file that decides a score is hashed HERE, before it is imported: the
// instrument, and the eight files it reads at load time (seven schemas and the schema validator). Milestone 1's
// instrument sha256 covers scripts/withdrawn-evidence.mjs only; the other eight are fixed by the freeze commit, so
// their sha256 at that commit are listed in we-crediting.mjs (WE_FREEZE.support) and compared there.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const WE_INSTRUMENT_FILE = "scripts/withdrawn-evidence.mjs";
export const WE_SUPPORT_FILES = Object.freeze([
  "scripts/lib/json-schema-lite.mjs",
  ...["case", "key", "result", "sealing", "support-manifest", "tool-output", "values"].map((n) => `research/open-work/withdrawn-evidence/schemas/${n}.schema.json`),
]);
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const hashes = (root) => {
  try {
    return { sha256: sha256(readFileSync(join(root, WE_INSTRUMENT_FILE))), support: Object.fromEntries(WE_SUPPORT_FILES.map((p) => [p, sha256(readFileSync(join(root, p)))])) };
  } catch (e) { throw refusal(`the instrument's files cannot be read under ${root} (${e.code || e.message})`); }
};
const refusal = (msg) => { const e = new Error(`INSTRUMENT_MISMATCH: ${msg}`); e.code = "INSTRUMENT_MISMATCH"; return e; };

/** `expected` {sha256, support}: checked BEFORE the import, so a file that is not the frozen one is never executed. */
export async function loadWeInstrument(root, expected) {
  if (typeof root !== "string" || !root) throw refusal("--instrument-root <checkout of the frozen commit> is required (no default)");
  const abs = resolve(root), h = hashes(abs);
  const wrong = [[WE_INSTRUMENT_FILE, h.sha256, expected?.sha256], ...WE_SUPPORT_FILES.map((p) => [p, h.support[p], expected?.support?.[p]])].filter(([, got, want]) => got !== want);
  if (wrong.length) throw refusal(`${wrong.map(([p, got, want]) => `${p} is ${got.slice(0, 12)}, not the frozen ${String(want).slice(0, 12)}`).join("; ")}`);
  const m = await import(pathToFileURL(join(abs, WE_INSTRUMENT_FILE)).href);
  if (JSON.stringify(hashes(abs)) !== JSON.stringify(h)) throw refusal("the instrument's files changed while loading");
  return Object.freeze({ ...h, root: abs, runTool: m.runTool, scoreRun: m.scoreRun });
}
