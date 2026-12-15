#!/usr/bin/env node
// Live-state rebuild (draft problem OMN-FP-1797292315098-4bb2dac5, Grok's draft, read with Claude Code's dated
// clarifications CL1-CL8 of 15 Dec 2026). Milestone-1 instrument, TEST-ONLY DRAFT. Round 38 item 9A, Claude chat
// (Claude Opus 5.5, Anthropic). Not registered; nothing it writes is a result.
//
// One run, in this order (CL7):
//   1. SAMPLE. The curator's named ids, or (value "open-at-minute") the ids whose index row has status "open". From that
//      read it takes the id and status only; it never reads a computed field there.
//   2. FETCH (CL4). For each sampled problem, ONLY GET /api/open-work?id=<id>&events=1 (draft PR #325): the problem's
//      current public revision with its completion rules, every public work event on it, and the verifiers they name.
//      Each record is re-hashed to its seal (sha256 of sorted-keys JSON of the record without `integrity`). Then each
//      footprint an event names (event.source) is fetched by /api/footprints?id= and re-hashed (rule H1). The brief and
//      the packet are never read. Commits are read only when an event names one (curator value fetch_event_commits), and
//      only to record whether the public repository holds it: nothing is derived from a commit.
//   3. DERIVE (CL3). instrument-rule/2, written below, turns the records into the triple (milestones met/total,
//      next_action, live-claims count). A problem whose records hold no crediting event derives 0 and is compared (CL5).
//   4. SEAL (CL7). The derived file is written and its sha256 taken BEFORE the live snapshot is fetched.
//   5. SNAPSHOT (CL3). GET /api/health (the engine version that served it) and GET /api/open-work, in the registered minute.
//   6. COMPARE. The comparator reads the sealed derived file back from disk, checks its sha256, and compares field by
//      field. Outcome (CL5): INCONCLUSIVE if any required public fetch failed, was not one JSON value, had a duplicate key,
//      or held a record that does not re-hash, for ANY sampled problem, whatever the others show. Otherwise FAIL if any
//      compared field differs (the field and both values listed), else PASS.
//
// No model is called. No key is read. The real path imports nothing from api/ (CL7). Exit 0 = a result file was written
// (any outcome). Exit 2 = refused (no result).
//
// Usage:
//   node scripts/lsr-001.mjs demo <case.TEST-ONLY.json> --out <file>                          fake network, TEST-ONLY
//   node scripts/lsr-001.mjs live-test --values <v.TEST-ONLY.json> --engine <base> --out <file>  TEST-ONLY, real HTTP
//   node scripts/lsr-001.mjs run --values <values.json> --out <file> [--rerun-of <first result.json>]
// The derived file is written beside the result as <out>.derived.json.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

export const INSTRUMENT = "lsr-001/instrument-rule-2 (TEST-ONLY draft)";
export const RULE = "instrument-rule/2";
export const ENGINE = "https://engine.omnarai.org";
export const REPO_URL = "https://github.com/justjlee/omnarai-memory-engine";
export const VALUES_SCHEMA = "lsr-values/2";
export const RESULT_SCHEMA = "lsr-result/2";
export const DERIVED_SCHEMA = "lsr-derived/1";
export const VIEW_SCHEMA = "open-work-events/1.0";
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
  engine_change_rule: "\"fail\" or \"refreeze\": how a mismatch counts when the engine version differs from frozen_engine_version (CL3, CL8)",
  frozen_engine_version: "the /api/health version recorded by milestone 1's act (CL3)",
  rerun_bound: "{attempts: integer >= 1, days: integer >= 1}: how many re-runs after an INCONCLUSIVE, within how many days of the first (CL1, CL8)",
  fetch_event_commits: "true or false: whether a commit an event names is checked against the public repository (CL4, CL8)",
  instrument_sha256: "sha256 of scripts/lsr-001.mjs as frozen at milestone 1 (V1)",
};
const FIELDS = ["milestones", "next_action", "live_claims"];
const WORK_ID = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const FP_ID = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
const minuteMs = (m) => Date.parse(m.replace("Z", ":00Z"));

export function validateValues(v, { testOnly }) {
  if (!v || typeof v !== "object" || Array.isArray(v)) refuse("values: not an object");
  const allowed = ["schema", "test_only", "note", ...Object.keys(VALUE_KEYS)];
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
  if (!["fail", "refreeze"].includes(v.engine_change_rule)) refuse("values: engine_change_rule must be \"fail\" or \"refreeze\"");
  if (typeof v.frozen_engine_version !== "string" || !v.frozen_engine_version.trim()) refuse("values: frozen_engine_version must be a non-empty string");
  const rb = v.rerun_bound;
  if (!rb || typeof rb !== "object" || Array.isArray(rb) || Object.keys(rb).sort().join() !== "attempts,days" || !Number.isInteger(rb.attempts) || rb.attempts < 1 || !Number.isInteger(rb.days) || rb.days < 1) refuse("values: rerun_bound must be {attempts: integer >= 1, days: integer >= 1}");
  if (typeof v.fetch_event_commits !== "boolean") refuse("values: fetch_event_commits must be true or false");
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

export async function fetchRecords(net, id, values, base) {
  const view = await getJSON(net, `${base}/api/open-work?id=${id}&events=1`, `events view ${id}`);
  if (view.schema !== VIEW_SCHEMA) incomplete(`events view ${id}: schema is ${JSON.stringify(view.schema)}, not ${VIEW_SCHEMA}`);
  const problem = view.problem;
  checkSeal(problem, `problem ${id}`);
  if (problem.id !== id) incomplete(`events view ${id}: the problem record is ${problem.id}`);
  if (!Array.isArray(problem.acceptance_criteria)) incomplete(`problem ${id}: no acceptance_criteria list`);
  if (!Array.isArray(view.events)) incomplete(`events view ${id}: no events list`);
  if (!Array.isArray(view.verifiers)) incomplete(`events view ${id}: no verifiers list`);
  const seen = new Set();
  for (const ev of view.events) {
    checkSeal(ev, `event ${ev?.id} on ${id}`);
    if (ev.problem_id !== id) incomplete(`events view ${id}: event ${ev.id} names problem ${ev.problem_id}`);
    if (seen.has(ev.id)) incomplete(`events view ${id}: event ${ev.id} is served twice`);
    seen.add(ev.id);
  }
  for (const v of view.verifiers) checkSeal(v, `verifier ${v?.id} on ${id}`);

  // Footprints an event names. 200: re-hashed by H1 to its integrity block. 404 with a JSON body: the engine does not
  // show it, so it is NOT PUBLIC, and the rule refuses the event exactly as the engine's projection does (a choice:
  // README Q3). Anything else is a failed required fetch.
  const named = [...new Set(view.events.map((e) => e.source?.footprint_id).filter((x) => FP_ID.test(x || "")))].sort();
  const footprints = [], not_public = [];
  for (const fid of named) {
    let r;
    try { r = await net(`${base}/api/footprints?id=${fid}`); } catch (e) { incomplete(`footprint ${fid}: fetch failed (${e.message})`); }
    if (r?.status === 404) { strictParse(r.text, `footprint ${fid} (404 body)`, Incomplete); not_public.push(fid); continue; }
    if (!r || r.status !== 200) incomplete(`footprint ${fid}: HTTP ${r?.status ?? "none"}`);
    const fp = strictParse(r.text, `footprint ${fid}`, Incomplete).footprint;
    if (!fp || fp.id !== fid) incomplete(`footprint ${fid}: the response carries no footprint with that id`);
    if (fp.integrity?.algorithm !== "sha256" || fp.integrity?.canonicalization !== CANON) incomplete(`footprint ${fid}: unknown integrity algorithm or canonicalization`);
    const h = footprintHash(fp);
    if (h !== fp.integrity.content_sha256) incomplete(`footprint ${fid}: does not re-hash to its integrity (${h} vs ${fp.integrity.content_sha256})`);
    footprints.push({ id: fid, sha256: h, actor: { identity_declared: fp.actor?.identity_declared ?? null, lineage_id: fp.actor?.lineage_id ?? null } });
  }

  // Commits an event names (in its evidence or note). Recorded; the rule derives nothing from them (CL4).
  const shas = [...new Set(view.events.flatMap((e) => [e.evidence, e.note].filter((s) => typeof s === "string").flatMap((s) => s.match(HEX40) || [])))].sort();
  const commits = [];
  for (const c of shas) {
    if (!values.fetch_event_commits) { commits.push({ sha: c, checked: "not fetched (fetch_event_commits false)" }); continue; }
    let r;
    try { r = await net(`${COMMIT}${c}`); } catch (e) { incomplete(`commit ${c}: check failed (${e.message})`); }
    if (r?.status === 200) commits.push({ sha: c, checked: "found" });
    else if (r?.status === 404) commits.push({ sha: c, checked: "not-in-public-repository" });
    else incomplete(`commit ${c}: check answered ${r?.status ?? "none"}`);
  }
  return { id, problem, events: view.events, verifiers: view.verifiers, footprints, not_public, commits, view_sha256: sha256(canonicalJSON(view)) };
}

// ── instrument-rule/2: sealed records → the triple (CL3; frozen with the instrument) ────────────────────────────────
// Written here, never imported (CL7). It follows the engine's projection at 1e91181 (api/_work.js deriveWorkPacket,
// api/_work-completion.js requirementsFor / evaluateRequirement / reviewSteps / statusOf, api/_work.js firstNextAction):
//  R1 Order: events by (occurred_at, id). An event naming a later problem revision is refused.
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
//     superseded with a test from the named verifier whose result answers, and enough accepts. curator_act: a
//     curator_act event for this milestone (refused when the milestone declares no curator_act, or out of range).
//  R4 Status: solved when every milestone is met (at the latest met time); retired by a retired event; a later
//     reopened event returns it to open.
//  R5 next_action = the engine's first next action: open → review-for-milestone steps first, then wait-for-curator and
//     attempt steps (reviewSteps), then: attempt if no claim; per live claim reconcile-failing-test, independent-test,
//     independent-review, try-to-refute; compare-claims; eliminate-or-support-a-candidate. Closed → read-closing-record.
//     Empty list: open → attempt; retired → read-closing-record; else try-to-refute. Compared as "<action> <milestone>"
//     or "<action>" when the step names no milestone.
//  Not replicated (README Q5): the engine's schema validation of events, verifiers and receipts (validateEvent /
//  validateVerifier / validateReceipt). Served records were validated when the curator wrote them.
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
    const ok = claims.filter((c) => c.state !== "superseded").flatMap((c) => c.tests.filter((t) => t.verifier_id === req.verifier_id && req.answers.includes(t.result)).map((t) => ({ c, t }))).filter(({ c }) => acceptsFor(c, i).length >= need);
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

function reviewSteps(milestones, claims) {
  const live = claims.filter(isLive);
  const reviews = [], rest = [];
  if (!live.length) return { reviews, rest };
  const credited = (c) => [...new Set(c.reviews.filter((r) => r.decision === "accept").flatMap((r) => r.criteria_met))];
  for (const m of milestones) {
    const at = m.requirements.findIndex((x) => x.kind === "accepted_by_reviewers" && !x.met);
    if (at < 0) continue;
    const n = m.index + 1;
    const open = live.filter((c) => { const got = credited(c); return !got.length || got.includes(m.index); });
    const gating = m.requirements.map((x, j) => ({ x, j })).filter(({ x }) => x.kind === "curator_act" && !x.met).filter(({ j }) => j < at || !open.length);
    if (gating.length) rest.push({ action: "wait-for-curator", milestone: n });
    else if (open.length) reviews.push({ action: "review-for-milestone", milestone: n });
    else rest.push({ action: "attempt", milestone: n });
  }
  return { reviews, rest };
}

export function deriveTriple({ problem, events, verifiers, footprints }) {
  const nM = problem.acceptance_criteria.length;
  const reqs = requirementsFor(problem);
  const fps = new Map(footprints.map((f) => [f.id, f]));
  const reg = new Map(verifiers.map((v) => [v.id, v]));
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
  for (const c of live) {
    if (c.tests.some((t) => t.result === "fail")) next.push({ action: "reconcile-failing-test" });
    if (c.state === "claimed") next.push({ action: "independent-test" });
    if (c.state === "tested") next.push({ action: "independent-review" });
    if (c.state === "reviewed") next.push({ action: "try-to-refute" });
  }
  if (live.length > 1) next.push({ action: "compare-claims" });
  if (status === "open") { const { reviews, rest } = reviewSteps(milestones, all); next.unshift(...reviews, ...rest); }
  else next.unshift({ action: "read-closing-record" });
  const established = (c) => c.state === "tested" || c.state === "reviewed";
  const openCands = candidates.filter((_, k) => !live.some((c) => c.candidate === k && established(c)));
  if (status === "open" && openCands.length) next.push({ action: "eliminate-or-support-a-candidate" });
  const first = next[0] || { action: status === "open" ? "attempt" : status === "retired" ? "read-closing-record" : "try-to-refute" };
  return {
    milestones: `${milestones.filter((m) => m.met).length}/${nM}`,
    next_action: first.milestone != null ? `${first.action} ${first.milestone}` : first.action,
    live_claims: live.length,
  };
}

// ── The live snapshot (one read, after the seal) ────────────────────────────────────────────────────────────────────
export function liveTriple(row) {
  const na = row.next_action;
  return {
    milestones: row.milestones ? `${row.milestones.met}/${row.milestones.total}` : "none",
    next_action: na ? (na.milestone != null ? `${na.action} ${na.milestone}` : na.action) : "none",
    live_claims: row.live_claims ?? "none",
    from: row.next_action_from ?? null,
  };
}

// ── One run ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// derivedPath: where the sealed derived file goes (must not exist yet: every run, a re-run included, writes a new one
// from fresh fetches). now(): the clock (demos pass a fixed one, so their files are byte-identical).
export async function runOnce({ net, values, testOnly, instrumentSha, base = ENGINE, derivedPath, rerunOf = null, now = () => new Date().toISOString() }) {
  validateValues(values, { testOnly });
  if (values.instrument_sha256 !== instrumentSha) refuse(`instrument sha256 ${instrumentSha} is not the frozen one in values (${values.instrument_sha256}) (V1)`);
  if (!derivedPath) refuse("a derived-file path is required");
  if (existsSync(derivedPath)) refuse(`derived file ${derivedPath} already exists: every run writes a new one from fresh fetches (CL5, CL7)`);
  let attempt = 1;
  if (rerunOf) {
    if (rerunOf.schema !== RESULT_SCHEMA) refuse("rerun-of: not an lsr-result/2 file");
    if (rerunOf.outcome !== "INCONCLUSIVE") refuse(`rerun-of: only an INCONCLUSIVE run is re-run (CL1); that one is ${rerunOf.outcome}`);
    if (Boolean(rerunOf.test_only) !== Boolean(testOnly)) refuse("rerun-of: a TEST-ONLY run and a real run never chain (V4)");
    attempt = rerunOf.attempt + 1;
    if (attempt - 1 > values.rerun_bound.attempts) refuse(`rerun-of: attempt ${attempt} is past the bound of ${values.rerun_bound.attempts} re-run(s) (CL8)`);
    const first = rerunOf.first_snapshot_minute_utc ?? rerunOf.snapshot_minute_utc;
    if (!(minuteMs(values.snapshot_minute_utc) > minuteMs(rerunOf.snapshot_minute_utc))) refuse("rerun-of: a re-run takes a new registered minute, later than the previous run's (CL5)");
    if (minuteMs(values.snapshot_minute_utc) - minuteMs(first) > values.rerun_bound.days * 86400000) refuse(`rerun-of: past the bound of ${values.rerun_bound.days} day(s) from the first run (CL8)`);
  }
  const values_sha256 = sha256(canonicalJSON(values));
  const head = { schema: RESULT_SCHEMA, instrument: INSTRUMENT, rule: RULE, instrument_sha256: instrumentSha, values_sha256, test_only: Boolean(testOnly), snapshot_minute_utc: values.snapshot_minute_utc, attempt, ...(rerunOf ? { rerun_of_values_sha256: rerunOf.values_sha256, first_snapshot_minute_utc: rerunOf.first_snapshot_minute_utc ?? rerunOf.snapshot_minute_utc } : {}) };
  const failures = [];
  const keep = async (problem, fn) => { try { return await fn(); } catch (e) { if (e instanceof Incomplete) { failures.push({ problem, reason: e.message }); return null; } throw e; } };

  // 1. Sample (id and status only).
  let sample = [];
  if (values.sample === "open-at-minute") {
    const idx = await keep(null, () => getJSON(net, `${base}/api/open-work`, "sample read of the open-work index"));
    if (idx) { if (!Array.isArray(idx.problems)) failures.push({ problem: null, reason: "sample read: no problems list" }); else sample = idx.problems.filter((r) => r?.status === "open").map((r) => r.id).filter((x) => WORK_ID.test(x || "")).sort(); }
  } else sample = [...values.sample];

  // 2-3. Fetch and derive each problem.
  const derived = [];
  for (const id of sample) {
    const rec = await keep(id, () => fetchRecords(net, id, values, base));
    if (!rec) continue;
    const triple = await keep(id, async () => { try { return deriveTriple(rec); } catch (e) { if (e instanceof Incomplete) throw e; incomplete(`problem ${id}: the records are not in the shape the rule reads (${e.message})`); } });
    if (!triple) continue;
    derived.push({ id, revision: rec.problem.revision, problem_sha256: rec.problem.integrity.content_sha256, events: rec.events.length, view_sha256: rec.view_sha256, footprints: rec.footprints.map((f) => ({ id: f.id, sha256: f.sha256 })), footprints_not_public: rec.not_public, commits: rec.commits, triple });
  }
  if (!sample.length && !failures.length) failures.push({ problem: null, reason: "the sample is empty: nothing to compare" });

  // 4. Seal the derived file BEFORE the snapshot (CL7).
  const derivedDoc = { schema: DERIVED_SCHEMA, rule: RULE, instrument_sha256: instrumentSha, values_sha256, test_only: Boolean(testOnly), sample, problems: derived, failures_before_seal: failures.slice() };
  writeFileSync(derivedPath, canonicalJSON(derivedDoc) + "\n");
  const derived_sha256 = sha256(readFileSync(derivedPath));

  // 5. The live snapshot.
  const snapshot_read_at = now();
  const health = await keep(null, () => getJSON(net, `${base}/api/health`, "health"));
  const index = await keep(null, () => getJSON(net, `${base}/api/open-work`, "live snapshot of the open-work index"));
  if (!testOnly && snapshot_read_at.slice(0, 16) + "Z" !== values.snapshot_minute_utc) failures.push({ problem: null, reason: `the snapshot was read at ${snapshot_read_at}, outside the registered minute ${values.snapshot_minute_utc}` });
  if (index && !Array.isArray(index.problems)) failures.push({ problem: null, reason: "live snapshot: no problems list" });
  const live = new Map((Array.isArray(index?.problems) ? index.problems : []).map((r) => [r.id, r]));

  // 6. Compare, from the sealed file on disk.
  const bytes = readFileSync(derivedPath);
  if (sha256(bytes) !== derived_sha256) refuse(`derived file ${derivedPath} changed after it was sealed (CL7)`);
  const sealed = strictParse(bytes.toString("utf8"), "sealed derived file");
  const rows = [];
  if (index && Array.isArray(index.problems)) {
    for (const p of sealed.problems) {
      const row = live.get(p.id);
      if (!row) { failures.push({ problem: p.id, reason: "absent from the live snapshot" }); continue; }
      const l = liveTriple(row);
      for (const f of values.fields) {
        rows.push({ problem: p.id, field: f, derived: p.triple[f], live: l[f], verdict: p.triple[f] === l[f] ? "EQUAL" : "DIFFERS", ...(f === "next_action" ? { live_from: l.from } : {}) });
      }
    }
  }
  const outcome = failures.length ? "INCONCLUSIVE" : rows.some((r) => r.verdict === "DIFFERS") ? "FAIL" : "PASS";
  const engine_version = health?.version ?? null;
  const engine_changed = engine_version !== null && engine_version !== values.frozen_engine_version;
  const liveOpen = (Array.isArray(index?.problems) ? index.problems : []).filter((r) => r?.status === "open").map((r) => r.id).sort();
  return {
    ...head,
    engine_version, frozen_engine_version: values.frozen_engine_version, engine_changed,
    ...(outcome === "FAIL" && engine_changed ? { engine_change_disposition: values.engine_change_rule } : {}),
    snapshot_read_at, sample,
    ...(values.sample === "open-at-minute" && index ? { open_set_changed_during_run: canonicalJSON(liveOpen) !== canonicalJSON(sample) } : {}),
    derived_sha256, problems: derived.map(({ triple, ...p }) => p), // eslint-disable-line no-unused-vars
    rows, failures, outcome,
  };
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
    const res = await runOnce({ net: fixtureNet(fx), values, testOnly: true, instrumentSha: instrumentSha256(), derivedPath, now: () => fx.clock });
    writeResult(out, { ...res, case: fx.case, expected: fx.expected, as_expected: res.outcome === fx.expected });
    console.log(`${fx.case}: ${res.outcome} (expected ${fx.expected})`);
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
    const nowMinute = new Date().toISOString().slice(0, 16) + "Z";
    if (nowMinute !== values.snapshot_minute_utc) refuse(`run: starts only in the registered minute ${values.snapshot_minute_utc} (now ${nowMinute}) (V5)`);
    const res = await runOnce({ net: realNet(), values, testOnly: false, instrumentSha: instrumentSha256(), derivedPath, rerunOf });
    writeResult(out, res);
    console.log(res.outcome);
    return;
  }
  refuse("usage: demo <case.TEST-ONLY.json> --out <f> | live-test --values <v.TEST-ONLY.json> [--engine <base>] --out <f> | run --values <v.json> --out <f> [--rerun-of <result.json>]");
}

if (process.argv[1] === SELF) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(e instanceof Refusal ? 2 : 1); });
}
