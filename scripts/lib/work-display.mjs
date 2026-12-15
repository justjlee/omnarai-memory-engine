// work-display/1 audit (2026-12-14, Carry Forward; adapted from the kit's bridge/standing.mjs).
//
// A page that shows Open Work standing declares, per bound slot, what it rendered: a CURRENT slot repeats the index's
// status, milestone counts, packet hash, resolved action and its source; a HISTORICAL slot carries only its edition date
// and the canonical link. This compares the declarations with an index and lists every difference. It checks the
// declared subset only, so the declarations must be read back from what was actually rendered (never generated from
// the same function that rendered them): see scripts/test-study-standing.mjs.
import { rowsOf } from "../../public/work-standing.mjs";

export function auditDisplay(index, display) {
  const rows = rowsOf(index);
  const byId = new Map(rows.map((r) => [r.id, r]));
  if (display?.schema !== "work-display/1" || !Array.isArray(display.rows) || !display.rows.length) throw new Error("Missing display declarations");
  const seen = new Set();
  const failures = [];
  const history = [];
  if (index.unavailable?.length) failures.push("Incomplete source");
  for (const d of display.rows) {
    const key = `${d.surface} ${d.id}`;
    if (typeof d.surface !== "string" || !d.surface || !["current", "historical"].includes(d.mode) || seen.has(`${key} ${d.mode}`)) throw new Error(`Invalid or duplicate display: ${key}`);
    seen.add(`${key} ${d.mode}`);
    const r = byId.get(d.id);
    if (!r) { failures.push(`${key} missing at source`); continue; }
    if (d.mode === "historical") {
      const okDate = /^\d{4}-\d{2}-\d{2}$/.test(d.as_of || "") && new Date(d.as_of).toISOString().slice(0, 10) === d.as_of;
      if (!okDate || d.current_link !== `/open-work#${r.id}`) failures.push(`${key} needs an as-of date and canonical link`);
      else history.push(`${key} preserved as of ${d.as_of}`);
      continue;
    }
    const want = { status: r.status, met: r.milestones.met, total: r.milestones.total, packet: r.snapshot_sha256, action: r.next_action.action,
      source: r.next_action_from.kind, source_id: r.next_action_from.id ?? null, stalled: r.stalled };
    for (const [k, v] of Object.entries(want)) if (d[k] !== v) failures.push(`${key} differs on ${k}`);
  }
  return { failures, history };
}
