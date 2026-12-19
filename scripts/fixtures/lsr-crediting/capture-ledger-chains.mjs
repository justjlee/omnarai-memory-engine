#!/usr/bin/env node
// Captures two TEST-ONLY run-ledger chains written by the live-state rebuild instrument itself (Round 43 item 8A,
// Claude Duet (Anthropic, Claude); curator-prompted; initiated by xz). $0: the instrument's own fixture network, no
// engine call. It imports scripts/lsr-001.mjs from a checkout of the instrument (draft PR #323 at 47591e7) and calls
// runOnce with a run ledger (B1), the way its own tests chain runs ([CL12], [F10-B1]):
//   ledger-chains/first-pass/  D1 as attempt 1 (PASS), one registered run (singleChain)
//   ledger-chains/rerun-pass/  D1 with one events read answering 503 as attempt 1 (INCONCLUSIVE), then D1 at the next
//                              minute as the one re-run (attempt 2, PASS), one registered run (singleChain)
// Each chain folder holds the result, derived and values file of every attempt and runs/ (the ledger, as written).
// run_id is a fresh random UUID on every capture, so a re-capture differs from the committed files in run_id and in
// every sha256 that covers it; the converter's tests read the committed capture.
//
//   node scripts/fixtures/lsr-crediting/capture-ledger-chains.mjs <instrument checkout> [<out dir>]
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [checkout, outArg] = process.argv.slice(2);
if (!checkout) { console.error("usage: capture-ledger-chains.mjs <instrument checkout> [<out dir>]"); process.exit(2); }
const out = path.resolve(outArg || mkdtempSync(path.join(tmpdir(), "lsr-chains-")));
const L = await import(pathToFileURL(path.resolve(checkout, "scripts/lsr-001.mjs")).href);
const { readFileSync } = await import("node:fs");
const demos = path.resolve(checkout, "research/open-work/live-state-rebuild/demos");
const load = (name) => JSON.parse(readFileSync(path.join(demos, `${name}.TEST-ONLY.json`), "utf8"));
const SHA = L.instrumentSha256();
const VIEW_B = `${L.ENGINE}/api/open-work?id=OMN-WORK-1790000000002-0000000b&events=1`;

async function attempt(dir, n, fx, { values = {}, clock = fx.clock, rerunOf = null } = {}) {
  const v = { ...fx.values, ...values, instrument_sha256: SHA };
  process.chdir(dir);
  const res = await L.runOnce({ net: L.fixtureNet(fx), values: v, testOnly: true, instrumentSha: SHA, derivedPath: `attempt-${n}.derived.TEST-ONLY.json`, rerunOf, now: () => clock, ledgerDir: "runs", singleChain: true });
  L.writeResult(`attempt-${n}.result.TEST-ONLY.json`, res);
  writeFileSync(`values-${n}.TEST-ONLY.json`, L.canonicalJSON(v) + "\n");
  return res;
}
const fresh = (name) => { const d = path.join(out, "ledger-chains", name); if (existsSync(d)) throw new Error(`${d} exists: capture into an empty folder`); mkdirSync(d, { recursive: true }); return d; };

const a = await attempt(fresh("first-pass"), 1, load("D1-match"));
const broken = load("D1-match"); broken.network[VIEW_B] = { status: 503, body: {} };
const dir2 = fresh("rerun-pass");
const b1 = await attempt(dir2, 1, broken);
const b2 = await attempt(dir2, 2, load("D1-match"), { values: { snapshot_minute_utc: "2026-12-15T15:01Z", decided_at: "2026-12-15T15:00:30Z" }, clock: "2026-12-15T15:01:05.000Z", rerunOf: b1 });
const note = { test_only: true, note: "TEST-ONLY: run-ledger chains written by the instrument's own runOnce (fixture network). run_id is random on every capture.", instrument_commit: (await import("node:child_process")).execFileSync("git", ["-C", path.resolve(checkout), "rev-parse", "HEAD"]).toString().trim(), instrument_sha256: SHA, chains: { "first-pass": [a.outcome], "rerun-pass": [b1.outcome, b2.outcome] } };
writeFileSync(path.join(out, "ledger-chains", "CHAINS.TEST-ONLY.json"), JSON.stringify(note, null, 1) + "\n");
console.log(`captured in ${path.join(out, "ledger-chains")}: first-pass ${a.outcome} (${a.run_id}); rerun-pass ${b1.outcome} then ${b2.outcome} (${b2.run_id})${outArg ? "" : ` (not ${HERE})`}`);
