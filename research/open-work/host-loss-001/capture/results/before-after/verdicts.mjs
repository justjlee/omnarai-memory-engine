// Per-fixture verdict and reason codes of a checkout's capture rehearsal (or the refusal each fixture hits).
// Usage: node verdicts.mjs <repo root> <out.json>
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const root = process.argv[2];
const core = await import(pathToFileURL(`${root}/scripts/lib/host-loss-core.mjs`).href);
const fx = await import(pathToFileURL(`${root}/scripts/lib/host-loss-capture-fake-network.mjs`).href);
const rh = await import(pathToFileURL(`${root}/scripts/lib/host-loss-capture-rehearsal.mjs`).href);
const ins = core.instrumentSha256();
const out = [];
for (const f of fx.FIXTURES.filter((x) => /^HLC-/.test(x.id))) {
  try {
    const r = await rh.runFixture(f, ins);
    out.push({ id: f.id, verdict: r.receipt.verdict, reasons: [...new Set(r.receipt.reasons.map((x) => x.code))].sort(), rows: Object.fromEntries(r.receipt.rows.map((x) => [`${x.file_id}/${x.removed_group}`, x.outcome])) });
  } catch (e) { out.push({ id: f.id, verdict: "REFUSED", reasons: [e.code || e.name], detail: String(e.detail || e.message).slice(0, 160) }); }
}
writeFileSync(process.argv[3], JSON.stringify({ instrument_sha256: ins.sha256, fixtures: out }, null, 1) + "\n");
console.log(out.map((x) => `${x.id} ${x.verdict} ${x.reasons.join(",")}`).join("\n"));
