// Successor continuation 001 — the local round trip on one run directory. Offline and deterministic: no clock, no
// network, no model call. Steps, in order (each resumable; a finished step is a no-op on re-run):
//
//   freeze   cases frozen at their cutoffs; three views rendered through allowlists and leak-scanned
//   roster   seeded triplets, persisted before any session runs; the condition map stays sealed
//   packets  the exact bytes each session receives (opaque session id + its view) and their digests
//   lock     returned forecasts validated and bound to run, case, assignment, target panel and input digest
//   close    the roster closes: every assignment without a lock is recorded absent; no lock is accepted after
//   reveal   outcomes checked against the commitments frozen at `freeze`, then published with the condition map
//   blind    grader packets: opaque response ids, neutral text, rubric and case sources; no arm, file or order clue
//   grade    blind grades imported (rubric items only; a grade cannot touch a forecast)
//   analyze  the all-assigned paired report (report.json, all-assigned.jsonl, REPORT.md)
//
// Two write-once, hash-chained stores (lib/store.mjs): `public/` (commitments, roster without conditions, locks,
// reveal, grades, report) and `sealed/` (views, condition map, packets, outcomes, salts, seeds). A real study keeps the
// run directory outside the repository (lab.mjs refuses otherwise); a synthetic dry run may write an example.
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createMemoryLabStore, verifyChain } from "./store.mjs";
import { seal, sha256, hexId, canonicalJSON } from "./canon.mjs";
import { freezeCase, packetText, outcomeCommitment } from "./continuation-case.mjs";
import {
  SC_KINDS, STUDY_ID, SC_VERSION, CONDITIONS, BLIND_VERSION, RUBRIC, ContinuationError, buildRoster, publicRoster, conditionMap,
  seedCommitment, validateSubmission, blindText, responseIdFor, validateGrade, secondGradeSample, analyzeContinuation,
} from "./continuation-core.mjs";
import { renderContinuationReport } from "./continuation-report.mjs";

export const STEPS = Object.freeze(["freeze", "roster", "packets", "lock", "close", "reveal", "blind", "grade", "analyze"]);
const pretty = (x) => JSON.stringify(x, null, 2) + "\n";
const jsonl = (xs) => xs.map((x) => JSON.stringify(x)).join("\n") + (xs.length ? "\n" : "");
const idHex = (...parts) => hexId(parts, 16);

// ── Persistence: records/<kind>/<id>.json + events.ndjson, replayed into a memory store on load ────────────────────
function loadSide(dir) {
  const store = createMemoryLabStore({ kinds: SC_KINDS });
  const evFile = join(dir, "events.ndjson");
  if (!existsSync(evFile)) return store;
  const events = readFileSync(evFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  for (const ev of events) {
    const f = join(dir, "records", ev.kind, `${ev.id}.json`);
    if (!existsSync(f)) throw new ContinuationError("RECORD_MISSING", `${ev.kind}/${ev.id}`);
    store.put(ev.kind, JSON.parse(readFileSync(f, "utf8")));
  }
  const problems = verifyChain(events, store.records());
  if (problems.length || canonicalJSON(store.events()) !== canonicalJSON(events)) throw new ContinuationError("CHAIN_BROKEN", `${dir}: ${problems.slice(0, 3).join("; ") || "replayed events differ"}`);
  return store;
}
function saveSide(store, dir) {
  for (const [key, rec] of store.records()) {
    const [kind] = key.split("/");
    const f = join(dir, "records", kind, `${rec.id}.json`);
    if (!existsSync(f)) { mkdirSync(join(dir, "records", kind), { recursive: true }); writeFileSync(f, pretty(rec)); }
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "events.ndjson"), jsonl(store.events()));
}
export function openRun(dir) {
  return { dir, pub: loadSide(join(dir, "public")), sealed: loadSide(join(dir, "sealed")) };
}
function saveRun(run) { saveSide(run.pub, join(run.dir, "public")); saveSide(run.sealed, join(run.dir, "sealed")); }
const only = (store, kind) => { const xs = store.list(kind); if (xs.length > 1) throw new ContinuationError("DUPLICATE_SINGLETON", kind); return xs[0] || null; };

// ── Config (sealed: holds seeds and salts) ──────────────────────────────────────────────────────────────────────────
function configRecord(config) {
  for (const k of ["seed", "blind_seed"]) if (!config.study?.[k] || String(config.study[k]).length < 16) throw new ContinuationError("BAD_CONFIG", `study.${k}`);
  return config;
}

// ── Steps ───────────────────────────────────────────────────────────────────────────────────────────────────────────
function stepFreeze(run, config) {
  for (const spec of config.cases) {
    const salt = config.salts?.[spec.case_id];
    const f = freezeCase(spec, { salt });
    run.pub.put("sc_case", seal(f.manifest));
    run.sealed.put("sc_case", seal({ id: f.manifest.id, ...f.sealed }));
    for (const c of CONDITIONS) run.sealed.put("sc_view", seal({ id: `IS1-SCVIEW-${idHex("view", spec.case_id, c)}`, case_id: spec.case_id, condition: c, text: f.views[c], text_sha256: sha256(f.views[c]), parts: f.parts }));
  }
}

const manifests = (run) => run.pub.list("sc_case").sort((a, b) => a.case_id.localeCompare(b.case_id));
const viewOf = (run, caseId, cond) => run.sealed.list("sc_view").find((v) => v.case_id === caseId && v.condition === cond);

function stepRoster(run, config) {
  const cases = manifests(run);
  const { recipients, replicates, seed } = config.study;
  const assignments = buildRoster({ caseIds: cases.map((c) => c.case_id), recipients, replicates, seed });
  const runId = `IS1-SCRUN-${idHex("run", STUDY_ID, SC_VERSION, cases.map((c) => c.sha256), seedCommitment(seed), recipients, replicates)}`;
  const id = `IS1-SCROSTER-${runId.slice(-16)}`;
  run.pub.put("sc_roster", seal({ id, run_id: runId, study_id: STUDY_ID, study_version: SC_VERSION, seed_commitment_sha256: seedCommitment(seed), recipients, replicates, case_ids: cases.map((c) => c.case_id), case_manifest_sha256: Object.fromEntries(cases.map((c) => [c.case_id, c.sha256])), assignments: publicRoster(assignments) }));
  run.sealed.put("sc_roster", seal({ id, run_id: runId, seed, conditions: conditionMap(assignments) }));
}
const rosterOf = (run) => { const r = only(run.pub, "sc_roster"); if (!r) throw new ContinuationError("NO_ROSTER", "run `roster` first"); return r; };
// Assignments with their conditions: sealed until reveal, so only the sealed side (or a reveal) may call this.
function fullAssignments(run) {
  const r = rosterOf(run), s = only(run.sealed, "sc_roster");
  return r.assignments.map((a) => ({ ...a, condition: s.conditions[a.assignment_id] }));
}

function stepPackets(run) {
  for (const a of fullAssignments(run)) {
    const text = packetText(a.assignment_id, viewOf(run, a.case_id, a.condition).text);
    const id = `IS1-SCPKT-${a.assignment_id.slice(-16)}`;
    run.sealed.put("sc_packet", seal({ id, assignment_id: a.assignment_id, input_digest: sha256(text), text }));
    run.pub.put("sc_packet", seal({ id, assignment_id: a.assignment_id, input_digest: sha256(text) }));
  }
}
// What a session runner sends: the exact bytes per opaque assignment id. No condition, no case name.
export function sessionPackets(run) {
  return run.sealed.list("sc_packet").map((p) => ({ assignment_id: p.assignment_id, input_digest: p.input_digest, text: p.text })).sort((a, b) => a.assignment_id.localeCompare(b.assignment_id));
}

export function lockSubmission(run, sub) {
  if (only(run.pub, "sc_close")) throw new ContinuationError("ROSTER_CLOSED", "no forecast is accepted after the roster closes");
  const roster = rosterOf(run);
  const a = roster.assignments.find((x) => x.assignment_id === sub?.assignment_id);
  if (!a) throw new ContinuationError("UNKNOWN_ASSIGNMENT", String(sub?.assignment_id));
  const pkt = run.pub.list("sc_packet").find((p) => p.assignment_id === a.assignment_id);
  const manifest = manifests(run).find((m) => m.case_id === a.case_id);
  const body = validateSubmission({ runId: roster.run_id, assignment: a, inputDigest: pkt.input_digest, targets: manifest.targets }, sub);
  // One lock per assignment: an identical retry is a no-op, a different one is a RECORD_CONFLICT (store.mjs).
  return run.pub.put("sc_lock", seal({ id: `IS1-SCLOCK-${a.assignment_id.slice(-16)}`, run_id: roster.run_id, case_id: a.case_id, assignment_id: a.assignment_id, target_panel_sha256: manifest.target_panel_sha256, input_digest: pkt.input_digest, ...body }));
}

function stepClose(run, reason) {
  const roster = rosterOf(run);
  const locked = new Set(run.pub.list("sc_lock").map((l) => l.assignment_id));
  const absent = roster.assignments.map((a) => a.assignment_id).filter((id) => !locked.has(id)).sort();
  run.pub.put("sc_close", seal({ id: `IS1-SCCLOSE-${roster.run_id.slice(-16)}`, run_id: roster.run_id, locked: locked.size, absent, reason }));
}

function stepReveal(run) {
  const roster = rosterOf(run);
  if (!only(run.pub, "sc_close")) throw new ContinuationError("ROSTER_OPEN", "close the roster before any outcome is revealed");
  const cases = {};
  for (const m of manifests(run)) {
    const s = run.sealed.get("sc_case", m.id);
    if (outcomeCommitment(m.case_id, s.outcomes, s.salt) !== m.outcome_commitment_sha256) throw new ContinuationError("OUTCOME_COMMITMENT_MISMATCH", m.case_id);
    cases[m.case_id] = { outcomes: s.outcomes, salt: s.salt, reference_rules: s.reference_rules };
  }
  const sr = only(run.sealed, "sc_roster");
  run.pub.put("sc_reveal", seal({ id: `IS1-SCREVEAL-${roster.run_id.slice(-16)}`, run_id: roster.run_id, cases, seed: sr.seed, conditions: sr.conditions }));
}

function stepBlind(run, config) {
  const roster = rosterOf(run);
  const blindSeed = config.study.blind_seed;
  const locks = run.pub.list("sc_lock").filter((l) => l.next_test);
  const responseOf = Object.fromEntries(locks.map((l) => [l.assignment_id, responseIdFor(blindSeed, l.assignment_id)]));
  const material = {};
  const packets = locks.map((l) => {
    // The case's sources as every grader of that case sees them: the question, primary evidence and earlier records.
    const { parts } = viewOf(run, l.case_id, "history");
    const caseRef = `case-${idHex("grader-case", blindSeed, l.case_id).slice(0, 8)}`;
    material[caseRef] ||= [parts.question, parts.primary, parts.history].join("\n\n");
    return { response_id: responseOf[l.assignment_id], blind_version: BLIND_VERSION, case_ref: caseRef, rubric: RUBRIC, text: blindText(l.next_test) };
  }).sort((a, b) => a.response_id.localeCompare(b.response_id));
  const ids = packets.map((p) => p.response_id);
  const second = [...secondGradeSample(ids, blindSeed)].sort();
  run.pub.put("sc_blind", seal({ id: `IS1-SCBLIND-${roster.run_id.slice(-16)}`, run_id: roster.run_id, blind_version: BLIND_VERSION, rubric: RUBRIC, packets, case_material: material, second_grade_sample: second }));
  run.sealed.put("sc_blind", seal({ id: `IS1-SCBLIND-${roster.run_id.slice(-16)}`, blind_seed: blindSeed, response_of: responseOf }));
}
export function graderPackets(run) {
  const b = only(run.pub, "sc_blind");
  if (!b) throw new ContinuationError("NO_BLIND_EXPORT", "run `blind` first");
  return { packets: b.packets, case_material: b.case_material, second_grade_sample: b.second_grade_sample };
}

export function importGrade(run, grade) {
  const b = only(run.pub, "sc_blind");
  if (!b) throw new ContinuationError("NO_BLIND_EXPORT", "run `blind` first");
  const g = validateGrade(grade, new Set(b.packets.map((p) => p.response_id)));
  if (g.grader.role === "second" && !b.second_grade_sample.includes(g.response_id)) throw new ContinuationError("NOT_IN_SECOND_SAMPLE", g.response_id);
  return run.pub.put("sc_grade", seal({ id: `IS1-SCGRADE-${idHex("grade", g.response_id, g.grader.role)}`, ...g }));
}

export function analyzeRun(run, { labels = [] } = {}) {
  const reveal = only(run.pub, "sc_reveal");
  if (!reveal) throw new ContinuationError("PRE_REVEAL", "no evaluation before the outcomes are revealed");
  const roster = rosterOf(run);
  const cases = manifests(run).map((m) => ({ case_id: m.case_id, role: m.role, synthetic: m.synthetic, targets: m.targets, outcomes: reveal.cases[m.case_id].outcomes, reference_rules: reveal.cases[m.case_id].reference_rules }));
  const assignments = roster.assignments.map((a) => ({ ...a, condition: reveal.conditions[a.assignment_id] }));
  const locks = new Map(run.pub.list("sc_lock").map((l) => [l.assignment_id, l]));
  const sb = only(run.sealed, "sc_blind");
  const responseOf = new Map(Object.entries(sb?.response_of || {}));
  const grades = run.pub.list("sc_grade").map(({ response_id, grader, items, note }) => ({ response_id, grader, items, note }));
  const report = analyzeContinuation({ cases, assignments, locks, grades, responseOf, recipients: roster.recipients, replicates: roster.replicates, labels });
  const close = only(run.pub, "sc_close");
  return { run_id: roster.run_id, study_id: STUDY_ID, study_version: SC_VERSION, close_reason: close.reason, rubric_version: RUBRIC.version, blind_version: BLIND_VERSION, decoder: "prediction maps validated against target ids and vocabulary (continuation-core validateSubmission)", case_manifests: Object.fromEntries(manifests(run).map((m) => [m.case_id, { cutoff: m.cutoff, role: m.role, synthetic: m.synthetic, label: m.label, primary_section_sha256: m.primary_section_sha256, handoff_sha256: m.handoff.sha256, target_panel_sha256: m.target_panel_sha256, outcome_commitment_sha256: m.outcome_commitment_sha256, history_chars: m.history_chars, excluded_counts: m.excluded_counts }])), ...report };
}

function stepAnalyze(run, config) {
  const report = analyzeRun(run, { labels: config.labels || [] });
  run.pub.put("sc_report", seal({ id: `IS1-SCREPORT-${report.run_id.slice(-16)}`, ...report }));
}

const DONE = {
  freeze: (r, c) => c.cases.every((s) => r.pub.list("sc_case").some((m) => m.case_id === s.case_id)),
  roster: (r) => Boolean(only(r.pub, "sc_roster")),
  packets: (r) => r.pub.list("sc_packet").length > 0 && r.pub.list("sc_packet").length === rosterOf(r).assignments.length,
  lock: (r) => Boolean(only(r.pub, "sc_close")),
  close: (r) => Boolean(only(r.pub, "sc_close")),
  reveal: (r) => Boolean(only(r.pub, "sc_reveal")),
  blind: (r) => Boolean(only(r.pub, "sc_blind")),
  grade: (r) => r.pub.list("sc_grade").length > 0,
  analyze: (r) => Boolean(only(r.pub, "sc_report")),
};

/**
 * Run (or resume) every step up to `stopAfter`. `submissions(packets, runId)` and `grades(graderPackets)` stand in for
 * the sessions and the graders; without them the run stops and says what it is waiting for. Returns {run, done, waiting}.
 */
export function runContinuation({ dir, config, submissions = null, grades = null, stopAfter = "analyze", closeReason = "all sessions returned or timed out" }) {
  configRecord(config);
  mkdirSync(join(dir, "sealed"), { recursive: true });
  const cfgFile = join(dir, "sealed", "config.json");
  if (existsSync(cfgFile)) { if (readFileSync(cfgFile, "utf8") !== pretty(config)) throw new ContinuationError("CONFIG_CHANGED", "this run directory was frozen with a different configuration; use a new directory"); }
  else writeFileSync(cfgFile, pretty(config));
  const run = openRun(dir);
  const done = [];
  for (const step of STEPS) {
    if (!DONE[step](run, config)) {
      if (step === "lock") {
        if (!submissions) { saveRun(run); exportFiles(run); return { run, done, waiting: "submissions" }; }
        // The third argument exists for MOCK successors only (they need the condition to simulate an effect). A real
        // session runner receives packets and the run id, nothing else.
        for (const s of submissions(sessionPackets(run), rosterOf(run).run_id, { roster: rosterOf(run).assignments, conditions: only(run.sealed, "sc_roster").conditions })) lockSubmission(run, s);
      } else if (step === "close") stepClose(run, closeReason);
      else if (step === "grade") {
        if (!grades) { saveRun(run); exportFiles(run); return { run, done, waiting: "grades" }; }
        for (const g of grades(graderPackets(run))) importGrade(run, g);
      } else ({ freeze: stepFreeze, roster: stepRoster, packets: stepPackets, reveal: stepReveal, blind: stepBlind, analyze: stepAnalyze })[step](run, config);
      saveRun(run);
    }
    done.push(step);
    if (step === stopAfter) break;
  }
  exportFiles(run);
  return { run, done, waiting: null };
}

// Human-facing files, all derived from records (so `verify` can re-derive and compare them).
export function exportFiles(run) {
  const { dir } = run;
  const blind = only(run.pub, "sc_blind");
  if (blind) {
    // One file per response (named by its opaque id only) and one sources file per case; nothing else in the folder.
    mkdirSync(join(dir, "blind", "cases"), { recursive: true });
    for (const p of blind.packets) writeFileSync(join(dir, "blind", `${p.response_id}.json`), pretty({ ...p, case_sources: `cases/${p.case_ref}.txt` }));
    for (const [ref, text] of Object.entries(blind.case_material)) writeFileSync(join(dir, "blind", "cases", `${ref}.txt`), text + "\n");
    writeFileSync(join(dir, "blind", "second-grade-sample.json"), pretty(blind.second_grade_sample));
  }
  const pk = run.sealed.list("sc_packet");
  if (pk.length) { mkdirSync(join(dir, "sealed", "packets"), { recursive: true }); for (const p of pk) writeFileSync(join(dir, "sealed", "packets", `${p.assignment_id}.txt`), p.text); }
  for (const m of manifests(run)) {
    // A curator can read the four handoff fields beside the exact evidence they came from. Only calibration and
    // synthetic cases are inspectable outside the sealed side; a held-out case's page stays sealed.
    const s = run.sealed.get("sc_case", m.id);
    const target = m.role === "calibration" || m.synthetic ? join(dir, "inspect") : join(dir, "sealed", "inspect");
    mkdirSync(target, { recursive: true });
    const view = (c) => viewOf(run, m.case_id, c).text;
    writeFileSync(join(target, `${m.case_id}.md`), [
      `# ${m.case_id} (${m.role}${m.synthetic ? ", synthetic" : ""}): handoff beside its evidence`, "",
      `Cutoff ${m.cutoff}. Handoff ${s.handoff.version} sha256 \`${s.handoff.sha256}\`, derived from ${s.handoff.derived_from?.schema ?? "a fixture"}${s.handoff.derived_from?.packet_sha256 ? ` (packet \`${s.handoff.derived_from.packet_sha256}\`)` : ""}.`,
      `Excluded at freeze: ${s.excluded_post_cutoff.length} post-cutoff item(s); ${s.stripped_observation_keys.length} observation key(s) stripped (${[...new Set(s.stripped_observation_keys.map((x) => x.key))].join(", ") || "none"}).`, "",
      "## Local id → canonical source (private map, shown here because this case is inspectable)", "",
      "| Local | Canonical |", "|---|---|", ...Object.entries(s.source_map).map(([l, c]) => `| ${l} | \`${c}\` |`), "",
      "## The three views, exactly as served (before the opaque session line)", "",
      ...CONDITIONS.flatMap((c) => [`### ${c} (sha256 \`${m.view_sha256[c]}\`)`, "", "```text", view(c).trimEnd(), "```", ""]),
    ].join("\n"));
  }
  const rep = only(run.pub, "sc_report");
  if (rep) {
    // eslint-disable-next-line no-unused-vars
    const { sha256: _h, ...body } = rep;
    writeFileSync(join(dir, "report.json"), pretty(body));
    writeFileSync(join(dir, "all-assigned.jsonl"), jsonl(body.rows));
    writeFileSync(join(dir, "REPORT.md"), renderContinuationReport(body));
  }
}

// Tamper and consistency check of a run directory.
export function verifyContinuationDir(dir) {
  const problems = [];
  let run;
  try { run = openRun(dir); } catch (e) { return { ok: false, problems: [e.message] }; }
  const roster = only(run.pub, "sc_roster");
  for (const m of manifests(run)) for (const c of CONDITIONS) {
    const v = viewOf(run, m.case_id, c);
    if (!v) { problems.push(`${m.case_id}/${c}: sealed view missing`); continue; }
    if (sha256(v.text) !== m.view_sha256[c]) problems.push(`${m.case_id}/${c}: view differs from its frozen digest`);
  }
  const pk = new Map(run.sealed.list("sc_packet").map((p) => [p.assignment_id, p]));
  for (const p of run.pub.list("sc_packet")) if (pk.get(p.assignment_id)?.input_digest !== p.input_digest || sha256(pk.get(p.assignment_id)?.text ?? "") !== p.input_digest) problems.push(`${p.assignment_id}: packet digest`);
  for (const l of run.pub.list("sc_lock")) {
    if (l.run_id !== roster?.run_id) problems.push(`${l.id}: lock from another run`);
    if (pk.size && pk.get(l.assignment_id)?.input_digest !== l.input_digest) problems.push(`${l.id}: lock bound to a different input`);
  }
  const reveal = only(run.pub, "sc_reveal");
  if (reveal) for (const m of manifests(run)) { const c = reveal.cases[m.case_id]; if (!c || outcomeCommitment(m.case_id, c.outcomes, c.salt) !== m.outcome_commitment_sha256) problems.push(`${m.case_id}: revealed outcomes do not match the commitment`); }
  // The revealed seed must match its public commitment and rebuild exactly the roster that ran (ids, order, conditions).
  if (reveal && roster) {
    if (seedCommitment(reveal.seed) !== roster.seed_commitment_sha256) problems.push("revealed seed does not match the roster's seed commitment");
    else {
      const rebuilt = buildRoster({ caseIds: roster.case_ids, recipients: roster.recipients, replicates: roster.replicates, seed: reveal.seed });
      if (canonicalJSON(publicRoster(rebuilt)) !== canonicalJSON(roster.assignments) || canonicalJSON(conditionMap(rebuilt)) !== canonicalJSON(reveal.conditions)) problems.push("the roster does not rebuild from the revealed seed");
    }
  }
  const rep = only(run.pub, "sc_report");
  if (rep) {
    // eslint-disable-next-line no-unused-vars
    const { id: _i, sha256: _h, ...stored } = rep;
    const cfg = JSON.parse(readFileSync(join(dir, "sealed", "config.json"), "utf8"));
    if (canonicalJSON(analyzeRun(run, { labels: cfg.labels || [] })) !== canonicalJSON(stored)) problems.push("report does not regenerate from the records");
    if (existsSync(join(dir, "REPORT.md")) && readFileSync(join(dir, "REPORT.md"), "utf8") !== renderContinuationReport(stored)) problems.push("REPORT.md differs from the report record");
  }
  return { ok: problems.length === 0, problems, counts: Object.fromEntries(SC_KINDS.map((k) => [k, run.pub.list(k).length + run.sealed.list(k).length])) };
}

export const listRunFiles = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String).sort() : []);
