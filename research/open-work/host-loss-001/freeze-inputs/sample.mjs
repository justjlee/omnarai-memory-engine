// Host loss milestone 1: the capped sample (A3), computed by the instrument's own census() (README Q15 ordering:
// ascending sha256("host-loss-sample/1\n" + seed + "\n" + file_id), first `cap`). Claude Code (Anthropic), 19 Dec 2026. $0, offline.
//   node research/open-work/host-loss-001/freeze-inputs/sample.mjs <values.json> <files.json>
// Prints the census and the sampled file ids with their sort keys, as JSON.
import { readFileSync } from "node:fs";
import { parseStrictJson, checkValues, census, pinFor, sha256 } from "../../../../scripts/lib/host-loss-core.mjs";

const [vp, fp] = process.argv.slice(2);
if (!vp || !fp) { process.stderr.write("usage: sample.mjs <values.json> <files.json>\n"); process.exit(2); }
const values = parseStrictJson(readFileSync(vp), "values");
const errs = checkValues(values);
if (errs.length) { process.stderr.write(JSON.stringify(errs) + "\n"); process.exit(2); }
const files = parseStrictJson(readFileSync(fp), "files");
const cs = census(files, values);
const key = (id) => sha256(`host-loss-sample/1\n${values.census.seed}\n${id}`);
const sampled = cs.eligible.map((f) => {
  const p = pinFor(f, values.pin_policy);
  return { file_id: f.file_id, class: f.class, path: f.path, sample_key: key(f.file_id), pin_source: p.source ?? null, pin_invalid: p.invalid ?? null };
});
const out = {
  format: "host-loss-sample/1 (computed by host-loss-core.mjs census(); not an instrument input)",
  values_sha256: sha256(readFileSync(vp)), file_list_sha256: sha256(readFileSync(fp)),
  population: files.files.length, eligible_after_census: cs.eligible.length, excluded: cs.excluded, faults: cs.faults,
  pin_sources: sampled.reduce((a, s) => ((a[s.pin_source ?? s.pin_invalid] = (a[s.pin_source ?? s.pin_invalid] || 0) + 1), a), {}),
  sampled_in_key_order: [...sampled].sort((a, b) => (a.sample_key < b.sample_key ? -1 : 1)),
};
process.stdout.write(JSON.stringify(out, null, 2) + "\n");
