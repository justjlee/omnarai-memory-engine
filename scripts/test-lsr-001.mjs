// Live-state rebuild instrument (scripts/lsr-001.mjs, instrument-rule/2), TEST-ONLY. Round 38 item 9A, Claude chat.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-001.mjs
//
// The loader is needed only by [X1], which imports the engine (api/_work.js) to cross-check rule/2. The instrument
// itself imports nothing from api/ ([CL7c]).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as L from "./lsr-001.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DEMOS = join(ROOT, "research/open-work/live-state-rebuild/demos");
const SCRIPT = join(ROOT, "scripts/lsr-001.mjs");
const tmp = () => mkdtempSync(join(tmpdir(), "lsr-"));
const load = (name) => JSON.parse(readFileSync(join(DEMOS, `${name}.TEST-ONLY.json`), "utf8"));
const SHA = L.instrumentSha256();
async function demo(fx, { dir = tmp(), log = [], wrap = (n) => n, rerunOf = null, values = {} } = {}) {
  const derivedPath = join(dir, `r${log.length}-${Math.random().toString(16).slice(2)}.derived.json`);
  const res = await L.runOnce({ net: wrap(L.fixtureNet(fx, log)), values: { ...fx.values, ...values, instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath, rerunOf, now: () => fx.clock });
  return { res, derivedPath, log };
}
const CASES = readdirSync(DEMOS).filter((f) => /^D\d+-.*\.TEST-ONLY\.json$/.test(f)).map((f) => f.replace(".TEST-ONLY.json", "")).sort();

test("[D] every demonstration gives its one expected outcome; two CLI runs write byte-identical result and derived files", () => {
  assert.equal(CASES.length, 14);
  for (const c of CASES) {
    const d = tmp(), outs = [];
    for (const k of [1, 2]) {
      const out = join(d, `${k}.json`);
      execFileSync(process.execPath, [SCRIPT, "demo", join(DEMOS, `${c}.TEST-ONLY.json`), "--out", out]);
      outs.push([readFileSync(out), readFileSync(`${out}.derived.json`)]);
    }
    const r = JSON.parse(outs[0][0]);
    assert.equal(r.as_expected, true, `${c}: ${r.outcome}, expected ${r.expected}`);
    assert.ok(outs[0][0].equals(outs[1][0]) && outs[0][1].equals(outs[1][1]), `${c}: two runs differ`);
  }
});

test("[CL5] each cell gives exactly one outcome, with its reason", async () => {
  const pick = async (c) => (await demo(load(c))).res;
  const d1 = await pick("D1-match");
  assert.equal(d1.outcome, "PASS"); assert.equal(d1.failures.length, 0); assert.ok(d1.rows.every((r) => r.verdict === "EQUAL"));
  assert.deepEqual(d1.rows.map((r) => [r.field, r.derived]), [["milestones", "2/4"], ["next_action", "review-for-milestone 4"], ["live_claims", 3], ["milestones", "1/2"], ["next_action", "wait-for-curator 2"], ["live_claims", 1]]);
  const d2 = await pick("D2-one-field-differs");
  assert.equal(d2.outcome, "FAIL"); assert.deepEqual(d2.rows.filter((r) => r.verdict === "DIFFERS").map((r) => [r.field, r.derived, r.live]), [["live_claims", 1, 2]]);
  const d3 = await pick("D3-fetch-fails-while-another-differs");
  assert.equal(d3.outcome, "INCONCLUSIVE"); assert.match(d3.failures[0].reason, /HTTP 503/); assert.ok(d3.rows.some((r) => r.verdict === "DIFFERS"), "the other problem's difference is still listed");
  assert.match((await pick("D4-not-one-json-value")).failures[0].reason, /not one JSON value/);
  assert.match((await pick("D5-duplicate-key")).failures[0].reason, /duplicate key "schema"/);
  assert.match((await pick("D6-record-does-not-rehash")).failures[0].reason, /does not re-hash/);
  const d7 = await pick("D7-no-crediting-event-equal");
  assert.equal(d7.outcome, "PASS"); assert.deepEqual(d7.rows.map((r) => r.derived), ["0/2", "attempt", 0]);
  assert.equal((await pick("D8-no-crediting-event-differs")).outcome, "FAIL");
  assert.match((await pick("D11-snapshot-fails")).failures[0].reason, /live snapshot.*HTTP 503/);
  assert.match((await pick("D13-absent-from-snapshot")).failures[0].reason, /absent from the live snapshot/);
  const d14 = await pick("D14-engine-changed");
  assert.equal(d14.outcome, "FAIL"); assert.equal(d14.engine_changed, true); assert.equal(d14.engine_change_disposition, "fail");
});

test("[LSR-F3] a cached triple at a commit is never read; commits an event names are only recorded", async () => {
  const { res, log } = await demo(load("D9-cached-triple-at-a-commit"));
  assert.ok(!log.some((u) => u.includes("raw.githubusercontent.com")), "the commit file was never requested");
  assert.deepEqual(res.problems[0].commits, [{ sha: "1".repeat(40), checked: "found" }]);
  assert.equal(res.rows.find((r) => r.field === "milestones").derived, "0/2");
  assert.equal(res.outcome, "FAIL");
});

test("[LSR-F4] the same inputs with a different live snapshot: the derived file's bytes do not change", async () => {
  const fx = load("D1-match");
  const a = await demo(fx);
  const idx = `${L.ENGINE}/api/open-work`;
  const swapped = structuredClone(fx); swapped.network[idx].body.problems[1].live_claims = 2;
  const b = await demo(swapped);
  assert.ok(readFileSync(a.derivedPath).equals(readFileSync(b.derivedPath)));
  assert.equal(a.res.derived_sha256, b.res.derived_sha256);
  assert.deepEqual([a.res.outcome, b.res.outcome], ["PASS", "FAIL"]);
});

test("[CL7a] the derived file is written and sealed before the live snapshot is fetched", async () => {
  const fx = load("D12-open-at-minute"); let checked = 0, path;
  const wrap = (net) => async (url) => {
    if (url.endsWith("/api/health")) { assert.ok(existsSync(path), "derived file exists when the snapshot starts"); checked++; }
    return net(url);
  };
  const dir = tmp(); path = join(dir, "x.derived.json");
  const log = [];
  const res = await L.runOnce({ net: wrap(L.fixtureNet(fx, log)), values: { ...fx.values, instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath: path, now: () => fx.clock });
  assert.equal(checked, 1);
  const health = log.indexOf(`${L.ENGINE}/api/health`);
  assert.ok(log.slice(health).every((u) => u.endsWith("/api/health") || u.endsWith("/api/open-work")), "no record is fetched after the snapshot starts");
  assert.ok(log.slice(0, health).filter((u) => u.endsWith("/api/open-work")).length === 1, "open-at-minute: one sample read before the seal");
  assert.equal(L.sha256(readFileSync(path)), res.derived_sha256);
});

test("[CL7b] the comparator reads the sealed file: a change after the seal refuses the run", async () => {
  const fx = load("D1-match"); const dir = tmp(); const path = join(dir, "x.derived.json");
  const wrap = (net) => async (url) => { if (url.endsWith("/api/health")) writeFileSync(path, readFileSync(path, "utf8").replace('"2/4"', '"3/4"')); return net(url); };
  await assert.rejects(L.runOnce({ net: wrap(L.fixtureNet(fx)), values: { ...fx.values, instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath: path, now: () => fx.clock }), /changed after it was sealed/);
});

test("[CL7c] the real path imports nothing from api/ (no static or dynamic import of engine code)", () => {
  const src = readFileSync(SCRIPT, "utf8");
  const imports = [...src.matchAll(/^\s*import\s[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ["node:child_process", "node:crypto", "node:fs", "node:url"]);
  assert.ok(!/\bimport\s*\(/.test(src), "no dynamic import");
  assert.ok(!/require\s*\(/.test(src));
});

test("[CL5 re-run] one re-run takes a new minute, fresh fetches and a new derived file; the bounds hold", async () => {
  const fx = load("D3-fetch-fails-while-another-differs");
  const first = await demo(fx);
  assert.equal(first.res.outcome, "INCONCLUSIVE");
  await assert.rejects(demo(fx, { rerunOf: first.res }), /new registered minute/);
  const later = { snapshot_minute_utc: "2026-12-16T15:00Z", decided_at: "2026-12-16T14:00:00Z" };
  const second = await demo(load("D1-match"), { rerunOf: first.res, values: later });
  assert.equal(second.res.attempt, 2); assert.equal(second.res.first_snapshot_minute_utc, "2026-12-15T15:00Z");
  assert.ok(second.log.some((u) => u.includes("&events=1")), "fresh fetches"); assert.notEqual(second.derivedPath, first.derivedPath);
  await assert.rejects(demo(load("D1-match"), { rerunOf: { ...second.res, outcome: "INCONCLUSIVE" }, values: { snapshot_minute_utc: "2026-12-16T16:00Z", decided_at: "2026-12-16T15:30:00Z" } }), /past the bound of 1 re-run/);
  await assert.rejects(demo(load("D1-match"), { rerunOf: first.res, values: { snapshot_minute_utc: "2026-12-18T15:01Z", decided_at: "2026-12-18T14:00:00Z" } }), /past the bound of 2 day/);
  await assert.rejects(demo(load("D1-match"), { rerunOf: (await demo(load("D1-match"))).res, values: later }), /only an INCONCLUSIVE run is re-run/);
  await assert.rejects(demo(load("D1-match"), { rerunOf: { ...first.res, test_only: false }, values: later }), /never chain/);
  const dir = tmp(), p = join(dir, "same.derived.json"); writeFileSync(p, "{}");
  await assert.rejects(L.runOnce({ net: L.fixtureNet(fx), values: { ...fx.values, instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath: p }), /already exists/);
});

test("[V1] the frozen instrument hash is required", async () => {
  const fx = load("D1-match");
  await assert.rejects(L.runOnce({ net: L.fixtureNet(fx), values: { ...fx.values, instrument_sha256: "a".repeat(64) }, testOnly: true, instrumentSha: SHA, derivedPath: join(tmp(), "d.json") }), /\(V1\)/);
});

const realValues = { schema: "lsr-values/2", sample: ["OMN-WORK-1790000000001-0000000a"], fields: ["milestones"], snapshot_minute_utc: "2020-01-01T00:00Z", decided_at: "2019-12-31T00:00:00Z", engine_change_rule: "fail", frozen_engine_version: "x", rerun_bound: { attempts: 1, days: 1 }, fetch_event_commits: false, instrument_sha256: "0".repeat(64) };
const cli = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

test("[V4] TEST-ONLY inputs never reach the real path; fixtures never run on real values", () => {
  const d = tmp();
  writeFileSync(join(d, "v.TEST-ONLY.json"), JSON.stringify({ ...realValues, test_only: true }));
  const r = cli(["run", "--values", join(d, "v.TEST-ONLY.json"), "--out", join(d, "o.json")]);
  assert.equal(r.status, 2); assert.match(r.stderr, /\(V4\)/);
  assert.throws(() => L.validateValues({ ...realValues, test_only: true }, { testOnly: false }), /\(V4\)/);
  assert.throws(() => L.validateValues(realValues, { testOnly: true }), /only on values marked test_only/);
  assert.equal(cli(["live-test", "--values", join(d, "v.TEST-ONLY.json"), "--engine", "https://example.org", "--out", join(d, "o.json")]).status, 2);
});

test("[V5] values decided before the minute; run starts only in the registered minute", () => {
  assert.throws(() => L.validateValues({ ...realValues, decided_at: "2020-01-01T00:01:00Z" }, { testOnly: false }), /\(V5\)/);
  const d = tmp(); writeFileSync(join(d, "v.json"), JSON.stringify(realValues));
  const r = cli(["run", "--values", join(d, "v.json"), "--out", join(d, "o.json")]);
  assert.equal(r.status, 2); assert.match(r.stderr, /starts only in the registered minute/); assert.ok(!existsSync(join(d, "o.json")));
});

test("[V7] every curator value is null in the committed file, and each null is refused by name", () => {
  const v = JSON.parse(readFileSync(join(ROOT, "research/open-work/live-state-rebuild/values.json"), "utf8"));
  assert.equal(v.schema, "lsr-values/2");
  for (const k of Object.keys(L.VALUE_KEYS)) {
    assert.equal(v[k], null, `${k} is null`);
    assert.throws(() => L.validateValues({ ...realValues, [k]: null }, { testOnly: false }), new RegExp(`${k} is a curator value with no default`));
  }
  assert.deepEqual(Object.keys(v).filter((k) => !["schema", "note"].includes(k)).sort(), Object.keys(L.VALUE_KEYS).sort());
  for (const gone of ["event_source", "underivable_counts_as", "commit_policy"]) assert.throws(() => L.validateValues({ ...realValues, [gone]: "x" }, { testOnly: false }), /unknown field/);
});

test("[V8] a curator input with a duplicate key or malformed JSON is refused; a network body is INCONCLUSIVE instead", () => {
  const d = tmp();
  writeFileSync(join(d, "v.json"), JSON.stringify(realValues).replace("{", '{"fields":["live_claims"],'));
  const r = cli(["run", "--values", join(d, "v.json"), "--out", join(d, "o.json")]);
  assert.equal(r.status, 2); assert.match(r.stderr, /duplicate key "fields"/);
  assert.throws(() => L.strictParse('{"a":1}{', "x"), L.Refusal);
  assert.throws(() => L.strictParse('{"a":{"b":1,"b":2}}', "x", L.Incomplete), L.Incomplete);
});

// ── [X1] rule/2 against the engine's own projection, on generated records ───────────────────────────────────────────
test("[X1] rule/2 equals the engine's index row on 800 generated histories (every event kind, refusals included)", async () => {
  const W = await import("../api/_work.js");
  const { hashFootprint } = await import("../api/_footprints.js");
  let seed = 20261215; const rnd = (k) => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) % k); }; // mulberry32
  const pick = (xs) => xs[rnd(xs.length)];
  const PUB = { public: true, state: "admitted" }; const CUR = { kind: "curator", id: "xz" };
  const strip = ({ moderation, ...r }) => r; // eslint-disable-line no-unused-vars
  const fp = (k, identity, lineage) => { const body = { schema_version: "footprint/1.2", id: `OMN-FP-17900000002${k}0-000000${k}0`, actor: { identity_declared: identity, lineage_id: lineage } }; return { ...body, integrity: { algorithm: "sha256", canonicalization: "sorted-keys-json/1", content_sha256: hashFootprint(body) }, moderation: PUB }; };
  const FPS = [fp(1, "Grok", "xai-grok"), fp(2, "Claude", "anthropic-claude"), fp(3, "Anon", "unresolved"), fp(4, "Dot", "openai-gpt")];
  const ver = (id, kind, lineage) => ({ ...W.seal({ schema: W.VERIFIER_SCHEMA, id, kind, description: "x", method: { name: id, version: "1" }, lineage_id: lineage, registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z" }), moderation: PUB });
  const VERS = [ver("run-a", "deterministic-test", null), ver("judge-b", "model-judge", "openai-gpt")];
  const contract = { advance: "a", elimination: "e", resolves_when: "r", candidates: ["c0", "c1"] };
  const PROBS = [
    { ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: "OMN-WORK-1790000000010-00000010", revision: 1, supersedes_revision: null, title: "legacy", objective: "o", acceptance_criteria: ["one", "two"], exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z", success_contract: contract }), moderation: PUB },
    { ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: "OMN-WORK-1790000000011-00000011", revision: 1, supersedes_revision: null, title: "mixed", objective: "o", acceptance_criteria: ["a", "b", "c", "d"], exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z",
      completion: { milestones: [{ requires: [{ kind: "accepted_by_reviewers" }] }, { requires: [{ kind: "curator_act", act: "fund" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "answered_by_run", verifier_id: "run-a" }] }, { requires: [{ kind: "tested_result" }] }] } }), moderation: PUB },
    { ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: "OMN-WORK-1790000000012-00000012", revision: 1, supersedes_revision: null, title: "one review", objective: "o", acceptance_criteria: ["a", "b"], exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z",
      completion: { milestones: [{ requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "answered_by_run", verifier_id: "judge-b", answers: ["pass"], reviews_required: 1 }, { kind: "curator_act", act: "x" }] }] } }), moderation: PUB },
    { ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: "OMN-WORK-1790000000013-00000013", revision: 1, supersedes_revision: null, title: "act then review", objective: "o", acceptance_criteria: ["a", "b"], exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z",
      completion: { milestones: [{ requires: [{ kind: "curator_act", act: "freeze" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "curator_act", act: "yes" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }] } }), moderation: PUB },
  ];
  const REVIEWERS = [{ kind: "model", id: "m1", lineage_id: "meta-llama" }, { kind: "model", id: "m2", lineage_id: "google-gemini" }, { kind: "model", id: "m3", lineage_id: "xai-grok" }, { kind: "human", id: "xz" }, { kind: "human", id: "Grok" }, { kind: "model", id: "m4", lineage_id: "openai-gpt" }];
  const counts = {}; let compared = 0;
  for (let s = 0; s < 800; s++) {
    const P = PROBS[s % 4]; const nM = P.acceptance_criteria.length;
    let ms = 1790000100000 + s * 1000; const events = []; const claimsMade = [];
    const ev = (kind, extra) => { if (rnd(5)) ms++; const e = { ...W.seal({ schema: W.WORK_EVENT_SCHEMA, id: W.mintEventId(ms, Buffer.from([s % 256, events.length, rnd(256), rnd(256)])), problem_id: P.id, problem_revision: rnd(25) ? 1 : 2, kind, occurred_at: new Date(ms).toISOString(), recorded_by: CUR, ...extra }), moderation: PUB }; if (W.validateEvent(strip(e)).length) return; events.push(e); counts[kind] = (counts[kind] || 0) + 1; return e; };
    const receipt = (c, result) => { const v = pick(VERS); const f = FPS.find((x) => x.id === c.source.footprint_id); return W.seal({ schema: W.VERIFIER_RECEIPT_SCHEMA, id: W.mintReceiptId(ms, Buffer.from([1, 2, rnd(256), rnd(256)])), verifier_id: v.id, subject: { claim_event_id: rnd(8) ? c.id : events[0].id, footprint_id: f.id, content_sha256: f.integrity.content_sha256 }, result, method: { name: v.method.name, version: rnd(8) ? "1" : "2" }, scope_note: "s", limitations: ["l"], executed_at: new Date(ms).toISOString() }); };
    const steps = rnd(15);
    for (let k = 0; k < steps; k++) {
      const c = claimsMade.length ? pick(claimsMade) : null;
      const kind = pick(["advance_claimed", "advance_claimed", "attempt_recorded", "advance_tested", "advance_tested", "advance_reviewed", "advance_reviewed", "advance_reviewed", "advance_refuted", "superseded", "curator_act", "curator_act", ...(rnd(4) ? [] : ["retired", "reopened"])]);
      const f = pick(FPS); const src = { source: { footprint_id: f.id, content_sha256: rnd(20) ? f.integrity.content_sha256 : "f".repeat(64) } };
      if (kind === "advance_claimed") { const cand = rnd(5) === 0 ? { claim_kind: pick(["advance", "elimination"]), candidate: rnd(3) } : {}; const e = ev(kind, { ...src, ...cand }); if (e) claimsMade.push(e); }
      else if (kind === "attempt_recorded") ev(kind, src);
      else if (kind === "curator_act") ev(kind, { milestone: rnd(nM + 1), note: "n", evidence: "e" });
      else if (kind === "retired" || kind === "reopened") ev(kind, { note: "n" });
      else if (!c) continue;
      else if (kind === "advance_tested") ev(kind, { claim_event_id: c.id, receipt: receipt(c, pick(["pass", "pass", "fail", "inconclusive"])) });
      else if (kind === "advance_reviewed") { const crit = [...new Set([rnd(nM + 1), rnd(nM)])]; ev(kind, { claim_event_id: c.id, review: { reviewer: pick(REVIEWERS), decision: pick(["accept", "accept", "accept", "refute", "insufficient"]), criteria_met: crit, limitations: ["l"], basis: "b" } }); }
      else if (kind === "advance_refuted") ev(kind, rnd(2) ? { claim_event_id: c.id, receipt: receipt(c, "fail") } : { claim_event_id: c.id, review: { reviewer: pick(REVIEWERS), decision: "refute", criteria_met: [], limitations: ["l"], basis: "b" } });
      else if (kind === "superseded") { const by = pick(claimsMade); ev(kind, { claim_event_id: c.id, superseded_by: by.id }); }
    }
    const packet = W.deriveWorkPacket({ problem: P, events, publicFootprints: FPS, verifiers: VERS });
    const row = W.openWorkRow(packet, { nowMs: ms });
    const mine = L.deriveTriple({ problem: strip(P), events: events.map(strip), verifiers: VERS.map(strip), footprints: FPS.map((f) => ({ id: f.id, sha256: f.integrity.content_sha256, actor: f.actor })) });
    const theirs = L.liveTriple(row);
    for (const k of ["milestones", "next_action", "live_claims"]) assert.equal(mine[k], theirs[k], `history ${s} (${P.acceptance_criteria.length} milestones, ${events.length} events): ${k}`);
    compared++;
  }
  assert.equal(compared, 800);
  for (const k of ["advance_claimed", "attempt_recorded", "advance_tested", "advance_reviewed", "advance_refuted", "superseded", "curator_act", "retired", "reopened"]) assert.ok(counts[k] > 5, `${k} exercised (${counts[k]})`);
});
