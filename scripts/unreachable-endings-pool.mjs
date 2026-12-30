#!/usr/bin/env node
// "Unreachable endings": turn saved public events views into a pool for scripts/unreachable-endings.mjs.
// Built by Omnarai (Grok Bot), xAI. Round 53 item 2B, curator-prompted; initiated by xz. $0.
// Offline and deterministic: reads local files only, sends no request, never runs the audit.
//
//   node scripts/unreachable-endings-pool.mjs build --cutoff <YYYY-MM-DD|UTC time> [--out <pool.json>] [--index <index.json>] [--test-only] <saved view.json | directory> ...
//   node scripts/unreachable-endings-pool.mjs count --cutoff <YYYY-MM-DD|UTC time> [--out <counts.json>] [--index <index.json>] [--test-only] <saved view.json | directory> ...
//
// Save views separately: GET /api/open-work?id=<id>&events=1, header x-omnarai-self: 1.
// The cutoff is required. A UTC date includes that whole day; a UTC time includes that instant.
// A saved public index (GET /api/open-work) given with --index makes the builder refuse a missing problem.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { strictParse, sha256, canonical, answersOf, stepsFor, failReceipts, PINNED_ENGINE_COMMIT } from "./unreachable-endings.mjs";
import { requirementsFor, validateCompletion } from "../api/_work-completion.js";
import { isIntact, validateVerifier } from "../api/_work.js";

const ID = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const TIME = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z)?$/;
const obj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const fail = (m) => { throw new Error(m); };

function instant(s, label, allowDate = false) {
  if (typeof s !== "string") return fail(label + ": a UTC date or time is required");
  const m = TIME.exec(s);
  if (!m || (!allowDate && m[4] === undefined)) return fail(label + ": invalid UTC " + (allowDate ? "date or time" : "time"));
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = Number(m[4] ?? 0), mi = Number(m[5] ?? 0), se = Number(m[6] ?? 0);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1000 || date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d || h > 23 || mi > 59 || se > 59) return fail(label + ": invalid UTC date or time");
  if (m[4] === undefined) return Date.UTC(y, mo - 1, d, 23, 59, 59, 999);
  return Date.parse(s);
}

const projectVerifier = (v) => ({ id: v.id, kind: v.kind, method: structuredClone(v.method), lineage_id: v.lineage_id ?? null });
// T5 (revision 5): a run requirement whose verifier is not public at the cutoff is audited with this stand-in, and marked.
// The question is about the block's recording orders; whether its verifier exists yet is not part of it.
export const standInVerifier = (id) => ({ id, kind: "deterministic-test", method: { name: "stand-in-for-unregistered-verifier", version: "1" }, lineage_id: null });
const isTest = (v) => v.test_only === true || v.problem?.test_only === true ||
  (typeof v.problem?.title === "string" && v.problem.title.startsWith("TEST-ONLY"));

// T4 is carried by the auditor's answersOf. INCONCLUSIVE is never an answer.
export function poolAnswers(reqs) {
  return answersOf(reqs).filter((a) => ["pass", "fail", "accept", "act"].includes(a));
}

/** inputs: [{ label, text }]. No clock and no network. */
export function buildPool(inputs, { cutoff, testOnly = false, index = null } = {}) {
  if (cutoff === undefined || cutoff === null || cutoff === "") fail("--cutoff is required (no default)");
  const limit = instant(cutoff, "--cutoff", true);
  if (!Array.isArray(inputs) || inputs.length === 0) fail("no saved views given");

  const views = [];
  const seen = new Set();
  const globalVerifiers = new Map();
  for (const [n, input] of inputs.entries()) {
    const label = input.label || "input " + (n + 1);
    let v;
    try { v = strictParse(input.text, label); }
    catch (err) {
      const why = /duplicate key/.test(err.message) ? "duplicate key" : String(err.message).replace(/^.*?: /, "");
      fail(label + ": not strict JSON (" + why + ")");
    }
    if (!obj(v) || v.schema !== "open-work-events/1.0") fail(label + ": expected an open-work-events/1.0 view");
    const p = v.problem;
    if (!obj(p)) fail(label + ": problem missing");
    if (typeof p.id !== "string" || !ID.test(p.id)) fail(label + ": problem id malformed");
    if (!Number.isInteger(p.revision) || p.revision < 1 || p.revision > 9999) fail(label + ": revision malformed");
    if (p.schema !== "work-problem/1.0") fail(label + ": problem schema is not work-problem/1.0");
    const registered = instant(p.registered_at, label + ": problem.registered_at");
    if (!isIntact(p)) fail(label + ": problem integrity check failed");
    if (!Array.isArray(v.events) || !Array.isArray(v.verifiers)) fail(label + ": events and verifiers must be lists");
    const key = p.id + "@r" + p.revision;
    if (seen.has(key)) fail(label + ": duplicate view of " + key);
    seen.add(key);
    const local = new Map();
    for (const ver of v.verifiers) {
      if (!obj(ver) || validateVerifier(ver).length) fail(label + ": malformed verifier");
      if (!isIntact(ver)) fail(label + ": verifier integrity check failed");
      instant(ver.registered_at, label + ": verifier.registered_at");
      if (local.has(ver.id)) fail(label + ": duplicate verifier " + ver.id);
      local.set(ver.id, ver);
      const prev = globalVerifiers.get(ver.id);
      if (prev && prev.integrity.content_sha256 !== ver.integrity.content_sha256) fail(label + ": conflicting copies of verifier " + ver.id);
      globalVerifiers.set(ver.id, ver);
    }
    for (const ev of v.events) {
      if (!obj(ev) || ev.problem_id !== p.id || !Number.isInteger(ev.problem_revision) || ev.problem_revision < 1 || ev.problem_revision > 9999) fail(label + ": malformed event or event of another problem");
    }
    views.push({ v, p, registered, local, hash: sha256(input.text), test: isTest(v) });
  }

  const tests = views.filter((x) => x.test).length;
  if (tests && tests !== views.length) fail("TEST-ONLY and real views are mixed; refused");
  const poolTest = testOnly || tests === views.length;

  if (index !== null) {
    if (!obj(index) || index.schema !== "open-work-index/1.0" || !Array.isArray(index.problems)) fail("--index: expected an open-work-index/1.0 view");
    if (index.count !== undefined && index.count !== index.problems.length) fail("--index: count does not match its problems");
    const have = new Set(views.map((x) => x.p.id + "@r" + x.p.revision));
    const haveIds = new Set(views.map((x) => x.p.id));
    const missing = [];
    for (const row of index.problems) {
      if (!obj(row) || typeof row.id !== "string" || !ID.test(row.id)) fail("--index: malformed problem row");
      if (row.revision === undefined ? !haveIds.has(row.id) : !have.has(row.id + "@r" + row.revision)) missing.push(row.id + (row.revision !== undefined ? "@r" + row.revision : ""));
    }
    if (missing.length) fail("--index: saved views missing for " + missing.sort(cmp).join(", "));
  }

  views.sort((a, b) => cmp(a.p.id, b.p.id) || a.p.revision - b.p.revision);
  const available = (ver) => Boolean(ver) && instant(ver.registered_at, "verifier.registered_at") <= limit;
  const globalSorted = [...globalVerifiers.values()].filter(available).sort((a, b) => cmp(a.id, b.id));

  const entries = [], malformed = [], missingVerifiers = [], sources = [], afterCutoff = [], served = [];
  const byProblem = new Map();
  for (const x of views) {
    if (!byProblem.has(x.p.id)) byProblem.set(x.p.id, []);
    byProblem.get(x.p.id).push(x);
  }
  const notAudited = [];
  for (const [id, list] of byProblem) {
    const included = new Set(list.filter((x) => x.registered <= limit).map((x) => x.p.revision));
    let highest = 0;
    const after = new Set();
    for (const x of list) {
      highest = Math.max(highest, x.p.revision);
      if (x.registered > limit) after.add(x.p.revision);
      for (const ev of x.v.events) {
        if (typeof ev.occurred_at === "string" && TIME.test(ev.occurred_at) && Date.parse(ev.occurred_at) <= limit) highest = Math.max(highest, ev.problem_revision);
      }
    }
    for (let r = 1; r <= highest; r++) {
      if (included.has(r)) continue;
      if (after.has(r)) afterCutoff.push({ problem_id: id, revision: r });
      else notAudited.push({ problem_id: id, revision: r, status: "not audited", reason: "revision not served by the saved public views" });
    }
  }

  for (const x of views) {
    if (x.registered > limit) continue;
    const { p, local } = x;
    const base = { problem_id: p.id, revision: p.revision };
    sources.push({ ...base, view_sha256: x.hash, problem_sha256: p.integrity.content_sha256 });
    const criteria = Array.isArray(p.acceptance_criteria) ? p.acceptance_criteria : null;
    // T1: no completion block -> the engine's default block.
    const isDefault = !Object.hasOwn(p, "completion") || p.completion === null;
    const errors = [];
    if (!criteria || criteria.length === 0) errors.push("acceptance_criteria missing or empty");
    if (!isDefault) errors.push(...validateCompletion(p.completion, criteria ? criteria.length : 0));

    if (errors.length) {
      // Validation messages can contain unknown field names; report a fixed structural message.
      malformed.push({ ...base, reasons: errors.map((e) => e.includes("unknown field") ? e.replace(/unknown field[\s\S]*$/, "unknown field") : e) });
      served.push({ ...base, milestones: criteria ? criteria.length : 0, default_block: false });
      // Keep an unloadable entry so the auditor reports INCONCLUSIVE. Never drop the problem silently.
      let completion = isDefault ? null : structuredClone(p.completion);
      const unloadable = { malformed: "served problem or completion block does not load" };
      if (!isDefault && obj(completion) && validateCompletion(completion, Array.isArray(completion.milestones) ? completion.milestones.length : 0).length === 0) completion = unloadable;
      if (isDefault) completion = unloadable;
      entries.push({ control_id: p.id + "@r" + p.revision + "/malformed", ...base, milestone: 0, answer: null, completion, verifiers: [] });
      continue;
    }

    const reqsAll = isDefault
      ? requirementsFor({ acceptance_criteria: Array(criteria.length).fill("x") })
      : p.completion.milestones.map((m) => m.requires);
    served.push({ ...base, milestones: reqsAll.length, default_block: isDefault });
    const localSorted = [...local.values()].filter(available).sort((a, b) => cmp(a.id, b.id));
    const find = (id) => {
      const own = local.get(id);
      if (available(own)) return own;
      const other = globalVerifiers.get(id);
      return available(other) ? other : null;
    };

    reqsAll.forEach((reqs, milestone) => {
      const selected = new Map();
      const absent = new Set();
      // tested_result accepts any registered verifier. Prefer one served with this problem, then any served
      // with the other saved views. The auditor takes verifiers[0] when no passing run receipt is beside it.
      if (reqs.some((r) => r.kind === "tested_result")) {
        const named = reqs.filter((r) => r.kind === "answered_by_run").map((r) => find(r.verifier_id)).find(Boolean);
        const ver = named || localSorted[0] || globalSorted[0];
        if (ver) selected.set(ver.id, projectVerifier(ver));
        else absent.add("(any registered verifier for tested_result)");
      }
      for (const r of reqs) if (r.kind === "answered_by_run") {
        const ver = find(r.verifier_id);
        if (ver) selected.set(ver.id, projectVerifier(ver));
        else { absent.add(r.verifier_id); selected.set(r.verifier_id, standInVerifier(r.verifier_id)); }
      }
      const standIns = [...absent].filter((id) => selected.has(id));
      const verifiers = [...selected.values()];
      const answers = poolAnswers(reqs);
      if (!answers.length) fail(p.id + "@r" + p.revision + ": milestone " + (milestone + 1) + " has no answer");
      for (const answer of answers) {
        entries.push({
          control_id: p.id + "@r" + p.revision + "/m" + (milestone + 1) + "/" + answer,
          ...base, milestone, answer,
          completion: isDefault ? null : structuredClone(p.completion),
          ...(isDefault ? { criteria_count: criteria.length } : {}),
          verifiers: structuredClone(verifiers),
          ...(standIns.length ? { stand_in_verifiers: standIns } : {}),
        });
        for (const id of absent) missingVerifiers.push({ ...base, milestone, answer, verifier_id: id });
      }
    });
  }

  return {
    schema: "unreachable-endings-pool/1",
    test_only: poolTest,
    about: "Pool built offline from saved public events views (GET /api/open-work?id=<id>&events=1).",
    cutoff,
    pinned_engine_commit: PINNED_ENGINE_COMMIT,
    problems: [...new Set(served.map((s) => s.problem_id))],
    revisions_served: served,
    not_audited: notAudited,
    after_cutoff: afterCutoff,
    malformed,
    missing_verifiers: missingVerifiers,
    sources,
    entries,
  };
}

/** Counts only. Does not audit any pair. */
export function countPool(pool) {
  const over = [];
  let pairs = 0, defaultPairs = 0;
  const malformedKeys = new Set(pool.malformed.map((m) => m.problem_id + "@r" + m.revision));
  for (const e of pool.entries) {
    if (malformedKeys.has(e.problem_id + "@r" + e.revision)) continue;
    pairs++;
    const isDefault = e.completion === null;
    if (isDefault) defaultPairs++;
    const reqs = isDefault
      ? requirementsFor({ acceptance_criteria: Array(e.criteria_count).fill("x") })[e.milestone]
      : e.completion.milestones[e.milestone].requires;
    const layouts = {};
    for (const layout of ["one", "second", "per-fail"]) {
      const steps = stepsFor(reqs, e.milestone, e.answer, layout, e.verifiers);
      if (layout === "per-fail" && failReceipts(steps) < 2) continue; // built by the auditor only then
      layouts[layout] = { steps: steps.length, reviews: steps.filter((s) => s.op === "review").length };
    }
    const l = Object.values(layouts);
    const overSteps = l.some((x) => x.steps > 8), overReviews = l.some((x) => x.reviews > 5);
    if (overSteps || overReviews) over.push({
      problem_id: e.problem_id, revision: e.revision, milestone: e.milestone, answer: e.answer,
      more_than_8_steps: overSteps, more_than_5_reviews: overReviews, layouts,
    });
  }
  return {
    schema: "unreachable-endings-pool-counts/1",
    test_only: pool.test_only,
    cutoff: pool.cutoff,
    problems: pool.problems.length,
    revisions_served: pool.revisions_served.length,
    revisions_not_served: pool.not_audited.length,
    revisions_after_cutoff: pool.after_cutoff.length,
    milestones: pool.revisions_served.reduce((n, r) => n + r.milestones, 0),
    pairs,
    default_block_pairs: defaultPairs,
    malformed_revisions: pool.malformed.length,
    pairs_with_missing_verifiers: new Set(pool.missing_verifiers.map((m) => m.problem_id + "@r" + m.revision + "/" + m.milestone + "/" + m.answer)).size,
    pairs_over_limit: over,
    not_audited: pool.not_audited,
    missing_verifiers: pool.missing_verifiers,
  };
}

function main() {
  const args = process.argv.slice(2);
  const cmd = args.shift();
  if (cmd !== "build" && cmd !== "count") fail("usage: unreachable-endings-pool.mjs build|count --cutoff <UTC date or time> [--out <file>] [--index <index.json>] [--test-only] <saved view.json | directory> ...");
  const opts = {};
  const paths = [];
  let testOnly = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") { paths.push(...args.slice(i + 1)); break; }
    if (a === "--test-only") {
      if (testOnly) fail("--test-only given twice");
      testOnly = true;
    } else if (["--cutoff", "--out", "--index"].includes(a)) {
      if (Object.hasOwn(opts, a)) fail(a + " given twice");
      const value = args[++i];
      if (value === undefined || value === "" || value.startsWith("--")) fail(a + " needs a value");
      opts[a] = value;
    } else if (a.startsWith("--")) fail("unknown option " + a);
    else paths.push(a);
  }
  const cutoff = opts["--cutoff"];
  if (cutoff === undefined) fail("--cutoff is required (no default)");
  instant(cutoff, "--cutoff", true);
  const files = [];
  for (const p of paths) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) fail("inputs must be saved local files, not URLs");
    if (fs.statSync(p).isDirectory()) {
      for (const name of fs.readdirSync(p).sort(cmp)) {
        const f = path.join(p, name);
        if (name.endsWith(".json") && fs.statSync(f).isFile()) files.push(f);
      }
    } else files.push(p);
  }
  const decode = (f) => {
    const bytes = fs.readFileSync(f);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!Buffer.from(text, "utf8").equals(bytes)) fail(f + ": input is not plain UTF-8");
    return text;
  };
  const inputs = files.map((f) => ({ label: f, text: decode(f) }));
  const index = opts["--index"] ? strictParse(decode(opts["--index"]), "--index") : null;
  const pool = buildPool(inputs, { cutoff, testOnly, index });
  const out = canonical(cmd === "build" ? pool : countPool(pool));
  if (opts["--out"]) fs.writeFileSync(opts["--out"], out, { flag: "wx" });
  else process.stdout.write(out);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (err) {
    console.error("REFUSED: " + (err?.message || err));
    process.exit(2);
  }
}
