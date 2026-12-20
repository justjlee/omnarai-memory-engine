// TEST-ONLY fixtures for the host-loss crediting path (round 48 item 9A; Claude chat, Anthropic, Claude Opus 5.5; 20 Dec
// 2026; curator-prompted; initiated by xz). $0, no network, no clock.
//
// fixture(id): #370's own rehearsal scenario (scripts/lib/host-loss-fake-network.mjs buildScenario, scored by #370's
//   scoreRun exactly as `host-loss-001.mjs rehearse` scores it), plus the two things #370's rehearsal does not write:
//   a capture log in #375's host-loss-capture-log/1 shape (a3475b9; #370's rehearsal builds its capture in memory and
//   keeps no log) and a TEST-ONLY pins file. Every file is marked test_only.
// realShaped(id): the same scenario with every TEST-ONLY mark removed, so the REAL path can be tested: test_only keys
//   dropped, every ".example.test" host renamed ".example.invalid" (RFC 2606: never resolves; nothing is fetched anyway),
//   the freeze rewritten without test_only, the capture re-bound to it, scored with real_path true, the log saying
//   network "real" and clock "system". SYNTHETIC: never a run, never study evidence.
// wide(n): a real-shaped run with n files and long path-like file ids (V6 room: every row must fit in one receipt).
import { createHash } from "node:crypto";
import { canonicalJson, freezeRecord, scoreRun } from "./host-loss-core.mjs";
import { SCENARIOS, buildScenario, TEST_SERIALIZERS } from "./host-loss-fake-network.mjs";

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const B = (s) => Buffer.from(s, "utf8");
const parse = (b) => JSON.parse(Buffer.from(b).toString("utf8"));

export const FIXTURE_IDS = Object.freeze({ pass: "HL-F01", fail: "HL-F02", inconclusive: "HL-F07", replay: "HL-F40" });
export const M1_ACT = Object.freeze({ event_id: "OMN-WE-1799020800000-0000a001", at: "2027-01-04T12:00:00Z" });
const LOG_STARTED = "2027-01-06T12:00:00Z";
const OPTIONS = { timeout_ms: 30000, retries: 1, min_interval_ms: 1000, max_hops: 10, max_bytes: 104857600 };

export function logFor({ id, valuesBytes, filesBytes, freezeBytes, captureBytes, real }) {
  const cap = parse(captureBytes);
  const log = {
    format: "host-loss-capture-log/1",
    note: real ? "SYNTHETIC real-shaped capture log for the crediting tests: no capture was made." : "TEST-ONLY capture log written by the crediting fixture builder in the shape of #375's host-loss-capture-log/1 (a3475b9); #370's rehearsal builds its capture in memory and keeps no log.",
    capture_sha256: sha256(captureBytes),
    inputs: { values_sha256: sha256(valuesBytes), file_list_sha256: sha256(filesBytes), freeze_sha256: sha256(freezeBytes), plan_sha256: sha256(B(`TEST-ONLY plan for ${id}`)) },
    plan_place: "file",
    network: real ? "real" : `fake:${id}`,
    clock: real ? "system" : `fixed:${cap.captured_at}`,
    options: OPTIONS,
    started_at: LOG_STARTED, captured_at: cap.captured_at, copies: [], requests: [],
  };
  if (!real) log.test_only = true;
  return B(canonicalJson(log));
}
export function pinsFor({ freezeBytes, captureBytes, logBytes, instrument, real }) {
  const p = { format: "host-loss-crediting-pins/1", freeze_sha256: sha256(freezeBytes), instrument_sha256: instrument.sha256, capture_sha256: sha256(captureBytes), capture_log_sha256: sha256(logBytes), m1_act_event_id: M1_ACT.event_id, m1_act_at: M1_ACT.at };
  if (!real) p.test_only = true;
  return B(canonicalJson(p));
}

/** #370's rehearsal scenario `id`, as its rehearsal scores it, with a TEST-ONLY log and pins. */
export function fixture(id, instrument) {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`no scenario ${id}`);
  const { inputs, meta } = buildScenario(s, instrument);
  const receipt = B(canonicalJson(scoreRun(inputs, meta, { instrument, serializers: TEST_SERIALIZERS })));
  const files = { values: inputs.values, files: inputs.files, freeze: inputs.freeze, capture: inputs.capture };
  const log = logFor({ id, valuesBytes: files.values, filesBytes: files.files, freezeBytes: files.freeze, captureBytes: files.capture, real: false });
  return { id, meta, receipt, ...files, log, pins: pinsFor({ freezeBytes: files.freeze, captureBytes: files.capture, logBytes: log, instrument, real: false }) };
}

const untest = (o) => { const x = JSON.parse(JSON.stringify(o).replaceAll(".example.test", ".example.invalid")); delete x.test_only; return x; };
function realFrom({ values, files, capture }, meta, instrument, id) {
  const valuesBytes = B(canonicalJson(untest(values))), filesBytes = B(canonicalJson(untest(files)));
  const freezeBytes = B(freezeRecord({ valuesBytes, filesBytes, frozenAt: "2027-01-04T00:00:00Z", instrument, testOnly: false }));
  const cap = untest(capture); cap.freeze_sha256 = sha256(freezeBytes);
  const captureBytes = B(canonicalJson(cap));
  const receipt = B(canonicalJson(scoreRun({ values: valuesBytes, files: filesBytes, freeze: freezeBytes, capture: captureBytes }, { ...meta, real_path: true }, { instrument })));
  const log = logFor({ id, valuesBytes, filesBytes, freezeBytes, captureBytes, real: true });
  return { id, meta: { ...meta, real_path: true }, receipt, values: valuesBytes, files: filesBytes, freeze: freezeBytes, capture: captureBytes, log, pins: pinsFor({ freezeBytes, captureBytes, logBytes: log, instrument, real: true }) };
}

/** SYNTHETIC: scenario `id` with every TEST-ONLY mark removed, scored on the real path. */
export function realShaped(id, instrument, metaEdit = {}) {
  const f = fixture(id, instrument);
  return realFrom({ values: parse(f.values), files: parse(f.files), capture: parse(f.capture) }, { ...f.meta, ...metaEdit }, instrument, `${id}-real-shaped`);
}

/** SYNTHETIC: n files with long path-like ids, each recovered (or LOST where lost(i)), canonical_per_file. */
export function wide(n, instrument, { lost = () => false, idOf = (i) => `analysis/freshness-001/run-2-credit/sensitivity-provenance-${String(i).padStart(2, "0")}.json` } = {}) {
  const f = fixture(FIXTURE_IDS.pass, instrument);
  const values = parse(f.values), files = parse(f.files), capture = parse(f.capture);
  const d1 = files.files.find((x) => x.file_id === "d1");
  const d1Copies = capture.copies.filter((c) => c.file_id === "d1");
  files.files = []; values.groups.per_file = {}; capture.copies = [];
  for (let i = 0; i < n; i++) {
    const fid = idOf(i);
    files.files.push({ ...d1, file_id: fid, path: fid });
    values.groups.per_file[fid] = { canonical: "engine", hosting: ["engine"] };
    for (const c of d1Copies) {
      const gone = lost(i) && c.source_id !== "origin";
      capture.copies.push({ ...c, file_id: fid, status: gone ? "http_404" : c.status, body_b64: gone ? null : c.body_b64, body_sha256: gone ? null : c.body_sha256 });
    }
  }
  return realFrom({ values, files, capture }, f.meta, instrument, `wide-${n}`);
}
