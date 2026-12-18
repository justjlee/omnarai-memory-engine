// Settle one budget reservation with the run's REAL spend (round 44, 2026-12-18;
// the curator's policy, xz, 18 Dec 2026, relay #34).
//
// A local run reserves its estimate before it spends (scripts/budget-preflight.mjs).
// Once it is over, the operator names that one reservation marker, the run's own spend
// file and the curator decision that allows the settle. The rolling 30-day window then
// counts the real spend in place of the reservation (api/_budget.js, "Settle records").
//
//   node scripts/budget-settle.mjs --reservation <budget/spend/…json> --proof <path/to/spend.json> --dl DL-#### [--real-usd <decimal>] [--yes]
//
// The curator's policy, enforced here and again by the window reader:
//   Q1 the amount is the spend file's `spent_usd` (a finite, non-negative JSON number),
//      rounded UP to whole microdollars, never lower. --real-usd is optional: when given
//      it is only a cross-check, and any difference from the file refuses.
//   Q2 --dl names the curator's decision-log entry (DL-####); without it, refused.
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
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  windowLedger, settleLedger, parseMarker, parseSettlePathname, usdToMicrosCeil, spentUsdToDecimal, readMarkerKind,
  writeSettleRecord, settleBody, SETTLE_PREFIX, SETTLE_KIND, DL_RE,
} from "../api/_budget.js";

const usd = (micros) => `$${(micros / 1e6).toFixed(6)}`;

/**
 * The whole settle step. Returns { code, ... } and never exits; the CLI below maps code to the exit status.
 * `log` receives each printed line. `realUsd` is optional (a cross-check against the spend file).
 */
export async function settleReservation({ reservation, realUsd, proofPath, dl, yes = false, now = new Date(), nonce, log = console.log }) {
  const refuse = (reason) => { log(`[settle] REFUSED: ${reason}. Nothing was written.`); return { code: 1, reason }; };

  const marker = parseMarker(reservation);
  if (!marker) return refuse(`"${reservation}" is not a reservation marker pathname (budget/spend/<day>/<ts>__<rand>__<micros>.json)`);
  // Q2: a curator act.
  if (typeof dl !== "string" || !DL_RE.test(dl)) return refuse(`--dl ${dl === undefined ? "is missing" : `"${dl}" is not a decision-log number`}: a settle needs the curator's decision (DL-####)`);
  if (realUsd !== undefined && usdToMicrosCeil(realUsd) === null) return refuse(`--real-usd "${realUsd}" is not a plain decimal amount in dollars`);

  // Q1: the amount comes from the run's own spend file.
  if (typeof proofPath !== "string" || !proofPath.trim()) return refuse("--proof is not a file path");
  let proofBytes;
  try { proofBytes = fs.readFileSync(proofPath); } catch (e) { return refuse(`the proof file cannot be read (${e.code || e.message})`); }
  const proofSha256 = createHash("sha256").update(proofBytes).digest("hex");
  let proof;
  try { proof = JSON.parse(proofBytes.toString("utf8")); } catch { return refuse("the proof file is not JSON (it must be the run's spend.json)"); }
  if (!proof || typeof proof !== "object" || Array.isArray(proof) || !Object.hasOwn(proof, "spent_usd")) return refuse("the proof file has no spent_usd (it must be the run's spend.json)");
  const proofSpentUsd = proof.spent_usd;
  const realText = spentUsdToDecimal(proofSpentUsd);
  if (realText === null) return refuse(`the proof file's spent_usd (${JSON.stringify(proofSpentUsd)}) is not a finite, non-negative amount in plain decimal dollars`);
  const realMicros = usdToMicrosCeil(realText);
  if (realUsd !== undefined && usdToMicrosCeil(realUsd) !== realMicros) {
    return refuse(`--real-usd ${realUsd} (${usd(usdToMicrosCeil(realUsd))}) differs from the proof file's spent_usd ${realText} (${usd(realMicros)}); the amount is the file's, never another`);
  }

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
  const plannedPath = `${SETTLE_PREFIX}${marker.day}/${marker.stem}__${n}__${realMicros}.json`;
  // The window after, computed by the same rule the ledger applies, on the exact record that would be written.
  const plannedBody = settleBody({
    reservation, reservationMicros: marker.micros, realUsd: realText, realMicros,
    proofPath, proofSha256, proofSpentUsd, dl, settledAt: now.toISOString(),
  });
  const kinds = new Map(before.kinds);
  kinds.set(reservation, kind);
  const afterSettle = settleLedger(before.markers, [...before.records, { pathname: plannedPath, body: plannedBody }], kinds);
  const afterMicros = before.markerMicros + afterSettle.adjustMicros;
  if (!afterSettle.settled.some((s) => s.settle === plannedPath)) {
    const why = afterSettle.ignored.filter((i) => i.pathname === plannedPath).map((i) => i.reason).join(", ");
    return refuse(`the record would not be counted (${why || "unknown"})`);
  }

  log(`[settle] reservation   ${reservation} (${usd(marker.micros)}, kind "${kind}")`);
  log(`[settle] real spend    spent_usd ${realText} from the proof file -> ${realMicros} microdollars (${usd(realMicros)}), counted in its place`);
  log(`[settle] proof         ${proofPath} sha256 ${proofSha256}`);
  log(`[settle] decision      ${dl}`);
  log(`[settle] window before ${usd(before.totalMicros)} (${before.markers.size} markers, ${before.settle.settled.length} settled, ${before.settle.conflicts.length} in conflict)`);
  log(`[settle] window after  ${usd(afterMicros)}`);

  if (!yes) {
    log(`[settle] DRY RUN: nothing written. Re-run with --yes to write ${plannedPath}.`);
    return { code: 0, dryRun: true, before: before.totalMicros, after: afterMicros, plannedPath, proofSha256, realMicros };
  }

  let written;
  try {
    written = await writeSettleRecord({ reservation, proofSpentUsd, proofPath, proofSha256, dl, now, nonce: n });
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
  const bad = (v) => !v || v.startsWith("--");
  if (bad(reservation) || bad(proofPath) || bad(dl) || (hasReal && bad(realUsd))) {
    console.error("usage: budget-settle.mjs --reservation <budget/spend/…json> --proof <path/to/spend.json> --dl DL-#### [--real-usd <decimal>] [--yes]");
    process.exit(2);
  }
  const r = await settleReservation({ reservation, realUsd, proofPath, dl, yes: process.argv.includes("--yes") });
  process.exit(r.code);
}
