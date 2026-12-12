#!/usr/bin/env node
// Problem 6, milestone 3: run-day fault cases against the runner. $0: fake network, TEST-ONLY set, a stub reservation,
// start markers in a temporary folder; no key, no provider, no ledger, nothing written inside the repository.
// Claude chat (Anthropic, Claude Opus 5.5). Round 21 item 9A wrote P6-RD-1..4 against #242 (85ac174); round 22 item 9A
// points RD-2 and RD-3 at the guards #247 (ed05719) added to run mode (checkRunDay, the start marker), makes RD-1 and
// RD-4 say what the journal holds, and adds RD-5 and RD-6 (what the start marker does when a start is refused).
// Round 23 item 9A (revision 3, for #250 at ea5c422, the marker's pre-reservation state): RD-5's stub now throws what the
// real ledger wrapper throws for a refusal that wrote nothing (ledgerRefusal(1), exported by correction-relay-live.mjs;
// on a runner without that export it throws the plain Error #247's wrapper threw), and RD-7 is new: an ambiguous failure
// (ledger exit 3, a signal, a plain Error, a process killed during the reservation) keeps the marker; only
// --resolve-pre-reservation with that marker's sha256 frees it; a started marker is never freed.
// Round 24 item 9A (revision 4, for #255 at 8bdce97, the torn marker): RD-7 also checks that the FIRST error of an
// ambiguous failure (a)-(c) already names the kept marker's sha256 and the resolve command (Buffy A5c), and RD-8 is new:
// a start marker whose bytes are not JSON (state "torn": a truncated first write, an empty file) is refused naming its
// sha256; a wrong sha256 is refused and changes nothing; its own sha256 frees it once, and the ABANDONED-… copy keeps
// its raw bytes; a started marker overwritten by hand is refused by the --out folder before the marker is read; a stray
// temp file from a crash inside the marker's first write does not block a start. On a runner without #255 (no
// MARKER_TORN export) RD-8 prints "as found (no torn state)".
// Round 25 item 9A (revision 5, for #255 at 61db8b3; DL-0095): RD-3 also prints whether the "already been started"
// refusal names the marker's sha256 (61db8b3 adds it; section 4b row 1 now uses it), and RD-9 is new: B-R24-1's window
// made real. A child start whose ledger step confirms (the stub writes a ledger line) is killed inside the marker's
// rewrite to "started", after its temp file is written and before the rename. Then: what is on disk, what a plain start
// prints, and whether --resolve-pre-reservation with MARKER's sha256 is refused. Under DL-0095 that marker is a started
// run that is never resolved; RD-9 prints "as found (the page is the guard)" when the runner still frees it, and
// "fixed" if a later runner refuses it. On a runner without #255 RD-9 prints "as found (no torn state)".
// Each line ends "as found" (the fault is there), "fixed" (the guard holds) or "OPEN" (a new gap, named in RUN-DAY.md).
// On a runner without #247's guards (no checkRunDay export) RD-2, RD-3, RD-5 and RD-6 print "as found (no guard)"; on
// one without #250's marker states (no ledgerRefusal export) RD-7 prints "as found (no states)".
//
//   node research/open-work/correction-relay/live/run-day-faults.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const L = await import(path.join(ROOT, "scripts/correction-relay-live.mjs"));
const G = await import(path.join(ROOT, "scripts/crux-gate-live.mjs"));
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `p6rd-${n}-`));
const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d).sort() : null);
const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : null);
const guarded = typeof L.checkRunDay === "function";
const states = typeof L.ledgerRefusal === "function";   // #250: the marker's pre-reservation state
const torn = typeof L.MARKER_TORN === "string";          // #255: the torn state and the first-message tail
const sha = (f) => (fs.existsSync(f) ? createHash("sha256").update(fs.readFileSync(f)).digest("hex") : null);
const state = (f) => (fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")).state ?? "(none)") : null);
const beside = (f) => files(path.dirname(f)).filter((n) => !n.includes(".tmp-"));

// One live-path start on the fake network, as run mode calls runLive (startMarker and reserve passed), with the
// approval dated now. `env` and `reserve` can be replaced to make a start fail at a chosen point.
async function start({ outDir, startMarker = null, reserve = () => {}, env = { OMNARAI_LAB_LIVE: "1" }, resolvePreReservation = null }) {
  const loaded = L.loadSheet(ROOT), sheet = loaded.sheet;
  const reg = await L.loadRegistration(sheet, ROOT), set = await L.syntheticSet(ROOT);
  const post = await L.fakeNetwork({ T: reg.T, cases: set.cases });
  const approval = G.approvalFrom({ sheet, sheet_sha256: loaded.sheet_sha256, words: "TEST-ONLY fault case", at: new Date().toISOString() });
  const argv = ["--live", "--yes", "--experiment", sheet.study_id, "--max-usd", String(sheet.usd_cap), "--max-calls", String(sheet.max_calls)];
  const keys = { OPENAI_API_KEY: "TEST-ONLY-openai", GEMINI_API_KEY: "TEST-ONLY-gemini", DEEPSEEK_API_KEY: "TEST-ONLY-deepseek" };
  return L.runLive({ sheet, sheet_sha256: loaded.sheet_sha256, reg, cases: set.cases, approval, preregistration: { status: "registered", registered_commit_sha: "0000000", study_id: sheet.study_id },
    argv, env, keys, post, outDir, reserve, ...(guarded ? { startMarker } : {}), ...(states ? { resolvePreReservation } : {}) });
}

// P6-RD-7d's child: a live-path start that is killed (SIGKILL) inside the reservation step.
if (process.argv[2] === "--child-rd7") {
  await start({ outDir: process.argv[3], startMarker: process.argv[4], reserve: () => process.kill(process.pid, "SIGKILL") });
  process.exit(0);
}

// P6-RD-9's child: a live-path start whose ledger step confirms the $15 (a line in <ledger>), then dies (SIGKILL) inside
// the marker's rewrite to "started": the temp file is written and fsync'd, the rename never happens (B-R24-1).
if (process.argv[2] === "--child-rd9") {
  const [, , , out, marker, ledger] = process.argv;
  const rename = fs.renameSync;
  await start({ outDir: out, startMarker: marker, reserve: (u) => {
    fs.appendFileSync(ledger, `${u}\n`);   // the ledger confirmed: exit 0
    fs.renameSync = (a, b) => (path.resolve(b) === path.resolve(marker) ? process.kill(process.pid, "SIGKILL") : rename(a, b));
  } });
  process.exit(0);
}

// P6-RD-1: the process dies on its 11th call (SIGKILL from inside, as a crash or a closed terminal would).
if (process.argv[2] === "--child-rd1") {
  let n = 0;
  await L.dryRun({ outDir: process.argv[3], wrapCaller: (c) => ({ ...c, panel: c.panel, worstCaseUsd: c.worstCaseUsd, call: async (a) => { if (++n > 10) process.kill(process.pid, "SIGKILL"); return c.call(a); } }) });
  process.exit(0);
}
{
  const out = path.join(tmp("rd1"), "run");
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--child-rd1", out], { encoding: "utf8" });
  const recs = lines(path.join(out, "journal", "records.jsonl")), log = lines(path.join(out, "journal", "runlog.jsonl"));
  console.log(`P6-RD-1 process dies on call 11 of 48: signal ${r.signal}; files in --out: ${JSON.stringify(files(out))}`);
  if (recs === null) console.log("  as found: 10 calls sent and charged, no record, no RUNLOG line and no summary on disk");
  else {
    const calls = log.filter((l) => l.kind === "call");
    console.log(`  fixed: journal/records.jsonl ${recs.length} relay record(s) (${recs.map((x) => `${x.relay_id} ${x.end}`).join(", ")}); journal/runlog.jsonl ${log.length} line(s), ${calls.length} of them calls; no summary.json`);
  }
}

// P6-RD-2: an approval written on 16 Dec, used on 20 Dec (inside the 23 Dec window, on a day with no yes).
{
  const approval = { approval_words: "Yes, run it today", approved_at: "2026-12-16T09:00:00Z" };
  const p = G.checkRunAuthority({ approval, preregistration: { registered_commit_sha: "abc1234" }, registeredAt: "2026-12-15T20:00:00Z", nowIso: "2026-12-20T09:00:00Z" });
  if (guarded) p.push(...L.checkRunDay({ approval, nowIso: "2026-12-20T09:00:00Z" }));
  console.log(`P6-RD-2 approval of 16 Dec used on 20 Dec: run-mode problems ${JSON.stringify(p)}`);
  console.log(`  ${p.length === 0 ? `as found${guarded ? "" : " (no guard)"}: accepted; nothing in run mode ties the approval to the UTC day of the run` : "fixed: refused before any reservation or call"}`);
  if (guarded) {   // the Eastern-evening trap: written 18:30 Eastern on 15 Dec (23:30 UTC), used at 19:30 Eastern (00:30 UTC 16 Dec)
    const q = L.checkRunDay({ approval: { approved_at: "2026-12-15T23:30:00Z" }, nowIso: "2026-12-16T00:30:00Z" });
    console.log(`  and an approval written 18:30 Eastern 15 Dec, used 19:30 Eastern the same evening: ${q.length ? "refused (UTC day differs)" : "accepted"}`);
  }
}

// P6-RD-3: `run` started twice (a second folder after a failure), with the start marker as run mode passes it.
{
  const reserved = [], marker = path.join(tmp("rd3m"), "STARTED-correction-relay-001.json");
  let calls = 0, second = null;
  for (const n of [1, 2]) {
    try { const r = await start({ outDir: path.join(tmp(`rd3-${n}`), "run"), startMarker: marker, reserve: (usd) => reserved.push(usd) }); calls += r.calls; }
    catch (e) { second = e.message; }
  }
  const total = reserved.reduce((a, b) => a + b, 0);
  console.log(`P6-RD-3 run started twice: reservations ${JSON.stringify(reserved)} = $${total}; calls ${calls}; second start: ${second ? `"${second.slice(0, 90)}…"` : "not refused"}`);
  if (second) console.log(`  the refusal names the marker's sha256: ${second.includes(`sha256 ${sha(marker)}`)}`);
  console.log(`  ${reserved.length === 2 ? `as found${guarded ? "" : " (no guard)"}: the second start is not refused; worst case 2 x $11.76 = $23.52 > C_USD $15` : "fixed: the second start is refused before any reservation; one $15 reservation"}`);
}

// P6-RD-4: a key string appears in the 48th reply (echoed): the end-of-run files are refused after every call was made.
{
  const out = path.join(tmp("rd4"), "run");
  let err = null;
  try { await L.dryRun({ outDir: out, behave: (ctx) => (ctx.n === 48 ? { kind: "reply", text: "C01: Gate 1\nTEST-ONLY-OPENAI_API_KEY" } : null) }); } catch (e) { err = e.message; }
  const recs = lines(path.join(out, "journal", "records.jsonl")), log = lines(path.join(out, "journal", "runlog.jsonl"));
  console.log(`P6-RD-4 a key string in the last reply: error "${err}"; files in --out: ${JSON.stringify(files(out))}`);
  if (recs === null) console.log("  as found: 48 calls charged, nothing written (records, RUNLOG and summary all lost)");
  else {
    const leaked = [...fs.readFileSync(path.join(out, "journal", "records.jsonl"), "utf8"), ...fs.readFileSync(path.join(out, "journal", "runlog.jsonl"), "utf8")].join("").includes("TEST-ONLY-OPENAI_API_KEY");
    console.log(`  fixed (in part): journal kept, ${recs.length} relay record(s) and ${log.length} RUNLOG line(s), ${[...recs, ...log].filter((x) => x.kind === "withheld").length} withheld; key in journal: ${leaked}; records.json, runlog.jsonl and summary.json not written`);
  }
}

// P6-RD-5 (round 22; stub changed in round 23): the start marker is written, then the ledger refuses the reservation
// and wrote nothing (budget-preflight exit 1: blocked or unreadable). The stub throws what the real wrapper throws for
// that exit: ledgerRefusal(1) at #250, the plain Error at #247. Is a second start the same day allowed?
{
  const marker = path.join(tmp("rd5m"), "STARTED-correction-relay-001.json"), reserved = [];
  let first = null, second = null;
  const refuse = () => { throw states ? L.ledgerRefusal(1) : new Error("the budget ledger refused the reservation: nothing spent"); };
  try { await start({ outDir: path.join(tmp("rd5-1"), "run"), startMarker: marker, reserve: refuse }); } catch (e) { first = e.message; }
  const markerAfter = fs.existsSync(marker), aside = beside(marker);
  try { await start({ outDir: path.join(tmp("rd5-2"), "run"), startMarker: marker, reserve: (u) => reserved.push(u) }); } catch (e) { second = e.message; }
  console.log(`P6-RD-5 ledger refuses (exit 1, nothing written), then a retry: first "${first}"; marker left: ${markerAfter}; beside it: ${JSON.stringify(aside)}; retry ${second ? `refused "${second.slice(0, 70)}…"` : "ran"}; reservations ${JSON.stringify(reserved)}; marker now ${state(marker)}`);
  const refusedKept = aside.some((n) => /^REFUSED-correction-relay-001-\d+T?\d*Z?\.json$/.test(n));
  console.log(`  ${!guarded ? "as found (no guard): no marker; a retry runs" : markerAfter && second ? "OPEN: a start refused at the ledger (nothing spent) leaves a marker that refuses every later start; only an act can clear it" : !second && refusedKept && reserved.length === 1 ? "fixed: the refused start is kept aside as REFUSED-correction-relay-001-<stamp>.json; the retry ran with one $15 reservation" : "OPEN: unexpected (see the line above)"}`);
}

// P6-RD-6 (new, round 22): the live caller refuses before the marker (OMNARAI_LAB_LIVE unset). Is the marker written?
{
  const marker = path.join(tmp("rd6m"), "STARTED-correction-relay-001.json"), reserved = [];
  let first = null;
  try { await start({ outDir: path.join(tmp("rd6"), "run"), startMarker: marker, env: {}, reserve: (u) => reserved.push(u) }); } catch (e) { first = e.message; }
  console.log(`P6-RD-6 SPEND_REFUSED (OMNARAI_LAB_LIVE unset): error "${String(first).slice(0, 80)}…"; marker written: ${fs.existsSync(marker)}; reservations ${JSON.stringify(reserved)}`);
  console.log(`  ${!guarded ? "as found (no guard)" : !fs.existsSync(marker) && first ? "fixed: refused before the marker; the corrected command may run again" : "OPEN: the marker is written before the caller's own refusal"}`);
}

// P6-RD-7 (new, round 23): an AMBIGUOUS failure at the reservation (the ledger may hold $15) keeps the marker. Four
// ways: (a) budget-preflight exit 3 "write not confirmed", (b) the ledger step killed by a signal (status null),
// (c) a plain Error from the wrapper, (d) the runner process itself SIGKILLed inside the reservation. For each: the
// marker stays "pre-reservation"; a plain retry is refused naming the marker's sha256; a retry naming another sha256
// is refused and changes nothing. Then, for (a) only: the retry naming the right sha256 runs (one new reservation) and
// keeps the old marker as ABANDONED-…; and the now "started" marker cannot be freed by naming its sha256.
if (!states) console.log("P6-RD-7 an ambiguous failure at the reservation\n  as found (no states): the marker has no pre-reservation state; see P6-RD-5");
else {
  const ways = [["a", "ledger exit 3", () => { throw L.ledgerRefusal(3); }], ["b", "ledger step killed by a signal", () => { throw L.ledgerRefusal(null); }], ["c", "plain Error", () => { throw new Error("spawn failed"); }], ["d", "runner SIGKILLed in the reservation", null]];
  let ok = true;
  for (const [id, label, fail] of ways) {
    const dir = tmp(`rd7${id}m`), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
    let first = null, plain = null, wrong = null;
    if (fail) { try { await start({ outDir: path.join(tmp(`rd7${id}-1`), "run"), startMarker: marker, reserve: fail }); } catch (e) { first = e.message; } }
    else { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--child-rd7", path.join(tmp("rd7d-1"), "run"), marker], { encoding: "utf8" }); first = `child signal ${r.signal}`; }
    const st = state(marker), h = sha(marker);
    try { await start({ outDir: path.join(tmp(`rd7${id}-2`), "run"), startMarker: marker, reserve: (u) => reserved.push(u) }); } catch (e) { plain = e.message; }
    try { await start({ outDir: path.join(tmp(`rd7${id}-3`), "run"), startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: "0".repeat(64) }); } catch (e) { wrong = e.message; }
    const firstNames = fail ? String(first).includes(`--resolve-pre-reservation ${h}`) : null;   // (d) has no message
    const kept = st === L.MARKER_PRE && plain?.includes(h) && !!wrong && sha(marker) === h && reserved.length === 0 && (!torn || firstNames !== false);
    ok &&= kept;
    console.log(`P6-RD-7${id} ${label}: first "${String(first).slice(0, 80)}"${fail ? `; first message names the sha256 and the command: ${firstNames}` : ""}; marker ${st}, sha256 ${h?.slice(0, 12)}…; plain retry ${plain ? "refused, names the sha256: " + plain.includes(h) : "RAN"}; wrong sha256 ${wrong ? "refused" : "RAN"}; marker unchanged: ${sha(marker) === h}; beside it: ${JSON.stringify(beside(marker))}; reservations ${JSON.stringify(reserved)}`);
    if (id === "a") {
      let right = null, again = null, calls = 0;
      try { const r = await start({ outDir: path.join(tmp("rd7a-4"), "run"), startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: h }); calls = r.calls; } catch (e) { right = e.message; }
      const abandoned = beside(marker).filter((n) => n.startsWith("ABANDONED-")), h2 = sha(marker), st2 = state(marker);
      try { await start({ outDir: path.join(tmp("rd7a-5"), "run"), startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: h2 }); } catch (e) { again = e.message; }
      const resolved = !right && calls === 48 && abandoned.length === 1 && st2 === L.MARKER_STARTED && !!again && reserved.length === 1;
      ok &&= resolved;
      console.log(`  7a resolved with its sha256: ${right ? `refused "${right.slice(0, 70)}"` : `ran, ${calls} calls`}; kept aside: ${JSON.stringify(abandoned)}; marker now ${st2}; resolving the started marker by its sha256: ${again ? "refused" : "RAN"}; reservations ${JSON.stringify(reserved)}`);
    }
  }
  console.log(`  ${ok ? "fixed: every ambiguous failure keeps the marker; only the marker's own sha256 frees it, once, and a started marker is never freed" : "OPEN: see the lines above"}`);
}

// P6-RD-8 (new, round 24): a TORN start marker (its bytes are not JSON). (a) the truncated first write of a real
// pre-reservation marker; (b) an empty file. For each: a plain start is refused naming the state "torn" and the sha256 of
// the raw bytes; a wrong sha256 is refused and changes nothing; no reservation; then its own sha256 frees it: one run
// (48 calls, one $15 reservation), MARKER "started", and ABANDONED-… keeps the raw bytes (base64 decodes to them).
// (c) a STARTED marker overwritten with garbage by hand, retried into the earlier run's non-empty output folder: refused
// by the folder check before the marker is read. (d) a stray temp file from a crash between the marker's temp write and
// its link, and no marker: the start runs.
if (!torn) console.log("P6-RD-8 a torn start marker\n  as found (no torn state): a marker that does not parse counts as started and nothing frees it (Buffy A9)");
else {
  let ok = true;
  const preBytes = JSON.stringify({ study_id: "correction-relay-001", state: L.MARKER_PRE, out: "/x/run-001", written_at: "2026-12-16T01:00:00.000Z" }, null, 1) + "\n";
  for (const [id, label, bytes] of [["a", "truncated first write", preBytes.slice(0, 37)], ["b", "empty file", ""]]) {
    const dir = tmp(`rd8${id}m`), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
    fs.writeFileSync(marker, bytes);
    const h = sha(marker), st = L.readStartMarker(marker).state;
    let plain = null, wrong = null, right = null, calls = 0;
    try { await start({ outDir: path.join(tmp(`rd8${id}-1`), "run"), startMarker: marker, reserve: (u) => reserved.push(u) }); } catch (e) { plain = e.message; }
    try { await start({ outDir: path.join(tmp(`rd8${id}-2`), "run"), startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: "0".repeat(64) }); } catch (e) { wrong = e.message; }
    const unchanged = sha(marker) === h, before = reserved.length;
    try { const r = await start({ outDir: path.join(tmp(`rd8${id}-3`), "run"), startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: h }); calls = r.calls; } catch (e) { right = e.message; }
    const ab = beside(marker).filter((n) => n.startsWith("ABANDONED-"));
    const abj = ab.length === 1 ? JSON.parse(fs.readFileSync(path.join(dir, ab[0]), "utf8")) : null;
    const kept = abj ? Buffer.from(abj.torn_marker_base64 ?? "", "base64").toString("utf8") === bytes && abj.resolved_marker_sha256 === h : false;
    const good = st === L.MARKER_TORN && !!plain && plain.includes(`state ${L.MARKER_TORN}`) && plain.includes(`--resolve-pre-reservation ${h}`) && !!wrong && unchanged && before === 0 && !right && calls === 48 && kept && state(marker) === L.MARKER_STARTED && reserved.length === 1;
    ok &&= good;
    console.log(`P6-RD-8${id} ${label} (${bytes.length} bytes): read as ${st}, sha256 ${h.slice(0, 12)}…; plain start ${plain ? `refused, names "torn" and the resolve command: ${plain.includes(`state ${L.MARKER_TORN}`) && plain.includes(`--resolve-pre-reservation ${h}`)}` : "RAN"}; wrong sha256 ${wrong ? "refused" : "RAN"}; marker unchanged: ${unchanged}; reservations before the resolve ${before}; own sha256 ${right ? `refused "${right.slice(0, 60)}"` : `ran, ${calls} calls`}; kept aside ${JSON.stringify(ab)} (raw bytes kept: ${kept}, state ${abj?.state}); marker now ${state(marker)}; reservations ${JSON.stringify(reserved)}`);
  }
  { // (c) a started marker overwritten by hand, with the earlier run's output folder still there
    const dir = tmp("rd8cm"), marker = path.join(dir, "STARTED-correction-relay-001.json"), out = path.join(tmp("rd8c-1"), "run"), reserved = [];
    await start({ outDir: out, startMarker: marker, reserve: (u) => reserved.push(u) });
    fs.writeFileSync(marker, "garbage written over a started marker\n");
    const h = sha(marker); let res = null;
    try { await start({ outDir: out, startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: h }); } catch (e) { res = e.message; }
    const good = !!res && /is not empty|already exists/.test(res) && sha(marker) === h && reserved.length === 1 && beside(marker).every((n) => !n.startsWith("ABANDONED-"));
    ok &&= good;
    console.log(`P6-RD-8c a started marker overwritten by hand, resolved by its new sha256 into the run's own folder: ${res ? `refused "${res.slice(0, 70)}…"` : "RAN"}; marker unchanged: ${sha(marker) === h}; reservations ${JSON.stringify(reserved)} (the first run's only)`);
  }
  { // (d) a stray temp file from a crash inside the first write (before the link), no marker
    const dir = tmp("rd8dm"), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
    fs.writeFileSync(`${marker}.tmp-99999-abcdefgh`, preBytes.slice(0, 50));
    let err = null, calls = 0;
    try { calls = (await start({ outDir: path.join(tmp("rd8d-1"), "run"), startMarker: marker, reserve: (u) => reserved.push(u) })).calls; } catch (e) { err = e.message; }
    const good = !err && calls === 48 && reserved.length === 1 && state(marker) === L.MARKER_STARTED;
    ok &&= good;
    console.log(`P6-RD-8d a stray marker temp file, no marker: ${err ? `refused "${err.slice(0, 70)}"` : `ran, ${calls} calls`}; reservations ${JSON.stringify(reserved)}; marker now ${state(marker)}; temp file left as it was: ${fs.existsSync(`${marker}.tmp-99999-abcdefgh`)}`);
  }
  console.log(`  ${ok ? "fixed: a torn marker refuses every start until its own sha256 frees it, once, keeping its raw bytes; a corrupted started marker beside its own output folder is not freed; a stray temp file blocks nothing" : "OPEN: see the lines above"}`);
}

// P6-RD-9 (new, round 25): B-R24-1 on disk. The ledger confirmed the $15, then the process died inside the marker's
// rewrite. DL-0095: "a temp file holding "started" beside a "pre-reservation" marker, or a confirmed reservation on the
// ledger for that attempt, means milestone 3 is met as fail under DL-0092's B1, and the marker is never resolved."
if (!torn) console.log("P6-RD-9 the ledger confirmed, then a death inside the marker's rewrite\n  as found (no torn state): see P6-RD-8");
else {
  const dir = tmp("rd9m"), marker = path.join(dir, "STARTED-correction-relay-001.json"), ledger = path.join(tmp("rd9l"), "ledger.txt"), out = path.join(tmp("rd9-1"), "run");
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--child-rd9", out, marker, ledger], { encoding: "utf8" });
  const temps = files(dir).filter((n) => n.includes(".tmp-"));
  const tempStates = temps.map((n) => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")).state; } catch { return "unreadable"; } });
  const st = state(marker), h = sha(marker), confirmed = lines(ledger)?.length ?? 0;
  let plain = null, resolved = null, calls = 0;
  const reserved = [];
  try { await start({ outDir: path.join(tmp("rd9-2"), "run"), startMarker: marker, reserve: (u) => reserved.push(u) }); } catch (e) { plain = e.message; }
  try { calls = (await start({ outDir: path.join(tmp("rd9-3"), "run"), startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: h })).calls; } catch (e) { resolved = e.message; }
  console.log(`P6-RD-9 ledger confirmed, death inside the rewrite: child signal ${r.signal}; ledger lines ${confirmed}; MARKER ${st}, sha256 ${h?.slice(0, 12)}…; temp files ${JSON.stringify(tempStates)}; --out ${files(out) === null ? "not created" : JSON.stringify(files(out))}`);
  console.log(`  plain start: ${plain ? `refused "${plain.slice(0, 110)}…"` : "RAN"}; names the sha256: ${!!plain?.includes(h)}; says the ledger confirmed or a run started: ${/started|confirmed/.test(plain ?? "") && !/stopped before its reservation was confirmed/.test(plain ?? "")}`);
  console.log(`  --resolve-pre-reservation <MARKER's sha256>: ${resolved ? `refused "${resolved.slice(0, 90)}…"` : `RAN, ${calls} calls`}; new reservations ${JSON.stringify(reserved)}; total held on the ledger $${15 * confirmed + reserved.reduce((a, b) => a + b, 0)}`);
  const setUp = r.signal === "SIGKILL" && confirmed === 1 && st === L.MARKER_PRE && tempStates.includes(L.MARKER_STARTED);
  console.log(`  ${!setUp ? "OPEN: the B-R24-1 state was not produced (see the line above)" : resolved ? "fixed: a pre-reservation marker with a temp file holding started is not freed" : "as found (the page is the guard): the runner frees the marker DL-0095 says is never resolved, and a second $15 run starts; only RUN-DAY.md's resolve procedure and the curator's act stop it"}`);
}
