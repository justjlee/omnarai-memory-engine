// The live-state run's TRANSCRIPT: record every byte the frozen instrument reads in its registered minute, and replay it.
// Curator decision D1 (xz, relay #38, 20 Dec 2026), answering Dot's round-49 BLOCKING LSR-R49-01: milestone 2's review
// "re-runs the script from the frozen commit and gets the same result file". A live minute cannot be fetched twice, so the
// operator's run records what the frozen script read, and the reviewer re-runs the SAME frozen script against that
// record and must get the same result file, derived file and ledger files, byte for byte.
//
// It never changes the frozen instrument: scripts/lsr-001.mjs and every frozen file are untouched (sha256 unchanged).
// It is loaded before the script with Node's --import, like scripts/lib/register-mem-blob.mjs in the tests:
//
//   record (the operator, in the minute):
//     LSR_TRANSCRIPT=<file> LSR_TRANSCRIPT_MODE=record \
//       node --import ./scripts/lsr-transcript.mjs scripts/lsr-001.mjs run --values <values.json> --out <result.json>
//   replay (the reviewer, in a fresh clone at the frozen commit, any time later, no network needed):
//     LSR_TRANSCRIPT=<file> LSR_TRANSCRIPT_SHA256=<the sha256 posted with the result> LSR_TRANSCRIPT_MODE=replay \
//       node --import ./scripts/lsr-transcript.mjs scripts/lsr-001.mjs run --values <values.json> --out <result.json>
//
// What it records, in order, and only for calls made FROM scripts/lsr-001.mjs (a call from Node's own internals or from
// this file is passed through and never recorded, so the record does not depend on how undici schedules its work):
//   fetch  : the URL, the request headers, the response status and the response body's exact bytes (base64);
//   clock  : every Date.now() and no-argument new Date() (a Date built from a value is passed through);
//   uuid   : every crypto.randomUUID();
//   git    : every child_process.execFileSync("git", ...) (realNet's commit check): the args, the stdout bytes, or the
//            error's status.
// Replay serves each kind in its recorded order. The k-th fetch of a URL gets the k-th recorded response for that URL
// (the snapshot's reads are concurrent, so their start order is fixed but their completion order is not); anything else
// out of order, a URL never recorded, or a record left unread at exit is a MISMATCH: exit 3, and the replay proves nothing.
// Replay makes no network request: an unrecorded fetch is refused, never sent.
// Replay first requires LSR_TRANSCRIPT_SHA256, the digest posted with the result, and refuses (before reading any record
// and before the script runs) a transcript whose sha256 is not that digest (Dot, round 50 5A row 4, LSR-R50-TIME).
// Record hands the script the very Response fetch gave it, and keeps a clone's bytes; replay rebuilds a response with
// the recorded status and, for a status that carries no body (101, 103, 204, 205, 304), a null body, so a legal bodyless
// response reads the same with and without the recorder (Dot, round 50 5A row 5, BLOCKING LSR-R50-204).
//
// The transcript is one canonical JSON file (sorted keys, LF). Its sha256 is printed on stderr at exit and is posted with
// the result. Format "lsr-transcript/1".
import { createRequire, syncBuiltinESMExports } from "node:module";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
const crypto = require("node:crypto");
const child = require("node:child_process");

export const FORMAT = "lsr-transcript/1";
const FILE = process.env.LSR_TRANSCRIPT;
const MODE = process.env.LSR_TRANSCRIPT_MODE;
const TARGET = process.env.LSR_TRANSCRIPT_TARGET || "lsr-001.mjs"; // tests may point it at a probe script

const RealDate = globalThis.Date;
const realNow = RealDate.now.bind(RealDate);
const realFetch = globalThis.fetch;
const realUUID = crypto.randomUUID.bind(crypto);
const realExecFileSync = child.execFileSync;

// Statuses whose responses have a null body in the Fetch standard; new Response(<any body>, {status}) throws for them.
export const NULL_BODY_STATUSES = new Set([101, 103, 204, 205, 304]);
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const canon = (v) => {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
};

let mismatched = false;
function die(msg) {
  mismatched = true;
  process.stderr.write(`lsr-transcript: MISMATCH: ${msg}\n`);
  process.exitCode = 3;
  throw new Error(`lsr-transcript MISMATCH: ${msg}`);
}

// Is the current call made from the target script? (The first non-transcript frame decides.)
function fromTarget() {
  const stack = new Error().stack.split("\n").slice(2);
  for (const line of stack) {
    if (line.includes("lsr-transcript.mjs")) continue;
    return line.includes(TARGET);
  }
  return false;
}

export function install({ file = FILE, mode = MODE } = {}) {
  if (!file || !["record", "replay"].includes(mode)) {
    throw new Error("lsr-transcript: set LSR_TRANSCRIPT=<file> and LSR_TRANSCRIPT_MODE=record|replay");
  }
  let events;
  let started_at;
  if (mode === "record") {
    if (existsSync(file)) throw new Error(`lsr-transcript: record refuses an existing file ${file}`);
    events = [];
    started_at = new RealDate(realNow()).toISOString();
  } else {
    if (!existsSync(file)) throw new Error(`lsr-transcript: replay needs the transcript ${file}`);
    const want = process.env.LSR_TRANSCRIPT_SHA256;
    if (!/^[0-9a-f]{64}$/.test(want || "")) throw new Error("lsr-transcript: replay needs LSR_TRANSCRIPT_SHA256=<the transcript sha256 posted with the result>");
    const bytes = readFileSync(file);
    if (sha256(bytes) !== want) throw new Error(`lsr-transcript: the transcript's sha256 ${sha256(bytes)} is not the posted ${want}; refused before any record is read`);
    const t = JSON.parse(bytes.toString("utf8"));
    if (t.format !== FORMAT) throw new Error(`lsr-transcript: not a ${FORMAT} file`);
    if (bytes.toString("utf8") !== canon(t) + "\n") throw new Error("lsr-transcript: the file is not canonical JSON (edited?)");
    events = t.events;
    process.stderr.write(`lsr-transcript: replaying ${events.length} records from ${file} (sha256 ${sha256(bytes)})\n`);
  }

  // Replay cursors: one per kind, and one per URL for fetch.
  const queues = { clock: [], uuid: [], git: [] };
  const fetchByUrl = new Map();
  if (mode === "replay") {
    for (const e of events) {
      if (e.kind === "fetch") { if (!fetchByUrl.has(e.url)) fetchByUrl.set(e.url, []); fetchByUrl.get(e.url).push(e); }
      else if (queues[e.kind]) queues[e.kind].push(e);
      else throw new Error(`lsr-transcript: unknown record kind ${e.kind}`);
    }
  }
  const next = (kind) => {
    const q = queues[kind];
    if (!q.length) die(`the script asked for one more ${kind} than the transcript holds`);
    return q.shift();
  };
  let seq = 0;
  const push = (e) => { events.push({ seq: seq++, ...e }); };

  // clock
  const tick = () => {
    if (!fromTarget()) return realNow();
    if (mode === "record") { const v = realNow(); push({ kind: "clock", ms: v }); return v; }
    return next("clock").ms;
  };
  class TDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(tick()); else super(...a); }
    static now() { return tick(); }
  }
  globalThis.Date = TDate;

  // uuid
  crypto.randomUUID = (...a) => {
    if (!fromTarget()) return realUUID(...a);
    if (mode === "record") { const v = realUUID(...a); push({ kind: "uuid", value: v }); return v; }
    return next("uuid").value;
  };

  // git (realNet's commit check). Its "-C <dir>" is the operator's checkout; a reviewer's clone sits elsewhere, so the
  // record keeps "<cwd>" in its place when it is the working directory.
  const normArgs = (args) => (args || []).map((a, i) => (i > 0 && args[i - 1] === "-C" && a === process.cwd() ? "<cwd>" : a));
  child.execFileSync = function (cmd, args, opts) {
    if (cmd !== "git" || !fromTarget()) return realExecFileSync.call(this, cmd, args, opts);
    if (mode === "record") {
      try {
        const out = realExecFileSync.call(this, cmd, args, opts);
        push({ kind: "git", args: normArgs(args), ok: true, stdout_b64: Buffer.from(out).toString("base64") });
        return out;
      } catch (e) {
        push({ kind: "git", args: normArgs(args), ok: false, status: e.status ?? null });
        throw e;
      }
    }
    const r = next("git");
    if (canon(r.args) !== canon(normArgs(args))) die(`git call ${canon(normArgs(args))} but the transcript has ${canon(r.args)}`);
    if (!r.ok) { const err = new Error(`git (replayed failure, status ${r.status})`); err.status = r.status; throw err; }
    return Buffer.from(r.stdout_b64, "base64");
  };
  syncBuiltinESMExports();

  // fetch
  globalThis.fetch = async function (input, init = {}) {
    const url = typeof input === "string" ? input : input.url;
    if (!fromTarget()) {
      if (mode === "replay") die(`a fetch from outside the script during replay (${url}); refused, not sent`);
      return realFetch(input, init);
    }
    const headers = canon(Object.fromEntries(new Headers(init.headers || {}).entries()));
    if (mode === "record") {
      const my = seq++;
      const t0 = realNow();
      let r, body;
      try {
        r = await realFetch(input, init);
        body = Buffer.from(await r.clone().arrayBuffer()); // the script reads the original; the record keeps a clone's bytes
      } catch (e) {
        events.push({ seq: my, kind: "fetch", url, request_headers: headers, error: String(e && e.message || e), t_start_ms: t0, t_end_ms: realNow() });
        throw e;
      }
      events.push({ seq: my, kind: "fetch", url, request_headers: headers, status: r.status, body_b64: body.toString("base64"), body_sha256: sha256(body), t_start_ms: t0, t_end_ms: realNow() });
      return r;
    }
    const q = fetchByUrl.get(url);
    if (!q || !q.length) die(`fetch ${url} is not in the transcript (or asked once more than recorded); refused, not sent`);
    const e = q.shift();
    if (e.request_headers !== headers) die(`fetch ${url} with headers ${headers}, recorded ${e.request_headers}`);
    if (e.error !== undefined) throw new TypeError(e.error);
    const body = Buffer.from(e.body_b64, "base64");
    if (sha256(body) !== e.body_sha256) die(`fetch ${url}: body bytes do not match their recorded sha256`);
    if (NULL_BODY_STATUSES.has(e.status) && body.length) die(`fetch ${url}: status ${e.status} carries no body, but the record holds ${body.length} bytes`);
    return new Response(NULL_BODY_STATUSES.has(e.status) ? null : body, { status: e.status });
  };

  process.on("exit", (code) => {
    if (mode === "record") {
      events.sort((a, b) => a.seq - b.seq);
      const t = { format: FORMAT, started_at, ended_at: new RealDate(realNow()).toISOString(), node: process.version, argv: process.argv.slice(2), exit_code: code, events };
      const bytes = canon(t) + "\n";
      writeFileSync(file, bytes);
      process.stderr.write(`lsr-transcript: recorded ${events.length} records to ${file}; sha256 ${sha256(bytes)}\n`);
      return;
    }
    if (mismatched) { process.exitCode = 3; return; }
    const left = [...Object.values(queues).flat(), ...[...fetchByUrl.values()].flat()];
    if (left.length) {
      process.stderr.write(`lsr-transcript: MISMATCH: ${left.length} recorded records were never read (first: ${left[0].kind} ${left[0].url || ""})\n`);
      process.exitCode = 3;
      return;
    }
    process.stderr.write("lsr-transcript: replay complete, every record read in order\n");
  });
}

if (FILE || MODE) install();
