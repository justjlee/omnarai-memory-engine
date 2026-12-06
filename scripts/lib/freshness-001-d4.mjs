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
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { STUDY_DAY } from "./freshness-001-core.mjs";
import { D3_CODE_FILES, runDaysD3 } from "./freshness-001-d3.mjs";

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
      throw new Error(`${lockFile} is held by an owner whose record cannot be read, so no process id can be given. Refused, so that two processes cannot bill under two guards (Deviation D4(1)). Do not delete it yet: stop here and have the curator confirm that no freshness-001 process is running on this machine (for example \`ps -ax | grep freshness-001\` shows none) before the file is deleted by hand. The harness never removes a lock itself.`);
    }
    throw new Error(`${lockFile} is held by process ${holder.pid} (${holder.what || "unknown"}, since ${holder.at}). Refused, so that two processes cannot bill under two guards (Deviation D4(1)). If that process is still running, wait for it. If it is not (\`ps -p ${holder.pid} -o pid=,args=\` prints nothing, or prints a process that is not freshness-001), delete this file by hand and start again. The harness never removes a lock itself.`);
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
    return { ok: false, message: `The shared ledger's answer is not known (${describeExit(ledger_exit)}): it may have refused before writing, or its write may have failed after committing. ${pendingFile} is kept, so no later paid start can reserve again until this is resolved (Deviation D4(3)). Nothing has been sent to any model. Next: wait 5 minutes, then run \`node scripts/freshness-001.mjs --reconcile --env-file <keys>\`.` };
  }
  const rec = record();
  fs.unlinkSync(pendingFile); // the outcome is recorded (ledger.json and the study marker)
  return { ok: true, rec };
}

/**
 * D4 revision: write a known reservation where the harness keeps it: the run directory's ledger.json and the study
 * marker (a second run directory is appended under second_runs, as D3 does). Used by the paid path and by --reconcile.
 */
export function writeReservationRecords({ runDir, studyMarker, rec }) {
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, "ledger.json"), JSON.stringify(rec, null, 1) + "\n");
  fs.mkdirSync(path.dirname(studyMarker), { recursive: true });
  const prior = fs.existsSync(studyMarker) ? JSON.parse(fs.readFileSync(studyMarker, "utf8")) : null;
  fs.writeFileSync(studyMarker, JSON.stringify(prior ? { ...prior, second_runs: [...(prior.second_runs || []), rec] } : rec, null, 1) + "\n");
  return rec;
}

// The shared ledger names each entry budget/spend/<day>/<ISO stamp with - for : and .>__<rand>__<micro-dollars>.json
// (api/_budget.js recordSpend). Parse one pathname; null if it is not a ledger entry.
export function parseLedgerPath(pathname) {
  const m = String(pathname || "").match(/budget\/spend\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z__[^_]+__(\d+)\.json$/);
  if (!m) return null;
  return { pathname, at: `${m[2]}T${m[3]}:${m[4]}:${m[5]}.${m[6]}Z`, usd: Number(m[7]) / 1e6 };
}

export const RECONCILE_MIN_AGE_MS = 5 * 60 * 1000; // a write sent by a dying process may land late; wait before "no entry"
export const RECONCILE_WINDOW_MS = 15 * 60 * 1000; // an entry must be written within this long after the pending record

/**
 * D4 revision: resolve a pending reservation by a fixed rule. Reads the ledger through `listLedger(days)` (pathnames
 * under budget/spend/<day>/ for each day given; it must throw if the ledger cannot be read) and never writes to it.
 *   - the run directory's ledger.json already records this reservation → it was recorded; remove the pending file.
 *   - the ledger cannot be read, or the pending record cannot be read → stop; the file stays.
 *   - exactly one ledger entry of exactly the pending amount, written from 60 s before to 15 min after the pending
 *     record → reserved: write ledger.json and the marker (with the entry's name), remove the pending file.
 *   - two or more such entries → stop; the file stays (the curator decides).
 *   - none, and the pending record is under 5 minutes old → stop; try again later.
 *   - none, and it is older → nothing was reserved: remove the pending file.
 * Every decision is appended to `logFile`. Returns { decision, message }; decision is reserved | not-reserved |
 * already-recorded | stop.
 */
export async function reconcilePending({ pendingFile, studyMarker, logFile, listLedger, now = () => new Date() }) {
  const done = (decision, message, extra = {}) => {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, JSON.stringify({ at: now().toISOString(), decision, message, ...extra }) + "\n");
    return { decision, message, ...extra };
  };
  if (!fs.existsSync(pendingFile)) return { decision: "none", message: "No pending reservation: nothing to reconcile." };
  let p;
  try { p = JSON.parse(fs.readFileSync(pendingFile, "utf8")); } catch { p = null; }
  const at = Date.parse(p?.at);
  if (!p || !p.run_dir || !Number.isFinite(at) || !(p.reserved_usd > 0)) return done("stop", `${pendingFile} cannot be read as a pending reservation. It is kept. The curator must check the ledger by hand before anything else runs.`);
  const ledgerJson = path.join(p.run_dir, "ledger.json");
  if (fs.existsSync(ledgerJson)) {
    let rec = null; try { rec = JSON.parse(fs.readFileSync(ledgerJson, "utf8")); } catch {}
    if (rec && rec.reserved_usd === p.reserved_usd && Date.parse(rec.at) >= at) {
      fs.unlinkSync(pendingFile);
      return done("already-recorded", `The reservation was already recorded in ${ledgerJson}; the process stopped just before removing the pending file. Pending file removed.`, { run_dir: p.run_dir });
    }
  }
  const days = [...new Set([new Date(at - 60_000).toISOString().slice(0, 10), new Date(at + RECONCILE_WINDOW_MS).toISOString().slice(0, 10)])];
  let names;
  try { names = await listLedger(days); } catch (e) { return done("stop", `The shared ledger could not be read (${e?.message || e}). ${pendingFile} is kept. Try again later; do not start a paid step.`); }
  const matches = names.map(parseLedgerPath).filter(Boolean)
    .filter((x) => Math.round(x.usd * 1e6) === Math.round(p.reserved_usd * 1e6))
    .filter((x) => { const t = Date.parse(x.at); return t >= at - 60_000 && t <= at + RECONCILE_WINDOW_MS; });
  if (matches.length > 1) return done("stop", `${matches.length} ledger entries of $${p.reserved_usd} were written in the window (${matches.map((m) => m.pathname).join(", ")}). ${pendingFile} is kept. The curator decides which is this study's; nothing else runs until then.`, { matches: matches.map((m) => m.pathname) });
  if (matches.length === 1) {
    const rec = { reserved_usd: p.reserved_usd, at: matches[0].at, label: "freshness-001 study", run_dir: p.run_dir, ledger_entry: matches[0].pathname, reconciled_at: now().toISOString() };
    writeReservationRecords({ runDir: p.run_dir, studyMarker, rec });
    fs.unlinkSync(pendingFile);
    return done("reserved", `The ledger holds this reservation (${matches[0].pathname}). Recorded in ${ledgerJson} and the study marker; pending file removed. The run can continue: start the same step again.`, { ledger_entry: matches[0].pathname });
  }
  const age = now().getTime() - at;
  if (age < RECONCILE_MIN_AGE_MS) return done("stop", `No ledger entry yet, but the pending record is only ${Math.round(age / 1000)} s old and a late write could still land. ${pendingFile} is kept. Run --reconcile again after ${new Date(at + RECONCILE_MIN_AGE_MS).toISOString()}.`);
  fs.unlinkSync(pendingFile);
  return done("not-reserved", `The ledger holds no $${p.reserved_usd} entry written between ${new Date(at - 60_000).toISOString()} and ${new Date(at + RECONCILE_WINDOW_MS).toISOString()}: nothing was reserved. Pending file removed. If the ledger had refused (for example the ceiling), it will refuse again until there is room.`);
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
