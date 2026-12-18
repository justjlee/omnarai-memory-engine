// The budget settle step (round 44, 2026-12-18): a settled reservation counts its real
// spend in place of its estimate; every rule fails toward counting the reservation in full.
// Round 45 (relay #34): Dot's B1-B4 + NOTE as R45-* regressions, and the curator's policy (xz, 18 Dec 2026) as POL-*.
// In-memory blob store only: nothing here can reach a real ledger.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-budget-settle.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { __reset, __dumpPrivate, __seedPrivate, __readPrivateRaw } from "@vercel/blob";
import { list, put } from "../api/_blob.js";
import {
  spentLast30DaysUsd, checkBudget, budgetStatus, settleLedger, checkSettleRecord, usdToMicrosCeil, settleBody,
  writeSettleRecord, parseMarker,
} from "../api/_budget.js";
import { preflightSpend } from "./budget-preflight.mjs";
import { settleReservation } from "./budget-settle.mjs";

// main b32e50bc3f32ca197c5806cc99889e9c36b435b6's spentLast30DaysUsd, verbatim but for its name: the reference
// the new window must equal, byte for byte, whenever no settle record changes it.
function windowDaySet() {
  const set = new Set();
  const now = Date.now();
  for (let i = 0; i < 30; i++) set.add(new Date(now - i * 86400000).toISOString().slice(0, 10));
  return set;
}
async function spentLast30DaysUsdOnMain() {
  const days = windowDaySet();
  let micros = 0;
  let cursor;
  do {
    const page = await list({ prefix: "budget/spend/", cursor, limit: 1000 });
    for (const b of page.blobs || []) {
      const parts = b.pathname.split("/");
      const day = parts[2];
      if (!days.has(day)) continue;
      const m = /__(\d+)\.json$/.exec(parts[parts.length - 1] || "");
      if (m) micros += parseInt(m[1], 10);
    }
    cursor = page.hasMore ? page.cursor : null;
  } while (cursor);
  return micros / 1e6;
}

const faults = globalThis.__MEM_BLOB__.faults;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "settle-"));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const spendFile = (spent = 0.21) => {
  const p = path.join(tmp(), "spend.json");
  fs.writeFileSync(p, JSON.stringify({ ceiling_usd: 15, spent_usd: spent, calls: 3, no_usage: 0, halted: false, by_model: {} }, null, 1));
  return p;
};
const quiet = { log: () => {} };
const settles = () => __dumpPrivate("budget/settle/");
const markers = () => __dumpPrivate("budget/spend/");
const dayAgo = (n) => new Date(Date.now() - n * 86400000);
const markerAt = (d, micros, rand = "abc123") => `budget/spend/${d.toISOString().slice(0, 10)}/${d.toISOString().replace(/[:.]/g, "-")}__${rand}__${micros}.json`;
const seedMarker = (p) => __seedPrivate(p, { at: "x", kind: "study", usd: 0 });

async function reserve(usd) {
  const before = new Set(markers());
  const r = await preflightSpend({ estUsd: usd, label: "settle test" });
  assert.equal(r.recorded, true);
  const added = markers().filter((m) => !before.has(m));
  assert.equal(added.length, 1);
  return added[0];
}
const freshLedger = () => { __reset(); delete faults.list; delete faults.put; };

test("BS-01 reserve 15 then settle 0.21: the window counts 0.21", async () => {
  freshLedger();
  const res = await reserve(15);
  assert.equal(await spentLast30DaysUsd(), 15);
  const r = await settleReservation({ dl: "DL-0001", reservation: res, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
  assert.equal(r.code, 0, JSON.stringify(r));
  assert.equal(settles().length, 1);
  assert.equal(await spentLast30DaysUsd(), 0.21);
  assert.equal((await checkBudget("council")).spent, 0.21);
  assert.equal((await budgetStatus()).spent, 0.21);
});

test("BS-02 other markers keep counting: council 0.12 + reservation 15 settled to 0.21 counts 0.33", async () => {
  freshLedger();
  seedMarker(markerAt(new Date(), 120000, "cnc001"));
  const res = await reserve(15);
  assert.equal(await spentLast30DaysUsd(), 15.12);
  assert.equal((await settleReservation({ dl: "DL-0001", reservation: res, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet })).code, 0);
  assert.equal(await spentLast30DaysUsd(), 0.33);
});

test("BS-03 a second settle of the same reservation is refused and writes nothing", async () => {
  freshLedger();
  const res = await reserve(15);
  assert.equal((await settleReservation({ dl: "DL-0001", reservation: res, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet })).code, 0);
  const once = settles();
  for (const yes of [false, true]) {
    const r = await settleReservation({ dl: "DL-0001", reservation: res, realUsd: "0.05", proofPath: spendFile(0.05), yes, ...quiet });
    assert.equal(r.code, 1);
    assert.match(r.reason, /settles once/);
  }
  assert.deepEqual(settles(), once);
  assert.equal(await spentLast30DaysUsd(), 0.21);
});

test("BS-04 two settle records for one reservation (a race, or one forced in) are a conflict: both at 0.21, the reservation counts in full", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = sha("p");
  await writeSettleRecord({ reservation: res, proofSpentUsd: 0.21, dl: "DL-0001", proofPath: "a/spend.json", proofSha256: proof, nonce: "00000001" });
  assert.equal(await spentLast30DaysUsd(), 0.21);
  await writeSettleRecord({ reservation: res, proofSpentUsd: 0.21, dl: "DL-0001", proofPath: "a/spend.json", proofSha256: proof, nonce: "00000002" });
  assert.equal(settles().length, 2);
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("BS-05 settle above the reservation: the larger (the real spend) counts", async () => {
  freshLedger();
  const res = await reserve(15);
  assert.equal((await settleReservation({ dl: "DL-0001", reservation: res, realUsd: "18.5", proofPath: spendFile(18.5), yes: true, ...quiet })).code, 0);
  assert.equal(await spentLast30DaysUsd(), 18.5);
});

test("BS-06 settle of a missing reservation is refused, and a record forced in for one changes nothing", async () => {
  freshLedger();
  await reserve(15);
  const ghost = markerAt(new Date(), 9000000, "zzz999");
  const r = await settleReservation({ dl: "DL-0001", reservation: ghost, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
  assert.equal(r.code, 1);
  assert.match(r.reason, /no reservation/);
  assert.deepEqual(settles(), []);
  await writeSettleRecord({ reservation: ghost, proofSpentUsd: 0.21, dl: "DL-0001", proofPath: "a/spend.json", proofSha256: sha("p"), nonce: "0000000a" });
  assert.equal(await spentLast30DaysUsd(), 15);
  assert.equal(await spentLast30DaysUsd(), await spentLast30DaysUsdOnMain());
});

test("BS-07 a reservation outside the window is refused (it already counts nothing)", async () => {
  freshLedger();
  const old = markerAt(dayAgo(40), 15000000);
  seedMarker(old);
  const r = await settleReservation({ dl: "DL-0001", reservation: old, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
  assert.equal(r.code, 1);
  assert.deepEqual(settles(), []);
});

test("BS-08 with no settle record the window is byte-identical to main's sum (empty, mixed, out-of-window, junk, 2,500 markers over three pages)", async () => {
  const sets = [
    [],
    [markerAt(new Date(), 120000), markerAt(dayAgo(3), 40000, "q1"), markerAt(dayAgo(29), 15000000, "r1")],
    [markerAt(dayAgo(31), 7000000, "old1"), markerAt(dayAgo(45), 1, "old2"), markerAt(new Date(), 333333, "x9")],
    ["budget/spend/2026-12-18/whatever.json", "budget/spend/not-a-day/abc__1__5.json", markerAt(new Date(), 1, "one")],
  ];
  const big = [];
  for (let i = 0; i < 2500; i++) big.push(markerAt(dayAgo(i % 35), 100003 + i * 7, `b${i}`));
  sets.push(big);
  for (const s of sets) {
    freshLedger();
    for (const p of s) seedMarker(p);
    const now = await spentLast30DaysUsd(), main = await spentLast30DaysUsdOnMain();
    assert.ok(Object.is(now, main), `${now} vs ${main}`);
    assert.equal(JSON.stringify({ v: now }), JSON.stringify({ v: main }));
  }
});

test("BS-09 fail closed: a list error on the markers or on the settle records refuses", async () => {
  for (const prefix of ["budget/spend/", "budget/settle/"]) {
    freshLedger();
    await reserve(15);
    faults.list = (p) => String(p || "").startsWith(prefix);
    try {
      await assert.rejects(spentLast30DaysUsd(), /injected list failure/);
      const b = await checkBudget("council");
      assert.equal(b.allowed, false);
      assert.equal(b.reason, "ledger-unavailable-failclosed");
      const r = await settleReservation({ dl: "DL-0001", reservation: markers()[0], realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
      assert.equal(r.code, 1);
      assert.match(r.reason, /ledger cannot be read/);
    } finally { delete faults.list; }
    assert.deepEqual(settles(), []);
  }
});

test("BS-10 a malformed settle record leaves the reservation counted in full (one row per fault)", async () => {
  freshLedger();
  const res = await reserve(15);
  const stem = parseMarker(res).stem, day = parseMarker(res).day;
  const good = { reservation: res, reservationMicros: 15000000, realUsd: "0.21", realMicros: 210000, proofPath: "a/spend.json", proofSha256: sha("p"), proofSpentUsd: 0.21, dl: "DL-0001", settledAt: "2026-12-18T12:00:00.000Z" };
  const at = (micros = 210000, nonce = "0000000b") => `budget/settle/${day}/${stem}__${nonce}__${micros}.json`;
  const cases = [
    ["not JSON", at(), "{not json"],
    ["duplicate key", at(), settleBody(good).replace('"schema":"budget-settle/2",', '"schema":"budget-settle/2","schema":"budget-settle/2",')],
    ["extra key", at(), settleBody(good).replace(/}$/, ',"note":"x"}')],
    ["pretty-printed", at(), JSON.stringify(JSON.parse(settleBody(good)), null, 1)],
    ["wrong schema", at(), settleBody(good).replace("budget-settle/2", "budget-settle/3")],
    ["pathname micros differ from body", at(200000), settleBody(good)],
    ["body micros not the ceiling of real_usd", at(200000), settleBody({ ...good, realMicros: 200000 })],
    ["reservation amount wrong", at(), settleBody({ ...good, reservationMicros: 1 })],
    ["names another reservation", at(), settleBody({ ...good, reservation: markerAt(new Date(), 15000000, "oth111") })],
    ["real_usd with an exponent", at(), settleBody({ ...good, realUsd: "2.1e-1" })],
    ["real_usd a number, not text", at(), settleBody({ ...good, realUsd: 0.21 })],
    ["proof sha256 not hex", at(), settleBody({ ...good, proofSha256: "XYZ" })],
    ["proof path empty", at(), settleBody({ ...good, proofPath: " " })],
    ["settled_at not an instant", at(), settleBody({ ...good, settledAt: "yesterday" })],
    ["malformed pathname", `budget/settle/${day}/${stem}__nothex__210000.json`, settleBody(good)],
    ["round-44 shape (schema 1, no DL, no spent_usd)", at(), JSON.stringify({ schema: "budget-settle/1", reservation: res, reservation_usd_micros: 15000000, real_usd: "0.21", real_usd_micros: 210000, proof: { path: "a/spend.json", sha256: sha("p") }, settled_at: good.settledAt })],
  ];
  const control = `budget/settle/${day}/${stem}__0000000b__210000.json`;
  assert.equal(checkSettleRecord(control, settleBody(good)).ok, true, "the control record is valid");
  for (const [name, p, body] of cases) {
    __reset();
    seedMarker(res);
    __seedPrivate(p, body);
    assert.equal(await spentLast30DaysUsd(), 15, name);
    assert.equal(checkSettleRecord(p, body).ok, false, name);
  }
  __reset(); seedMarker(res); __seedPrivate(control, settleBody(good));
  assert.equal(await spentLast30DaysUsd(), 0.21, "control");
});

test("BS-11 an unreadable settle body leaves the reservation counted in full", () => {
  const res = markerAt(new Date(), 15000000);
  const { day, stem } = parseMarker(res);
  const out = settleLedger(new Map([[res, 15000000]]), [{ pathname: `budget/settle/${day}/${stem}__0000000c__210000.json`, body: null }]);
  assert.equal(out.adjustMicros, 0);
  assert.equal(out.ignored[0].reason, "unreadable-body");
});

test("BS-12 the CLI's default is a dry run: it prints the window before and after and writes nothing", async () => {
  freshLedger();
  const res = await reserve(15);
  const lines = [];
  const r = await settleReservation({ dl: "DL-0001", reservation: res, realUsd: "0.21", proofPath: spendFile(), log: (l) => lines.push(l) });
  assert.equal(r.code, 0);
  assert.equal(r.dryRun, true);
  assert.deepEqual(settles(), []);
  assert.equal(await spentLast30DaysUsd(), 15);
  assert.ok(lines.some((l) => /window before \$15\.000000/.test(l)), lines.join("\n"));
  assert.ok(lines.some((l) => /window after  \$0\.210000/.test(l)), lines.join("\n"));
  assert.ok(lines.some((l) => /DRY RUN: nothing written/.test(l)));
});

test("BS-13 --yes writes exactly one record, whose body names the reservation, the real spend and the proof's sha256", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = spendFile();
  const r = await settleReservation({ dl: "DL-0001", reservation: res, realUsd: "0.21", proofPath: proof, yes: true, now: new Date("2026-12-18T12:00:00.000Z"), nonce: "deadbeef", ...quiet });
  assert.equal(r.code, 0);
  assert.deepEqual(settles(), [r.pathname]);
  const body = JSON.parse(__readPrivateRaw(r.pathname));
  assert.equal(body.reservation, res);
  assert.equal(body.real_usd, "0.21");
  assert.equal(body.real_usd_micros, 210000);
  assert.equal(body.proof.path, proof);
  assert.equal(body.proof.sha256, sha(fs.readFileSync(proof)));
  assert.match(r.pathname, /__deadbeef__210000\.json$/);
});

test("BS-14 refusals before any read: a bad pathname, a bad amount, a missing proof file", async () => {
  freshLedger();
  const res = await reserve(15);
  for (const [args, re] of [
    [{ reservation: "budget/spend/2026-12-18/x.json", realUsd: "0.21", proofPath: spendFile() }, /not a reservation marker/],
    [{ reservation: res, realUsd: "-0.21", proofPath: spendFile() }, /not a plain decimal/],
    [{ reservation: res, realUsd: "0.21", proofPath: path.join(tmp(), "missing.json") }, /proof file cannot be read/],
  ]) {
    const r = await settleReservation({ dl: "DL-0001", ...args, yes: true, ...quiet });
    assert.equal(r.code, 1);
    assert.match(r.reason, re);
  }
  assert.deepEqual(settles(), []);
});

test("BS-15 a failed write is reported as not confirmed (exit 3), never as written", async () => {
  freshLedger();
  const res = await reserve(15);
  faults.put = (p) => p.startsWith("budget/settle/");
  try {
    const r = await settleReservation({ dl: "DL-0001", reservation: res, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
    assert.equal(r.code, 3);
  } finally { delete faults.put; }
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("BS-16 amounts: rounded UP past six decimals, so the window never counts less than the real spend", () => {
  for (const [s, m] of [["0.21", 210000], ["15", 15000000], ["0", 0], ["0.1234561", 123457], ["0.0000001", 1], ["0.000001", 1], ["18.50", 18500000], ["0.116267", 116267]]) {
    assert.equal(usdToMicrosCeil(s), m, s);
  }
  for (const s of ["-1", "1e3", " 1", "1.", ".5", "abc", "01", "", "1,000", "Infinity", "NaN"]) assert.equal(usdToMicrosCeil(s), null, s);
});

test("BS-17 the command line: usage exits 2; a dry run on an empty in-memory ledger refuses with exit 1 and writes nothing", () => {
  const node = process.execPath;
  const base = [`--import`, `./scripts/lib/register-mem-blob.mjs`, `scripts/budget-settle.mjs`];
  const env = { ...process.env, BLOB_READ_WRITE_TOKEN: "", PRIVATE_BLOB_READ_WRITE_TOKEN: "" };
  const u = spawnSync(node, [...base, "--reservation", markerAt(new Date(), 15000000)], { encoding: "utf8", env });
  assert.equal(u.status, 2, u.stderr);
  const noDl = spawnSync(node, [...base, "--reservation", markerAt(new Date(), 15000000), "--proof", spendFile()], { encoding: "utf8", env });
  assert.equal(noDl.status, 2, "a settle without --dl is a usage error");
  const d = spawnSync(node, [...base, "--reservation", markerAt(new Date(), 15000000), "--real-usd", "0.21", "--proof", spendFile(), "--dl", "DL-0001"], { encoding: "utf8", env });
  assert.equal(d.status, 1, d.stdout + d.stderr);
  assert.match(d.stdout, /no reservation .* inside the rolling window/);
});

// ── Round 45 (Dot, OpenAI, item 5A: REJECT at 5e81778) regressions, and the curator's policy (xz, 18 Dec 2026) ──
// Each R45 test FAILS at 5e81778e02d8757a086a81110102c6ae47745502 and passes from the fix on. They use only names that
// existed at 5e81778, so the old code runs them and fails them on the finding, not on an import.
const recordAt = (res, micros, nonce = "000000a1") => { const { day, stem } = parseMarker(res); return `budget/settle/${day}/${stem}__${nonce}__${micros}.json`; };
const fieldsFor = (res, spent = 0.21, over = {}) => ({
  reservation: res, reservationMicros: parseMarker(res).micros, realUsd: String(spent), realMicros: usdToMicrosCeil(String(spent)),
  proofPath: "runs/p6/spend.json", proofSha256: sha("p"), proofSpentUsd: spent, dl: "DL-0001", settledAt: "2026-12-18T12:00:00.000Z", ...over,
});
const studyAt = (micros = 15000000, rand = "study1", p = markerAt(new Date(), micros, rand)) => { __seedPrivate(p, { at: "x", kind: "study", usd: micros / 1e6 }); return p; };

test("R45-B1 a proof sha256 given as an array (that prints as the hex) is refused: the reservation counts in full", async () => {
  freshLedger();
  const res = studyAt();
  const f = fieldsFor(res, 0.21, { proofSha256: [sha("p")] });
  __seedPrivate(recordAt(res, 210000), settleBody(f));
  const c = checkSettleRecord(recordAt(res, 210000), settleBody(f));
  assert.equal(c.ok, false);
  assert.equal(c.reason, "malformed-proof");
  assert.equal(await spentLast30DaysUsd(), 15);
  // The control: the same record with the digest as a string is counted.
  freshLedger(); studyAt(15000000, "study1", res); __seedPrivate(recordAt(res, 210000), settleBody(fieldsFor(res)));
  assert.equal(await spentLast30DaysUsd(), 0.21);
});

test("R45-B2 a conflict never counts less than the reservation or the highest valid settled amount", async () => {
  // Dot's case: the same independently valid 18.50 settle twice, distinct nonces.
  freshLedger();
  const res = studyAt();
  __seedPrivate(recordAt(res, 18500000, "000000a1"), settleBody(fieldsFor(res, 18.5)));
  assert.equal(await spentLast30DaysUsd(), 18.5, "one valid record above the reservation counts its amount");
  __seedPrivate(recordAt(res, 18500000, "000000a2"), settleBody(fieldsFor(res, 18.5)));
  assert.equal(await spentLast30DaysUsd(), 18.5, "the duplicate must not drop the count to the reservation");
  // A lower and a higher valid record: the higher counts.
  freshLedger(); studyAt(15000000, "study1", res);
  __seedPrivate(recordAt(res, 210000, "000000b1"), settleBody(fieldsFor(res, 0.21)));
  __seedPrivate(recordAt(res, 18500000, "000000b2"), settleBody(fieldsFor(res, 18.5)));
  assert.equal(await spentLast30DaysUsd(), 18.5);
  // Two valid records below the reservation, or one valid and one malformed: the reservation counts in full.
  freshLedger(); studyAt(15000000, "study1", res);
  __seedPrivate(recordAt(res, 210000, "000000c1"), settleBody(fieldsFor(res, 0.21)));
  __seedPrivate(recordAt(res, 10000, "000000c2"), settleBody(fieldsFor(res, 0.01)));
  assert.equal(await spentLast30DaysUsd(), 15);
  freshLedger(); studyAt(15000000, "study1", res);
  __seedPrivate(recordAt(res, 210000, "000000d1"), settleBody(fieldsFor(res, 0.21)));
  __seedPrivate(recordAt(res, 210000, "000000d2"), "{");
  assert.equal(await spentLast30DaysUsd(), 15);
  // The pure rule: two valid 18.50 records add 3.50 to the reservation and are reported as one conflict.
  const kinds = new Map([[res, "study"]]);
  const out = settleLedger(new Map([[res, 15000000]]), [
    { pathname: recordAt(res, 18500000, "000000e1"), body: settleBody(fieldsFor(res, 18.5)) },
    { pathname: recordAt(res, 18500000, "000000e2"), body: settleBody(fieldsFor(res, 18.5)) },
  ], kinds);
  assert.equal(out.adjustMicros, 3500000);
  assert.equal(out.conflicts.length, 1);
  assert.equal(out.settled.length, 0);
  // A record that is not valid on its own (no DL) does not raise the count, and a valid lower one does not lower it.
  const mixed = settleLedger(new Map([[res, 15000000]]), [
    { pathname: recordAt(res, 210000, "000000f1"), body: settleBody(fieldsFor(res, 0.21)) },
    { pathname: recordAt(res, 18500000, "000000f2"), body: settleBody(fieldsFor(res, 18.5, { dl: undefined })) },
  ], kinds);
  assert.equal(mixed.adjustMicros, 0);
});

test("R45-B3 the amount is the spend file's: an operator amount below it is refused, and a record carrying one is ignored", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = spendFile(0.21);
  for (const yes of [false, true]) {
    const r = await settleReservation({ dl: "DL-0001", reservation: res, realUsd: "0.01", proofPath: proof, yes, ...quiet });
    assert.equal(r.code, 1, JSON.stringify(r));
    assert.match(r.reason, /differs from the proof file's spent_usd/);
  }
  assert.deepEqual(settles(), []);
  // A record that says real 0.01 while its proof says 0.21 is ignored by the window.
  const f = fieldsFor(res, 0.21, { realUsd: "0.01", realMicros: 10000 });
  __seedPrivate(recordAt(res, 10000), settleBody(f));
  assert.equal(checkSettleRecord(recordAt(res, 10000), settleBody(f)).ok, false);
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("R45-Q3 a council marker cannot be settled: the CLI refuses and a record forced in for it is ignored", async () => {
  freshLedger();
  const council = markerAt(new Date(), 120000, "council1");
  __seedPrivate(council, { kind: "council", usd: 0.12 });
  const r = await settleReservation({ dl: "DL-0001", reservation: council, realUsd: "0", proofPath: spendFile(0), yes: true, ...quiet });
  assert.equal(r.code, 1, JSON.stringify(r));
  assert.match(r.reason, /only a paid-run reservation/);
  assert.deepEqual(settles(), []);
  __seedPrivate(recordAt(council, 0), settleBody(fieldsFor(council, 0)));
  assert.equal(await spentLast30DaysUsd(), 0.12);
});

test("R45-NOTE an impossible ISO-shaped settled_at is refused as malformed-settled-at, never thrown; spending is not paused", async () => {
  freshLedger();
  const res = studyAt();
  const f = fieldsFor(res, 0.21, { settledAt: "2026-99-18T12:00:00.000Z" });
  __seedPrivate(recordAt(res, 210000), settleBody(f));
  let c;
  assert.doesNotThrow(() => { c = checkSettleRecord(recordAt(res, 210000), settleBody(f)); });
  assert.equal(c.reason, "malformed-settled-at");
  assert.equal(await spentLast30DaysUsd(), 15);
  const b = await checkBudget("council");
  assert.equal(b.allowed, true, b.reason);
  assert.equal(b.spent, 15);
});

test("POL-Q2a a settle without a decision-log number: the CLI refuses and a record without one is ignored", async () => {
  freshLedger();
  const res = await reserve(15);
  const r = await settleReservation({ reservation: res, proofPath: spendFile(), yes: true, ...quiet });
  assert.equal(r.code, 1);
  assert.match(r.reason, /--dl is missing/);
  assert.deepEqual(settles(), []);
  const f = fieldsFor(res, 0.21, { dl: undefined });
  assert.equal(checkSettleRecord(recordAt(res, 210000), settleBody(f)).reason, "missing-or-malformed-dl");
  __seedPrivate(recordAt(res, 210000), settleBody(f));
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("POL-Q2b a malformed decision-log number: refused by the CLI, ignored by the window", async () => {
  for (const dl of ["DL-12", "dl-0001", "DL-00001", " DL-0001", "DL-0001\n", "DL 0001", "", 1, ["DL-0001"], null]) {
    freshLedger();
    const res = await reserve(15);
    const r = await settleReservation({ dl, reservation: res, proofPath: spendFile(), yes: true, ...quiet });
    assert.equal(r.code, 1, JSON.stringify(dl));
    assert.deepEqual(settles(), [], JSON.stringify(dl));
    __seedPrivate(recordAt(res, 210000), settleBody(fieldsFor(res, 0.21, { dl })));
    assert.equal(await spentLast30DaysUsd(), 15, JSON.stringify(dl));
  }
  // The control: DL-0001 written by the CLI is counted.
  freshLedger();
  const res = await reserve(15);
  assert.equal((await settleReservation({ dl: "DL-0001", reservation: res, proofPath: spendFile(), yes: true, ...quiet })).code, 0);
  assert.equal(await spentLast30DaysUsd(), 0.21);
});

test("POL-Q3 a marker that is not a paid-run reservation (council, cron, no kind, unreadable body) cannot be settled", async () => {
  for (const body of [{ kind: "council", usd: 15 }, { kind: "cron", usd: 15 }, { usd: 15 }, { kind: "Study", usd: 15 }, "{not json", "[]"]) {
    freshLedger();
    const m = markerAt(new Date(), 15000000, "mk0001");
    __seedPrivate(m, body);
    const r = await settleReservation({ dl: "DL-0001", reservation: m, proofPath: spendFile(), yes: true, ...quiet });
    assert.equal(r.code, 1, JSON.stringify(body));
    assert.match(r.reason, /only a paid-run reservation/);
    assert.deepEqual(settles(), []);
    __seedPrivate(recordAt(m, 210000), settleBody(fieldsFor(m)));
    assert.equal(await spentLast30DaysUsd(), 15, JSON.stringify(body));
  }
});

test("POL-Q1a --real-usd is only a cross-check: any difference from the spend file refuses; agreement, or no --real-usd, takes the file's amount", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = spendFile(0.21);
  for (const realUsd of ["0.22", "0.2100001", "0.2", "15"]) {
    const r = await settleReservation({ dl: "DL-0001", reservation: res, realUsd, proofPath: proof, yes: true, ...quiet });
    assert.equal(r.code, 1, realUsd);
    assert.match(r.reason, /differs from the proof file's spent_usd/, realUsd);
  }
  assert.deepEqual(settles(), []);
  for (const realUsd of ["0.21", "0.210000", undefined]) {
    const r = await settleReservation({ dl: "DL-0001", reservation: res, realUsd, proofPath: proof, ...quiet });
    assert.equal(r.code, 0, String(realUsd));
    assert.equal(r.realMicros, 210000);
    assert.equal(r.after, 210000);
  }
  const w = await settleReservation({ dl: "DL-0001", reservation: res, proofPath: proof, yes: true, nonce: "0000beef", ...quiet });
  assert.equal(w.code, 0);
  const body = JSON.parse(__readPrivateRaw(w.pathname));
  assert.equal(body.real_usd, "0.21");
  assert.equal(body.proof.spent_usd, 0.21);
  assert.equal(body.dl, "DL-0001");
  assert.equal(await spentLast30DaysUsd(), 0.21);
});

test("POL-Q1b a spend file without a usable spent_usd (missing, negative, NaN, null, text, not JSON, an array) is refused", async () => {
  freshLedger();
  const res = await reserve(15);
  const write = (text) => { const p = path.join(tmp(), "spend.json"); fs.writeFileSync(p, text); return p; };
  for (const [name, text, re] of [
    ["missing", JSON.stringify({ ceiling_usd: 15, calls: 3 }), /no spent_usd/],
    ["negative", JSON.stringify({ spent_usd: -0.21 }), /not a finite, non-negative/],
    ["NaN text", JSON.stringify({ spent_usd: "NaN" }), /not a finite, non-negative/],
    ["NaN literal", '{"spent_usd": NaN}', /not JSON/],
    ["null (what JSON.stringify makes of NaN)", JSON.stringify({ spent_usd: NaN }), /not a finite, non-negative/],
    ["a string amount", JSON.stringify({ spent_usd: "0.21" }), /not a finite, non-negative/],
    ["below a microdollar (prints with an exponent)", JSON.stringify({ spent_usd: 1e-7 }), /plain decimal/],
    ["not JSON", "spent_usd=0.21", /not JSON/],
    ["an array", "[0.21]", /no spent_usd/],
  ]) {
    const r = await settleReservation({ dl: "DL-0001", reservation: res, proofPath: write(text), yes: true, ...quiet });
    assert.equal(r.code, 1, name);
    assert.match(r.reason, re, name);
  }
  assert.deepEqual(settles(), []);
  // The window: a record whose proof.spent_usd is not a usable amount is ignored.
  for (const bad of [-0.21, "0.21", null, undefined]) {
    __reset(); seedMarker(res);
    const f = fieldsFor(res, 0.21, { proofSpentUsd: bad });
    __seedPrivate(recordAt(res, 210000), settleBody(f));
    assert.equal(await spentLast30DaysUsd(), 15, String(bad));
  }
  assert.equal(await spentLast30DaysUsd(), 15);
});
