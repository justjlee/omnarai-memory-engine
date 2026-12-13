// crux-reconcile/1.0: rebuild the separation claim and this table's fingerprint. $0, no calls.
//   node research/open-work/crux-check/reconcile-v1/check-table.mjs
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const dir = path.dirname(fileURLToPath(import.meta.url));
const bytes = fs.readFileSync(path.join(dir, "TABLE.json"));
const t = JSON.parse(bytes);
const acc = Object.entries(t.predictions).filter(([k]) => k !== "note");
const cells = (a) => a[1].cells.flatMap((c) => c.split("/"));
let min = Infinity; const pairs = {};
for (let i = 0; i < acc.length; i++) for (let j = i + 1; j < acc.length; j++) {
  const a = cells(acc[i]), b = cells(acc[j]);
  if (a.length !== 16 || b.length !== 16) throw new Error("every account must predict 16 deciding cells");
  const d = a.filter((x, k) => x !== b[k]).length;
  pairs[acc[i][0] + acc[j][0]] = d; min = Math.min(min, d);
}
console.log(JSON.stringify(pairs));
console.log(`accounts ${acc.length}, minimum pair difference ${min} of 16 deciding cells`);
console.log(`TABLE.json sha256 ${createHash("sha256").update(bytes).digest("hex")}`);
if (min < 2) { console.error("FAIL: some pair of accounts differs in fewer than 2 cells"); process.exit(1); }
