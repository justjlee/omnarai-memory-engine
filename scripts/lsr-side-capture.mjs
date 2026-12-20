#!/usr/bin/env node
// Live-state rebuild (live-state-rebuild-001): a read-only SIDE CAPTURE, taken right after the instrument has exited.
// Curator decision, relay #34, 18 Dec 2026 (xz), on Kimi's NOTE N1 (round 45): the frozen instrument scripts/lsr-001.mjs
// keeps no raw responses, so after the snapshot minute a reviewer can check its result only for consistency, never
// re-derive it. This script saves the public responses beside the result, as extra evidence.
//
// What it is NOT: the instrument's own bytes. Every response here is a NEW read, taken after the instrument exited (the
// manifest records how many seconds after the instrument's snapshot ended). It is not part of the run, it scores nothing,
// and it changes nothing the instrument reads or writes. It imports nothing from the instrument or from api/.
//
// Never run it while the instrument runs: the snapshot minute has about 36 s spare and each read takes 5-10 s.
//
//   node scripts/lsr-side-capture.mjs --result <result.json> --out-dir <new dir>
//
// It reads the result (and <result>.derived.json beside it, if present) for the sampled problem ids and the footprints
// the instrument fetched, then GETs from https://engine.omnarai.org, ONE AT A TIME, with x-omnarai-self: 1:
//   /api/health?t=<epoch seconds>   /api/open-work   and per sampled id: /api/open-work?id=<id>, /api/open-work?id=<id>&events=1
//   then /api/footprints?id=<fid> for every footprint the result, the derived file or the captured events bodies name.
// Each body is written verbatim (the bytes fetch() hands back, after HTTP content-encoding is undone) to its own file,
// and manifest.json lists every read: url, fetched_at, status, selected headers, byte length, sha256.
// No model, no key, no POST, no other host. Writes only inside --out-dir, which must not exist yet.
// Exit 0 = the capture finished (failed reads are recorded, and counted on stdout). Exit 2 = refused (nothing written).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve, relative, isAbsolute, basename } from "node:path";
import { fileURLToPath } from "node:url";

export const SCHEMA = "lsr-side-capture/1";
export const LABEL = "SIDE CAPTURE taken after the instrument exited; NOT the instrument's own bytes (curator decision, relay #34, 18 Dec 2026)";
export const ENGINE = "https://engine.omnarai.org";
export const HEADERS = ["age", "x-vercel-cache", "content-type", "etag", "date"];
export const TIMEOUT_MS = 30000;
const WORK_ID = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const FP_ID = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
// The instrument's run ledger: a capture never goes in it (B1's ledger holds only the instrument's write-once records).
const LEDGER_DIR = fileURLToPath(new URL("../research/open-work/live-state-rebuild/runs", import.meta.url));

export class Refusal extends Error {}
const refuse = (m) => { throw new Refusal(`refused: ${m}`); };
export const sha256 = (b) => createHash("sha256").update(b).digest("hex");

function readJSONFile(file, what) {
  let bytes;
  try { bytes = readFileSync(file); } catch (e) { refuse(`${what} ${file} cannot be read (${e.code || e.message})`); }
  let doc;
  try { doc = JSON.parse(bytes.toString("utf8")); } catch (e) { refuse(`${what} ${file} is not one JSON value (${e.message})`); }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) refuse(`${what} ${file} is not a JSON object`);
  return { bytes, doc };
}

// What to read, from the instrument's files only: the sample, and the footprints the instrument fetched.
export function planFrom(result, derived) {
  if (typeof result.schema !== "string" || !result.schema.startsWith("lsr-result/")) refuse(`the result's schema is ${JSON.stringify(result.schema)}, not an lsr-result`);
  const fromProblems = (d) => (Array.isArray(d?.problems) ? d.problems.map((p) => p?.id) : []);
  const ids = [];
  for (const id of [...(Array.isArray(result.sample) ? result.sample : []), ...(Array.isArray(derived?.sample) ? derived.sample : []), ...fromProblems(result), ...fromProblems(derived)]) {
    if (!WORK_ID.test(id || "")) refuse(`the result or derived file names ${JSON.stringify(id)}, not an OMN-WORK id`);
    if (!ids.includes(id)) ids.push(id);
  }
  const fps = new Set();
  for (const d of [result, derived]) for (const p of Array.isArray(d?.problems) ? d.problems : []) for (const f of Array.isArray(p?.footprints) ? p.footprints : []) {
    if (!FP_ID.test(f?.id || "")) refuse(`the result or derived file names footprint ${JSON.stringify(f?.id)}, not an OMN-FP id`);
    fps.add(f.id);
  }
  return { ids, footprints: fps };
}

// The footprints a captured events body names (event.source.footprint_id), as the instrument reads them.
export function footprintsNamed(bytes) {
  let view;
  try { view = JSON.parse(Buffer.from(bytes).toString("utf8")); } catch { return { ids: [], note: "the events body is not one JSON value" }; }
  const evs = Array.isArray(view?.events) ? view.events : null;
  if (!evs) return { ids: [], note: "the events body has no events list" };
  const named = evs.map((e) => e?.source?.footprint_id).filter((x) => x != null);
  return { ids: named.filter((x) => FP_ID.test(String(x))), skipped: named.filter((x) => !FP_ID.test(String(x))).map(String) };
}

const safe = (s) => s.replace(/[^A-Za-z0-9.-]+/g, "_");

export async function capture({ resultPath, outDir, fetchImpl = globalThis.fetch, now = () => new Date().toISOString(), base = ENGINE, log = () => {} }) {
  if (base !== ENGINE) refuse(`reads only ${ENGINE}`);
  if (!resultPath) refuse("--result <the instrument's result file> is required");
  if (!outDir) refuse("--out-dir <a new directory> is required");
  if (!existsSync(resultPath)) refuse(`the result file ${resultPath} does not exist (run this only after the instrument has written it and exited)`);
  const out = resolve(outDir);
  if (existsSync(out)) refuse(`the output directory ${outDir} already exists: a capture is written once, into a new directory`);
  if (!existsSync(dirname(out)) || !statSync(dirname(out)).isDirectory()) refuse(`the output directory's parent ${dirname(out)} does not exist`);
  const inLedger = relative(LEDGER_DIR, out);
  if (!inLedger || (!inLedger.startsWith("..") && !isAbsolute(inLedger))) refuse(`the output directory may not be inside the instrument's run ledger ${LEDGER_DIR}`);

  const { bytes: resultBytes, doc: result } = readJSONFile(resultPath, "the result file");
  const derivedPath = `${resultPath}.derived.json`;
  const derived = existsSync(derivedPath) ? readJSONFile(derivedPath, "the derived file") : null;
  // KA-1 (Kimi, round 47): the derived file must be the one the result pins. Its bytes are hashed here, before the
  // output directory exists and before any read; a missing or malformed pin, or a different file, is refused.
  if (derived) {
    const pin = result.derived_sha256;
    if (typeof pin !== "string" || !/^[0-9a-f]{64}$/.test(pin)) refuse(`the result's derived_sha256 is missing or not 64 lower-case hex (${JSON.stringify(pin ?? null)}), so the derived file ${derivedPath} cannot be checked against it`);
    const actual = sha256(derived.bytes);
    if (actual !== pin) refuse(`the derived file ${derivedPath} (sha256 ${actual}) does not match the result's derived_sha256 ${pin}: not the derived file this result sealed`);
  }
  const plan = planFrom(result, derived?.doc);
  if (!plan.ids.length) refuse("the result names no sampled problem: nothing to capture");

  mkdirSync(out); // not recursive: the parent exists, and the directory itself must be new (checked above)
  const started_at = now();
  const reads = [];
  let n = 0;
  const get = async (path, kind, subject) => {
    const url = `${base}${path}`;
    const k = ++n;
    const entry = { n: k, kind, subject, url, fetched_at: now() };
    try {
      const r = await fetchImpl(url, { method: "GET", headers: { "x-omnarai-self": "1", accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
      const body = Buffer.from(await r.arrayBuffer());
      const file = `${String(k).padStart(3, "0")}-${kind}${subject ? `-${safe(subject)}` : ""}.body`;
      writeFileSync(`${out}/${file}`, body, { flag: "wx" });
      const headers = {};
      for (const h of HEADERS) headers[h] = r.headers.get(h);
      Object.assign(entry, { status: r.status, ok: r.status === 200, headers, file, bytes: body.length, sha256: sha256(body) });
      reads.push(entry);
      log(`${k} ${r.status} ${url} (${body.length} bytes)`);
      return body;
    } catch (e) {
      Object.assign(entry, { status: null, ok: false, error: `${e.name}: ${e.message}`, file: null });
      reads.push(entry);
      log(`${k} FAILED ${url} (${e.message})`);
      return null;
    }
  };

  await get(`/api/health?t=${Math.floor(Date.parse(started_at) / 1000)}`, "health", null);
  await get("/api/open-work", "open-work-index", null);
  const fromEvents = new Set(), notes = [];
  for (const id of plan.ids) {
    await get(`/api/open-work?id=${id}`, "packet", id);
    const ev = await get(`/api/open-work?id=${id}&events=1`, "events", id);
    if (ev) {
      const named = footprintsNamed(ev);
      named.ids.forEach((f) => fromEvents.add(f));
      if (named.note) notes.push(`${id}: ${named.note}`);
      if (named.skipped?.length) notes.push(`${id}: events name source footprint ids that are not OMN-FP ids, not fetched: ${named.skipped.join(", ")}`);
    }
  }
  const allFps = [...new Set([...plan.footprints, ...fromEvents])].sort();
  for (const fid of allFps) await get(`/api/footprints?id=${fid}`, "footprint", fid);

  const finished_at = now();
  const failed = reads.filter((r) => !r.ok);
  const doneAt = typeof result.snapshot_done_at === "string" ? Date.parse(result.snapshot_done_at) : NaN;
  const manifest = {
    schema: SCHEMA,
    label: LABEL,
    what_this_is: "Public responses read again after the instrument (scripts/lsr-001.mjs) exited, saved verbatim as extra evidence for reviewers. The instrument saved no raw responses (Kimi's NOTE N1, round 45). These reads are later than the instrument's; a difference between them and the instrument's files can be caused by the time gap and is described, never scored.",
    engine: base,
    result_file: basename(resultPath),
    result_sha256: sha256(resultBytes),
    derived_file: derived ? basename(derivedPath) : null,
    derived_sha256: derived ? sha256(derived.bytes) : null,
    run_id: result.run_id ?? null,
    attempt: result.attempt ?? null,
    instrument_sha256: result.instrument_sha256 ?? null,
    result_outcome: result.outcome ?? null,
    result_test_only: result.test_only ?? null,
    instrument_snapshot_done_at: result.snapshot_done_at ?? null,
    started_at,
    finished_at,
    seconds_after_instrument_snapshot: Number.isNaN(doneAt) ? null : Math.round((Date.parse(started_at) - doneAt) / 100) / 10,
    sample: plan.ids,
    footprints: { from_instrument_files: [...plan.footprints].sort(), from_captured_events: [...fromEvents].sort(), fetched: allFps },
    notes,
    counts: { reads: reads.length, ok: reads.length - failed.length, failed: failed.length },
    body_bytes: "each file is the response body exactly as fetch() returned it (HTTP content-encoding undone, nothing else changed); sha256 and bytes are of that file",
    reads,
  };
  writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
  return manifest;
}

async function main(argv) {
  const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const m = await capture({ resultPath: opt("--result"), outDir: opt("--out-dir"), log: (s) => console.log(s) });
  console.log(`side capture: ${m.counts.reads} reads, ${m.counts.ok} ok, ${m.counts.failed} failed; manifest ${opt("--out-dir")}/manifest.json`);
  console.log(LABEL);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(e instanceof Refusal ? 2 : 1); });
}
