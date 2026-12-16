#!/usr/bin/env node
// Rebuilds this folder's TEST-ONLY fixtures from the live-state rebuild instrument's own demonstrations (Round 42
// item 8A, Claude Duet (Anthropic, Claude)). It runs `node scripts/lsr-001.mjs demo <case>` in a checkout of the
// instrument (draft PR #323, branch claude-chat/live-state-rebuild-m1) for every case D1-D18, and copies, per case:
//   <case>.result.TEST-ONLY.json   the instrument's result file (lsr-result/4), byte for byte
//   <case>.derived.TEST-ONLY.json  its sealed derived file (lsr-derived/3), byte for byte
//   <case>.values.TEST-ONLY.json   the values the demo ran on: the case's `values` with instrument_sha256 set to the
//                                  script's own sha256, exactly as `demo` builds them (sorted-keys JSON + "\n")
// and INSTRUMENT.TEST-ONLY.json (the checkout's commit, the script's sha256, its RULE_ENGINE_COMMIT).
//
//   node scripts/fixtures/lsr-crediting/build-fixtures.mjs <instrument checkout> [<out dir>]
// With no out dir it writes to a temporary folder and says whether every file equals the committed one.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [checkout, outArg] = process.argv.slice(2);
if (!checkout) { console.error("usage: build-fixtures.mjs <instrument checkout> [<out dir>]"); process.exit(2); }
const out = outArg || mkdtempSync(path.join(tmpdir(), "lsr-fixtures-"));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v);
const script = path.join(checkout, "scripts/lsr-001.mjs");
const instrumentSha = sha(readFileSync(script));
const commit = execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"]).toString().trim();
const ruleEngineCommit = /export const RULE_ENGINE_COMMIT = "([0-9a-f]{40})"/.exec(readFileSync(script, "utf8"))[1];
const demos = path.join(checkout, "research/open-work/live-state-rebuild/demos");
const tmp = mkdtempSync(path.join(tmpdir(), "lsr-demo-"));
const written = [];
for (const f of readdirSync(demos).filter((f) => /^D\d+-.*\.TEST-ONLY\.json$/.test(f)).sort()) {
  const name = f.replace(/\.TEST-ONLY\.json$/, "");
  const res = path.join(tmp, `${name}.json`);
  execFileSync(process.execPath, [script, "demo", path.join(demos, f), "--out", res], { cwd: checkout, stdio: ["ignore", "ignore", "inherit"] });
  const fx = JSON.parse(readFileSync(path.join(demos, f), "utf8"));
  const files = {
    [`${name}.result.TEST-ONLY.json`]: readFileSync(res),
    [`${name}.derived.TEST-ONLY.json`]: readFileSync(`${res}.derived.json`),
    [`${name}.values.TEST-ONLY.json`]: Buffer.from(canon({ ...fx.values, instrument_sha256: instrumentSha }) + "\n"),
  };
  for (const [n, b] of Object.entries(files)) { writeFileSync(path.join(out, n), b); written.push(n); }
}
const inst = Buffer.from(JSON.stringify({ test_only: true, note: "TEST-ONLY: the instrument the demonstration fixtures were built with. Not milestone 1's frozen values.", instrument_commit: commit, instrument_path: "scripts/lsr-001.mjs", instrument_sha256: instrumentSha, rule_engine_commit: ruleEngineCommit }, null, 1) + "\n");
writeFileSync(path.join(out, "INSTRUMENT.TEST-ONLY.json"), inst); written.push("INSTRUMENT.TEST-ONLY.json");
if (!outArg) {
  const differ = written.filter((n) => !existsSync(path.join(HERE, n)) || sha(readFileSync(path.join(HERE, n))) !== sha(readFileSync(path.join(out, n))));
  console.log(`${written.length} files built in ${out}; ${differ.length ? `${differ.length} differ from the committed ones: ${differ.join(", ")}` : "every one equals the committed file byte for byte"}`);
  process.exit(differ.length ? 1 : 0);
}
console.log(`${written.length} files written to ${out}`);
