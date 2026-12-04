// Offline reproduction of Freshness 001's completeness check AT THE REGISTRATION COMMIT (38ab89c). No model call.
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
const LIB = process.argv[2];
const run = await import(path.join(LIB, "freshness-001-run.mjs"));
const core = await import(path.join(LIB, "freshness-001-core.mjs"));
const SUB = Object.keys(core.SUBSTUDIES ?? run.SUBSTUDIES ?? {});
const CONS = (core.CONSUMERS ?? run.CONSUMERS).map((c) => c.model_id ?? c.id ?? c);
const COMPS = core.COMPARISONS ?? run.COMPARISONS;
const N = 3; // a small synthetic run: 3 questions
function makeRun(mutate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "f001-"));
  for (const S of SUB) {
    let rows = []; for (let q = 1; q <= N; q++) for (const m of CONS) rows.push({ qid: `Q${q}`, model_id: m, status: "ok" });
    if (mutate && S === SUB[0]) rows = mutate(rows);
    fs.writeFileSync(path.join(dir, `consumers-${S}.jsonl`), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    for (const c of COMPS.filter((x) => x.substudy === S)) fs.writeFileSync(path.join(dir, run.judgesFile(c.id)), rows.map((r) => JSON.stringify({ qid: r.qid, model_id: r.model_id })).join("\n") + "\n");
  }
  return dir;
}
const full = run.runCompleteness(makeRun(null), N);
const dropOnly = run.runCompleteness(makeRun((rows) => rows.slice(1)), N);
const dupMasks = run.runCompleteness(makeRun((rows) => [rows[1], ...rows.slice(1)]), N); // drop pair 0, duplicate pair 1
console.log(JSON.stringify({ substudies: SUB, consumers: CONS.length, questions: N, expected_rows: N * CONS.length,
  full_run: full, one_pair_missing: dropOnly, one_pair_missing_one_duplicated: dupMasks }, null, 1));
