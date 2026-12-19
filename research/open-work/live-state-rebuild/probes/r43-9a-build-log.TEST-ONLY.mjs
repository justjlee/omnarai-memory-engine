// Builds the timing log text from the harness's saved files (result + reads), one block per run.
import { readFileSync } from "node:fs";
const dir = process.argv[2];
const runs = process.argv.slice(3);
const s = (a, b) => ((Date.parse(b) - Date.parse(a)) / 1000).toFixed(3);
const out = [];
for (const name of runs) {
  const r = JSON.parse(readFileSync(`${dir}/${name}.result.TEST-ONLY.json`, "utf8"));
  const v = JSON.parse(readFileSync(`${dir}/${name}.values.TEST-ONLY.json`, "utf8"));
  const reads = JSON.parse(readFileSync(`${dir}/${name}.reads.TEST-ONLY.json`, "utf8"));
  for (const x of reads) if (x.phase !== "snapshot" && x.start >= r.snapshot_read_at) x.phase = "snapshot";
  const pre = reads.filter((x) => x.phase === "pre-seal"), snap = reads.filter((x) => x.phase === "snapshot");
  const cm = pre.filter((x) => x.url.startsWith("git-commit:"));
  const hit = (a) => a.filter((x) => x.cache === "HIT").length;
  const m = r.snapshot_minute_utc.replace("Z", ":00Z");
  out.push(`== ${name}: ${r.outcome} engine ${r.engine_version} minute ${r.snapshot_minute_utc} minute_mode ${r.minute_mode} fetch_event_commits ${v.fetch_event_commits} ==`);
  out.push(`started ${r.started_at} sealed ${r.sealed_at} snapshot ${r.snapshot_read_at} -> ${r.snapshot_done_at}`);
  out.push(`pre-seal ${s(r.started_at, r.sealed_at)} s (${pre.length} reads, ${hit(pre)} edge HIT${cm.length ? `; ${cm.length} commit check(s) ${(cm.reduce((a, x) => a + x.ms, 0) / 1000).toFixed(3)} s, status ${cm.map((x) => x.status).join(",")}` : ""}); wait ${s(r.sealed_at, r.snapshot_read_at)} s; snapshot ${s(r.snapshot_read_at, r.snapshot_done_at)} s, ended ${s(m, r.snapshot_done_at)} s into the minute (${snap.length} reads, ${hit(snap)} edge HIT)`);
  out.push(`rows ${r.rows.filter((x) => x.verdict === "EQUAL").length}/${r.rows.length} EQUAL; CL9 ${r.snapshot_check.filter((c) => c.same_state).length}/${r.snapshot_check.length}; CL10 ${r.events_reread_check.filter((c) => c.same_events).length}/${r.events_reread_check.length}; failures ${r.failures.length}; derived ${r.derived_sha256}`);
  for (const x of snap) out.push(`  ${x.start.slice(11, 23)} -> ${x.end.slice(11, 23)} ${String(x.ms).padStart(8)} ms ${x.status} ${x.cache ?? "-"} age ${x.age ?? "-"} ${x.url.replace("https://engine.omnarai.org", "")}`);
}
console.log(out.join("\n"));
