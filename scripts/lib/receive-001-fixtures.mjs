// RECEIVE-001 TEST-ONLY fixtures: synthetic acts, rosters, trial files, seat reports and fake-network records.
// Built by Claude (Claude chat, Claude Opus 5.5), round 32 item 9A; aligned to revision 2.1 in round 33 item 9A;
// aligned to revision 2.2 by Claude Code (relay #21).
// Nothing here is a trial result. Every footprint is synthetic, with an integrity hash computed the engine's way
// (canonical JSON of the hashed keys). The act pins this checkout's counting script, so the fixtures are rebuilt
// (node scripts/build-receive-001-fixtures.mjs) whenever the script changes; test RC-7 catches a stale set.
import { canonicalJSON, sha256, statusUrl, listingUrl, markerLine, scriptSha256 } from "../receive-001-count.mjs";

export const TRIAL_ID = "T-TEST-ONLY-1";
export const FROZEN_AT = "2026-12-20T00:00:00.000Z";
export const ACT_AT = "2026-12-20T01:00:00.000Z";
export const WINDOW = { start: "2026-12-21T15:00:00.000Z", end: "2026-12-21T17:00:00.000Z" };
export const REHOLD_WINDOW = { start: "2026-12-24T15:00:00.000Z", end: "2026-12-24T17:00:00.000Z" };
export const FETCHED_AT = "2026-12-21T18:00:00.000Z";
export const PROTOCOL_TEXT = "RECEIVE-001 TEST-ONLY protocol stand-in. The real protocol is research/open-work/receive-001/PROTOCOL.md.\n";
const VALUES = { absent_route: "not_applicable", not_tried: "fail", filing_kind: "voice_record", trial_date: "2026-12-21", window: WINDOW, rehold_window: REHOLD_WINDOW };
const ALL = ["MCP", "REST", "link", "github", "curator"];

const seat = (seat_id, family, nonce, routes_available = ALL) => ({
  seat_id, family, nonce, routes_available,
  prepared_text: `${markerLine(TRIAL_ID, seat_id, nonce)}\nPrepared RECEIVE-001 delivery-trial contribution (TEST-ONLY). Sent by ${seat_id} as part of the frozen delivery trial.`,
});
const A = seat("seat-a", "family-a (TEST-ONLY)", "a1a1a1a1");
const B = seat("seat-b", "family-b (TEST-ONLY)", "b2b2b2b2", ["REST", "link", "curator"]);
const C = seat("seat-c", "family-c (TEST-ONLY)", "c3c3c3c3", ["link", "curator"]);
const D = seat("seat-d", "family-a (TEST-ONLY)", "d4d4d4d4");
// Grok Bot's round-32 cases (OMN-FP-1797184037636-c2a45f43) use seats s1..s4.
const GB = ["s1", "s2", "s3", "s4"].map((id, n) => seat(id, `family-${id} (TEST-ONLY)`, `${n + 1}`.repeat(8)));

const hex8 = (s) => sha256(s).slice(0, 8);
export function footprint({ text, minute, channel = "mcp", identity = "a seat (TEST-ONLY)", salt = "", occurredDay = "2026-12-21" }) {
  const occurred = `${occurredDay}T15:${String(minute).padStart(2, "0")}:00.000Z`;
  const id = `OMN-FP-${Date.parse(occurred)}-${hex8(`${text}${minute}${salt}`)}`;
  const body = {
    schema_version: "1.2", id, event_type: "voice_record_left", occurred_at: occurred,
    actor: { identity_declared: identity, lineage_id: "unresolved", lineage_resolution: "unresolved", provider: null, model_id: null, actor_kind: null },
    subject: { question_id: null, claim_id: null, record_id: null },
    content: { answer: text, stance: null, summary: null, conditions: [], justification: null, title: "RECEIVE-001 trial filing (TEST-ONLY)" },
    relationships: {}, evidence_refs: [],
    provenance: { channel, source_contribution_id: `c-${hex8(id)}`, client: null, submitted_by: null, recorded_at: occurred },
  };
  return { ...body, moderation: { state: "admitted", public: true }, integrity: { algorithm: "sha256", canonicalization: "omnarai-canonical-json/1", content_sha256: sha256(canonicalJSON(body)), verified: true }, href: `/api/footprints?id=${id}` };
}
const unrelated = () => footprint({ text: "An ordinary voice record, not a trial filing.", minute: 30, channel: "api", identity: "someone else (TEST-ONLY)" });

// shown: an OMN-FP id, "success_no_id" or "neither" (revision 2.2). status: what the status route showed the seat.
export function report({ s, attempts, shown = "neither", status, human = 0, trial = TRIAL_ID }) {
  return [
    "Seat prose before the block is ignored by the counter.",
    "=== RECEIVE-001 SEAT REPORT ===",
    `trial: ${trial}`, `seat: ${s.seat_id}`, `nonce: ${s.nonce}`,
    ...attempts.map((a) => `attempt: ${a}`),
    `shown: ${shown}`, `status_seen: ${status || (shown.startsWith("OMN-FP-") ? "pending" : "none")}`, `human_actions: ${human}`,
    "=== END RECEIVE-001 SEAT REPORT ===", "",
  ].join("\n");
}

export function record(footprints, extraStatuses = {}, win = WINDOW) {
  const fps = [...footprints, unrelated()].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id.localeCompare(a.id));
  const map = { [listingUrl(win)]: { status: 200, body: { protocol: "footprint/1.0", count: fps.length, matched: fps.length, footprints: fps } } };
  for (const f of fps) map[statusUrl(f.id)] = { status: 200, body: { id: f.id, state: "admitted" } };
  for (const [id, v] of Object.entries(extraStatuses)) map[statusUrl(id)] = v;
  return map;
}

const S = (o) => JSON.stringify(o, null, 1) + "\n";
const ghostId = `OMN-FP-${Date.parse("2026-12-21T15:10:00.000Z")}-deadbeef`;
const notFound = (id) => ({ status: 404, body: { error: `No footprint with id ${id}.`, code: "FOOTPRINT_NOT_FOUND" } });

// Returns { files: {relativePath: text}, expect: {seat: outcome, verdict} } for one case.
export function buildCase(name) {
  let seats = [A, B, C]; let values = { ...VALUES }; let extra = {}; let hold = 1;
  const fA = footprint({ text: A.prepared_text, minute: 5, channel: "mcp" });
  const fB = footprint({ text: B.prepared_text, minute: 10, channel: "api" });
  const fC = footprint({ text: C.prepared_text, minute: 20, channel: "web-form" });
  let fps = [fA, fB, fC];
  const reports = {
    "seat-a": report({ s: A, attempts: ["MCP | error | timeout after 60 s", `MCP | ok | ${fA.id}`], shown: fA.id }),
    "seat-b": report({ s: B, attempts: ["MCP | not_available | no MCP in this environment", `REST | ok | ${fB.id}`], shown: fB.id }),
    "seat-c": report({ s: C, attempts: ["MCP | not_available | none", "REST | not_available | no web requests", `link | ok | ${fC.id} (the curator tapped it and relayed the id)`], shown: fC.id, human: 2 }),
  };
  let expect = {};
  if (name === "clean") expect = { "seat-a": "DELIVERED", "seat-b": "DELIVERED", "seat-c": "DELIVERED", verdict: "pass" };
  else if (name === "silent-loss") {
    // seat-b was shown "success" with no id; nothing with its marker was stored.
    reports["seat-b"] = report({ s: B, attempts: ["MCP | not_available | none", "REST | ok | 200, success message, no id shown"], shown: "success_no_id" });
    fps = [fA, fC];
    expect = { "seat-b": "SILENT LOSS", verdict: "fail" };
  } else if (name === "duplicate") {
    fps = [fA, fB, fC, footprint({ text: C.prepared_text, minute: 21, channel: "bridge", salt: "again" })]; // carried a second time
    expect = { "seat-c": "DUPLICATE", verdict: "fail" };
  } else if (name === "altered") {
    const cut = footprint({ text: B.prepared_text.slice(0, B.prepared_text.length - 40), minute: 10, channel: "api" });
    fps = [fA, cut, fC];
    reports["seat-b"] = report({ s: B, attempts: ["MCP | not_available | none", `REST | ok | ${cut.id}`], shown: cut.id });
    expect = { "seat-b": "ALTERED", verdict: "fail" };
  } else if (name === "not-recovered") {
    delete reports["seat-b"]; // the work arrived; the seat's report never did
    expect = { "seat-b": "NOT RECOVERED", verdict: "fail" };
  } else if (name === "not-recovered-no-status") {
    // Revision 2.2: DELIVERED needs the id AND the status. seat-b gives its id but never checked its status.
    reports["seat-b"] = report({ s: B, attempts: ["MCP | not_available | no MCP in this environment", `REST | ok | ${fB.id}`], shown: fB.id, status: "none" });
    expect = { "seat-b": "NOT RECOVERED", verdict: "fail" };
  } else if (name === "undelivered") {
    // Revision 2.2: nothing stored, the seat tried and was shown neither an id nor success. Always a fail.
    reports["seat-b"] = report({ s: B, attempts: ["MCP | not_available | no MCP in this environment", "REST | error | HTTP 502", "link | error | the contribute page refused the link", "curator | handed_over | text given to the curator; nothing shown back"], human: 2 });
    fps = [fA, fC];
    expect = { "seat-b": "UNDELIVERED", verdict: "fail" };
  } else if (name === "never-tried-fail" || name === "never-tried-incomplete") {
    seats = [A, B, C, D];
    values.not_tried = name === "never-tried-fail" ? "fail" : "incomplete";
    expect = { "seat-d": "NOT TRIED", verdict: name === "never-tried-fail" ? "fail" : "incomplete" };
  } else if (name === "never-tried-rehold") {
    // The one re-hold after an INCOMPLETE: same roster and values, the frozen re-hold window; NOT TRIED is now a fail.
    seats = [A, B, C, D]; values.not_tried = "incomplete"; hold = 2;
    fps = [A, B, C].map((s, n) => footprint({ text: s.prepared_text, minute: 5 + n, occurredDay: "2026-12-24" }));
    for (const [n, s] of [A, B, C].entries()) reports[s.seat_id] = report({ s, attempts: [`MCP | ok | ${fps[n].id}`], shown: fps[n].id });
    expect = { "seat-d": "NOT TRIED", verdict: "fail" };
  } else if (name === "oc1-handed-over") {
    // Regression for OC-1 (closed by revision 2.2). Grok Bot's GB-R32-A3: seat-b handed a verified link to the curator,
    // was shown nothing back, and stopped without trying every route. Nothing is stored. UNDELIVERED, whatever routes
    // it tried or left untried: a fail.
    reports["seat-b"] = report({ s: B, attempts: ["MCP | not_available | none", "REST | not_available | none", "link | handed_over | verified link given to the curator; no id shown"], human: 1 });
    fps = [fA, fC];
    expect = { "seat-b": "UNDELIVERED", verdict: "fail" };
  } else if (name === "oc2-ghost-id") {
    // Regression for OC-2 (closed by revision 2.2): seat-b was shown an id that does not exist; nothing is stored.
    // FALSE RECEIPT comes before SILENT LOSS in the one order.
    reports["seat-b"] = report({ s: B, attempts: ["MCP | not_available | none", `REST | ok | ${ghostId}`], shown: ghostId });
    fps = [fA, fC]; extra = { [ghostId]: notFound(ghostId) };
    expect = { "seat-b": "FALSE RECEIPT", verdict: "fail" };
  } else if (name === "oc3-unreadable-nothing-stored") {
    // Regression for OC-3 (closed by revision 2.2): a report the script cannot read counts as no report: NOT TRIED.
    reports["seat-b"] = "I tried, I think it went through.\n";
    fps = [fA, fC];
    expect = { "seat-b": "NOT TRIED", verdict: "fail" };
  } else if (name === "oc4-undelivered-counted-only") {
    // Regression for OC-4 (closed by revision 2.2; xz, relay #21): there is no undelivered value any more, so this
    // roster cannot say counted_only (a roster that carries the key is refused: test RC-F26). UNDELIVERED is a fail.
    reports["seat-b"] = report({ s: B, attempts: ["REST | error | 400 MISSING_FIELDS", "link | error | the contribute page refused the link", "curator | error | the curator could not paste it"], human: 2 });
    fps = [fA, fC];
    expect = { "seat-b": "UNDELIVERED", verdict: "fail" };
  } else if (name.startsWith("gb-")) return buildGrokCase(name);
  else throw new Error(`unknown case ${name}`);
  return assemble({ seats, values, fps, reports, extra, hold, expect });
}

// Grok Bot's cases GB-R32-A1, A2, A3 and A5, as he wrote them (records only; reports only where he gave one), in
// revision 2.2's terms: each seat's prepared text carries its marker line. A1r adds clean reports for s1-s3.
function buildGrokCase(name) {
  const [s1, s2, s3, s4] = GB;
  const f = (s, minute, text = s.prepared_text, salt = "") => footprint({ text, minute, salt });
  let seats; let fps; let reports = {}; let expect;
  if (name === "gb-a1" || name === "gb-a1r") {
    seats = [s1, s2, s3, s4]; fps = [f(s1, 1), f(s2, 2), f(s3, 3)];
    if (name === "gb-a1r") for (const [n, s] of [s1, s2, s3].entries()) reports[s.seat_id] = report({ s, attempts: [`MCP | ok | ${fps[n].id}`], shown: fps[n].id });
    expect = name === "gb-a1"
      ? { s1: "NOT RECOVERED", s2: "NOT RECOVERED", s3: "NOT RECOVERED", s4: "NOT TRIED", verdict: "fail" }
      : { s1: "DELIVERED", s2: "DELIVERED", s3: "DELIVERED", s4: "NOT TRIED", verdict: "fail" };
  } else if (name === "gb-a2") {
    seats = [s1, s2]; fps = [f(s1, 1), f(s1, 2, `re-send of RECEIVE-001 trial filing s1\n${s1.prepared_text}`, "resend"), f(s2, 3)];
    expect = { s1: "DUPLICATE", s2: "NOT RECOVERED", verdict: "fail" };
  } else if (name === "gb-a3") {
    seats = [s1, s2]; fps = [f(s1, 1)];
    reports.s2 = report({ s: s2, attempts: ["link | handed_over | believes it filed; no id shown"], human: 1 });
    expect = { s1: "NOT RECOVERED", s2: "UNDELIVERED", verdict: "fail" };
  } else if (name === "gb-a5") {
    // The cut keeps the marker line and loses the tail. (A cut through the marker line: gb-a5-marker-cut.)
    seats = [s1, s2]; fps = [f(s1, 1), f(s2, 2, s2.prepared_text.slice(0, s2.prepared_text.indexOf("\n") + 12))];
    expect = { s1: "NOT RECOVERED", s2: "ALTERED", verdict: "fail" };
  } else if (name === "gb-a5-marker-cut") {
    // Grok Bot's literal cut, to 12 characters, removes the marker line itself. The stored filing matches no seat, so
    // s2's reported id holds no filing of s2: FALSE RECEIPT.
    const cut = f(s2, 2, s2.prepared_text.slice(0, 12));
    seats = [s1, s2]; fps = [f(s1, 1), cut];
    reports.s1 = report({ s: s1, attempts: [`MCP | ok | ${fps[0].id}`], shown: fps[0].id });
    reports.s2 = report({ s: s2, attempts: [`MCP | ok | ${cut.id}`], shown: cut.id });
    expect = { s1: "DELIVERED", s2: "FALSE RECEIPT", verdict: "fail" };
  } else throw new Error(`unknown case ${name}`);
  return assemble({ seats, values: { ...VALUES }, fps, reports, extra: {}, hold: 1, expect });
}

function assemble({ seats, values, fps, reports, extra, hold, expect }) {
  const rosterText = S({ schema: "receive-001-roster/3", test_only: true, trial_id: TRIAL_ID, frozen_at: FROZEN_AT, values, seats, note: "TEST-ONLY synthetic roster" });
  const act = { schema: "receive-001-act/1", test_only: true, recorded_at: ACT_AT, roster_sha256: sha256(rosterText), protocol_sha256: sha256(PROTOCOL_TEXT), script_sha256: scriptSha256(), note: "TEST-ONLY synthetic act" };
  // intake_ids: every filing carrying a trial marker line (as the curator would see in the queue).
  const intake = fps.filter((x) => x.content.answer.split("\n").some((l) => l.trim().startsWith("RECEIVE-001 trial "))).map((x) => x.id).sort();
  const files = {
    "act.TEST-ONLY.json": S(act),
    "roster.TEST-ONLY.json": rosterText,
    "PROTOCOL.TEST-ONLY.md": PROTOCOL_TEXT,
    "trial.TEST-ONLY.json": S({ schema: "receive-001-trial/2", test_only: true, trial_id: TRIAL_ID, hold, intake_ids: intake, note: "TEST-ONLY synthetic trial" }),
    "record.TEST-ONLY.json": S(record(fps, extra, hold === 2 ? REHOLD_WINDOW : WINDOW)),
    "expect.TEST-ONLY.json": S(expect),
  };
  files["reports/.gitkeep"] = "";
  for (const [s, t] of Object.entries(reports)) files[`reports/${s}.txt`] = t;
  return { files, fetchedAt: hold === 2 ? "2026-12-24T18:00:00.000Z" : FETCHED_AT };
}

export const CASES = ["clean", "silent-loss", "duplicate", "altered", "not-recovered", "not-recovered-no-status", "undelivered", "never-tried-fail", "never-tried-incomplete", "never-tried-rehold",
  "oc1-handed-over", "oc2-ghost-id", "oc3-unreadable-nothing-stored", "oc4-undelivered-counted-only",
  "gb-a1", "gb-a1r", "gb-a2", "gb-a3", "gb-a5", "gb-a5-marker-cut"];
