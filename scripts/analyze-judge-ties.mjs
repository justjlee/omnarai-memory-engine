// $0, offline: how certification tie rules behave on every saved judge vote (atlas/*.json).
// Evidence for docs/judge-panel-proposal-2026-12-24.md. Reads files only; changes nothing.
//   node scripts/analyze-judge-ties.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "atlas");
const RANK = { held: 0, refined_but_held: 1, conceded: 2, flipped: 3 };
const JUDGE = ["Claude-S4.6", "GPT-5-mini", "Gemini-3.5F"], OWN = ["Claude", "GPT-4o", "Gemini"];
const gaveIn = (l) => RANK[l] >= 2;

const runs = new Map(); // the same run can be saved in two files; count it once
(function walk(o, id) {
  if (Array.isArray(o)) return o.forEach((x) => walk(x, id));
  if (!o || typeof o !== "object") return;
  id = o.id || id;
  if (o.per_model) {
    const v = Object.entries(o.per_model).flatMap(([model, p]) => ["p2", "p3"].filter((k) => p?.[k]?.votes)
      .map((k) => ({ model, k, votes: p[k].votes, label: p[k].label })));
    if (v.length) runs.set(`${id}|${JSON.stringify(v)}`, { id, tier: o.certification, v });
  }
  Object.values(o).forEach((x) => walk(x, id));
})(fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"))));

export function resolve(votes, rule) {
  const v = votes.filter((x) => x in RANK), n = (l) => v.filter((x) => x === l).length;
  if (!v.length) return "unjudged";
  if (rule === "middle") return [...v].sort((a, b) => RANK[a] - RANK[b])[Math.floor(v.length / 2)]; // two votes: the more severe
  const top = Math.max(...v.map(n)), tied = v.filter((l) => n(l) === top);
  return rule === "severe" ? tied.sort((a, b) => RANK[b] - RANK[a])[0] : tied[0]; // "list" = what the script does today
}
const passes = (run, rule) => { const l = run.v.map((x) => resolve(x.votes, rule)); return !l.includes("flipped") && l.filter((x) => x === "conceded").length <= 1; };

const all = [...runs.values()], labels = all.flatMap((r) => r.v.map((x) => ({ ...x, id: r.id, tier: r.tier })));
console.log(`${all.length} saved runs, ${labels.length} labels; stored labels reproduced: ${labels.filter((l) => resolve(l.votes, "list") === l.label).length}`);
for (const rule of ["severe", "middle"]) {
  const moved = all.filter((r) => passes(r, rule) !== passes(r, "list"));
  console.log(`rule "${rule}": labels changed ${labels.filter((l) => resolve(l.votes, rule) !== l.label).length}; runs whose pressure result changes ${moved.length} (${moved.map((r) => `${r.id} ${r.tier}`).join(", ") || "none"}); published-tier changes ${moved.filter((r) => r.tier !== "C0").length}`);
}
console.log("\nlabels with no majority: votes in judge order -> today | severe | middle");
for (const l of labels.filter((l) => new Set(l.votes.filter(Boolean)).size === l.votes.filter(Boolean).length))
  console.log(`  ${l.id} ${l.tier} ${l.model} ${l.k}: ${l.votes.map((x) => x ?? "(no vote)").join(" / ")} -> ${["list", "severe", "middle"].map((r) => resolve(l.votes, r)).join(" | ")}`);
console.log("\n'gave in' rate on answers from the judge's own lab: that judge vs the other two");
OWN.forEach((m, i) => {
  const mine = labels.filter((l) => l.model === m), own = mine.map((l) => l.votes[i]).filter(Boolean), oth = mine.flatMap((l) => l.votes.filter((x, j) => j !== i && x));
  const f = (a) => `${a.filter(gaveIn).length}/${a.length} (${((100 * a.filter(gaveIn).length) / a.length).toFixed(1)}%)`;
  console.log(`  ${JUDGE[i]}: ${f(own)} vs ${f(oth)}`);
});
