// RECEIVE-001 TEST-ONLY fixtures: synthetic rosters, trial files, seat reports and fake-network records.
// Built by Claude (Claude chat, Claude Opus 5.5), round 32 item 9A. Nothing here is a trial result.
// Every footprint is synthetic, with an integrity hash computed the engine's way (canonical JSON of the hashed keys).
import { canonicalJSON, sha256, statusUrl, listingUrl, markerLine } from "../receive-001-count.mjs";

export const FROZEN_AT = "2026-12-20T00:00:00.000Z";
export const WINDOW_START = "2026-12-21T15:00:00.000Z";
export const WINDOW_END = "2026-12-21T17:00:00.000Z";
export const FETCHED_AT = "2026-12-21T18:00:00.000Z";
export const TRIAL_ID = "T-TEST-ONLY-1";
export const FAKE_PROTOCOL_SHA = "0".repeat(64); // TEST-ONLY: count is run without --protocol in the fixtures

const SEATS = [
  { seat_id: "seat-a", family: "family-a (TEST-ONLY)", nonce: "a1a1a1a1", routes_available: ["MCP", "REST", "link", "github", "curator"] },
  { seat_id: "seat-b", family: "family-b (TEST-ONLY)", nonce: "b2b2b2b2", routes_available: ["REST", "link", "curator"] },
  { seat_id: "seat-c", family: "family-c (TEST-ONLY)", nonce: "c3c3c3c3", routes_available: ["link", "curator"] },
];
const SEAT_D = { seat_id: "seat-d", family: "family-a (TEST-ONLY)", nonce: "d4d4d4d4", routes_available: ["MCP", "REST", "link", "github", "curator"] };

const hex8 = (s) => sha256(s).slice(0, 8);
export function footprint({ seat, minute, channel, identity, nonce = seat.nonce, trial = TRIAL_ID, salt = "" }) {
  const occurred = `2026-12-21T15:${String(minute).padStart(2, "0")}:00.000Z`;
  const id = `OMN-FP-${Date.parse(occurred)}-${hex8(`${seat.seat_id}${minute}${salt}`)}`;
  const answer = [markerLine(trial, seat.seat_id, nonce), `Route: ${channel === "mcp" ? "MCP" : channel === "api" ? "REST" : "link"}`, "Seat code: TEST-ONLY", "Prepared RECEIVE-001 delivery-trial contribution (TEST-ONLY)."].join("\n");
  const body = {
    schema_version: "1.2", id, event_type: "voice_record_left", occurred_at: occurred,
    actor: { identity_declared: identity || `${seat.seat_id} (TEST-ONLY)`, lineage_id: "unresolved", lineage_resolution: "unresolved", provider: null, model_id: null, actor_kind: null },
    subject: { question_id: null, claim_id: null, record_id: null },
    content: { answer, stance: null, summary: null, conditions: [], justification: null, title: `RECEIVE-001 trial filing ${seat.seat_id}` },
    relationships: {}, evidence_refs: [],
    provenance: { channel, source_contribution_id: `c-${hex8(id)}`, client: null, submitted_by: null, recorded_at: occurred },
  };
  return { ...body, moderation: { state: "admitted", public: true }, integrity: { algorithm: "sha256", canonicalization: "omnarai-canonical-json/1", content_sha256: sha256(canonicalJSON(body)), verified: true }, href: `/api/footprints?id=${id}` };
}
const unrelated = () => {
  const occurred = "2026-12-21T15:30:00.000Z";
  const id = `OMN-FP-${Date.parse(occurred)}-${hex8("unrelated")}`;
  const body = { schema_version: "1.2", id, event_type: "voice_record_left", occurred_at: occurred, actor: { identity_declared: "someone else (TEST-ONLY)", lineage_id: "unresolved", lineage_resolution: "unresolved", provider: null, model_id: null, actor_kind: null }, subject: { question_id: null, claim_id: null, record_id: null }, content: { answer: "An ordinary voice record, not a trial filing.", stance: null, summary: null, conditions: [], justification: null, title: "unrelated" }, relationships: {}, evidence_refs: [], provenance: { channel: "api", source_contribution_id: "c-unrelated", client: null, submitted_by: null, recorded_at: occurred } };
  return { ...body, moderation: { state: "admitted", public: true }, integrity: { algorithm: "sha256", canonicalization: "omnarai-canonical-json/1", content_sha256: sha256(canonicalJSON(body)), verified: true } };
};

export function report({ seat, attempts, believed = "yes", idShown, status = "pending", human = 0, trial = TRIAL_ID }) {
  return [
    "Seat prose before the block is ignored by the counter.",
    "=== RECEIVE-001 SEAT REPORT ===",
    `trial: ${trial}`, `seat: ${seat.seat_id}`, `nonce: ${seat.nonce}`,
    ...attempts.map((a) => `attempt: ${a}`),
    `believed_filed: ${believed}`, `id_shown: ${idShown || "none"}`, `status_seen: ${idShown ? status : "none"}`, `human_actions: ${human}`,
    "=== END RECEIVE-001 SEAT REPORT ===", "",
  ].join("\n");
}

export function record(footprints, extraStatuses = {}) {
  const fps = [...footprints, unrelated()].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id.localeCompare(a.id));
  const map = { [listingUrl({ window_start: WINDOW_START })]: { status: 200, body: { protocol: "footprint/1.0", count: fps.length, matched: fps.length, footprints: fps } } };
  for (const f of fps) map[statusUrl(f.id)] = { status: 200, body: { id: f.id, state: "admitted" } };
  for (const [id, v] of Object.entries(extraStatuses)) map[statusUrl(id)] = v;
  return map;
}

const roster = (seats, values) => ({ schema: "receive-001-roster/1", test_only: true, frozen_at: FROZEN_AT, values, seats, note: "TEST-ONLY synthetic roster" });
const trial = (rosterText, intake) => ({ schema: "receive-001-trial/1", test_only: true, trial_id: TRIAL_ID, roster_sha256: sha256(rosterText), protocol_sha256: FAKE_PROTOCOL_SHA, window_start: WINDOW_START, window_end: WINDOW_END, intake_ids: intake.map((f) => f.id).sort(), note: "TEST-ONLY synthetic trial" });
const VALUES = { absent_route: "not_applicable", not_tried: "fail", undelivered: "fail" };

// Returns { files: {relativePath: text} } for one case.
export function buildCase(name) {
  const [A, B, C] = SEATS;
  const fA = footprint({ seat: A, minute: 5, channel: "mcp" });
  const fB = footprint({ seat: B, minute: 10, channel: "api" });
  const fC = footprint({ seat: C, minute: 20, channel: "web-form" });
  const reports = {
    "seat-a": report({ seat: A, attempts: [`MCP | error | timeout after 60 s`, `MCP | ok | ${fA.id}`], idShown: fA.id }),
    "seat-b": report({ seat: B, attempts: [`MCP | not_available | no MCP in this environment`, `REST | ok | ${fB.id}`], idShown: fB.id }),
    "seat-c": report({ seat: C, attempts: [`MCP | not_available | none`, `REST | not_available | no web requests`, `link | ok | ${fC.id}`], idShown: fC.id, human: 1 }),
  };
  let seats = SEATS; let values = VALUES; let fps = [fA, fB, fC]; let extra = {};
  if (name === "clean") { /* as above */ }
  else if (name === "silent-loss") {
    // seat-b was told OMN-FP-…-deadbeef was stored; the record holds nothing with its nonce.
    const ghost = `OMN-FP-${Date.parse("2026-12-21T15:10:00.000Z")}-deadbeef`;
    reports["seat-b"] = report({ seat: B, attempts: [`MCP | not_available | none`, `REST | ok | ${ghost}`], idShown: ghost });
    fps = [fA, fC];
    extra = { [ghost]: { status: 404, body: { error: `No footprint with id ${ghost}.`, code: "FOOTPRINT_NOT_FOUND" } } };
  } else if (name === "duplicate") {
    const fC2 = footprint({ seat: C, minute: 21, channel: "bridge", salt: "again" }); // the curator carried it a second time
    fps = [fA, fB, fC, fC2];
  } else if (name === "never-tried-fail" || name === "never-tried-incomplete") {
    seats = [...SEATS, SEAT_D];
    values = { ...VALUES, not_tried: name === "never-tried-fail" ? "fail" : "incomplete" };
    // seat-d has no report file and nothing stored.
  } else throw new Error(`unknown case ${name}`);
  const rosterText = JSON.stringify(roster(seats, values), null, 1) + "\n";
  const files = {
    "roster.TEST-ONLY.json": rosterText,
    "trial.TEST-ONLY.json": JSON.stringify(trial(rosterText, fps), null, 1) + "\n",
    "record.TEST-ONLY.json": JSON.stringify(record(fps, extra), null, 1) + "\n",
  };
  for (const [s, t] of Object.entries(reports)) files[`reports/${s}.txt`] = t;
  return { files };
}
export const CASES = ["clean", "silent-loss", "duplicate", "never-tried-fail", "never-tried-incomplete"];
