#!/usr/bin/env node
// Live-state rebuild (OMN-WORK-1797365009042-d42872fd, registered 15 Dec 2026 at daf278aaee3080b1438412525816c4ca01eb8a08:
// Grok's draft with the dated clarifications CL1-CL9; CL10 of 15 Dec, CL11-CL13 of 16 Dec). Milestone-1 instrument,
// TEST-ONLY DRAFT. Round 37-42 item 9A, Claude chat (Claude Opus 5.5, Anthropic). Nothing it writes is a result until
// milestone 1's act freezes it.
//
// One run, in this order (CL7, CL9, CL10, CL13):
//   1. SAMPLE. The curator's named ids, or (value "open-at-minute") the problems open at the run, read from the index's
//      ids and, by the curator value open_set_source, either the index's status or the status the rule derives (Q1).
//      From that read it takes the id and status only; it never reads a computed field there.
//   2. FETCH (CL4). For each sampled problem, ONLY GET /api/open-work?id=<id>&events=1 (draft PR #325): the problem's
//      current public revision with its completion rules, every public work event on it, and the verifiers they name.
//      Each record is re-hashed to its seal (sha256 of sorted-keys JSON of the record without `integrity`). Then each
//      footprint an event names (event.source) is fetched by /api/footprints?id= and re-hashed (rule H1); a 404 on any
//      of them is INCONCLUSIVE before comparison (CL11), never a refused event. The brief and
//      the packet are never read before the seal. Commits are checked only as the curator value fetch_event_commits says
//      (Q11), and only for whether the public repository holds them: nothing is derived from a commit.
//   3. DERIVE (CL3). instrument-rule/3, written below, turns the records into the triple (milestones met/total,
//      next_action, live-claims count). A problem whose records hold no crediting event derives 0 and is compared (CL5).
//   4. SEAL (CL7). The derived file is written and its sha256 taken BEFORE the live snapshot is fetched. With
//      minute_mode "seal-then-wait" the run then waits for the registered minute (Q2).
//   5. SNAPSHOT (CL3, CL9). GET /api/health (the engine version), GET /api/open-work (the index), then for each sampled
//      problem GET /api/open-work?id=<id> (the snapshot packet). CL9: the packet's problem revision and seal must equal
//      the ones derived, and its `history` must list exactly the event ids the events view served, each with the same
//      kind, time and problem revision. Any difference is INCONCLUSIVE (the two reads are not the same state), never a
//      derived zero and never a mismatch. CL13: the compared live values (milestones, next_action, live claims) are read
//      from THAT SAME packet, the one CL9 checked, never from the index row (the index gives the sample, the open set and
//      whether a problem is listed at all; a sampled problem the index does not list is INCONCLUSIVE). CL10: last, still
//      inside the snapshot window, the events view of each sampled problem is read again and must serve exactly the same
//      event ids with the same seals, every record re-hashing; anything else (a failed, malformed or changed read, a
//      record that does not re-hash, or a read that ends outside the registered minute) is INCONCLUSIVE under CL1.
//   6. COMPARE. The comparator reads the sealed derived file back from disk, checks its sha256, and compares field by
//      field. Outcome (CL5, CL9-CL13): INCONCLUSIVE if any required public fetch failed, was not one JSON value, had a
//      duplicate key, held a record that does not re-hash, did not match the snapshot's list (CL9), or the second
//      events read differed (CL10), for ANY sampled problem, whatever the others show; also when no field was compared.
//      Otherwise FAIL if any compared field differs (the field and both values listed), else PASS. CL12: one re-run
//      after an INCONCLUSIVE, inside the curator's deadline counted from the first run; the second INCONCLUSIVE, or the
//      deadline passing, closes milestones 2 and 3 unmet by curator act (the result says so). B1 (round 42): the re-run
//      is bound to the run ledger (write-once records of each attempt), not to the predecessor the caller names; the
//      ledger's first-run record holds the original deadline. B2: every compared packet field is checked against the
//      engine's shape before comparison; a malformed one is INCONCLUSIVE. C3 (a), relay #31: the snapshot's reads run
//      concurrently in three groups (health + index; every packet; then every CL10 second read), results in fixed order.
//
// No model is called. No key is read. The real path imports nothing from api/ (CL7). Exit 0 = a result file was written
// (any outcome). Exit 2 = refused (no result).
//
// Usage:
//   node scripts/lsr-001.mjs demo <case.TEST-ONLY.json> --out <file>                          fake network, TEST-ONLY
//   node scripts/lsr-001.mjs live-test --values <v.TEST-ONLY.json> --engine <base> --out <file>  TEST-ONLY, real HTTP
//   node scripts/lsr-001.mjs run --values <values.json> --out <file> [--rerun-of <first result.json>]
// The derived file is written beside the result as <out>.derived.json. `run` keeps its run ledger (B1) in
// research/open-work/live-state-rebuild/runs/ (RUN_LEDGER_DIR); --rerun-of is checked against it.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

export const INSTRUMENT = "lsr-001/instrument-rule-3 (TEST-ONLY draft)";
export const RULE = "instrument-rule/3";
// The engine commit rule/3 follows: the LIVE engine, 2026.12.16+d23d6ef (main with #316 merged at 38a54b5, deployed 16 Dec;
// round 42 item 9A re-aligned rule/3 from #316's draft head 8d3040b, the README lists every hunk carried or not used).
// This is the ONE pin: the test-only engine loader (scripts/lib/lsr-engine-at.mjs) reads it from here (round 41 item 9A (e)).
export const RULE_ENGINE_COMMIT = "d23d6ef45d5473827fe687f7595bf64c6f97d01c";
export const ENGINE = "https://engine.omnarai.org";
export const REPO_URL = "https://github.com/justjlee/omnarai-memory-engine";
export const VALUES_SCHEMA = "lsr-values/4";
export const RESULT_SCHEMA = "lsr-result/4";
export const DERIVED_SCHEMA = "lsr-derived/3";
// CL12: the ending printed when the one re-run is spent or its deadline passes.
export const CL12_ENDING = "CL12: milestones 2 and 3 close unmet by curator act";
export const VIEW_SCHEMA = "open-work-events/1.0";
export const PACKET_SCHEMA = "work-packet/1.0";
export const CANON = "sorted-keys-json/1";
export const COMMIT = "git-commit:"; // the network function's name for "does the public repository hold this commit"

export class Refusal extends Error {}
export class Incomplete extends Error {}
const refuse = (m) => { throw new Refusal(`refused: ${m}`); };
const incomplete = (m) => { throw new Incomplete(m); };
export const sha256 = (s) => createHash("sha256").update(s).digest("hex");

// ── Canonical JSON (the engine's sorted-keys-json/1) ────────────────────────────────────────────────────────────────
export function canonicalJSON(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJSON).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

// ── Strict JSON: exactly one JSON value, and no duplicate key anywhere. `Err` decides what a failure is: a curator input
// is refused (V8); a network body makes the run INCONCLUSIVE (CL5). ─────────────────────────────────────────────────
export function strictParse(text, where, Err = Refusal) {
  let value;
  try { value = JSON.parse(text); } catch (e) { throw new Err(`${where}: not one JSON value (${e.message})`); }
  let i = 0;
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  const str = () => { const s = i; i++; while (text[i] !== '"') i += text[i] === "\\" ? 2 : 1; i++; return JSON.parse(text.slice(s, i)); };
  const val = (at) => {
    ws();
    const c = text[i];
    if (c === "{") {
      i++; ws(); const seen = new Set();
      if (text[i] === "}") { i++; return; }
      for (;;) {
        ws(); const k = str();
        if (seen.has(k)) throw new Err(`${where}: duplicate key ${JSON.stringify(k)} at ${at || "/"}`);
        seen.add(k); ws(); i++; val(`${at}/${k}`); ws();
        if (text[i++] === "}") return;
      }
    }
    if (c === "[") { i++; ws(); let n = 0; if (text[i] === "]") { i++; return; } for (;;) { val(`${at}/${n++}`); ws(); if (text[i++] === "]") return; } }
    if (c === '"') { str(); return; }
    while (i < text.length && !",]} \t\n\r".includes(text[i])) i++;
  };
  val("");
  return value;
}

// ── Hashing ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// A sealed Open Work record (problem revision, work event, verifier, receipt): CL4's words exactly, sha256 of the
// sorted-keys JSON of the record without `integrity`. Nothing else is dropped: a record served with any other key
// (a `moderation` fold, say) does not re-hash, and the run is INCONCLUSIVE.
export const sealedHash = (rec) => { const { integrity, ...rest } = rec; return sha256(canonicalJSON(rest)); }; // eslint-disable-line no-unused-vars
export const intact = (rec) => Boolean(rec && typeof rec === "object" && rec.integrity?.canonicalization === CANON && /^[0-9a-f]{64}$/.test(rec.integrity.content_sha256 || "") && sealedHash(rec) === rec.integrity.content_sha256);
// H1 (a served footprint): /api/footprints?id= serves the body PLUS keys the projection adds (href, position, a
// rewritten moderation, integrity.verified). H1 hashes the footprint protocol's own top-level fields other than
// moderation and integrity (api/_footprints.js TOP_KEYS at 1e91181); every other served key is the projection's.
export const FOOTPRINT_TOP_KEYS = ["schema_version", "id", "event_type", "occurred_at", "actor", "subject", "content", "relationships", "evidence_refs", "provenance"];
export function footprintHash(served) {
  const body = {};
  for (const k of FOOTPRINT_TOP_KEYS) if (k in served) body[k] = served[k];
  return sha256(canonicalJSON(body));
}

// ── The curator values (V7: every one required, none defaulted) ─────────────────────────────────────────────────────
export const VALUE_KEYS = {
  sample: "array of distinct OMN-WORK ids, or the string \"open-at-minute\" (CL3)",
  fields: "non-empty subset of [\"milestones\",\"next_action\",\"live_claims\"]",
  snapshot_minute_utc: "YYYY-MM-DDTHH:MMZ, the registered minute (CL3)",
  decided_at: "ISO time the values were decided; before snapshot_minute_utc (V5)",
  engine_change_rule: "\"fail\" or \"refreeze\": how a mismatch counts when the engine version differs from frozen_engine_version (CL3, CL8; Q8)",
  frozen_engine_version: "the /api/health version recorded by milestone 1's act (CL3; Q8)",
  rerun_bound: "{attempts: 1, days: integer >= 1}: exactly one re-run after an INCONCLUSIVE (CL1, CL12; any other attempts is refused), within the curator's deadline of `days` days from the first run's minute (CL8, CL12), never reset by a refreeze",
  fetch_event_commits: "\"no\", \"record\" or \"require\": whether a commit an event names is checked against the public repository, and whether one it does not hold makes the run INCONCLUSIVE (CL4, CL8; Q11)",
  open_set_source: "\"index-status\" or \"derived-status\": with sample open-at-minute, which status picks the open problems (Q1)",
  open_set_change: "\"record\" or \"inconclusive\": with sample open-at-minute, what a different open set at the snapshot does (Q1)",
  minute_mode: "\"start-in-minute\" or \"seal-then-wait\": whether the run starts in the registered minute, or before it and waits after the seal (Q2)",
  schema_validation: "\"not-repeated\" or \"repeated\": whether the rule re-applies the engine's event, receipt and verifier validators (Q5)",
  next_action_from_outside: "\"compare\" or \"out-of-scope\": a live next_action taken from a comparison or registered update, not the packet (Q7)",
  instrument_sha256: "sha256 of scripts/lsr-001.mjs as frozen at milestone 1 (V1)",
};
export const VALUE_OPTIONS = {
  engine_change_rule: ["fail", "refreeze"],
  fetch_event_commits: ["no", "record", "require"],
  open_set_source: ["index-status", "derived-status"],
  open_set_change: ["record", "inconclusive"],
  minute_mode: ["start-in-minute", "seal-then-wait"],
  schema_validation: ["not-repeated", "repeated"],
  next_action_from_outside: ["compare", "out-of-scope"],
};
const FIELDS = ["milestones", "next_action", "live_claims"];
const WORK_ID = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const FP_ID = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
export const minuteMs = (m) => Date.parse(m.replace("Z", ":00Z"));

// Values the registered text has since decided (16 Dec, the curator's decision 2): no longer curator values. Each is
// refused by name, so an old values file cannot carry a removed option onto the real path.
export const RETIRED_VALUES = {
  footprint_not_public: "CL11: a 404 on a footprint an event names is always INCONCLUSIVE before comparison (\"refuse-event\" removed)",
  absent_from_snapshot: "CL13: a sampled problem absent from the snapshot is always INCONCLUSIVE (\"fail\" removed)",
};
export function validateValues(v, { testOnly }) {
  if (!v || typeof v !== "object" || Array.isArray(v)) refuse("values: not an object");
  const allowed = ["schema", "test_only", "note", ...Object.keys(VALUE_KEYS)];
  for (const k of Object.keys(v)) if (k in RETIRED_VALUES) refuse(`values: ${k} is no longer a curator value (${RETIRED_VALUES[k]})`);
  for (const k of Object.keys(v)) if (!allowed.includes(k)) refuse(`values: unknown field ${JSON.stringify(k)}`);
  if (v.schema !== VALUES_SCHEMA) refuse(`values: schema must be ${VALUES_SCHEMA}`);
  if (v.test_only !== undefined && v.test_only !== true) refuse("values: test_only may only be true");
  if (!testOnly && v.test_only) refuse("values: a TEST-ONLY values file is refused on the real path (V4)");
  if (testOnly && v.test_only !== true) refuse("values: a TEST-ONLY path runs only on values marked test_only (fixtures never mix with real values)");
  for (const k of Object.keys(VALUE_KEYS)) {
    if (!(k in v) || v[k] === null) refuse(`values: ${k} is a curator value with no default and is not set (${VALUE_KEYS[k]}) (V7)`);
  }
  if (!(v.sample === "open-at-minute" || (Array.isArray(v.sample) && v.sample.length && v.sample.every((x) => WORK_ID.test(x)) && new Set(v.sample).size === v.sample.length))) refuse("values: sample must be \"open-at-minute\" or distinct OMN-WORK ids");
  if (!Array.isArray(v.fields) || !v.fields.length || !v.fields.every((f) => FIELDS.includes(f)) || new Set(v.fields).size !== v.fields.length) refuse(`values: fields must be a non-empty subset of ${FIELDS.join(", ")}`);
  if (!MINUTE.test(v.snapshot_minute_utc)) refuse("values: snapshot_minute_utc must be YYYY-MM-DDTHH:MMZ");
  if (Number.isNaN(Date.parse(v.decided_at))) refuse("values: decided_at must be an ISO time");
  if (!(Date.parse(v.decided_at) < minuteMs(v.snapshot_minute_utc))) refuse("values: decided_at must be before the snapshot minute (V5)");
  for (const [k, opts] of Object.entries(VALUE_OPTIONS)) if (!opts.includes(v[k])) refuse(`values: ${k} must be one of ${opts.map((o) => JSON.stringify(o)).join(", ")}`);
  if (typeof v.frozen_engine_version !== "string" || !v.frozen_engine_version.trim()) refuse("values: frozen_engine_version must be a non-empty string");
  const rb = v.rerun_bound;
  if (!rb || typeof rb !== "object" || Array.isArray(rb) || Object.keys(rb).sort().join() !== "attempts,days" || !Number.isInteger(rb.days) || rb.days < 1) refuse("values: rerun_bound must be {attempts: 1, days: integer >= 1}");
  if (rb.attempts !== 1) refuse(`values: rerun_bound.attempts must be 1 (CL1, CL12: exactly one re-run); ${JSON.stringify(rb.attempts)} is refused`);
  if (!HEX64.test(v.instrument_sha256)) refuse("values: instrument_sha256 must be a sha256");
  return v;
}

// ── Fetching ────────────────────────────────────────────────────────────────────────────────────────────────────────
// `net(url)` returns {status, text}. The real path: fetch with x-omnarai-self: 1, and git for commits. A demo: its fixture.
async function getJSON(net, url, where) {
  let r;
  try { r = await net(url); } catch (e) { incomplete(`${where}: fetch failed (${e.message})`); }
  if (!r || r.status !== 200) incomplete(`${where}: HTTP ${r?.status ?? "none"} from ${url}`);
  return strictParse(r.text, where, Incomplete);
}
const checkSeal = (rec, where) => {
  if (!rec || typeof rec !== "object" || Array.isArray(rec)) incomplete(`${where}: not a record`);
  if (rec.integrity?.canonicalization !== CANON) incomplete(`${where}: integrity names an unknown canonicalization`);
  if (!intact(rec)) incomplete(`${where}: does not re-hash to its seal (${sealedHash(rec)} vs ${rec.integrity?.content_sha256})`);
};
const HEX40 = /\b[0-9a-f]{40}\b/g;

// One read of a problem's events view, every record re-hashed to its seal (CL4). Used for the derivation's read and, after
// the seal, for CL10's second read, so both reads pass exactly the same checks.
async function readEventsView(net, id, base, label) {
  const view = await getJSON(net, `${base}/api/open-work?id=${id}&events=1`, `${label} ${id}`);
  if (view.schema !== VIEW_SCHEMA) incomplete(`${label} ${id}: schema is ${JSON.stringify(view.schema)}, not ${VIEW_SCHEMA}`);
  const problem = view.problem;
  checkSeal(problem, `problem ${id} (${label})`);
  if (problem.id !== id) incomplete(`${label} ${id}: the problem record is ${problem.id}`);
  if (!Array.isArray(problem.acceptance_criteria)) incomplete(`problem ${id} (${label}): no acceptance_criteria list`);
  if (!Array.isArray(view.events)) incomplete(`${label} ${id}: no events list`);
  if (!Array.isArray(view.verifiers)) incomplete(`${label} ${id}: no verifiers list`);
  const seen = new Set();
  for (const ev of view.events) {
    checkSeal(ev, `event ${ev?.id} on ${id} (${label})`);
    if (ev.problem_id !== id) incomplete(`${label} ${id}: event ${ev.id} names problem ${ev.problem_id}`);
    if (seen.has(ev.id)) incomplete(`${label} ${id}: event ${ev.id} is served twice`);
    seen.add(ev.id);
  }
  for (const v of view.verifiers) checkSeal(v, `verifier ${v?.id} on ${id} (${label})`);
  return view;
}

export async function fetchRecords(net, id, values, base) {
  const view = await readEventsView(net, id, base, "events view");
  const problem = view.problem;

  // Footprints an event names (CL4 requires each). 200: re-hashed by H1 to its integrity block. CL11: a 404 on any of
  // them is INCONCLUSIVE before comparison, never a refusal of its crediting event followed by a scored verdict. Any
  // other answer is a failed required fetch, INCONCLUSIVE too.
  const named = [...new Set(view.events.map((e) => e.source?.footprint_id).filter((x) => FP_ID.test(x || "")))].sort();
  const footprints = [];
  for (const fid of named) {
    let r;
    try { r = await net(`${base}/api/footprints?id=${fid}`); } catch (e) { incomplete(`footprint ${fid}: fetch failed (${e.message})`); }
    if (r?.status === 404) incomplete(`footprint ${fid}: HTTP 404 on a footprint an event names (CL11: INCONCLUSIVE before comparison)`);
    if (!r || r.status !== 200) incomplete(`footprint ${fid}: HTTP ${r?.status ?? "none"}`);
    const fp = strictParse(r.text, `footprint ${fid}`, Incomplete).footprint;
    if (!fp || fp.id !== fid) incomplete(`footprint ${fid}: the response carries no footprint with that id`);
    if (fp.integrity?.algorithm !== "sha256" || fp.integrity?.canonicalization !== CANON) incomplete(`footprint ${fid}: unknown integrity algorithm or canonicalization`);
    const h = footprintHash(fp);
    if (h !== fp.integrity.content_sha256) incomplete(`footprint ${fid}: does not re-hash to its integrity (${h} vs ${fp.integrity.content_sha256})`);
    footprints.push({ id: fid, sha256: h, actor: { identity_declared: fp.actor?.identity_declared ?? null, lineage_id: fp.actor?.lineage_id ?? null } });
  }

  // Commits an event names (in its evidence or note). The rule derives nothing from them (CL4). Curator value
  // fetch_event_commits (Q11): "no" records them unchecked; "record" checks and records whether the public repository
  // holds each; "require" also makes the run INCONCLUSIVE when it does not.
  const shas = [...new Set(view.events.flatMap((e) => [e.evidence, e.note].filter((s) => typeof s === "string").flatMap((s) => s.match(HEX40) || [])))].sort();
  const commits = [];
  for (const c of shas) {
    if (values.fetch_event_commits === "no") { commits.push({ sha: c, checked: "not fetched (fetch_event_commits \"no\")" }); continue; }
    let r;
    try { r = await net(`${COMMIT}${c}`); } catch (e) { incomplete(`commit ${c}: check failed (${e.message})`); }
    if (r?.status === 200) commits.push({ sha: c, checked: "found" });
    else if (r?.status === 404) {
      if (values.fetch_event_commits === "require") incomplete(`commit ${c}: not in the public repository (fetch_event_commits "require", Q11)`);
      commits.push({ sha: c, checked: "not-in-public-repository" });
    }
    else incomplete(`commit ${c}: check answered ${r?.status ?? "none"}`);
  }
  return { id, problem, events: view.events, verifiers: view.verifiers, footprints, commits, view_sha256: sha256(canonicalJSON(view)) };
}

// ── instrument-rule/3: sealed records → the triple (CL3; frozen with the instrument) ────────────────────────────────
// Written here, never imported (CL7). It follows the engine's projection at RULE_ENGINE_COMMIT (live, d23d6ef: api/_work.js
// deriveWorkPacket, api/_work-completion.js requirementsFor / evaluateRequirement / reviewSteps / statusOf, api/_work.js
// firstNextAction). rule/2 followed 1e91181; rule/3 changes R5 only (the next-step order), plus Q5's validators. Round 42:
// R5 follows d23d6ef (R40-ORDER, J/N and K added to it); R1-R4 and the validators are unchanged by 8d3040b..d23d6ef.
//  R1 Order: events by (occurred_at, id). An event naming a later problem revision is refused. With schema_validation
//     "repeated" (Q5), an event that fails the engine's validateEvent (receipt and review rules included) is refused,
//     and a verifier that fails validateVerifier is not registered, as the engine does; with "not-repeated" they are not
//     checked (served records were validated when the curator wrote them).
//  R2 Claims. advance_claimed / attempt_recorded need a source footprint that is public with the same sha256, and a
//     claim's candidate (if any) must index the problem's candidates. advance_tested: a live claim, a receipt that
//     re-hashes, from a served verifier with the same method name and version, whose subject is the claim's exact
//     event, footprint and sha256, and whose verifier is independent of the author; a pass moves claimed → tested.
//     advance_reviewed: a live claim, reviewer ≠ recorder, reviewer independent of the author (a model by lineage,
//     failing closed when the author's lineage is unknown), criteria in range; the review is kept; an accept moves
//     tested → reviewed only when a test passed. advance_refuted: a failing receipt (checked as above) or a refuting
//     review (checked as above) → refuted. superseded: a live claim, by a later public claim → superseded. Live = not
//     refuted and not superseded. An event with a source must name a public footprint with that sha256.
//  R3 Milestones (one per acceptance criterion; a problem without completion: one tested_result needing 1 review).
//     tested_result n (default 1): a live reviewed claim with >= n accepting reviews crediting the milestone.
//     accepted_by_reviewers n (default 2): a live claim with accepts crediting it from >= n distinct families (model
//     lineage; a human is its own family). answered_by_run (answers default pass|fail; reviews default 0): a claim not
//     superseded with a test from the named verifier whose result answers, and enough accepts; "answered" when such a
//     test exists, whatever the reviews. curator_act: a curator_act event for this milestone (refused when the
//     milestone declares no curator_act, or out of range).
//  R4 Status: solved when every milestone is met (at the latest met time); retired by a retired event; a later
//     reopened event returns it to open.
//  R5 next_action = the engine's first next action (#316's order, as live at d23d6ef). Open: (a) wait-for-run for the
//     EARLIEST unmet milestone while a run it needs has not answered, and that milestone's wait-for-curator (R40-ORDER);
//     (b) review-for-milestone steps; (c) later milestones' wait-for-curator, and attempt steps. Per unmet milestone, in
//     order: if its FIRST unmet requirement (declaration order) is a curator act → wait-for-curator (and nothing else for
//     it); else if a run it needs has not answered → nothing; else with no unmet accepted_by_reviewers: the creditable
//     reviews (J/N: per unmet requirement, review-for-milestone when a run answered, needs reviews, and a live claim
//     carrying its answer is not merely "tested"; or a tested_result a live reviewed claim is still short of); else: an
//     unmet act declared before the review, or every live claim crediting other milestones → wait-for-curator; no live
//     claim → nothing; a live claim open to it → review-for-milestone, then its creditable reviews; else attempt, and its
//     creditable reviews (which, being reviews, rank ahead of it). Then: attempt if no claim, or (K) if the problem is
//     open and no claim is live; per live claim reconcile-failing-test, independent-test, independent-review,
//     try-to-refute; compare-claims; eliminate-or-support-a-candidate. Closed → read-closing-record. Empty list: open →
//     attempt; retired → read-closing-record; else try-to-refute. Compared as "<action> <milestone>" or "<action>".
//  Not replicated in either Q5 option: validateProblem / validateCompletion (a problem that fails them is not served by
//  the engine at all, so its index row is missing: Q4) and validateClosingRecord (closing_sealed changes no triple field).

// ── Q5 "repeated": the engine's validators at RULE_ENGINE_COMMIT, rewritten (api/_work.js validateEvent / validateReceipt
// / validateVerifier). Each returns true when the record passes. ──────────────────────────────────────────────────────
const V = {
  eventKinds: ["attempt_recorded", "advance_claimed", "advance_tested", "advance_reviewed", "advance_refuted", "superseded", "reopened", "curator_act", "retired", "closing_sealed"],
  eventKeys: ["schema", "id", "problem_id", "problem_revision", "kind", "occurred_at", "recorded_by", "source", "claim_event_id", "superseded_by", "claim_kind", "candidate", "receipt", "review", "note", "milestone", "evidence", "closing", "integrity"],
  reviewKeys: ["reviewer", "decision", "criteria_met", "limitations", "basis"],
  receiptKeys: ["schema", "id", "verifier_id", "subject", "result", "method", "scope_note", "limitations", "executed_at", "cost", "integrity"],
  verifierKeys: ["schema", "id", "kind", "description", "method", "lineage_id", "registered_by", "registered_at", "integrity"],
  WE: /^OMN-WE-\d{13}-[0-9a-f]{8}$/, WORK: /^OMN-WORK-\d{13}-[0-9a-f]{8}$/, VR: /^OMN-VR-\d{13}-[0-9a-f]{8}$/, VID: /^[a-z0-9][a-z0-9.-]{2,60}$/,
  ISO: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/,
  LIM: { item: 1000, items: 40, note: 500, limitations: 12, evidence: 300 }, MAX_CANDIDATES: 12,
};
const isStr = (x, max, min = 1) => typeof x === "string" && x.trim().length >= min && x.length <= max;
const onlyKeys = (o, keys) => Object.keys(o || {}).every((k) => keys.includes(k));
const strList = (x, max, { nonEmpty = false } = {}) => (x == null ? !nonEmpty : Array.isArray(x) && x.length <= max && x.every((y) => isStr(y, V.LIM.item)) && (!nonEmpty || x.length > 0));
const curatorOk = (c) => Boolean(c && c.kind === "curator" && isStr(c.id, 80));
export function receiptValid(r) {
  if (!r || typeof r !== "object") return false;
  const s = r.subject || {};
  const okCost = r.cost == null || (typeof r.cost === "object" && Object.entries(r.cost).every(([k, x]) => ["usd", "cpu_ms", "human_minutes", "model_tokens"].includes(k) && typeof x === "number" && Number.isFinite(x) && x >= 0));
  return onlyKeys(r, V.receiptKeys) && r.schema === "verifier-receipt/1.0" && V.VR.test(r.id || "") && V.VID.test(r.verifier_id || "")
    && onlyKeys(s, ["claim_event_id", "footprint_id", "content_sha256"]) && V.WE.test(s.claim_event_id || "") && FP_ID.test(s.footprint_id || "") && HEX64.test(s.content_sha256 || "")
    && ["pass", "fail", "error", "inconclusive"].includes(r.result) && Boolean(r.method) && isStr(r.method.name, 120) && isStr(r.method.version, 60)
    && isStr(r.scope_note, V.LIM.item) && strList(r.limitations, V.LIM.limitations, { nonEmpty: true }) && V.ISO.test(r.executed_at || "") && okCost;
}
export function verifierValid(v) {
  if (!v || typeof v !== "object") return false;
  return onlyKeys(v, V.verifierKeys) && v.schema === "work-verifier/1.0" && V.VID.test(v.id || "") && ["deterministic-test", "human-adjudication", "model-judge"].includes(v.kind)
    && isStr(v.description, V.LIM.item) && Boolean(v.method) && isStr(v.method.name, 120) && isStr(v.method.version, 60)
    && (v.kind === "model-judge" ? isStr(v.lineage_id, 40) : (v.lineage_id === null || isStr(v.lineage_id, 40))) && curatorOk(v.registered_by) && V.ISO.test(v.registered_at || "");
}
export function eventValid(ev) {
  if (!ev || typeof ev !== "object") return false;
  const ok = [onlyKeys(ev, V.eventKeys), ev.schema === "work-event/1.0", V.WE.test(ev.id || ""), V.WORK.test(ev.problem_id || ""), Number.isInteger(ev.problem_revision) && ev.problem_revision >= 1,
    V.eventKinds.includes(ev.kind), V.ISO.test(ev.occurred_at || ""), curatorOk(ev.recorded_by), ev.note == null || isStr(ev.note, V.LIM.note)];
  if (ev.claim_kind != null || ev.candidate != null) ok.push(ev.kind === "advance_claimed", ev.claim_kind == null || ["advance", "elimination"].includes(ev.claim_kind), ev.candidate == null || (Number.isInteger(ev.candidate) && ev.candidate >= 0 && ev.candidate < V.MAX_CANDIDATES), !(ev.claim_kind === "elimination" && ev.candidate == null));
  if (ev.source != null || ev.kind === "attempt_recorded" || ev.kind === "advance_claimed") { const so = ev.source || {}; ok.push(onlyKeys(so, ["footprint_id", "content_sha256"]), FP_ID.test(so.footprint_id || "") && HEX64.test(so.content_sha256 || "")); }
  const needsClaim = ["advance_tested", "advance_reviewed", "advance_refuted", "superseded"].includes(ev.kind);
  ok.push(needsClaim === Boolean(ev.claim_event_id), !ev.claim_event_id || V.WE.test(ev.claim_event_id), (ev.kind === "superseded") === Boolean(ev.superseded_by), !ev.superseded_by || V.WE.test(ev.superseded_by));
  ok.push(!(ev.kind === "advance_tested" && !ev.receipt), !ev.receipt || receiptValid(ev.receipt), !ev.receipt || ["advance_tested", "advance_refuted"].includes(ev.kind));
  ok.push(!(ev.kind === "advance_reviewed" && !ev.review), !(ev.kind === "advance_refuted" && !ev.receipt === !ev.review));
  if (ev.review) {
    const r = ev.review;
    ok.push(onlyKeys(r, V.reviewKeys), Boolean(r.reviewer) && ["human", "model"].includes(r.reviewer.kind) && isStr(r.reviewer.id, 80) && !(r.reviewer.kind === "model" && !isStr(r.reviewer.lineage_id, 40)),
      ["accept", "refute", "insufficient"].includes(r.decision), Array.isArray(r.criteria_met) && r.criteria_met.every((i) => Number.isInteger(i) && i >= 0),
      strList(r.limitations, V.LIM.limitations, { nonEmpty: true }), isStr(r.basis, V.LIM.item), ["advance_reviewed", "advance_refuted"].includes(ev.kind));
  }
  ok.push(!((ev.milestone != null || ev.evidence != null) && ev.kind !== "curator_act"));
  if (ev.kind === "curator_act") ok.push(Number.isInteger(ev.milestone) && ev.milestone >= 0, isStr(ev.note, V.LIM.note), isStr(ev.evidence, V.LIM.evidence));
  if (ev.kind === "retired") ok.push(isStr(ev.note, V.LIM.note));
  ok.push((ev.closing != null) === (ev.kind === "closing_sealed"));
  return ok.every(Boolean);
}

const byTimeThenId = (a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.id.localeCompare(b.id);
const familyOf = (r) => (r.kind === "model" ? `model:${r.lineage_id}` : `human:${r.id}`);
const isLive = (c) => c.state !== "refuted" && c.state !== "superseded";
const acceptsFor = (c, i) => c.reviews.filter((r) => r.decision === "accept" && r.criteria_met.includes(i));

export function requirementsFor(problem) {
  const n = problem.acceptance_criteria.length;
  if (!problem.completion) return Array.from({ length: n }, () => [{ kind: "tested_result", reviews_required: 1 }]);
  if (!Array.isArray(problem.completion.milestones) || problem.completion.milestones.length !== n) incomplete(`problem ${problem.id}: completion does not list one entry per acceptance criterion`);
  return problem.completion.milestones.map((m) => m.requires.map((r) => ({
    ...r,
    ...(r.kind === "tested_result" ? { reviews_required: r.reviews_required ?? 1 } : {}),
    ...(r.kind === "accepted_by_reviewers" ? { reviews_required: r.reviews_required ?? 2 } : {}),
    ...(r.kind === "answered_by_run" ? { answers: r.answers ?? ["pass", "fail"], reviews_required: r.reviews_required ?? 0 } : {}),
  })));
}

function evaluate(req, i, { claims, acts }) {
  const out = { kind: req.kind, met: false, met_at: null, ...(req.kind === "curator_act" ? { act: req.act } : {}) };
  if (req.kind === "tested_result") {
    out.need = req.reviews_required;
    const ok = claims.filter((c) => isLive(c) && c.state === "reviewed" && acceptsFor(c, i).length >= req.reviews_required);
    if (ok.length) Object.assign(out, { met: true, met_at: ok.map((c) => acceptsFor(c, i).map((r) => r.occurred_at).sort()[req.reviews_required - 1]).sort()[0] });
    return out;
  }
  if (req.kind === "accepted_by_reviewers") {
    const kth = (rs) => { const first = new Map(); for (const r of rs.slice().sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))) if (!first.has(familyOf(r.reviewer))) first.set(familyOf(r.reviewer), r.occurred_at); const t = [...first.values()]; return t.length >= req.reviews_required ? t[req.reviews_required - 1] : null; };
    const ok = claims.filter(isLive).filter((c) => new Set(acceptsFor(c, i).map((r) => familyOf(r.reviewer))).size >= req.reviews_required);
    if (ok.length) Object.assign(out, { met: true, met_at: ok.map((c) => kth(acceptsFor(c, i))).sort()[0] });
    return out;
  }
  if (req.kind === "answered_by_run") {
    const need = req.reviews_required;
    const answering = claims.filter((c) => c.state !== "superseded").flatMap((c) => c.tests.filter((t) => t.verifier_id === req.verifier_id && req.answers.includes(t.result)).map((t) => ({ c, t })));
    Object.assign(out, { answered: answering.length > 0, reviews_needed: need, answering_claims: [...new Set(answering.map(({ c }) => c.id))] });
    const ok = answering.filter(({ c }) => acceptsFor(c, i).length >= need);
    if (ok.length) Object.assign(out, { met: true, met_at: ok.map(({ c, t }) => [t.executed_at, ...(need ? [acceptsFor(c, i).map((r) => r.occurred_at).sort()[need - 1]] : [])].sort().at(-1)).sort()[0] });
    return out;
  }
  if (req.kind === "curator_act") {
    const mine = acts.filter((a) => a.milestone === i);
    if (mine.length) Object.assign(out, { met: true, met_at: mine[0].occurred_at });
    return out;
  }
  incomplete(`unknown requirement kind ${JSON.stringify(req.kind)}`);
}

// R5 (rule/3): #316's next-step order at RULE_ENGINE_COMMIT (d23d6ef, live), rewritten (api/_work-completion.js
// reviewSteps and creditableReviews). Round 42 item 9A carried two engine changes made after 8d3040b: R40-ORDER (ed2b51b:
// the EARLIEST unmet milestone's curator act goes in `lead`, ahead of every review) and J/N (cecec1e: once no act or run
// gates a milestone, every unmet requirement an accepting review of a live claim would move is offered).
function creditableReviews(m, live, exclude = []) {
  const n = m.index + 1, out = [];
  const accepts = (c) => c.reviews.filter((r) => r.decision === "accept" && r.criteria_met.includes(m.index)).length;
  for (const x of m.requirements) {
    if (x.met) continue;
    if (x.kind === "answered_by_run" && x.answered && x.reviews_needed > 0) {
      if (live.some((c) => x.answering_claims.includes(c.id) && c.state !== "tested" && !exclude.includes(c.id))) out.push({ action: "review-for-milestone", milestone: n });
    }
    if (x.kind === "tested_result") {
      if (live.some((c) => c.state === "reviewed" && accepts(c) < x.need && !exclude.includes(c.id))) out.push({ action: "review-for-milestone", milestone: n });
    }
  }
  return out;
}
function reviewSteps(milestones, claims) {
  const live = claims.filter(isLive);
  const lead = [], reviews = [], rest = [];
  const credited = (c) => [...new Set(c.reviews.filter((r) => r.decision === "accept").flatMap((r) => r.criteria_met))];
  const runWait = (m) => m.requirements.find((x) => x.kind === "answered_by_run" && !x.met && !x.answered);
  const first = milestones.find((m) => !m.met);
  if (first && runWait(first)) lead.push({ action: "wait-for-run", milestone: first.index + 1 });
  for (const m of milestones) {
    if (m.met) continue;
    const n = m.index + 1;
    const firstUnmet = m.requirements.find((x) => !x.met);
    if (firstUnmet && firstUnmet.kind === "curator_act") { (m === first ? lead : rest).push({ action: "wait-for-curator", milestone: n }); continue; }
    if (runWait(m)) continue;
    const at = m.requirements.findIndex((x) => x.kind === "accepted_by_reviewers" && !x.met);
    if (at < 0) { reviews.push(...creditableReviews(m, live)); continue; }
    const open = live.filter((c) => { const got = credited(c); return !got.length || got.includes(m.index); });
    const gating = m.requirements.map((x, j) => ({ x, j })).filter(({ x }) => x.kind === "curator_act" && !x.met).filter(({ j }) => j < at || (live.length > 0 && !open.length));
    if (gating.length) (m === first ? lead : rest).push({ action: "wait-for-curator", milestone: n });
    else if (!live.length) continue;
    else if (open.length) { reviews.push({ action: "review-for-milestone", milestone: n }); reviews.push(...creditableReviews(m, live, open.map((c) => c.id))); }
    else { rest.push({ action: "attempt", milestone: n }); reviews.push(...creditableReviews(m, live)); }
  }
  return { lead, reviews, rest };
}

export function deriveTriple({ problem, events, verifiers, footprints }, { schemaValidation }) {
  if (!VALUE_OPTIONS.schema_validation.includes(schemaValidation)) incomplete(`schema_validation must be one of ${VALUE_OPTIONS.schema_validation.join(", ")}`);
  const repeat = schemaValidation === "repeated";
  const nM = problem.acceptance_criteria.length;
  const reqs = requirementsFor(problem);
  const fps = new Map(footprints.map((f) => [f.id, f]));
  const reg = new Map(verifiers.filter((v) => !repeat || verifierValid(v)).map((v) => [v.id, v]));
  const claims = new Map(); const acts = []; let retired = null, reopenedAt = null;
  const sourceOk = (ev) => { const f = fps.get(ev.source?.footprint_id); return f && f.sha256 === ev.source.content_sha256 ? f : null; };
  const independentOf = (c, { id, lineage_id }, isModel) => {
    if (id === c.author.identity_declared) return false;
    if (!isModel) return true;
    const a = c.author.lineage_id;
    return Boolean(a) && a !== "unresolved" && lineage_id !== a;
  };
  const receiptOk = (r, c) => {
    if (!intact(r)) return false;
    const v = reg.get(r.verifier_id);
    if (!v) return false;
    if (r.method?.name !== v.method?.name || r.method?.version !== v.method?.version) return false;
    if (r.subject?.claim_event_id !== c.id || r.subject?.footprint_id !== c.footprint_id || r.subject?.content_sha256 !== c.content_sha256) return false;
    return independentOf(c, { id: r.verifier_id, lineage_id: v.lineage_id }, v.kind === "model-judge");
  };
  const candidates = problem.success_contract?.candidates || [];
  for (const ev of [...events].sort(byTimeThenId)) {
    if (repeat && !eventValid(ev)) continue;
    if (ev.problem_revision > problem.revision) continue;
    if (ev.kind === "attempt_recorded" || ev.kind === "advance_claimed") {
      const f = sourceOk(ev);
      if (!f || ev.kind === "attempt_recorded") continue;
      if (ev.candidate != null && !(ev.candidate < candidates.length)) continue;
      claims.set(ev.id, { id: ev.id, footprint_id: f.id, content_sha256: f.sha256, author: f.actor, claimed_at: ev.occurred_at, claim_kind: ev.claim_kind || "advance", candidate: ev.candidate ?? null, state: "claimed", tests: [], reviews: [] });
      continue;
    }
    if (ev.kind === "reopened") { reopenedAt = ev.occurred_at; continue; }
    if (ev.kind === "curator_act") { if (ev.milestone < nM && reqs[ev.milestone].some((r) => r.kind === "curator_act")) acts.push({ milestone: ev.milestone, occurred_at: ev.occurred_at }); continue; }
    if (ev.kind === "retired") { retired = { at: ev.occurred_at }; continue; }
    if (ev.kind === "closing_sealed") continue;
    const c = claims.get(ev.claim_event_id);
    if (!c) continue;
    if (ev.source && !sourceOk(ev)) continue;
    if (ev.kind === "advance_tested") {
      if (!isLive(c) || !receiptOk(ev.receipt, c)) continue;
      c.tests.push({ verifier_id: ev.receipt.verifier_id, result: ev.receipt.result, executed_at: ev.receipt.executed_at });
      if (ev.receipt.result === "pass" && c.state === "claimed") c.state = "tested";
      continue;
    }
    if (ev.kind === "advance_reviewed") {
      const r = ev.review;
      if (!isLive(c) || r.reviewer.id === ev.recorded_by?.id || !independentOf(c, r.reviewer, r.reviewer.kind === "model") || r.criteria_met.some((i) => i >= nM)) continue;
      c.reviews.push({ reviewer: r.reviewer, decision: r.decision, criteria_met: r.criteria_met, occurred_at: ev.occurred_at });
      if (r.decision === "accept" && c.tests.some((t) => t.result === "pass") && c.state === "tested") c.state = "reviewed";
      continue;
    }
    if (ev.kind === "advance_refuted") {
      if (!isLive(c)) continue;
      if (ev.receipt) {
        if (!receiptOk(ev.receipt, c) || ev.receipt.result !== "fail") continue;
        c.tests.push({ verifier_id: ev.receipt.verifier_id, result: "fail", executed_at: ev.receipt.executed_at });
      } else {
        const r = ev.review;
        if (r.decision !== "refute" || r.reviewer.id === ev.recorded_by?.id || !independentOf(c, r.reviewer, r.reviewer.kind === "model")) continue;
        c.reviews.push({ reviewer: r.reviewer, decision: "refute", criteria_met: r.criteria_met, occurred_at: ev.occurred_at });
      }
      c.state = "refuted";
      continue;
    }
    if (ev.kind === "superseded") {
      const by = claims.get(ev.superseded_by);
      if (!isLive(c) || !by || by.id === c.id || byTimeThenId({ occurred_at: by.claimed_at, id: by.id }, { occurred_at: c.claimed_at, id: c.id }) <= 0) continue;
      c.state = "superseded";
    }
  }
  const all = [...claims.values()];
  const live = all.filter(isLive);
  const milestones = reqs.map((rs, index) => {
    const requirements = rs.map((r) => evaluate(r, index, { claims: all, acts }));
    const met = requirements.every((r) => r.met);
    return { index, met, met_at: met ? requirements.map((r) => r.met_at).sort().at(-1) : null, requirements };
  });
  const solvedAt = milestones.length && milestones.every((m) => m.met) ? milestones.map((m) => m.met_at).sort().at(-1) : null;
  const closings = [solvedAt ? { status: "solved", at: solvedAt } : null, retired ? { status: "retired", at: retired.at } : null].filter(Boolean);
  const latest = closings.find((x) => x.status === "solved") || closings[0] || null;
  const status = !latest || (reopenedAt && reopenedAt > latest.at) ? "open" : latest.status;

  const next = [];
  if (!all.length) next.push({ action: "attempt" });
  else if (status === "open" && !live.length) next.push({ action: "attempt" }); // K (cecec1e): every claim refuted or superseded
  for (const c of live) {
    if (c.tests.some((t) => t.result === "fail")) next.push({ action: "reconcile-failing-test" });
    if (c.state === "claimed") next.push({ action: "independent-test" });
    if (c.state === "tested") next.push({ action: "independent-review" });
    if (c.state === "reviewed") next.push({ action: "try-to-refute" });
  }
  if (live.length > 1) next.push({ action: "compare-claims" });
  if (status === "open") { const { lead, reviews, rest } = reviewSteps(milestones, all); next.unshift(...lead, ...reviews, ...rest); }
  else next.unshift({ action: "read-closing-record" });
  const established = (c) => c.state === "tested" || c.state === "reviewed";
  const openCands = candidates.filter((_, k) => !live.some((c) => c.candidate === k && established(c)));
  if (status === "open" && openCands.length) next.push({ action: "eliminate-or-support-a-candidate" });
  const first = next[0] || { action: status === "open" ? "attempt" : status === "retired" ? "read-closing-record" : "try-to-refute" };
  return {
    milestones: `${milestones.filter((m) => m.met).length}/${nM}`,
    next_action: first.milestone != null ? `${first.action} ${first.milestone}` : first.action,
    live_claims: live.length,
    status,
  };
}

// ── The live snapshot (one read, after the seal) ────────────────────────────────────────────────────────────────────
// CL13: the compared live values come from the snapshot packet that CL9 checked (GET /api/open-work?id=<id>), the same
// read as the completeness history, never from the index row. The packet is served as the engine's projection plus
// next_action / next_action_from (api/_continuance-views.js at RULE_ENGINE_COMMIT): milestones met over total from its
// milestones list, the live claims (state neither refuted nor superseded) from its claims list, the served next_action.
// A packet missing one of these is an unusable oracle: the caller makes the run INCONCLUSIVE (a missing binding, CL13).
// B2 (Dot, round 42): each field the comparison reads is checked against the shape the engine emits at
// RULE_ENGINE_COMMIT BEFORE anything is compared; a field that is present but not in that shape is unusable too (the
// same INCONCLUSIVE, with the field and why), never stringified into a value and scored. The engine's shapes:
//   milestones        array; entry k is an object with index === k (integer) and met a boolean (_work-completion.js
//                     deriveMilestones)
//   claims            array of objects whose state is one of CLAIM_STATES (_work.js)
//   next_action       an object with a non-empty string action; milestone is OPTIONAL: absent (packet steps without a
//                     milestone, a comparison's step, a registered update's step) or, when present, the milestone NUMBER,
//                     an integer 1..milestones.length (_work-completion.js reviewSteps: `milestone: n`, n = index + 1).
//                     Never null, never an object.
//   next_action_from  an object whose kind is packet, comparison or registered-update (_work-updates.js resolveGuidance)
export const CLAIM_STATES = ["claimed", "tested", "reviewed", "refuted", "superseded"];
export const NEXT_ACTION_FROM_KINDS = ["packet", "comparison", "registered-update"];
const isLiveState = (s) => s !== "refuted" && s !== "superseded";
const isObj = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
export function packetTriple(pk) {
  const missing = [], why = [];
  const bad = (field, reason) => { if (!missing.includes(field)) missing.push(field); why.push(reason); };
  const ms = pk?.milestones;
  if (!Array.isArray(ms)) bad("milestones", "milestones is not a list");
  else ms.forEach((m, k) => {
    if (!isObj(m)) bad("milestones", `milestones[${k}] is not an object`);
    else {
      if (!Number.isInteger(m.index) || m.index !== k) bad("milestones", `milestones[${k}].index is ${JSON.stringify(m.index)}, not ${k}`);
      if (typeof m.met !== "boolean") bad("milestones", `milestones[${k}].met is ${JSON.stringify(m.met)}, not a boolean`);
    }
  });
  const cs = pk?.claims;
  if (!Array.isArray(cs)) bad("claims", "claims is not a list");
  else cs.forEach((c, k) => { if (!isObj(c) || !CLAIM_STATES.includes(c.state)) bad("claims", `claims[${k}].state is ${JSON.stringify(c?.state)}, not one of ${CLAIM_STATES.join(", ")}`); });
  const na = pk?.next_action;
  if (!isObj(na)) bad("next_action", "next_action is not an object");
  else {
    if (typeof na.action !== "string" || !na.action.trim()) bad("next_action", `next_action.action is ${JSON.stringify(na.action)}, not a non-empty string`);
    const total = Array.isArray(ms) ? ms.length : null;
    if ("milestone" in na && !(Number.isInteger(na.milestone) && na.milestone >= 1 && (total === null || na.milestone <= total))) bad("next_action", `next_action.milestone is ${JSON.stringify(na.milestone)}; the engine's is absent or a milestone number, an integer 1..${total ?? "n"}`);
  }
  const from = pk?.next_action_from;
  if (!isObj(from) || !NEXT_ACTION_FROM_KINDS.includes(from.kind)) bad("next_action_from", `next_action_from is ${JSON.stringify(from ?? null)}; its kind must be one of ${NEXT_ACTION_FROM_KINDS.join(", ")}`);
  if (missing.length) return { missing, why };
  return {
    milestones: `${ms.filter((m) => m.met).length}/${ms.length}`,
    next_action: "milestone" in na ? `${na.action} ${na.milestone}` : na.action,
    live_claims: cs.filter((c) => isLiveState(c.state)).length,
    from,
  };
}
// The index row's triple. CL13: never compared; kept for the tests, which check that the engine's own index row and
// packet agree ([X1]).
export function liveTriple(row) {
  const na = row.next_action;
  return {
    milestones: row.milestones ? `${row.milestones.met}/${row.milestones.total}` : "none",
    next_action: na ? (na.milestone != null ? `${na.action} ${na.milestone}` : na.action) : "none",
    live_claims: row.live_claims ?? "none",
    from: row.next_action_from ?? null,
  };
}

// ── CL9: the snapshot packet must list exactly the records the events view served ────────────────────────────────────
// From the packet only record fields are read: the problem's id, revision and seal, and for each history entry its
// event_id, kind, occurred_at and problem_revision. Never a computed field (effect, reason, milestones, next_actions,
// claims). The packet's history does not carry each event's seal; the event seals were checked against the events view
// itself (CL4), and the problem's seal is checked here. Returns a list of differences (empty: the same state).
export function snapshotDiff(packet, p) {
  const d = [];
  if (packet?.schema !== PACKET_SCHEMA) return [`snapshot packet schema is ${JSON.stringify(packet?.schema)}, not ${PACKET_SCHEMA}`];
  if (packet.problem?.id !== p.id) return [`snapshot packet is for ${JSON.stringify(packet.problem?.id)}`];
  if (packet.problem.revision !== p.revision) d.push(`revision: derived from ${p.revision}, snapshot ${JSON.stringify(packet.problem.revision)}`);
  if (packet.problem.content_sha256 !== p.problem_sha256) d.push(`problem seal: derived from ${p.problem_sha256}, snapshot ${JSON.stringify(packet.problem.content_sha256)}`);
  if (!Array.isArray(packet.history)) return [...d, "snapshot packet has no history list"];
  const snap = new Map();
  for (const h of packet.history) {
    if (!h || typeof h.event_id !== "string") { d.push("a history entry has no event_id"); continue; }
    if (snap.has(h.event_id)) d.push(`history lists ${h.event_id} twice`);
    snap.set(h.event_id, h);
  }
  const mine = new Map(p.event_list.map((e) => [e.id, e]));
  const missing = [...snap.keys()].filter((k) => !mine.has(k)).sort();
  const extra = [...mine.keys()].filter((k) => !snap.has(k)).sort();
  if (missing.length) d.push(`in the snapshot's history, not served by the events view: ${missing.join(", ")}`);
  if (extra.length) d.push(`served by the events view, not in the snapshot's history: ${extra.join(", ")}`);
  for (const [k, e] of mine) {
    const h = snap.get(k);
    if (!h) continue;
    for (const f of ["kind", "occurred_at", "problem_revision"]) if (h[f] !== e[f]) d.push(`${k} ${f}: events view ${JSON.stringify(e[f])}, snapshot ${JSON.stringify(h[f])}`);
  }
  return d;
}

// ── CL10: the second events read must serve the same event ids with the same seals ─────────────────────────────────
// `p` is the sealed derived entry (its event_list carries each event's seal from the first read); `view` the second read,
// already re-hashed record by record. Returns a list of differences (empty: the same events).
export function eventsReadDiff(view, p) {
  const d = [];
  const first = new Map(p.event_list.map((e) => [e.id, e.sha256]));
  const second = new Map(view.events.map((e) => [e.id, e.integrity.content_sha256]));
  const gone = [...first.keys()].filter((k) => !second.has(k)).sort();
  const added = [...second.keys()].filter((k) => !first.has(k)).sort();
  if (gone.length) d.push(`served by the first events read, not the second: ${gone.join(", ")}`);
  if (added.length) d.push(`served by the second events read, not the first: ${added.join(", ")}`);
  for (const [k, s] of first) if (second.has(k) && second.get(k) !== s) d.push(`${k} seal: first read ${s}, second read ${second.get(k)}`);
  return d; // the problem's own revision and seal are CL9's check against the packet
}

// ── B1 (Dot, round 42): the run ledger ──────────────────────────────────────────────────────────────────────────────
// CL12 allows one re-run of the registered run. The predecessor a caller names is not trusted to say how many attempts
// were used: every run writes itself into a run ledger (a directory of write-once records), and a re-run is checked
// against it. A first run mints the registered run identity `run_id` and records, before any fetch,
// `<run_id>.attempt-1.json` (its minute, rerun_bound and the ORIGINAL deadline), then `<run_id>.attempt-1.result.json`
// (the sha256 of its result) when it ends. A re-run must name that recorded first result (same sha256), takes its
// deadline and bound from the ledger (never from the file it was handed or from its own values, a refreeze's
// included), and consumes the one re-run by creating `<run_id>.attempt-2.json` exclusively (`wx`) BEFORE any fetch:
// once that record exists, every further re-run of that run is refused, whatever predecessor, minute or output it
// names. On the real path (`run`) the ledger is one fixed directory (RUN_LEDGER_DIR) holding ONE registered run
// (`lsr-registered-run.json`, also write-once): a second first run is refused. Records are never rewritten.
export const LEDGER_SCHEMA = "lsr-ledger/1";
export const RUN_LEDGER_DIR = fileURLToPath(new URL("../research/open-work/live-state-rebuild/runs", import.meta.url));
const RUN_ID = /^lsr-run-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const dirOf = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) || "/" : ".");
export const ledgerFile = (dir, runId, attempt, kind = "attempt") => `${dir}/${runId}.attempt-${attempt}${kind === "result" ? ".result" : ""}.json`;
const registeredFile = (dir) => `${dir}/lsr-registered-run.json`;
// The sha256 a ledger records for a result: of its canonical JSON as written to disk (writeResult), so the object a
// run returns and the file `run` writes hash the same.
export const resultSha256 = (r) => sha256(canonicalJSON(JSON.parse(JSON.stringify(r))));
const writeOnce = (file, doc, onExists) => {
  try { writeFileSync(file, canonicalJSON(doc) + "\n", { flag: "wx" }); } catch (e) { if (e.code === "EEXIST") onExists(); throw e; }
};
const readLedger = (file) => {
  if (!existsSync(file)) return null;
  const d = strictParse(readFileSync(file, "utf8"), `run ledger ${file}`);
  if (d?.schema !== LEDGER_SCHEMA) refuse(`run ledger ${file}: not an ${LEDGER_SCHEMA} record`);
  return d;
};

// ── One run ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// derivedPath: where the sealed derived file goes (must not exist yet: every run, a re-run included, writes a new one
// from fresh fetches). now(): the clock (demos pass a fixed one, so their files are byte-identical). sleep(ms): the wait
// for minute_mode "seal-then-wait". enforceMinute: whether a snapshot outside the registered minute is INCONCLUSIVE
// (the real path always; a TEST-ONLY path when a test asks for it).
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
// ledgerDir: the run ledger (B1). Default: the derived file's directory. `null` keeps none: TEST-ONLY only (the demo
// CLI, which never chains); such a run carries run_id null and can never be re-run. singleChain: the ledger holds one
// registered run, so a second first run is refused (the real path always; a TEST-ONLY path when a test asks for it).
export async function runOnce({ net, values, testOnly, instrumentSha, base = ENGINE, derivedPath, rerunOf = null, now = () => new Date().toISOString(), sleep = realSleep, enforceMinute = !testOnly, ledgerDir, singleChain = !testOnly }) {
  validateValues(values, { testOnly });
  if (values.instrument_sha256 !== instrumentSha) refuse(`instrument sha256 ${instrumentSha} is not the frozen one in values (${values.instrument_sha256}) (V1)`);
  if (!derivedPath) refuse("a derived-file path is required");
  if (!testOnly && !enforceMinute) refuse("the real path always enforces the registered minute (V5)");
  const ledger = ledgerDir === undefined ? dirOf(derivedPath) : ledgerDir;
  if (ledger === null && !testOnly) refuse("the real path always keeps the run ledger (B1)");
  if (!testOnly && !singleChain) refuse("the real path's run ledger always holds one registered run (B1)");
  if (existsSync(derivedPath)) refuse(`derived file ${derivedPath} already exists: every run writes a new one from fresh fetches (CL5, CL7)`);
  // CL12: exactly one re-run, after an INCONCLUSIVE of any cause (an engine-change "refreeze" included), inside the
  // curator's deadline counted from the FIRST run's minute. B1: the allowance, the bound and the deadline are read from
  // the run ledger's records of the first run, never from the predecessor file or the re-run's values (a refreeze never
  // resets them); the re-run consumes the allowance by its write-once ledger record. A second re-run, or one past the
  // deadline, is refused and prints the closing-act ending.
  let attempt = 1, run_id = null, first = null;
  let rerun_deadline_utc = new Date(minuteMs(values.snapshot_minute_utc) + values.rerun_bound.days * 86400000).toISOString();
  if (rerunOf) {
    if (rerunOf.schema !== RESULT_SCHEMA) refuse(`rerun-of: not an ${RESULT_SCHEMA} file`);
    if (rerunOf.outcome !== "INCONCLUSIVE") refuse(`rerun-of: only an INCONCLUSIVE run is re-run (CL1); that one is ${rerunOf.outcome}`);
    if (Boolean(rerunOf.test_only) !== Boolean(testOnly)) refuse("rerun-of: a TEST-ONLY run and a real run never chain (V4)");
    attempt = rerunOf.attempt + 1;
    if (attempt > 2) refuse(`rerun-of: that run was already the one re-run (attempt ${rerunOf.attempt}); ${CL12_ENDING} (the second INCONCLUSIVE)`);
    // B1: the authoritative history is the ledger.
    if (ledger === null) refuse("rerun-of: a re-run is checked against the run ledger, and this run keeps none (B1)");
    if (typeof rerunOf.run_id !== "string" || !RUN_ID.test(rerunOf.run_id)) refuse("rerun-of: that run carries no registered run identity (run_id): it was never written into a run ledger, so it cannot be re-run (B1)");
    run_id = rerunOf.run_id;
    first = readLedger(ledgerFile(ledger, run_id, 1));
    const firstResult = readLedger(ledgerFile(ledger, run_id, 1, "result"));
    if (!first || !firstResult) refuse(`rerun-of: the run ledger ${ledger} holds no completed first run ${run_id}; a re-run is made against its first run's ledger (B1)`);
    if (first.run_id !== run_id || firstResult.run_id !== run_id || first.attempt !== 1 || firstResult.attempt !== 1) refuse(`rerun-of: the run ledger's records for ${run_id} do not name that run's attempt 1 (B1)`);
    if (Boolean(first.test_only) !== Boolean(testOnly)) refuse("rerun-of: a TEST-ONLY run and a real run never chain (V4)");
    const handed = resultSha256(rerunOf);
    if (handed !== firstResult.result_sha256) refuse(`rerun-of: that result (sha256 ${handed}) is not the first run the ledger records for ${run_id} (${firstResult.result_sha256}); only the recorded first run's INCONCLUSIVE is re-run, unaltered (B1)`);
    if (firstResult.outcome !== "INCONCLUSIVE") refuse(`rerun-of: the ledger records ${run_id}'s first run as ${firstResult.outcome}; only an INCONCLUSIVE run is re-run (CL1, B1)`);
    if (canonicalJSON(values.rerun_bound) !== canonicalJSON(first.rerun_bound)) refuse(`rerun-of: rerun_bound ${canonicalJSON(values.rerun_bound)} is not the first run's ${canonicalJSON(first.rerun_bound)}: a re-run, a refreeze's included, never resets the allowance or the deadline (CL12)`);
    rerun_deadline_utc = first.rerun_deadline_utc; // the ORIGINAL deadline, as the ledger recorded it before the first run fetched anything
    if (!(minuteMs(values.snapshot_minute_utc) > minuteMs(first.snapshot_minute_utc))) refuse("rerun-of: a re-run takes a new registered minute, later than the previous run's (CL5)");
    if (minuteMs(values.snapshot_minute_utc) > Date.parse(rerun_deadline_utc)) refuse(`rerun-of: the minute ${values.snapshot_minute_utc} is past the re-run deadline ${rerun_deadline_utc} (${first.rerun_bound.days} day(s) from the first run); ${CL12_ENDING} (expiry)`);
  }
  const spent = () => {
    const used = readLedger(ledgerFile(ledger, run_id, 2));
    const usedResult = readLedger(ledgerFile(ledger, run_id, 2, "result"));
    const how = !usedResult ? "reserved; a reserved attempt is spent whether or not it wrote a result" : usedResult.outcome;
    refuse(`rerun-of: the one re-run of ${run_id} was already used (attempt 2, minute ${used?.snapshot_minute_utc ?? "?"}, ${how}); a further re-run is refused whatever predecessor, minute or output it names (CL12, B1)${!usedResult || usedResult.outcome === "INCONCLUSIVE" ? `; ${CL12_ENDING} (the second INCONCLUSIVE)` : ""}`);
  };
  if (rerunOf && existsSync(ledgerFile(ledger, run_id, 2))) spent();
  const values_sha256 = sha256(canonicalJSON(values));
  const started_at = now();
  // B1: reserve the attempt in the ledger BEFORE any fetch. Write-once: two re-runs of one run cannot both start.
  if (ledger !== null) {
    mkdirSync(ledger, { recursive: true });
    if (attempt === 1) {
      run_id = `lsr-run-${randomUUID()}`;
      if (singleChain) {
        const held = readdirSync(ledger).filter((f) => /^lsr-run-.*\.attempt-1\.json$/.test(f));
        const already = () => refuse(`the run ledger ${ledger} already holds the registered run (${readLedger(registeredFile(ledger))?.run_id ?? held[0]}); CL12 allows that run and one re-run of it (--rerun-of), and nothing else (B1)`);
        if (held.length) already();
        writeOnce(registeredFile(ledger), { schema: LEDGER_SCHEMA, registered_run: true, run_id, test_only: Boolean(testOnly), reserved_at: started_at }, already);
      }
    }
    const reservation = { schema: LEDGER_SCHEMA, run_id, attempt, test_only: Boolean(testOnly), instrument_sha256: instrumentSha, values_sha256, snapshot_minute_utc: values.snapshot_minute_utc, rerun_bound: attempt === 1 ? values.rerun_bound : first.rerun_bound, rerun_deadline_utc, derived_file: derivedPath, reserved_at: started_at, ...(rerunOf ? { rerun_of_result_sha256: resultSha256(rerunOf) } : {}) };
    writeOnce(ledgerFile(ledger, run_id, attempt), reservation, attempt === 2 ? spent : () => refuse(`run ledger: ${ledgerFile(ledger, run_id, attempt)} already exists (B1)`));
  }
  const head = { schema: RESULT_SCHEMA, instrument: INSTRUMENT, rule: RULE, rule_engine_commit: RULE_ENGINE_COMMIT, instrument_sha256: instrumentSha, values_sha256, test_only: Boolean(testOnly), run_id, snapshot_minute_utc: values.snapshot_minute_utc, minute_mode: values.minute_mode, started_at, attempt, rerun_bound: values.rerun_bound, rerun_deadline_utc, ...(rerunOf ? { rerun_of_values_sha256: rerunOf.values_sha256, rerun_of_result_sha256: resultSha256(rerunOf), first_snapshot_minute_utc: first.snapshot_minute_utc } : {}) };
  const failures = [];
  const keep = async (problem, fn) => { try { return await fn(); } catch (e) { if (e instanceof Incomplete) { failures.push({ problem, reason: e.message }); return null; } throw e; } };
  const derive = (id, rec) => keep(id, async () => { try { return deriveTriple(rec, { schemaValidation: values.schema_validation }); } catch (e) { if (e instanceof Incomplete) throw e; incomplete(`problem ${id}: the records are not in the shape the rule reads (${e.message})`); } });

  // 1. Sample (id and status only; with open_set_source "derived-status", the id only, and the status the rule derives).
  let sample = [], sample_read = null;
  const got = new Map();
  if (values.sample === "open-at-minute") {
    const idx = await keep(null, () => getJSON(net, `${base}/api/open-work`, "sample read of the open-work index"));
    if (idx && !Array.isArray(idx.problems)) failures.push({ problem: null, reason: "sample read: no problems list" });
    else if (idx) {
      const rows = idx.problems.filter((r) => WORK_ID.test(r?.id || ""));
      if (values.open_set_source === "index-status") {
        sample = rows.filter((r) => r.status === "open").map((r) => r.id).sort();
        sample_read = rows.map((r) => ({ id: r.id, index_status: r.status ?? null })).sort((x, y) => x.id.localeCompare(y.id));
      } else {
        sample_read = [];
        for (const id of rows.map((r) => r.id).sort()) {
          const rec = await keep(id, () => fetchRecords(net, id, values, base));
          const triple = rec && await derive(id, rec);
          sample_read.push({ id, derived_status: triple ? triple.status : null });
          if (triple) got.set(id, { rec, triple });
        }
        sample = sample_read.filter((r) => r.derived_status === "open").map((r) => r.id);
      }
    }
  } else sample = [...values.sample];

  // 2-3. Fetch and derive each sampled problem.
  const derived = [];
  for (const id of sample) {
    let g = got.get(id);
    if (!g) { const rec = await keep(id, () => fetchRecords(net, id, values, base)); const triple = rec && await derive(id, rec); if (triple) g = { rec, triple }; }
    if (!g) continue;
    const { rec, triple } = g;
    const event_list = [...rec.events].sort(byTimeThenId).map((e) => ({ id: e.id, kind: e.kind, occurred_at: e.occurred_at, problem_revision: e.problem_revision, sha256: e.integrity.content_sha256 }));
    derived.push({ id, revision: rec.problem.revision, problem_sha256: rec.problem.integrity.content_sha256, events: rec.events.length, event_list, view_sha256: rec.view_sha256, footprints: rec.footprints.map((f) => ({ id: f.id, sha256: f.sha256 })), commits: rec.commits, triple: { milestones: triple.milestones, next_action: triple.next_action, live_claims: triple.live_claims }, derived_status: triple.status });
  }

  // 4. Seal the derived file BEFORE the snapshot (CL7).
  const derivedDoc = { schema: DERIVED_SCHEMA, rule: RULE, rule_engine_commit: RULE_ENGINE_COMMIT, instrument_sha256: instrumentSha, values_sha256, test_only: Boolean(testOnly), sample, ...(sample_read ? { sample_read } : {}), problems: derived, failures_before_seal: failures.slice() };
  writeFileSync(derivedPath, canonicalJSON(derivedDoc) + "\n");
  const derived_sha256 = sha256(readFileSync(derivedPath));
  const sealed_at = now();
  if (values.minute_mode === "seal-then-wait") { const wait = minuteMs(values.snapshot_minute_utc) - Date.parse(now()); if (wait > 0) await sleep(wait); }

  // 5. The live snapshot, all inside the snapshot window: health, the index, each sampled problem's packet (CL9, CL13),
  // then CL10's second read of each sampled problem's events view. C3 (a), relay #31: three groups, each read
  // concurrently, in CL10's order: (1) health and the index; (2) every packet, only after (1); (3) every second events
  // read, only after EVERY packet. What is read, sealed and compared, and the minute, are unchanged. Every result and
  // failure is collected in the fixed order (health, index, then the sample's order), whichever read ends first, so
  // the files a run writes do not depend on network timing.
  const snapshot_read_at = now();
  const settle = async (fn) => { try { return { value: await fn() }; } catch (e) { if (e instanceof Incomplete) return { reason: e.message }; throw e; } };
  const group = async (reads) => {
    const out = await Promise.all(reads.map(([, fn]) => settle(fn)));
    return out.map((r, k) => { if ("reason" in r) { failures.push({ problem: reads[k][0], reason: r.reason }); return null; } return r.value; });
  };
  const [health, index] = await group([[null, () => getJSON(net, `${base}/api/health`, "health")], [null, () => getJSON(net, `${base}/api/open-work`, "live snapshot of the open-work index")]]);
  if (index && !Array.isArray(index.problems)) failures.push({ problem: null, reason: "live snapshot: no problems list" });
  const packets = new Map();
  (await group(derived.map((p) => [p.id, () => getJSON(net, `${base}/api/open-work?id=${p.id}`, `snapshot packet ${p.id}`)]))).forEach((pk, k) => { if (pk) packets.set(derived[k].id, pk); });
  const rereads = new Map();
  (await group(derived.map((p) => [p.id, () => readEventsView(net, p.id, base, "CL10 second events read")]))).forEach((view, k) => { if (view) rereads.set(derived[k].id, view); });
  const snapshot_done_at = now();
  if (enforceMinute) {
    for (const [what, t] of [["started", snapshot_read_at], ["ended (the CL10 second events read included)", snapshot_done_at]]) if (t.slice(0, 16) + "Z" !== values.snapshot_minute_utc) failures.push({ problem: null, reason: `the snapshot ${what} at ${t}, outside the registered minute ${values.snapshot_minute_utc} (minute_mode ${JSON.stringify(values.minute_mode)}, Q2; CL10, CL13: a late read is INCONCLUSIVE)` });
  }
  const listed = new Set((Array.isArray(index?.problems) ? index.problems : []).map((r) => r?.id));

  // 6. Compare, from the sealed file on disk.
  const bytes = readFileSync(derivedPath);
  if (sha256(bytes) !== derived_sha256) refuse(`derived file ${derivedPath} changed after it was sealed (CL7)`);
  const sealed = strictParse(bytes.toString("utf8"), "sealed derived file");
  const rows = [], cl9 = [], cl10 = [];
  for (const p of sealed.problems) {
    const pk = packets.get(p.id);
    if (pk) {
      const diff = snapshotDiff(pk, p);
      cl9.push({ problem: p.id, same_state: !diff.length, snapshot_events: Array.isArray(pk.history) ? pk.history.length : null, snapshot_sha256: pk.snapshot_sha256 ?? null, ...(diff.length ? { differences: diff } : {}) });
      if (diff.length) failures.push({ problem: p.id, reason: `CL9: the snapshot is not the state the records were read at: ${diff.join("; ")}` });
    }
    const view = rereads.get(p.id);
    if (view) {
      const diff = eventsReadDiff(view, p);
      cl10.push({ problem: p.id, same_events: !diff.length, events: view.events.length, view_sha256: sha256(canonicalJSON(view)), ...(diff.length ? { differences: diff } : {}) });
      if (diff.length) failures.push({ problem: p.id, reason: `CL10: the second events read does not serve the same event ids with the same seals: ${diff.join("; ")}` });
    }
    // CL13: a problem the snapshot's index does not list is INCONCLUSIVE (never "fail").
    if (index && Array.isArray(index.problems) && !listed.has(p.id)) failures.push({ problem: p.id, reason: "absent from the live snapshot's index (CL13: INCONCLUSIVE)" });
    // CL13: the compared values come from the packet CL9 checked, never from the index row.
    if (!pk) continue;
    const l = packetTriple(pk);
    if (l.missing) { failures.push({ problem: p.id, reason: `CL13: the snapshot packet carries no usable ${l.missing.join(", ")} (B2, the engine's shape at ${RULE_ENGINE_COMMIT.slice(0, 7)}: ${l.why.join("; ")}), so no compared value is bound to the checked history; INCONCLUSIVE before comparison` }); continue; }
    for (const f of values.fields) {
      const outside = f === "next_action" && l.from?.kind && l.from.kind !== "packet";
      const verdict = outside && values.next_action_from_outside === "out-of-scope" ? "OUT-OF-SCOPE" : p.triple[f] === l[f] ? "EQUAL" : "DIFFERS";
      rows.push({ problem: p.id, field: f, derived: p.triple[f], live: l[f], live_source: "snapshot packet", verdict, ...(f === "next_action" ? { live_from: l.from } : {}) });
    }
  }
  const compared = rows.filter((r) => r.verdict === "EQUAL" || r.verdict === "DIFFERS").length;
  if (!failures.length && !compared) failures.push({ problem: null, reason: sample.length ? "no field was compared (every row out of scope)" : "the sample is empty: nothing to compare" });
  const engine_version = health?.version ?? null;
  const engine_changed = engine_version !== null && engine_version !== values.frozen_engine_version;
  const liveOpen = (Array.isArray(index?.problems) ? index.problems : []).filter((r) => r?.status === "open").map((r) => r.id).sort();
  const open_set_changed = values.sample === "open-at-minute" && index ? canonicalJSON(liveOpen) !== canonicalJSON(sample) : null;
  if (open_set_changed && values.open_set_change === "inconclusive") failures.push({ problem: null, reason: `the open set at the snapshot (${liveOpen.join(", ") || "none"}) is not the sampled one (${sample.join(", ") || "none"}) (open_set_change "inconclusive", Q1)` });
  let outcome = failures.length ? "INCONCLUSIVE" : rows.some((r) => r.verdict === "DIFFERS") ? "FAIL" : "PASS";
  if (outcome === "FAIL" && engine_changed && values.engine_change_rule === "refreeze") {
    failures.push({ problem: null, reason: `the engine changed after the freeze (${values.frozen_engine_version} → ${engine_version}) and a field differs; the curator's rule is "refreeze", so this run answers nothing and milestone 1 is re-frozen; the re-run after it is the one re-run, by the same deadline (CL3, Q8, CL12)` });
    outcome = "INCONCLUSIVE";
  }
  // CL12: what follows an INCONCLUSIVE.
  const rerun = outcome !== "INCONCLUSIVE" ? null
    : attempt === 1 ? { remaining: 1, deadline_utc: rerun_deadline_utc, if_not_rerun_by_deadline: `${CL12_ENDING} (expiry)` }
      : { remaining: 0, ending: `${CL12_ENDING} (the second INCONCLUSIVE)` };
  const result = {
    ...head,
    engine_version, frozen_engine_version: values.frozen_engine_version, engine_changed,
    ...(engine_changed && rows.some((r) => r.verdict === "DIFFERS") ? { engine_change_disposition: values.engine_change_rule } : {}),
    sealed_at, snapshot_read_at, snapshot_done_at, sample,
    ...(values.sample === "open-at-minute" ? { open_set_changed } : {}),
    derived_sha256, problems: derived.map(({ triple, event_list, ...p }) => p), // eslint-disable-line no-unused-vars
    snapshot_check: cl9, events_reread_check: cl10, rows, failures, outcome, ...(rerun ? { rerun } : {}),
  };
  // B1: the ledger records what this attempt returned (write-once), so a re-run can be bound to exactly this result.
  if (ledger !== null) writeOnce(ledgerFile(ledger, run_id, attempt, "result"), { schema: LEDGER_SCHEMA, run_id, attempt, test_only: Boolean(testOnly), result_sha256: resultSha256(result), outcome, derived_sha256, values_sha256 }, () => refuse(`run ledger: ${ledgerFile(ledger, run_id, attempt, "result")} already exists (B1)`));
  return result;
}

// ── The real network ────────────────────────────────────────────────────────────────────────────────────────────────
// Engine reads: fetch with x-omnarai-self: 1. Commit checks: git against the public repository, never the GitHub REST
// API (unauthenticated it allows 60 calls an hour, and a run then ends INCONCLUSIVE for a reason that is not the
// record's: seen 15 Dec 2026). A commit is "found" when `git fetch --depth=1 <repo> <sha>` succeeds and it is a commit.
export function realNet({ gitDir = process.cwd() } = {}) {
  return async (url) => {
    if (url.startsWith(COMMIT)) {
      const sha = url.slice(COMMIT.length);
      if (!/^[0-9a-f]{40}$/.test(sha)) return { status: 400, text: "{}" };
      const git = (...a) => execFileSync("git", ["-C", gitDir, ...a], { stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
      try { if (git("cat-file", "-t", sha) === "commit") return { status: 200, text: JSON.stringify({ sha }) }; } catch { /* not local yet */ }
      try { git("fetch", "-q", "--depth=1", REPO_URL, sha); } catch { return { status: 404, text: "{}" }; }
      try { return git("cat-file", "-t", sha) === "commit" ? { status: 200, text: JSON.stringify({ sha }) } : { status: 404, text: "{}" }; } catch { return { status: 404, text: "{}" }; }
    }
    const r = await fetch(url, { headers: { "x-omnarai-self": "1", accept: "application/json" } });
    return { status: r.status, text: await r.text() };
  };
}

// A fixture network: each URL maps to one response, or to a list served in order (the last one repeats).
export function fixtureNet(fx, log = []) {
  const served = new Map();
  return async (url) => {
    log.push(url);
    let r = fx.network[url];
    if (Array.isArray(r)) { const k = served.get(url) || 0; served.set(url, k + 1); r = r[Math.min(k, r.length - 1)]; }
    if (!r) return { status: 404, text: "{\"error\":\"not in fixture\"}" };
    if (r.throw) throw new Error(r.throw);
    return { status: r.status, text: typeof r.body === "string" ? r.body : JSON.stringify(r.body) };
  };
}

// ── CLI ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SELF = fileURLToPath(import.meta.url);
export const instrumentSha256 = () => sha256(readFileSync(SELF));
export const writeResult = (file, result) => writeFileSync(file, canonicalJSON(result) + "\n");
const LOCAL_BASE = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/;

async function main(argv) {
  const [cmd, ...rest] = argv;
  const opt = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : null; };
  const out = opt("--out");
  if (!out) refuse("--out <file> is required");
  const derivedPath = `${out}.derived.json`;
  if (cmd === "demo") {
    const file = rest[0];
    if (!file || !/TEST-ONLY/.test(file)) refuse("demo: the case file's name must carry TEST-ONLY");
    const fx = strictParse(readFileSync(file, "utf8"), file);
    if (fx.test_only !== true) refuse("demo: case file not marked test_only");
    const values = { ...fx.values, instrument_sha256: instrumentSha256() };
    const res = await runOnce({ net: fixtureNet(fx), values, testOnly: true, instrumentSha: instrumentSha256(), derivedPath, now: () => fx.clock, ledgerDir: null }); // a demo never chains: no run ledger (B1)
    writeResult(out, { ...res, case: fx.case, expected: fx.expected, as_expected: res.outcome === fx.expected });
    console.log(`${fx.case}: ${res.outcome} (expected ${fx.expected})`);
    if (res.rerun) console.log(res.rerun.ending ?? `one re-run remains, by ${res.rerun.deadline_utc}; if none by then: ${res.rerun.if_not_rerun_by_deadline}`);
    return;
  }
  if (cmd === "live-test") {
    // Real HTTP, TEST-ONLY values, a TEST-ONLY result. Never the registered run: `run` refuses every TEST-ONLY input.
    // --engine is the public engine or a LOCAL engine (127.0.0.1 / localhost) only.
    const vf = opt("--values");
    if (!vf || !/TEST-ONLY/.test(vf)) refuse("live-test: --values must name a TEST-ONLY values file");
    const base = opt("--engine") || ENGINE;
    if (base !== ENGINE && !LOCAL_BASE.test(base)) refuse("live-test: --engine must be the public engine or a local one (http://127.0.0.1:<port>)");
    const values = { ...strictParse(readFileSync(vf, "utf8"), vf), instrument_sha256: instrumentSha256() };
    const res = await runOnce({ net: realNet(), values, testOnly: true, instrumentSha: instrumentSha256(), base, derivedPath });
    writeResult(out, { ...res, engine_base: base, note: "TEST-ONLY live probe. Not the registered run and not a result." });
    console.log(res.outcome);
    return;
  }
  if (cmd === "run") {
    const vf = opt("--values");
    if (!vf) refuse("run: --values <file> is required");
    if (/TEST-ONLY/.test(vf)) refuse("run: a TEST-ONLY values file is refused on the real path (V4)");
    const values = strictParse(readFileSync(vf, "utf8"), vf);
    validateValues(values, { testOnly: false });
    const prev = opt("--rerun-of");
    const rerunOf = prev ? strictParse(readFileSync(prev, "utf8"), prev) : null;
    const nowIso = new Date().toISOString(), nowMinute = nowIso.slice(0, 16) + "Z";
    if (values.minute_mode === "start-in-minute" && nowMinute !== values.snapshot_minute_utc) refuse(`run: starts only in the registered minute ${values.snapshot_minute_utc} (now ${nowMinute}) (minute_mode "start-in-minute", Q2; V5)`);
    if (values.minute_mode === "seal-then-wait" && !(Date.parse(nowIso) < minuteMs(values.snapshot_minute_utc))) refuse(`run: with minute_mode "seal-then-wait" it starts before the registered minute ${values.snapshot_minute_utc} (now ${nowIso}) (Q2; V5)`);
    const res = await runOnce({ net: realNet(), values, testOnly: false, instrumentSha: instrumentSha256(), derivedPath, rerunOf, ledgerDir: RUN_LEDGER_DIR }); // B1: the one fixed run ledger
    writeResult(out, res);
    console.log(res.outcome);
    if (res.rerun) console.log(res.rerun.ending ?? `one re-run remains, by ${res.rerun.deadline_utc}; if none by then: ${res.rerun.if_not_rerun_by_deadline}`);
    return;
  }
  refuse("usage: demo <case.TEST-ONLY.json> --out <f> | live-test --values <v.TEST-ONLY.json> [--engine <base>] --out <f> | run --values <v.json> --out <f> [--rerun-of <result.json>]");
}

if (process.argv[1] === SELF) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(e instanceof Refusal ? 2 : 1); });
}
