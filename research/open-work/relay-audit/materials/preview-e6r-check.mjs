// Preview check (not the selection): E6 with the rule reading for C07, C08, C09 through the selection script's own
// runAndCensus, with the curator's census numbers (DL-0107) and K 10, share 0.5 (DL-0106).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const R = new URL("../../../../", import.meta.url).pathname;   // the repository root
const { runAndCensus } = await import(R + "scripts/lib/relay-audit-select.mjs");
const M = JSON.parse(readFileSync(R + "research/open-work/relay-audit/materials/MATERIALS-PART-PY.json", "utf8"));
const census = { seed: "relay-audit-census|4c253dc70687011b09f6eba9bc76cd75cdd1ee87a818d86f3af29a2b76149f1b", sample: 600, maxExposureRate: 0.25, timeoutMs: 5000, share: 0.5 };
for (const id of ["C07", "C08", "C09"]) {
  const row = M.rows.find((r) => r.id === id), dir = R + "research/open-work/relay-audit/materials/";
  const source = readFileSync(dir + row.runnable.path, "utf8"), reading = readFileSync(dir + row.reading.path, "utf8");
  for (const withReading of [false, true]) {
    const w = await runAndCensus({ id, language: "python", source, entry: row.entry, schema: row.schema, census, reading: withReading ? { text: reading, function: row.reading.function } : null });
    if (w.readingError || !w.census) { console.log(id, withReading ? "E6R" : "E6", "ERROR", w.readingError || w.e3.reason); continue; }
    const c = w.census;
    console.log(id, withReading ? "E6R (with reading)" : "E6  (no reading)  ", "largest K at 0.5:", c.max_K_by_table_share["0.5"], "| usable", withReading ? c.totals.usable_rule_agreeing : c.totals.usable, "of", c.totals.sites, "sites", withReading ? `| oracle-agreeing inputs ${JSON.stringify(c.oracle_agreeing_inputs)}` : "");
  }
}
