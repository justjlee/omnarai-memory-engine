// Live-state rebuild instrument (scripts/lsr-001.mjs, instrument-rule/3), TEST-ONLY. Round 38, 39, 41 and 42 item 9A, Claude chat; Round 42 item 5A fixes (Dot B1, B2: [F10-B1], [F11-B2]), Claude Code; C3 (a), relay #31 ([C3a]), Claude Code.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-001.mjs
//
// The loader is needed only by [X1], [Q5], [rule/3], [N12] and [N14], which import the engine AT THE PINNED COMMIT (the
// live engine d23d6ef; scripts/lib/lsr-engine-at.mjs) to cross-check rule/3. The instrument itself imports nothing from api/ ([CL7c]).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as L from "./lsr-001.mjs";
import { engineImport, RULE3_ENGINE_COMMIT } from "./lib/lsr-engine-at.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DEMOS = join(ROOT, "research/open-work/live-state-rebuild/demos");
const SCRIPT = join(ROOT, "scripts/lsr-001.mjs");
const tmp = () => mkdtempSync(join(tmpdir(), "lsr-"));
const load = (name) => JSON.parse(readFileSync(join(DEMOS, `${name}.TEST-ONLY.json`), "utf8"));
const SHA = L.instrumentSha256();
async function demo(fx, { dir = tmp(), log = [], wrap = (n) => n, rerunOf = null, values = {}, now = () => fx.clock, sleep, enforceMinute } = {}) {
  const derivedPath = join(dir, `r${log.length}-${Math.random().toString(16).slice(2)}.derived.json`);
  const res = await L.runOnce({ net: wrap(L.fixtureNet(fx, log)), values: { ...fx.values, ...values, instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath, rerunOf, now, ...(sleep ? { sleep } : {}), ...(enforceMinute !== undefined ? { enforceMinute } : {}) });
  return { res, derivedPath, log };
}
const CASES = readdirSync(DEMOS).filter((f) => /^D\d+-.*\.TEST-ONLY\.json$/.test(f)).map((f) => f.replace(".TEST-ONLY.json", "")).sort();

test("[D] every demonstration gives its one expected outcome; two CLI runs write byte-identical result and derived files", () => {
  assert.equal(CASES.length, 18);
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
  assert.deepEqual(d1.rows.map((r) => [r.field, r.derived]), [["milestones", "2/4"], ["next_action", "wait-for-run 3"], ["live_claims", 3], ["milestones", "1/2"], ["next_action", "wait-for-curator 2"], ["live_claims", 1]]);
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
  const pk = `${L.ENGINE}/api/open-work?id=OMN-WORK-1790000000002-0000000b`; // CL13: the live value is the packet's
  const swapped = structuredClone(fx); swapped.network[pk].body.claims.push({ ...swapped.network[pk].body.claims[0], id: "OMN-WE-1790000000999-00000999", state: "claimed" });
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
  const after = log.slice(health);
  assert.ok(after.every((u) => u.endsWith("/api/health") || u.endsWith("/api/open-work") || /\/api\/open-work\?id=OMN-WORK-\d{13}-[0-9a-f]{8}(&events=1)?$/.test(u)), "after the snapshot starts: health, the index, the packets (CL9) and the CL10 second events reads only, no footprint");
  const lastPacket = after.findLastIndex((u) => /\?id=OMN-WORK-\d{13}-[0-9a-f]{8}$/.test(u)), firstReread = after.findIndex((u) => u.endsWith("&events=1"));
  assert.ok(lastPacket > 0 && firstReread > lastPacket, "CL10: the second events reads come after every packet, last in the snapshot window");
  assert.equal(after.filter((u) => u.endsWith("&events=1")).length, res.sample.length, "CL10: one second read per sampled problem");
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
  const fx = load("D3-fetch-fails-while-another-differs"), dir = tmp(); // B1: a re-run is made against its first run's ledger (one directory)
  const first = await demo(fx, { dir });
  assert.equal(first.res.outcome, "INCONCLUSIVE");
  await assert.rejects(demo(fx, { dir, rerunOf: first.res }), /new registered minute/);
  const later = { snapshot_minute_utc: "2026-12-16T15:00Z", decided_at: "2026-12-16T14:00:00Z" };
  const second = await demo(load("D1-match"), { dir, rerunOf: first.res, values: later });
  assert.equal(second.res.attempt, 2); assert.equal(second.res.first_snapshot_minute_utc, "2026-12-15T15:00Z");
  assert.ok(second.log.some((u) => u.includes("&events=1")), "fresh fetches"); assert.notEqual(second.derivedPath, first.derivedPath);
  await assert.rejects(demo(load("D1-match"), { dir, rerunOf: { ...second.res, outcome: "INCONCLUSIVE" }, values: { snapshot_minute_utc: "2026-12-16T16:00Z", decided_at: "2026-12-16T15:30:00Z" } }), /already the one re-run.*CL12: milestones 2 and 3 close unmet by curator act \(the second INCONCLUSIVE\)/);
  await assert.rejects(demo(load("D1-match"), { dir, rerunOf: first.res, values: { snapshot_minute_utc: "2026-12-17T15:01Z", decided_at: "2026-12-17T14:00:00Z" } }), /past the re-run deadline 2026-12-17T15:00:00.000Z.*\(expiry\)/);
  await assert.rejects(demo(load("D1-match"), { rerunOf: (await demo(load("D1-match"))).res, values: later }), /only an INCONCLUSIVE run is re-run/);
  await assert.rejects(demo(load("D1-match"), { rerunOf: { ...first.res, test_only: false }, values: later }), /never chain/);
  const p = join(tmp(), "same.derived.json"); writeFileSync(p, "{}");
  await assert.rejects(L.runOnce({ net: L.fixtureNet(fx), values: { ...fx.values, instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath: p }), /already exists/);
});

test("[V1] the frozen instrument hash is required", async () => {
  const fx = load("D1-match");
  await assert.rejects(L.runOnce({ net: L.fixtureNet(fx), values: { ...fx.values, instrument_sha256: "a".repeat(64) }, testOnly: true, instrumentSha: SHA, derivedPath: join(tmp(), "d.json") }), /\(V1\)/);
});

const realValues = { schema: "lsr-values/4", sample: ["OMN-WORK-1790000000001-0000000a"], fields: ["milestones"], snapshot_minute_utc: "2020-01-01T00:00Z", decided_at: "2019-12-31T00:00:00Z", engine_change_rule: "fail", frozen_engine_version: "x", rerun_bound: { attempts: 1, days: 1 }, fetch_event_commits: "no", open_set_source: "index-status", open_set_change: "record", minute_mode: "start-in-minute", schema_validation: "not-repeated", next_action_from_outside: "compare", instrument_sha256: "0".repeat(64) };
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
  assert.equal(v.schema, "lsr-values/4");
  for (const k of Object.keys(L.VALUE_KEYS)) {
    assert.equal(v[k], null, `${k} is null`);
    assert.throws(() => L.validateValues({ ...realValues, [k]: null }, { testOnly: false }), new RegExp(`${k} is a curator value with no default`));
  }
  assert.deepEqual(Object.keys(v).filter((k) => !["schema", "note"].includes(k)).sort(), Object.keys(L.VALUE_KEYS).sort());
  for (const gone of ["event_source", "underivable_counts_as", "commit_policy"]) assert.throws(() => L.validateValues({ ...realValues, [gone]: "x" }, { testOnly: false }), /unknown field/);
  // CL11, CL13 (16 Dec, the curator's decision 2): the removed options, and the values that held them, are refused by name.
  for (const [gone, o] of [["footprint_not_public", "refuse-event"], ["footprint_not_public", "inconclusive"], ["absent_from_snapshot", "fail"], ["absent_from_snapshot", "inconclusive"]]) assert.throws(() => L.validateValues({ ...realValues, [gone]: o }, { testOnly: false }), new RegExp(`${gone} is no longer a curator value \\((CL11|CL13)`));
  assert.ok(!("footprint_not_public" in v) && !("absent_from_snapshot" in v));
  for (const [k, opts] of Object.entries(L.VALUE_OPTIONS)) {
    for (const o of opts) assert.doesNotThrow(() => L.validateValues({ ...realValues, [k]: o }, { testOnly: false }), `${k} = ${o}`);
    assert.throws(() => L.validateValues({ ...realValues, [k]: "a-default" }, { testOnly: false }), new RegExp(`${k} must be one of`));
  }
  assert.throws(() => L.validateValues({ ...realValues, fetch_event_commits: true }, { testOnly: false }), /fetch_event_commits must be one of/, "the old boolean is refused");
});

test("[V8] a curator input with a duplicate key or malformed JSON is refused; a network body is INCONCLUSIVE instead", () => {
  const d = tmp();
  writeFileSync(join(d, "v.json"), JSON.stringify(realValues).replace("{", '{"fields":["live_claims"],'));
  const r = cli(["run", "--values", join(d, "v.json"), "--out", join(d, "o.json")]);
  assert.equal(r.status, 2); assert.match(r.stderr, /duplicate key "fields"/);
  assert.throws(() => L.strictParse('{"a":1}{', "x"), L.Refusal);
  assert.throws(() => L.strictParse('{"a":{"b":1,"b":2}}', "x", L.Incomplete), L.Incomplete);
});

// ── [X1] rule/3 against the engine's own projection at the pinned (live) commit, on generated records ─────────────────────────
// Nine problem shapes: legacy (no completion), mixed, run then act, act then review, an H shape (a run, an act and a
// review in one milestone, two acts in one milestone, a review then an act), review-then-act first, a run whose
// answer needs a review (G), two runs that each need a review (N) and a two-review tested_result then an attempt-branch
// milestone (J; the last two added in round 42 item 9A). With invalid: true, some events are sealed
// although they fail the engine's validateEvent, and a verifier that fails validateVerifier is served (Q5).
async function generate({ invalid = false, n = 1400 } = {}) {
  const W = await engineImport("api/_work.js");
  const { hashFootprint } = await engineImport("api/_footprints.js");
  let seed = invalid ? 20261216 : 20261215; const rnd = (k) => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) % k); }; // mulberry32
  const pick = (xs) => xs[rnd(xs.length)];
  const PUB = { public: true, state: "admitted" }; const CUR = { kind: "curator", id: "xz" };
  const strip = ({ moderation, ...r }) => r; // eslint-disable-line no-unused-vars
  const fp = (k, identity, lineage) => { const body = { schema_version: "footprint/1.2", id: `OMN-FP-17900000002${k}0-000000${k}0`, actor: { identity_declared: identity, lineage_id: lineage } }; return { ...body, integrity: { algorithm: "sha256", canonicalization: "sorted-keys-json/1", content_sha256: hashFootprint(body) }, moderation: PUB }; };
  const FPS = [fp(1, "Grok", "xai-grok"), fp(2, "Claude", "anthropic-claude"), fp(3, "Anon", "unresolved"), fp(4, "Dot", "openai-gpt")];
  const ver = (id, kind, lineage) => ({ ...W.seal({ schema: W.VERIFIER_SCHEMA, id, kind, description: "x", method: { name: id, version: "1" }, lineage_id: lineage, registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z" }), moderation: PUB });
  const VERS = [ver("run-a", "deterministic-test", null), ver("judge-b", "model-judge", "openai-gpt"), ...(invalid ? [ver("judge-c", "model-judge", null)] : [])];
  const contract = { advance: "a", elimination: "e", resolves_when: "r", candidates: ["c0", "c1"] };
  const prob = (k, title, criteria, completion) => ({ ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: `OMN-WORK-17900000000${k}-000000${k}`, revision: 1, supersedes_revision: null, title, objective: "o", acceptance_criteria: criteria, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z", ...(completion ? { completion } : { success_contract: contract }) }), moderation: PUB });
  const PROBS = [
    prob(10, "legacy", ["one", "two"]),
    prob(11, "mixed", ["a", "b", "c", "d"], { milestones: [{ requires: [{ kind: "accepted_by_reviewers" }] }, { requires: [{ kind: "curator_act", act: "fund" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "answered_by_run", verifier_id: "run-a" }] }, { requires: [{ kind: "tested_result" }] }] }),
    prob(12, "run then act", ["a", "b"], { milestones: [{ requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "answered_by_run", verifier_id: "judge-b", answers: ["pass"], reviews_required: 1 }, { kind: "curator_act", act: "x" }] }] }),
    prob(13, "act then review", ["a", "b"], { milestones: [{ requires: [{ kind: "curator_act", act: "freeze" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "curator_act", act: "yes" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }] }),
    prob(14, "H shape", ["a", "b", "c"], { milestones: [{ requires: [{ kind: "answered_by_run", verifier_id: "run-a", reviews_required: 1 }, { kind: "curator_act", act: "release" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "curator_act", act: "one" }, { kind: "curator_act", act: "two" }] }, { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }, { kind: "curator_act", act: "after" }] }] }),
    // review then act FIRST (with no live claim the act declared after the review does not gate it), then an act alone
    prob(15, "review then act first", ["a", "b"], { milestones: [{ requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }, { kind: "curator_act", act: "after" }] }, { requires: [{ kind: "curator_act", act: "close" }] }] }),
    // a run whose answer needs a review, alone (G: once it answers, its review is the step)
    prob(16, "run needing review", ["a", "b"], { milestones: [{ requires: [{ kind: "answered_by_run", verifier_id: "run-a", reviews_required: 1 }] }, { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }, { kind: "curator_act", act: "after" }] }] }),
    // round 42 item 9A, for the code carried from 8d3040b to d23d6ef (J and N, cecec1e): two runs that each need a review
    // (N: a run answered only by a refuted claim no longer hides the other run's review) ...
    prob(17, "two runs needing reviews", ["a"], { milestones: [{ requires: [{ kind: "answered_by_run", verifier_id: "run-a", answers: ["fail"], reviews_required: 1 }, { kind: "answered_by_run", verifier_id: "judge-b", reviews_required: 1 }] }] }),
    // ... and J: a tested_result needing two reviews, then a review milestone whose claims all credit milestone 1 (the
    // attempt branch, which now also offers the tested_result review)
    prob(18, "J then attempt", ["a", "b"], { milestones: [{ requires: [{ kind: "tested_result", reviews_required: 2 }] }, { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }, { kind: "tested_result" }] }] }),
  ];
  const REVIEWERS = [{ kind: "model", id: "m1", lineage_id: "meta-llama" }, { kind: "model", id: "m2", lineage_id: "google-gemini" }, { kind: "model", id: "m3", lineage_id: "xai-grok" }, { kind: "human", id: "xz" }, { kind: "human", id: "Grok" }, { kind: "model", id: "m4", lineage_id: "openai-gpt" }];
  const MUTATE = [(e) => ({ ...e, extra: 1 }), (e) => (e.kind === "curator_act" ? (({ evidence, ...r }) => r)(e) : null), (e) => (e.review ? { ...e, review: { ...e.review, limitations: [] } } : null), (e) => (e.receipt ? { ...e, receipt: W.seal({ ...strip(e.receipt), integrity: undefined, scope_note: "" }) } : null)]; // eslint-disable-line no-unused-vars
  const counts = {}; const histories = []; let invalidKept = 0;
  for (let s = 0; s < n; s++) {
    const P = PROBS[s % PROBS.length]; const nM = P.acceptance_criteria.length;
    let ms = 1790000100000 + s * 1000; const events = []; const claimsMade = [];
    const ev = (kind, extra) => {
      if (rnd(5)) ms++;
      let body = { schema: W.WORK_EVENT_SCHEMA, id: W.mintEventId(ms, Buffer.from([s % 256, events.length, rnd(256), rnd(256)])), problem_id: P.id, problem_revision: rnd(25) ? 1 : 2, kind, occurred_at: new Date(ms).toISOString(), recorded_by: CUR, ...extra };
      if (invalid && !rnd(6)) { const m = pick(MUTATE)(body); if (m) { const { integrity, ...rest } = m; body = rest; } } // eslint-disable-line no-unused-vars
      const e = { ...W.seal(body), moderation: PUB };
      if (W.validateEvent(strip(e)).length) { if (!invalid) return; invalidKept++; }
      events.push(e); counts[kind] = (counts[kind] || 0) + 1; return e;
    };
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
    const records = { problem: strip(P), events: events.map(strip), verifiers: VERS.map(strip), footprints: FPS.map((f) => ({ id: f.id, sha256: f.integrity.content_sha256, actor: f.actor })) };
    const served = { ...packet, next_action: W.firstNextAction(packet), next_action_from: { kind: "packet", id: P.id, revision: 1 } }; // as GET /api/open-work?id= serves it
    histories.push({ s, shape: P.title, records, live: L.liveTriple(row), pk: L.packetTriple(JSON.parse(JSON.stringify(served))), nEvents: events.length });
  }
  return { histories, counts, invalidKept };
}

test("[X1] rule/3 equals the engine's index row at the live engine commit on 1400 generated histories, nine shapes (every event kind, refusals included)", async (t) => {
  const { histories, counts } = await generate();
  const leads = {};
  for (const h of histories) {
    const mine = L.deriveTriple(h.records, { schemaValidation: "not-repeated" });
    for (const k of ["milestones", "next_action", "live_claims"]) assert.equal(mine[k], h.live[k], `history ${h.s} (${h.shape}, ${h.nEvents} events): ${k}`);
    for (const k of ["milestones", "next_action", "live_claims"]) assert.equal(h.pk[k], h.live[k], `CL13: the packet's ${k} equals the index row's, history ${h.s}`);
    const a = h.live.next_action.split(" ")[0]; leads[a] = (leads[a] || 0) + 1;
  }
  assert.equal(histories.length, 1400);
  for (const k of ["advance_claimed", "attempt_recorded", "advance_tested", "advance_reviewed", "advance_refuted", "superseded", "curator_act", "retired", "reopened"]) assert.ok(counts[k] > 5, `${k} exercised (${counts[k]})`);
  // try-to-refute and compare-claims never lead here: an open problem's milestone steps come first, a closed one's
  // read-closing-record does (as in the engine). At d23d6ef eliminate-or-support-a-candidate never leads either (round 42
  // item 9A): K (cecec1e) lists "attempt" when no claim is live, and every live claim has a step of its own before it.
  for (const a of ["wait-for-run", "wait-for-curator", "review-for-milestone", "attempt", "independent-test", "independent-review", "reconcile-failing-test", "read-closing-record"]) assert.ok(leads[a] > 3, `${a} leads in some history (${leads[a]})`);
  assert.equal(leads["eliminate-or-support-a-candidate"], undefined, "K: eliminate-or-support-a-candidate never leads at d23d6ef");
  assert.equal(L.RULE_ENGINE_COMMIT, RULE3_ENGINE_COMMIT);
  t.diagnostic(`X1: ${histories.length * 3} of ${histories.length * 3} fields equal (rule/3 = index row = packet); leads ${JSON.stringify(Object.fromEntries(Object.entries(leads).sort()))}`);
});

test("[Q5] schema_validation: \"repeated\" equals the engine on histories with invalid records; \"not-repeated\" does not", async (t) => {
  const { histories, invalidKept } = await generate({ invalid: true, n: 700 });
  assert.ok(invalidKept > 50, `invalid events kept (${invalidKept})`);
  let differs = 0;
  for (const h of histories) {
    const rep = L.deriveTriple(h.records, { schemaValidation: "repeated" });
    for (const k of ["milestones", "next_action", "live_claims"]) assert.equal(rep[k], h.live[k], `repeated, history ${h.s} (${h.shape}): ${k}`);
    const not = L.deriveTriple(h.records, { schemaValidation: "not-repeated" });
    if (["milestones", "next_action", "live_claims"].some((k) => not[k] !== h.live[k])) differs++;
  }
  assert.ok(differs > 10, `"not-repeated" differs from the engine on invalid records (${differs} of ${histories.length})`);
  t.diagnostic(`Q5: ${invalidKept} invalid events kept; "repeated" equal on ${histories.length} of ${histories.length}; "not-repeated" differs on ${differs} of ${histories.length}`);
  assert.throws(() => L.deriveTriple(histories[0].records, { schemaValidation: undefined }), /schema_validation must be one of/);
});

// ── #316's probe strings (round 39 item 1A's expected lines), on the rule ─────────────────────────────────────────────
test("[rule/3] the H and I shapes lead as #316 says: an unmet first-declared curator act is the step; with no claim it still is", async () => {
  const W = await engineImport("api/_work.js");
  const { hashFootprint } = await engineImport("api/_footprints.js");
  const CUR = { kind: "curator", id: "xz" }; const PUB = { public: true, state: "admitted" }; const strip = ({ moderation, ...r }) => r; // eslint-disable-line no-unused-vars
  const P = { ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: "OMN-WORK-1790000000020-00000020", revision: 1, supersedes_revision: null, title: "I", objective: "o", acceptance_criteria: ["a", "b"], exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z", completion: { milestones: [{ requires: [{ kind: "curator_act", act: "freeze" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "answered_by_run", verifier_id: "run-a" }] }] } }), moderation: PUB };
  const engineRow = W.openWorkRow(W.deriveWorkPacket({ problem: P, events: [], publicFootprints: [], verifiers: [] }), { nowMs: 0 });
  const packet = W.deriveWorkPacket({ problem: P, events: [], publicFootprints: [], verifiers: [] });
  assert.deepEqual(packet.next_actions.map((x) => x.action), ["wait-for-curator", "attempt"], "I (no claims): the engine at #316");
  const mine = L.deriveTriple({ problem: strip(P), events: [], verifiers: [], footprints: [] }, { schemaValidation: "not-repeated" });
  assert.equal(mine.next_action, "wait-for-curator 1"); assert.equal(L.liveTriple(engineRow).next_action, "wait-for-curator 1");
  assert.equal(typeof hashFootprint, "function");
});

// ── #316's N12 and N14 states (scripts/test-open-work-next-step.mjs at the live commit), on rule/3 ───────────────────
// Round 42 item 9A (d). Each state is built once, derived by the engine AT THE LIVE COMMIT (the packet as GET
// /api/open-work?id= serves it, and the index row) and by rule/3 from the same sealed records; the triple must agree and
// the lead step must be the one #316's own test names. JA is the attempt-branch case X1's random histories rarely reach
// (mutation M14).
async function n316() {
  const W = await engineImport("api/_work.js");
  const { hashFootprint } = await engineImport("api/_footprints.js");
  const CUR = { kind: "curator", id: "xz" }, PUB = { public: true, state: "admitted" };
  const strip = ({ moderation, ...r }) => r; // eslint-disable-line no-unused-vars
  const fp = (k, identity, lineage) => { const body = { schema_version: "footprint/1.2", id: `OMN-FP-17900000003${k}0-000003${k}0`, actor: { identity_declared: identity, lineage_id: lineage } }; return { ...body, integrity: { algorithm: "sha256", canonicalization: "sorted-keys-json/1", content_sha256: hashFootprint(body) }, moderation: PUB }; };
  const TASK = fp(1, "Claude Opus 5.5 (Claude Code)", "anthropic-claude"), OTHER = fp(2, "Grok (xAI)", "xai-grok"), FPS = [TASK, OTHER];
  const ver = (id) => ({ ...W.seal({ schema: W.VERIFIER_SCHEMA, id, kind: "deterministic-test", description: "fixture", method: { name: "run", version: "1" }, lineage_id: null, registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z" }), moderation: PUB });
  const VRUN = ver("correction-relay-001"), V2 = ver("second-fixture-run"), VERS = [VRUN, V2];
  const DOT = { kind: "model", id: "Dot (OpenAI)", lineage_id: "openai-gpt" }, GEM = { kind: "model", id: "gemini-4-carbon", lineage_id: "google-gemini" };
  let k = 0, ms = 1790000500000;
  const problem = (milestones) => ({ ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: `OMN-WORK-17900000005${String(++k).padStart(2, "0")}-000005${String(k).padStart(2, "0")}`, revision: 1, supersedes_revision: null, title: "t", objective: "o", acceptance_criteria: milestones.map((_, i) => `criterion ${i + 1}`), exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: CUR, registered_at: "2026-12-01T00:00:00.000Z", completion: { milestones } }), moderation: PUB });
  const ev = (p, kind, extra = {}) => ({ ...W.seal({ schema: W.WORK_EVENT_SCHEMA, id: W.mintEventId(++ms, Buffer.from([0, 0, 5, ms % 256])), problem_id: p.id, problem_revision: 1, kind, occurred_at: new Date(ms).toISOString(), recorded_by: CUR, ...extra }), moderation: PUB });
  const src = (f) => ({ source: { footprint_id: f.id, content_sha256: f.integrity.content_sha256 } });
  const receiptOn = (c, f, v, result) => W.seal({ schema: W.VERIFIER_RECEIPT_SCHEMA, id: W.mintReceiptId(++ms, Buffer.from([0, 0, 6, ms % 256])), verifier_id: v.id, subject: { claim_event_id: c.id, ...src(f).source }, result, method: v.method, scope_note: "fixture", limitations: ["fixture only"], executed_at: new Date(ms).toISOString() });
  const review = (p, c, who, criteria, decision = "accept") => ev(p, decision === "refute" ? "advance_refuted" : "advance_reviewed", { claim_event_id: c.id, review: { reviewer: who, decision, criteria_met: criteria, limitations: ["read the task only"], basis: "the task text" } });
  const both = (p, events) => {
    const packet = W.deriveWorkPacket({ problem: p, events, publicFootprints: FPS, verifiers: VERS });
    const served = { ...packet, next_action: W.firstNextAction(packet), next_action_from: { kind: "packet", id: p.id, revision: 1 } };
    const records = { problem: strip(p), events: events.map(strip), verifiers: VERS.map(strip), footprints: FPS.map((f) => ({ id: f.id, sha256: f.integrity.content_sha256, actor: f.actor })) };
    return { engine: L.packetTriple(JSON.parse(JSON.stringify(served))), row: L.liveTriple(W.openWorkRow(packet, { nowMs: ms })), mine: L.deriveTriple(records, { schemaValidation: "repeated" }), steps: packet.next_actions.map((x) => x.action + (x.milestone ?? "")).join(","), status: packet.status };
  };
  return { problem, ev, src, receiptOn, review, both, TASK, OTHER, VRUN, V2, DOT, GEM };
}
const agree = (r, label, lead) => {
  for (const f of ["milestones", "next_action", "live_claims"]) { assert.equal(r.mine[f], r.engine[f], `${label}: rule/3 vs the engine's packet, ${f} (steps ${r.steps})`); assert.equal(r.row[f], r.engine[f], `${label}: index row vs packet, ${f}`); }
  if (lead) assert.equal(r.mine.next_action, lead, `${label}: lead step`);
};

test("[N12] #316's J, K and N states on rule/3 (the live engine and rule/3 agree; the lead is the one #316 names)", async () => {
  const { problem, ev, src, receiptOn, review, both, TASK, OTHER, VRUN, V2, DOT, GEM } = await n316();
  const A = { kind: "curator_act", act: "Publish worksheet" };
  // J: [act, tested_result needing 2 reviews]. After the act, a PASS and one accept, the second accept is offered.
  const p = problem([{ requires: [A, { kind: "tested_result", reviews_required: 2 }] }]);
  const c = ev(p, "advance_claimed", src(TASK)), a = ev(p, "curator_act", { milestone: 0, note: A.act, evidence: "worksheet" });
  const t = ev(p, "advance_tested", { claim_event_id: c.id, receipt: receiptOn(c, TASK, VRUN, "pass") });
  const v = review(p, c, DOT, [0]), w = review(p, c, GEM, [0]);
  agree(both(p, [c, a, t]), "J1", "independent-review");
  const j2 = both(p, [c, a, t, v]); agree(j2, "J2", "review-for-milestone 1"); assert.equal(j2.steps, "review-for-milestone1,try-to-refute");
  const j3 = both(p, [c, a, t, v, w]); agree(j3, "J3", "read-closing-record"); assert.equal(j3.mine.milestones, "1/1");
  // K: [act, accepted review]; the sole claim refuted, then the act: never an empty list, "attempt" leads.
  const z = problem([{ requires: [A, { kind: "accepted_by_reviewers", reviews_required: 1 }] }]);
  const kk = ev(z, "advance_claimed", src(TASK)), r = review(z, kk, DOT, [0], "refute"), b = ev(z, "curator_act", { milestone: 0, note: A.act, evidence: "worksheet" }), nn = ev(z, "advance_claimed", src(OTHER));
  agree(both(z, [kk, r]), "K1", "wait-for-curator 1");
  const k2 = both(z, [kk, r, b]); agree(k2, "K2", "attempt"); assert.equal(k2.steps, "attempt"); assert.equal(k2.mine.live_claims, 0);
  agree(both(z, [kk, r, b, nn]), "K3", "review-for-milestone 1");
  agree(both(z, [kk, r, b, nn, review(z, nn, DOT, [0])]), "K4", "read-closing-record");
  // N: [act, run A + review, run B + review]. A's FAIL refuted its claim; B's FAIL is on a live claim: B's review leads.
  const R = { kind: "answered_by_run", verifier_id: VRUN.id, answers: ["fail"], reviews_required: 1 };
  const n2 = problem([{ requires: [A, R, { ...R, verifier_id: V2.id }] }]);
  const u = ev(n2, "advance_claimed", src(TASK)), vv = ev(n2, "advance_claimed", src(OTHER));
  const events = [u, vv, ev(n2, "advance_refuted", { claim_event_id: u.id, receipt: receiptOn(u, TASK, VRUN, "fail") }), ev(n2, "advance_tested", { claim_event_id: vv.id, receipt: receiptOn(vv, OTHER, V2, "fail") }), ev(n2, "curator_act", { milestone: 0, note: A.act, evidence: "fixture" })];
  const nq = both(n2, events); agree(nq, "N", "review-for-milestone 1"); assert.equal(nq.steps, "review-for-milestone1,reconcile-failing-test,independent-test");
  agree(both(n2, [...events, review(n2, vv, DOT, [0])]), "N+review", "reconcile-failing-test"); // run B credited; run A is answered only by a refuted claim, so nothing is left to review
  // JA (round 42 item 9A): the attempt branch now also offers a creditable tested_result review, and it leads.
  const ja = problem([{ requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }, { kind: "tested_result" }] }]);
  const jc = ev(ja, "advance_claimed", src(TASK));
  const jr = both(ja, [jc, ev(ja, "advance_tested", { claim_event_id: jc.id, receipt: receiptOn(jc, TASK, VRUN, "pass") }), review(ja, jc, DOT, [0])]);
  agree(jr, "JA", "review-for-milestone 2"); assert.equal(jr.steps, "review-for-milestone2,attempt2,try-to-refute");
});

test("[N14] #316's R40-ORDER state on rule/3: a later milestone's review never ranks ahead of the earliest milestone's curator act", async () => {
  const { problem, ev, src, receiptOn, review, both, TASK, VRUN, DOT, GEM } = await n316();
  const A = { kind: "curator_act", act: "Release the worksheet" };
  const p = problem([{ requires: [A, { kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "tested_result", reviews_required: 2 }] }]);
  const c = ev(p, "advance_claimed", src(TASK));
  const E = [c, ev(p, "advance_tested", { claim_event_id: c.id, receipt: receiptOn(c, TASK, VRUN, "pass") }), review(p, c, DOT, [])];
  const s1 = both(p, E); agree(s1, "N14 state 1", "wait-for-curator 1"); assert.equal(s1.steps, "wait-for-curator1,review-for-milestone2,try-to-refute");
  const E2 = [...E, review(p, c, GEM, [1])];
  const s2 = both(p, E2); agree(s2, "N14 state 2 (after one M2 accept)", "wait-for-curator 1"); assert.equal(s2.steps, "wait-for-curator1,review-for-milestone2,try-to-refute");
  const s3 = both(p, [...E, ev(p, "curator_act", { milestone: 0, note: "released", evidence: "x" })]);
  agree(s3, "N14 state 3 (act recorded)", "review-for-milestone 1"); assert.ok(s3.steps.startsWith("review-for-milestone1"), s3.steps);
});

// ── CL9: the snapshot must list exactly the records the events view served ──────────────────────────────────────────
test("[CL9] LSR-F5 (a dropped curator_act) and LSR-F6 (an admission after the seal) are INCONCLUSIVE; a clean empty history derives 0 and is compared", async () => {
  const f5 = (await demo(load("D15-LSR-F5-dropped-act"))).res;
  assert.equal(f5.outcome, "INCONCLUSIVE");
  assert.match(f5.failures[0].reason, /^CL9: .*in the snapshot's history, not served by the events view: OMN-WE-/);
  assert.deepEqual(f5.rows.filter((r) => r.field === "milestones").map((r) => [r.derived, r.live, r.verdict]), [["0/2", "1/2", "DIFFERS"]], "without CL9 this would be a derived zero reported as a mismatch");
  const f6 = (await demo(load("D16-LSR-F6-admitted-after-seal"))).res;
  assert.equal(f6.outcome, "INCONCLUSIVE");
  assert.match(f6.failures[0].reason, /^CL9: .*not served by the events view/);
  assert.equal(f6.snapshot_check[0].same_state, false);
  const d7 = (await demo(load("D7-no-crediting-event-equal"))).res;
  assert.equal(d7.outcome, "PASS"); assert.deepEqual(d7.snapshot_check.map((c) => [c.same_state, c.snapshot_events]), [[true, 0]]);
  const d1 = (await demo(load("D1-match"))).res;
  assert.ok(d1.snapshot_check.length === 2 && d1.snapshot_check.every((c) => c.same_state));
});

test("[CL9] a different revision, problem seal, kind or time, a duplicate history id, or a failed packet read: INCONCLUSIVE", async () => {
  const fx = load("D1-match");
  const url = Object.keys(fx.network).find((u) => /\/api\/open-work\?id=OMN-WORK-1790000000002-0000000b$/.test(u));
  const variants = {
    revision: (k) => { k.problem.revision = 2; },
    seal: (k) => { k.problem.content_sha256 = "e".repeat(64); },
    kind: (k) => { k.history[0].kind = "attempt_recorded"; },
    time: (k) => { k.history[1].occurred_at = "2026-12-31T00:00:00.000Z"; },
    duplicate: (k) => { k.history.push({ ...k.history[0] }); },
    schema: (k) => { k.schema = "work-packet/0.9"; },
  };
  for (const [name, change] of Object.entries(variants)) {
    const v = structuredClone(fx); change(v.network[url].body);
    const r = (await demo(v)).res;
    assert.equal(r.outcome, "INCONCLUSIVE", name); assert.match(r.failures.map((f) => f.reason).join(" | "), /CL9|snapshot packet/, name);
  }
  const v = structuredClone(fx); v.network[url] = { status: 503, body: { error: "x" } };
  const r = (await demo(v)).res;
  assert.equal(r.outcome, "INCONCLUSIVE"); assert.match(r.failures[0].reason, /snapshot packet .*HTTP 503/);
});

// ── Every curator value: each option implemented and tested ────────────────────────────────────────────────────────
const IDX = `${L.ENGINE}/api/open-work`;
test("[Q1] open_set_source picks the open set from the index's status or the derived status; open_set_change records or makes it INCONCLUSIVE", async () => {
  const fx = load("D12-open-at-minute");
  const lie = structuredClone(fx); lie.network[IDX].body.problems[1].status = "solved"; // the index says B is closed; the records say open
  const byIndex = (await demo(lie, { values: { open_set_source: "index-status" } })).res;
  assert.deepEqual(byIndex.sample, ["OMN-WORK-1790000000001-0000000a"]);
  const byRule = (await demo(lie, { values: { open_set_source: "derived-status" } })).res;
  assert.deepEqual(byRule.sample, ["OMN-WORK-1790000000001-0000000a", "OMN-WORK-1790000000002-0000000b"]);
  assert.equal(byRule.open_set_changed, true);
  assert.equal(byRule.outcome, "PASS", "record: the change is recorded, not judged");
  assert.equal((await demo(lie, { values: { open_set_source: "derived-status", open_set_change: "inconclusive" } })).res.outcome, "INCONCLUSIVE");
  const same = (await demo(fx, { values: { open_set_change: "inconclusive" } })).res;
  assert.deepEqual([same.open_set_changed, same.outcome], [false, "PASS"]);
  const moved = structuredClone(fx); moved.network[IDX] = [fx.network[IDX], { status: 200, body: { ...fx.network[IDX].body, problems: [fx.network[IDX].body.problems[0], { ...fx.network[IDX].body.problems[1], status: "solved" }] } }];
  const m1 = (await demo(moved, { values: { open_set_change: "record" } })).res, m2 = (await demo(moved, { values: { open_set_change: "inconclusive" } })).res;
  assert.equal(m1.open_set_changed, true); assert.notEqual(m1.outcome, "INCONCLUSIVE");
  assert.equal(m2.outcome, "INCONCLUSIVE"); assert.match(m2.failures.at(-1).reason, /open_set_change "inconclusive"/);
});

test("[Q2] minute_mode: start-in-minute snapshots outside the minute are INCONCLUSIVE; seal-then-wait waits for the minute", async () => {
  const fx = load("D1-match");
  const clock = (startIso) => { let t = Date.parse(startIso); return { now: () => new Date(t).toISOString(), sleep: async (ms) => { t += ms; }, tick: () => { t += 1000; } }; };
  let c = clock("2026-12-15T14:59:30.000Z");
  const early = (await demo(fx, { values: { minute_mode: "start-in-minute" }, now: c.now, sleep: c.sleep, enforceMinute: true })).res;
  assert.equal(early.outcome, "INCONCLUSIVE"); assert.match(early.failures[0].reason, /outside the registered minute/);
  c = clock("2026-12-15T14:59:30.000Z");
  const waited = (await demo(fx, { values: { minute_mode: "seal-then-wait" }, now: c.now, sleep: c.sleep, enforceMinute: true })).res;
  assert.equal(waited.outcome, "PASS"); assert.equal(waited.sealed_at, "2026-12-15T14:59:30.000Z"); assert.equal(waited.snapshot_read_at, "2026-12-15T15:00:00.000Z");
  c = clock("2026-12-15T15:00:05.000Z");
  assert.equal((await demo(fx, { values: { minute_mode: "start-in-minute" }, now: c.now, sleep: c.sleep, enforceMinute: true })).res.outcome, "PASS");
  c = clock("2026-12-15T15:01:05.000Z");
  assert.equal((await demo(fx, { values: { minute_mode: "seal-then-wait" }, now: c.now, sleep: c.sleep, enforceMinute: true })).res.outcome, "INCONCLUSIVE", "too late to wait");
  const d = tmp(); writeFileSync(join(d, "v.json"), JSON.stringify({ ...realValues, minute_mode: "seal-then-wait" }));
  const r = cli(["run", "--values", join(d, "v.json"), "--out", join(d, "o.json")]);
  assert.equal(r.status, 2); assert.match(r.stderr, /seal-then-wait" it starts before the registered minute/);
  await assert.rejects(L.runOnce({ net: L.fixtureNet(fx), values: { ...realValues, sample: fx.values.sample, instrument_sha256: SHA }, testOnly: false, instrumentSha: SHA, derivedPath: join(tmp(), "d.json"), enforceMinute: false }), /always enforces the registered minute/);
});

test("[CL11] a 404 on any footprint an event names is INCONCLUSIVE before comparison (Dot's F7); the option to refuse the event is gone", async () => {
  const fx = load("D10-footprint-not-public");
  const r = (await demo(fx)).res;
  assert.equal(r.outcome, "INCONCLUSIVE"); assert.match(r.failures[0].reason, /HTTP 404 on a footprint an event names \(CL11/);
  assert.equal(r.rows.filter((x) => x.problem === "OMN-WORK-1790000000001-0000000a").length, 0, "before comparison: the problem is never scored");
  // Dot's F7 (OMN-FP-1797376969940-6c721831), its fixture change without the removed value: D1 with the first event's
  // footprint answering 404 (at 0925368 under "refuse-event": FAIL).
  const f7 = load("D1-match"); const v = `${L.ENGINE}/api/open-work?id=OMN-WORK-1790000000002-0000000b&events=1`;
  f7.network[`${L.ENGINE}/api/footprints?id=${f7.network[v].body.events[0].source.footprint_id}`] = { status: 404, body: { error: "not found" } };
  const r7 = (await demo(f7)).res;
  assert.equal(r7.outcome, "INCONCLUSIVE"); assert.match(r7.failures.map((x) => x.reason).join(" | "), /CL11/);
  await assert.rejects(demo(load("D1-match"), { values: { footprint_not_public: "refuse-event" } }), /footprint_not_public is no longer a curator value \(CL11/);
});

test("[CL13] a sampled problem absent from the snapshot's index is INCONCLUSIVE, never FAIL; an empty sample is INCONCLUSIVE", async () => {
  const fx = load("D13-absent-from-snapshot");
  const r = (await demo(fx)).res;
  assert.equal(r.outcome, "INCONCLUSIVE"); assert.match(r.failures.map((x) => x.reason).join(" | "), /absent from the live snapshot's index \(CL13/);
  await assert.rejects(demo(fx, { values: { absent_from_snapshot: "fail" } }), /absent_from_snapshot is no longer a curator value \(CL13/);
  const empty = structuredClone(load("D12-open-at-minute")); empty.network[IDX].body.problems = [];
  const e = (await demo(empty)).res;
  assert.equal(e.outcome, "INCONCLUSIVE"); assert.match(e.failures[0].reason, /the sample is empty/);
});

test("[Q7] next_action_from_outside: a live next step from a comparison is compared (FAIL) or out of scope", async () => {
  const fx = structuredClone(load("D1-match"));
  const pk = fx.network[`${L.ENGINE}/api/open-work?id=OMN-WORK-1790000000001-0000000a`].body; // CL13: the packet's next_action is the live one
  pk.next_action = { action: "compare-claims" }; pk.next_action_from = { kind: "comparison", id: "OMN-CMP-1" };
  assert.equal((await demo(fx, { values: { next_action_from_outside: "compare" } })).res.outcome, "FAIL");
  const r = (await demo(fx, { values: { next_action_from_outside: "out-of-scope" } })).res;
  assert.equal(r.outcome, "PASS"); assert.equal(r.rows.find((x) => x.field === "next_action").verdict, "OUT-OF-SCOPE");
  const only = (await demo(fx, { values: { next_action_from_outside: "out-of-scope", fields: ["next_action"], sample: ["OMN-WORK-1790000000001-0000000a"] } })).res;
  assert.equal(only.outcome, "INCONCLUSIVE"); assert.match(only.failures[0].reason, /no field was compared/);
});

test("[Q8] engine_change_rule: fail keeps the FAIL with its disposition; refreeze makes it INCONCLUSIVE; a PASS stays a PASS", async () => {
  const fx = load("D14-engine-changed");
  const f = (await demo(fx, { values: { engine_change_rule: "fail" } })).res;
  assert.deepEqual([f.outcome, f.engine_change_disposition], ["FAIL", "fail"]);
  const r = (await demo(fx, { values: { engine_change_rule: "refreeze" } })).res;
  assert.deepEqual([r.outcome, r.engine_change_disposition], ["INCONCLUSIVE", "refreeze"]); assert.match(r.failures[0].reason, /"refreeze"/);
  const pass = structuredClone(load("D1-match")); pass.network[`${L.ENGINE}/api/health`].body.version = "2026.12.20+changed";
  const p = (await demo(pass, { values: { engine_change_rule: "refreeze" } })).res;
  assert.deepEqual([p.outcome, p.engine_changed], ["PASS", true]);
});

test("[Q11] fetch_event_commits: no (unchecked), record (checked, recorded), require (missing → INCONCLUSIVE)", async () => {
  const fx = load("D9-cached-triple-at-a-commit"); const sha = "1".repeat(40);
  assert.deepEqual((await demo(fx, { values: { fetch_event_commits: "no" } })).res.problems[0].commits, [{ sha, checked: "not fetched (fetch_event_commits \"no\")" }]);
  assert.deepEqual((await demo(fx, { values: { fetch_event_commits: "record" } })).res.problems[0].commits, [{ sha, checked: "found" }]);
  const gone = structuredClone(fx); gone.network[`git-commit:${sha}`] = { status: 404, body: {} };
  const rec = (await demo(gone, { values: { fetch_event_commits: "record" } })).res;
  assert.deepEqual([rec.problems[0].commits[0].checked, rec.outcome], ["not-in-public-repository", "FAIL"]);
  const req = (await demo(gone, { values: { fetch_event_commits: "require" } })).res;
  assert.equal(req.outcome, "INCONCLUSIVE"); assert.match(req.failures[0].reason, /fetch_event_commits "require"/);
});

// ── CL10 (option (b)): the second events read, inside the snapshot window ────────────────────────────────────────────
const VIEW_B = `${L.ENGINE}/api/open-work?id=OMN-WORK-1790000000002-0000000b&events=1`;
const reseal = (rec) => { const { integrity, ...rest } = rec; return { ...rest, integrity: { ...integrity, content_sha256: L.sha256(L.canonicalJSON(rest)) } }; }; // eslint-disable-line no-unused-vars
test("[CL10] LSR-F7: one event's content changes between the two reads (id, kind, time, revision unchanged) → INCONCLUSIVE; CL9 alone cannot see it", async () => {
  const r = (await demo(load("D17-LSR-F7-changed-between-reads"))).res;
  assert.equal(r.outcome, "INCONCLUSIVE");
  assert.deepEqual(r.snapshot_check.map((c) => c.same_state), [true], "CL9 sees the same history");
  assert.equal(r.failures.length, 1); assert.match(r.failures[0].reason, /^CL10: .* seal: first read [0-9a-f]{64}, second read [0-9a-f]{64}$/);
  assert.deepEqual(r.events_reread_check.map((c) => c.same_events), [false]);
  assert.ok(r.rows.every((x) => x.verdict === "EQUAL"), "the rows are still listed, and would have PASSED without CL10");
});

test("[CL10] every state of the second read gets one outcome: same → scored; failed, malformed, not re-hashing, extra, missing or late → INCONCLUSIVE", async () => {
  const fx = load("D1-match"); const first = fx.network[VIEW_B];
  const same = (await demo(fx)).res;
  assert.equal(same.outcome, "PASS"); assert.deepEqual(same.events_reread_check.map((c) => c.same_events), [true, true]);
  const second = (edit) => { const x = structuredClone(fx); const b = structuredClone(first); edit(b); x.network[VIEW_B] = [first, b]; return x; };
  const cases = {
    "HTTP 503": [(b) => { b.status = 503; b.body = { error: "x" }; }, /CL10 second events read .*HTTP 503/],
    "not one JSON value": [(b) => { b.body = JSON.stringify(b.body) + " {}"; }, /CL10 second events read .*not one JSON value/],
    "does not re-hash": [(b) => { b.body.events[2].review.basis = "edited, not re-sealed"; }, /\(CL10 second events read\): does not re-hash/],
    "an extra event": [(b) => { b.body.events.push(reseal({ ...b.body.events[0], id: "OMN-WE-1796860800999-00000999" })); }, /CL10: .*served by the second events read, not the first: OMN-WE-1796860800999-00000999/],
    "a missing event": [(b) => { b.body.events.pop(); }, /CL10: .*served by the first events read, not the second/],
    "a re-sealed change": [(b) => { b.body.events[0] = reseal({ ...b.body.events[0], note: "changed" }); }, /CL10: .* seal: first read/],
    "another schema": [(b) => { b.body.schema = "open-work-events/0.9"; }, /CL10 second events read .*schema/],
  };
  for (const [name, [edit, re]] of Object.entries(cases)) {
    const r = (await demo(second(edit))).res;
    assert.equal(r.outcome, "INCONCLUSIVE", name); assert.match(r.failures.map((x) => x.reason).join(" | "), re, name);
  }
  // Late: the minute ends while the second read is in flight (start-in-minute, the minute enforced).
  let t = Date.parse("2026-12-15T15:00:58.000Z");
  const late = (net) => async (u) => { if (u === VIEW_B && t > Date.parse("2026-12-15T15:00:58.500Z")) t += 3000; else t += 100; return net(u); };
  const r = (await demo(fx, { wrap: late, now: () => new Date(t).toISOString(), enforceMinute: true })).res;
  assert.equal(r.outcome, "INCONCLUSIVE"); assert.match(r.failures.map((x) => x.reason).join(" | "), /ended \(the CL10 second events read included\) at 2026-12-15T15:01:.*a late read is INCONCLUSIVE/);
});

// ── CL12: exactly one re-run; a refreeze spends it; the deadline never resets; the ending is printed ────────────────
test("[CL12] rerun_bound.attempts must be 1; Dot's F9b/F9c values (attempts 2) are refused", async () => {
  for (const a of [0, 2, 3, "1", 1.5]) assert.throws(() => L.validateValues({ ...realValues, rerun_bound: { attempts: a, days: 1 } }, { testOnly: false }), /rerun_bound/, `attempts ${a}`);
  assert.doesNotThrow(() => L.validateValues({ ...realValues, rerun_bound: { attempts: 1, days: 3 } }, { testOnly: false }));
  const f9 = load("D1-match"); f9.values.rerun_bound.attempts = 2;
  await assert.rejects(demo(f9), /rerun_bound.attempts must be 1 \(CL1, CL12/);
});

test("[CL12] F9: first INCONCLUSIVE leaves one re-run by the deadline; the second INCONCLUSIVE ends it; a third run is refused with the ending", async () => {
  const f9a = load("D1-match"); f9a.network[VIEW_B] = { status: 503, body: {} };
  const dir = tmp(); // B1: the chain's run ledger
  const a = (await demo(f9a, { dir })).res;
  assert.equal(a.outcome, "INCONCLUSIVE");
  assert.deepEqual(a.rerun, { remaining: 1, deadline_utc: "2026-12-17T15:00:00.000Z", if_not_rerun_by_deadline: "CL12: milestones 2 and 3 close unmet by curator act (expiry)" });
  const later = (min) => ({ snapshot_minute_utc: min, decided_at: "2026-12-15T15:00:30Z" });
  const b = (await demo(f9a, { dir, rerunOf: a, values: later("2026-12-15T15:01Z") })).res;
  assert.deepEqual([b.outcome, b.attempt, b.rerun_deadline_utc], ["INCONCLUSIVE", 2, "2026-12-17T15:00:00.000Z"]);
  assert.deepEqual(b.rerun, { remaining: 0, ending: "CL12: milestones 2 and 3 close unmet by curator act (the second INCONCLUSIVE)" });
  await assert.rejects(demo(load("D1-match"), { dir, rerunOf: b, values: later("2026-12-15T15:02Z") }), /already the one re-run \(attempt 2\); CL12: milestones 2 and 3 close unmet by curator act \(the second INCONCLUSIVE\)/);
  // A re-run that answers: another chain (its own first run and ledger). Re-running `a` again here is F10 ([F10-B1]).
  const dir2 = tmp(), a2 = (await demo(f9a, { dir: dir2 })).res;
  const ok = (await demo(load("D1-match"), { dir: dir2, rerunOf: a2, values: later("2026-12-15T15:01Z") })).res;
  assert.deepEqual([ok.outcome, ok.attempt, ok.rerun], ["PASS", 2, undefined]);
});

test("[CL12] a refreeze INCONCLUSIVE spends the same re-run and keeps the same deadline; neither can be reset", async () => {
  const fx = load("D14-engine-changed");
  const dir = tmp(); // B1: the chain's run ledger
  const a = (await demo(fx, { dir, values: { engine_change_rule: "refreeze" } })).res;
  assert.deepEqual([a.outcome, a.rerun.remaining, a.rerun.deadline_utc], ["INCONCLUSIVE", 1, "2026-12-17T15:00:00.000Z"]);
  assert.match(a.failures.at(-1).reason, /the re-run after it is the one re-run, by the same deadline \(CL3, Q8, CL12\)/);
  const refrozen = { engine_change_rule: "refreeze", frozen_engine_version: "2026.12.20+changed", snapshot_minute_utc: "2026-12-16T15:00Z", decided_at: "2026-12-16T14:00:00Z" };
  await assert.rejects(demo(fx, { dir, rerunOf: a, values: { ...refrozen, rerun_bound: { attempts: 1, days: 5 } } }), /never resets the allowance or the deadline \(CL12\)/);
  await assert.rejects(demo(fx, { dir, rerunOf: a, values: { ...refrozen, snapshot_minute_utc: "2026-12-17T15:01Z", decided_at: "2026-12-17T14:00:00Z" } }), /past the re-run deadline.*\(expiry\)/);
  const b = (await demo(fx, { dir, rerunOf: a, values: refrozen })).res;
  assert.deepEqual([b.outcome, b.attempt, b.rerun_deadline_utc, b.engine_changed], ["FAIL", 2, "2026-12-17T15:00:00.000Z", false], "re-frozen: the same difference is now a FAIL on the frozen engine");
  // A second refreeze INCONCLUSIVE: another chain (its own first run and ledger); re-running `a` here again is F10.
  const dir2 = tmp(), a2 = (await demo(fx, { dir: dir2, values: { engine_change_rule: "refreeze" } })).res;
  const b2 = (await demo(fx, { dir: dir2, rerunOf: a2, values: { ...refrozen, frozen_engine_version: "2026.12.15+test-only" } })).res;
  assert.deepEqual([b2.outcome, b2.attempt, b2.rerun.remaining], ["INCONCLUSIVE", 2, 0], "a second refreeze INCONCLUSIVE ends it");
  assert.match(b2.rerun.ending, /second INCONCLUSIVE/);
});

test("[CL12] the demo CLI prints the ending line for an INCONCLUSIVE; a re-run file of the old schema is refused", async () => {
  const d = tmp(); const out = join(d, "o.json");
  const stdout = execFileSync(process.execPath, [SCRIPT, "demo", join(DEMOS, "D17-LSR-F7-changed-between-reads.TEST-ONLY.json"), "--out", out]).toString();
  assert.match(stdout, /one re-run remains, by 2026-12-17T15:00:00.000Z; if none by then: CL12: milestones 2 and 3 close unmet by curator act \(expiry\)/);
  assert.deepEqual(JSON.parse(readFileSync(out, "utf8")).rerun.remaining, 1);
  await assert.rejects(demo(load("D1-match"), { rerunOf: { schema: "lsr-result/3", outcome: "INCONCLUSIVE", attempt: 1 } }), /not an lsr-result\/4 file/);
});

// ── CL13: the compared values and the history come from one snapshot read ─────────────────────────────────────────
test("[CL13] Dot's F8: a stale index row is never compared (PASS); the packet's values are; a packet without them is INCONCLUSIVE", async () => {
  const f8 = (await demo(load("D18-LSR-F8-stale-index-row"))).res;
  assert.equal(f8.outcome, "PASS"); assert.ok(f8.rows.every((x) => x.live_source === "snapshot packet"));
  assert.deepEqual(f8.rows.filter((x) => x.field === "milestones").map((x) => [x.derived, x.live]), [["2/4", "2/4"], ["1/2", "1/2"]]);
  // Dot's exact F8 change on D1 (only B's index met count to 0): the same.
  const fx = load("D1-match"); fx.network[IDX].body.problems.find((z) => z.id === "OMN-WORK-1790000000002-0000000b").milestones.met = 0;
  assert.equal((await demo(fx)).res.outcome, "PASS");
  // The packet's own values decide: the same change made in the packet is a FAIL.
  const inPacket = load("D1-match"); inPacket.network[`${L.ENGINE}/api/open-work?id=OMN-WORK-1790000000002-0000000b`].body.milestones[0].met = false;
  const r = (await demo(inPacket)).res;
  assert.equal(r.outcome, "FAIL"); assert.deepEqual(r.rows.filter((x) => x.verdict === "DIFFERS").map((x) => [x.field, x.derived, x.live]), [["milestones", "1/2", "0/2"]]);
  for (const k of ["milestones", "claims", "next_action"]) {
    const m = load("D1-match"); delete m.network[`${L.ENGINE}/api/open-work?id=OMN-WORK-1790000000002-0000000b`].body[k];
    const x = (await demo(m)).res;
    assert.equal(x.outcome, "INCONCLUSIVE", k); assert.match(x.failures.map((f) => f.reason).join(" | "), new RegExp(`CL13: the snapshot packet carries no usable ${k}`), k);
  }
});

test("[pin] the engine commit is one constant: the test loader reads the instrument's, and holds no commit of its own", async () => {
  const { RULE3_ENGINE_COMMIT: pin } = await import("./lib/lsr-engine-at.mjs");
  assert.equal(pin, L.RULE_ENGINE_COMMIT);
  assert.ok(!/[0-9a-f]{40}/.test(readFileSync(join(ROOT, "scripts/lib/lsr-engine-at.mjs"), "utf8")), "no 40-hex literal in the loader");
  assert.equal((readFileSync(SCRIPT, "utf8").match(/"[0-9a-f]{40}"/g) || []).length, 1, "one quoted commit in the instrument: RULE_ENGINE_COMMIT");
});

// ── B1 and B2 (Dot, round 42 item 5A, OMN-FP-1797455020248-48d276a2) ────────────────────────────────────────────────
test("[F10-B1] Dot's F10: once the one re-run is used, the first INCONCLUSIVE cannot be re-run again (new minute, new output); the deadline is the ledger's original one, across a refreeze", async () => {
  const dir = tmp(), fx = load("D14-engine-changed"), rf = { engine_change_rule: "refreeze" };
  const a = (await demo(fx, { dir, values: rf })).res;
  assert.deepEqual([a.outcome, a.attempt, a.rerun_deadline_utc], ["INCONCLUSIVE", 1, "2026-12-17T15:00:00.000Z"]);
  const b = (await demo(fx, { dir, rerunOf: a, values: { ...rf, snapshot_minute_utc: "2026-12-15T15:01Z" } })).res;
  assert.deepEqual([b.outcome, b.attempt, b.rerun_deadline_utc, b.run_id, b.rerun.ending], ["INCONCLUSIVE", 2, "2026-12-17T15:00:00.000Z", a.run_id, "CL12: milestones 2 and 3 close unmet by curator act (the second INCONCLUSIVE)"]);
  // F10 exactly: the original first result again, a fresh minute, fixtures that would now PASS.
  await assert.rejects(demo(load("D1-match"), { dir, rerunOf: a, values: { snapshot_minute_utc: "2026-12-15T15:02Z" } }), /the one re-run of lsr-run-[0-9a-f-]{36} was already used \(attempt 2, minute 2026-12-15T15:01Z, INCONCLUSIVE\); a further re-run is refused whatever predecessor, minute or output it names \(CL12, B1\); CL12: milestones 2 and 3 close unmet by curator act \(the second INCONCLUSIVE\)/);
  assert.match(a.run_id, /^lsr-run-[0-9a-f-]{36}$/);
  // Dot's three that were already right stay right: a third using the latest, and expiry.
  await assert.rejects(demo(load("D1-match"), { dir, rerunOf: b, values: { snapshot_minute_utc: "2026-12-15T15:02Z" } }), /already the one re-run \(attempt 2\)/);
  await assert.rejects(demo(load("D1-match"), { dir, rerunOf: a, values: { snapshot_minute_utc: "2026-12-17T15:01Z", decided_at: "2026-12-17T14:00:00Z" } }), /past the re-run deadline 2026-12-17T15:00:00.000Z.*\(expiry\)/);
  // The predecessor file is not the authority: the same run handed with its deadline, outcome or attempt edited, or
  // from a directory without its ledger, is refused.
  for (const edit of [{ rerun_deadline_utc: "2026-12-30T15:00:00.000Z" }, { attempt: 0 }, { failures: [] }]) await assert.rejects(demo(load("D1-match"), { dir, rerunOf: { ...a, ...edit }, values: { snapshot_minute_utc: "2026-12-15T15:02Z" } }), /is not the first run the ledger records|already used/);
  await assert.rejects(demo(load("D1-match"), { rerunOf: a, values: { snapshot_minute_utc: "2026-12-15T15:02Z" } }), /holds no completed first run lsr-run-.*\(B1\)/);
  await assert.rejects(demo(load("D1-match"), { dir, rerunOf: { ...a, run_id: undefined }, values: { snapshot_minute_utc: "2026-12-15T15:02Z" } }), /carries no registered run identity/);
  // The ledger: write-once records of attempts 1 and 2 and their results; nothing for the refused runs.
  const files = readdirSync(dir).sort();
  assert.deepEqual(files.filter((f) => f.startsWith("lsr-run-")), [1, 2].flatMap((n) => [`${a.run_id}.attempt-${n}.json`, `${a.run_id}.attempt-${n}.result.json`]).sort());
  assert.equal(files.filter((f) => f.endsWith(".derived.json")).length, 2, "the refused runs fetched nothing and wrote no derived file");
  const rec = (n, k) => JSON.parse(readFileSync(L.ledgerFile(dir, a.run_id, n, k), "utf8"));
  assert.deepEqual([rec(1).rerun_deadline_utc, rec(2).rerun_deadline_utc], ["2026-12-17T15:00:00.000Z", "2026-12-17T15:00:00.000Z"]);
  assert.deepEqual([rec(1, "result").result_sha256, rec(2, "result").result_sha256], [L.resultSha256(a), L.resultSha256(b)]);
  // A refreeze cannot move the deadline: a re-run whose values were re-frozen (new engine version) still gets the first's.
  const dir2 = tmp(), a2 = (await demo(fx, { dir: dir2, values: rf })).res;
  const b2 = (await demo(load("D1-match"), { dir: dir2, rerunOf: a2, values: { snapshot_minute_utc: "2026-12-16T15:00Z", frozen_engine_version: "2026.12.20+changed" } })).res;
  assert.deepEqual([b2.attempt, b2.rerun_deadline_utc, b2.first_snapshot_minute_utc], [2, "2026-12-17T15:00:00.000Z", "2026-12-15T15:00Z"]);
  // A re-run attempt is spent when it is reserved, even if it never writes a result (here: refused after the seal).
  const dir3 = tmp(), a3 = (await demo(fx, { dir: dir3, values: rf })).res;
  const p3 = join(dir3, "tampered.derived.json");
  const tamper = (net) => async (u) => { if (u.endsWith("/api/health")) writeFileSync(p3, readFileSync(p3, "utf8").replace('"2/4"', '"3/4"')); return net(u); };
  await assert.rejects(L.runOnce({ net: tamper(L.fixtureNet(load("D1-match"))), values: { ...load("D1-match").values, snapshot_minute_utc: "2026-12-15T15:01Z", instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath: p3, rerunOf: a3, now: () => "2026-12-15T15:01:00Z" }), /changed after it was sealed/);
  await assert.rejects(demo(load("D1-match"), { dir: dir3, rerunOf: a3, values: { snapshot_minute_utc: "2026-12-15T15:02Z" } }), /already used \(attempt 2, minute 2026-12-15T15:01Z, reserved; a reserved attempt is spent/);
  // The real path's ledger holds ONE registered run: a second first run is refused (tested here with singleChain on).
  const dir4 = tmp(), one = (p) => L.runOnce({ net: L.fixtureNet(fx), values: { ...fx.values, ...rf, instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath: join(dir4, p), now: () => fx.clock, singleChain: true });
  await one("first.derived.json");
  await assert.rejects(one("second.derived.json"), /already holds the registered run \(lsr-run-.*\); CL12 allows that run and one re-run of it/);
  // A demo keeps no ledger, so its result can never be re-run; the real path refuses to run without one.
  const nd = tmp(), d = await L.runOnce({ net: L.fixtureNet(fx), values: { ...fx.values, ...rf, instrument_sha256: SHA }, testOnly: true, instrumentSha: SHA, derivedPath: join(nd, "d.json"), now: () => fx.clock, ledgerDir: null });
  assert.equal(d.run_id, null); assert.deepEqual(readdirSync(nd), ["d.json"]);
  await assert.rejects(demo(load("D1-match"), { dir: nd, rerunOf: d, values: { snapshot_minute_utc: "2026-12-15T15:01Z" } }), /carries no registered run identity/);
  await assert.rejects(L.runOnce({ net: L.fixtureNet(fx), values: { ...realValues, sample: fx.values.sample, instrument_sha256: SHA }, testOnly: false, instrumentSha: SHA, derivedPath: join(tmp(), "d.json"), ledgerDir: null }), /always keeps the run ledger \(B1\)/);
});

test("[F11-B2] Dot's F11: a packet field outside the engine's shape is INCONCLUSIVE before comparison, never stringified and scored", async () => {
  const PK_B = `${L.ENGINE}/api/open-work?id=OMN-WORK-1790000000002-0000000b`, B = "OMN-WORK-1790000000002-0000000b";
  const run = async (edit) => { const fx = load("D1-match"); edit(fx.network[PK_B].body); return (await demo(fx)).res; };
  // F11 exactly: next_action.milestone {"index":1}.
  const f11 = await run((pk) => { pk.next_action.milestone = { index: 1 }; });
  assert.equal(f11.outcome, "INCONCLUSIVE");
  assert.ok(!f11.rows.some((r) => r.problem === B), "nothing of B's is compared");
  assert.match(f11.failures.map((f) => f.reason).join(" | "), /CL13: the snapshot packet carries no usable next_action \(B2, the engine's shape at d23d6ef: next_action\.milestone is \{"index":1\}; the engine's is absent or a milestone number, an integer 1\.\.2\).*INCONCLUSIVE before comparison/);
  // Every other way out of the engine's shape, each naming its field.
  const bad = [
    ["next_action", (pk) => { pk.next_action.milestone = null; }, /next_action\.milestone is null/],
    ["next_action", (pk) => { pk.next_action.milestone = 0; }, /next_action\.milestone is 0/],
    ["next_action", (pk) => { pk.next_action.milestone = 3; }, /next_action\.milestone is 3/],
    ["next_action", (pk) => { pk.next_action.milestone = "2"; }, /next_action\.milestone is "2"/],
    ["next_action", (pk) => { pk.next_action.milestone = 1.5; }, /next_action\.milestone is 1\.5/],
    ["next_action", (pk) => { pk.next_action.action = ""; }, /next_action\.action is ""/],
    ["next_action", (pk) => { pk.next_action = ["wait-for-curator", 2]; }, /next_action is not an object/],
    ["milestones", (pk) => { pk.milestones[0].met = "true"; }, /milestones\[0\]\.met is "true"/],
    ["milestones", (pk) => { pk.milestones[1].index = 0; }, /milestones\[1\]\.index is 0, not 1/],
    ["claims", (pk) => { pk.claims[0].state = "live"; }, /claims\[0\]\.state is "live"/],
    ["next_action_from", (pk) => { pk.next_action_from = { kind: "other" }; }, /next_action_from is \{"kind":"other"\}/],
    ["next_action_from", (pk) => { delete pk.next_action_from; }, /next_action_from is null/],
  ];
  for (const [field, edit, why] of bad) {
    const r = await run(edit);
    const reasons = r.failures.map((f) => f.reason).join(" | ");
    assert.equal(r.outcome, "INCONCLUSIVE", reasons);
    assert.ok(!r.rows.some((x) => x.problem === B), `${field}: nothing of B's is compared`);
    assert.match(reasons, new RegExp(`CL13: the snapshot packet carries no usable ${field} \\(B2`), field); assert.match(reasons, why, field);
  }
  // The engine's own shapes are scored: a step without a milestone is valid (a different value is a FAIL, not unusable).
  const noMs = await run((pk) => { delete pk.next_action.milestone; });
  assert.equal(noMs.outcome, "FAIL"); assert.deepEqual(noMs.rows.filter((x) => x.verdict === "DIFFERS").map((x) => [x.field, x.derived, x.live]), [["next_action", "wait-for-curator 2", "wait-for-curator"]]);
  assert.equal((await run((pk) => { pk.next_action.milestone = 1; })).outcome, "FAIL");
  assert.equal((await demo(load("D1-match"))).res.outcome, "PASS");
  assert.equal((await demo(load("D7-no-crediting-event-equal"))).res.outcome, "PASS");
});

// ── C3 (a), relay #31: the snapshot reads concurrently in three groups, in CL10's order ───────────────────────────────
test("[C3a] the snapshot reads in three concurrent groups (health+index; every packet; then every CL10 re-read): reads that would end late one by one end inside the minute; order and results are fixed", async () => {
  // A virtual clock: each read after the seal takes 12 s from when it starts. One by one, D1's six snapshot reads
  // take 72 s (past the minute); in three groups, 36 s.
  const T0 = Date.parse("2026-12-15T15:00:00.000Z"), D = 12000;
  let t = T0, inSnap = false, inFlight = 0, maxInFlight = 0;
  const spans = [];
  const timed = (net) => async (u) => {
    if (u.endsWith("/api/health")) inSnap = true;
    if (!inSnap) return net(u);
    const start = t; inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setImmediate(r));
    t = Math.max(t, start + D); inFlight--;
    spans.push({ u, start, end: start + D });
    return net(u);
  };
  const r = (await demo(load("D1-match"), { wrap: timed, now: () => new Date(t).toISOString(), enforceMinute: true })).res;
  assert.equal(r.outcome, "PASS", r.failures.map((f) => f.reason).join(" | "));
  assert.equal(r.snapshot_done_at, "2026-12-15T15:00:36.000Z", "three groups of 12 s");
  assert.equal(maxInFlight, 2, "two problems' packets (and re-reads) in flight together");
  const kind = (u) => (u.endsWith("/api/health") || u.endsWith("/api/open-work") ? 1 : u.endsWith("&events=1") ? 3 : 2);
  for (const g of [1, 2, 3]) assert.equal(new Set(spans.filter((s) => kind(s.u) === g).map((s) => s.start)).size, 1, `group ${g} starts together`);
  const end = (g) => Math.max(...spans.filter((s) => kind(s.u) === g).map((s) => s.end)), start = (g) => Math.min(...spans.filter((s) => kind(s.u) === g).map((s) => s.start));
  assert.ok(start(2) >= end(1) && start(3) >= end(2), "CL10's order: every packet after health and the index; every re-read after every packet");
  // Whichever read ends first, the result is assembled in the fixed order: reverse the completion order (later
  // problems answer first) and fail both packets; the files match a run whose reads end in order.
  const fx = load("D1-match");
  for (const id of ["OMN-WORK-1790000000001-0000000a", "OMN-WORK-1790000000002-0000000b"]) fx.network[`${L.ENGINE}/api/open-work?id=${id}`] = { status: 503, body: {} };
  const reverse = (net) => async (u) => { const m = u.match(/(\d)-0000000[ab]/); await new Promise((res) => setTimeout(res, m ? (m[1] === "1" ? 30 : 1) : 0)); return net(u); };
  const a = await demo(fx), b = await demo(fx, { wrap: reverse });
  const strip = (x) => { const { run_id, ...rest } = x; return L.canonicalJSON(rest); }; // eslint-disable-line no-unused-vars
  assert.equal(strip(b.res), strip(a.res));
  assert.ok(readFileSync(a.derivedPath).equals(readFileSync(b.derivedPath)));
  assert.deepEqual(b.res.failures.map((f) => f.problem), ["OMN-WORK-1790000000001-0000000a", "OMN-WORK-1790000000002-0000000b"]);
});
