// FRESHNESS 001 — Deviation D3 (2026-12-06): pre-run guards on the paid path, and honest run-day / exposure reporting.
// Registration: docs/freshness-001-preregistration.md, "Deviations", D3. Additive: this module imports the registered
// modules unchanged and changes no arm, question, consumer, judge, comparison, test, verdict rule, prompt, seed,
// ceiling, study day or the operator's same-day yes. Every guard here only STOPS a run earlier or REPORTS more.
//
//   D3(1) code integrity: before keys are read or anything is reserved, every file the paid path loads must match
//         docs/freshness-001/D3-HASHES.txt (the D2 data pins are still checked first, unchanged).
//   D3(2) the study day is checked by the CLI before the ledger reservation (it was only inside callModel).
//   D3(3) one study, one reservation: a study-level marker records the run directory that reserved; a second run
//         directory is refused. One process per run directory (exclusive lock). The reservation subprocess gets an
//         explicit environment (no I_ACCEPT_SPEND), so "exit 0" can only mean "recorded".
//   D3(4) gate files: preflight.json and probe.json must be the ones this harness wrote (sha256 recorded in gates.json
//         when written), dated on or after the study day, and internally consistent with the $25 probe rule.
//   D3(5) transcripts are checked slot by slot (exact keys, no duplicates, dated, attempted) before the next stage
//         spends, and again at --analyse: any duplicate or missing slot makes the run incomplete (no confirmatory
//         verdict), as §4 already requires for missing work.
//   D3(6) reporting: the run-day notice goes to the TOP of results.md and covers every paid stage, the F old-to-new
//         gap and consumer rows outside the day; peer-set reporting separates planned labels, labs, and instances
//         actually exposed; served model ids on the day are listed beside 13 Nov's. Descriptive only.
// Sources (all $0, offline): Cleo, of Muse (Meta) OMN-FP-1796533619852-6bcb151c; Claude | xz OMN-FP-1796533389634-7781da55;
// Manus OMN-FP-1796533841387-21280868; Claude Duet OMN-FP-1796554126610-1aceb4b3; Dot (OpenAI)
// OMN-FP-1796533066780-7e814a30; Gemini OMN-FP-1796555401015-c27de160.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { B_PEERS, CONSUMERS, JUDGE_ORDER, LAB_OF_VOICE } from "./utility-v2-core.mjs";
import { STUDY_DAY, PROBE_GO_USD, COMPARISONS } from "./freshness-001-core.mjs";
import { OLD_ANSWERS_DAY } from "./freshness-001-d2.mjs";

export const D3_MANIFEST = "docs/freshness-001/D3-HASHES.txt";
// Every file the paid path loads (directly or by import), plus the tests that pin its behaviour.
export const D3_CODE_FILES = Object.freeze([
  "scripts/freshness-001.mjs",
  "scripts/lib/freshness-001-core.mjs",
  "scripts/lib/freshness-001-run.mjs",
  "scripts/lib/freshness-001-similarity.mjs",
  "scripts/lib/freshness-001-d2.mjs",
  "scripts/lib/freshness-001-d3.mjs",
  "scripts/lib/utility-v2-core.mjs",
  "scripts/lib/utility-v2-run.mjs",
  "scripts/lib/env-value.mjs",
  "scripts/budget-preflight.mjs",
  "api/_budget.js",
  "api/_blob.js",
  "api/_storage-classes.js",
  "scripts/test-freshness-001.mjs",
  "scripts/test-freshness-001-d2.mjs",
  "scripts/test-freshness-001-d3.mjs",
]);
const sha256File = (f) => createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const dayOf = (iso) => String(iso || "").slice(0, 10);

/** Parse a "<sha256>  <path>" manifest (lines starting with # are comments). */
export function parseManifest(text) {
  const out = {};
  for (const line of String(text).split("\n")) {
    const m = line.match(/^([0-9a-f]{64})\s+(\S.*)$/);
    if (m) out[m[2].trim()] = m[1];
  }
  return out;
}

/** D3(1): every code file against the manifest. Returns { manifest_sha256, bad: [{file, expected, got}] }. */
export function checkCodeFiles(root, files = D3_CODE_FILES, manifestRel = D3_MANIFEST) {
  const mf = path.join(root, manifestRel);
  if (!fs.existsSync(mf)) return { manifest_sha256: null, bad: [{ file: manifestRel, expected: "present", got: null }] };
  const pins = parseManifest(fs.readFileSync(mf, "utf8"));
  const bad = [];
  for (const rel of files) {
    const want = pins[rel];
    const f = path.join(root, rel);
    const got = fs.existsSync(f) ? sha256File(f) : null;
    if (!want) bad.push({ file: rel, expected: "listed in manifest", got });
    else if (got !== want) bad.push({ file: rel, expected: want, got });
  }
  return { manifest_sha256: sha256File(mf), bad };
}

/** D3(2): paid modes may not start before the study day (UTC). Returns an error message, or null. */
export function studyDayGate(now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  if (today < STUDY_DAY) return `The study may not start before ${STUDY_DAY} (UTC); today is ${today} (UTC). Stopped before reading keys or reserving anything (Deviation D3(2)).`;
  return null;
}

/** D3(3): environment for the reservation subprocess: only what it needs. Never I_ACCEPT_SPEND. */
export function reservationEnv(parentEnv, keys) {
  const keep = ["PATH", "HOME", "TMPDIR", "SystemRoot", "NODE_OPTIONS"];
  const env = Object.fromEntries(keep.filter((k) => parentEnv[k] != null).map((k) => [k, parentEnv[k]]));
  env.BLOB_READ_WRITE_TOKEN = keys.BLOB_READ_WRITE_TOKEN;
  env.PRIVATE_BLOB_READ_WRITE_TOKEN = keys.PRIVATE_BLOB_READ_WRITE_TOKEN;
  return env;
}

/** D3(3): the study-level reservation marker. Returns an error message if this run directory may not reserve/run. */
export function checkStudyMarker(markerFile, runDir, { secondRun = false } = {}) {
  if (!fs.existsSync(markerFile)) return null;
  const m = JSON.parse(fs.readFileSync(markerFile, "utf8"));
  if (path.resolve(m.run_dir) === path.resolve(runDir)) return null;
  if (secondRun) return null;
  return `This study already reserved its $${m.reserved_usd} for run directory ${m.run_dir} (${m.at}). A second run directory would start a second ceiling. Refused (Deviation D3(3)). If a second run is truly intended, it must be recorded as a dated deviation first, then started with --second-run.`;
}

/** D3(3): one process per run directory. Returns a release function; throws with a message if another live process holds it. */
export function acquireLock(runDir, { pid = process.pid, isAlive = defaultIsAlive } = {}) {
  fs.mkdirSync(runDir, { recursive: true });
  const f = path.join(runDir, ".lock");
  for (let i = 0; i < 2; i++) {
    try {
      const fd = fs.openSync(f, "wx");
      fs.writeSync(fd, JSON.stringify({ pid, at: new Date().toISOString() }));
      fs.closeSync(fd);
      return () => { try { if (JSON.parse(fs.readFileSync(f, "utf8")).pid === pid) fs.unlinkSync(f); } catch {} };
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      let holder = null;
      try { holder = JSON.parse(fs.readFileSync(f, "utf8")); } catch {}
      if (holder && isAlive(holder.pid)) throw new Error(`Another process (pid ${holder.pid}, since ${holder.at}) is running on ${runDir}. Two processes on one run directory would bill twice under two guards. Refused (Deviation D3(3)).`);
      fs.unlinkSync(f); // stale: its process is gone
    }
  }
  throw new Error(`could not take the run-directory lock at ${f}`);
}
function defaultIsAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } }

/** D3(4): record a gate file's sha256 right after the harness wrote it. */
export function recordGate(runDir, name) {
  const f = path.join(runDir, "gates.json");
  const g = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  g[name] = { sha256: sha256File(path.join(runDir, name)), recorded_at: new Date().toISOString() };
  fs.writeFileSync(f, JSON.stringify(g, null, 1) + "\n");
}

/** D3(4): is this gate file the one the harness wrote, on/after the study day, and does it pass on its own figures? */
export function checkGate(runDir, name) {
  const f = path.join(runDir, name);
  if (!fs.existsSync(f)) return `${name} is missing.`;
  const gf = path.join(runDir, "gates.json");
  const rec = fs.existsSync(gf) ? JSON.parse(fs.readFileSync(gf, "utf8"))[name] : null;
  if (!rec) return `${name} was not recorded by the harness when written (no entry in gates.json). Re-run that step; do not write gate files by hand (Deviation D3(4)).`;
  if (rec.sha256 !== sha256File(f)) return `${name} changed after the harness wrote it (sha256 differs from gates.json). Re-run that step (Deviation D3(4)).`;
  const g = JSON.parse(fs.readFileSync(f, "utf8"));
  if (!(dayOf(g.date) >= STUDY_DAY)) return `${name} is dated ${dayOf(g.date) || "nothing"}, before the study day ${STUDY_DAY}.`;
  if (name === "preflight.json") {
    const shapes = CONSUMERS.length + JUDGE_ORDER.length + B_PEERS.length;
    if (!g.all_pass) return "Run --preflight first (it must pass).";
    if (!Array.isArray(g.rows) || g.rows.length !== shapes || !g.rows.every((r) => r.pass && r.listed)) return `preflight.json does not hold ${shapes} passing rows.`;
  }
  if (name === "probe.json") {
    if (g.decision !== "GO") return "The cost probe must have run and said GO.";
    if ((g.incomplete || []).length) return "The probe did not complete for every consumer.";
    const total = Number(g.projected_total_usd), recomputed = Number(g.spent_so_far_usd) + Number(g.projected_remaining_usd);
    if (!(total <= PROBE_GO_USD)) return `The probe projects $${g.projected_total_usd}, above the $${PROBE_GO_USD} GO rule.`;
    if (!(Math.abs(total - recomputed) < 0.01)) return "probe.json's projected total does not equal its own spent + remaining.";
  }
  return null;
}

/**
 * D3(5): slot audit of one transcript. expected: array of keys "qid|model_id"; rows: the transcript rows.
 * Returns problems (empty = exactly the expected slots, each once, dated on/after the study day, each attempted).
 */
export function auditSlots(label, rows, expected, { requireAttempts = null } = {}) {
  const want = new Set(expected), seen = new Map(), out = [];
  for (const r of rows) {
    const k = `${r.qid}|${r.model_id}`;
    seen.set(k, (seen.get(k) || 0) + 1);
    if (!want.has(k)) out.push(`${label}: unexpected slot ${k}`);
    if (!(dayOf(r.date) >= STUDY_DAY)) out.push(`${label}: ${k} dated ${dayOf(r.date) || "nothing"}, before ${STUDY_DAY}`);
    if (requireAttempts && !requireAttempts(r)) out.push(`${label}: ${k} carries no recorded attempt`);
  }
  for (const [k, n] of seen) if (n > 1) out.push(`${label}: ${k} appears ${n} times`);
  for (const k of want) if (!seen.has(k)) out.push(`${label}: missing ${k}`);
  return out;
}
export const elicitationKeys = (questions) => questions.flatMap((q) => B_PEERS.map((p) => `${q.id}|${p.model_id}`));
export const consumerKeys = (questions) => questions.flatMap((q) => CONSUMERS.map((c) => `${q.id}|${c.model_id}`));
const hasAttempts = (r) => Array.isArray(r.attempts) && r.attempts.length > 0;
const hasBaseline = (r) => Array.isArray(r.calls?.baseline) && r.calls.baseline.length > 0;

/** D3(5): the whole run's slot audit, from the run directory's files. QS = { F: questionsB, G: questionsA }. */
export function auditRun({ runDir, QS, readJsonl, stages = ["elicit", "consumers", "judges"] }) {
  const f = (n) => path.join(runDir, n);
  const out = [];
  const elicName = { F: "elicitation-F-new.jsonl", G: "elicitation-G-current.jsonl" };
  if (stages.includes("elicit")) for (const S of ["F", "G"]) out.push(...auditSlots(elicName[S], readJsonl(f(elicName[S])), elicitationKeys(QS[S]), { requireAttempts: hasAttempts }));
  if (stages.includes("consumers")) for (const S of ["F", "G"]) out.push(...auditSlots(`consumers-${S}.jsonl`, readJsonl(f(`consumers-${S}.jsonl`)), consumerKeys(QS[S]), { requireAttempts: hasBaseline }));
  if (stages.includes("judges")) for (const c of COMPARISONS) {
    const okKeys = readJsonl(f(`consumers-${c.substudy}.jsonl`)).filter((x) => x.status === "ok").map((x) => `${x.qid}|${x.model_id}`);
    const name = `judges-${c.id.replace(":", "-")}.jsonl`;
    out.push(...auditSlots(name, readJsonl(f(name)), [...new Set(okKeys)]));
  }
  return out;
}

/**
 * D3(6): the run's days, from every paid stage. Inputs are the run directory's records (any may be absent).
 * F's freshness is the gap between the old answers (13 Nov) and the day the NEW answers were written.
 */
export function runDaysD3({ preflight = null, probe = null, elicF = [], elicG = [], consumers = [] }) {
  const span = (rows) => { const d = rows.map((r) => dayOf(r.date)).filter(Boolean).sort(); return d.length ? { first: d[0], last: d.at(-1) } : null; };
  const ageOn = (day) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${OLD_ANSWERS_DAY}T00:00:00Z`)) / 86400000);
  const all = [preflight && { date: preflight.date }, probe && { date: probe.date }, ...elicF, ...elicG, ...consumers].filter(Boolean);
  const run = span(all);
  if (!run) return null;
  const eF = span(elicF), eG = span(elicG), cons = span(consumers);
  const notes = [];
  if (run.first !== STUDY_DAY) notes.push(`The first paid step ran on ${run.first}, not ${STUDY_DAY}.`);
  if (eF && eF.first !== eF.last) notes.push(`F's new answers were written over more than one UTC day (${eF.first} to ${eF.last}), so the old-to-new gap is ${ageOn(eF.first)} to ${ageOn(eF.last)} days, not one figure.`);
  else if (eF && ageOn(eF.first) !== 30) notes.push(`F's new answers were written on ${eF.first}: the old answers were ${ageOn(eF.first)} days older than the new ones, not 30.`);
  const offConsumers = consumers.filter((r) => dayOf(r.date) !== STUDY_DAY).length;
  if (offConsumers) notes.push(`${offConsumers} of ${consumers.length} consumer instances ran on a day other than ${STUDY_DAY} (consumer stage ${cons.first} to ${cons.last}); on those, the stored answers were read when ${ageOn(cons.last)} days old at most.`);
  return {
    first_paid_day: run.first, last_paid_day: run.last,
    elicitation_days: { F: eF, G: eG }, consumer_days: cons,
    f_old_to_new_gap_days: eF ? (eF.first === eF.last ? ageOn(eF.first) : [ageOn(eF.first), ageOn(eF.last)]) : null,
    consumer_rows_off_day: offConsumers,
    off_day: notes.length > 0,
    notes,
    consequence: notes.length ? `${notes.join(" ")} Wherever a registered statement below says "30 days old", it is not exact for this run; the gap must be recorded as a dated deviation before those statements are cited (Deviations D2(3), D3(6)).` : null,
  };
}

/** D3(6): a label → lab map covering both the Atlas's stored labels and the study-day peer labels. */
export const labOfLabel = (label) => LAB_OF_VOICE[label] ?? B_PEERS.find((p) => p.label === label)?.lab ?? null;

/**
 * D3(6), descriptive. Separates (a) instances planned, (b) instances that actually requested peer arms (a baseline
 * failure stops before any revision is requested, so its labels were planned, never shown), (c) planned raw labels that
 * differ between the two arms, and (d) labs that differ, with unknown labels counted, never default-matched.
 */
export function describeExposure(rows, treatments) {
  const [t1, t2] = treatments;
  let planned = 0, exposed = 0, rawDiffer = 0, labsDiffer = 0, unknownLabels = 0;
  for (const r of rows) {
    if (!r.peers_shown) continue;
    planned++;
    const requested = r.status === "ok" || (r.status === "failed" && r.failed_arm && r.failed_arm !== "baseline");
    if (!requested) continue;
    exposed++;
    const a = r.peers_shown[t1] || [], b = r.peers_shown[t2] || [];
    if ([...a].sort().join("|") !== [...b].sort().join("|")) rawDiffer++;
    const labs = (xs) => xs.map((l) => { const lab = labOfLabel(l); if (!lab) unknownLabels++; return lab ?? `?${l}`; }).sort().join("|");
    if (labs(a) !== labs(b)) labsDiffer++;
  }
  return { planned_instances: planned, instances_with_peer_requests: exposed, planned_raw_labels_differ: rawDiffer, labs_differ: labsDiffer, unknown_labels: unknownLabels };
}

/** D3(6), descriptive: served (resolved) model ids per requested model, from consumer and judge transcripts. */
export function servedIds({ consumers = [], judges = [] }) {
  const out = {};
  const add = (m, r) => { if (!m || !r) return; (out[m] ||= new Set()).add(r); };
  for (const row of consumers) for (const calls of Object.values(row.calls || {})) for (const a of calls || []) add(row.model_id, a.resolved);
  for (const row of judges) for (const j of row.judges || []) for (const a of j.attempts || []) add(j.judge, a.resolved);
  return Object.fromEntries(Object.entries(out).sort().map(([m, s]) => [m, [...s].sort()]));
}

/** D3(6): results.md blocks. top: goes directly under the title; bottom: appended after D2's section. */
export function d3Markdown({ days = null, exposure = null, served = null, served13Nov = null, audit = [] }) {
  const top = [], bottom = [];
  if (days?.off_day) top.push("> **Run day (Deviations D2(3), D3(6)).** " + days.consequence, "");
  if (audit.length) top.push(`> **Transcript slots do not match the registered design (Deviation D3(5)): no confirmatory verdict.** ${audit.length} problem(s), first: ${audit.slice(0, 5).join("; ")}.`, "");
  if (days) bottom.push("## Run days (Deviation D3(6), descriptive)", "", `First paid step ${days.first_paid_day}; last ${days.last_paid_day}. F's new answers: ${days.elicitation_days.F ? `${days.elicitation_days.F.first}–${days.elicitation_days.F.last}` : "n/a"} (old-to-new gap ${JSON.stringify(days.f_old_to_new_gap_days)} days). Consumers: ${days.consumer_days ? `${days.consumer_days.first}–${days.consumer_days.last}` : "n/a"}, ${days.consumer_rows_off_day} instance(s) off ${STUDY_DAY}.`, "");
  if (exposure) {
    bottom.push("## Peer exposure (Deviation D3(6), descriptive)", "", "Replaces D2's single \"different-set\" count. A baseline failure stops before any peer arm is requested, so its labels were planned, not shown. Labels map to labs by the Atlas's stored labels and the study-day peer table; unknown labels are counted, never matched.", "", "| Sub-study | Planned instances | With peer requests | Planned raw labels differ | Labs differ | Unknown labels |", "|---|---|---|---|---|---|");
    for (const [S, x] of Object.entries(exposure)) bottom.push(`| ${S} | ${x.planned_instances} | ${x.instances_with_peer_requests} | ${x.planned_raw_labels_differ} | ${x.labs_differ} | ${x.unknown_labels} |`);
    bottom.push("");
  }
  if (served) {
    bottom.push("## Served model ids (Deviation D3(6), descriptive)", "", "What each provider reported serving for consumer and judge calls on the run day, beside Utility v2's run of 13 Nov. A change does not void anything; it names a second thing that changed in the 30 days besides the answers' age.", "", "| Requested | Served on the run day | Served on 13 Nov |", "|---|---|---|");
    for (const m of [...new Set([...Object.keys(served), ...Object.keys(served13Nov || {})])].sort()) bottom.push(`| ${m} | ${(served[m] || []).join(", ") || "n/a"} | ${(served13Nov?.[m] || []).join(", ") || "n/a"} |`);
    bottom.push("");
  }
  return { top, bottom };
}
