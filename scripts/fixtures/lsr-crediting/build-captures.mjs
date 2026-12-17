#!/usr/bin/env node
// Builds this folder's TEST-ONLY capture evidence (lsr-capture/1) for Dot's round 43 B3 (Round 43, Claude Code for xz;
// curator-prompted; initiated by xz). $0: the instrument's own fixture network, no engine call, no model call.
//
// Why: the instrument at 47591e7 (draft PR #323) writes, for CL9 and CL10, only hashes into its result file
// (snapshot_check[].snapshot_sha256, the engine's own hash of its projection, copied from the packet; and
// events_reread_check[].view_sha256, the sha256 of the sorted-keys JSON of the second events read). It writes neither
// the snapshot packets nor the second events reads. The converter (scripts/lib/lsr-crediting.mjs) now refuses a result
// without them. A capture file holds, per sampled problem and in the derived file's order, the snapshot packet and
// the CL10 second events read exactly as the run read them (parsed JSON).
//
// What it writes, per case:
//   <case>.capture.TEST-ONLY.json   for every demo whose answer is PASS or FAIL: the instrument's runOnce is run on the
//                                   demo's own fixture network through a recording network, and the LAST read of each
//                                   problem's packet and events view (the snapshot read and CL10's second read) is
//                                   kept. The run's result must equal the committed demo result byte for byte.
//   resealed/<case>-resealed.{result,derived,values,capture}.TEST-ONLY.json
//                                   D2 and D14 again, with the served packet's snapshot_sha256 recomputed AFTER the
//                                   demo's edit (the demos edit the served packet after the engine hashed it, so their
//                                   packets do not re-hash and the converter refuses them). Result and derived come
//                                   from `node scripts/lsr-001.mjs demo` on that case, exactly as build-fixtures.mjs.
//   ledger-chains/first-pass/attempt-1.capture.TEST-ONLY.json, ledger-chains/rerun-pass/attempt-2.capture.TEST-ONLY.json
//                                   both chains' PASS attempts ran on D1's fixture network (capture-ledger-chains.mjs),
//                                   so their reads are D1's; run_id, attempt and minute are the chain result's.
//
//   node scripts/fixtures/lsr-crediting/build-captures.mjs <instrument checkout> [<out dir>]
// With no out dir it writes to a temporary folder and says whether every file equals the committed one.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [checkout, outArg] = process.argv.slice(2);
if (!checkout) { console.error("usage: build-captures.mjs <instrument checkout> [<out dir>]"); process.exit(2); }
const out = path.resolve(outArg || mkdtempSync(path.join(tmpdir(), "lsr-captures-")));
const L = await import(pathToFileURL(path.resolve(checkout, "scripts/lsr-001.mjs")).href);
const SHA = L.instrumentSha256();
const sha = (b) => createHash("sha256").update(b).digest("hex");
const demos = path.resolve(checkout, "research/open-work/live-state-rebuild/demos");
const NOTE = "TEST-ONLY capture evidence: the snapshot packet and the CL10 second events read of each sampled problem, as the instrument's own fixture network served them (build-captures.mjs). Not a run.";
const written = [];
const put = (rel, bytes) => { const f = path.join(out, rel); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, bytes); written.push(rel); };
const doc = (o) => Buffer.from(L.canonicalJSON(o) + "\n");

// One runOnce on a fixture network; returns the result and the last packet and events read of each problem.
async function recorded(fx) {
  const log = [];
  const inner = L.fixtureNet(fx);
  const net = async (url) => { const r = await inner(url); log.push({ url, ...r }); return r; };
  const dir = mkdtempSync(path.join(tmpdir(), "lsr-cap-"));
  const res = await L.runOnce({ net, values: { ...fx.values, instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath: path.join(dir, "d.json"), now: () => fx.clock, ledgerDir: null });
  const last = (url) => { const r = log.filter((x) => x.url === url).at(-1); if (!r || r.status !== 200) throw new Error(`no 200 read of ${url}`); return JSON.parse(r.text); };
  const derived = JSON.parse(readFileSync(path.join(dir, "d.json"), "utf8"));
  const problems = derived.problems.map((p) => ({ id: p.id, packet: last(`${L.ENGINE}/api/open-work?id=${p.id}`), events_view: last(`${L.ENGINE}/api/open-work?id=${p.id}&events=1`) }));
  return { res, problems };
}
const capture = (r, problems) => ({ schema: "lsr-capture/1", test_only: true, note: NOTE, run_id: r.run_id, attempt: r.attempt, snapshot_minute_utc: r.snapshot_minute_utc, problems });

// 1. Every PASS or FAIL demo, as committed.
for (const f of readdirSync(demos).filter((f) => /^D\d+-.*\.TEST-ONLY\.json$/.test(f)).sort()) {
  const name = f.replace(/\.TEST-ONLY\.json$/, "");
  const fx = JSON.parse(readFileSync(path.join(demos, f), "utf8"));
  const { res, problems } = await recorded(fx);
  if (res.outcome === "INCONCLUSIVE") continue;
  const committed = readFileSync(path.join(HERE, `${name}.result.TEST-ONLY.json`));
  const again = doc({ ...res, case: fx.case, expected: fx.expected, as_expected: res.outcome === fx.expected });
  if (sha(again) !== sha(committed)) throw new Error(`${name}: the recorded run's result is not the committed demo result`);
  put(`${name}.capture.TEST-ONLY.json`, doc(capture(res, problems)));
}

// 2. D2 and D14 with each served packet re-sealed after the demo's edit.
const tmp = mkdtempSync(path.join(tmpdir(), "lsr-reseal-"));
for (const name of ["D2-one-field-differs", "D14-engine-changed"]) {
  const fx = JSON.parse(readFileSync(path.join(demos, `${name}.TEST-ONLY.json`), "utf8"));
  for (const [url, r] of Object.entries(fx.network)) {
    if (!/\/api\/open-work\?id=[^&]+$/.test(url) || Array.isArray(r) || !r.body || typeof r.body !== "object") continue;
    const { snapshot_sha256, next_action, next_action_from, ...projection } = r.body; // eslint-disable-line no-unused-vars
    r.body.snapshot_sha256 = L.sha256(L.canonicalJSON(projection));
  }
  fx.case = `${fx.case} [round 43 B3: the served packet re-sealed after the edit, as an engine serving that projection would]`;
  const re = `${name}-resealed`;
  const caseFile = path.join(tmp, `${re}.TEST-ONLY.json`);
  writeFileSync(caseFile, JSON.stringify(fx));
  const res = path.join(tmp, `${re}.json`);
  execFileSync(process.execPath, [path.resolve(checkout, "scripts/lsr-001.mjs"), "demo", caseFile, "--out", res], { cwd: path.resolve(checkout), stdio: ["ignore", "ignore", "inherit"] });
  put(`resealed/${re}.result.TEST-ONLY.json`, readFileSync(res));
  put(`resealed/${re}.derived.TEST-ONLY.json`, readFileSync(`${res}.derived.json`));
  put(`resealed/${re}.values.TEST-ONLY.json`, doc({ ...fx.values, instrument_sha256: SHA }));
  const { res: r2, problems } = await recorded(fx);
  if (r2.outcome !== "FAIL") throw new Error(`${re}: ${r2.outcome}, expected FAIL`);
  put(`resealed/${re}.capture.TEST-ONLY.json`, doc(capture(r2, problems)));
}

// 3. The two ledger chains' PASS attempts (D1's network).
const d1 = await recorded(JSON.parse(readFileSync(path.join(demos, "D1-match.TEST-ONLY.json"), "utf8")));
for (const [chain, n] of [["first-pass", 1], ["rerun-pass", 2]]) {
  const r = JSON.parse(readFileSync(path.join(HERE, "ledger-chains", chain, `attempt-${n}.result.TEST-ONLY.json`), "utf8"));
  put(`ledger-chains/${chain}/attempt-${n}.capture.TEST-ONLY.json`, doc(capture(r, d1.problems)));
}

if (!outArg) {
  const differ = written.filter((n) => !existsSync(path.join(HERE, n)) || sha(readFileSync(path.join(HERE, n))) !== sha(readFileSync(path.join(out, n))));
  console.log(`${written.length} files built in ${out}; ${differ.length ? `${differ.length} differ from the committed ones: ${differ.join(", ")}` : "every one equals the committed file byte for byte"}`);
  process.exit(differ.length ? 1 : 0);
}
console.log(`${written.length} files written to ${out}`);
