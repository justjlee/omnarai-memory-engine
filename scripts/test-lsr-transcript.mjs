// Tests for the live-state run's transcript recorder (scripts/lsr-transcript.mjs; curator decision D1, xz, relay #38).
//   node --test scripts/test-lsr-transcript.mjs
// [T1] replays the committed TEST-ONLY transcript of a real public-engine probe (recorded 20 Dec 2026 with
// values-live-c3a.TEST-ONLY.json) with every network path blocked, and gets the recorded result, derived file and both
// ledger records byte for byte. [T2]-[T6] break the transcript and expect MISMATCH (exit 3) or a refusal. [T7] records and
// replays a probe that uses every recorded kind (fetch from a local server, clock, uuid, git) and replays it with the
// server closed. [T8] the frozen instrument is unchanged. [T9]-[T11] (round 50, Dot 5A): replay requires the posted
// digest before reading any record (LSR-R50-TIME); a legal bodyless 204 gives the same result, derived and ledger bytes
// with no recorder, under record, and under offline replay (LSR-R50-204). [T12]-[T14] (round 52, Duet 8A, Antigravity's
// N-R51-10A-3): the same for a bodyless 205 and 304, and a record holding bytes for a null-body status (204, 205, 304)
// replays as MISMATCH, exit 3.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, cpSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REC = join(ROOT, "scripts/lsr-transcript.mjs");
const LSR = join(ROOT, "scripts/lsr-001.mjs");
const D = "research/open-work/live-state-rebuild/transcript-test";
const T1 = join(ROOT, D, "transcript-public-1.TEST-ONLY.json");
const VALUES = join(ROOT, "research/open-work/live-state-rebuild/live-test/values-live-c3a.TEST-ONLY.json");
const OUT = `${D}/rec/result.TEST-ONLY.json`; // relative: the ledger records the --out path as given
const sha = (b) => createHash("sha256").update(b).digest("hex");
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v);

// A loader that blocks every network path before the recorder loads: a replay that tried to fetch would throw here.
function blocker(dir) {
  const f = join(dir, "block-network.mjs");
  writeFileSync(f, 'globalThis.fetch = async (u) => { throw new Error("NETWORK BLOCKED: " + u); };\n');
  return f;
}

// The reviewer passes the digest posted with the result; by default the file's own (the tests that break the digest say so).
function replay(transcript, cwd, digest = sha(readFileSync(transcript))) {
  mkdirSync(join(cwd, D, "rec"), { recursive: true });
  const env = { ...process.env, LSR_TRANSCRIPT: transcript, LSR_TRANSCRIPT_MODE: "replay" };
  if (digest === null) delete env.LSR_TRANSCRIPT_SHA256; else env.LSR_TRANSCRIPT_SHA256 = digest;
  return spawnSync(process.execPath, ["--import", blocker(cwd), "--import", REC, LSR, "live-test", "--values", VALUES, "--out", OUT], { cwd, encoding: "utf8", env });
}
const files = (dir) => Object.fromEntries(readdirSync(dir).sort().map((f) => [f, sha(readFileSync(join(dir, f)))]));
const edited = (edit) => { const t = JSON.parse(readFileSync(T1, "utf8")); edit(t); const dir = mkdtempSync(join(tmpdir(), "lsrt-")); const f = join(dir, "t.json"); writeFileSync(f, canon(t) + "\n"); return [f, dir]; };

test("[T1] the committed public-engine transcript replays offline to the recorded files, byte for byte", () => {
  const cwd = mkdtempSync(join(tmpdir(), "lsrt-"));
  const r = replay(T1, cwd);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /replay complete, every record read in order/);
  assert.doesNotMatch(r.stderr, /NETWORK BLOCKED/);
  assert.deepEqual(files(join(cwd, D, "rec")), files(join(ROOT, D, "rec")));
});

test("[T2] a body byte changed without its sha256 → MISMATCH, exit 3", () => {
  const [f, cwd] = edited((t) => { const e = t.events.find((x) => x.kind === "fetch" && x.body_b64); const b = Buffer.from(e.body_b64, "base64"); b[0] ^= 1; e.body_b64 = b.toString("base64"); });
  const r = replay(f, cwd);
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /MISMATCH: fetch .* body bytes do not match/);
});

test("[T3] one fetch record dropped → MISMATCH, exit 3 (refused, never sent)", () => {
  const [f, cwd] = edited((t) => { const i = t.events.findIndex((x) => x.kind === "fetch"); t.events.splice(i, 1); });
  const r = replay(f, cwd);
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /MISMATCH: fetch .* not in the transcript/);
  assert.doesNotMatch(r.stderr, /NETWORK BLOCKED/);
});

test("[T4] one extra clock record → MISMATCH, exit 3 (a record left unread)", () => {
  const [f, cwd] = edited((t) => { const c = t.events.find((x) => x.kind === "clock"); t.events.push({ ...c, seq: 99999 }); });
  const r = replay(f, cwd);
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /MISMATCH: 1 recorded records were never read/);
});

test("[T5] a transcript that is not canonical JSON (one space added) is refused before the script runs", () => {
  const dir = mkdtempSync(join(tmpdir(), "lsrt-")); const f = join(dir, "t.json");
  writeFileSync(f, readFileSync(T1, "utf8").replace('{"argv"', '{ "argv"'));
  const r = replay(f, dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /not canonical JSON/);
  assert.equal(existsSync(join(dir, OUT)), false);
});

test("[T6] record refuses to overwrite an existing transcript", () => {
  const dir = mkdtempSync(join(tmpdir(), "lsrt-")); const f = join(dir, "t.json"); writeFileSync(f, "{}\n");
  const r = spawnSync(process.execPath, ["--import", REC, "-e", "1"], { encoding: "utf8", env: { ...process.env, LSR_TRANSCRIPT: f, LSR_TRANSCRIPT_MODE: "record" } });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /record refuses an existing file/);
});

test("[T7] every kind (fetch, clock, uuid, git) records, then replays with the server closed to the same output", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lsrt-"));
  let hits = 0;
  const server = createServer((req, res) => { hits++; res.writeHead(hits === 1 ? 200 : 503, { "content-type": "application/json" }); res.end(JSON.stringify({ n: hits, at: Date.now() })); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/x`;
  const probe = join(dir, "probe.lsr-001.mjs"); // the recorder only records calls from a file named like the instrument
  writeFileSync(probe, `import { randomUUID } from "node:crypto"; import { execFileSync } from "node:child_process";
const a = await fetch(${JSON.stringify(url)}, { headers: { "x-omnarai-self": "1" } }); const b = await fetch(${JSON.stringify(url)});
const g = execFileSync("git", ["-C", process.cwd(), "rev-parse", "HEAD"]).toString().trim();
let bad; try { execFileSync("git", ["-C", process.cwd(), "cat-file", "-t", "0000000000000000000000000000000000000000"], { stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { bad = e.status; }
console.log(JSON.stringify({ a: [a.status, await a.text()], b: [b.status, await b.text()], now: Date.now(), d: new Date().toISOString(), u: randomUUID(), g, bad }));\n`);
  const t = join(dir, "t.json");
  // record asynchronously: the local server lives in this process, so a synchronous spawn would block it
  const r1 = await new Promise((res) => {
    const c = spawn(process.execPath, ["--import", REC, probe], { cwd: ROOT, env: { ...process.env, LSR_TRANSCRIPT: t, LSR_TRANSCRIPT_MODE: "record" } });
    let stdout = "", stderr = ""; c.stdout.on("data", (d) => (stdout += d)); c.stderr.on("data", (d) => (stderr += d));
    c.on("close", (status) => res({ status, stdout, stderr }));
  });
  await new Promise((r) => server.close(r));
  assert.equal(r1.status, 0, r1.stderr);
  const rec = JSON.parse(readFileSync(t, "utf8"));
  const kinds = rec.events.map((e) => e.kind).sort().join(",");
  assert.equal(kinds, "clock,clock,fetch,fetch,git,git,uuid");
  assert.ok(rec.events.filter((e) => e.kind === "git").every((e) => e.args[1] === "<cwd>"), "the checkout path is kept as <cwd>");
  const r2 = spawnSync(process.execPath, ["--import", blocker(dir), "--import", REC, probe], { cwd: ROOT, encoding: "utf8", env: { ...process.env, LSR_TRANSCRIPT: t, LSR_TRANSCRIPT_MODE: "replay", LSR_TRANSCRIPT_SHA256: sha(readFileSync(t)) } });
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(r2.stdout, r1.stdout);
  assert.match(r1.stdout, /"b":\[503,/);
});

test("[T8] the frozen instrument is unchanged (sha256 of scripts/lsr-001.mjs)", () => {
  assert.equal(sha(readFileSync(LSR)), "6e46422efdb3994cca09f29189fdeb71f5dfefa9bae668766b27099c2da99ea8");
});

test("[T9] replay refuses a missing or wrong posted digest before any record is read (no output written)", () => {
  for (const digest of [null, "0".repeat(64)]) {
    const cwd = mkdtempSync(join(tmpdir(), "lsrt-"));
    const r = replay(T1, cwd, digest);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, digest === null ? /replay needs LSR_TRANSCRIPT_SHA256/ : /is not the posted 0{64}; refused before any record is read/);
    assert.doesNotMatch(r.stderr, /replaying \d+ records/);
    assert.deepEqual(readdirSync(join(cwd, D, "rec")), []);
  }
});

test("[T10] LSR-R50-TIME: a canonical transcript with one clock value changed is refused against the posted digest", () => {
  const posted = sha(readFileSync(T1));
  const [f, cwd] = edited((t) => { const c = t.events.find((x) => x.kind === "clock"); c.ms += 1; });
  const r = replay(f, cwd, posted);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /refused before any record is read/);
  assert.deepEqual(readdirSync(join(cwd, D, "rec")), []);
});

// Dot's round-50 R50-204 preload, adapted only to read its inputs from env: a fake network serving T1's recorded bodies
// (health answers a legal bodyless 204), a fixed clock, a fixed uuid and a fake git. Loaded alone (no recorder), before
// the recorder in record mode; replay then runs with the network blocked and no preload.
const FAKE_204 = `import {readFileSync} from 'node:fs';
import {createRequire,syncBuiltinESMExports} from 'node:module';
const {events}=JSON.parse(readFileSync(process.env.T1,'utf8'));
const by=new Map();
for(const e of events.filter(e=>e.kind==='fetch')) by.set(e.url,[...(by.get(e.url)??[]),e]);
globalThis.fetch=async u=>{
 const e=by.get(u)?.shift(); if(!e) throw Error('Unknown fake URL: '+u);
 if(u.endsWith('/api/health')) return new Response(null,{status:204});
 return new Response(Buffer.from(e.body_b64,'base64'),{status:e.status});
};
const R=Date; let i=0; const tick=()=>R.parse('2026-12-23T15:00:00Z')+(i++<4?-1:0);
globalThis.Date=class extends R { constructor(...a){if(a.length) super(...a); else if(new Error().stack.split('\\n')[2].includes('lsr-001.mjs')) super(tick()); else super();} static now(){return new Error().stack.split('\\n')[2].includes('at tick (')?tick():R.now();} };
const req=createRequire(import.meta.url);
req('node:crypto').randomUUID=()=> 'e57d814b-2bcf-48ad-8113-5ad80ff0e281';
req('node:child_process').execFileSync=(cmd,a)=>{ if(cmd==='git'&&a[2]==='cat-file')return Buffer.from('commit\\n'); throw Error('Unexpected subprocess'); };
syncBuiltinESMExports();
`;

test("[T11] LSR-R50-204: a bodyless 204 gives the same result, derived and ledger bytes bare, recorded and replayed", () => {
  const work = mkdtempSync(join(tmpdir(), "lsrt-"));
  const pre = join(work, "fake-204.mjs"); writeFileSync(pre, FAKE_204);
  const t = join(work, "t-204.json");
  const run = (name, imports, env) => {
    const cwd = join(work, name); mkdirSync(join(cwd, D, "rec"), { recursive: true });
    const r = spawnSync(process.execPath, [...imports.flatMap((m) => ["--import", m]), LSR, "live-test", "--values", VALUES, "--out", OUT], { cwd, encoding: "utf8", env: { ...process.env, T1, ...env } });
    return { r, out: files(join(cwd, D, "rec")), result: readFileSync(join(cwd, OUT), "utf8") };
  };
  const bare = run("bare", [pre], {});
  const rec = run("rec", [pre, REC], { LSR_TRANSCRIPT: t, LSR_TRANSCRIPT_MODE: "record" });
  const rep = run("rep", [blocker(work), REC], { LSR_TRANSCRIPT: t, LSR_TRANSCRIPT_MODE: "replay", LSR_TRANSCRIPT_SHA256: sha(readFileSync(t)) });
  assert.match(bare.result, /health: HTTP 204 from https:\/\/engine\.omnarai\.org\/api\/health/);
  assert.doesNotMatch(rec.result, /fetch failed/);
  assert.equal(rec.r.status, bare.r.status, rec.r.stderr);
  assert.equal(rep.r.status, bare.r.status, rep.r.stderr);
  assert.match(rep.r.stderr, /replay complete, every record read in order/);
  assert.ok(Object.keys(bare.out).length >= 2, "a result and at least one ledger or derived file");
  assert.deepEqual(rec.out, bare.out);
  assert.deepEqual(rep.out, bare.out);
  const h = JSON.parse(readFileSync(t, "utf8")).events.find((e) => e.kind === "fetch" && e.url.endsWith("/api/health"));
  assert.equal(h.status, 204); assert.equal(h.body_b64, "");
});

// [T12]-[T13] (round 52, Duet 8A; Antigravity N-R51-10A-3): T11's check, unchanged, for the other null-body statuses a
// health read can legally give, 205 and 304. The preload is T11's with only the health status changed.
function nullBodyRoundTrip(status) {
  const work = mkdtempSync(join(tmpdir(), "lsrt-"));
  const pre = join(work, `fake-${status}.mjs`);
  const src = FAKE_204.replace("new Response(null,{status:204})", `new Response(null,{status:${status}})`);
  assert.notEqual(src, FAKE_204, "the preload's health status was replaced");
  writeFileSync(pre, src);
  const t = join(work, `t-${status}.json`);
  const run = (name, imports, env) => {
    const cwd = join(work, name); mkdirSync(join(cwd, D, "rec"), { recursive: true });
    const r = spawnSync(process.execPath, [...imports.flatMap((m) => ["--import", m]), LSR, "live-test", "--values", VALUES, "--out", OUT], { cwd, encoding: "utf8", env: { ...process.env, T1, ...env } });
    return { r, out: files(join(cwd, D, "rec")), result: readFileSync(join(cwd, OUT), "utf8") };
  };
  const bare = run("bare", [pre], {});
  const rec = run("rec", [pre, REC], { LSR_TRANSCRIPT: t, LSR_TRANSCRIPT_MODE: "record" });
  const rep = run("rep", [blocker(work), REC], { LSR_TRANSCRIPT: t, LSR_TRANSCRIPT_MODE: "replay", LSR_TRANSCRIPT_SHA256: sha(readFileSync(t)) });
  assert.match(bare.result, new RegExp(`health: HTTP ${status} from https://engine\\.omnarai\\.org/api/health`));
  assert.doesNotMatch(rec.result, /fetch failed/);
  assert.equal(rec.r.status, bare.r.status, rec.r.stderr);
  assert.equal(rep.r.status, bare.r.status, rep.r.stderr);
  assert.match(rep.r.stderr, /replay complete, every record read in order/);
  assert.doesNotMatch(rep.r.stderr, /NETWORK BLOCKED/);
  assert.ok(Object.keys(bare.out).length >= 2, "a result and at least one ledger or derived file");
  assert.deepEqual(rec.out, bare.out);
  assert.deepEqual(rep.out, bare.out);
  const h = JSON.parse(readFileSync(t, "utf8")).events.find((e) => e.kind === "fetch" && e.url.endsWith("/api/health"));
  assert.equal(h.status, status); assert.equal(h.body_b64, "");
}

test("[T12] N-R51-10A-3: a bodyless 205 gives the same result, derived and ledger bytes bare, recorded and replayed", () => {
  nullBodyRoundTrip(205);
});

test("[T13] N-R51-10A-3: a bodyless 304 gives the same result, derived and ledger bytes bare, recorded and replayed", () => {
  nullBodyRoundTrip(304);
});

// [T14] (round 52, Duet 8A; N-R51-10A-3): T1 with its health record's status set to a null-body status and its 4,156
// recorded body bytes kept (their sha256 still matches, and the file is re-canonicalised, so only the bodyless rule can
// refuse it). Replay with that file's own digest must be a MISMATCH, exit 3, and never end "replay complete".
// What it does NOT show (round 52 report, NOTE): the recorder at a1288e9 still lets the script write its result, derived
// and ledger files before exiting 3; TRANSCRIPT.md "The review" step 4 makes any file from a non-zero replay invalid.
// So this test asserts that the files written differ from the good replay's (T1's rec/), and records "no result
// written" as a todo, not as a pass.
test("[T14] N-R51-10A-3: a record holding a body for a null-body status (204, 205, 304) replays as MISMATCH, exit 3", async (t) => {
  const good = files(join(ROOT, D, "rec"));
  const written = {};
  for (const status of [204, 205, 304]) {
    const [f, cwd] = edited((tr) => {
      const h = tr.events.find((e) => e.kind === "fetch" && e.url.endsWith("/api/health"));
      assert.ok(Buffer.from(h.body_b64, "base64").length > 0, "T1's health record holds a body");
      h.status = status;
    });
    const r = replay(f, cwd);
    assert.equal(r.status, 3, r.stderr);
    assert.match(r.stderr, new RegExp(`MISMATCH: fetch https://engine\\.omnarai\\.org/api/health: status ${status} carries no body, but the record holds \\d+ bytes`));
    assert.doesNotMatch(r.stderr, /replay complete, every record read in order/);
    assert.doesNotMatch(r.stderr, /NETWORK BLOCKED/);
    const out = files(join(cwd, D, "rec"));
    written[status] = out;
    if (out["result.TEST-ONLY.json"]) assert.notEqual(out["result.TEST-ONLY.json"], good["result.TEST-ONLY.json"], "a refused replay's result is not the recorded one");
  }
  await t.test("writes no result (round 52 item 8A's expected outcome; not met at a1288e9: see the NOTE above)", { todo: true }, () => {
    for (const status of [204, 205, 304]) assert.deepEqual(Object.keys(written[status]), [], `status ${status}`);
  });
});
