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
import { randomBytes } from "node:crypto";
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
    return { ok: false, message: `The shared ledger's answer is not known (${describeExit(ledger_exit)}): it may have refused before writing, or its write may have failed after committing. ${pendingFile} is kept, so no later paid start can reserve again until it is resolved. Nothing has been sent to any model. Next: wait 5 minutes, then run \`${CMD} --reconcile\`.` };
  }
  const rec = record();
  fs.unlinkSync(pendingFile);
  return { ok: true, rec };
}

/** The shared ledger names each entry budget/spend/<day>/<ISO stamp, : and . as ->__<rand>__<micro-dollars>.json. */
export function parseLedgerPath(pathname) {
  const m = String(pathname || "").match(/budget\/spend\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z__[^_]+__(\d+)\.json$/);
  if (!m) return null;
  return { pathname, at: `${m[2]}T${m[3]}:${m[4]}:${m[5]}.${m[6]}Z`, usd: Number(m[7]) / 1e6 };
}
export const RECONCILE_MIN_AGE_MS = 5 * 60 * 1000;
export const RECONCILE_WINDOW_MS = 15 * 60 * 1000;

/** D4's fixed rule, unchanged: reads the ledger through listLedger(days) (must throw if unreadable), never writes it.
 *  already-recorded | reserved (exactly one entry of the amount, -60 s..+15 min) | stop (2+ entries, unreadable,
 *  or none yet and under 5 min old) | not-reserved (none, older). Every decision is appended to logFile. */
export async function reconcilePending({ pendingFile, ledgerFile, logFile, listLedger, now = () => new Date() }) {
  const done = (decision, message, extra = {}) => {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, JSON.stringify({ at: now().toISOString(), decision, message, ...extra }) + "\n");
    return { decision, message, ...extra };
  };
  if (!fs.existsSync(pendingFile)) return { decision: "none", message: "No pending reservation: nothing to reconcile." };
  let p; try { p = JSON.parse(fs.readFileSync(pendingFile, "utf8")); } catch { p = null; }
  const at = Date.parse(p?.at);
  if (!p || !Number.isFinite(at) || !(p.reserved_usd > 0)) return done("stop", `${pendingFile} cannot be read as a pending reservation. It is kept. The curator must check the ledger by hand before anything else runs.`);
  if (fs.existsSync(ledgerFile)) {
    let rec = null; try { rec = JSON.parse(fs.readFileSync(ledgerFile, "utf8")); } catch {}
    if (rec && rec.reserved_usd === p.reserved_usd && Date.parse(rec.at) >= at) { fs.unlinkSync(pendingFile); return done("already-recorded", `Already recorded in ${ledgerFile}. Pending file removed.`); }
  }
  const days = [...new Set([new Date(at - 60_000).toISOString().slice(0, 10), new Date(at + RECONCILE_WINDOW_MS).toISOString().slice(0, 10)])];
  let names;
  try { names = await listLedger(days); } catch (e) { return done("stop", `The shared ledger could not be read (${e?.message || e}). ${pendingFile} is kept. Try again later; do not start a paid step.`); }
  const matches = names.map(parseLedgerPath).filter(Boolean)
    .filter((x) => Math.round(x.usd * 1e6) === Math.round(p.reserved_usd * 1e6))
    .filter((x) => { const t = Date.parse(x.at); return t >= at - 60_000 && t <= at + RECONCILE_WINDOW_MS; });
  if (matches.length > 1) return done("stop", `${matches.length} ledger entries of $${p.reserved_usd} in the window (${matches.map((m) => m.pathname).join(", ")}). ${pendingFile} is kept. The curator decides which is this study's.`, { matches: matches.map((m) => m.pathname) });
  if (matches.length === 1) {
    fs.mkdirSync(path.dirname(ledgerFile), { recursive: true });
    fs.writeFileSync(ledgerFile, JSON.stringify({ reserved_usd: p.reserved_usd, at: matches[0].at, label: NAME, ledger_entry: matches[0].pathname, reconciled_at: now().toISOString() }, null, 1) + "\n");
    fs.unlinkSync(pendingFile);
    return done("reserved", `The ledger holds this reservation (${matches[0].pathname}). Recorded in ${ledgerFile}; pending file removed. Start the run again.`, { ledger_entry: matches[0].pathname });
  }
  const age = now().getTime() - at;
  if (age < RECONCILE_MIN_AGE_MS) return done("stop", `No ledger entry yet, but the pending record is only ${Math.round(age / 1000)} s old. ${pendingFile} is kept. Run --reconcile again after ${new Date(at + RECONCILE_MIN_AGE_MS).toISOString()}.`);
  fs.unlinkSync(pendingFile);
  return done("not-reserved", `The ledger holds no $${p.reserved_usd} entry in the window: nothing was reserved. Pending file removed.`);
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
  const holds = new Map(), settled = new Map();
  if (fs.existsSync(file)) for (const l of fs.readFileSync(file, "utf8").split("\n")) {
    if (!l.trim()) continue;
    let o; try { o = JSON.parse(l); } catch { continue; } // a torn last line from a crash: its hold, if any, was written whole before
    if (o.t === "hold") holds.set(o.id, o); else if (o.t === "settle") settled.set(o.id, o);
  }
  const orphans = [...holds.values()].filter((h) => !settled.has(h.id));
  const settledUsd = [...settled.values()].reduce((s, x) => s + (Number(x.usd) || 0), 0);
  return { holds: holds.size, orphans, settledUsd };
}
/** Restore the study's guard state: journal total (orphans charged and recorded as settled "orphaned"), never below
 *  spend.json's, and a saved halt stays a halt. Returns { spentUsd, halted, orphans }. */
export function restoreCustody({ journalFile, prior }) {
  const j = readJournal(journalFile);
  if (j.orphans.length) { const jr = openJournal(journalFile); for (const o of j.orphans) jr.settle(o.id, o.usd, "orphaned"); }
  const journalTotal = j.settledUsd + j.orphans.reduce((s, o) => s + (Number(o.usd) || 0), 0);
  return { spentUsd: Math.max(prior?.spent_usd || 0, journalTotal), halted: Boolean(prior?.halted), orphans: j.orphans };
}
