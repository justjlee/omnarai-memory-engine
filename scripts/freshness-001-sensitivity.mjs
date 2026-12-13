#!/usr/bin/env node
// Curator-prompted; initiated by xz. Manus (model not named by the platform).
// Data-only CLI. Never imports the study runner, reads keys, reserves spend or calls providers.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateSensitivity, verifySensitivity, SOURCE_HASHES, RAW_FILES, hash } from "./lib/freshness-001-sensitivity.mjs";
function main() {
  const allowed = ["--run-dir", "--registered-root", "--run-pin", "--out-dir", "--duplicate-key-rule", "--verify-supplement"];
  const opts = {};
  for (let i = 2; i < process.argv.length; i += 2) {
    const k = process.argv[i], v = process.argv[i + 1];
    if (!allowed.includes(k) || !v || v.startsWith("--") || Object.hasOwn(opts, k)) throw new Error(`unknown, repeated or missing option: ${k}`);
    opts[k] = v;
  }
  for (const k of allowed.slice(0, 5)) if (!opts[k]) throw new Error(`required: ${k}`);
  const vendored = fileURLToPath(new URL("./lib/freshness-001-sensitivity-registered/", import.meta.url));
  for (const [f, digest] of Object.entries(SOURCE_HASHES)) if (hash(fs.readFileSync(path.join(vendored, f))) !== digest) throw new Error(`registered scorer source hash mismatch: ${f}`);
  const run = path.resolve(opts["--run-dir"]), root = path.resolve(opts["--registered-root"]), out = path.resolve(opts["--out-dir"]);
  const read = f => fs.readFileSync(path.join(run, f));
  const input = { resultsBytes: read("results.json"), rawFiles: Object.fromEntries(RAW_FILES.map(f => [f, read(f)])),
    questionsABytes: fs.readFileSync(path.join(root, "docs/utility-v2/questions-A.json")),
    questionsBBytes: fs.readFileSync(path.join(root, "docs/utility-v2/questions-B.json")),
    codeManifestBytes: fs.readFileSync(path.join(root, "docs/freshness-001/D4-HASHES.txt")),
    runPin: { kind: "d4-code-manifest-sha256", value: opts["--run-pin"] }, duplicateKeyRule: opts["--duplicate-key-rule"] };
  const built = opts["--verify-supplement"] ? verifySensitivity(input, fs.readFileSync(path.resolve(opts["--verify-supplement"]))) : generateSensitivity(input);
  const files = { "sensitivity.json": built.sensitivityBytes, "run-binding.json": built.runBindingBytes, "sensitivity-provenance.json": built.provenanceBytes };
  for (const f of Object.keys(files)) if (fs.existsSync(path.join(out, f))) throw new Error(`refuses to overwrite: ${path.join(out, f)}`);
  fs.mkdirSync(out, { recursive: true });
  for (const [f, bytes] of Object.entries(files)) { fs.writeFileSync(path.join(out, f), bytes, { flag: "wx" }); console.log(`${hash(bytes)}  ${path.join(out, f)}`); }
  const nRep = new Set(built.duplicateKeyReplies.map(x => `${x.comparison}/${x.qid}/${x.consumer}/${x.judge}`)).size;
  console.log(`duplicate-key rule ${opts["--duplicate-key-rule"]}: ${built.duplicateKeyReplies.length} repeated key(s) with an identical value accepted, in ${nRep} judge repl(ies)`);
  console.log(`checked ${built.audit.cells.length} cells; complete=${built.audit.complete}; instrument_suspect=${built.audit.instrument_suspect}; data-only, no milestone credit`);
}
try { main(); } catch (e) { console.error(`FRESHNESS_SENSITIVITY_CLI: ${e.message}`); process.exitCode = 2; }
