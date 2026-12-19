// crux-reconcile/1.0 and the 1.2 proposal: rebuild the separation claim and the table's fingerprint. $0, no calls.
//   node research/open-work/crux-check/reconcile-v1/check-table.mjs [path/to/TABLE.json] [--exclude F4,F4b]
// Prints the pair distances over every deciding cell (2 per column) and over the SCORED cells: the deciding cells of
// columns not marked `"scored": false` and not named in --exclude. Exits 1 if any pair differs in fewer than 2 cells
// on either count, or if a table that names a crux value on any column leaves one out.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

/** Pair distances of a parsed table over the given column ids (all columns if omitted). */
export function distances(t, colIds) {
  const cols = t.prompts.columns.map((c) => c.id);
  const use = colIds ?? cols;
  for (const id of use) if (!cols.includes(id)) throw new Error(`unknown column ${id}`);
  const acc = Object.entries(t.predictions).filter(([k]) => k !== "note");
  const cellsOf = ([name, a]) => {
    if (!Array.isArray(a.cells) || a.cells.length !== cols.length) throw new Error(`account ${name}: ${a.cells?.length} columns predicted for ${cols.length}`);
    return use.flatMap((id) => a.cells[cols.indexOf(id)].split("/"));
  };
  const pairs = {};
  let min = Infinity;
  for (let i = 0; i < acc.length; i++) for (let j = i + 1; j < acc.length; j++) {
    const a = cellsOf(acc[i]), b = cellsOf(acc[j]);
    const d = a.filter((x, k) => x !== b[k]).length;
    pairs[acc[i][0] + acc[j][0]] = d;
    min = Math.min(min, d);
  }
  return { accounts: acc.length, cells: use.length * 2, pairs, min, closest: Object.keys(pairs).filter((k) => pairs[k] === min) };
}

/** The scored columns: not marked scored:false, not excluded. */
export function scoredColumns(t, exclude = []) {
  const cols = t.prompts.columns.map((c) => c.id);
  for (const id of exclude) if (!cols.includes(id)) throw new Error(`--exclude: unknown column ${id}`);
  return t.prompts.columns.filter((c) => c.scored !== false && !exclude.includes(c.id)).map((c) => c.id);
}

/** Columns missing a crux value, when the table names one on any column. */
export function missingCruxValue(t) {
  const cols = t.prompts.columns;
  return cols.some((c) => "crux_value" in c) ? cols.filter((c) => !["TRUE", "FALSE"].includes(c.crux_value)).map((c) => c.id) : [];
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const argv = process.argv.slice(2);
  const ex = argv.indexOf("--exclude");
  const exclude = ex >= 0 ? (argv[ex + 1] || "").split(",").filter(Boolean) : [];
  const file = argv.find((a, i) => !a.startsWith("--") && !(ex >= 0 && i === ex + 1)) || path.join(path.dirname(fileURLToPath(import.meta.url)), "TABLE.json");
  const bytes = fs.readFileSync(file);
  const t = JSON.parse(bytes);
  const all = distances(t);
  console.log(JSON.stringify(all.pairs));
  console.log(`accounts ${all.accounts}, minimum pair difference ${all.min} of ${all.cells} deciding cells`);
  const sc = scoredColumns(t, exclude);
  const s = distances(t, sc);
  const off = t.prompts.columns.map((c) => c.id).filter((id) => !sc.includes(id));
  console.log(`scored columns ${sc.join(" ")}${off.length ? `; not scored ${off.join(" ")}` : ""}`);
  console.log(JSON.stringify(s.pairs));
  console.log(`minimum pair difference over scored cells ${s.min} of ${s.cells} (${s.closest.join(", ")})`);
  const crux = t.prompts.columns.filter((c) => "crux_value" in c);
  if (crux.length) console.log(`crux value assumed per column: ${t.prompts.columns.map((c) => `${c.id}=${c.crux_value ?? "MISSING"}`).join(" ")}`);
  console.log(`${path.basename(file)} sha256 ${createHash("sha256").update(bytes).digest("hex")}`);
  let bad = false;
  const miss = missingCruxValue(t);
  if (miss.length) { console.error(`FAIL: no crux value on ${miss.join(" ")}`); bad = true; }
  if (all.min < 2) { console.error("FAIL: some pair of accounts differs in fewer than 2 cells"); bad = true; }
  if (s.min < 2) { console.error(`FAIL: over scored cells, ${s.closest.join(", ")} differ in fewer than 2 cells`); bad = true; }
  if (bad) process.exit(1);
}
