// Tests for scripts/lsr-001.mjs (live-state rebuild, milestone-1 instrument, TEST-ONLY draft). Hermetic: fake network
// only. Run: node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-001.mjs
// (the loader is needed only by LSR-E1/E2, which import the engine's own code to cross-check).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  runOnce, fixtureNet, strictParse, canonicalJSON, footprintHash, sealedHash, instrumentSha256, validateValues,
  Refusal, VALUE_KEYS, ENGINE, sha256,
} from "./lsr-001.mjs";

const DEMOS = "research/open-work/live-state-rebuild/demos";
const P = "OMN-WORK-1797000000001-aaaaaaa1";
const FP2 = "OMN-FP-1797000000200-0000aaa2";
const load = (name) => JSON.parse(readFileSync(`${DEMOS}/${name}.TEST-ONLY.json`, "utf8"));
const SHA = instrumentSha256();
const run = (fx, over = {}) => runOnce({ net: fixtureNet(fx), values: { ...fx.values, instrument_sha256: SHA, ...over }, testOnly: true, instrumentSha: SHA });
const url = { fp2: `${ENGINE}/api/footprints?id=${FP2}`, brief: `${ENGINE}/api/open-work?id=${P}&format=brief`, events: `${ENGINE}/api/open-work?id=${P}&format=events`, index: `${ENGINE}/api/open-work` };
const clone = (x) => JSON.parse(JSON.stringify(x));

// ── The three demonstration cases the draft names, plus CL2 as worded ────────────────────────────────────────────────
for (const [name, expected] of [["D1-match", "PASS"], ["D2-mismatch", "FAIL"], ["D3-incomplete", "INCONCLUSIVE"], ["D4-footprints-only", "FAIL"]]) {
  test(`LSR-${name}: ${expected}`, async () => {
    const fx = load(name);
    assert.equal(fx.expected, expected);
    assert.equal((await run(fx)).outcome, expected);
  });
}
test("LSR-D2 rows: the differing field and both values are listed", async () => {
  const r = await run(load("D2-mismatch"));
  assert.deepEqual(r.rows.filter((x) => x.verdict === "DIFFERS").map((x) => [x.field, x.derived, x.live]), [["live_claims", 1, 2]]);
});
test("LSR-D4 rows: every field UNDERIVABLE with its reason; with underivable_counts_as INCONCLUSIVE the outcome follows", async () => {
  const fx = load("D4-footprints-only");
  const r = await run(fx);
  assert.ok(r.rows.every((x) => x.derived === "UNDERIVABLE" && /no binding, credit or curator-act field/.test(x.reason)));
  assert.equal((await run(fx, { underivable_counts_as: "INCONCLUSIVE" })).outcome, "INCONCLUSIVE");
});

// ── Byte identity: two CLI runs of each case write the same bytes ───────────────────────────────────────────────────
test("LSR-B1: two runs of every demo are byte-identical", () => {
  const dir = mkdtempSync(join(tmpdir(), "lsr-"));
  for (const c of ["D1-match", "D2-mismatch", "D3-incomplete", "D4-footprints-only"]) {
    const h = [1, 2].map((n) => { const out = join(dir, `${c}.${n}.json`); execFileSync("node", ["scripts/lsr-001.mjs", "demo", `${DEMOS}/${c}.TEST-ONLY.json`, "--out", out]); return sha256(readFileSync(out)); });
    assert.equal(h[0], h[1], c);
  }
});

// ── V2 / CL2: the brief's computed fields are never read ─────────────────────────────────────────────────────────────
test("LSR-V2: changing every computed field of the brief changes nothing", async () => {
  const fx = load("D1-match");
  const a = await run(fx);
  const b = JSON.parse(fx.network[url.brief].body ? JSON.stringify(fx.network[url.brief].body) : "{}");
  b.milestones = []; b.next_action = { action: "attempt" }; b.next_actions = [{ action: "x" }]; b.claims = []; b.checklist = ["x"]; b.state = { status: "solved" };
  const fx2 = clone(fx); fx2.network[url.brief].body = b;
  assert.equal(canonicalJSON(await run(fx2)), canonicalJSON(a));
});

// ── Hashes ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test("LSR-H1: a served footprint whose text was changed is refused", async () => {
  const fx = clone(load("D1-match"));
  fx.network[url.fp2].body.footprint.content.answer += " (edited)";
  await assert.rejects(run(fx), (e) => e instanceof Refusal && /re-hash/.test(e.message));
});
test("LSR-H2: the brief listing a different sha256 for a source is refused", async () => {
  const fx = clone(load("D1-match"));
  fx.network[url.brief].body.sources[1].content_sha256 = "f".repeat(64);
  await assert.rejects(run(fx), (e) => e instanceof Refusal && /brief's listing/.test(e.message));
});
test("LSR-H3: the projection's own keys (href, position, moderation, integrity.verified) do not enter the hash", () => {
  const fp = load("D1-match").network[url.fp2].body.footprint;
  assert.equal(footprintHash({ ...fp, position: { stance: "support" }, href: "/elsewhere" }), fp.integrity.content_sha256);
});
test("LSR-H4: a tampered sealed event, or a sealed problem that is not the registered one, is refused", async () => {
  const fx = clone(load("D1-match"));
  fx.network[url.events].body.events[1].review.decision = "refute";
  await assert.rejects(run(fx), (e) => e instanceof Refusal && /does not re-hash/.test(e.message));
  const fx2 = clone(load("D1-match"));
  fx2.network[url.events].body.problem.title = "another";
  await assert.rejects(run(fx2), (e) => e instanceof Refusal && /registered content_sha256/.test(e.message));
});

// ── V8: malformed and duplicate-key input ────────────────────────────────────────────────────────────────────────────
test("LSR-V8a: a duplicate key in any fetched body is refused", async () => {
  const fx = clone(load("D1-match"));
  fx.network[url.index].body = '{"problems":[],"problems":[]}';
  await assert.rejects(run(fx), (e) => e instanceof Refusal && /duplicate key/.test(e.message));
});
test("LSR-V8b: a fetched body that is not JSON is INCONCLUSIVE (the draft: data the script cannot parse)", async () => {
  const fx = clone(load("D1-match"));
  fx.network[url.fp2].body = "<html>gateway</html>";
  const r = await run(fx);
  assert.equal(r.outcome, "INCONCLUSIVE");
  assert.match(r.reason, /not JSON/);
});
test("LSR-V8c: strictParse refuses a duplicate key deep inside a values file", () => {
  assert.throws(() => strictParse('{"a":{"b":1,"b":2}}', "values"), /duplicate key "b" at \/a/);
});

// ── V7, V4, V1, V5 ───────────────────────────────────────────────────────────────────────────────────────────────────
test("LSR-V7: every curator value is required; each one left null is refused by name", () => {
  const base = { ...load("D1-match").values, instrument_sha256: SHA };
  for (const k of Object.keys(VALUE_KEYS)) assert.throws(() => validateValues({ ...base, [k]: null }, { testOnly: true }), new RegExp(`${k} is a curator value`));
});
test("LSR-V7b: the committed values file has every value null and the real path refuses it", () => {
  const v = strictParse(readFileSync("research/open-work/live-state-rebuild/values.json", "utf8"), "values.json");
  for (const k of Object.keys(VALUE_KEYS)) assert.equal(v[k], null, k);
  assert.throws(() => validateValues(v, { testOnly: false }), /curator value with no default/);
});
test("LSR-V4: TEST-ONLY values are refused on the real path; real values are refused in a demo; the CLI refuses a TEST-ONLY values file", () => {
  const v = { ...load("D1-match").values, instrument_sha256: SHA };
  assert.throws(() => validateValues(v, { testOnly: false }), /refused on the real path/);
  const { test_only, ...real } = v; void test_only;
  assert.throws(() => validateValues(real, { testOnly: true }), /demo runs only on values marked test_only/);
  let err = "";
  try { execFileSync("node", ["scripts/lsr-001.mjs", "run", "--values", `${DEMOS}/D1-match.TEST-ONLY.json`, "--out", "/tmp/x"], { stdio: "pipe" }); } catch (e) { err = String(e.stderr); assert.equal(e.status, 2); }
  assert.match(err, /TEST-ONLY values file is refused/);
});
test("LSR-V1: a run with an instrument whose sha256 is not the frozen one is refused", async () => {
  const fx = load("D1-match");
  await assert.rejects(runOnce({ net: fixtureNet(fx), values: { ...fx.values, instrument_sha256: "1".repeat(64) }, testOnly: true, instrumentSha: SHA }), /not the frozen one/);
});
test("LSR-V5: values decided after the snapshot minute are refused", () => {
  const v = { ...load("D1-match").values, instrument_sha256: SHA, decided_at: "2026-12-15T12:00:30Z" };
  assert.throws(() => validateValues(v, { testOnly: true }), /before the snapshot minute/);
});

// ── V6: each cell's verdict beside the values it maps from ──────────────────────────────────────────────────────────
test("LSR-V6: every row names problem, field, derived, live and verdict", async () => {
  const r = await run(load("D2-mismatch"));
  assert.equal(r.rows.length, 3);
  for (const x of r.rows) for (const k of ["problem", "field", "derived", "live", "verdict"]) assert.ok(k in x, k);
  assert.equal(r.rows.find((x) => x.field === "next_action").live_from, "packet");
});

// ── Cross-check against the engine's own projection (the rule is the instrument's; the engine must agree on D1) ────
test("LSR-E1: on D1's events the engine's deriveWorkPacket gives the same triple as instrument-rule/1", async () => {
  const { deriveWorkPacket, openWorkRow } = await import("../api/_work.js");
  const fx = load("D1-match");
  const raw = fx.network[url.events].body;
  const fps = Object.entries(fx.network).filter(([u]) => u.includes("/api/footprints?id=")).map(([, r]) => r.body.footprint);
  const row = openWorkRow(deriveWorkPacket({ problem: { ...raw.problem, moderation: { public: true } }, events: raw.events.map((e) => ({ ...e, moderation: { public: true } })), publicFootprints: fps }));
  const engine = { milestones: `${row.milestones.met}/${row.milestones.total}`, next_action: `${row.next_action.action} ${row.next_action.milestone}`, live_claims: row.live_claims };
  const mine = Object.fromEntries((await run(fx)).rows.map((x) => [x.field, x.derived]));
  assert.deepEqual(mine, engine);
});
test("LSR-E2: rule H1 equals the engine's hashFootprint on a stored body", async () => {
  const { hashFootprint } = await import("../api/_footprints.js");
  const fp = load("D1-match").network[url.fp2].body.footprint;
  const { moderation, integrity, href, ...stored } = fp; void moderation; void integrity; void href;
  assert.equal(footprintHash(fp), hashFootprint(stored));
  assert.equal(sealedHash({ a: 1, integrity: { x: 1 } }), sha256('{"a":1}'));
});
test("LSR-R1: an accept from the claim author's own family credits nothing (rule/1 and the engine agree)", async () => {
  const { deriveWorkPacket, openWorkRow } = await import("../api/_work.js");
  const fx = clone(load("D1-match"));
  const raw = fx.network[url.events].body;
  const e2 = raw.events[1];
  delete e2.integrity;
  e2.review.reviewer = { id: "Another Gemini", kind: "model", lineage_id: "google-gemini" };
  e2.integrity = { canonicalization: "sorted-keys-json/1", content_sha256: sealedHash(e2) };
  const mine = Object.fromEntries((await run(fx)).rows.map((x) => [x.field, x.derived]));
  const fps = Object.entries(fx.network).filter(([u]) => u.includes("/api/footprints?id=")).map(([, r]) => r.body.footprint);
  const row = openWorkRow(deriveWorkPacket({ problem: { ...raw.problem, moderation: { public: true } }, events: raw.events.map((e) => ({ ...e, moderation: { public: true } })), publicFootprints: fps }));
  assert.equal(mine.milestones, "0/2");
  assert.equal(mine.milestones, `${row.milestones.met}/${row.milestones.total}`);
  assert.equal(mine.next_action, `${row.next_action.action} ${row.next_action.milestone}`);
});
test("LSR-C1: a named commit the repository lacks is recorded, not fatal; a refused commit check (e.g. HTTP 403 rate limit) is INCONCLUSIVE", async () => {
  const fx = clone(load("D1-match"));
  const key = Object.keys(fx.network).find((u) => u.startsWith("https://api.github.com/"));
  fx.network[key] = { status: 404, body: {} };
  const r = await run(fx);
  assert.equal(r.outcome, "PASS");
  assert.deepEqual(r.problems[0].commits.map((c) => c.checked), ["not-in-public-repository"]);
  fx.network[key] = { status: 403, body: { message: "API rate limit exceeded" } };
  const r2 = await run(fx);
  assert.equal(r2.outcome, "INCONCLUSIVE");
  assert.match(r2.reason, /HTTP 403/);
});
