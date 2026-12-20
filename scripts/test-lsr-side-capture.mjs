// The live-state run's side capture (scripts/lsr-side-capture.mjs), TEST-ONLY. No network: every read is a fake fetch.
//
//   node --test scripts/test-lsr-side-capture.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, existsSync, readdirSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as S from "./lsr-side-capture.mjs";

const SCRIPT = fileURLToPath(new URL("./lsr-side-capture.mjs", import.meta.url));
const tmp = () => mkdtempSync(join(tmpdir(), "lsr-sidecap-"));
const hex = (b) => createHash("sha256").update(b).digest("hex");
const A = "OMN-WORK-1797192734790-4b2e9753", B = "OMN-WORK-1797452729705-7310c516";
const F1 = "OMN-FP-1797188900720-ac77fb26", F2 = "OMN-FP-1797191668886-9f01ecd8", F3 = "OMN-FP-1797196655445-981320d5";
const E = S.ENGINE;

// A result shaped like lsr-result/4 (only the fields the capture reads matter), and its derived file. As the instrument
// does, the result pins the derived file's bytes in derived_sha256; `pin` overrides it (undefined = leave it out).
const DERIVED_TEXT = JSON.stringify({ schema: "lsr-derived/3", sample: [A, B], problems: [{ id: A, footprints: [{ id: F1, sha256: "b".repeat(64) }] }, { id: B, footprints: [{ id: F2, sha256: "c".repeat(64) }] }] }) + "\n";
function writeResult(dir, { derived = true, name = "result-attempt-1.json", ...o } = {}) {
  const pin = "pin" in o ? o.pin : (derived ? hex(DERIVED_TEXT) : undefined);
  const result = { schema: "lsr-result/4", run_id: "lsr-run-00000000-0000-4000-8000-000000000000", attempt: 1, instrument_sha256: "a".repeat(64), outcome: "PASS", test_only: true, snapshot_done_at: "2026-12-23T15:00:31.000Z", sample: [A, B], ...(pin !== undefined ? { derived_sha256: pin } : {}), problems: [{ id: A, footprints: [{ id: F1, sha256: "b".repeat(64) }] }, { id: B, footprints: [] }] };
  const file = join(dir, name);
  writeFileSync(file, JSON.stringify(result) + "\n");
  if (derived) writeFileSync(`${file}.derived.json`, DERIVED_TEXT);
  return file;
}
// Bodies with bytes a re-serialisation would change (spacing, key order, a unicode escape, no trailing newline).
const BODY = {
  health: '{"version":"2026.12.16+71277d3" ,"ok":true}',
  index: `{"problems":[{"id":"${A}","status":"open"},{"id":"${B}","status":"open"}],"z":"\\u00e9"}\n`,
  [`packet ${A}`]: `{"schema":"work-packet/1.0","problem":{"id":"${A}"}}`,
  [`events ${A}`]: `{"schema":"open-work-events/1.0","events":[{"id":"e1","source":{"footprint_id":"${F1}"}},{"id":"e2","source":{"footprint_id":"${F3}"}},{"id":"e3","source":{"footprint_id":"../etc"}}]}`,
  [`packet ${B}`]: `{"schema":"work-packet/1.0","problem":{"id":"${B}"}}`,
  [`events ${B}`]: '{"schema":"open-work-events/1.0","events":[]}',
};
const route = (url) => {
  const u = new URL(url);
  if (u.pathname === "/api/health") return "health";
  if (u.pathname === "/api/open-work" && !u.search) return "index";
  if (u.pathname === "/api/open-work") return `${u.searchParams.get("events") ? "events" : "packet"} ${u.searchParams.get("id")}`;
  if (u.pathname === "/api/footprints") return `footprint ${u.searchParams.get("id")}`;
  return null;
};
// The fake network: a real Response per URL. `fail` maps a route to a status or to "throw".
function fakeFetch({ fail = {}, calls = [] } = {}) {
  return async (url, init) => {
    calls.push({ url, init });
    const r = route(url);
    if (fail[r] === "throw") throw new TypeError("fetch failed");
    const body = BODY[r] ?? `{"footprint":{"id":"${r?.split(" ")[1]}"}}`;
    return new Response(body, { status: fail[r] ?? 200, headers: { "content-type": "application/json; charset=utf-8", age: "12", "x-vercel-cache": "MISS", etag: `"${hex(body).slice(0, 16)}"`, date: "Wed, 23 Dec 2026 15:01:10 GMT" } });
  };
}
const clock = () => { let t = Date.parse("2026-12-23T15:01:10.000Z"); return () => new Date((t += 250)).toISOString(); };

test("[M] manifest shape: label, result pins, run_id, times, every read in a fixed order with its headers", async () => {
  const dir = tmp(), res = writeResult(dir), out = join(dir, "side-capture");
  const calls = [];
  const m = await S.capture({ resultPath: res, outDir: out, fetchImpl: fakeFetch({ calls }), now: clock() });
  assert.equal(m.schema, "lsr-side-capture/1");
  assert.equal(m.label, "SIDE CAPTURE taken after the instrument exited; NOT the instrument's own bytes (curator decision, relay #34, 18 Dec 2026)");
  assert.equal(m.result_sha256, hex(readFileSync(res)));
  assert.equal(m.derived_sha256, hex(readFileSync(`${res}.derived.json`)));
  assert.equal(m.run_id, "lsr-run-00000000-0000-4000-8000-000000000000");
  assert.equal(m.instrument_sha256, "a".repeat(64));
  assert.equal(m.started_at, "2026-12-23T15:01:10.250Z");
  assert.ok(m.finished_at > m.started_at);
  assert.equal(m.seconds_after_instrument_snapshot, 39.3);
  assert.deepEqual(m.sample, [A, B]);
  // Footprints: F1 (result + events), F2 (derived only), F3 (events only); "../etc" is never fetched.
  assert.deepEqual(m.footprints.fetched, [F1, F2, F3].sort());
  assert.deepEqual(m.footprints.from_captured_events, [F1, F3].sort());
  assert.ok(m.notes.some((x) => x.includes("../etc")));
  assert.deepEqual(m.reads.map((r) => r.url), [
    `${E}/api/health?t=${Math.floor(Date.parse(m.started_at) / 1000)}`, `${E}/api/open-work`,
    `${E}/api/open-work?id=${A}`, `${E}/api/open-work?id=${A}&events=1`, `${E}/api/open-work?id=${B}`, `${E}/api/open-work?id=${B}&events=1`,
    ...[F1, F2, F3].sort().map((f) => `${E}/api/footprints?id=${f}`),
  ]);
  assert.deepEqual(m.counts, { reads: 9, ok: 9, failed: 0 });
  for (const r of m.reads) {
    assert.deepEqual(Object.keys(r.headers), ["age", "x-vercel-cache", "content-type", "etag", "date"]);
    assert.equal(r.headers["x-vercel-cache"], "MISS");
    assert.equal(r.status, 200);
    assert.match(r.fetched_at, /^2026-12-23T15:01:\d\d\.\d{3}Z$/);
  }
  // Only GETs, only to the engine, each with x-omnarai-self: 1, one at a time (the order above is the call order).
  assert.equal(calls.length, 9);
  for (const c of calls) { assert.equal(c.init.method, "GET"); assert.equal(c.init.headers["x-omnarai-self"], "1"); assert.ok(c.url.startsWith(`${E}/api/`)); }
});

test("[B] every body is written byte for byte; sha256 and bytes in the manifest are the file's", async () => {
  const dir = tmp(), res = writeResult(dir), out = join(dir, "cap");
  const m = await S.capture({ resultPath: res, outDir: out, fetchImpl: fakeFetch(), now: clock() });
  for (const r of m.reads) {
    const bytes = readFileSync(join(out, r.file));
    assert.equal(bytes.length, r.bytes);
    assert.equal(hex(bytes), r.sha256);
    const key = route(r.url);
    if (BODY[key]) assert.equal(bytes.toString("utf8"), BODY[key], `${key} verbatim`);
  }
  // Nothing else in the directory, nothing written beside it.
  assert.deepEqual(readdirSync(out).sort(), [...m.reads.map((r) => r.file), "manifest.json"].sort());
  assert.deepEqual(readdirSync(dir).sort(), ["cap", "result-attempt-1.json", "result-attempt-1.json.derived.json"]);
});

test("[R] refusals: an existing output dir, a missing or unparsable result, a non-result, a bad id; nothing written", async () => {
  const dir = tmp(), res = writeResult(dir);
  const existing = join(dir, "already"); mkdirSync(existing);
  const calls = [];
  const f = fakeFetch({ calls });
  await assert.rejects(S.capture({ resultPath: res, outDir: existing, fetchImpl: f }), (e) => e instanceof S.Refusal && /already exists/.test(e.message));
  assert.deepEqual(readdirSync(existing), []);
  await assert.rejects(S.capture({ resultPath: join(dir, "nope.json"), outDir: join(dir, "o1"), fetchImpl: f }), (e) => e instanceof S.Refusal && /does not exist/.test(e.message));
  const junk = join(dir, "junk.json"); writeFileSync(junk, "{not json");
  await assert.rejects(S.capture({ resultPath: junk, outDir: join(dir, "o2"), fetchImpl: f }), (e) => e instanceof S.Refusal && /not one JSON value/.test(e.message));
  const other = join(dir, "other.json"); writeFileSync(other, JSON.stringify({ schema: "something-else", sample: [A] }));
  await assert.rejects(S.capture({ resultPath: other, outDir: join(dir, "o3"), fetchImpl: f }), (e) => e instanceof S.Refusal && /not an lsr-result/.test(e.message));
  const bad = join(dir, "bad.json"); writeFileSync(bad, JSON.stringify({ schema: "lsr-result/4", sample: ["OMN-WORK-1&x=1"] }));
  await assert.rejects(S.capture({ resultPath: bad, outDir: join(dir, "o4"), fetchImpl: f }), (e) => e instanceof S.Refusal && /not an OMN-WORK id/.test(e.message));
  const empty = join(dir, "empty.json"); writeFileSync(empty, JSON.stringify({ schema: "lsr-result/4", sample: [] }));
  await assert.rejects(S.capture({ resultPath: empty, outDir: join(dir, "o5"), fetchImpl: f }), (e) => e instanceof S.Refusal && /names no sampled problem/.test(e.message));
  await assert.rejects(S.capture({ resultPath: res, outDir: join(dir, "missing-parent", "o6"), fetchImpl: f }), (e) => e instanceof S.Refusal && /parent/.test(e.message));
  await assert.rejects(S.capture({ resultPath: res, outDir: join(dir, "o7"), fetchImpl: f, base: "https://example.com" }), (e) => e instanceof S.Refusal && /reads only/.test(e.message));
  for (const o of ["o1", "o2", "o3", "o4", "o5", "o7"]) assert.equal(existsSync(join(dir, o)), false, `${o} not created`);
  assert.equal(calls.length, 0, "a refusal reads nothing");
});

test("[P] KA-1 (Kimi, round 47): a derived file that does not match the result's derived_sha256 is refused before anything is created or read", async () => {
  // K3 as Kimi probed it: real derived bytes, the result's pin 64 zeroes. Then a missing pin, and pins that are not
  // 64 lower-case hex. Each is refused (exit 2 from the CLI), with no output directory and zero reads.
  const cases = [
    ["k3-zero-pin", "0".repeat(64), new RegExp(`\\(sha256 ${hex(DERIVED_TEXT)}\\) does not match the result's derived_sha256 0{64}`)],
    ["missing-pin", undefined, /derived_sha256 is missing or not 64 lower-case hex/],
    ["upper-case-pin", hex(DERIVED_TEXT).toUpperCase(), /derived_sha256 is missing or not 64 lower-case hex/],
    ["short-pin", hex(DERIVED_TEXT).slice(0, 63), /derived_sha256 is missing or not 64 lower-case hex/],
    ["number-pin", 0, /derived_sha256 is missing or not 64 lower-case hex/],
  ];
  for (const [name, pin, msg] of cases) {
    const dir = tmp(), res = writeResult(dir, { pin }), out = join(dir, "cap");
    const calls = [];
    await assert.rejects(S.capture({ resultPath: res, outDir: out, fetchImpl: fakeFetch({ calls }), now: clock() }), (e) => e instanceof S.Refusal && msg.test(e.message), name);
    assert.equal(existsSync(out), false, `${name}: no output directory`);
    assert.equal(calls.length, 0, `${name}: zero reads`);
    assert.deepEqual(readdirSync(dir).sort(), ["result-attempt-1.json", "result-attempt-1.json.derived.json"], `${name}: nothing else written`);
  }
  // The CLI exits 2 on K3, with nothing created. No network: a preload replaces fetch with one that records the call
  // in a marker file and fails, so the test can show that no read was even attempted.
  const dir = tmp(), res = writeResult(dir, { pin: "0".repeat(64) });
  const pre = join(dir, "no-fetch.mjs"), marker = join(dir, "fetch-called");
  writeFileSync(pre, `import { appendFileSync } from "node:fs";\nglobalThis.fetch = async (url) => { appendFileSync(${JSON.stringify(marker)}, url + "\\n"); throw new TypeError("no network in tests"); };\n`);
  const r = spawnSync(process.execPath, ["--import", pre, SCRIPT, "--result", res, "--out-dir", join(dir, "cli")], { encoding: "utf8" });
  assert.equal(r.status, 2, r.stderr || r.stdout);
  assert.match(r.stderr, /refused: .*derived_sha256/);
  assert.equal(existsSync(join(dir, "cli")), false);
  assert.equal(existsSync(marker), false, "the CLI attempted no read");
  // A matching pin still completes, and the manifest's derived_sha256 is that pin.
  const okDir = tmp(), okRes = writeResult(okDir), okOut = join(okDir, "cap");
  const m = await S.capture({ resultPath: okRes, outDir: okOut, fetchImpl: fakeFetch(), now: clock() });
  assert.equal(m.derived_sha256, hex(DERIVED_TEXT));
  assert.equal(m.derived_sha256, JSON.parse(readFileSync(okRes, "utf8")).derived_sha256);
  assert.deepEqual(m.counts, { reads: 9, ok: 9, failed: 0 });
});

test("[R2] the instrument's run ledger is never written into", async () => {
  const ledger = fileURLToPath(new URL("../research/open-work/live-state-rebuild/runs", import.meta.url));
  const dir = tmp(), res = writeResult(dir);
  for (const o of [ledger, join(ledger, "side-capture")]) {
    await assert.rejects(S.capture({ resultPath: res, outDir: o, fetchImpl: fakeFetch() }), (e) => e instanceof S.Refusal && /(run ledger|already exists|parent)/.test(e.message));
  }
});

test("[F] a failed read is recorded (status or error) and the capture goes on; exit 0 with the count printed", async () => {
  const dir = tmp(), res = writeResult(dir), out = join(dir, "cap");
  const m = await S.capture({ resultPath: res, outDir: out, fetchImpl: fakeFetch({ fail: { health: "throw", [`events ${A}`]: 503, [`footprint ${F2}`]: 404 } }), now: clock() });
  const by = (k) => m.reads.find((r) => route(r.url) === k);
  assert.equal(by("health").status, null);
  assert.equal(by("health").ok, false);
  assert.match(by("health").error, /fetch failed/);
  assert.equal(by("health").file, null);
  assert.equal(by(`events ${A}`).status, 503);
  assert.equal(by(`events ${A}`).ok, false);
  assert.ok(existsSync(join(out, by(`events ${A}`).file)), "a non-200 body is still saved");
  assert.equal(by(`footprint ${F2}`).status, 404);
  assert.deepEqual(m.counts, { reads: 9, ok: 6, failed: 3 });
  // The CLI, as a real child process. No network: a preload replaces fetch (one footprint read fails, the rest answer).
  const pre = join(dir, "fake-fetch.mjs");
  writeFileSync(pre, `globalThis.fetch = async (url) => { if (url.includes("${F2}")) throw new TypeError("fetch failed"); return new Response(url.includes("events=1") ? ${JSON.stringify(BODY[`events ${A}`])} : "{}", { status: 200 }); };\n`);
  const ok = spawnSync(process.execPath, ["--import", pre, SCRIPT, "--result", res, "--out-dir", join(dir, "cli-ok")], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /side capture: 9 reads, 8 ok, 1 failed/);
  assert.match(ok.stdout, /NOT the instrument's own bytes/);
  assert.equal(JSON.parse(readFileSync(join(dir, "cli-ok", "manifest.json"), "utf8")).counts.failed, 1);
  const r = spawnSync(process.execPath, [SCRIPT, "--result", join(dir, "nope.json"), "--out-dir", join(dir, "cli")], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /refused: the result file/);
  assert.equal(existsSync(join(dir, "cli")), false);
});

test("[D] deterministic: two runs under a fixed clock write byte-identical manifests and bodies", async () => {
  const runs = [];
  for (let k = 0; k < 2; k++) {
    const dir = tmp(), res = writeResult(dir), out = join(dir, "cap");
    await S.capture({ resultPath: res, outDir: out, fetchImpl: fakeFetch({ fail: { [`packet ${B}`]: 500 } }), now: clock() });
    runs.push(out);
  }
  const [a, b] = runs;
  assert.equal(readFileSync(join(a, "manifest.json"), "utf8"), readFileSync(join(b, "manifest.json"), "utf8"));
  assert.deepEqual(readdirSync(a).sort(), readdirSync(b).sort());
  for (const f of readdirSync(a)) assert.ok(readFileSync(join(a, f)).equals(readFileSync(join(b, f))), f);
});

test("[N] without a derived file the capture still runs, reading the result's own footprints", async () => {
  const dir = tmp(), res = writeResult(dir, { derived: false }), out = join(dir, "cap");
  const m = await S.capture({ resultPath: res, outDir: out, fetchImpl: fakeFetch(), now: clock() });
  assert.equal(m.derived_file, null);
  assert.equal(m.derived_sha256, null);
  assert.deepEqual(m.footprints.from_instrument_files, [F1]);
  assert.deepEqual(m.footprints.fetched, [F1, F3].sort());
});

test("[I] the frozen instrument is untouched by this script: no import of it, no write to it", () => {
  const src = readFileSync(SCRIPT, "utf8");
  assert.doesNotMatch(src, /import[^;]*lsr-001/);
  assert.doesNotMatch(src, /from "\.\.\/api\//);
  assert.doesNotMatch(src, /method:\s*"(POST|PUT|PATCH|DELETE)"/);
  assert.equal((src.match(/https:\/\/[a-z0-9.-]+/g) || []).filter((h) => h !== "https://engine.omnarai.org").length, 0, "no other host");
});
