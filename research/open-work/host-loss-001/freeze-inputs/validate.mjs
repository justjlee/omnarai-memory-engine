// Host loss milestone 1: check the freeze inputs with the instrument's own loaders. $0, offline.
//   node research/open-work/host-loss-001/freeze-inputs/validate.mjs research/open-work/host-loss-001/freeze-inputs/
import { readFileSync } from "node:fs";
import { parseStrictJson, checkValues, census, pinFor, loadGroupMap } from "../../../../scripts/lib/host-loss-core.mjs";
const d = process.argv[2];
if (!d) { process.stderr.write("usage: validate.mjs <freeze-inputs dir>/\n"); process.exit(2); }
const values = parseStrictJson(readFileSync(d + "values.json"), "values");
const files = parseStrictJson(readFileSync(d + "files.json"), "files");
const pop = new Map(JSON.parse(readFileSync(d + "population.json", "utf8")).files.map((e) => [e.file_id, e.canonical_url]));
console.log("checkValues errors:", checkValues(values).length);
const map = loadGroupMap(values.origin_redirect_map);
console.log("loadGroupMap groups:", [...map.groups].sort().join(","));
const all = census(files, { ...values, census: { mode: "all" } });
console.log("census(all) eligible", all.eligible.length, "excluded", JSON.stringify(all.excluded), "faults", all.faults.length);
const pins = {}; let bad = 0, amb = 0, nogrp = 0;
for (const f of all.eligible) {
  const p = pinFor(f, values.pin_policy); const k = p.source || p.invalid; pins[k] = (pins[k] || 0) + 1; if (p.invalid) bad++;
  const g = values.groups.per_file[f.file_id]; if (!g || ![g.canonical, ...g.hosting].every((x) => map.groups.has(x))) nogrp++;
  if (map.groupsOfPath([pop.get(f.file_id)]).ambiguous) amb++;
}
console.log("pinFor over all", all.eligible.length + ":", JSON.stringify(pins), "invalid", bad, "| per_file entries missing or unmapped", nogrp, "| canonical URL hosts unmapped", amb);
const s = census(files, values);
console.log("census(values) eligible", s.eligible.length, "excluded", JSON.stringify(s.excluded), "faults", s.faults.length);
const extra = Object.keys(values.groups.per_file).filter((k) => !files.files.some((f) => f.file_id === k)).length;
console.log("per_file ids not in the file list:", extra);
