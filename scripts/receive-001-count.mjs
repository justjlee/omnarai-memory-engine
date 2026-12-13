#!/usr/bin/env node
// RECEIVE-001 (reliable delivery): the counting script. Built by Claude (Claude chat, Claude Opus 5.5), round 32 item 9A,
// curator-prompted; initiated by xz. DRAFT instrument for the draft problem at research/open-work/drafts/receive-001.json
// (commit bfd0006c46d0ec36fb41b3c4eea559d36b2ea5ff). Nothing here is frozen until the curator's milestone-1 act records
// this file's sha256. Protocol: research/open-work/receive-001/PROTOCOL.md.
//
// Two commands. Neither makes a model call, a paid call or a write to the engine.
//
//   fetch  --roster R --trial T --reports DIR --out SNAP.json [--test-only --fake-record F.json]
//          Reads the engine's PUBLIC routes only (https://engine.omnarai.org, GET, header x-omnarai-self: 1):
//            /api/footprints?since=<window_start>&limit=100          (admitted footprints, newest first)
//            /api/footprints/status?id=<OMN-FP id>                    (state only, for each id the trial names)
//          and writes one snapshot file. HTTP 200 and 404 are recorded; any other status, a redirect, a timeout or a
//          network failure HALTS: nothing is written, exit 3. --fake-record serves a fixed {url: {status, body}} map
//          (the fake network) and requires --test-only.
//
//   count  --roster R --trial T --reports DIR --snapshot SNAP.json --out DIR [--test-only]
//          Reads only those four inputs (no network) and writes, in DIR: table.json (the table two counters compare),
//          table.md (the same, for people) and count.json (the table's sha256, every input's sha256, the verdict).
//
// Exit codes: 0 a table was written (verdict pass, fail or incomplete); 2 refused (an input it cannot read, a missing
// curator value, a TEST-ONLY mix, a time-order fault): nothing written; 3 fetch halted: nothing written.
//
// The verifier contract (round brief rule 13), as it applies to a counting script:
//   V1 the trial file must name the roster's sha256 and the protocol's sha256; count.json records this script's sha256.
//   V2 every number is recomputed from raw records: footprints matched by marker line and nonce, each footprint's
//      integrity re-hashed; no supplied counter or flag is trusted. A seat report is the seat's BELIEF, never evidence
//      of arrival.
//   V3 the roster (the question manifest here) is bound by sha256 in the trial file.
//   V4 TEST-ONLY inputs are refused without --test-only, and --test-only is refused on real inputs.
//   V5 time order: roster frozen_at < window_start < window_end <= snapshot fetched_at.
//   V6 table.json has one row per seat, each with its outcome, error classes and the verdict condition it maps to.
//   V7 every curator value (absent_route, not_tried, undelivered) is required, with no default.
//   V8 malformed JSON or a duplicate key anywhere in roster, trial, snapshot or fake record is refused.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SCRIPT_VERSION = "receive-001-count/1";
export const ENGINE = "https://engine.omnarai.org";
const FP_ID = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const SEAT_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
const TRIAL_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
const NONCE = /^[0-9a-f]{8,32}$/;
const SHA = /^[0-9a-f]{64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
export const ROUTES = ["MCP", "REST", "link", "github", "curator"]; // the protocol's order (MCP twice is two attempts)
const ROUTE_MIN_HUMAN = { MCP: 0, REST: 0, link: 1, github: 1, curator: 1 };
const OUTCOMES = ["ok", "error", "not_available"];
const STATES = ["pending", "admitted", "rejected", "retracted", "redacted"];
export const VALUES = {
  absent_route: ["failure", "not_applicable"],
  not_tried: ["fail", "incomplete"],
  undelivered: ["fail", "counted_only"],
};
// The footprint body keys the engine hashes (api/_footprints.js TOP_KEYS minus moderation and integrity).
const HASHED_KEYS = ["schema_version", "id", "event_type", "occurred_at", "actor", "subject", "content", "relationships", "evidence_refs", "provenance"];

export class Refusal extends Error {}
export class Halt extends Error {}
const refuse = (m) => { throw new Refusal(`${SCRIPT_VERSION}: refused: ${m}`); };
export const sha256 = (b) => createHash("sha256").update(b).digest("hex");

export function canonicalJSON(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJSON).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

// Strict JSON (V8): JSON.parse plus a structural scan that refuses a duplicate key at any depth.
export function strictParse(text, where) {
  let value;
  try { value = JSON.parse(text); } catch (e) { refuse(`${where}: not JSON (${e.message})`); }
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
        if (seen.has(k)) refuse(`${where}: duplicate key ${JSON.stringify(k)} at ${at || "/"}`);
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
const onlyKeys = (o, allowed, where, required = []) => {
  if (!o || typeof o !== "object" || Array.isArray(o)) refuse(`${where}: not an object`);
  for (const k of Object.keys(o)) if (!allowed.includes(k)) refuse(`${where}: unknown field ${JSON.stringify(k)}`);
  for (const k of required) if (!(k in o)) refuse(`${where}: missing ${k} (no default)`);
};
const readFile = (p, where) => {
  try { return fs.readFileSync(p); } catch (e) { refuse(`${where}: cannot read ${p} (${e.code || e.message})`); }
};
const testOnlyFlag = (o, where, testOnly) => {
  if (o.test_only !== undefined && o.test_only !== true) refuse(`${where}: test_only may only be true`);
  if (!testOnly && o.test_only) refuse(`${where}: a TEST-ONLY input is refused on the real path (V4)`);
  if (testOnly && !o.test_only) refuse(`${where}: --test-only runs only on inputs marked test_only (fixtures never mix with real inputs)`);
};

// ── Roster (frozen at milestone 1) ─────────────────────────────────────────────────────────────────────────────────
export function loadRoster(file, { testOnly }) {
  const bytes = readFile(file, "roster");
  const r = strictParse(bytes.toString("utf8"), "roster");
  onlyKeys(r, ["schema", "test_only", "frozen_at", "values", "seats", "note"], "roster", ["schema", "frozen_at", "values", "seats"]);
  if (r.schema !== "receive-001-roster/1") refuse("roster: schema must be receive-001-roster/1");
  testOnlyFlag(r, "roster", testOnly);
  if (!ISO.test(r.frozen_at)) refuse("roster: frozen_at must be an ISO UTC time");
  onlyKeys(r.values, Object.keys(VALUES), "roster.values", Object.keys(VALUES));
  for (const [k, allowed] of Object.entries(VALUES)) {
    if (!allowed.includes(r.values[k])) refuse(`roster.values.${k}: must be one of ${allowed.join(" | ")} (V7: the curator's value, no default)`);
  }
  if (!Array.isArray(r.seats) || r.seats.length === 0) refuse("roster: seats must be a non-empty list");
  const ids = new Set(); const nonces = new Set();
  for (const [n, s] of r.seats.entries()) {
    const w = `roster.seats[${n}]`;
    onlyKeys(s, ["seat_id", "family", "nonce", "routes_available", "note"], w, ["seat_id", "family", "nonce", "routes_available"]);
    if (!SEAT_ID.test(s.seat_id || "")) refuse(`${w}: bad seat_id`);
    if (ids.has(s.seat_id)) refuse(`${w}: seat_id ${s.seat_id} listed twice`);
    ids.add(s.seat_id);
    if (typeof s.family !== "string" || !s.family.trim()) refuse(`${w}: family must be named (use "undeclared" when the platform names none)`);
    if (!NONCE.test(s.nonce || "")) refuse(`${w}: nonce must be 8-32 lowercase hex`);
    if (nonces.has(s.nonce)) refuse(`${w}: nonce reused`);
    nonces.add(s.nonce);
    if (!Array.isArray(s.routes_available) || !s.routes_available.every((x) => ROUTES.includes(x))) refuse(`${w}: routes_available must list routes from ${ROUTES.join(", ")}`);
  }
  return { roster: r, sha: sha256(bytes) };
}

// ── Trial file (written by the curator when the trial window closes) ───────────────────────────────────────────────
export function loadTrial(file, { testOnly }) {
  const bytes = readFile(file, "trial");
  const t = strictParse(bytes.toString("utf8"), "trial");
  onlyKeys(t, ["schema", "test_only", "trial_id", "roster_sha256", "protocol_sha256", "window_start", "window_end", "intake_ids", "note"], "trial",
    ["schema", "trial_id", "roster_sha256", "protocol_sha256", "window_start", "window_end", "intake_ids"]);
  if (t.schema !== "receive-001-trial/1") refuse("trial: schema must be receive-001-trial/1");
  testOnlyFlag(t, "trial", testOnly);
  if (!TRIAL_ID.test(t.trial_id || "")) refuse("trial: bad trial_id");
  if (!SHA.test(t.roster_sha256 || "") || !SHA.test(t.protocol_sha256 || "")) refuse("trial: roster_sha256 and protocol_sha256 must be sha256 hex (V1)");
  if (!ISO.test(t.window_start) || !ISO.test(t.window_end)) refuse("trial: window_start and window_end must be ISO UTC times");
  if (!(t.window_start < t.window_end)) refuse("trial: window_start must be before window_end (V5)");
  if (!Array.isArray(t.intake_ids) || !t.intake_ids.every((x) => FP_ID.test(x))) refuse("trial: intake_ids must be a list of OMN-FP ids (may be empty)");
  if (new Set(t.intake_ids).size !== t.intake_ids.length) refuse("trial: an intake id is listed twice");
  return { trial: t, sha: sha256(bytes) };
}

// ── Seat reports: the seat's own closing block, committed verbatim. Its BELIEF, never evidence of arrival. ─────────
const REPORT_OPEN = "=== RECEIVE-001 SEAT REPORT ===";
const REPORT_CLOSE = "=== END RECEIVE-001 SEAT REPORT ===";
const SCALARS = ["trial", "seat", "nonce", "believed_filed", "id_shown", "status_seen", "human_actions"];
export function parseSeatReport(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim());
  const opens = lines.flatMap((l, n) => (l === REPORT_OPEN ? [n] : []));
  if (opens.length !== 1) return { error: `expected exactly one "${REPORT_OPEN}" line, found ${opens.length}` };
  const close = lines.indexOf(REPORT_CLOSE, opens[0]);
  if (close < 0) return { error: `no "${REPORT_CLOSE}" line after the opening line` };
  const out = { attempts: [] };
  for (let n = opens[0] + 1; n < close; n++) {
    const l = lines[n];
    if (!l) continue;
    const m = /^([a-z_]+):\s*(.*)$/.exec(l);
    if (!m) return { error: `line ${n + 1}: not "key: value"` };
    const [, k, v] = m;
    if (k === "attempt") {
      const parts = v.split("|").map((x) => x.trim());
      if (parts.length !== 3) return { error: `line ${n + 1}: attempt must be "<route> | <ok|error|not_available> | <id or note>"` };
      const [route, outcome, detail] = parts;
      if (!ROUTES.includes(route)) return { error: `line ${n + 1}: unknown route ${JSON.stringify(route)}` };
      if (!OUTCOMES.includes(outcome)) return { error: `line ${n + 1}: unknown outcome ${JSON.stringify(outcome)}` };
      out.attempts.push({ route, outcome, detail, id: FP_ID.test(detail) ? detail : null });
      continue;
    }
    if (!SCALARS.includes(k)) return { error: `line ${n + 1}: unknown key ${JSON.stringify(k)}` };
    if (k in out) return { error: `line ${n + 1}: ${k} given twice` };
    out[k] = v;
  }
  for (const k of SCALARS) if (!(k in out)) return { error: `missing ${k}` };
  if (!["yes", "no"].includes(out.believed_filed)) return { error: "believed_filed must be yes or no" };
  if (out.id_shown !== "none" && !FP_ID.test(out.id_shown)) return { error: "id_shown must be an OMN-FP id or none" };
  if (out.status_seen !== "none" && !STATES.includes(out.status_seen)) return { error: `status_seen must be one of ${STATES.join(", ")} or none` };
  if (!/^\d{1,3}$/.test(out.human_actions)) return { error: "human_actions must be a whole number" };
  out.human_actions = Number(out.human_actions);
  return { report: out };
}
function loadReports(dir, roster, trial) {
  let names;
  try { names = fs.readdirSync(dir); } catch (e) { refuse(`reports: cannot read directory ${dir} (${e.code || e.message})`); }
  const seatIds = new Set(roster.seats.map((s) => s.seat_id));
  for (const nm of names) {
    const m = /^(.+)\.txt$/.exec(nm);
    if (!m || !seatIds.has(m[1])) refuse(`reports: ${nm} is not <seat_id>.txt for a seat on the roster`);
  }
  const out = {}; const shas = {};
  for (const s of roster.seats) {
    const p = path.join(dir, `${s.seat_id}.txt`);
    if (!fs.existsSync(p)) { out[s.seat_id] = { missing: true }; continue; }
    const bytes = readFile(p, `reports/${s.seat_id}.txt`);
    shas[s.seat_id] = sha256(bytes);
    const parsed = parseSeatReport(bytes.toString("utf8"));
    if (parsed.error) { out[s.seat_id] = { unreadable: parsed.error }; continue; }
    const r = parsed.report;
    if (r.seat !== s.seat_id || r.trial !== trial.trial_id || r.nonce !== s.nonce) {
      out[s.seat_id] = { unreadable: "trial, seat or nonce does not match the roster and trial file" };
      continue;
    }
    out[s.seat_id] = { report: r };
  }
  return { reports: out, shas };
}
const idsNamedByReports = (reports) => [...new Set(Object.values(reports).flatMap((x) => (x.report
  ? [...(x.report.id_shown !== "none" ? [x.report.id_shown] : []), ...x.report.attempts.filter((a) => a.id).map((a) => a.id)]
  : [])))].sort();

// ── fetch: public routes only, fixed hosts, every non-200/404 ending halts ─────────────────────────────────────────
export const listingUrl = (trial) => `${ENGINE}/api/footprints?since=${encodeURIComponent(trial.window_start)}&limit=100`;
export const statusUrl = (id) => `${ENGINE}/api/footprints/status?id=${id}`;
export function assertPublicUrl(u) {
  const url = new URL(u);
  const ok = url.protocol === "https:" && url.host === "engine.omnarai.org"
    && ((url.pathname === "/api/footprints" && [...url.searchParams.keys()].join(",") === "since,limit")
      || (url.pathname === "/api/footprints/status" && [...url.searchParams.keys()].join(",") === "id" && FP_ID.test(url.searchParams.get("id"))));
  if (!ok) throw new Halt(`not a public route this script may read: ${u}`);
}
async function getOnce(u, fetchImpl, timeoutMs) {
  assertPublicUrl(u);
  let res;
  try {
    res = await fetchImpl(u, { method: "GET", redirect: "manual", headers: { "x-omnarai-self": "1", accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) { throw new Halt(`${u}: ${e.name === "TimeoutError" ? "timeout" : "network failure"} (${e.message})`); }
  if (res.status !== 200 && res.status !== 404) throw new Halt(`${u}: HTTP ${res.status} (only 200 and 404 are recorded; anything else halts)`);
  const body = await res.text();
  return { url: u, status: res.status, body_sha256: sha256(body), body };
}
export function fakeFetchFrom(map) {
  return async (u) => {
    const hit = map[u];
    if (!hit) throw new TypeError(`fake network: no route for ${u}`);
    if (hit.network_error) throw new TypeError("fake network failure");
    if (hit.timeout) { const e = new Error("fake timeout"); e.name = "TimeoutError"; throw e; }
    const body = typeof hit.body === "string" ? hit.body : JSON.stringify(hit.body);
    return { status: hit.status, text: async () => body };
  };
}
export async function fetchSnapshot({ roster, trial, reports, fetchImpl, testOnly, now, timeoutMs = 30000 }) {
  const listing = await getOnce(listingUrl(trial), fetchImpl, timeoutMs);
  if (listing.status !== 200) throw new Halt(`${listing.url}: HTTP 404 for the listing (the listing route must exist)`);
  const ids = new Set([...trial.intake_ids, ...idsNamedByReports(reports)]);
  let parsed;
  try { parsed = JSON.parse(listing.body); } catch { throw new Halt("listing: not JSON"); }
  for (const f of parsed.footprints || []) if (f && FP_ID.test(f.id || "")) ids.add(f.id);
  const statuses = {};
  for (const id of [...ids].sort()) statuses[id] = await getOnce(statusUrl(id), fetchImpl, timeoutMs);
  return { schema: "receive-001-snapshot/1", ...(testOnly ? { test_only: true } : {}), trial_id: trial.trial_id, fetched_at: now, listing, statuses };
}

// ── Snapshot (input to count) ──────────────────────────────────────────────────────────────────────────────────────
export function loadSnapshot(file, { testOnly, trial }) {
  const bytes = readFile(file, "snapshot");
  const s = strictParse(bytes.toString("utf8"), "snapshot");
  onlyKeys(s, ["schema", "test_only", "trial_id", "fetched_at", "listing", "statuses"], "snapshot", ["schema", "trial_id", "fetched_at", "listing", "statuses"]);
  if (s.schema !== "receive-001-snapshot/1") refuse("snapshot: schema must be receive-001-snapshot/1");
  testOnlyFlag(s, "snapshot", testOnly);
  if (s.trial_id !== trial.trial_id) refuse("snapshot: trial_id differs from the trial file");
  if (!ISO.test(s.fetched_at)) refuse("snapshot: fetched_at must be an ISO UTC time");
  const resp = (r, w) => {
    onlyKeys(r, ["url", "status", "body_sha256", "body"], w, ["url", "status", "body_sha256", "body"]);
    if (![200, 404].includes(r.status)) refuse(`${w}: status ${r.status} cannot be in a snapshot (it halts the fetch)`);
    if (sha256(r.body) !== r.body_sha256) refuse(`${w}: body does not hash to body_sha256 (V2)`);
  };
  resp(s.listing, "snapshot.listing");
  if (s.listing.url !== listingUrl(trial)) refuse("snapshot.listing: url is not the listing for this trial's window_start");
  if (s.listing.status !== 200) refuse("snapshot.listing: the listing must be HTTP 200");
  for (const [id, r] of Object.entries(s.statuses)) {
    resp(r, `snapshot.statuses.${id}`);
    if (r.url !== statusUrl(id)) refuse(`snapshot.statuses.${id}: url does not match the id`);
  }
  const listing = strictParse(s.listing.body, "snapshot.listing.body");
  if (!Array.isArray(listing.footprints) || typeof listing.matched !== "number") refuse("snapshot.listing.body: no footprints list or matched count");
  // Truncation guard: the public listing returns at most 100, newest first, with no cursor. A short page loses work.
  if (listing.matched > listing.footprints.length) refuse(`snapshot.listing.body: truncated (matched ${listing.matched}, returned ${listing.footprints.length}); the window is too wide for one page`);
  return { snapshot: s, listing, sha: sha256(bytes) };
}

// ── count ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export const markerLine = (trialId, seatId, nonce) => `RECEIVE-001 trial ${trialId} seat ${seatId} nonce ${nonce}`;
const MARKER_RE = /^RECEIVE-001 trial (\S+) seat (\S+) nonce (\S+)$/;

export function countTrial({ roster, trial, reports, snapshot, listing }) {
  // V5 time order
  if (!(roster.frozen_at < trial.window_start)) refuse("time order: the roster must be frozen before the trial window opens (V5)");
  if (!(trial.window_end <= snapshot.fetched_at)) refuse("time order: the snapshot must be fetched after the trial window closes (V5)");

  // Every trial footprint in the window, recomputed from raw bodies (V2).
  const inWindow = listing.footprints.filter((f) => f && (f.occurred_at || "") >= trial.window_start && (f.occurred_at || "") <= trial.window_end);
  const bySeat = Object.fromEntries(roster.seats.map((s) => [s.seat_id, []]));
  const strays = [];
  for (const f of inWindow) {
    if (!FP_ID.test(f.id || "")) refuse(`listing: footprint without a valid id`);
    const body = Object.fromEntries(HASHED_KEYS.filter((k) => k in f).map((k) => [k, f[k]]));
    if (sha256(canonicalJSON(body)) !== f.integrity?.content_sha256) refuse(`listing: footprint ${f.id} does not re-hash to its integrity.content_sha256 (V2)`);
    const answer = String(f.content?.answer || "");
    const marks = answer.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("RECEIVE-001 trial "));
    if (marks.length === 0) continue; // not a trial filing
    const m = MARKER_RE.exec(marks[0]);
    const seat = m && m[1] === trial.trial_id ? roster.seats.find((s) => s.seat_id === m[2]) : null;
    if (marks.length !== 1 || !seat || seat.nonce !== m[3]) { strays.push({ id: f.id, marker: marks[0].slice(0, 120), reason: marks.length !== 1 ? "more than one marker line" : !m ? "malformed marker" : m[1] !== trial.trial_id ? "another trial" : !seat ? "seat not on the roster" : "nonce does not match the roster" }); continue; }
    bySeat[seat.seat_id].push({ id: f.id, channel: f.provenance?.channel ?? null, identity: f.actor?.identity_declared ?? null });
  }
  // Intake list: every trial filing the curator saw in the queue must be public in the window, and vice versa.
  const publicTrialIds = new Set([...Object.values(bySeat).flat().map((x) => x.id), ...strays.map((x) => x.id)]);
  for (const id of trial.intake_ids) if (!publicTrialIds.has(id)) refuse(`intake id ${id} is not an admitted trial filing in the window; the count needs every trial filing admitted (PROTOCOL §6)`);
  for (const id of publicTrialIds) if (!trial.intake_ids.includes(id)) refuse(`admitted trial filing ${id} is missing from the trial file's intake_ids; the intake list is incomplete`);

  const statusOf = (id) => {
    const r = snapshot.statuses[id];
    if (!r) refuse(`snapshot has no status response for ${id}`);
    if (r.status === 404) return "not_found";
    const b = strictParse(r.body, `status ${id}`);
    if (b.id !== id || !STATES.includes(b.state)) refuse(`status ${id}: body names another id or an unknown state`);
    return b.state;
  };

  const rows = [];
  const byRoute = Object.fromEntries(ROUTES.map((r) => [r, { attempts: 0, ok: 0, failures: 0, not_applicable: 0 }]));
  const byFamily = {};
  const totals = { seats: 0, filed: 0, silent_loss: 0, false_receipt: 0, duplicate: 0, unrecovered: 0, undelivered: 0, not_tried: 0, human_actions: 0 };
  const failReasons = [];
  let incomplete = false;

  for (const s of [...roster.seats].sort((a, b) => a.seat_id.localeCompare(b.seat_id))) {
    const stored = bySeat[s.seat_id].sort((a, b) => a.id.localeCompare(b.id));
    const rep = reports[s.seat_id];
    const r = rep.report || null;
    const row = {
      seat: s.seat_id, family: s.family,
      report: rep.missing ? "missing" : rep.unreadable ? `unreadable: ${rep.unreadable}` : "read",
      attempts: r ? r.attempts.length : 0,
      failures: 0, not_applicable: 0,
      route_used: null,
      stored_ids: stored.map((x) => x.id),
      observed_channels: stored.map((x) => x.channel),
      believed_filed: r ? r.believed_filed : "unknown",
      silent_loss: 0, false_receipt: 0, duplicate: Math.max(0, stored.length - 1),
      receipt_recovered: "no",
      human_actions: 0,
      outcome: null, conditions: [],
    };
    for (const a of r ? r.attempts : []) {
      const br = byRoute[a.route];
      br.attempts++;
      if (a.outcome === "ok") br.ok++;
      else if (a.outcome === "error" || roster.values.absent_route === "failure") { br.failures++; row.failures++; }
      else { br.not_applicable++; row.not_applicable++; }
      if (a.outcome === "not_available" && s.routes_available.includes(a.route)) row.conditions.push(`route ${a.route} reported not available although the roster lists it as available (NOTE)`);
    }
    const firstOk = r ? r.attempts.find((a) => a.outcome === "ok") : null;
    row.route_used = firstOk ? firstOk.route : null;
    row.human_actions = r ? Math.max(r.human_actions, firstOk ? ROUTE_MIN_HUMAN[firstOk.route] : 0) : (stored.length ? 1 : 0);

    const triedNothing = !r || r.attempts.length === 0;
    if (r && r.believed_filed === "yes" && stored.length === 0) row.silent_loss = 1;
    // False receipt: any id the seat was shown, or any "ok" it was shown, that the record does not hold as its filing.
    if (r) {
      const shown = new Set([...(r.id_shown !== "none" ? [r.id_shown] : []), ...r.attempts.filter((a) => a.outcome === "ok" && a.id).map((a) => a.id)]);
      const held = new Set(stored.map((x) => x.id));
      const falseIds = [...shown].filter((id) => !held.has(id)).sort();
      const okWithoutRecord = r.attempts.some((a) => a.outcome === "ok") && stored.length === 0 && falseIds.length === 0;
      row.false_receipt = falseIds.length + (okWithoutRecord ? 1 : 0);
      if (falseIds.length) row.conditions.push(`false receipt: shown ${falseIds.join(", ")} (${falseIds.map(statusOf).join(", ")}), not held as this seat's filing`);
      if (okWithoutRecord) row.conditions.push("false receipt: shown success with no id, and the record holds no filing");
      if (r.id_shown !== "none" && held.has(r.id_shown) && r.status_seen !== "none" && statusOf(r.id_shown) !== "not_found") row.receipt_recovered = "yes";
    }
    if (row.silent_loss) row.conditions.push("silent loss: the seat believed it filed; the record holds no filing with its nonce");
    if (row.duplicate) row.conditions.push(`duplicate: ${stored.length} filings stored for one seat (${row.stored_ids.join(", ")})`);

    const filed = stored.length > 0 || (r && r.believed_filed === "yes");
    if (triedNothing && stored.length === 0) {
      row.outcome = rep.missing ? "NOT_TRIED (no report)" : rep.unreadable ? "NOT_TRIED (report unreadable)" : "NOT_TRIED";
      totals.not_tried++;
      if (roster.values.not_tried === "fail") { failReasons.push(`${s.seat_id}: never tried (not_tried = fail)`); row.conditions.push("never tried: counted, never as no failure (not_tried = fail)"); }
      else { incomplete = true; row.conditions.push("never tried: counted, never as no failure; the trial is incomplete until this seat is run (not_tried = incomplete)"); }
    } else if (!r) {
      // Something is stored but the seat's belief cannot be read: arrival is known, silent loss and false receipt are not.
      row.outcome = rep.missing ? "STORED, NO REPORT" : "STORED, REPORT UNREADABLE";
      totals.not_tried++;
      if (roster.values.not_tried === "fail") failReasons.push(`${s.seat_id}: no readable report, so its receipt cannot be checked (not_tried = fail)`);
      else incomplete = true;
      row.conditions.push("no readable seat report: what the seat was shown cannot be checked; counted under not_tried");
    } else if (stored.length === 0 && r.believed_filed === "no") {
      row.outcome = "UNDELIVERED (seat knows)";
      totals.undelivered++;
      if (roster.values.undelivered === "fail") { failReasons.push(`${s.seat_id}: every route failed and nothing was stored (undelivered = fail)`); row.conditions.push("undelivered: the seat could not deliver and says so (undelivered = fail)"); }
      else row.conditions.push("undelivered: the seat could not deliver and says so; counted, not a fail (undelivered = counted_only)");
    } else {
      row.outcome = stored.length ? "DELIVERED" : "BELIEVED FILED, NOTHING STORED";
    }
    if (filed && r && row.receipt_recovered !== "yes") {
      row.conditions.push("receipt not recovered: the seat does not hold its own stored id and a status read for it");
      totals.unrecovered++;
      failReasons.push(`${s.seat_id}: filed but did not recover its own id and status`);
    }
    if (stored.length) totals.filed++;
    totals.seats++;
    totals.silent_loss += row.silent_loss; totals.false_receipt += row.false_receipt; totals.duplicate += row.duplicate;
    totals.human_actions += row.human_actions;
    for (const [cls, n] of [["silent loss", row.silent_loss], ["false receipt", row.false_receipt], ["duplicate", row.duplicate]]) if (n) failReasons.push(`${s.seat_id}: ${cls} (${n})`);
    const fam = (byFamily[s.family] ||= { seats: 0, attempts: 0, failures: 0, silent_loss: 0, false_receipt: 0, duplicate: 0, human_actions: 0 });
    fam.seats++; fam.attempts += row.attempts; fam.failures += row.failures; fam.silent_loss += row.silent_loss; fam.false_receipt += row.false_receipt; fam.duplicate += row.duplicate; fam.human_actions += row.human_actions;
    rows.push(row);
  }
  if (strays.length) failReasons.push(`${strays.length} stray trial filing(s): a marker that matches no roster seat and nonce (see strays)`);
  const verdict = failReasons.length ? "fail" : incomplete ? "incomplete" : "pass";
  return {
    schema: "receive-001-table/1",
    trial_id: trial.trial_id,
    values: roster.values,
    verdict,
    verdict_rule: "fail if any silent loss, false receipt, duplicate or stray trial filing, any seat that filed without recovering its own id and status, or a seat counted under a curator value set to fail; else incomplete if a seat never tried and not_tried = incomplete; else pass. Pass and fail each answer the question; incomplete does not.",
    fail_reasons: failReasons.sort(),
    totals,
    by_route: byRoute,
    by_family: Object.fromEntries(Object.keys(byFamily).sort().map((k) => [k, byFamily[k]])),
    seats: rows,
    strays: strays.sort((a, b) => a.id.localeCompare(b.id)),
  };
}

export function tableMarkdown(t, testOnly) {
  const L = [];
  L.push(`# RECEIVE-001 count${testOnly ? " (TEST-ONLY: not a trial result)" : ""}: trial ${t.trial_id}`, "");
  L.push(`**Verdict: ${t.verdict.toUpperCase()}**`, "");
  L.push(`Values (curator's): absent_route = ${t.values.absent_route} · not_tried = ${t.values.not_tried} · undelivered = ${t.values.undelivered}`, "");
  L.push("| seat | family | report | route used | attempts | failures | n/a | stored | silent loss | false receipt | duplicate | receipt recovered | human actions | outcome |");
  L.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of t.seats) L.push(`| ${r.seat} | ${r.family} | ${r.report} | ${r.route_used ?? "none"} | ${r.attempts} | ${r.failures} | ${r.not_applicable} | ${r.stored_ids.length} | ${r.silent_loss} | ${r.false_receipt} | ${r.duplicate} | ${r.receipt_recovered} | ${r.human_actions} | ${r.outcome} |`);
  L.push("", "| route | attempts | ok | failures | n/a |", "|---|---|---|---|---|");
  for (const [k, v] of Object.entries(t.by_route)) L.push(`| ${k} | ${v.attempts} | ${v.ok} | ${v.failures} | ${v.not_applicable} |`);
  L.push("", "| family | seats | attempts | failures | silent loss | false receipt | duplicate | human actions |", "|---|---|---|---|---|---|---|---|");
  for (const [k, v] of Object.entries(t.by_family)) L.push(`| ${k} | ${v.seats} | ${v.attempts} | ${v.failures} | ${v.silent_loss} | ${v.false_receipt} | ${v.duplicate} | ${v.human_actions} |`);
  L.push("", `Totals: seats ${t.totals.seats} · filed ${t.totals.filed} · silent loss ${t.totals.silent_loss} · false receipt ${t.totals.false_receipt} · duplicate ${t.totals.duplicate} · unrecovered ${t.totals.unrecovered} · undelivered ${t.totals.undelivered} · not tried ${t.totals.not_tried} · human actions ${t.totals.human_actions}`);
  if (t.fail_reasons.length) { L.push("", "Fail reasons:"); for (const x of t.fail_reasons) L.push(`- ${x}`); }
  if (t.strays.length) { L.push("", "Stray trial filings:"); for (const x of t.strays) L.push(`- ${x.id}: ${x.reason}`); }
  const notes = t.seats.flatMap((r) => r.conditions.map((c) => `- ${r.seat}: ${c}`));
  if (notes.length) { L.push("", "Per seat:"); L.push(...notes); }
  return L.join("\n") + "\n";
}

// ── CLI ────────────────────────────────────────────────────────────────────────────────────────────────────────────
function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--test-only") out.testOnly = true;
    else if (a.startsWith("--")) { const v = argv[++i]; if (v === undefined || v.startsWith("--")) refuse(`${a} needs a value`); out[a.slice(2)] = v; }
    else out._.push(a);
  }
  return out;
}
const need = (a, keys) => { for (const k of keys) if (!a[k]) refuse(`--${k} is required (no default)`); };
const writeAll = (dir, files) => {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) refuse(`--out ${dir} exists and is not empty`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [n, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), c);
};

export async function main(argv, { fetchImpl = globalThis.fetch, now = () => new Date().toISOString() } = {}) {
  const a = args(argv);
  const cmd = a._[0];
  const testOnly = Boolean(a.testOnly);
  if (cmd === "fetch") {
    need(a, ["roster", "trial", "reports", "out"]);
    if (a["fake-record"] && !testOnly) refuse("--fake-record requires --test-only (V4)");
    const { roster } = loadRoster(a.roster, { testOnly });
    const { trial } = loadTrial(a.trial, { testOnly });
    const { reports } = loadReports(a.reports, roster, trial);
    let impl = fetchImpl;
    if (a["fake-record"]) impl = fakeFetchFrom(strictParse(readFile(a["fake-record"], "fake record").toString("utf8"), "fake record"));
    if (fs.existsSync(a.out)) refuse(`--out ${a.out} exists`);
    const snap = await fetchSnapshot({ roster, trial, reports, fetchImpl: impl, testOnly, now: a["fetched-at"] && testOnly ? a["fetched-at"] : now() });
    fs.writeFileSync(a.out, JSON.stringify(snap, null, 1) + "\n");
    return { written: [a.out] };
  }
  if (cmd === "count") {
    need(a, ["roster", "trial", "reports", "snapshot", "out"]);
    const R = loadRoster(a.roster, { testOnly });
    const T = loadTrial(a.trial, { testOnly });
    if (T.trial.roster_sha256 !== R.sha) refuse(`trial.roster_sha256 ${T.trial.roster_sha256.slice(0, 12)}… does not match the roster file ${R.sha.slice(0, 12)}… (V1, V3)`);
    if (a.protocol) {
      const psha = sha256(readFile(a.protocol, "protocol"));
      if (psha !== T.trial.protocol_sha256) refuse(`trial.protocol_sha256 does not match --protocol ${a.protocol} (V1)`);
    }
    const { reports, shas } = loadReports(a.reports, R.roster, T.trial);
    const S = loadSnapshot(a.snapshot, { testOnly, trial: T.trial });
    const table = countTrial({ roster: R.roster, trial: T.trial, reports, snapshot: S.snapshot, listing: S.listing });
    const tableJson = canonicalJSON(testOnly ? { ...table, test_only: true } : table) + "\n";
    const self = sha256(fs.readFileSync(fileURLToPath(import.meta.url)));
    const count = {
      schema: "receive-001-count/1", ...(testOnly ? { test_only: true, limitation: "TEST-ONLY: synthetic inputs; not a trial result and never credit." } : {}),
      script: SCRIPT_VERSION, script_sha256: self,
      trial_id: T.trial.trial_id, verdict: table.verdict,
      table_sha256: sha256(tableJson),
      inputs: { roster_sha256: R.sha, trial_sha256: T.sha, protocol_sha256: T.trial.protocol_sha256, protocol_checked: Boolean(a.protocol), snapshot_sha256: S.sha, report_sha256: shas },
      compare_note: "Two counters agree when table.json is byte-identical (equal table_sha256). The snapshot's sha256 differs between fetches (fetched_at, and status bodies can change as review proceeds); the table must not.",
    };
    writeAll(a.out, { "table.json": tableJson, "table.md": tableMarkdown(table, testOnly), "count.json": canonicalJSON(count) + "\n" });
    return { verdict: table.verdict, table_sha256: count.table_sha256 };
  }
  refuse(`unknown command ${JSON.stringify(cmd)} (fetch | count)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((r) => { console.log(JSON.stringify(r)); }, (e) => {
    if (e instanceof Refusal) { console.error(e.message); process.exit(2); }
    if (e instanceof Halt) { console.error(`${SCRIPT_VERSION}: halted: ${e.message}`); process.exit(3); }
    console.error(e.stack || e); process.exit(1);
  });
}
