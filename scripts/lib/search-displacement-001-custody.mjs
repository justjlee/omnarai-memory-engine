// SEARCH DISPLACEMENT 001: spend custody (2026-12-06). Makes the code do what the registration already says
// (docs/search-displacement-001/PREREGISTRATION.md, "Implementation details" 5 and 6): ONE $10 ceiling for the study,
// ONE $10 reservation on the shared 30-day ledger through budget-preflight, and no run unless that preflight passed.
// Changes no arm, pair, judge, prompt, seed, test, verdict rule, prediction, ceiling or date.
//
// Answers Dot (OpenAI), OMN-FP-1796585618762-a5b170c9: the $10 held only inside one live in-memory guard (two
// processes, or a resumed run, each got their own $10 and their own ledger reservation), a failed ledger write was
// ignored, in-flight holds were forgotten by a crash, and a saved halt was ignored on restart.
//
// Ported from Freshness 001's Deviation D4 as revised (PR #163, commit 9917f6c, scripts/lib/freshness-001-d4.mjs):
// acquireLockD4 → acquireLock, releaseOnExit, checkPendingReservation, describeExit, ledgerExitKnown,
// reserveWithPending, parseLedgerPath, reconcilePending. Same rules; messages name this study; no Freshness imports
// (that branch is not merged). What is new here is the hold journal (D4 had no in-flight accounting to fix).
//
// Revision 2 (2026-12-06), the same correction as Freshness D4 revision 2 (PR #163, commit cc76b89), after Grok Bot
// (OMN-FP-1796588721914-67033865) and Dot (OMN-FP-1796588699010-81ed74c1, OMN-FP-1796588707193-5b661a98,
// OMN-FP-1796588717454-8a9519d9) found the ported --reconcile rule unsound: a ledger entry has no label, so each attempt
// reserves $10 plus its own random 1-999 micro-dollars and --reconcile matches that exact amount; "not reserved" needs
// 30 minutes and no ledger-writing process; "already recorded" checks the attempt; the ledger subprocess has a limit.
//
// Revision 3 (2026-12-06), the same correction as Freshness D4 revision 3 (PR #163, commit ac56334), after Cleo
// (OMN-FP-1796596433807-cee15351) and Dot (OMN-FP-1796596192374-d01d3a72, OMN-FP-1796598747740-81e84a0d): no time
// bound on a match (two clocks; the amount identifies the attempt), the ledger is listed from the day before, a ledger
// writer is looked for before the read as well as after, and "none" and errors are logged. Also findStudyEntries,
// for the K4 guard in the script (Grok Bot, OMN-FP-1796596255814-92b54901).
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const NAME = "search-displacement-001";
const CMD = "node scripts/search-displacement-001.mjs";

/** Exclusive lock: owner record complete before it is visible (link() never replaces). Never removes another's lock. */
export function acquireLock(lockFile, { pid = process.pid, what = "this run", now = () => new Date() } = {}) {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  const token = randomBytes(12).toString("hex");
  const tmp = `${lockFile}.${pid}.${token}.tmp`;
  const fd = fs.openSync(tmp, "wx");
  try { fs.writeSync(fd, JSON.stringify({ pid, token, at: now().toISOString(), what }) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try {
    fs.linkSync(tmp, lockFile);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let h = null;
    try { h = JSON.parse(fs.readFileSync(lockFile, "utf8")); } catch {}
    if (!h || !Number.isInteger(h.pid)) throw new Error(`${lockFile} is held by an owner whose record cannot be read. Refused, so that two processes cannot spend under two guards. Have the curator confirm that no ${NAME} process is running (\`ps -ax | grep ${NAME}\` shows none) before deleting the file by hand. The script never removes a lock itself.`);
    throw new Error(`${lockFile} is held by process ${h.pid} (${h.what || "unknown"}, since ${h.at}). Refused, so that two processes cannot spend under two guards. If it is still running, wait for it. If not (\`ps -p ${h.pid} -o pid=,args=\` prints nothing, or a process that is not ${NAME}), delete this file by hand and start again. The script never removes a lock itself.`);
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

export function releaseOnExit(releases, proc = process) {
  const all = () => { for (const r of releases) { try { r(); } catch {} } };
  proc.on("exit", all);
  for (const [sig, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) proc.on(sig, () => { all(); proc.exit(code); });
  return all;
}

export function describeExit(exit) {
  if (!exit) return "unknown";
  if (exit.error) return `a failure to start or finish it (${exit.error})`;
  if (exit.signal) return `termination by ${exit.signal}, with no status`;
  return `status ${exit.status}`;
}
/** Only exit 0 is a known outcome ("reserved"). budget-preflight exits 1 both when it refused before writing and
 *  when its write failed (which may still have committed); a killed child has no status. */
export const ledgerExitKnown = (r) => Boolean(r) && r.status === 0 && !r.signal && !r.error;

export function checkPendingReservation(pendingFile) {
  if (!fs.existsSync(pendingFile)) return null;
  let p = null;
  try { p = JSON.parse(fs.readFileSync(pendingFile, "utf8")); } catch {}
  const seen = p?.ledger_exit ? ` The ledger script's exit was ${describeExit(p.ledger_exit)}.` : "";
  return `A ledger reservation was started${p ? ` at ${p.at} ($${p.reserved_usd})` : ""} and its outcome was never recorded (${pendingFile}).${seen} The shared ledger may or may not hold it. Refused. Do not retry, and do not edit or delete this file: run \`${CMD} --reconcile\`, which reads the ledger without writing to it and resolves this file by a fixed rule, or stops and says why.`;
}

/** Reserve once, with a pending record around the ledger call. ask() returns spawnSync's result; record() writes the
 *  reservation record. Anything but exit 0 keeps the pending record and returns { ok: false }: the caller stops. */
export function reserveWithPending(pendingFile, intent, ask, record) {
  fs.mkdirSync(path.dirname(pendingFile), { recursive: true });
  const fd = fs.openSync(pendingFile, "wx");
  try { fs.writeSync(fd, JSON.stringify(intent, null, 1) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  const r = ask();
  if (!ledgerExitKnown(r)) {
    const ledger_exit = { status: r?.status ?? null, signal: r?.signal ?? null, error: r?.error ? String(r.error.message || r.error) : null, seen_at: new Date().toISOString() };
    fs.writeFileSync(pendingFile, JSON.stringify({ ...intent, ledger_exit }, null, 1) + "\n");
    return { ok: false, message: `The shared ledger's answer is not known (${describeExit(ledger_exit)}): it may have refused before writing, or its write may have failed after committing. ${pendingFile} is kept, so no later paid start can reserve again until it is resolved. Nothing has been sent to any model. Next: run \`${CMD} --reconcile\`.` };
  }
  const rec = record();
  fs.unlinkSync(pendingFile);
  return { ok: true, rec };
}

/** The shared ledger names each entry budget/spend/<day>/<ISO stamp, : and . as ->__<rand>__<micro-dollars>.json. */
export function parseLedgerPath(pathname) {
  const m = String(pathname || "").match(/budget\/spend\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z__[^_]*__(\d+)\.json$/);
  if (!m) return null;
  return { pathname, at: `${m[2]}T${m[3]}:${m[4]}:${m[5]}.${m[6]}Z`, micros: Number(m[7]), usd: Number(m[7]) / 1e6 };
}
const sameMicros = (a, b) => Number.isFinite(Number(a)) && Math.round(Number(a) * 1e6) === Math.round(Number(b) * 1e6);

/** Revision 2: this attempt's own ledger amount, base plus 1-999 micro-dollars, never one an earlier attempt used. */
export function newLedgerAmount(baseUsd, usedAmounts = []) {
  const used = new Set(usedAmounts.map((u) => Math.round(Number(u) * 1e6) % 1000));
  for (let i = 0; i < 1000; i++) {
    const nonce = 1 + (randomBytes(2).readUInt16BE(0) % 999);
    if (!used.has(nonce)) return { nonce, ledger_usd: Number((baseUsd + nonce / 1e6).toFixed(6)) };
  }
  throw new Error("no unused reservation amount is left; the curator must look at the reservation log");
}
export function usedLedgerAmounts(logFile) {
  if (!fs.existsSync(logFile)) return [];
  const out = [];
  for (const l of fs.readFileSync(logFile, "utf8").split("\n")) { try { const o = JSON.parse(l); if (o.ledger_usd) out.push(o.ledger_usd); } catch {} }
  return out;
}
/** Is any ledger-writing process (budget-preflight.mjs) running on this machine? true | false | null (unknown). */
export function ledgerWriterRunning() {
  const r = spawnSync("ps", ["-ax", "-o", "pid=,command="], { encoding: "utf8" });
  if (r.status !== 0 || typeof r.stdout !== "string") return null;
  return r.stdout.split("\n").some((l) => l.includes("budget-preflight.mjs"));
}
export const RECONCILE_MIN_AGE_MS = 30 * 60 * 1000;
export const RECONCILE_DAYS_BEFORE = 1;
export const RECONCILE_DAYS_AFTER = 1; // revision 4: the listing runs one UTC day past "now"

/** K4 (Grok Bot): ledger entries that can only be this study's reservations: base plus 1 to 999 micro-dollars. No other
 *  script reserves such an amount (they reserve whole cents). Returns the parsed entries, oldest first. */
export function findStudyEntries(names, baseUsd) {
  const lo = Math.round(baseUsd * 1e6) + 1, hi = Math.round(baseUsd * 1e6) + 999;
  return [...new Map((names || []).map(parseLedgerPath).filter((x) => x && x.micros >= lo && x.micros <= hi).map((x) => [x.pathname, x])).values()].sort((a, b) => a.at.localeCompare(b.at));
}

/** Freshness D4 revision 3's fixed rule, for this study (no study marker: ledger.json is the one record). Reads the
 *  ledger through listLedger(days) (must throw if unreadable), never writes it. Decisions: already-recorded (ledger.json
 *  names this attempt) | reserved (exactly one entry of this attempt's exact amount, listed from the UTC day before the
 *  attempt, at any stamp) | stop (unreadable, two entries, another ledger.json, under 30 min, a ledger writer running
 *  before or after the read, or an unexpected error) | not-reserved. Every decision, "none" included, is appended to
 *  logFile with the attempt's amount, so it is never reused. */
export async function reconcilePending(opts) {
  try { return await reconcileOnce(opts); } catch (e) {
    const message = `--reconcile failed unexpectedly (${e?.message || e}). ${opts.pendingFile} is kept, if it exists. Contact the curator; do not start a paid run.`;
    try { fs.mkdirSync(path.dirname(opts.logFile), { recursive: true }); fs.appendFileSync(opts.logFile, JSON.stringify({ at: (opts.now || (() => new Date()))().toISOString(), decision: "stop", error: true, message }) + "\n"); } catch {}
    return { decision: "stop", message, error: true };
  }
}
async function reconcileOnce({ pendingFile, ledgerFile, logFile, listLedger, now = () => new Date(), writerRunning = ledgerWriterRunning }) {
  if (!fs.existsSync(pendingFile)) {
    const message = "No pending reservation: nothing to reconcile.";
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, JSON.stringify({ at: now().toISOString(), decision: "none", ledger_usd: null, attempt_at: null, message }) + "\n");
    return { decision: "none", message };
  }
  let p; try { p = JSON.parse(fs.readFileSync(pendingFile, "utf8")); } catch { p = null; }
  const done = (decision, message, extra = {}) => {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, JSON.stringify({ at: now().toISOString(), decision, ledger_usd: p?.ledger_usd ?? null, attempt_at: p?.at ?? null, message, ...extra }) + "\n");
    return { decision, message, ...extra };
  };
  const at = Date.parse(p?.at);
  if (!p || !Number.isFinite(at) || !(p.reserved_usd > 0)) return done("stop", `${pendingFile} cannot be read as a pending reservation. It is kept. The curator must check the ledger by hand before anything else runs.`);
  if (!(p.ledger_usd > 0)) return done("stop", `${pendingFile} names no ledger amount (an older script wrote it), so its entry cannot be identified. It is kept. The curator decides.`);
  if (fs.existsSync(ledgerFile)) {
    let rec = null; try { rec = JSON.parse(fs.readFileSync(ledgerFile, "utf8")); } catch {}
    if (!(rec && sameMicros(rec.ledger_usd, p.ledger_usd))) return done("stop", `${ledgerFile} exists but does not record this attempt ($${p.ledger_usd}). ${pendingFile} is kept. The curator decides.`);
    fs.unlinkSync(pendingFile);
    return done("already-recorded", `Already recorded in ${ledgerFile}. Pending file removed. Start the run again: it will not reserve a second time.`);
  }
  const writerBefore = writerRunning(); // revision 3: looked for BEFORE the read, so an empty read cannot race a writer
  // Revision 4 (Dot, OMN-FP-1796606218808-0552cd9b; same fix as Freshness D4 revision 4): the days are fixed AFTER that
  // look and run one UTC day past now, so a write stamped just past midnight UTC is listed. A day change past the listed
  // days before the last look is a stop (checked below), never "not reserved".
  const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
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
    fs.mkdirSync(path.dirname(ledgerFile), { recursive: true });
    fs.writeFileSync(ledgerFile, JSON.stringify({ reserved_usd: p.reserved_usd, ledger_usd: p.ledger_usd, at: matches[0].at, label: NAME, ledger_entry: matches[0].pathname, reconciled_at: now().toISOString() }, null, 1) + "\n");
    fs.unlinkSync(pendingFile);
    return done("reserved", `The ledger holds this attempt's reservation (${matches[0].pathname}). Recorded in ${ledgerFile}; pending file removed. Start the run again: it will not reserve a second time.`, { ledger_entry: matches[0].pathname });
  }
  const age = now().getTime() - at;
  if (age < RECONCILE_MIN_AGE_MS) return done("stop", `No ledger entry carries this attempt's amount ($${p.ledger_usd}) yet, but the attempt is only ${Math.round(age / 60_000)} min old. ${pendingFile} is kept. Run --reconcile again after ${new Date(at + RECONCILE_MIN_AGE_MS).toISOString()}.`);
  const why = (w) => (w ? "a ledger-writing process (budget-preflight.mjs) was running on this machine" : "this machine's process list could not be read");
  if (writerBefore !== false) return done("stop", `No ledger entry carries this attempt's amount, but when the ledger was read ${why(writerBefore)}, so a write could have landed after the read. ${pendingFile} is kept.`);
  const writerAfter = writerRunning();
  if (writerAfter !== false) return done("stop", `No ledger entry carries this attempt's amount, but ${why(writerAfter)} after the read, so a late write cannot be ruled out. ${pendingFile} is kept.`);
  const today = utcDay(now().getTime());
  if (!days.includes(today)) return done("stop", `The UTC day changed to ${today} while the ledger was being checked, past the days that were listed (${days[0]} to ${days[days.length - 1]}). ${pendingFile} is kept. Run --reconcile again.`, { listed_days: days });
  fs.unlinkSync(pendingFile);
  return done("not-reserved", `No ledger entry carries this attempt's amount ($${p.ledger_usd}), the attempt is ${Math.round(age / 60_000)} min old, and no ledger-writing process is running: nothing was reserved. Pending file removed. A new attempt will use a different amount.`);
}

/** The ledger subprocess gets only what it needs: no I_ACCEPT_SPEND, no --i-accept-spend, so exit 0 means "recorded". */
export function reservationEnv(parentEnv, keys) {
  const env = Object.fromEntries(["PATH", "HOME", "TMPDIR", "SystemRoot", "NODE_OPTIONS"].filter((k) => parentEnv[k] != null).map((k) => [k, parentEnv[k]]));
  env.BLOB_READ_WRITE_TOKEN = keys.BLOB_READ_WRITE_TOKEN;
  env.PRIVATE_BLOB_READ_WRITE_TOKEN = keys.PRIVATE_BLOB_READ_WRITE_TOKEN;
  return env;
}

/**
 * Hold journal (new). Every SpendGuard hold is written, and fsynced, BEFORE its request is sent; every settlement after.
 * On restart, a hold with no settlement is charged at its full reserved worst case, which is SpendGuard's own rule for
 * an outcome that is not known (utility-v2-core settle, outcome "unknown"). The journal, not spend.json, is the total.
 */
export function openJournal(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // a crash can leave a torn last line: start on a fresh line so the next record stays whole
  if (fs.existsSync(file)) { const s = fs.readFileSync(file, "utf8"); if (s && !s.endsWith("\n")) fs.appendFileSync(file, "\n"); }
  const write = (o) => { const fd = fs.openSync(file, "a"); try { fs.writeSync(fd, JSON.stringify(o) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } };
  let n = 0;
  const pid = process.pid;
  return {
    hold: (usd, model) => { const id = `${pid}-${Date.now()}-${n++}`; write({ t: "hold", id, usd, model, at: new Date().toISOString() }); return id; },
    settle: (id, usd, outcome = "ok") => write({ t: "settle", id, usd, outcome, at: new Date().toISOString() }),
    write,
  };
}
export function readJournal(file) {
  const holds = new Map(), settled = new Map(), overrunEvents = [];
  if (fs.existsSync(file)) for (const l of fs.readFileSync(file, "utf8").split("\n")) {
    if (!l.trim()) continue;
    let o; try { o = JSON.parse(l); } catch { continue; } // a torn last line from a crash: its hold, if any, was written whole before
    if (o.t === "hold") holds.set(o.id, o); else if (o.t === "settle") settled.set(o.id, o); else if (o.t === "overrun") overrunEvents.push(o);
  }
  const orphans = [...holds.values()].filter((h) => !settled.has(h.id));
  const settledUsd = [...settled.values()].reduce((s, x) => s + (Number(x.usd) || 0), 0);
  // DEVIATIONS 5 (Dot, round 6): an overrun is durable in the journal. A recorded "overrun" event counts, and so does a
  // settlement billed above its own hold whose overrun event never got written (a crash between the two lines).
  const overruns = overrunEvents.map((o) => ({ id: o.id, model: o.model, hold_usd: Number(o.hold_usd), billed_usd: Number(o.billed_usd), at: o.at, source: "journal" }));
  for (const [id, st] of settled) {
    const h = holds.get(id);
    if (h && Number(st.usd) > Number(h.usd) + 1e-9 && !overruns.some((o) => o.id === id)) overruns.push({ id, model: h.model, hold_usd: Number(h.usd), billed_usd: Number(st.usd), at: st.at, source: "settle-above-hold" });
  }
  return { holds: holds.size, orphans, settledUsd, overruns };
}
/** Restore the study's guard state: journal total (orphans charged and recorded as settled "orphaned"), never below
 *  spend.json's. The run is halted if spend.json says so OR the journal holds any overrun (DEVIATIONS 5: spend.json is
 *  written after the journal, so a crash between them must not forget a halt). Returns { spentUsd, halted, orphans,
 *  overruns }. */
export function restoreCustody({ journalFile, prior }) {
  const j = readJournal(journalFile);
  if (j.orphans.length) { const jr = openJournal(journalFile); for (const o of j.orphans) jr.settle(o.id, o.usd, "orphaned"); }
  const journalTotal = j.settledUsd + j.orphans.reduce((s, o) => s + (Number(o.usd) || 0), 0);
  return { spentUsd: Math.max(prior?.spent_usd || 0, journalTotal), halted: Boolean(prior?.halted) || j.overruns.length > 0, orphans: j.orphans, overruns: j.overruns };
}
