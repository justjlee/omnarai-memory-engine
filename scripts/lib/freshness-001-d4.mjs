// FRESHNESS 001 — Deviation D4 (2026-12-06): make D3(3)'s one-reservation and one-process guards atomic, and let
// D3(6)'s run-day report read the judge stage. Registration: docs/freshness-001-preregistration.md, "Deviations", D4.
// Additive, like D2 and D3: this module imports the registered modules and the D3 module unchanged and changes no arm,
// question, consumer, judge, comparison, test, verdict rule, prompt, seed, ceiling, study day or the operator's
// same-day yes. Every guard here only STOPS a run earlier or REPORTS more.
//
//   D4(1) atomic locks. D3's lock opened the file with "wx" and wrote the owner afterwards, so a contender in that
//         window read an empty file, took it for stale and replaced a live lock (Omnai). Here the owner record is
//         written in full to a private temporary file and published with link(), which never replaces an existing
//         file. An existing lock is never removed by the harness: whether its holder is alive, dead or unreadable,
//         the run is refused and the message names the file and the holder, so the operator decides (a money guard
//         fails closed). Ctrl-C and termination signals release the process's own locks on the way out.
//   D4(2) one study-level lock, taken before the reservation marker is read and held until the process ends. D3
//         checked the marker, then locked only the run directory, then reserved, then wrote the marker, so two
//         processes started at once on two run directories could each reserve $30 (Cleo, of Muse; Omnai). With the
//         study lock held across check, reservation and marker write, only one paid process runs at a time.
//   D4(3) a reservation whose outcome is unknown stops the next run. A pending record is written (no-replace) before
//         the ledger is asked; it is removed only once the outcome is recorded (reserved, or refused with nothing
//         spent). If the process dies in between, the record stays and every later paid start is refused until the
//         operator has checked the shared ledger and resolved it (Omnai).
//   D4(4) the run-day report reads the judge stage too. D3(6) built the run's days from preflight, probe,
//         elicitation and consumers, so a judge transcript written after midnight UTC was invisible (Omnai). Judge
//         days are now part of the run span and a judge-only crossing is named at the top of results.md, as a
//         descriptive warning: F's old-to-new gap is fixed when F's new answers are written, so it stays as D3
//         computes it. similarity.json records no date, so it cannot be placed on a day; the report says so.
// Sources (all $0, offline): Cleo, of Muse (Meta) OMN-FP-1796580292620-d80546c9; Omnai (OpenAI)
// OMN-FP-1796580545005-c43b6840 and OMN-FP-1796580612598-5883bdd9.
//
// D4 revision (2026-12-06, after the outside reviews of fcec471: Omnai OMN-FP-1796585725720-7980bb0c, Manus
// OMN-FP-1796586512512-5dc9dc6a and OMN-FP-1796587187662-f907a321):
//   D4(3) no longer reads "nothing spent" into a non-zero ledger exit. budget-preflight.mjs exits 1 both when it
//         refused before writing AND when its write threw (which may still have committed), and a killed child has no
//         status at all, so only exit 0 is a known outcome. Any other result keeps the pending record, adds what was
//         seen to it, and stops. The operator resolves it with `--reconcile`, which reads the shared ledger (no
//         write) and decides by a fixed rule (reconcilePending below), never by hand-editing records.
//   D4(1) a lock whose owner record cannot be read now says so plainly and gives the check to make instead of a PID.
// D4 revision 2 (2026-12-06, after Grok Bot OMN-FP-1796588721914-67033865; Dot OMN-FP-1796588699010-81ed74c1,
// OMN-FP-1796588707193-5b661a98, OMN-FP-1796588717454-8a9519d9; Manus OMN-FP-1796588816347-8f03b3a6; all of 9917f6c): a ledger entry has no label, so each attempt reserves $30 plus a random 1-999
// micro-dollars and --reconcile matches that exact amount; "not reserved" needs 30 minutes AND no ledger-writing
// process on the machine; "already recorded" checks the attempt and repairs a missing study marker; the ledger
// subprocess has a time limit.
// D4 revision 3 (2026-12-06, after Cleo OMN-FP-1796596433807-cee15351, Dot OMN-FP-1796596192374-d01d3a72 and Omnai
// OMN-FP-1796596510736-503971f2, all of cc76b89): a match no longer needs a stamp within 5 minutes of the attempt (the
// two stamps come from two clocks; the amount alone identifies the attempt) and the listing starts a day earlier; a
// ledger-writing process is looked for BEFORE the ledger is read as well as after, and "not reserved" needs both
// looks to find none; "no pending reservation" and any unexpected error are logged too, and an error keeps the file.
// D4 revision 5 (2026-12-07, after Omnai OMN-FP-1796671091495-64d270d3, round 7 item 1A, of 1032e97): a hold journal.
// The spend guard's reservation for a call in flight lived only in memory and spend.json was written after the call
// settled, so a process killed after a provider had billed but before settlement forgot that call, and a restart could
// pass $30 (reproduced offline: true spend $30.009071, guard $29.998871). Now every hold is written to the run
// directory's spend-journal.jsonl, and fsynced, BEFORE its request is sent; every settlement after it. On restart a
// hold with no settlement is charged at its full worst case (SpendGuard's own rule for an outcome that is not known)
// and the journal's total, never less than spend.json's, is the run's spend; a journaled overrun keeps the run halted.
// Ported unchanged in rule from search displacement 001 (DEVIATIONS 2 and 5, PR #135, scripts/lib/
// search-displacement-001-custody.mjs). Used by freshness-001-run.mjs (callModel) and freshness-001-similarity.mjs.
// D4 revision 6 (2026-12-07, after Omnai OMN-FP-1796676102282-0c933fa2 (round 8 item 1A), Perplexity/GLM and Antigravity): the
// journal is created atomically (written whole to a private file, fsynced, then linked into place, and its folder
// fsynced), so a crash can never leave a journal whose first line, the base, is torn; every journal write checks that
// all its bytes were written (a short write is retried, a failed one stops the run before anything is sent); and a
// spend.json that records more than the journal stops the restart instead of being trusted (Omnai's two replays).
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { STUDY_DAY } from "./freshness-001-core.mjs";
import { D3_CODE_FILES, runDaysD3, checkGate, labOfLabel } from "./freshness-001-d3.mjs";

export const D4_MANIFEST = "docs/freshness-001/D4-HASHES.txt";
// D3's list, plus the D4 module and its tests. D4-HASHES.txt supersedes D3-HASHES.txt for the code check.
export const D4_CODE_FILES = Object.freeze([...D3_CODE_FILES, "scripts/lib/freshness-001-d4.mjs", "scripts/test-freshness-001-d4.mjs"]);
const dayOf = (iso) => String(iso || "").slice(0, 10);

/**
 * D4(1): take an exclusive lock at `lockFile`. The owner record is complete before it becomes visible (link() never
 * replaces). Returns a release function that removes the lock only if it still holds this owner's token.
 * Throws if any lock already exists there, naming its holder; never removes another owner's lock.
 */
export function acquireLockD4(lockFile, { pid = process.pid, what = "this run", now = () => new Date() } = {}) {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  const token = randomBytes(12).toString("hex");
  const owner = { pid, token, at: now().toISOString(), what };
  const tmp = `${lockFile}.${pid}.${token}.tmp`;
  const fd = fs.openSync(tmp, "wx");
  try { fs.writeSync(fd, JSON.stringify(owner) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try {
    fs.linkSync(tmp, lockFile);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let holder = null;
    try { holder = JSON.parse(fs.readFileSync(lockFile, "utf8")); } catch {}
    if (!holder || !Number.isInteger(holder.pid)) {
      throw new Error(`${lockFile} is held by an owner whose record cannot be read, so no process id can be given. Refused, so that two processes cannot bill under two guards (Deviation D4(1)). If this machine restarted, crashed or lost power since the lock was taken, do not delete it and start nothing: RUN-DAY.md item 7 applies. Otherwise follow the lock item in docs/freshness-001/RUN-DAY.md (its process check, \`ps -ax -o pid=,command=\` then \`grep -E '[n]ode .*scripts/freshness-001\\.mjs'\`): if it lists any process, wait and do not delete the lock; if it prints nothing, delete this file by hand and start the same step again; if the check fails, leave the lock and contact the curator. The harness never removes a lock itself.`);
    }
    throw new Error(`${lockFile} is held by process ${holder.pid} (${holder.what || "unknown"}, since ${holder.at}). Refused, so that two processes cannot bill under two guards (Deviation D4(1)). If this machine restarted, crashed or lost power since then, do not delete it and start nothing: RUN-DAY.md item 7 applies. Otherwise, if that process is still running, wait for it. If it is not (\`ps -p ${holder.pid} -o pid=,args=\` prints nothing, or prints a process that is not freshness-001), delete this file by hand and start again. The harness never removes a lock itself.`);
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    try { if (JSON.parse(fs.readFileSync(lockFile, "utf8")).token === token) fs.unlinkSync(lockFile); } catch {}
  };
}

/** D4(1): release every lock on normal exit, Ctrl-C and termination. Returns the handler (for tests). */
export function releaseOnExit(releases, proc = process) {
  const all = () => { for (const r of releases) { try { r(); } catch {} } };
  proc.on("exit", all);
  for (const [sig, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) proc.on(sig, () => { all(); proc.exit(code); });
  return all;
}

/**
 * D4(3): a reservation whose outcome was never recorded. Returns an error message if one is pending, else null.
 * Call it while holding the study lock.
 */
export function checkPendingReservation(pendingFile) {
  if (!fs.existsSync(pendingFile)) return null;
  let p = null;
  try { p = JSON.parse(fs.readFileSync(pendingFile, "utf8")); } catch {}
  const seen = p?.ledger_exit ? ` The ledger script's exit was ${describeExit(p.ledger_exit)}.` : "";
  return `A ledger reservation was started${p ? ` at ${p.at} for run directory ${p.run_dir} ($${p.reserved_usd})` : ""} and its outcome was never recorded (${pendingFile}).${seen} The shared ledger may or may not hold it. Refused (Deviation D4(3)). Do not retry, and do not edit or delete this file: run \`node scripts/freshness-001.mjs --reconcile --env-file <keys>\`, which reads the ledger without writing to it and resolves this file by a fixed rule, or stops and says why.`;
}

/** How a ledger subprocess ended, in words. `exit` is { status, signal, error } from spawnSync. */
export function describeExit(exit) {
  if (!exit) return "unknown";
  if (exit.error) return `a failure to start or finish it (${exit.error})`;
  if (exit.signal) return `termination by ${exit.signal}, with no status`;
  return `status ${exit.status}`;
}

/** D4 revision: only a ledger exit of exactly 0 is a known outcome ("reserved"). Everything else is unknown. */
export const ledgerExitKnown = (r) => Boolean(r) && r.status === 0 && !r.signal && !r.error;

/**
 * D4(3), revised: reserve once, with a pending record around the ledger call. `ask()` runs the ledger script and
 * returns spawnSync's result. On exit 0, `record()` writes ledger.json and the study marker and the pending record is
 * removed; its return value is returned as { ok: true, rec }. On any other result (exit 1 can follow a write that threw
 * but may have committed; a killed child has no status) the pending record STAYS, gains `ledger_exit`, and
 * { ok: false, message } is returned: the caller must stop. A process that dies in between also leaves it behind.
 */
export function reserveWithPending(pendingFile, intent, ask, record) {
  fs.mkdirSync(path.dirname(pendingFile), { recursive: true });
  const fd = fs.openSync(pendingFile, "wx"); // never replaces: a pending record left by a dead process must be resolved first
  try { fs.writeSync(fd, JSON.stringify(intent, null, 1) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  const r = ask();
  if (!ledgerExitKnown(r)) {
    const ledger_exit = { status: r?.status ?? null, signal: r?.signal ?? null, error: r?.error ? String(r.error.message || r.error) : null, seen_at: new Date().toISOString() };
    fs.writeFileSync(pendingFile, JSON.stringify({ ...intent, ledger_exit }, null, 1) + "\n"); // our own record: we hold the study lock
    return { ok: false, message: `The shared ledger's answer is not known (${describeExit(ledger_exit)}): it may have refused before writing, or its write may have failed after committing. ${pendingFile} is kept, so no later paid start can reserve again until this is resolved (Deviation D4(3)). Nothing has been sent to any model. Next: run \`node scripts/freshness-001.mjs --reconcile --env-file <keys>\`.` };
  }
  const rec = record();
  fs.unlinkSync(pendingFile); // the outcome is recorded (ledger.json and the study marker)
  return { ok: true, rec };
}

/**
 * D4 revision 2: the study marker records a reservation once. A second run directory is appended under second_runs,
 * as D3 does. Writing the same reservation again (same run_dir and ledger_usd) changes nothing.
 */
export function markerHolds(studyMarker, rec) {
  if (!fs.existsSync(studyMarker)) return false;
  let m; try { m = JSON.parse(fs.readFileSync(studyMarker, "utf8")); } catch { return null; } // null: unreadable
  const same = (x) => x && x.run_dir === rec.run_dir && sameMicros(x.ledger_usd, rec.ledger_usd);
  return Boolean(same(m) || (m.second_runs || []).some(same));
}
export function writeStudyMarker(studyMarker, rec) {
  if (markerHolds(studyMarker, rec)) return;
  fs.mkdirSync(path.dirname(studyMarker), { recursive: true });
  const prior = fs.existsSync(studyMarker) ? JSON.parse(fs.readFileSync(studyMarker, "utf8")) : null;
  fs.writeFileSync(studyMarker, JSON.stringify(prior ? { ...prior, second_runs: [...(prior.second_runs || []), rec] } : rec, null, 1) + "\n");
}
/** Write a known reservation where the harness keeps it: the run directory's ledger.json, then the study marker. */
export function writeReservationRecords({ runDir, studyMarker, rec }) {
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, "ledger.json"), JSON.stringify(rec, null, 1) + "\n");
  writeStudyMarker(studyMarker, rec);
  return rec;
}

// The shared ledger names each entry budget/spend/<day>/<ISO stamp with - for : and .>__<rand>__<micro-dollars>.json
// (api/_budget.js recordSpend). Parse one pathname; null if it is not a ledger entry.
export function parseLedgerPath(pathname) {
  const m = String(pathname || "").match(/budget\/spend\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z__[^_]*__(\d+)\.json$/);
  if (!m) return null;
  return { pathname, at: `${m[2]}T${m[3]}:${m[4]}:${m[5]}.${m[6]}Z`, micros: Number(m[7]), usd: Number(m[7]) / 1e6 };
}
const sameMicros = (a, b) => Number.isFinite(Number(a)) && Math.round(Number(a) * 1e6) === Math.round(Number(b) * 1e6);

/**
 * D4 revision 2 (Dot; Grok Bot): a ledger entry carries no label, so an entry of exactly $30 cannot be told from another
 * study's $30. Each reservation therefore asks the ledger for $30 plus a random number of micro-dollars (1 to 999, a
 * tenth of a cent at most), different from every earlier attempt in the reservation log. The entry's own name then
 * carries that amount, so it identifies this attempt; no other script reserves such an amount.
 */
export function newLedgerAmount(baseUsd, usedMicros = []) {
  const used = new Set(usedMicros.map((u) => Math.round(Number(u) * 1e6) % 1000));
  for (let i = 0; i < 1000; i++) {
    const nonce = 1 + (randomBytes(2).readUInt16BE(0) % 999);
    if (!used.has(nonce)) return { nonce, ledger_usd: Number((baseUsd + nonce / 1e6).toFixed(6)) };
  }
  throw new Error("no unused reservation amount is left; the curator must look at the reservation log");
}
/** Every ledger amount this study has asked for, from the reservation log (attempts and outcomes). */
export function usedLedgerAmounts(logFile) {
  if (!fs.existsSync(logFile)) return [];
  const out = [];
  for (const l of fs.readFileSync(logFile, "utf8").split("\n")) { try { const o = JSON.parse(l); if (o.ledger_usd) out.push(o.ledger_usd); } catch {} }
  return out;
}

/** Is any ledger-writing process (scripts/budget-preflight.mjs) running on this machine? true | false | null (unknown). */
export function ledgerWriterRunning() {
  const r = spawnSync("ps", ["-ax", "-o", "pid=,command="], { encoding: "utf8" });
  if (r.status !== 0 || typeof r.stdout !== "string") return null;
  return r.stdout.split("\n").some((l) => l.includes("budget-preflight.mjs"));
}

export const RECONCILE_MIN_AGE_MS = 30 * 60 * 1000; // "not reserved" is never decided sooner than this after the attempt
export const RECONCILE_DAYS_BEFORE = 1; // revision 3: the ledger is listed from this many UTC days before the attempt's day
export const RECONCILE_DAYS_AFTER = 1; // revision 4: ...and through this many UTC days after "now" (a write stamped just past midnight)
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * D4 revision 2: resolve a pending reservation by a fixed rule. Reads the ledger through `listLedger(days)` (pathnames
 * under budget/spend/<day>/ for each day given; it must throw if the ledger cannot be read) and never writes to it.
 *   1. The pending record cannot be read, or has no ledger amount (an older harness made it) → stop.
 *   2. The run directory's ledger.json names this attempt (same run directory and ledger amount) → already recorded:
 *      the study marker is written if it is missing it, then the pending file is removed. A ledger.json for another
 *      reservation → stop.
 *   3. The ledger cannot be read → stop.
 *   4. Exactly one entry of this attempt's exact amount, listed from the UTC day before the attempt's day to now, at
 *      any stamp (revision 3: the ledger's clock is not this machine's) → reserved: ledger.json and the marker are
 *      written with the entry's name, and the pending file is removed. Two or more → stop.
 *   5. None: "not reserved" only if the attempt is at least 30 minutes old AND no ledger-writing process was running
 *      on this machine just BEFORE the ledger was read nor just after (revision 3), so no write from this attempt can
 *      land after the read. Otherwise → stop, try again later.
 * Every decision is appended to `logFile`, with the attempt's ledger amount, so that amount is never reused. So are
 * "none" (no pending file) and an unexpected error, which is a stop that keeps the pending file (revision 3).
 */
export async function reconcilePending(opts) {
  try { return await reconcileOnce(opts); } catch (e) {
    const message = `--reconcile failed unexpectedly (${e?.message || e}). ${opts.pendingFile} is kept, if it exists. Contact the curator; do not start a paid step.`;
    try { fs.mkdirSync(path.dirname(opts.logFile), { recursive: true }); fs.appendFileSync(opts.logFile, JSON.stringify({ at: (opts.now || (() => new Date()))().toISOString(), decision: "stop", error: true, message }) + "\n"); } catch {}
    return { decision: "stop", message, error: true };
  }
}
async function reconcileOnce({ pendingFile, studyMarker, logFile, listLedger, now = () => new Date(), writerRunning = ledgerWriterRunning }) {
  if (!fs.existsSync(pendingFile)) {
    const message = "No pending reservation: nothing to reconcile.";
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, JSON.stringify({ at: now().toISOString(), decision: "none", ledger_usd: null, attempt_at: null, message }) + "\n");
    return { decision: "none", message };
  }
  let p;
  try { p = JSON.parse(fs.readFileSync(pendingFile, "utf8")); } catch { p = null; }
  const done = (decision, message, extra = {}) => {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, JSON.stringify({ at: now().toISOString(), decision, ledger_usd: p?.ledger_usd ?? null, attempt_at: p?.at ?? null, message, ...extra }) + "\n");
    return { decision, message, ...extra };
  };
  const at = Date.parse(p?.at);
  if (!p || !p.run_dir || !Number.isFinite(at) || !(p.reserved_usd > 0)) return done("stop", `${pendingFile} cannot be read as a pending reservation. It is kept. The curator must check the ledger by hand before anything else runs.`);
  if (!(p.ledger_usd > 0)) return done("stop", `${pendingFile} names no ledger amount (an older harness wrote it), so its entry cannot be identified. It is kept. The curator decides.`);
  const want = { run_dir: p.run_dir, ledger_usd: p.ledger_usd };
  const ledgerJson = path.join(p.run_dir, "ledger.json");
  if (fs.existsSync(ledgerJson)) {
    let rec = null; try { rec = JSON.parse(fs.readFileSync(ledgerJson, "utf8")); } catch {}
    if (!(rec && rec.run_dir === p.run_dir && sameMicros(rec.ledger_usd, p.ledger_usd))) return done("stop", `${ledgerJson} exists but does not record this attempt ($${p.ledger_usd}). ${pendingFile} is kept. The curator decides.`);
    const held = markerHolds(studyMarker, want);
    if (held === null) return done("stop", `The study marker ${studyMarker} cannot be read. ${pendingFile} is kept. The curator decides.`);
    if (!held) writeStudyMarker(studyMarker, rec);
    fs.unlinkSync(pendingFile);
    return done("already-recorded", `The reservation was already recorded in ${ledgerJson}${held ? "" : "; the study marker was missing it and now records it"}. Pending file removed. Start the same paid step again, with the same run directory: it will not reserve a second time.`, { run_dir: p.run_dir, marker_repaired: !held });
  }
  // Revision 3 (Cleo): the entry's stamp comes from the ledger server's clock and `at` from this machine's, so no time
  // bound is applied to a match: the amount alone identifies the attempt. The listing starts a full UTC day before the
  // attempt's day, so a clock difference of up to a day cannot hide the entry.
  // Revision 3 (Dot): look for a ledger-writing process BEFORE reading the ledger. Checked only after the read, a writer
  // alive during the read could commit and exit in between, and an empty listing would then be taken as final.
  const writerBefore = writerRunning();
  // Revision 4 (Dot, round 6): the days to list are fixed AFTER that first look, not before it, and run one UTC day past
  // "now", so a write stamped just after midnight UTC is listed. If the UTC day still moves past the listed days before
  // the last look (checked below), the result is a stop, never "not reserved".
  const days = [];
  const lastDay = Date.parse(utcDay(now().getTime() + RECONCILE_DAYS_AFTER * 86_400_000));
  for (let t = Date.parse(utcDay(at - RECONCILE_DAYS_BEFORE * 86_400_000)); t <= lastDay; t += 86_400_000) days.push(utcDay(t));
  let names;
  try { names = await listLedger(days); } catch (e) { return done("stop", `The shared ledger could not be read (${e?.message || e}). ${pendingFile} is kept. Try again later; do not start a paid step.`); }
  const matches = [...new Map(names.map(parseLedgerPath).filter(Boolean)
    .filter((x) => sameMicros(x.usd, p.ledger_usd))
    .map((x) => [x.pathname, x])).values()];
  if (matches.length > 1) return done("stop", `${matches.length} ledger entries carry this attempt's amount ($${p.ledger_usd}): ${matches.map((m) => m.pathname).join(", ")}. ${pendingFile} is kept. The curator decides.`, { matches: matches.map((m) => m.pathname) });
  if (matches.length === 1) {
    const rec = { reserved_usd: p.reserved_usd, ledger_usd: p.ledger_usd, at: matches[0].at, label: "freshness-001 study", run_dir: p.run_dir, ledger_entry: matches[0].pathname, reconciled_at: now().toISOString() };
    writeReservationRecords({ runDir: p.run_dir, studyMarker, rec });
    fs.unlinkSync(pendingFile);
    return done("reserved", `The ledger holds this attempt's reservation (${matches[0].pathname}). Recorded in ${ledgerJson} and the study marker; pending file removed. Start the same paid step again, with the same run directory: it will not reserve a second time.`, { ledger_entry: matches[0].pathname });
  }
  const age = now().getTime() - at;
  if (age < RECONCILE_MIN_AGE_MS) return done("stop", `No ledger entry carries this attempt's amount ($${p.ledger_usd}) yet, but the attempt is only ${Math.round(age / 60_000)} min old and a late write could still land. ${pendingFile} is kept. Run --reconcile again after ${new Date(at + RECONCILE_MIN_AGE_MS).toISOString()}.`);
  const why = (w) => (w ? "a ledger-writing process (budget-preflight.mjs) was running on this machine" : "this machine's process list could not be read");
  if (writerBefore !== false) return done("stop", `No ledger entry carries this attempt's amount, but when the ledger was read ${why(writerBefore)}, so a write could have landed after the read. ${pendingFile} is kept. Try again once no budget-preflight.mjs process is running.`, { writer_before: writerBefore, writer_after: null });
  const writerAfter = writerRunning();
  if (writerAfter !== false) return done("stop", `No ledger entry carries this attempt's amount, but ${why(writerAfter)} after the read, so a late write cannot be ruled out. ${pendingFile} is kept. Try again once no budget-preflight.mjs process is running.`, { writer_before: writerBefore, writer_after: writerAfter });
  const today = utcDay(now().getTime());
  if (!days.includes(today)) return done("stop", `The UTC day changed to ${today} while the ledger was being checked, past the days that were listed (${days[0]} to ${days[days.length - 1]}). ${pendingFile} is kept. Run --reconcile again.`, { writer_before: writerBefore, writer_after: writerAfter, listed_days: days });
  fs.unlinkSync(pendingFile);
  return done("not-reserved", `No ledger entry carries this attempt's amount ($${p.ledger_usd}), the attempt is ${Math.round(age / 60_000)} min old, and no ledger-writing process is running: nothing was reserved. Pending file removed. A new attempt will use a different amount. If the ledger had refused (for example at the ceiling), it will refuse again until there is room.`);
}

/**
 * D4(4): D3(6)'s run days, with the judge stage. Same fields as runDaysD3, plus judge_days and judge_rows_off_day.
 * A judge row off the study day is named; it does not change F's old-to-new gap.
 */
export function runDaysD4({ preflight = null, probe = null, elicF = [], elicG = [], consumers = [], judges = [] }) {
  const base = runDaysD3({ preflight, probe, elicF, elicG, consumers });
  const jd = judges.map((r) => dayOf(r.date)).filter(Boolean).sort();
  if (!jd.length) return base && { ...base, judge_days: null, judge_rows_off_day: 0, similarity_day: "not recorded" };
  const judgeDays = { first: jd[0], last: jd.at(-1) };
  const offJudges = jd.filter((d) => d !== STUDY_DAY).length;
  const first = base ? [base.first_paid_day, judgeDays.first].sort()[0] : judgeDays.first;
  const last = base ? [base.last_paid_day, judgeDays.last].sort().at(-1) : judgeDays.last;
  // D3's notes (and its "30 days old" consequence) stand as D3 wrote them; the judge note is added after, on its own terms.
  const otherNotes = base ? base.notes : first !== STUDY_DAY ? [`The first paid step ran on ${first}, not ${STUDY_DAY}.`] : [];
  const judgeNote = offJudges ? `${offJudges} of ${jd.length} judge rows were written on a day other than ${STUDY_DAY} (judge stage ${judgeDays.first} to ${judgeDays.last}). This does not change F's old-to-new gap, which is fixed on the day F's new answers were written; it is recorded so the run's days are complete (Deviation D4(4), descriptive).` : null;
  const notes = judgeNote ? [...otherNotes, judgeNote] : [...otherNotes];
  const head = base?.consequence ?? (otherNotes.length ? otherNotes.join(" ") : null);
  const consequence = [head, judgeNote].filter(Boolean).join(" ") || null;
  return {
    ...(base || { elicitation_days: { F: null, G: null }, consumer_days: null, f_old_to_new_gap_days: null, consumer_rows_off_day: 0 }),
    first_paid_day: first, last_paid_day: last,
    judge_days: judgeDays, judge_rows_off_day: offJudges, similarity_day: "not recorded",
    off_day: notes.length > 0, notes, consequence,
  };
}

/** D4(4): one descriptive line for results.md's "Run days" section. */
export function d4RunDaysLine(days) {
  if (!days) return [];
  const j = days.judge_days ? `${days.judge_days.first}–${days.judge_days.last}, ${days.judge_rows_off_day} row(s) off ${STUDY_DAY}` : "n/a";
  return [`Judges (Deviation D4(4)): ${j}. Similarity: its file records no date, so its day is not reported.`, ""];
}

export class JournalError extends Error { constructor(msg) { super(msg); this.name = "JournalError"; } }
/**
 * D4 revision 5: hold journal. Every SpendGuard hold is written, and fsynced, BEFORE its request is sent; every
 * settlement after. On restart, a hold with no settlement is charged at its full reserved worst case, which is
 * SpendGuard's own rule for an outcome that is not known (settle, outcome "unknown"). The journal, not spend.json, is
 * the total. Lines: {t:"hold",id,usd,model,at} | {t:"settle",id,usd,outcome,at} | {t:"overrun",id,model,hold_usd,billed_usd,at}
 * | {t:"base",usd,at} (spend recorded before the journal began).
 */
// Revision 6: write every byte or throw (fs.writeSync may write fewer bytes than asked; Omnai, round 8).
export function writeAll(fd, text) {
  const buf = Buffer.from(text, "utf8");
  let off = 0;
  while (off < buf.length) {
    const n = fs.writeSync(fd, buf, off, buf.length - off);
    if (!(n > 0)) throw new Error(`journal write stopped after ${off} of ${buf.length} bytes`);
    off += n;
  }
}
// Revision 7 (Omnai R6.1, round 9): a folder fsync that fails is an error, never ignored. Until one succeeds, the
// journal's directory entry is not known to be on disk, so nothing may be sent.
export function fsyncDir(dir) {
  let fd;
  try { fd = fs.openSync(dir, "r"); fs.fsyncSync(fd); }
  catch (e) { throw new JournalError(`the run folder ${dir} could not be synced to disk (${e?.code || e?.message || e}), so the hold journal is not known to be saved. Nothing was sent. Stop: do not edit, delete or recreate any file; contact the curator (D4 revision 7).`); }
  finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch {} } }
}
/** Revision 6: create the journal atomically with its first lines (the base, if any). Returns false if it exists.
 *  Revision 7: the folder is fsynced on EVERY call, including when the journal already exists, so a restart after a
 *  failed folder sync re-establishes it (or refuses again) before anything is sent; a failed write removes its tmp. */
export function createJournal(file, lines = []) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(file)) { fsyncDir(dir); return false; }
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  const fd = fs.openSync(tmp, "wx");
  try { writeAll(fd, lines.map((o) => JSON.stringify(o) + "\n").join("")); fs.fsyncSync(fd); }
  catch (e) { try { fs.closeSync(fd); } catch {} try { fs.unlinkSync(tmp); } catch {} throw e; }
  fs.closeSync(fd);
  let made = true;
  try { fs.linkSync(tmp, file); } catch (e) { if (e.code !== "EEXIST") throw e; made = false; } finally { try { fs.unlinkSync(tmp); } catch {} }
  fsyncDir(dir);
  return made;
}
export function openJournal(file) {
  createJournal(file);
  // a crash can leave a torn last line: start on a fresh line so the next record stays whole
  const s0 = fs.readFileSync(file, "utf8");
  if (s0 && !s0.endsWith("\n")) { const fd = fs.openSync(file, "a"); try { writeAll(fd, "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } }
  const write = (o) => { const fd = fs.openSync(file, "a"); try { writeAll(fd, JSON.stringify(o) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } };
  let n = 0;
  const tag = `${process.pid}-${Date.now()}-${randomBytes(3).toString("hex")}`;
  return {
    file,
    hold: (usd, model) => { const id = `${tag}-${n++}`; write({ t: "hold", id, usd, model, at: new Date().toISOString() }); return id; },
    settle: (id, usd, outcome = "ok") => write({ t: "settle", id, usd, outcome, at: new Date().toISOString() }),
    overrun: (id, model, holdUsd, billedUsd) => write({ t: "overrun", id, model, hold_usd: holdUsd, billed_usd: billedUsd, at: new Date().toISOString() }),
    write,
  };
}
export function readJournal(file) {
  const holds = new Map(), settled = new Map(), overrunEvents = [];
  let baseUsd = 0; // a {t:"base"} line: spend.json's total when the journal began (spend the journal did not see)
  if (fs.existsSync(file)) for (const l of fs.readFileSync(file, "utf8").split("\n")) {
    if (!l.trim()) continue;
    let o; try { o = JSON.parse(l); } catch { continue; } // a torn last line from a crash: its hold, if any, was written whole before
    if (o.t === "hold") holds.set(o.id, o); else if (o.t === "settle") settled.set(o.id, o); else if (o.t === "overrun") overrunEvents.push(o);
    else if (o.t === "base") baseUsd = Math.max(baseUsd, Number(o.usd) || 0);
  }
  const orphans = [...holds.values()].filter((h) => !settled.has(h.id));
  const settledUsd = baseUsd + [...settled.values()].reduce((s, x) => s + (Number(x.usd) || 0), 0);
  // An overrun is durable: a recorded "overrun" line counts, and so does a settlement above its own hold whose overrun
  // line never got written (a crash between the two lines).
  const overruns = overrunEvents.map((o) => ({ id: o.id, model: o.model, hold_usd: Number(o.hold_usd), billed_usd: Number(o.billed_usd), at: o.at, source: "journal" }));
  for (const [id, st] of settled) {
    const h = holds.get(id);
    if (h && Number(st.usd) > Number(h.usd) + 1e-9 && !overruns.some((o) => o.id === id)) overruns.push({ id, model: h.model, hold_usd: Number(h.usd), billed_usd: Number(st.usd), at: st.at, source: "settle-above-hold" });
  }
  return { holds: holds.size, orphans, settledUsd, overruns };
}
/** Restore a run directory's guard state: the journal's total (orphans charged at their hold and recorded as settled
 *  "orphaned"), never below spend.json's; halted if spend.json says so OR the journal holds any overrun. */
export function restoreCustody({ journalFile, prior }) {
  // A journal that starts after spend was already recorded (a run directory with a spend.json and no journal) first
  // records that total as its base, so the journal is the whole record from then on and an orphan adds to it.
  // Revision 6: created atomically with that base, so the base can never be torn.
  const priorUsd = Number(prior?.spent_usd) || 0;
  if (!fs.existsSync(journalFile)) createJournal(journalFile, priorUsd > 0 ? [{ t: "base", usd: priorUsd, at: new Date().toISOString(), note: "spend.json total when the journal began" }] : []);
  const j = readJournal(journalFile);
  const journalTotal = j.settledUsd + j.orphans.reduce((s, o) => s + (Number(o.usd) || 0), 0);
  // Revision 6: spend.json is written after the journal, so it can never hold more. If it does, the journal has lost
  // spend (a damaged file); refuse rather than trust either.
  if (priorUsd > journalTotal + 1e-5) throw new JournalError(`spend.json records $${priorUsd.toFixed(6)} but ${journalFile} accounts for only $${journalTotal.toFixed(6)}: the journal is incomplete or damaged. Nothing was sent. Stop: do not edit, delete or recreate either file; contact the curator (D4 revision 6).`);
  if (j.orphans.length) { const jr = openJournal(journalFile); for (const o of j.orphans) jr.settle(o.id, o.usd, "orphaned"); }
  return { spentUsd: Math.max(prior?.spent_usd || 0, journalTotal), halted: Boolean(prior?.halted) || j.overruns.length > 0, orphans: j.orphans, overruns: j.overruns };
}

// ─── Revision 8 (2026-12-08): two D3 findings by Kimi K3.1 (OMN-FP-1796720680115-60f911b7), reproduced by Claude Code on
// 5fe1e99. The D3 module is registered and stays byte-identical (D3-HASHES.txt); the paid path calls these instead.

/** The probe's money figures that the GO gate does arithmetic on. */
export const PROBE_MONEY_FIELDS = Object.freeze(["spent_so_far_usd", "projected_remaining_usd", "projected_total_usd"]);

/**
 * F3: D3's checkGate turned a missing or non-numeric figure into 0 (Number(null) is 0) and accepted negative figures,
 * so a probe.json saying GO with blank or negative dollars passed the GO gate. This runs D3's check unchanged, then,
 * for probe.json, requires every money figure to be a finite number of dollars, zero or more. Other gates: unchanged.
 */
export function checkGateD4(runDir, name) {
  const err = checkGate(runDir, name);
  if (err || name !== "probe.json") return err;
  const g = JSON.parse(fs.readFileSync(path.join(runDir, name), "utf8"));
  const bad = PROBE_MONEY_FIELDS.filter((k) => !(typeof g[k] === "number" && Number.isFinite(g[k]) && g[k] >= 0));
  if (bad.length) return `probe.json's ${bad.map((k) => `${k} (${JSON.stringify(g[k] ?? null)})`).join(", ")} must each be a finite number of dollars, zero or more. Re-run --probe; do not edit the file (Deviation D4, revision 8).`;
  return null;
}

/**
 * F2: D3(6) reports "planned raw labels that differ" between the two arms, but D3's describeExposure skipped an
 * instance whose peer arms were never requested (a baseline failure) before comparing its labels, so a planned
 * difference went uncounted. Here the raw-label comparison counts every PLANNED instance; requested instances and the
 * lab comparison (with its unknown-label count) are exactly as in D3. Descriptive only: no verdict uses these counts.
 */
export function describeExposureD4(rows, treatments) {
  const [t1, t2] = treatments;
  let planned = 0, exposed = 0, rawDiffer = 0, labsDiffer = 0, unknownLabels = 0;
  for (const r of rows) {
    if (!r.peers_shown) continue;
    planned++;
    const a = r.peers_shown[t1] || [], b = r.peers_shown[t2] || [];
    if ([...a].sort().join("|") !== [...b].sort().join("|")) rawDiffer++;
    const requested = r.status === "ok" || (r.status === "failed" && r.failed_arm && r.failed_arm !== "baseline");
    if (!requested) continue;
    exposed++;
    const labs = (xs) => xs.map((l) => { const lab = labOfLabel(l); if (!lab) unknownLabels++; return lab ?? `?${l}`; }).sort().join("|");
    if (labs(a) !== labs(b)) labsDiffer++;
  }
  return { planned_instances: planned, instances_with_peer_requests: exposed, planned_raw_labels_differ: rawDiffer, labs_differ: labsDiffer, unknown_labels: unknownLabels };
}
