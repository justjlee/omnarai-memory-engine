#!/usr/bin/env node
// One-time rebuild of the engine's traffic history (2026-12-15).
//
// Why: the aggregate log (telemetry/access-log.json) was wiped on 2026-09-22 and
// again on 2026-12-09 (a failed read was saved over it as an empty log), so
// /visitors' engine history started on 2026-12-09. The per-event files were
// never touched: every day from 2026-07-18 is recomputed from them into its own
// record (telemetry/daily/<day>.json) by rebuildDay() in api/_telemetry.js.
// Counts from before the event files began exist only in the 2026-07-18 backup;
// they are stored once as the legacy record.
//
// Usage:
//   node scripts/rebuild-telemetry-history.mjs --env <file> --backup <access-log.json>            # dry run
//   node scripts/rebuild-telemetry-history.mjs --env <file> --backup <access-log.json> --apply    # store
//   ... --from 2026-07-18 --to 2026-12-15   (default: 2026-07-18 → today, UTC)
// The env file needs BLOB_READ_WRITE_TOKEN and PRIVATE_BLOB_READ_WRITE_TOKEN (vercel env pull).
import { readFileSync } from "fs";

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const APPLY = args.includes("--apply");

const envFile = opt("--env");
if (envFile) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (!m || !/BLOB/.test(m[1])) continue;
    process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "").replace(/\\n$/, "").trim();
  }
}
const { rebuildDay, writeLegacyHistory } = await import("../api/_telemetry.js");
const { list } = await import("../api/_blob.js");

const FIRST_DAY = "2026-07-18";
const from = opt("--from", FIRST_DAY);
const to = opt("--to", new Date().toISOString().slice(0, 10));

// ── legacy: everything in the backup that is not on 2026-07-18 ─────────────────
const backupPath = opt("--backup");
let extraFor0718 = [];
if (backupPath) {
  const b = JSON.parse(readFileSync(backupPath, "utf8"));
  const recent = b.recent || [];
  const onFirst = recent.filter((e) => e.at.startsWith(FIRST_DAY));
  if (onFirst.length !== recent.length) throw new Error("backup recent[] holds days other than 2026-07-18; legacy split unsafe");
  const minus = (all, field) => {
    const o = { ...(all || {}) };
    for (const e of onFirst) {
      const k = field(e);
      if (k && o[k]) o[k] -= 1;
    }
    for (const k of Object.keys(o)) if (o[k] <= 0) delete o[k];
    return o;
  };
  const legacy = {
    version: 1,
    through: "2026-07-17",
    source: "omnarai-backups/2026-07-18T22-26-45-739Z/telemetry/access-log.json, minus its 2026-07-18 events",
    note: "Engine traffic from 2026-06-16 to 2026-07-17, before per-event files existed. Totals only (no per-day split survives); counts are a lower bound (the aggregate lost events to races).",
    firstExternalAt: b.firstExternalAt,
    firstExternal: b.firstExternal,
    totals: { logged: Math.max(0, (b.totals?.logged || 0) - onFirst.length) },
    byCategory: minus(b.byCategory, (e) => e.category),
    byEndpoint: minus(b.byEndpoint, (e) => e.endpoint),
    byCountry: minus(b.byCountry, (e) => e.country),
  };
  // 2026-07-18 before the first event file: only the backup saw those calls.
  const page = await list({ prefix: `telemetry/events/${FIRST_DAY}/`, limit: 1000 });
  const firstFile = page.blobs.map((x) => x.pathname.split("/").pop()).sort()[0] || "";
  const firstAt = firstFile.replace(/^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z.*$/, "$1T$2:$3:$4.$5Z");
  extraFor0718 = onFirst.filter((e) => e.at < firstAt);
  console.log(`legacy (to 2026-07-17): ${legacy.totals.logged} calls, first outside call ${legacy.firstExternalAt}`);
  console.log(`2026-07-18 before the first event file (${firstAt}): ${extraFor0718.length} calls from the backup`);
  if (APPLY) await writeLegacyHistory(legacy);
}

// ── every day from its event files ───────────────────────────────────────────
const days = [];
for (let t = Date.parse(from + "T00:00:00Z"); t <= Date.parse(to + "T00:00:00Z"); t += 86400000) days.push(new Date(t).toISOString().slice(0, 10));

let sum = 0, bad = [];
const started = Date.now();
for (const day of days) {
  const r = await rebuildDay(day, { write: APPLY, extraEvents: day === FIRST_DAY ? extraFor0718 : [] });
  if (!r.ok) { bad.push(`${day}: ${r.reason}`); console.log(`${day}  NOT STORED  ${r.reason}`); continue; }
  sum += r.total;
  const mon = r.byCategory.monitor || 0;
  console.log(`${day}  ${String(r.total).padStart(5)} calls  (${String(r.total - mon).padStart(5)} without monitors, ${r.distinctVisitors} sources)${APPLY ? "  stored" : ""}`);
}
console.log(`\n${days.length} days, ${sum} calls, ${bad.length} not stored, ${((Date.now() - started) / 1000).toFixed(0)}s${APPLY ? "" : "  (dry run: nothing stored)"}`);
process.exit(bad.length ? 1 : 0);
