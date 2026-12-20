// Tests for the live-state run's transcript recorder (scripts/lsr-transcript.mjs; curator decision D1, xz, relay #38).
//   node --test scripts/test-lsr-transcript.mjs
// [T1] replays the committed TEST-ONLY transcript of a real public-engine probe (recorded 20 Dec 2026 with
// values-live-c3a.TEST-ONLY.json) with every network path blocked, and gets the recorded result, derived file and both
// ledger records byte for byte. [T2]-[T6] break the transcript and expect MISMATCH (exit 3) or a refusal. [T7] records and
// replays a probe that uses every recorded kind (fetch from a local server, clock, uuid, git) and replays it with the
// server closed. [T8] the frozen instrument is unchanged.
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

function replay(transcript, cwd) {
  mkdirSync(join(cwd, D, "rec"), { recursive: true });
  return spawnSync(process.execPath, ["--import", blocker(cwd), "--import", REC, LSR, "live-test", "--values", VALUES, "--out", OUT], {
    cwd, encoding: "utf8", env: { ...process.env, LSR_TRANSCRIPT: transcript, LSR_TRANSCRIPT_MODE: "replay" },
  });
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
  const r2 = spawnSync(process.execPath, ["--import", blocker(dir), "--import", REC, probe], { cwd: ROOT, encoding: "utf8", env: { ...process.env, LSR_TRANSCRIPT: t, LSR_TRANSCRIPT_MODE: "replay" } });
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(r2.stdout, r1.stdout);
  assert.match(r1.stdout, /"b":\[503,/);
});

test("[T8] the frozen instrument is unchanged (sha256 of scripts/lsr-001.mjs)", () => {
  assert.equal(sha(readFileSync(LSR)), "6e46422efdb3994cca09f29189fdeb71f5dfefa9bae668766b27099c2da99ea8");
});
