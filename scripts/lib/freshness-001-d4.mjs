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
    const who = holder ? `process ${holder.pid} (${holder.what || "unknown"}, since ${holder.at})` : "an owner whose record cannot be read";
    throw new Error(`${lockFile} is held by ${who}. Refused, so that two processes cannot bill under two guards (Deviation D4(1)). If that process is still running, wait for it. If it is not (for example the machine restarted), check that nothing is running, delete this file by hand, and start again. The harness never removes a lock itself.`);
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
  return `A ledger reservation was started${p ? ` at ${p.at} for run directory ${p.run_dir} ($${p.reserved_usd})` : ""} and its outcome was never recorded (${pendingFile}). The shared ledger may or may not hold it. Refused until the operator has checked the ledger and recorded what happened; then delete this file by hand (Deviation D4(3)). Do not retry blindly: a retry could reserve twice.`;
}

/**
 * D4(3): reserve once, with a pending record around the ledger call. `reserve({ refused })` asks the ledger and, on
 * success, writes ledger.json and the study marker; on a refusal it calls refused() (the ledger script exited non-zero,
 * so no provider call will be made; at worst the ledger over-counts, never over-spends) before stopping. Only a process
 * that dies between asking and recording leaves the pending record behind. Returns what `reserve` returns.
 */
export function reserveWithPending(pendingFile, intent, reserve) {
  fs.mkdirSync(path.dirname(pendingFile), { recursive: true });
  const fd = fs.openSync(pendingFile, "wx"); // never replaces: a pending record left by a dead process must be resolved first
  try { fs.writeSync(fd, JSON.stringify(intent, null, 1) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  const out = reserve({ refused: () => { try { fs.unlinkSync(pendingFile); } catch {} } });
  fs.unlinkSync(pendingFile); // the outcome is recorded (ledger.json and the study marker are written by `reserve`)
  return out;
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
