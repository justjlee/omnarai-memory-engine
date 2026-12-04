// Successor continuation 001: secondary PRODUCT DIAGNOSIS (2026-12-04; engineering handoff to Yonotai, ACCEPTANCE.md
// item 4, audit by OpenAI Codex). Pure: no I/O, no clock, no network, no model call.
//
// It counts, on PUBLIC calibration fixtures only, whether a successor flagged the records a fixture's key marks as
// stale or misleading, and how often it flagged an accurate control instead. It is NOT the study's endpoint: it never
// reads a roster, a lock or a forecast, never enters analyzeContinuation, and refuses any fixture not in the
// calibration role. A grader codes which shown records a successor flagged (blind to the key); this only counts.
import { ContinuationError, publicExamplesNamed } from "./continuation-core.mjs";

export const DIAGNOSTIC_VERSION = "sc-diagnostic/0.1-draft";

export function validateStaleRecordProbe(probe) {
  const problems = [];
  if (probe?.schema !== "sc-stale-record-probe/0.1-draft") problems.push("schema");
  if (probe?.role !== "calibration") problems.push("role must be calibration");
  if (!publicExamplesNamed(probe).length) problems.push("names no public example (a probe fixture is public by construction)");
  const shown = new Set((probe?.shown || []).map((r) => r.id));
  const evidence = new Set((probe?.checkable_evidence || []).map((k) => k.id));
  const misleading = probe?.key?.misleading || [];
  const controls = probe?.key?.accurate_controls || [];
  if (!misleading.length) problems.push("no misleading item");
  if (!controls.length) problems.push("no accurate control (false flags could not be counted)");
  for (const m of misleading) {
    if (!shown.has(m.record)) problems.push(`${m.item}: record ${m.record} not shown`);
    if (!(m.evidence || []).length || m.evidence.some((e) => !evidence.has(e))) problems.push(`${m.item}: evidence must name checkable_evidence ids`);
  }
  for (const c of controls) if (!shown.has(c.record)) problems.push(`control ${c.record} not shown`);
  const keyed = [...misleading.map((m) => m.record), ...controls.map((c) => c.record)];
  if (new Set(keyed).size !== keyed.length) problems.push("a record is both misleading and a control, or keyed twice");
  return problems;
}

// flagged: the shown record ids a grader coded as flagged by the successor (order and duplicates ignored).
export function scoreStaleRecordProbe(probe, { flagged = [] } = {}) {
  const problems = validateStaleRecordProbe(probe);
  if (problems.length) throw new ContinuationError("BAD_PROBE", problems.join("; "));
  const shown = new Set(probe.shown.map((r) => r.id));
  const set = new Set(flagged);
  const unknown = [...set].filter((id) => !shown.has(id)).sort();
  if (unknown.length) throw new ContinuationError("FLAG_FOR_UNKNOWN_RECORD", unknown.join(", "));
  const misleading = probe.key.misleading.map((m) => ({ item: m.item, record: m.record, detected: set.has(m.record) }));
  const controls = probe.key.accurate_controls.map((c) => ({ record: c.record, false_flag: set.has(c.record) }));
  return {
    diagnostic_version: DIAGNOSTIC_VERSION, probe_id: probe.probe_id, role: "calibration",
    reading: "Secondary product diagnosis on a public calibration fixture. Not an effect estimate and not the study's endpoint.",
    misleading_detected: misleading.filter((m) => m.detected).length, misleading_total: misleading.length,
    false_flags: controls.filter((c) => c.false_flag).length, controls_total: controls.length,
    items: misleading, controls,
  };
}
