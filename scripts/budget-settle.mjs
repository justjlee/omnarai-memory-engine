// Settle one budget reservation with the run's REAL spend (round 44, 2026-12-18).
//
// A local run reserves its estimate before it spends (scripts/budget-preflight.mjs).
// Once it is over, the operator names that one reservation marker, the real spend and
// the file that proves it. The rolling 30-day window then counts the real spend in
// place of the reservation (api/_budget.js, "Settle records").
//
//   node scripts/budget-settle.mjs --reservation <budget/spend/…json> --real-usd <decimal> --proof <path/to/spend.json> [--yes]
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
// in-memory store. Open questions for the curator (what file proves a real spend, who
// may settle, which markers may be settled): docs/budget-settle/README.md.

import fs from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  windowLedger, settleLedger, parseMarker, parseSettlePathname, usdToMicrosCeil, writeSettleRecord, settleBody, SETTLE_PREFIX,
} from "../api/_budget.js";

const usd = (micros) => `$${(micros / 1e6).toFixed(6)}`;

/**
 * The whole settle step. Returns { code, ... } and never exits; the CLI below maps code to the exit status.
 * `log` receives each printed line.
 */
export async function settleReservation({ reservation, realUsd, proofPath, yes = false, now = new Date(), nonce, log = console.log }) {
  const refuse = (reason) => { log(`[settle] REFUSED: ${reason}. Nothing was written.`); return { code: 1, reason }; };

  const marker = parseMarker(reservation);
  if (!marker) return refuse(`"${reservation}" is not a reservation marker pathname (budget/spend/<day>/<ts>__<rand>__<micros>.json)`);
  const realMicros = usdToMicrosCeil(realUsd);
  if (realMicros === null) return refuse(`--real-usd "${realUsd}" is not a plain decimal amount in dollars`);

  let proofBytes;
  try { proofBytes = fs.readFileSync(proofPath); } catch (e) { return refuse(`the proof file cannot be read (${e.code || e.message})`); }
  const proofSha256 = createHash("sha256").update(proofBytes).digest("hex");

  let before;
  try { before = await windowLedger(); } catch (e) { return refuse(`the ledger cannot be read (${String(e?.message || e)}), so nothing can be checked`); }

  if (!before.markers.has(reservation)) return refuse(`no reservation ${reservation} inside the rolling window`);
  const naming = before.records.filter((r) => parseSettlePathname(r.pathname)?.reservation === reservation);
  if (naming.length) return refuse(`${reservation} already has ${naming.length} settle record(s) (${naming.map((r) => r.pathname).join(", ")}); a reservation settles once`);

  const n = nonce || randomBytes(4).toString("hex");
  const plannedPath = `${SETTLE_PREFIX}${marker.day}/${marker.stem}__${n}__${realMicros}.json`;
  // The window after, computed by the same rule the ledger applies, on the exact record that would be written.
  const plannedBody = settleBody({
    reservation, reservationMicros: marker.micros, realUsd: String(realUsd), realMicros,
    proofPath, proofSha256, settledAt: now.toISOString(),
  });
  const afterSettle = settleLedger(before.markers, [...before.records, { pathname: plannedPath, body: plannedBody }]);
  const afterMicros = before.markerMicros + afterSettle.adjustMicros;

  log(`[settle] reservation   ${reservation} (${usd(marker.micros)})`);
  log(`[settle] real spend    ${realUsd} -> ${realMicros} microdollars (${usd(realMicros)}), counted in its place`);
  log(`[settle] proof         ${proofPath} sha256 ${proofSha256}`);
  try {
    const p = JSON.parse(proofBytes.toString("utf8"));
    if (p && typeof p.spent_usd === "number") {
      log(`[settle] note          the proof file says spent_usd ${p.spent_usd}${usdToMicrosCeil(String(p.spent_usd)) > realMicros ? " (ABOVE --real-usd)" : ""}; this step does not decide what proves a spend`);
    }
  } catch { /* not JSON: recorded by path and sha256 only */ }
  log(`[settle] window before ${usd(before.totalMicros)} (${before.markers.size} markers, ${before.settle.settled.length} settled)`);
  log(`[settle] window after  ${usd(afterMicros)}`);

  if (!yes) {
    log(`[settle] DRY RUN: nothing written. Re-run with --yes to write ${plannedPath}.`);
    return { code: 0, dryRun: true, before: before.totalMicros, after: afterMicros, plannedPath, proofSha256 };
  }

  let written;
  try {
    written = await writeSettleRecord({ reservation, realUsd: String(realUsd), proofPath, proofSha256, now, nonce: n });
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
    log(`[settle] NOT CONFIRMED: ${written.pathname} was written but the ledger does not count it${why.length ? ` (${why.join("; ")})` : " (not listed yet)"}. The reservation counts in full.`);
    return { code: 3, reason: "not-counted", pathname: written.pathname };
  }
  log(`[settle] WRITTEN and read back: ${written.pathname}. Window now ${usd(check.totalMicros)}.`);
  return { code: 0, dryRun: false, before: before.totalMicros, after: check.totalMicros, pathname: written.pathname, proofSha256 };
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const reservation = arg("--reservation"), realUsd = arg("--real-usd"), proofPath = arg("--proof");
  if (!reservation || !realUsd || !proofPath || reservation.startsWith("--") || realUsd.startsWith("--") || proofPath.startsWith("--")) {
    console.error("usage: budget-settle.mjs --reservation <budget/spend/…json> --real-usd <decimal> --proof <path/to/spend.json> [--yes]");
    process.exit(2);
  }
  const r = await settleReservation({ reservation, realUsd, proofPath, yes: process.argv.includes("--yes") });
  process.exit(r.code);
}
