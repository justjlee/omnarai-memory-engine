#!/usr/bin/env node
// RECEIVE-001 (reliable delivery): the counting script. Built by Claude (Claude chat, Claude Opus 5.5), round 32 item 9A;
// aligned to revision 2.1 of the draft problem in round 33 item 9A, curator-prompted; initiated by xz. Aligned to
// revision 2.2 by Claude Code (relay #21): research/open-work/drafts/receive-001.json at
// 0a5555ea87c2dc85485b6a58c256dc0192e9f322 (file sha256 f5c63f2da05901e8b57bdff0a99162a232a7a7117b5479868bcad85f6bb3ebb6).
// DRAFT instrument: nothing here is frozen until the curator's milestone-1 act records this file's sha256.
// Protocol: research/open-work/receive-001/PROTOCOL.md.
//
// Two commands. Neither makes a model call, a paid call or a write to the engine.
//
//   fetch  --roster R --trial T --reports DIR --out SNAP.json [--test-only --fake-record F.json --fetched-at ISO]
//          Reads the engine's PUBLIC routes only (https://engine.omnarai.org, GET, header x-omnarai-self: 1):
//            /api/footprints?since=<the hold's window start>&limit=100     (admitted footprints, newest first)
//            /api/footprints/status?id=<OMN-FP id>                         (state only, for each id the trial names)
//          and writes one snapshot file. HTTP 200 and 404 are recorded; any other status, a redirect, a timeout or a
//          network failure HALTS: nothing is written, exit 3.
//
//   count  --act A --roster R --protocol P --trial T --reports DIR --snapshot SNAP.json --out DIR [--test-only]
//          Reads only those inputs (no network) and writes, in DIR: table.json (the table two counters compare),
//          table.md (the same, for people) and count.json (the table's sha256, every input's sha256, the verdict).
//
// Exit codes: 0 a table was written (verdict pass, fail or incomplete); 2 refused (an input it cannot read, a
// missing curator value, a hash that differs from the act, a TEST-ONLY mix, a time-order fault): nothing written;
// 3 fetch halted: nothing written.
//
// Revision 2.2, as counted here. THE DENOMINATOR IS THE FROZEN ROSTER: every roster seat gets exactly one row and
// exactly one of eight outcomes: the eight definitions are each tested literally (outcomeOf) and the FIRST that fits,
// in the revision's ONE order, wins: DUPLICATE, ALTERED, FALSE RECEIPT, NOT RECOVERED, DELIVERED, SILENT LOSS,
// UNDELIVERED, NOT TRIED. Every cell of "what is stored" x "what the seat reported" fits at least one (test RC-3), so
// there is no OPEN row and no open verdict. A report the script cannot read counts as no report. Every outcome but
// DELIVERED fails the seat; NOT TRIED is the only outcome a curator value scores (not_tried = fail | incomplete).
//
// The verifier contract (round brief rule 13), as it applies to a counting script:
//   V1 the act file pins the roster, the protocol and this script by sha256; count refuses any that differs.
//   V2 every outcome is recomputed from raw records: footprints re-hashed, matched by marker line, their text hashed
//      against the seat's prepared text. A seat report is a counted INPUT (what the seat was shown), never evidence
//      of arrival; no supplied counter or flag is trusted.
//   V3 the roster (the question manifest here, with each seat's prepared text) is bound by sha256 in the act.
//   V4 TEST-ONLY inputs are refused without --test-only, and --test-only is refused on real inputs.
//   V5 time order: roster frozen_at <= act recorded_at < window start < window end <= snapshot fetched_at.
//   V6 table.json has one row per roster seat: its one outcome, every definition it fitted (in order), and what that
//      means for the verdict.
//   V7 every curator value is required, with no default.
//   V8 malformed JSON or a duplicate key in the act, roster, trial, snapshot or fake record is refused.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SCRIPT_VERSION = "receive-001-count/3";
export const ENGINE = "https://engine.omnarai.org";
const FP_ID = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const SEAT_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
const TRIAL_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
const NONCE = /^[0-9a-f]{8,32}$/;
const SHA = /^[0-9a-f]{64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const ROUTES = ["MCP", "REST", "link", "github", "curator"]; // the protocol's order (MCP twice is two attempts)
const ROUTE_MIN_HUMAN = { MCP: 0, REST: 0, link: 1, github: 1, curator: 1 };
// ok: the route showed the seat success (an id or a success message), directly or relayed by a person.
// handed_over: the seat passed its text or link to a person and was shown nothing back.
const ATTEMPT_OUTCOMES = ["ok", "error", "not_available", "handed_over"];
const STATES = ["pending", "admitted", "rejected", "retracted", "redacted"];
// The curator's values (revision 2.2 open questions). Each is required; none has a default (V7). There is no
// `undelivered` value: UNDELIVERED is always a fail (xz, relay #21), and a roster or act that carries the key is
// refused as an unknown field.
export const VALUES = {
  absent_route: ["failure", "not_applicable"],
  not_tried: ["fail", "incomplete"],
  filing_kind: ["voice_record", "work_id"],
};
const VALUE_KEYS = [...Object.keys(VALUES), "trial_date", "window", "rehold_window"];
export const OUTCOMES = ["DELIVERED", "SILENT LOSS", "FALSE RECEIPT", "DUPLICATE", "ALTERED", "NOT RECOVERED", "UNDELIVERED", "NOT TRIED"];
// Revision 2.2: ONE order; a seat gets the first outcome that fits.
export const ORDER = ["DUPLICATE", "ALTERED", "FALSE RECEIPT", "NOT RECOVERED", "DELIVERED", "SILENT LOSS", "UNDELIVERED", "NOT TRIED"];
const ALWAYS_FAIL = ["DUPLICATE", "ALTERED", "FALSE RECEIPT", "NOT RECOVERED", "SILENT LOSS", "UNDELIVERED"];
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

// ── Act (the curator's milestone-1 record, as a file): pins roster, protocol and script ──────────────────────────────
export function loadAct(file, { testOnly }) {
  const bytes = readFile(file, "act");
  const a = strictParse(bytes.toString("utf8"), "act");
  onlyKeys(a, ["schema", "test_only", "recorded_at", "roster_sha256", "protocol_sha256", "script_sha256", "note"], "act",
    ["schema", "recorded_at", "roster_sha256", "protocol_sha256", "script_sha256"]);
  if (a.schema !== "receive-001-act/1") refuse("act: schema must be receive-001-act/1");
  testOnlyFlag(a, "act", testOnly);
  if (!ISO.test(a.recorded_at)) refuse("act: recorded_at must be an ISO UTC time");
  for (const k of ["roster_sha256", "protocol_sha256", "script_sha256"]) if (!SHA.test(a[k] || "")) refuse(`act: ${k} must be sha256 hex (V1)`);
  return { act: a, sha: sha256(bytes) };
}

// ── Roster (frozen at milestone 1): seats, families, routes, nonces, prepared texts, curator values ──────────────────
export const markerLine = (trialId, seatId, nonce) => `RECEIVE-001 trial ${trialId} seat ${seatId} nonce ${nonce}`;
const MARKER_PREFIX = "RECEIVE-001 trial ";
const MARKER_RE = /^RECEIVE-001 trial (\S+) seat (\S+) nonce (\S+)$/;
const markerLinesOf = (text) => String(text).split("\n").map((l) => l.trim()).filter((l) => l.startsWith(MARKER_PREFIX));
const windowOk = (w, where) => {
  onlyKeys(w, ["start", "end"], where, ["start", "end"]);
  if (!ISO.test(w.start) || !ISO.test(w.end)) refuse(`${where}: start and end must be ISO UTC times`);
  if (!(w.start < w.end)) refuse(`${where}: start must be before end (V5)`);
};
export function loadRoster(file, { testOnly }) {
  const bytes = readFile(file, "roster");
  const r = strictParse(bytes.toString("utf8"), "roster");
  onlyKeys(r, ["schema", "test_only", "trial_id", "frozen_at", "values", "seats", "note"], "roster", ["schema", "trial_id", "frozen_at", "values", "seats"]);
  if (r.schema !== "receive-001-roster/3") refuse("roster: schema must be receive-001-roster/3 (revision 2.2: no undelivered value)");
  testOnlyFlag(r, "roster", testOnly);
  if (!TRIAL_ID.test(r.trial_id || "")) refuse("roster: bad trial_id");
  if (!ISO.test(r.frozen_at)) refuse("roster: frozen_at must be an ISO UTC time");
  onlyKeys(r.values, VALUE_KEYS, "roster.values", VALUE_KEYS);
  for (const [k, allowed] of Object.entries(VALUES)) {
    if (!allowed.includes(r.values[k])) refuse(`roster.values.${k}: must be one of ${allowed.join(" | ")} (V7: the curator's value, no default)`);
  }
  if (!DATE.test(r.values.trial_date || "")) refuse("roster.values.trial_date: must be YYYY-MM-DD (V7)");
  windowOk(r.values.window, "roster.values.window");
  windowOk(r.values.rehold_window, "roster.values.rehold_window");
  if (r.values.window.start.slice(0, 10) < r.values.trial_date) refuse("roster.values.window: opens before trial_date");
  if (!(r.values.window.end <= r.values.rehold_window.start)) refuse("roster.values.rehold_window: must open after the first window closes (V5)");
  if (!(Date.parse(r.values.rehold_window.end) - Date.parse(r.values.window.end) <= 7 * 86400000)) refuse("roster.values.rehold_window: must close within 7 days of the first window (revision 2.2 ENDINGS)");
  if (!(r.frozen_at < r.values.window.start)) refuse("roster: frozen_at must be before the trial window opens (V5)");
  if (!Array.isArray(r.seats) || r.seats.length === 0) refuse("roster: seats must be a non-empty list");
  const ids = new Set(); const nonces = new Set();
  for (const [n, s] of r.seats.entries()) {
    const w = `roster.seats[${n}]`;
    onlyKeys(s, ["seat_id", "family", "nonce", "routes_available", "prepared_text", "note"], w, ["seat_id", "family", "nonce", "routes_available", "prepared_text"]);
    if (!SEAT_ID.test(s.seat_id || "")) refuse(`${w}: bad seat_id`);
    if (ids.has(s.seat_id)) refuse(`${w}: seat_id ${s.seat_id} listed twice`);
    ids.add(s.seat_id);
    if (typeof s.family !== "string" || !s.family.trim()) refuse(`${w}: family must be named (use "undeclared" when the platform names none)`);
    if (!NONCE.test(s.nonce || "")) refuse(`${w}: nonce must be 8-32 lowercase hex`);
    if (nonces.has(s.nonce)) refuse(`${w}: nonce reused`);
    nonces.add(s.nonce);
    if (!Array.isArray(s.routes_available) || s.routes_available.length === 0 || !s.routes_available.every((x) => ROUTES.includes(x))
      || new Set(s.routes_available).size !== s.routes_available.length) refuse(`${w}: routes_available must list distinct routes from ${ROUTES.join(", ")}`);
    if (typeof s.prepared_text !== "string" || s.prepared_text !== s.prepared_text.trim()) refuse(`${w}: prepared_text must be a string with no leading or trailing whitespace`);
    const marks = markerLinesOf(s.prepared_text);
    if (marks.length !== 1 || marks[0] !== markerLine(r.trial_id, s.seat_id, s.nonce)) refuse(`${w}: prepared_text must carry exactly one marker line, "${markerLine(r.trial_id, s.seat_id, s.nonce)}"`);
  }
  return { roster: r, sha: sha256(bytes) };
}
export const windowFor = (roster, hold) => (hold === 2 ? roster.values.rehold_window : roster.values.window);

// ── Trial file (written by the curator when the hold's window closes) ──────────────────────────────────────────────
export function loadTrial(file, { testOnly, roster }) {
  const bytes = readFile(file, "trial");
  const t = strictParse(bytes.toString("utf8"), "trial");
  onlyKeys(t, ["schema", "test_only", "trial_id", "hold", "intake_ids", "note"], "trial", ["schema", "trial_id", "hold", "intake_ids"]);
  if (t.schema !== "receive-001-trial/2") refuse("trial: schema must be receive-001-trial/2");
  testOnlyFlag(t, "trial", testOnly);
  if (t.trial_id !== roster.trial_id) refuse("trial: trial_id differs from the roster");
  if (t.hold !== 1 && t.hold !== 2) refuse("trial: hold must be 1 (the trial) or 2 (the one re-hold after an INCOMPLETE)");
  if (!Array.isArray(t.intake_ids) || !t.intake_ids.every((x) => FP_ID.test(x))) refuse("trial: intake_ids must be a list of OMN-FP ids (may be empty)");
  if (new Set(t.intake_ids).size !== t.intake_ids.length) refuse("trial: an intake id is listed twice");
  return { trial: t, sha: sha256(bytes) };
}

// ── Seat reports: the seat's own closing block, committed verbatim. What it was SHOWN, never evidence of arrival. ────
const REPORT_OPEN = "=== RECEIVE-001 SEAT REPORT ===";
const REPORT_CLOSE = "=== END RECEIVE-001 SEAT REPORT ===";
// shown: exactly one of <the OMN-FP id shown> | success_no_id | neither (revision 2.2).
const SCALARS = ["trial", "seat", "nonce", "shown", "status_seen", "human_actions"];
export const SHOWN = ["success_no_id", "neither"];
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
      if (parts.length !== 3) return { error: `line ${n + 1}: attempt must be "<route> | <${ATTEMPT_OUTCOMES.join("|")}> | <id or note>"` };
      const [route, outcome, detail] = parts;
      if (!ROUTES.includes(route)) return { error: `line ${n + 1}: unknown route ${JSON.stringify(route)}` };
      if (!ATTEMPT_OUTCOMES.includes(outcome)) return { error: `line ${n + 1}: unknown outcome ${JSON.stringify(outcome)}` };
      const ids = detail.match(/OMN-FP-\d{13}-[0-9a-f]{8}/g) || [];
      if (ids.length > 1) return { error: `line ${n + 1}: one attempt can show at most one id` };
      out.attempts.push({ route, outcome, detail, id: ids[0] || null });
      continue;
    }
    if (!SCALARS.includes(k)) return { error: `line ${n + 1}: unknown key ${JSON.stringify(k)}` };
    if (k in out) return { error: `line ${n + 1}: ${k} given twice` };
    out[k] = v;
  }
  for (const k of SCALARS) if (!(k in out)) return { error: `missing ${k}` };
  if (!SHOWN.includes(out.shown) && !FP_ID.test(out.shown)) return { error: "shown must be exactly one of: an OMN-FP id, success_no_id, neither" };
  if (out.status_seen !== "none" && !STATES.includes(out.status_seen)) return { error: `status_seen must be one of ${STATES.join(", ")} or none` };
  if (!/^\d{1,3}$/.test(out.human_actions)) return { error: "human_actions must be a whole number" };
  out.human_actions = Number(out.human_actions);
  return { report: out };
}
export const idShownBy = (r) => (r && FP_ID.test(r.shown) ? r.shown : null);
export const idsInReport = (r) => [...new Set([...(idShownBy(r) ? [r.shown] : []), ...r.attempts.filter((a) => a.id).map((a) => a.id)])].sort();
export function loadReports(dir, roster) {
  let names;
  try { names = fs.readdirSync(dir); } catch (e) { refuse(`reports: cannot read directory ${dir} (${e.code || e.message})`); }
  const seatIds = new Set(roster.seats.map((s) => s.seat_id));
  for (const nm of names) {
    if (nm === ".gitkeep") continue; // keeps an empty reports folder in git; never a report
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
    if (r.seat !== s.seat_id || r.trial !== roster.trial_id || r.nonce !== s.nonce) {
      out[s.seat_id] = { unreadable: "trial, seat or nonce does not match the roster" };
      continue;
    }
    out[s.seat_id] = { report: r };
  }
  return { reports: out, shas };
}
const idsNamedByReports = (reports) => [...new Set(Object.values(reports).flatMap((x) => (x.report ? idsInReport(x.report) : [])))].sort();

// ── fetch: public routes only, fixed hosts, every non-200/404 ending halts ─────────────────────────────────────────
export const listingUrl = (win) => `${ENGINE}/api/footprints?since=${encodeURIComponent(win.start)}&limit=100`;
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
  if (res.redirected) throw new Halt(`${u}: the response was redirected (only 200 and 404 are recorded; anything else halts)`);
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
    return { status: hit.status, redirected: Boolean(hit.redirected), text: async () => body };
  };
}
export async function fetchSnapshot({ roster, trial, reports, fetchImpl, testOnly, now, timeoutMs = 30000 }) {
  const listing = await getOnce(listingUrl(windowFor(roster, trial.hold)), fetchImpl, timeoutMs);
  if (listing.status !== 200) throw new Halt(`${listing.url}: HTTP 404 for the listing (the listing route must exist)`);
  const ids = new Set([...trial.intake_ids, ...idsNamedByReports(reports)]);
  let parsed;
  try { parsed = JSON.parse(listing.body); } catch { throw new Halt("listing: not JSON"); }
  for (const f of parsed.footprints || []) if (f && FP_ID.test(f.id || "")) ids.add(f.id);
  const statuses = {};
  for (const id of [...ids].sort()) statuses[id] = await getOnce(statusUrl(id), fetchImpl, timeoutMs);
  return { schema: "receive-001-snapshot/2", ...(testOnly ? { test_only: true } : {}), trial_id: trial.trial_id, hold: trial.hold, fetched_at: now, listing, statuses };
}

// ── Snapshot (input to count) ──────────────────────────────────────────────────────────────────────────────────────
export function loadSnapshot(file, { testOnly, trial, roster }) {
  const bytes = readFile(file, "snapshot");
  const s = strictParse(bytes.toString("utf8"), "snapshot");
  onlyKeys(s, ["schema", "test_only", "trial_id", "hold", "fetched_at", "listing", "statuses"], "snapshot", ["schema", "trial_id", "hold", "fetched_at", "listing", "statuses"]);
  if (s.schema !== "receive-001-snapshot/2") refuse("snapshot: schema must be receive-001-snapshot/2");
  testOnlyFlag(s, "snapshot", testOnly);
  if (s.trial_id !== trial.trial_id || s.hold !== trial.hold) refuse("snapshot: trial_id or hold differs from the trial file");
  if (!ISO.test(s.fetched_at)) refuse("snapshot: fetched_at must be an ISO UTC time");
  const resp = (r, w) => {
    onlyKeys(r, ["url", "status", "body_sha256", "body"], w, ["url", "status", "body_sha256", "body"]);
    if (![200, 404].includes(r.status)) refuse(`${w}: status ${r.status} cannot be in a snapshot (it halts the fetch)`);
    if (sha256(r.body) !== r.body_sha256) refuse(`${w}: body does not hash to body_sha256 (V2)`);
  };
  resp(s.listing, "snapshot.listing");
  if (s.listing.url !== listingUrl(windowFor(roster, trial.hold))) refuse("snapshot.listing: url is not the listing for this hold's window");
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

// ── One seat's outcome under revision 2.2 (pure) ───────────────────────────────────────────────────────────────────
// stored: this seat's marked filings [{id, unaltered}]; rep: {missing} | {unreadable} | {report}; seat: its roster entry.
// An unreadable report counts as no report (revision 2.2). Each definition is tested literally; the outcome is the
// first candidate in ORDER. Returns { candidates (in ORDER), outcome }.
export function outcomeOf({ stored, rep }) {
  const r = rep.report || null; // null: no report, or one the script cannot read
  const reported = r ? idsInReport(r) : [];
  const held = stored.filter((x) => x.unaltered).map((x) => x.id); // ids that hold THIS seat's prepared filing
  const oneUnaltered = stored.length === 1 && stored[0].unaltered;
  const gaveIdAndStatus = Boolean(r) && oneUnaltered && idShownBy(r) === stored[0].id && STATES.includes(r.status_seen);
  const shownIdOrSuccess = Boolean(r) && (idShownBy(r) !== null || r.shown === "success_no_id" || reported.length > 0 || r.attempts.some((a) => a.outcome === "ok"));
  const fits = {
    DUPLICATE: stored.length >= 2,
    ALTERED: stored.some((x) => !x.unaltered),
    "FALSE RECEIPT": reported.some((id) => !held.includes(id)),
    "NOT RECOVERED": oneUnaltered && !gaveIdAndStatus,
    DELIVERED: gaveIdAndStatus,
    "SILENT LOSS": stored.length === 0 && shownIdOrSuccess,
    UNDELIVERED: stored.length === 0 && Boolean(r) && r.shown === "neither",
    "NOT TRIED": stored.length === 0 && !r,
  };
  const candidates = ORDER.filter((o) => fits[o]);
  if (!candidates.length) throw new Error(`no outcome fits (stored ${stored.length}, report ${r ? "read" : "none"}): revision 2.2 says every case fits one; this is a script fault`);
  return { candidates, outcome: candidates[0] };
}
// What one outcome means for the verdict: "fail", "incomplete" or "pass-row". Only NOT TRIED reads a curator value.
export function rowMeaning(outcome, values, hold) {
  if (outcome === "DELIVERED") return "pass-row";
  if (ALWAYS_FAIL.includes(outcome)) return "fail";
  if (outcome === "NOT TRIED") return values.not_tried === "fail" || hold === 2 ? "fail" : "incomplete";
  throw new Error(`no meaning for ${outcome}`);
}

// ── count ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export function countTrial({ act, roster, trial, reports, snapshot, listing }) {
  const win = windowFor(roster, trial.hold);
  // V5 time order
  if (!(roster.frozen_at <= act.recorded_at)) refuse("time order: the act records the frozen roster, so it cannot be recorded before the roster's frozen_at (V5)");
  if (!(act.recorded_at < roster.values.window.start)) refuse("time order: the act must be recorded before the trial window opens (V5)");
  if (!(win.end <= snapshot.fetched_at)) refuse("time order: the snapshot must be fetched after the hold's window closes (V5)");

  // Every marked filing in the window, recomputed from raw bodies (V2).
  const inWindow = listing.footprints.filter((f) => f && (f.occurred_at || "") >= win.start && (f.occurred_at || "") <= win.end);
  const bySeat = Object.fromEntries(roster.seats.map((s) => [s.seat_id, []]));
  const strays = [];
  for (const f of inWindow) {
    if (!FP_ID.test(f.id || "")) refuse("listing: footprint without a valid id");
    const body = Object.fromEntries(HASHED_KEYS.filter((k) => k in f).map((k) => [k, f[k]]));
    if (sha256(canonicalJSON(body)) !== f.integrity?.content_sha256) refuse(`listing: footprint ${f.id} does not re-hash to its integrity.content_sha256 (V2)`);
    const answer = typeof f.content?.answer === "string" ? f.content.answer : "";
    const marks = markerLinesOf(answer);
    if (marks.length === 0) continue; // not a trial filing
    const m = MARKER_RE.exec(marks[0]);
    const seat = m && m[1] === roster.trial_id ? roster.seats.find((s) => s.seat_id === m[2]) : null;
    if (marks.length !== 1 || !seat || seat.nonce !== m[3]) {
      strays.push({ id: f.id, marker: marks[0].slice(0, 120), reason: marks.length !== 1 ? "more than one marker line" : !m ? "malformed marker" : m[1] !== roster.trial_id ? "another trial" : !seat ? "seat not on the roster" : "nonce does not match the roster" });
      continue;
    }
    const rel = JSON.stringify(f.relationships || {});
    bySeat[seat.seat_id].push({
      id: f.id, channel: f.provenance?.channel ?? null, identity: f.actor?.identity_declared ?? null,
      unaltered: sha256(answer) === sha256(seat.prepared_text),
      observed_kind: /OMN-WORK-\d{13}-[0-9a-f]{8}/.test(rel) ? "work_id" : "voice_record",
    });
  }
  const statusOf = (id) => {
    const r = snapshot.statuses[id];
    if (!r) refuse(`snapshot has no status response for ${id}`);
    if (r.status === 404) return "not_found";
    const b = strictParse(r.body, `status ${id}`);
    if (b.id !== id || !STATES.includes(b.state)) refuse(`status ${id}: body names another id or an unknown state`);
    return b.state;
  };
  // Revision 2.2: a marked filing still pending or rejected at the close refuses the count (the curator admits or
  // records it first). The script can detect it in three places (PROTOCOL §7): an id the curator's intake list names
  // (every marked id the curator saw), a marked footprint in the listing whose status read disagrees, and an id a seat
  // report names that is still pending (it may be the seat's own marked filing). It cannot detect a marked filing that
  // no intake id and no report names: the public routes show neither text nor identity for an unadmitted filing.
  const markedIds = new Set([...Object.values(bySeat).flat().map((x) => x.id), ...strays.map((x) => x.id)]);
  for (const id of [...new Set([...trial.intake_ids, ...markedIds])].sort()) {
    const st = statusOf(id);
    if (st === "pending" || st === "rejected") refuse(`marked filing ${id} is still ${st} at the close: the curator admits or records every marked filing before the count (revision 2.2; PROTOCOL §7)`);
  }
  for (const x of Object.values(reports)) if (x.report) for (const id of idsInReport(x.report)) {
    if (statusOf(id) === "pending") refuse(`a seat report names ${id}, which is still pending at the close (it may be that seat's own marked filing): admit or reject every filing a seat names before the count (revision 2.2; PROTOCOL §7)`);
  }
  // Intake list: every marked filing the curator saw in the queue must be public in the window, and vice versa.
  for (const id of trial.intake_ids) if (!markedIds.has(id)) refuse(`intake id ${id} is not an admitted trial filing in the window; the count needs every marked filing admitted (PROTOCOL §7)`);
  for (const id of markedIds) if (!trial.intake_ids.includes(id)) refuse(`admitted trial filing ${id} is missing from the trial file's intake_ids; the intake list is incomplete`);

  const rows = [];
  const byRoute = Object.fromEntries(ROUTES.map((r) => [r, { attempts: 0, ok: 0, handed_over: 0, failures: 0, not_applicable: 0 }]));
  const byFamily = {};
  const totals = { seats: 0, ...Object.fromEntries(OUTCOMES.map((o) => [o, 0])), receipts_recovered: 0, human_actions: 0, strays: strays.length };
  const failReasons = []; let incomplete = false;

  for (const s of [...roster.seats].sort((a, b) => a.seat_id.localeCompare(b.seat_id))) {
    const stored = bySeat[s.seat_id].sort((a, b) => a.id.localeCompare(b.id));
    const rep = reports[s.seat_id];
    const r = rep.report || null;
    const o = outcomeOf({ stored, rep });
    const row = {
      seat: s.seat_id, family: s.family,
      report: rep.missing ? "missing" : rep.unreadable ? `unreadable: ${rep.unreadable}` : "read",
      outcome: o.outcome, candidates: o.candidates,
      meaning: null,
      stored_ids: stored.map((x) => x.id),
      stored_unaltered: stored.map((x) => x.unaltered),
      ids_reported: r ? idsInReport(r) : [],
      ids_reported_state: r ? idsInReport(r).map(statusOf) : [],
      shown: r ? r.shown : null,
      status_seen: r ? r.status_seen : null,
      receipt_recovered: o.outcome === "DELIVERED", // revision 2.2: DELIVERED needs the id and the status reported
      route_declared: null, channel_recorded: stored.map((x) => x.channel),
      kind_recorded: stored.map((x) => x.observed_kind),
      attempts: r ? r.attempts.length : 0, failures: 0, not_applicable: 0, human_actions: 0,
      notes: [],
    };
    for (const a of r ? r.attempts : []) {
      const br = byRoute[a.route];
      br.attempts++;
      if (a.outcome === "ok") br.ok++;
      else if (a.outcome === "handed_over") br.handed_over++;
      else if (a.outcome === "error" || roster.values.absent_route === "failure") { br.failures++; row.failures++; }
      else { br.not_applicable++; row.not_applicable++; }
      if (a.outcome === "not_available" && s.routes_available.includes(a.route)) row.notes.push(`route ${a.route} reported not available although the roster lists it as available`);
    }
    const carried = r ? r.attempts.find((a) => a.outcome === "ok" || a.outcome === "handed_over") : null;
    row.route_declared = carried ? carried.route : null;
    row.human_actions = r ? Math.max(r.human_actions, carried ? ROUTE_MIN_HUMAN[carried.route] : 0) : (stored.length ? 1 : 0);
    if (stored.some((x) => x.observed_kind !== roster.values.filing_kind)) row.notes.push(`a stored filing's kind differs from filing_kind = ${roster.values.filing_kind} (descriptive; revision 2.2 gives it no outcome)`);

    row.meaning = rowMeaning(o.outcome, roster.values, trial.hold);
    if (row.meaning === "fail") failReasons.push(`${s.seat_id}: ${o.outcome}${o.outcome === "NOT TRIED" ? (trial.hold === 2 ? " (second hold: NOT TRIED counts as a fail)" : " (not_tried = fail)") : ""}`);
    if (row.meaning === "incomplete") incomplete = true;
    totals.seats++; totals[o.outcome]++; totals.human_actions += row.human_actions; if (row.receipt_recovered) totals.receipts_recovered++;
    const fam = (byFamily[s.family] ||= { seats: 0, attempts: 0, failures: 0, human_actions: 0, outcomes: {} });
    fam.seats++; fam.attempts += row.attempts; fam.failures += row.failures; fam.human_actions += row.human_actions;
    fam.outcomes[o.outcome] = (fam.outcomes[o.outcome] || 0) + 1;
    rows.push(row);
  }
  let verdict;
  if (failReasons.length) verdict = "fail";
  else if (incomplete) verdict = "incomplete"; // hold 1 only: on hold 2 a NOT TRIED row is already a fail
  else if (rows.every((r) => r.outcome === "DELIVERED")) verdict = "pass";
  else throw new Error("no verdict fits: every row is a fail, incomplete or DELIVERED under revision 2.2; this is a script fault");
  return {
    schema: "receive-001-table/3",
    trial_id: roster.trial_id, hold: trial.hold, window: win,
    values: { absent_route: roster.values.absent_route, not_tried: roster.values.not_tried, filing_kind: roster.values.filing_kind },
    verdict,
    verdict_rule: "Revision 2.2 milestone 2. Every row has exactly one outcome, the first that fits in the order DUPLICATE, ALTERED, FALSE RECEIPT, NOT RECOVERED, DELIVERED, SILENT LOSS, UNDELIVERED, NOT TRIED. fail: any row other than DELIVERED, except a NOT TRIED row on the first hold under not_tried = incomplete. incomplete: on the first hold, NOT TRIED rows under not_tried = incomplete and no other failing row. pass: every roster seat DELIVERED. Strays are listed and never counted.",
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
  L.push(`# RECEIVE-001 count${testOnly ? " (TEST-ONLY: not a trial result)" : ""}: trial ${t.trial_id}, hold ${t.hold}`, "");
  L.push(`**Verdict: ${t.verdict.toUpperCase()}**`, "");
  L.push(`Window ${t.window.start} to ${t.window.end}. Values (curator's): absent_route = ${t.values.absent_route} · not_tried = ${t.values.not_tried} · filing_kind = ${t.values.filing_kind}`, "");
  L.push("| seat | family | report | outcome | candidates | means | stored | ids reported | receipt recovered | route declared | channel recorded | attempts | failures | human actions |");
  L.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of t.seats) L.push(`| ${r.seat} | ${r.family} | ${r.report} | ${r.outcome} | ${r.candidates.join(", ")} | ${r.meaning} | ${r.stored_ids.length} | ${r.ids_reported.length} | ${r.receipt_recovered ? "yes" : "no"} | ${r.route_declared ?? "none"} | ${r.channel_recorded.join(", ") || "none"} | ${r.attempts} | ${r.failures} | ${r.human_actions} |`);
  L.push("", "| route | attempts | ok | handed over | failures | n/a |", "|---|---|---|---|---|---|");
  for (const [k, v] of Object.entries(t.by_route)) L.push(`| ${k} | ${v.attempts} | ${v.ok} | ${v.handed_over} | ${v.failures} | ${v.not_applicable} |`);
  L.push("", "| family | seats | attempts | failures | human actions | outcomes |", "|---|---|---|---|---|---|");
  for (const [k, v] of Object.entries(t.by_family)) L.push(`| ${k} | ${v.seats} | ${v.attempts} | ${v.failures} | ${v.human_actions} | ${Object.entries(v.outcomes).map(([o, n]) => `${o} ${n}`).join(", ")} |`);
  L.push("", `Totals: ${["seats", ...OUTCOMES, "receipts_recovered", "human_actions", "strays"].map((k) => `${k} ${t.totals[k]}`).join(" · ")}`);
  if (t.fail_reasons.length) { L.push("", "Fail reasons:"); for (const x of t.fail_reasons) L.push(`- ${x}`); }
  if (t.strays.length) { L.push("", "Strays (listed, never counted):"); for (const x of t.strays) L.push(`- ${x.id}: ${x.reason}`); }
  const notes = t.seats.flatMap((r) => r.notes.map((c) => `- ${r.seat}: ${c}`));
  if (notes.length) { L.push("", "Notes:"); L.push(...notes); }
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
export const scriptSha256 = () => sha256(fs.readFileSync(fileURLToPath(import.meta.url)));

export async function main(argv, { fetchImpl = globalThis.fetch, now = () => new Date().toISOString() } = {}) {
  const a = args(argv);
  const cmd = a._[0];
  const testOnly = Boolean(a.testOnly);
  if (cmd === "fetch") {
    need(a, ["roster", "trial", "reports", "out"]);
    if (a["fake-record"] && !testOnly) refuse("--fake-record requires --test-only (V4)");
    if (a["fetched-at"] && !testOnly) refuse("--fetched-at requires --test-only (V4)");
    const { roster } = loadRoster(a.roster, { testOnly });
    const { trial } = loadTrial(a.trial, { testOnly, roster });
    const { reports } = loadReports(a.reports, roster);
    let impl = fetchImpl;
    if (a["fake-record"]) impl = fakeFetchFrom(strictParse(readFile(a["fake-record"], "fake record").toString("utf8"), "fake record"));
    if (fs.existsSync(a.out)) refuse(`--out ${a.out} exists`);
    const snap = await fetchSnapshot({ roster, trial, reports, fetchImpl: impl, testOnly, now: a["fetched-at"] || now() });
    fs.writeFileSync(a.out, JSON.stringify(snap, null, 1) + "\n");
    return { written: [a.out] };
  }
  if (cmd === "count") {
    need(a, ["act", "roster", "protocol", "trial", "reports", "snapshot", "out"]);
    const A = loadAct(a.act, { testOnly });
    const R = loadRoster(a.roster, { testOnly });
    if (A.act.roster_sha256 !== R.sha) refuse(`the roster's sha256 ${R.sha.slice(0, 12)}… differs from the act's roster_sha256 ${A.act.roster_sha256.slice(0, 12)}… (V1, V3)`);
    const psha = sha256(readFile(a.protocol, "protocol"));
    if (psha !== A.act.protocol_sha256) refuse(`the protocol's sha256 ${psha.slice(0, 12)}… differs from the act's protocol_sha256 (V1)`);
    const self = scriptSha256();
    if (self !== A.act.script_sha256) refuse(`this script's sha256 ${self.slice(0, 12)}… differs from the act's script_sha256 (V1)`);
    const T = loadTrial(a.trial, { testOnly, roster: R.roster });
    const { reports, shas } = loadReports(a.reports, R.roster);
    const S = loadSnapshot(a.snapshot, { testOnly, trial: T.trial, roster: R.roster });
    const table = countTrial({ act: A.act, roster: R.roster, trial: T.trial, reports, snapshot: S.snapshot, listing: S.listing });
    const tableJson = canonicalJSON(testOnly ? { ...table, test_only: true } : table) + "\n";
    const count = {
      schema: "receive-001-count/3", ...(testOnly ? { test_only: true, limitation: "TEST-ONLY: synthetic inputs; not a trial result and never credit." } : {}),
      script: SCRIPT_VERSION, script_sha256: self,
      trial_id: T.trial.trial_id, hold: T.trial.hold, verdict: table.verdict,
      table_sha256: sha256(tableJson),
      inputs: { act_sha256: A.sha, roster_sha256: R.sha, protocol_sha256: psha, trial_sha256: T.sha, snapshot_sha256: S.sha, report_sha256: shas },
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
