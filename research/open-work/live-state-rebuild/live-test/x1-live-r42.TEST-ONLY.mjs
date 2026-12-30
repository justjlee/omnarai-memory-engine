// TEST-ONLY (round 42 item 9A (c), Claude chat): rule/3 = engine index row = engine packet, on the LIVE engine.
// Reads a live-test result (its rows carry rule/3's derived value and the CL9-checked packet's value) and the sealed
// derived file beside it, then reads the live index once and takes each sampled problem's row triple the way the
// instrument's liveTriple() does. Prints one line per problem and field: rule/3 | packet | index row | all equal.
// Not the registered run and not a result. Run from the repository root:
//   node research/open-work/live-state-rebuild/live-test/x1-live-r42.TEST-ONLY.mjs <result.TEST-ONLY.json>
import { readFileSync } from "node:fs";
import * as L from "../../../../scripts/lsr-001.mjs";

const file = process.argv[2];
if (!file || !/TEST-ONLY/.test(file)) { console.error("usage: x1-live-r42.TEST-ONLY.mjs <result.TEST-ONLY.json>"); process.exit(2); }
const result = L.strictParse(readFileSync(file, "utf8"), file);
const derivedText = readFileSync(`${file}.derived.json`, "utf8");
if (L.sha256(derivedText) !== result.derived_sha256) { console.error("the derived file does not match the result's derived_sha256"); process.exit(2); }
const derived = L.strictParse(derivedText, "derived");
const r = await fetch(`${L.ENGINE}/api/open-work`, { headers: { "x-omnarai-self": "1", accept: "application/json" } });
const index = L.strictParse(await r.text(), "index", L.Incomplete);
const health = await (await fetch(`${L.ENGINE}/api/health`, { headers: { "x-omnarai-self": "1" } })).json();
const rows = new Map(index.problems.map((p) => [p.id, p]));
let n = 0, equal = 0;
console.log(`engine ${health.version} · result ${result.outcome} · rule ${result.rule} at ${result.rule_engine_commit}`);
console.log("problem | field | rule/3 (derived file) | packet (result row) | index row | all equal");
for (const p of derived.problems) {
  const row = rows.get(p.id);
  const idx = row ? L.liveTriple(row) : null;
  for (const f of result.fields || ["milestones", "next_action", "live_claims"]) {
    const res = result.rows.find((x) => x.problem === p.id && x.field === f);
    const a = p.triple[f], b = res?.live, c = idx ? idx[f] : "absent";
    const ok = a === b && b === c;
    n++; if (ok) equal++;
    console.log(`${p.id} | ${f} | ${a} | ${b} | ${c} | ${ok ? "yes" : "NO"}`);
  }
}
console.log(`${equal} of ${n} fields: rule/3 = packet = index row`);
