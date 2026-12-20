// Writes the before/after verdict table (round 47 item 8A (a)) from the JSON files verdicts.mjs wrote.
// Usage: node before-after.mjs <before.json> <rebased-unaligned.json> <aligned.json> <after-readers.json> <out.md>
import { readFileSync, writeFileSync } from "node:fs";
const [b, u, a, r, out] = process.argv.slice(2);
const L = (f) => JSON.parse(readFileSync(f, "utf8"));
const B = L(b), U = L(u), A = L(a), Rr = L(r);
const same = (x, y) => JSON.stringify([x.verdict, x.reasons, x.rows]) === JSON.stringify([y.verdict, y.reasons, y.rows]);
let md = `# Host loss capture step: the 34 HLC fixtures' verdicts before and after the move onto #370 (round 47 item 8A)\n\n`;
md += `Columns: at 5005d3b on #363 b17d315 (instrument ${B.instrument_sha256.slice(0, 8)}...); rebased onto #370 bce07fd, fixtures not yet re-aligned (instrument ${U.instrument_sha256.slice(0, 8)}...); re-aligned to #369's owners {name, family} and the two permissions (commit 458366b); after the readers (this branch's head). "Reasons" are #370's receipt reason codes; rows are compared too.\n\n`;
md += `| Fixture | 5005d3b on b17d315 | rebased, not re-aligned | re-aligned (458366b) | after the readers | changed? |\n|---|---|---|---|---|---|\n`;
let changed = 0;
for (let i = 0; i < B.fixtures.length; i++) {
  const x = B.fixtures[i], y = U.fixtures[i], z = A.fixtures[i], w = Rr.fixtures[i];
  const c = !(same(x, z) && same(x, w)); if (c) changed++;
  const f = (q) => `${q.verdict} (${q.reasons.join(", ")})`;
  md += `| ${x.id} | ${f(x)} | ${f(y)} | ${f(z)} | ${f(w)} | ${c ? "CHANGED" : "no"} |\n`;
}
md += `\nVerdict, reason codes and rows changed for ${changed} of ${B.fixtures.length} fixtures. Before re-alignment every fixture was refused by #370's checkValues (owners as bare names: WRONG_TYPE; capture_permission_builder_family and capture_permission_runner_family missing: MISSING_VALUE).\n`;
writeFileSync(out, md);
console.log(`changed ${changed} of ${B.fixtures.length}`);
