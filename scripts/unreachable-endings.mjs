#!/usr/bin/env node
// "Unreachable endings", milestone-1 instrument: the auditor over the four known-answer controls
// (revision 2, OMN-FP-1797801550535-c4440211, sections 3, 4 and 8). Built by Omnarai (Grok Bot), xAI,
// Round 51 item 2B, curator-prompted; initiated by xz. $0. No model call. No network.
//
//   node --import ./scripts/lib/register-mem-blob.mjs scripts/unreachable-endings.mjs rehearse
//   node --import ./scripts/lib/register-mem-blob.mjs scripts/unreachable-endings.mjs audit --pool <pool.json> --values <values.json> [--allow-test-only]
//
// For each (problem, revision, milestone, answer) in a pool file, the auditor registers a TEST-ONLY copy of the
// problem with that completion block on the in-memory store that scripts/local-engine.mjs serves (the real
// handlers, reached through scripts/lib/invoke.mjs, the same path the local engine's server uses), and builds
// every order of claim bind, receipt, reviews and act: with one claim per answer, with a second live claim for reviews
// and, when a pair needs two or more fail receipts (revision 5), with one live claim per fail receipt. It reads the milestone from the engine's own projection (api/_work-completion.js at be6f963,
// through deriveWorkPacket). One row per pair:
//   REACHABLE (with the order that reaches it) | UNREACHABLE | REACHABLE-ONLY-WITH-SECOND-CLAIM | INCONCLUSIVE.
// A block that does not load, a local-engine error, a timeout or a refused write is INCONCLUSIVE, never UNREACHABLE.
// An empty pool or an unloadable block makes the run INCONCLUSIVE. No prose is read.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CONTROLS_POOL = "research/open-work/unreachable-endings/fixtures/controls.pool.TEST-ONLY.json";
export const VALUES_FILE = "research/open-work/unreachable-endings/values.json";
export const PINNED_ENGINE_COMMIT = "be6f963cc18061c07b533b77113f8cd533484a05";

// Every Section 5 curator value (revision 2). All null until the curator sets them; refused while null.
export const SECTION5_VALUES = [
  "cutoff_date",
  "K",
  "solved_and_retired_counted",
  "second_claim_counted_as_unreachable",
  "m1_outside_review_count",
  "m2_outside_review_count",
  "m3_disposition_date",
  "review_cutoffs",
  "owners",
];

export const sha256 = (b) => createHash("sha256").update(b).digest("hex");

// ── Strict JSON: one value, no duplicate keys (V8) ─────────────────────────────────────────────────────
export function strictParse(text, label = "input") {
  let i = 0;
  const err = (m) => { throw new Error(`${label}: ${m} at offset ${i}`); };
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  function str() {
    const start = i; i++;
    while (i < text.length) {
      const c = text[i];
      if (c === "\\") { i += 2; continue; }
      if (c === '"') { i++; return JSON.parse(text.slice(start, i)); }
      i++;
    }
    err("unterminated string");
  }
  function value() {
    ws();
    const c = text[i];
    if (c === "{") {
      i++; const o = {}; const seen = new Set(); ws();
      if (text[i] === "}") { i++; return o; }
      for (;;) {
        ws(); if (text[i] !== '"') err("expected key");
        const k = str();
        if (seen.has(k)) err(`duplicate key ${JSON.stringify(k)}`);
        seen.add(k); ws();
        if (text[i] !== ":") err("expected ':'");
        i++; o[k] = value(); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return o; }
        err("expected ',' or '}'");
      }
    }
    if (c === "[") {
      i++; const a = []; ws();
      if (text[i] === "]") { i++; return a; }
      for (;;) {
        a.push(value()); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return a; }
        err("expected ',' or ']'");
      }
    }
    if (c === '"') return str();
    const m = /^(true|false|null|-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?)/.exec(text.slice(i));
    if (!m) err("unexpected token");
    i += m[0].length;
    return JSON.parse(m[0]);
  }
  const v = value(); ws();
  if (i !== text.length) err("trailing content");
  return v;
}

export function readStrictJSON(file, label) {
  return strictParse(fs.readFileSync(file, "utf8"), label || file);
}

// ── Values (V7: every curator value required, no default; refused while null) ──────────────────────────
export function checkValues(values) {
  const problems = [];
  if (!values || typeof values !== "object" || Array.isArray(values)) return { ok: false, problems: ["values must be an object"] };
  const v = values.values;
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, problems: ["values.values must be an object"] };
  for (const k of SECTION5_VALUES) {
    if (!Object.hasOwn(v, k)) problems.push(`${k}: missing`);
    else if (v[k] === null) problems.push(`${k}: null (curator value not set)`);
  }
  for (const k of Object.keys(v)) if (!SECTION5_VALUES.includes(k)) problems.push(`${k}: not a Section 5 value`);
  if (v.K !== null && v.K !== undefined && !(Number.isInteger(v.K) && v.K >= 0)) problems.push("K: must be a non-negative integer");
  for (const k of ["m1_outside_review_count", "m2_outside_review_count"]) if (v[k] !== null && v[k] !== undefined && !(Number.isInteger(v[k]) && v[k] >= 1)) problems.push(`${k}: must be a positive integer`);
  for (const k of ["solved_and_retired_counted", "second_claim_counted_as_unreachable"]) if (v[k] !== null && v[k] !== undefined && typeof v[k] !== "boolean") problems.push(`${k}: must be true or false`);
  return { ok: problems.length === 0, problems };
}

// ── Engine (loaded lazily; needs --import ./scripts/lib/register-mem-blob.mjs) ─────────────────────────
let E = null;
async function engine() {
  if (E) return E;
  const mem = await import("./lib/mem-blob.mjs");
  const { call } = await import("./lib/invoke.mjs");
  const { GROWN } = await import("./lib/fixtures.mjs");
  const store = await import("../api/_work-store.js");
  const W = await import("../api/_work.js");
  const C = await import("../api/_work-completion.js");
  process.env.INGEST_SECRET = "unreachable-endings-local-curator";
  process.env.OMNARAI_OPEN_WORK = "1";
  E = { mem, call, GROWN, store, W, C };
  return E;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AUTHOR = "Claude (Anthropic, Claude), TEST-ONLY auditor claim author";
const REVIEWERS = [
  { kind: "model", id: "Dot (OpenAI)", lineage_id: "openai-gpt" },
  { kind: "model", id: "Gemini (Google)", lineage_id: "google-gemini" },
  { kind: "model", id: "Grok (xAI)", lineage_id: "xai-grok" },
  { kind: "model", id: "DeepSeek", lineage_id: "deepseek" },
  { kind: "model", id: "Cleo (Meta)", lineage_id: "meta-llama" },
];

class EngineFault extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

async function withTimeout(promise, ms, what) {
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => rej(new EngineFault("timeout", `${what}: timeout after ${ms} ms`)), ms); });
  try { return await Promise.race([promise, timer]); } finally { clearTimeout(t); }
}

// The answers of a milestone (revision 5, T4). A milestone that names a run is answered by its runs, and a tested result,
// an accepting review or a curator act beside a run is a step of every order, not another answer (N-53-1). One that names
// a tested result and no run is answered by pass. One with neither has the one answer it names: accept, or act.
export function answersOf(reqs) {
  const out = [];
  for (const r of reqs) if (r.kind === "answered_by_run") for (const a of r.answers ?? ["pass", "fail"]) if (!out.includes(a)) out.push(a);
  if (out.length) return out;
  if (reqs.some((r) => r.kind === "tested_result")) return ["pass"];
  return [reqs.some((r) => r.kind === "accepted_by_reviewers") ? "accept" : "act"];
}

// The steps a pair's requirements name (UE-N4), every receipt included. One run requirement: a receipt with the pair's
// answer (or, if that requirement does not list it, its own first answer). A tested_result: a pass receipt, unless a run
// receipt is already a pass. A fail receipt refutes the claim it sits on, so in the second-claim layout a pass receipt
// beside a fail goes on claim B, with its reviews. A claim carries one fail receipt at most, so a pair with two or more
// has a third layout (revision 5, B-53-1): each fail receipt on its own live claim, and one more claim for the passes
// and the accepting reviews when the pair has any.
export const failReceipts = (steps) => steps.filter((s) => s.op === "receipt" && s.result === "fail").length;
export const reviewerFamilies = (steps) => steps.filter((s) => s.op === "review").length;
export function stepsFor(reqs, milestone, answer, layout, verifiers = []) {
  const receipts = new Map(); // verifier + result -> {verifier_id, result, reviews}
  const add = (verifier_id, result, reviews) => {
    const k = `${verifier_id} ${result}`;
    receipts.set(k, { verifier_id, result, reviews: Math.max(reviews, receipts.get(k)?.reviews ?? 0) });
  };
  for (const r of reqs) if (r.kind === "answered_by_run") { const a = r.answers ?? ["pass", "fail"]; add(r.verifier_id, a.includes(answer) ? answer : a[0], r.reviews_required ?? 0); }
  for (const r of reqs) if (r.kind === "tested_result") {
    const pass = [...receipts.values()].find((x) => x.result === "pass");
    add(pass?.verifier_id ?? verifiers[0]?.id ?? null, "pass", r.reviews_required ?? 1);
  }
  const list = [...receipts.values()];
  const anyFail = list.some((x) => x.result === "fail");
  const onReview = Math.max(0, ...reqs.filter((r) => r.kind === "accepted_by_reviewers").map((r) => r.reviews_required ?? 2));
  const fails = list.filter((x) => x.result === "fail");
  const letter = (i) => String.fromCharCode(65 + i);
  const perFail = layout === "per-fail";
  const clean = perFail ? letter(fails.length) : "B"; // the claim no fail receipt sits on
  const claimOf = (x) => (perFail ? (x.result === "fail" ? letter(fails.indexOf(x)) : clean) : layout === "second" && anyFail && x.result === "pass" ? "B" : "A");
  const steps = [];
  const claims = reqs.every((r) => r.kind === "curator_act") ? []
    : perFail ? [...fails.map((_, i) => letter(i)), ...(list.length > fails.length || onReview ? [clean] : [])]
    : layout === "second" ? ["A", "B"] : ["A"];
  for (const claim of claims) steps.push({ op: "bind", claim });
  for (const x of list) steps.push({ op: "receipt", claim: claimOf(x), result: x.result, verifier_id: x.verifier_id });
  let family = 0;
  for (const c of claims) {
    const n = Math.max(0, ...list.filter((x) => claimOf(x) === c).map((x) => x.reviews));
    for (let k = 0; k < n; k++) steps.push({ op: "review", claim: c, family: family++, milestone });
  }
  for (let k = 0; k < onReview; k++) steps.push({ op: "review", claim: layout === "one" ? "A" : clean, family: family++, milestone });
  const acts = reqs.filter((r) => r.kind === "curator_act").length;
  for (let k = 0; k < acts; k++) steps.push({ op: "act", milestone });
  return steps;
}

export const stepName = (s) => s.op === "bind" ? `bind ${s.claim}` : s.op === "receipt" ? `receipt ${s.result} on ${s.claim}` : s.op === "review" ? `review ${s.family + 1} on ${s.claim}` : `act milestone ${s.milestone + 1}`;

function permutations(list) {
  if (list.length <= 1) return [list];
  const out = [];
  const used = new Set();
  for (let i = 0; i < list.length; i++) {
    const key = JSON.stringify(list[i]);
    if (used.has(key)) continue;
    used.add(key);
    const rest = list.slice(0, i).concat(list.slice(i + 1));
    for (const p of permutations(rest)) out.push([list[i], ...p]);
  }
  return out;
}

async function newFootprint(e, problemId, n) {
  const r = await e.call("/api/contribute", { method: "POST", body: { work_id: problemId, identity: AUTHOR, answer: `TEST-ONLY unreachable-endings auditor claim source ${n}.` } });
  if (r.status !== 200 || !r.body?.received?.id) throw new EngineFault("error", `contribute failed: ${r.status}`);
  const a = await e.call("/api/council", { method: "POST", headers: { authorization: "Bearer unreachable-endings-local-curator" }, body: { action: "contribute-approve", id: r.body.received.id, origin_disclosure: "curator-prompted", note: "TEST-ONLY" } });
  if (a.status !== 200) throw new EngineFault("error", `admission failed: ${a.status}`);
  await sleep(2);
  const fp = (await e.call(`/api/footprints?id=${r.body.footprint_id}`)).body?.footprint;
  if (!fp) throw new EngineFault("error", "footprint not readable after admission");
  return fp;
}

async function project(e, problemId) {
  const pub = await e.store.loadPublicWork();
  const problem = pub.problems.find((p) => p.id === problemId);
  if (!problem) throw new EngineFault("error", "registered problem not public");
  return e.W.deriveWorkPacket({ problem, events: pub.events.filter((x) => x.problem_id === problemId), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers });
}

// Runs one order on a fresh in-memory engine. Returns { met, refused: [..], steps }.
async function runOrder(e, entry, order, timeoutMs) {
  return withTimeout((async () => {
    e.mem.__reset();
    e.mem.__seed("memory/grown.json", e.GROWN);
    const ms = entry.completion.milestones;
    // Revisions are registered in order: the store refuses revision 2 before revision 1 exists (relay #42; found by Grok
    // Bot's pool-builder test).
    const last = entry.revision ?? 1;
    let p;
    for (let r = 1; r <= last; r++) {
      p = await e.store.registerProblem({
        id: entry.problem_id, revision: r,
        title: "TEST-ONLY unreachable-endings auditor copy", objective: "TEST-ONLY: replay recording orders for one milestone.",
        acceptance_criteria: ms.map((_, i) => `milestone ${i + 1}`), completion: entry.completion,
      }, { curator: "xz" });
      if (r < last) await e.store.moderateWorkRecord({ record: `${p.id}@r${r}`, action: "admit", curator: "xz" });
    }
    await e.store.moderateWorkRecord({ record: `${p.id}@r${p.revision}`, action: "admit", curator: "xz" });
    for (const v of entry.verifiers || []) {
      await e.store.registerVerifier({ id: v.id, kind: v.kind, description: "TEST-ONLY copy of the registered verifier", method: v.method, lineage_id: v.lineage_id ?? null }, { curator: "xz" });
      await e.store.moderateWorkRecord({ record: `verifier:${v.id}`, action: "admit", curator: "xz" });
    }
    const claims = {}; const fps = {}; let fpN = 0;
    const refused = [];
    const record = async (input) => {
      await sleep(2);
      let ev;
      try { ev = await e.store.recordWorkEvent({ problem_id: p.id, problem_revision: p.revision, ...input }, { curator: "xz" }); }
      catch (err) { throw new EngineFault("refused_write", `write refused: ${err?.message || err}`); }
      await e.store.moderateWorkRecord({ record: ev.id, action: "admit", curator: "xz" });
      return ev;
    };
    for (const s of order) {
      if (s.op === "bind") {
        const fp = await newFootprint(e, p.id, ++fpN);
        const ev = await record({ kind: "advance_claimed", source: { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 } });
        claims[s.claim] = ev.id; fps[s.claim] = fp;
      } else if (s.op === "receipt") {
        if (!claims[s.claim]) { refused.push(`${stepName(s)}: claim not bound yet`); continue; }
        const v = (entry.verifiers || []).find((x) => x.id === s.verifier_id);
        if (!v) throw new EngineFault("error", "no verifier for the receipt");
        const fp = fps[s.claim];
        const receipt = e.W.seal({ schema: e.W.VERIFIER_RECEIPT_SCHEMA, id: e.W.mintReceiptId(Date.now(), Buffer.from([0, 0, 7, fpN + 1])), verifier_id: v.id,
          subject: { claim_event_id: claims[s.claim], footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 }, result: s.result, method: v.method,
          scope_note: "TEST-ONLY auditor receipt", limitations: ["TEST-ONLY"], executed_at: new Date().toISOString() });
        const ev = await record({ kind: s.result === "fail" ? "advance_refuted" : "advance_tested", claim_event_id: claims[s.claim], receipt });
        const pk = await project(e, p.id);
        const h = pk.history.find((x) => x.event_id === ev.id);
        if (h?.effect === "refused") refused.push(`${stepName(s)}: ${h.reason}`);
      } else if (s.op === "review") {
        if (!claims[s.claim]) { refused.push(`${stepName(s)}: claim not bound yet`); continue; }
        const ev = await record({ kind: "advance_reviewed", claim_event_id: claims[s.claim], review: { reviewer: REVIEWERS[s.family], decision: "accept", criteria_met: [s.milestone], limitations: ["TEST-ONLY"], basis: "TEST-ONLY auditor review" } });
        const pk = await project(e, p.id);
        const h = pk.history.find((x) => x.event_id === ev.id);
        if (h?.effect === "refused") refused.push(`${stepName(s)}: ${h.reason}`);
      } else if (s.op === "act") {
        const ev = await record({ kind: "curator_act", milestone: s.milestone, note: "TEST-ONLY auditor act", evidence: "TEST-ONLY" });
        const pk = await project(e, p.id);
        const h = pk.history.find((x) => x.event_id === ev.id);
        if (h?.effect === "refused") refused.push(`${stepName(s)}: ${h.reason}`);
      }
    }
    const pk = await project(e, p.id);
    const m = pk.milestones[entry.milestone];
    if (!m) throw new EngineFault("error", "milestone index not in projection");
    return { met: m.met === true, refused };
  })(), timeoutMs, "order");
}

function blockLoads(e, entry) {
  const problems = [];
  if (!entry || typeof entry !== "object") return ["entry is not an object"];
  const ms = entry.completion?.milestones;
  if (!Array.isArray(ms)) return ["completion.milestones missing"];
  if (!Number.isInteger(entry.milestone) || entry.milestone < 0 || entry.milestone >= ms.length) problems.push("milestone index out of range");
  if (!/^OMN-WORK-\d{13}-[0-9a-f]{8}$/.test(entry.problem_id || "")) problems.push("problem_id malformed");
  const errs = e.C.validateCompletion(entry.completion, ms.length);
  problems.push(...errs);
  if (!problems.length) {
    const reqs = ms[entry.milestone].requires;
    const answers = answersOf(reqs);
    if (!answers.includes(entry.answer)) problems.push(`answer ${JSON.stringify(entry.answer)} is not one the requirements name (${answers.join(", ")})`);
    for (const r of reqs) if (r.kind === "answered_by_run" && !(entry.verifiers || []).some((v) => v.id === r.verifier_id)) problems.push(`verifier ${r.verifier_id} not supplied`);
    if (reqs.some((r) => r.kind === "tested_result") && !(entry.verifiers || []).length) problems.push("no verifier supplied for tested_result");
  }
  return problems;
}

// Refusals that come from a step's place in the order: its claim is not bound yet, or an earlier step already refuted it.
const ORDER_REFUSAL = /: (claim not bound yet|claim-is-(refuted|superseded))$/;

export async function auditPool(pool, { timeoutMs = 60000, dropOrders = null, maxSteps = 8 } = {}) {
  const e = await engine();
  const result = { schema: "unreachable-endings-audit/1", pinned_engine_commit: PINNED_ENGINE_COMMIT, test_only: pool?.test_only === true, run: "OK", reasons: [], rows: [] };
  const entries = Array.isArray(pool?.entries) ? pool.entries : null;
  if (!entries || entries.length === 0) {
    result.run = "INCONCLUSIVE"; result.reasons.push(entries ? "empty pool" : "pool has no entries list");
    return result;
  }
  for (const given of entries) {
    // T1 (revision 4): a problem registered without a completion block is audited with the block the engine applies to it
    // (requirementsFor in api/_work-completion.js: one tested_result with 1 review per milestone).
    const isDefault = given && given.completion === null && Number.isInteger(given.criteria_count) && given.criteria_count > 0;
    const entry = isDefault ? { ...given, completion: { milestones: e.C.requirementsFor({ acceptance_criteria: Array(given.criteria_count).fill("x") }).map((requires) => ({ requires })) } } : given;
    const row = { control_id: entry?.control_id ?? null, problem_id: entry?.problem_id ?? null, revision: entry?.revision ?? null, milestone: entry?.milestone ?? null, answer: entry?.answer ?? null, ...(isDefault ? { default_block: true } : {}), ...(entry?.stand_in_verifiers ? { stand_in_verifiers: entry.stand_in_verifiers } : {}) };
    const load = blockLoads(e, entry);
    if (load.length) {
      Object.assign(row, { row: "INCONCLUSIVE", reason: `block does not load: ${load.join("; ")}` });
      result.rows.push(row); result.run = "INCONCLUSIVE"; result.reasons.push(`${row.control_id ?? row.problem_id}: block does not load`);
      continue;
    }
    const reqs = entry.completion.milestones[entry.milestone].requires;
    const layouts = {};
    let fault = null;
    for (const layout of ["one", "second", "per-fail"]) {
      const steps = stepsFor(reqs, entry.milestone, entry.answer, layout, entry.verifiers || []);
      if (layout === "per-fail" && failReceipts(steps) < 2) continue; // the first two layouts already hold it
      // N-53-2: every review comes from a different family, and five are named. More cannot be audited, so it is not guessed.
      if (reviewerFamilies(steps) > REVIEWERS.length) { fault = `too many reviewer families (${reviewerFamilies(steps)} needed, ${REVIEWERS.length} named)`; break; }
      if (steps.length > maxSteps) { fault = `order set too large (${steps.length} steps)`; break; }
      let orders = permutations(steps);
      if (dropOrders) orders = orders.filter((o) => !dropOrders(o.map(stepName), layout, entry));
      const reaching = []; let refusedOrders = 0; const refusedReasons = new Set();
      try {
        for (const o of orders) {
          const r = await runOrder(e, entry, o, timeoutMs);
          if (r.refused.length) { refusedOrders++; r.refused.forEach((x) => refusedReasons.add(x.replace(/: claim not bound yet$/, ": claim not bound yet"))); }
          // T3 (revision 4): only a refusal caused by the step's place in the order may fail that order.
          const other = r.refused.find((x) => !ORDER_REFUSAL.test(x));
          if (other) throw new EngineFault("refused_step", other);
          // An order with a refused step does not meet the milestone (section 3), even if the milestone reads met without
          // that step: a fail receipt refused before its bind would otherwise let a pass alone answer the pair "fail".
          if (r.met && !r.refused.length) reaching.push(o.map(stepName));
        }
      } catch (err) {
        fault = `${err instanceof EngineFault ? err.kind : "error"}: ${err?.message || err}`;
        break;
      }
      layouts[layout] = { orders_built: orders.length, orders_reaching: reaching.length, first_reaching_order: reaching[0] ?? null, orders_with_refused_step: refusedOrders, refused_step_reasons: [...refusedReasons].sort() };
    }
    if (fault) {
      Object.assign(row, { row: "INCONCLUSIVE", reason: fault });
      result.rows.push(row); result.run = "INCONCLUSIVE"; result.reasons.push(`${row.control_id ?? row.problem_id}: ${fault}`);
      continue;
    }
    const one = layouts.one, two = layouts.second, perFail = layouts["per-fail"];
    if (one.orders_reaching > 0) Object.assign(row, { row: "REACHABLE", order: one.first_reaching_order, layout: "one claim per answer" });
    else if (two.orders_reaching > 0) Object.assign(row, { row: "REACHABLE-ONLY-WITH-SECOND-CLAIM", order: two.first_reaching_order, layout: "second live claim for reviews" });
    else if (perFail?.orders_reaching > 0) Object.assign(row, { row: "REACHABLE-ONLY-WITH-SECOND-CLAIM", order: perFail.first_reaching_order, layout: "one live claim per fail receipt" });
    // Revision 3, section 3: a step refused because of its place in the order only means THAT order fails; it is counted
    // below. INCONCLUSIVE is for a store-refused write, an exception or a timeout (the fault path above). Until relay #41
    // any refused step made the row INCONCLUSIVE, so no pair that needs a claim could ever be UNREACHABLE.
    else Object.assign(row, { row: "UNREACHABLE" });
    row.one_claim = one; row.second_claim = two;
    if (perFail) row.claim_per_fail = perFail;
    result.rows.push(row);
  }
  return result;
}

// Milestone 2's verdict (section 4): the pairs unreachable with one claim, at most K = PASS, more = FAIL. Any INCONCLUSIVE
// row makes it INCONCLUSIVE. Every pair is counted; the curator's values decide only what the text leaves to them.
export function verdictOf(result, v) {
  if (v.solved_and_retired_counted !== true) return { verdict: "INCONCLUSIVE", reason: "counting open problems only is not built" };
  if (result.run !== "OK") return { verdict: "INCONCLUSIVE", reason: "the run is INCONCLUSIVE" };
  const counts = { REACHABLE: 0, "REACHABLE-ONLY-WITH-SECOND-CLAIM": 0, UNREACHABLE: 0 };
  for (const r of result.rows) counts[r.row]++;
  const counted = counts.UNREACHABLE + (v.second_claim_counted_as_unreachable ? counts["REACHABLE-ONLY-WITH-SECOND-CLAIM"] : 0);
  return { verdict: counted <= v.K ? "PASS" : "FAIL", counted_unreachable: counted, K: v.K, pairs: result.rows.length, counts };
}

export function canonical(obj) { return JSON.stringify(obj, null, 2) + "\n"; }

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  if (cmd === "rehearse") {
    const pool = readStrictJSON(path.join(ROOT, CONTROLS_POOL), "controls pool");
    if (pool.test_only !== true) { console.log(canonical({ run: "INCONCLUSIVE", reasons: ["rehearse needs the TEST-ONLY controls pool"] })); process.exit(2); }
    const res = await auditPool(pool);
    const expected = pool.entries.map((x) => ({ control_id: x.control_id, expected_row: x.expected_row }));
    const controls = res.rows.map((r) => {
      const ex = expected.find((x) => x.control_id === r.control_id)?.expected_row ?? null;
      return { control_id: r.control_id, problem_id: r.problem_id, milestone: r.milestone, answer: r.answer, expected_row: ex, got_row: r.row, match: ex === r.row, ...(r.order ? { order: r.order } : {}), ...(r.reason ? { reason: r.reason } : {}),
        one_claim_orders: r.one_claim ? `${r.one_claim.orders_reaching}/${r.one_claim.orders_built} reach` : null, second_claim_orders: r.second_claim ? `${r.second_claim.orders_reaching}/${r.second_claim.orders_built} reach` : null,
        ...(r.claim_per_fail ? { claim_per_fail_orders: `${r.claim_per_fail.orders_reaching}/${r.claim_per_fail.orders_built} reach` } : {}) };
    });
    // The rehearsal passes when every control's row matches. The malformed control makes the audit run itself
    // INCONCLUSIVE by design (section 3), so the run status is reported beside the control rows.
    const allMatch = controls.length === pool.entries.length && controls.length > 0 && controls.every((c) => c.match);
    const out = canonical({ schema: "unreachable-endings-rehearsal/1", test_only: true, pinned_engine_commit: PINNED_ENGINE_COMMIT, pool_sha256: sha256(fs.readFileSync(path.join(ROOT, CONTROLS_POOL))), real_blocks: pool.real_blocks, rehearsal: allMatch ? "PASS" : "FAIL", audit_run_status: res.run, audit_run_reasons: res.reasons, controls });
    process.stdout.write(out);
    process.exit(allMatch ? 0 : 1);
  }
  if (cmd === "audit") {
    const poolPath = opt("--pool"), valuesPath = opt("--values") || path.join(ROOT, VALUES_FILE);
    if (!poolPath) { console.error("usage: audit --pool <pool.json> [--values <values.json>] [--allow-test-only]"); process.exit(2); }
    let values;
    try { values = readStrictJSON(valuesPath, "values"); } catch (err) { console.log(canonical({ run: "REFUSED", reasons: [String(err.message)] })); process.exit(2); }
    const cv = checkValues(values);
    if (!cv.ok) { console.log(canonical({ run: "REFUSED", reasons: cv.problems })); process.exit(2); }
    let pool;
    try { pool = readStrictJSON(poolPath, "pool"); } catch (err) { console.log(canonical({ run: "INCONCLUSIVE", reasons: [String(err.message)] })); process.exit(3); }
    if (pool.test_only === true && !args.includes("--allow-test-only")) { console.log(canonical({ run: "REFUSED", reasons: ["TEST-ONLY pool refused on the real path (V4)"] })); process.exit(2); }
    const res = await auditPool(pool);
    process.stdout.write(canonical({ ...verdictOf(res, values.values), pool_sha256: sha256(fs.readFileSync(poolPath)), values_sha256: sha256(fs.readFileSync(valuesPath)), ...res }));
    process.exit(res.run === "OK" ? 0 : 3);
  }
  if (cmd === "check-values") {
    let values;
    try { values = readStrictJSON(opt("--values") || path.join(ROOT, VALUES_FILE), "values"); } catch (err) { console.log(canonical({ values: "REFUSED", reasons: [String(err.message)] })); process.exit(2); }
    const cv = checkValues(values);
    console.log(canonical({ values: cv.ok ? "SET" : "REFUSED", reasons: cv.problems }));
    process.exit(cv.ok ? 0 : 2);
  }
  console.error("usage: unreachable-endings.mjs rehearse | audit --pool <pool.json> | check-values");
  process.exit(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.log(canonical({ run: "INCONCLUSIVE", reasons: [String(err?.stack || err)] })); process.exit(3); });
}
