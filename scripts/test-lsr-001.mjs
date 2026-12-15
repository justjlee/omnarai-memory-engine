// Live-state rebuild instrument (scripts/lsr-001.mjs, instrument-rule/3), TEST-ONLY. Round 38 and 39 item 9A, Claude chat.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-001.mjs
//
// The loader is needed only by [X1], which imports the engine AT #316's COMMIT (scripts/lib/lsr-engine-at.mjs) to
// cross-check rule/3. The instrument itself imports nothing from api/ ([CL7c]).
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
  assert.equal(CASES.length, 16);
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
  assert.ok(log.slice(health).every((u) => u.endsWith("/api/health") || u.endsWith("/api/open-work") || /\/api\/open-work\?id=OMN-WORK-\d{13}-[0-9a-f]{8}$/.test(u)), "after the snapshot starts: health, the index and the packets only (CL9), no events view or footprint");
  assert.ok(log.slice(health).some((u) => /\/api\/open-work\?id=/.test(u)), "the snapshot packets are read after the seal (CL9)");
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

const realValues = { schema: "lsr-values/3", sample: ["OMN-WORK-1790000000001-0000000a"], fields: ["milestones"], snapshot_minute_utc: "2020-01-01T00:00Z", decided_at: "2019-12-31T00:00:00Z", engine_change_rule: "fail", frozen_engine_version: "x", rerun_bound: { attempts: 1, days: 1 }, fetch_event_commits: "no", open_set_source: "index-status", open_set_change: "record", minute_mode: "start-in-minute", footprint_not_public: "refuse-event", absent_from_snapshot: "inconclusive", schema_validation: "not-repeated", next_action_from_outside: "compare", instrument_sha256: "0".repeat(64) };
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
  assert.equal(v.schema, "lsr-values/3");
  for (const k of Object.keys(L.VALUE_KEYS)) {
    assert.equal(v[k], null, `${k} is null`);
    assert.throws(() => L.validateValues({ ...realValues, [k]: null }, { testOnly: false }), new RegExp(`${k} is a curator value with no default`));
  }
  assert.deepEqual(Object.keys(v).filter((k) => !["schema", "note"].includes(k)).sort(), Object.keys(L.VALUE_KEYS).sort());
  for (const gone of ["event_source", "underivable_counts_as", "commit_policy"]) assert.throws(() => L.validateValues({ ...realValues, [gone]: "x" }, { testOnly: false }), /unknown field/);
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

// ── [X1] rule/3 against the engine's own projection at #316's commit, on generated records ─────────────────────────
// Seven problem shapes: legacy (no completion), mixed, run then act, act then review, an H shape (a run, an act and a
// review in one milestone, two acts in one milestone, a review then an act), review-then-act first, and a run whose
// answer needs a review (G). With invalid: true, some events are sealed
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
    histories.push({ s, shape: P.title, records, live: L.liveTriple(row), nEvents: events.length });
  }
  return { histories, counts, invalidKept };
}

test("[X1] rule/3 equals the engine's index row at #316's commit on 1400 generated histories, seven shapes (every event kind, refusals included)", async (t) => {
  const { histories, counts } = await generate();
  const leads = {};
  for (const h of histories) {
    const mine = L.deriveTriple(h.records, { schemaValidation: "not-repeated" });
    for (const k of ["milestones", "next_action", "live_claims"]) assert.equal(mine[k], h.live[k], `history ${h.s} (${h.shape}, ${h.nEvents} events): ${k}`);
    const a = h.live.next_action.split(" ")[0]; leads[a] = (leads[a] || 0) + 1;
  }
  assert.equal(histories.length, 1400);
  for (const k of ["advance_claimed", "attempt_recorded", "advance_tested", "advance_reviewed", "advance_refuted", "superseded", "curator_act", "retired", "reopened"]) assert.ok(counts[k] > 5, `${k} exercised (${counts[k]})`);
  // try-to-refute and compare-claims never lead here: an open problem's milestone steps come first, a closed one's
  // read-closing-record does (as in the engine).
  for (const a of ["wait-for-run", "wait-for-curator", "review-for-milestone", "attempt", "independent-test", "independent-review", "reconcile-failing-test", "eliminate-or-support-a-candidate", "read-closing-record"]) assert.ok(leads[a] > 3, `${a} leads in some history (${leads[a]})`);
  assert.equal(L.RULE_ENGINE_COMMIT, RULE3_ENGINE_COMMIT);
  t.diagnostic(`X1: ${histories.length * 3} of ${histories.length * 3} fields equal; leads ${JSON.stringify(Object.fromEntries(Object.entries(leads).sort()))}`);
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

test("[Q3] footprint_not_public: refuse-event (as the engine) or INCONCLUSIVE", async () => {
  const fx = load("D10-footprint-not-public");
  assert.equal((await demo(fx, { values: { footprint_not_public: "refuse-event" } })).res.outcome, "PASS");
  const r = (await demo(fx, { values: { footprint_not_public: "inconclusive" } })).res;
  assert.equal(r.outcome, "INCONCLUSIVE"); assert.match(r.failures[0].reason, /HTTP 404 \(footprint_not_public "inconclusive"/);
});

test("[Q4] absent_from_snapshot: INCONCLUSIVE, or FAIL with every field listed against \"absent\"", async () => {
  const fx = load("D13-absent-from-snapshot");
  assert.equal((await demo(fx, { values: { absent_from_snapshot: "inconclusive" } })).res.outcome, "INCONCLUSIVE");
  const r = (await demo(fx, { values: { absent_from_snapshot: "fail" } })).res;
  assert.equal(r.outcome, "FAIL"); assert.deepEqual(r.rows.filter((x) => x.live === "absent").map((x) => x.field), ["milestones", "next_action", "live_claims"]);
  const empty = structuredClone(load("D12-open-at-minute")); empty.network[IDX].body.problems = [];
  const e = (await demo(empty)).res;
  assert.equal(e.outcome, "INCONCLUSIVE"); assert.match(e.failures[0].reason, /the sample is empty/);
});

test("[Q7] next_action_from_outside: a live next step from a comparison is compared (FAIL) or out of scope", async () => {
  const fx = structuredClone(load("D1-match"));
  const row = fx.network[IDX].body.problems[0]; row.next_action = { action: "compare-claims" }; row.next_action_from = { kind: "comparison", id: "OMN-CMP-1" };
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
