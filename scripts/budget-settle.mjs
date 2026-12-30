// Settle one budget reservation with the run's REAL spend (round 44, 2026-12-18;
// the curator's policy, xz, 18 Dec 2026, relay #34; round 46 fix of Dot's R46-F1/F2/F3).
//
// A local run reserves its estimate before it spends (scripts/budget-preflight.mjs), keeps
// the reservation marker's pathname, and writes it into its spend file as "reservation".
// Once the run is over, the operator names that one reservation marker, the run's own spend
// file and the curator's decision-log entry for this settle. The rolling 30-day window then
// counts the real spend in place of the reservation (api/_budget.js, "Settle records").
//
//   node scripts/budget-settle.mjs --reservation <budget/spend/…json> --proof <path/to/spend.json> --dl DL-#### [--decision-log <path>] [--real-usd <decimal>] [--yes]
//
// The curator's policy, enforced here and again by the window reader:
//   Q1 the amount is the spend file's `spent_usd`, and the spend file must be the
//      reservation's own: the strict parser refuses any duplicate key, needs exactly one
//      top-level `spent_usd` (a plain non-negative decimal number token) and a top-level
//      `reservation` equal to --reservation. The amount is that token's exact text, rounded
//      UP to whole microdollars, never lower. --real-usd is optional: when given it is only
//      a cross-check and must agree with the file as an exact decimal (NOTE 3: "0.21" and
//      "0.210" agree; "0.2099999" and "0.21" do not).
//   Q2 a curator act: the decision-log entry --dl (in --decision-log, default
//      governance/decision-log.md of this checkout; with --yes only that canonical file) must
//      exist once and carry exactly one structured, affirmative line (round 47, Dot R47-F1)
//        SETTLE-AUTHORIZE: {"reservation":"…","spend_sha256":"…","amount_usd":"0.21","decision":"authorize"}
//      bound to this reservation's pathname, the spend file's sha256 and the amount (prose,
//      a declined decision or a malformed line is refused); the record carries an
//      act whose mac (HMAC-SHA256 under a key derived from INGEST_SECRET, the curator's
//      credential) covers the reservation, its amount, the sha256, the real amount and the DL.
//      Without INGEST_SECRET in the environment, refused.
//   Q3 only paid-run reservations: the marker's body must say kind "study".
//   Q4 no corrections: a reservation with any settle record already is refused.
//
// DEFAULT IS A READ-ONLY DRY RUN: it reads the ledger, checks every rule, prints the
// window before and after, and writes nothing. Only --yes writes the settle record,
// once, then reads the ledger back to confirm it.
//
// Exit 0 = dry run passed, or the record was written and read back; 1 = refused
// (nothing written); 2 = usage (nothing written); 3 = the write was attempted and not
// confirmed (it may or may not have landed: read the ledger before any retry).
//
// It touches the ledger the environment points at. Requires PRIVATE_BLOB_READ_WRITE_TOKEN
// for the real store; under scripts/lib/register-mem-blob.mjs it only ever sees the
// in-memory store. The policy and the options the curator did not choose:
// docs/budget-settle/README.md.

import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  windowLedger, settleLedger, parseMarker, parseSettlePathname, usdToMicrosCeil, readMarkerKind, parseSpendReport,
  sameDecimal, sha256Hex, settleActKey, settleActMac, buildSettleRecord, writeSettleRecord, SETTLE_KIND, DL_RE,
  parseSettleAuthorization, SETTLE_AUTHORIZE_PREFIX, SETTLE_AUTHORIZE_DECISION,
} from "../api/_budget.js";

const usd = (micros) => `$${(micros / 1e6).toFixed(6)}`;
export const DEFAULT_DECISION_LOG = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "governance", "decision-log.md");

/**
 * R46-F3 + R47-F1 (writer side): the decision-log entry `dl` must appear exactly once as a heading
 * ("## DL-#### ...") and its section must carry exactly ONE structured, affirmative authorization line,
 * at column 0:
 *   SETTLE-AUTHORIZE: {"reservation":"…","spend_sha256":"…","amount_usd":"0.21","decision":"authorize"}
 * parsed strictly (parseSettleAuthorization: duplicate keys, BOM, trailing content, unknown or missing keys
 * refused; decision exactly "authorize"), and bound to this reservation pathname, this spend file's sha256
 * and this amount (exact decimal). Prose is never read as an authorization: a section that only describes
 * the settle, or declines it, is refused, whatever details it repeats. Any other line of the section that
 * contains "SETTLE-AUTHORIZE" (indented, quoted, in a list item, a second line) refuses too.
 * Returns null when the entry authorizes this settle, else the reason.
 */
export function decisionLogNames(text, { dl, reservation, proofSha256, realUsd }) {
  if (typeof text !== "string") return "the decision log cannot be read";
  const lines = text.split("\n");
  const heads = [];
  lines.forEach((l, i) => { if (new RegExp(`^## ${dl}(?![0-9])`).test(l)) heads.push(i); });
  if (heads.length !== 1) return `${dl} ${heads.length ? "appears more than once" : "is not an entry"} in the decision log`;
  let end = heads[0] + 1;
  while (end < lines.length && !/^## /.test(lines[end])) end++;
  const section = lines.slice(heads[0], end);
  const mentions = section.filter((l) => l.includes("SETTLE-AUTHORIZE"));
  if (mentions.length === 0) return `${dl} carries no SETTLE-AUTHORIZE line: a description of a settle (or a declined one) is not the curator's authorization`;
  if (mentions.length > 1) return `${dl} carries ${mentions.length} SETTLE-AUTHORIZE lines: an entry authorizes one settle with exactly one line`;
  const line = mentions[0];
  if (!line.startsWith(SETTLE_AUTHORIZE_PREFIX)) return `${dl}'s SETTLE-AUTHORIZE line is not at the start of its line in the form "${SETTLE_AUTHORIZE_PREFIX}{…}"`;
  const auth = parseSettleAuthorization(line.slice(SETTLE_AUTHORIZE_PREFIX.length));
  if (!auth.ok) {
    const why = auth.reason === "not-authorize"
      ? `its decision is not exactly "${SETTLE_AUTHORIZE_DECISION}" (a declined or other decision is never an act)`
      : `it is not a valid authorization (${auth.reason})`;
    return `${dl}'s SETTLE-AUTHORIZE line refuses: ${why}`;
  }
  const missing = [];
  if (auth.reservation !== reservation) missing.push("the reservation pathname");
  if (auth.spendSha256 !== proofSha256) missing.push("the spend file's sha256");
  if (!sameDecimal(auth.amountUsd, realUsd)) missing.push(`the amount ${realUsd}`);
  return missing.length ? `${dl}'s SETTLE-AUTHORIZE does not name ${missing.join(", ")}: it is not the curator's act for this settle` : null;
}

/** R47-F1 (untrusted records): the decision log --yes may use, the checkout's own governance/decision-log.md. */
export function isCanonicalDecisionLog(p) {
  try { return fs.realpathSync(p) === fs.realpathSync(DEFAULT_DECISION_LOG); } catch { return false; }
}

/**
 * The whole settle step. Returns { code, ... } and never exits; the CLI below maps code to the exit status.
 * `log` receives each printed line. `realUsd` is optional (a cross-check against the spend file).
 * `env` supplies INGEST_SECRET (the act key); `decisionLogPath` the decision log to check --dl against.
 */
export async function settleReservation({ reservation, realUsd, proofPath, dl, decisionLogPath = DEFAULT_DECISION_LOG, yes = false, now = new Date(), nonce, log = console.log, env = process.env }) {
  const refuse = (reason) => { log(`[settle] REFUSED: ${reason}. Nothing was written.`); return { code: 1, reason }; };

  const marker = parseMarker(reservation);
  if (!marker) return refuse(`"${reservation}" is not a reservation marker pathname (budget/spend/<day>/<ts>__<rand>__<micros>.json)`);
  // Q2: a curator act names a decision-log number.
  if (typeof dl !== "string" || !DL_RE.test(dl)) return refuse(`--dl ${dl === undefined ? "is missing" : `"${dl}" is not a decision-log number`}: a settle needs the curator's decision (DL-####)`);
  if (realUsd !== undefined && usdToMicrosCeil(realUsd) === null) return refuse(`--real-usd "${realUsd}" is not a plain decimal amount in dollars`);

  // Q1: the amount comes from the run's own spend file, parsed strictly.
  if (typeof proofPath !== "string" || !proofPath.trim()) return refuse("--proof is not a file path");
  let proofBytes;
  try { proofBytes = fs.readFileSync(proofPath); } catch (e) { return refuse(`the proof file cannot be read (${e.code || e.message})`); }
  const proofText = proofBytes.toString("utf8");
  if (!Buffer.from(proofText, "utf8").equals(proofBytes)) return refuse("the proof file is not UTF-8 text (it must be the run's spend.json)");
  const proofSha256 = sha256Hex(proofBytes);
  const rep = parseSpendReport(proofText);
  if (!rep.ok) {
    const why = {
      "too-large": "is too large for a spend report", "not-json": "is not JSON", "not-an-object": "is not a JSON object", "too-deep": "is nested too deeply",
      "duplicate-key": "has a duplicate key (an ambiguous spend report)", "no-spent-usd": "has no spent_usd",
      "malformed-spent-usd": "has a spent_usd that is not a plain, non-negative decimal number",
      "no-reservation": "names no reservation (the run must write its reservation pathname into its spend.json)",
      "malformed-reservation": "names a reservation that is not a marker pathname",
    }[rep.reason] || rep.reason;
    return refuse(`the proof file ${why} (it must be this run's own spend.json)`);
  }
  // R46-F1: the spend file is this reservation's own.
  if (rep.reservation !== reservation) return refuse(`the proof file is the spend report of ${rep.reservation}, not of ${reservation}: a settle takes only the reservation's own spend file`);
  const realText = rep.spentText;
  const realMicros = rep.spentMicros;
  // NOTE 3: exact decimal agreement.
  if (realUsd !== undefined && !sameDecimal(realUsd, realText)) {
    return refuse(`--real-usd ${realUsd} differs from the proof file's spent_usd ${realText}; the amount is the file's, never another, and a cross-check must agree exactly`);
  }

  // R46-F3: the curator's act.
  const actKey = settleActKey(env);
  if (!actKey) return refuse("INGEST_SECRET (the curator's credential) is not set, so no curator act can be made");
  let logText;
  try { logText = fs.readFileSync(decisionLogPath, "utf8"); } catch (e) { return refuse(`the decision log cannot be read (${e.code || e.message})`); }
  const notAct = decisionLogNames(logText, { dl, reservation, proofSha256, realUsd: realText });
  if (notAct) return refuse(notAct);

  let before;
  try { before = await windowLedger(); } catch (e) { return refuse(`the ledger cannot be read (${String(e?.message || e)}), so nothing can be checked`); }

  if (!before.markers.has(reservation)) return refuse(`no reservation ${reservation} inside the rolling window`);
  // Q4: no corrections.
  const naming = before.records.filter((r) => parseSettlePathname(r.pathname)?.reservation === reservation);
  if (naming.length) return refuse(`${reservation} already has ${naming.length} settle record(s) (${naming.map((r) => r.pathname).join(", ")}); a reservation settles once, with no correction`);
  // Q3: only paid-run reservations (one body read of the marker).
  const kind = await readMarkerKind(before.markerUrls.get(reservation));
  if (kind !== SETTLE_KIND) return refuse(`${reservation} is ${kind === null ? "a marker whose body cannot be read or names no kind" : `a "${kind}" marker`}; only a paid-run reservation (kind "${SETTLE_KIND}") may be settled`);

  const n = nonce || randomBytes(4).toString("hex");
  const actedAt = now.toISOString();
  const actMac = settleActMac({ reservation, reservationMicros: marker.micros, proofSha256, realUsd: realText, realMicros, dl, actedAt }, actKey);
  const args = { reservation, proofPath, proofText, dl, actedAt, actMac, now, nonce: n, actKey };
  // The window after, computed by the same rule the ledger applies, on the exact record that would be written.
  let planned;
  try { planned = buildSettleRecord(args); } catch (e) { return refuse(String(e?.message || e)); }
  const kinds = new Map(before.kinds);
  kinds.set(reservation, kind);
  const afterSettle = settleLedger(before.markers, [...before.records, planned], kinds, { actKey });
  const afterMicros = before.markerMicros + afterSettle.adjustMicros;
  if (!afterSettle.settled.some((s) => s.settle === planned.pathname)) {
    const why = afterSettle.ignored.filter((i) => i.pathname === planned.pathname).map((i) => i.reason).join(", ");
    return refuse(`the record would not be counted (${why || "unknown"})`);
  }

  log(`[settle] reservation   ${reservation} (${usd(marker.micros)}, kind "${kind}")`);
  log(`[settle] real spend    spent_usd ${realText} from the proof file -> ${realMicros} microdollars (${usd(realMicros)}), counted in its place`);
  log(`[settle] proof         ${proofPath} sha256 ${proofSha256} (names this reservation)`);
  log(`[settle] curator act   ${dl} (names this reservation, sha256 and amount), mac ${actMac.slice(0, 12)}…`);
  log(`[settle] window before ${usd(before.totalMicros)} (${before.markers.size} markers, ${before.settle.settled.length} settled, ${before.settle.conflicts.length} in conflict)`);
  log(`[settle] window after  ${usd(afterMicros)}`);

  if (!yes) {
    log(`[settle] DRY RUN: nothing written. Re-run with --yes to write ${planned.pathname}.`);
    return { code: 0, dryRun: true, before: before.totalMicros, after: afterMicros, plannedPath: planned.pathname, proofSha256, realMicros };
  }

  let written;
  try {
    written = await writeSettleRecord(args);
  } catch (e) {
    log(`[settle] NOT CONFIRMED: the write failed (${String(e?.message || e)}); it may or may not have landed. Read the ledger before any retry.`);
    return { code: 3, reason: "write-failed" };
  }
  let check;
  try { check = await windowLedger(); } catch (e) {
    log(`[settle] NOT CONFIRMED: wrote ${written.pathname} but the ledger cannot be read back (${String(e?.message || e)}).`);
    return { code: 3, reason: "readback-failed", pathname: written.pathname };
  }
  const settledNow = check.settle.settled.find((s) => s.reservation === reservation);
  if (!settledNow || settledNow.settle !== written.pathname) {
    const why = check.settle.ignored.filter((i) => parseSettlePathname(i.pathname)?.reservation === reservation).map((i) => `${i.pathname}: ${i.reason}`);
    log(`[settle] NOT CONFIRMED: ${written.pathname} was written but the ledger does not count it${why.length ? ` (${why.join("; ")})` : " (not listed yet)"}. The reservation counts at least in full.`);
    return { code: 3, reason: "not-counted", pathname: written.pathname };
  }
  log(`[settle] WRITTEN and read back: ${written.pathname}. Window now ${usd(check.totalMicros)}.`);
  return { code: 0, dryRun: false, before: before.totalMicros, after: check.totalMicros, pathname: written.pathname, proofSha256, realMicros };
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const reservation = arg("--reservation"), proofPath = arg("--proof"), dl = arg("--dl");
  const hasReal = process.argv.includes("--real-usd"), realUsd = hasReal ? arg("--real-usd") : undefined;
  const hasLog = process.argv.includes("--decision-log"), decisionLogPath = hasLog ? arg("--decision-log") : DEFAULT_DECISION_LOG;
  const bad = (v) => !v || v.startsWith("--");
  if (bad(reservation) || bad(proofPath) || bad(dl) || (hasReal && bad(realUsd)) || (hasLog && bad(decisionLogPath))) {
    console.error("usage: budget-settle.mjs --reservation <budget/spend/…json> --proof <path/to/spend.json> --dl DL-#### [--decision-log <path>] [--real-usd <decimal>] [--yes]");
    process.exit(2);
  }
  const yes = process.argv.includes("--yes");
  // R47-F1 (untrusted records): --decision-log is for dry runs and rehearsals; a write takes only the checkout's own log.
  if (yes && !isCanonicalDecisionLog(decisionLogPath)) {
    console.log(`[settle] REFUSED: --yes takes the curator's act only from the canonical decision log (${DEFAULT_DECISION_LOG}), not from ${decisionLogPath}. Nothing was written.`);
    process.exit(1);
  }
  const r = await settleReservation({ reservation, realUsd, proofPath, dl, decisionLogPath, yes });
  process.exit(r.code);
}
