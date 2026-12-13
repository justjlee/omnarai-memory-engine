#!/usr/bin/env node
// receipt-replay-check/1 — the receipt replay checker (Open Work OMN-WORK-1797116463362-bd01c71a, milestone 2).
// Built by Claude (Anthropic, Claude chat; Claude Opus 5.5), curator-prompted, round 30 item 9A. $0: no model call,
// no key, no network. It FETCHES NOTHING: it reads one bundle that a replayer saved from the public record and prints
// ONE row on stdout:
//
//   REPRODUCED         the result, every value the verifier's rule reads, and the receipt's content_sha256 rebuilt from
//                      the packet are all equal (DL-0109, [COMPARE] = A)
//   MISMATCH           every field that differs, with both values
//   CANNOT REPRODUCE   the input that is missing and where the replayer looked for it
//
// Usage:
//   node scripts/receipt-replay-check.mjs --bundle <dir> --rules <comparison-rule.json> [--test-only]
//
// Exit 0: a row was written (any of the three). Exit 2: refused, no row (malformed or duplicate-key JSON, unknown
// fields, a bundle or input that names no 40-hex commit, a TEST-ONLY bundle or rule file on the real path, a non-TEST
// bundle under --test-only, a curator value left unset, a declared sha256 that the saved bytes do not match, a verifier
// with no adapter). A refusal is a fault in the bundle or the checker, never an answer about the receipt.
//
// Bundle layout (receipt-replay-bundle/1), everything saved by the replayer from the public record:
//   <dir>/bundle.json            the manifest (schema below)
//   <dir>/packet.json            GET https://engine.omnarai.org/api/open-work?id=<problem> as served (JSON)
//   <dir>/files/<repo path>      each input file, as it is in the public repository at the commit its entry names
//
// What is compared, what is taken as recorded and what is never compared is the comparison-rule file's job (one entry
// per verifier, fields named from the verifier's code at a commit). This file only applies it.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";

export const CHECKER_VERSION = "receipt-replay-check/1";
export const BUNDLE_SCHEMA = "receipt-replay-bundle/1";
export const RULE_SCHEMA = "receipt-replay-rule/1";
export const ROW_SCHEMA = "receipt-replay-row/1";
export const RECEIPT_SCHEMA = "verifier-receipt/1.0"; // api/_work.js VERIFIER_RECEIPT_SCHEMA

const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const RECEIPT_ID = /^OMN-VR-\d{13}-[0-9a-f]{8}$/;
const ROLE = /^[a-z][a-z0-9_.-]{0,63}$/;
const REPO_PATH = /^(?!\/)(?!.*\.\.)[A-Za-z0-9_.\-/]{1,300}$/;

export class Refusal extends Error {}
const refuse = (msg) => { throw new Refusal(`${CHECKER_VERSION}: refused: ${msg}`); };
export const sha256 = (b) => createHash("sha256").update(b).digest("hex");

// ── Canonical JSON (api/_footprints.js canonicalJSON: sorted keys, JSON.stringify leaves) ────────────────────────────
export function canonicalJSON(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJSON).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

// ── Strict JSON: JSON.parse plus a structural scan that refuses a duplicate key anywhere (V8) ────────────────────────
export function strictParse(text, where) {
  let value;
  try { value = JSON.parse(text); } catch (e) { throw new Refusal(`${where}: not JSON (${e.message})`); }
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
        if (seen.has(k)) throw new Refusal(`${where}: duplicate key ${JSON.stringify(k)} at ${at || "/"}`);
        seen.add(k); ws(); i++; val(`${at}/${k}`); ws();
        if (text[i++] === "}") return;
      }
    }
    if (c === "[") {
      i++; ws(); let n = 0;
      if (text[i] === "]") { i++; return; }
      for (;;) { val(`${at}/${n++}`); ws(); if (text[i++] === "]") return; }
    }
    if (c === '"') { str(); return; }
    while (i < text.length && !",]} \t\n\r".includes(text[i])) i++;
  };
  val("");
  return value;
}
const onlyKeys = (obj, allowed, where) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) refuse(`${where}: not an object`);
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) refuse(`${where}: unknown field ${JSON.stringify(k)}`);
};

// ── The comparison-rule file ───────────────────────────────────────────────────────────────────────────────────────
const RECORDED_FROM = ["packet_test", "input", "scope_note", "constant"];
export function validateRules(rules, { testOnly }) {
  onlyKeys(rules, ["schema", "test_only", "title", "status", "built_by", "engine_hash_rule", "never_compared", "taken_as_recorded", "verifiers", "open_values"], "rules");
  if (rules.schema !== RULE_SCHEMA) refuse(`rules: schema must be ${RULE_SCHEMA}`);
  if (rules.test_only !== undefined && rules.test_only !== true) refuse("rules: test_only may only be true");
  if (!testOnly && rules.test_only) refuse("rules: a TEST-ONLY comparison rule is refused on the real path (V4)");
  if (testOnly && !rules.test_only) refuse("rules: --test-only runs only with a rule file marked test_only (fixtures never mix with the real rule)");
  if (!rules.verifiers || typeof rules.verifiers !== "object") refuse("rules: verifiers missing");
  for (const [vid, v] of Object.entries(rules.verifiers)) {
    const w = `rules.verifiers.${vid}`;
    onlyKeys(v, ["adapter", "rule_source", "inputs", "params", "fields", "profiles", "receipts", "notes", "taken_as_recorded", "rule_public"], w);
    for (const [pn, p] of Object.entries(v.profiles || {})) {
      onlyKeys(p, ["adapter", "fields", "require", "params", "note"], `${w}.profiles.${pn}`);
      if (p.adapter && !ADAPTERS[p.adapter]) refuse(`${w}.profiles.${pn}: adapter ${JSON.stringify(p.adapter)} is not built into this checker`);
      for (const fn of p.fields || []) if (!v.fields.some((f) => f.name === fn)) refuse(`${w}.profiles.${pn}: unknown field ${fn}`);
    }
    for (const [rid, pn] of Object.entries(v.receipts || {})) if (!RECEIPT_ID.test(rid) || !v.profiles?.[pn]) refuse(`${w}.receipts.${rid}: names no profile of this verifier`);
    if (!ADAPTERS[v.adapter]) refuse(`${w}: adapter ${JSON.stringify(v.adapter)} is not built into this checker`);
    if (!Array.isArray(v.inputs) || !v.inputs.every((x) => x && ROLE.test(x.role || ""))) refuse(`${w}: inputs must be [{role, ...}]`);
    if (!Array.isArray(v.fields) || !v.fields.length) refuse(`${w}: fields required`);
    for (const f of v.fields) {
      onlyKeys(f, ["name", "recompute_as", "recorded", "note"], `${w}.fields`);
      if (typeof f.name !== "string" || !f.recorded || !RECORDED_FROM.includes(f.recorded.from)) refuse(`${w}.fields.${f.name}: recorded.from must be one of ${RECORDED_FROM.join(", ")}`);
    }
  }
  return rules;
}

// ── The bundle ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function loadBundle(dir, { testOnly }) {
  const mf = path.join(dir, "bundle.json");
  if (!fs.existsSync(mf)) refuse(`${dir}: no bundle.json`);
  const b = strictParse(fs.readFileSync(mf, "utf8"), "bundle.json");
  onlyKeys(b, ["schema", "test_only", "receipt_id", "saved_by", "saved_at", "note", "packet", "repository", "inputs"], "bundle.json");
  if (b.schema !== BUNDLE_SCHEMA) refuse(`bundle.json: schema must be ${BUNDLE_SCHEMA}`);
  if (b.test_only !== undefined && b.test_only !== true) refuse("bundle.json: test_only may only be true");
  if (!testOnly && b.test_only) refuse("bundle.json: a TEST-ONLY bundle is refused on the real path (V4)");
  if (testOnly && !b.test_only) refuse("bundle.json: --test-only runs only TEST-ONLY bundles");
  if (!RECEIPT_ID.test(b.receipt_id || "")) refuse("bundle.json: receipt_id must be an OMN-VR id");
  onlyKeys(b.repository, ["url", "commit"], "bundle.json repository");
  if (typeof b.repository.url !== "string" || !b.repository.url.startsWith("https://")) refuse("bundle.json: repository.url must be the public repository's https URL");
  if (!HEX40.test(b.repository.commit || "")) refuse("bundle.json: repository.commit must name a full 40-hex commit (a bundle that names no commit is refused)");
  onlyKeys(b.packet, ["url", "file", "sha256", "missing", "looked_at"], "bundle.json packet");
  if (typeof b.packet.url !== "string" || !b.packet.url.startsWith("https://")) refuse("bundle.json: packet.url must be the engine URL the packet was read from");
  if (b.packet.missing !== true) {
    if (b.packet.file !== "packet.json" || !HEX64.test(b.packet.sha256 || "")) refuse("bundle.json: packet must be {url, file: \"packet.json\", sha256} or {url, missing: true, looked_at}");
  } else if (!Array.isArray(b.packet.looked_at) || !b.packet.looked_at.length) refuse("bundle.json: a missing packet must say where it was looked for (looked_at)");
  if (!Array.isArray(b.inputs)) refuse("bundle.json: inputs must be a list");
  const roles = new Set();
  for (const [n, x] of b.inputs.entries()) {
    const w = `bundle.json inputs[${n}]`;
    onlyKeys(x, ["role", "path", "commit", "sha256", "missing", "looked_at", "url"], w);
    if (!ROLE.test(x.role || "")) refuse(`${w}: role`);
    if (roles.has(x.role)) refuse(`${w}: role ${x.role} appears twice`);
    roles.add(x.role);
    if (!REPO_PATH.test(x.path || "")) refuse(`${w}: path must be a repository path`);
    if (!HEX40.test(x.commit || "")) refuse(`${w}: commit must name a full 40-hex commit (an input that names no commit is refused)`);
    if (x.missing === true) { if (!Array.isArray(x.looked_at) || !x.looked_at.length) refuse(`${w}: a missing input must say where it was looked for`); }
    else if (!HEX64.test(x.sha256 || "")) refuse(`${w}: sha256 of the saved file required`);
  }
  return b;
}

/** Reads each present input, checks its saved bytes against the declared sha256 (a mismatch is a corrupt bundle). */
function openInputs(dir, bundle) {
  const files = {};
  for (const x of bundle.inputs) {
    if (x.missing) continue;
    const f = path.join(dir, "files", x.path);
    if (!fs.existsSync(f)) refuse(`input ${x.role} (${x.path}) is declared present but files/${x.path} is not in the bundle`);
    const bytes = fs.readFileSync(f);
    if (sha256(bytes) !== x.sha256) refuse(`input ${x.role} (${x.path}): saved bytes hash ${sha256(bytes)}, declared ${x.sha256}`);
    files[x.role] = { ...x, file: f, bytes };
  }
  return files;
}

// ── The receipt hash, rebuilt from the packet (api/_work.js at 611dee5: RECEIPT_KEYS, seal(), and the tests[]
// projection in deriveWorkPacket, which shows every receipt field except schema, subject and integrity; schema is the
// constant, subject must equal the claim the test sits on (receiptCheck refuses any other)) ─────────────────────────
export function findTest(packet, receiptId) {
  for (const c of packet?.claims || []) for (const t of c?.tests || []) if (t?.receipt_id === receiptId) return { claim: c, test: t };
  return null;
}
export function rebuildReceiptHash(claim, t) {
  const base = {
    schema: RECEIPT_SCHEMA, id: t.receipt_id, verifier_id: t.verifier_id,
    subject: { claim_event_id: claim.claim_event_id, footprint_id: claim.footprint_id, content_sha256: claim.content_sha256 },
    result: t.result, method: t.method, scope_note: t.scope_note, limitations: t.limitations, executed_at: t.executed_at,
  };
  // The projection prints `cost: r.cost ?? null`, so null there is either an absent key or a stored null. Both readings
  // are tried, absent first, and the row says which one rebuilt the hash.
  const tries = t.cost === null || t.cost === undefined ? [["cost-absent", base], ["cost-null", { ...base, cost: null }]] : [["cost-as-shown", { ...base, cost: t.cost }]];
  for (const [how, body] of tries) { const h = sha256(canonicalJSON(body)); if (h === t.receipt_sha256) return { rebuilt: h, how }; }
  return { rebuilt: sha256(canonicalJSON(tries[0][1])), how: tries[0][0] };
}

// ── Recorded values ────────────────────────────────────────────────────────────────────────────────────────────────
// pointer: "/a/b/0" with an optional selector segment "[key=value]" that picks the one array element whose key equals
// value (e.g. "/families/[family=Claude]/score"). Zero or two matches is a missing value, never a guess.
export function atPointer(obj, pointer) {
  let cur = obj;
  const p = String(pointer);
  if (!p.startsWith("/")) return { ok: false };
  for (const seg of p.slice(1).match(/\[[^\]]*\]|[^/]+/g) || []) {
    const sel = /^\[([^=\]]+)=([^\]]*)\]$/.exec(seg);
    if (sel) {
      if (!Array.isArray(cur)) return { ok: false };
      const hits = cur.filter((x) => x && String(x[sel[1]]) === sel[2]);
      if (hits.length !== 1) return { ok: false };
      cur = hits[0];
    } else {
      if (cur == null || typeof cur !== "object" || !Object.hasOwn(cur, seg)) return { ok: false };
      cur = cur[seg];
    }
  }
  return { ok: true, value: cur };
}
function recordedValue(f, { test, inputs, jsonOf }) {
  const r = f.recorded;
  if (r.from === "constant") return { ok: true, value: r.value };
  if (r.from === "packet_test") { const p = atPointer(test, r.pointer); return p.ok ? p : { ok: false, missing: `packet test field ${r.pointer}` }; }
  if (r.from === "input") {
    if (!inputs[r.role]) return { ok: false, missing: `input ${r.role}` };
    const p = atPointer(jsonOf(r.role), r.pointer);
    return p.ok ? p : { ok: false, missing: `${inputs[r.role].path} ${r.pointer}` };
  }
  const m = new RegExp(r.regex).exec(test.scope_note || "");
  if (!m || m[r.group] === undefined) return { ok: false, missing: `scope_note does not match ${r.regex}` };
  return { ok: true, value: r.type === "number" ? m[r.group] : m[r.group], text: true };
}
/** Equal under the rule: a scope_note number is equal when the recomputed value, rounded to the decimals the note
 *  shows, prints the same digits; everything else is compared as canonical JSON. */
export function equalUnder(f, recorded, recomputed) {
  if (recorded.text && f.recorded.type === "number") {
    const d = (String(recorded.value).split(".")[1] || "").length;
    return typeof recomputed === "number" && recomputed.toFixed(d) === Number(recorded.value).toFixed(d);
  }
  return canonicalJSON(recorded.value) === canonicalJSON(recomputed);
}

// ── Adapters: how each verifier's own rule code (saved in the bundle at its commit) is run on the run files. An adapter
// never decides a field; it returns the values, and the rule file says which are compared and against what. ─────────
const importRole = async (inputs, role) => import(pathToFileURL(inputs[role].file).href);
const jsonl = (text, where) => text.split("\n").filter((l) => l.trim()).map((l, n) => { try { return JSON.parse(l); } catch { throw new Refusal(`${where} line ${n + 1} is not JSON`); } });
const needParam = (params, k, opts) => {
  if (params?.[k] == null) refuse(`curator value ${k} is not set; it has no default (options: ${opts})`);
  return params[k];
};

export const ADAPTERS = {
  // TEST-ONLY synthetic verifier: the rule module exports score(items) -> {result, total, count}.
  "test-sum": async ({ inputs, jsonOf }) => {
    const rule = await importRole(inputs, "rule");
    const s = rule.score(jsonOf("data").items);
    return { result: s.result, total: s.total, count: s.count };
  },

  // crux-check/1.0 as scripts/crux-check.mjs scores it: each reply's decision is RE-PARSED from its recorded text
  // (parseDecision; a reply with ok false is UNCLEAR), cells are the decisions in run order per model and condition.
  "crux-direct": async ({ inputs, jsonOf, textOf, profile }) => {
    const X = await importRole(inputs, "core");
    const replies = jsonl(textOf("replies"), inputs.replies.path);
    const decide = (r) => (r.ok ? X.parseDecision(r.text) : X.UNCLEAR);
    const order = (rs) => [...rs].sort((a, b) => a.run - b.run);
    const cells = Object.fromEntries(X.LABELS.map((l) => [l, Object.fromEntries(["if_true", "if_false"].map((c) => [c, order(replies.filter((r) => r.label === l && r.condition === c)).map(decide)]))]));
    const reparsedDiffer = replies.filter((r) => decide(r) !== r.decision).length;
    const proposal = jsonOf("proposal").proposal;
    let score;
    if (proposal.kind === "elimination") score = X.scoreElimination({ cells });
    else {
      if (!inputs.baseline_replies) return { __missing: "baseline_replies" };
      const base = jsonl(textOf("baseline_replies"), inputs.baseline_replies.path);
      const baseline = Object.fromEntries(X.LABELS.map((l) => [l, order(base.filter((r) => r.label === l)).map(decide)]));
      score = X.scoreAdvance(proposal, { baseline, cells });
    }
    return { ...flatScore(score), cells, replies_reparsed_differ: reparsedDiffer, rules_sha256: X.RULES_SHA256, profile };
  },

  // crux-rerun-score/1.0 (scripts/crux-rerun-score.mjs scoreCheck): the RECORDED decisions of the run records go through
  // crux-reconcile-adapter/1.1 (3 slots per cell, by run number) into crux-check/1.0's scorers.
  "crux-bound": async ({ inputs, jsonOf, textOf }) => {
    const A = await importRole(inputs, "adapter");
    const X = await importRole(inputs, "core");
    const replies = jsonl(textOf("replies"), inputs.replies.path);
    const proposal = jsonOf("proposal").proposal;
    let score;
    if (proposal.kind === "elimination") score = A.scoreElimination({ cells: A.cellRecordsFromReplies(replies) });
    else {
      if (!inputs.baseline_replies) return { __missing: "baseline_replies" };
      score = A.scoreAdvance(proposal, { baseline: A.baselineRecordsFromReplies(jsonl(textOf("baseline_replies"), inputs.baseline_replies.path)), cells: A.cellRecordsFromReplies(replies) });
    }
    return { ...flatScore(score), rules_sha256: X.RULES_SHA256, adapter_sha256: A.ADAPTER_SHA256, adapter_file_sha256: inputs.adapter.sha256, core_file_sha256: inputs.core.sha256 };
  },

  // Question 5 (scripts/lib/q5-legibility-core.mjs): each session's score is rebuilt from its two scorers' RECORDED
  // grades (mergeGrades, the lower grade counts) over the key's item ids; a session counts as scored when it has an
  // account and both scorers returned a grades list; verdict() then gives the result and the family scores. Which
  // sessions enter verdict() when a profile lists more than one scored file is the curator value `combine`.
  "q5-legibility": async ({ inputs, jsonOf, params }) => {
    const Q = await importRole(inputs, "core");
    const ids = (jsonOf("key").items || []).map((x) => x.id);
    const runs = needParam(params, "scored_roles", "the scored.json roles in order").map((role) => {
      if (!inputs[role]) return { role, missing: true };
      return { role, sessions: jsonOf(role).map((s) => rescore(Q, ids, s)) };
    });
    const gone = runs.find((r) => r.missing);
    if (gone) return { __missing: gone.role };
    let sessions;
    if (runs.length === 1) sessions = runs[0].sessions;
    else {
      const how = needParam(params, "combine", "last-listed-run-wins-per-family | union-of-sessions");
      if (how === "last-listed-run-wins-per-family") sessions = Q.RECEIVERS.flatMap((r) => { const run = [...runs].reverse().find((x) => x.sessions.some((s) => s.family === r.family && s.has_account)); return run ? run.sessions.filter((s) => s.family === r.family) : []; });
      else if (how === "union-of-sessions") sessions = runs.flatMap((r) => r.sessions);
      else refuse(`curator value combine = ${JSON.stringify(how)} is not one of: last-listed-run-wins-per-family, union-of-sessions`);
    }
    const v = Q.verdict(sessions, ids);
    const out = { result: v.result, complete_families: v.complete_families, item_count: ids.length };
    for (const f of v.families) { out[`score.${f.family}`] = f.score; out[`sessions_scored.${f.family}`] = f.sessions_scored; }
    return out;
  },
};
function rescore(Q, ids, s) {
  const has_account = Boolean(String(s.account || "").trim());
  const g = (s.scorers || []).map((x) => x?.grades);
  const scored = has_account && g.length === 2 && g.every(Array.isArray);
  if (!scored) return { family: s.family, scored: false, has_account };
  const m = Q.mergeGrades(ids, g[0], g[1]);
  return { family: s.family, scored: true, has_account, score: m.score, merged: m.merged };
}
function flatScore(s) {
  const out = { result: s.result };
  for (const k of ["hits", "total", "null_hits", "observed_flips", "predicted_flips_observed", "clear_models"]) if (s[k] !== undefined) out[k] = s[k];
  if (s.hits !== undefined && s.null_hits !== undefined) out.margin_over_null = s.hits - s.null_hits;
  out.per_model = s.per_model;
  return out;
}

// ── One bundle → one row ───────────────────────────────────────────────────────────────────────────────────────────
export async function check({ bundleDir, rules, testOnly = false }) {
  validateRules(rules, { testOnly });
  const bundle = loadBundle(bundleDir, { testOnly });
  const row = { schema: ROW_SCHEMA, checker: CHECKER_VERSION, receipt_id: bundle.receipt_id, repository_commit: bundle.repository.commit };
  const cannot = (input, lookedFor) => ({ ...row, row: "CANNOT REPRODUCE", missing: { input, looked_for: lookedFor } });

  if (bundle.packet.missing) return cannot(`engine packet (${bundle.packet.url})`, bundle.packet.looked_at);
  const pf = path.join(bundleDir, "packet.json");
  if (!fs.existsSync(pf)) refuse("packet.json declared present but not in the bundle");
  const pbytes = fs.readFileSync(pf);
  if (sha256(pbytes) !== bundle.packet.sha256) refuse(`packet.json hashes ${sha256(pbytes)}, declared ${bundle.packet.sha256}`);
  const packet = strictParse(pbytes.toString("utf8"), "packet.json");
  const hit = findTest(packet, bundle.receipt_id);
  if (!hit) return cannot(`receipt ${bundle.receipt_id} in the packet's claims[].tests[]`, [bundle.packet.url]);
  const { claim, test } = hit;
  row.verifier_id = test.verifier_id;

  const v = rules.verifiers[test.verifier_id];
  if (!v) refuse(`the comparison rule has no entry for verifier ${test.verifier_id}`);
  let profile = {};
  if (v.profiles) {
    const pn = v.receipts?.[bundle.receipt_id];
    if (!pn) refuse(`the comparison rule names no profile for receipt ${bundle.receipt_id} under verifier ${test.verifier_id}`);
    profile = { name: pn, ...v.profiles[pn] };
  }
  const params = { ...(v.params || {}), ...(profile.params || {}) };
  for (const [k, val] of Object.entries(params)) if (val === null) refuse(`curator value ${test.verifier_id}.${k} is not set; it has no default`);
  const adapterName = profile.adapter || v.adapter;
  if (!ADAPTERS[adapterName]) refuse(`no adapter ${adapterName}`);

  // Inputs: every role the rule (or this receipt's profile) requires must be in the bundle, present or declared missing.
  const required = [...v.inputs.filter((x) => x.required !== false).map((x) => x.role), ...(profile.require || [])];
  const declared = Object.fromEntries(bundle.inputs.map((x) => [x.role, x]));
  for (const role of required) {
    if (!declared[role]) refuse(`the comparison rule requires input ${role}; the bundle neither holds it nor declares it missing`);
    if (declared[role].missing) return cannot(`${role}: ${declared[role].path} at ${declared[role].commit}`, declared[role].looked_at);
  }
  const inputs = openInputs(bundleDir, bundle);
  const parsed = {};
  const jsonOf = (role) => (parsed[role] ??= strictParse(inputs[role].bytes.toString("utf8"), inputs[role].path));
  const textOf = (role) => inputs[role].bytes.toString("utf8");

  const hash = rebuildReceiptHash(claim, test);
  row.hash = { recorded: test.receipt_sha256, rebuilt: hash.rebuilt, rebuilt_as: hash.how };

  const values = await ADAPTERS[adapterName]({ inputs, jsonOf, textOf, params, profile: profile.name || null });
  if (values.__missing) { const d = declared[values.__missing]; return cannot(`${values.__missing}${d ? `: ${d.path}` : ""}`, d?.looked_at || ["not declared in the bundle"]); }

  const checks = [{ field: "receipt.content_sha256", recorded: test.receipt_sha256, recomputed: hash.rebuilt, equal: hash.rebuilt === test.receipt_sha256 }];
  for (const f of v.fields) {
    if (profile.fields && !profile.fields.includes(f.name)) continue;
    const rec = recordedValue(f, { test, inputs, jsonOf });
    if (!rec.ok) return cannot(`recorded value for ${f.name} (${rec.missing})`, [bundle.packet.url, ...bundle.inputs.filter((x) => !x.missing).map((x) => `${x.path}@${x.commit}`)]);
    if (!Object.hasOwn(values, f.recompute_as || f.name)) refuse(`adapter ${adapterName} returned no value ${f.name}`);
    const got = values[f.recompute_as || f.name];
    checks.push({ field: f.name, recorded: rec.value, recomputed: got, equal: equalUnder(f, rec, got) });
  }
  row.checks = checks;
  const bad = checks.filter((c) => !c.equal);
  if (bad.length) return { ...row, row: "MISMATCH", mismatch: bad.map(({ field, recorded, recomputed }) => ({ field, recorded, recomputed })) };
  return { ...row, row: "REPRODUCED" };
}

// ── CLI ────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function main(argv) {
  const arg = (k) => { const i = argv.indexOf(k); return i > -1 ? argv[i + 1] : undefined; };
  const known = ["--bundle", "--rules", "--test-only"];
  for (const a of argv) if (a.startsWith("--") && !known.includes(a)) refuse(`unknown option ${a}`);
  const bundleDir = arg("--bundle"), rulesFile = arg("--rules");
  if (!bundleDir) refuse("--bundle <dir> is required");
  if (!rulesFile) refuse("--rules <comparison-rule.json> is required; it has no default (V7)");
  const rules = strictParse(fs.readFileSync(rulesFile, "utf8"), rulesFile);
  const row = await check({ bundleDir, rules, testOnly: argv.includes("--test-only") });
  row.rules_sha256 = sha256(fs.readFileSync(rulesFile));
  row.checker_sha256 = sha256(fs.readFileSync(fileURLToPath(import.meta.url)));
  process.stdout.write(`${canonicalJSON(row)}\n`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((e) => { process.stderr.write(`${e instanceof Refusal ? e.message : `${CHECKER_VERSION}: refused: ${e.stack || e}`}\n`); process.exit(2); });
}
