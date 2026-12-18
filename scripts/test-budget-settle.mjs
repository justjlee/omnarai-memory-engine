// The budget settle step (round 44, 2026-12-18): a settled reservation counts its real
// spend in place of its estimate; every rule fails toward counting the reservation in full.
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
  const r = await settleReservation({ reservation: res, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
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
  assert.equal((await settleReservation({ reservation: res, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet })).code, 0);
  assert.equal(await spentLast30DaysUsd(), 0.33);
});

test("BS-03 a second settle of the same reservation is refused and writes nothing", async () => {
  freshLedger();
  const res = await reserve(15);
  assert.equal((await settleReservation({ reservation: res, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet })).code, 0);
  const once = settles();
  for (const yes of [false, true]) {
    const r = await settleReservation({ reservation: res, realUsd: "0.05", proofPath: spendFile(0.05), yes, ...quiet });
    assert.equal(r.code, 1);
    assert.match(r.reason, /settles once/);
  }
  assert.deepEqual(settles(), once);
  assert.equal(await spentLast30DaysUsd(), 0.21);
});

test("BS-04 two settle records for one reservation (a race, or one forced in) undo each other: the reservation counts in full", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = sha("p");
  await writeSettleRecord({ reservation: res, realUsd: "0.21", proofPath: "a/spend.json", proofSha256: proof, nonce: "00000001" });
  assert.equal(await spentLast30DaysUsd(), 0.21);
  await writeSettleRecord({ reservation: res, realUsd: "0.21", proofPath: "a/spend.json", proofSha256: proof, nonce: "00000002" });
  assert.equal(settles().length, 2);
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("BS-05 settle above the reservation: the larger (the real spend) counts", async () => {
  freshLedger();
  const res = await reserve(15);
  assert.equal((await settleReservation({ reservation: res, realUsd: "18.5", proofPath: spendFile(18.5), yes: true, ...quiet })).code, 0);
  assert.equal(await spentLast30DaysUsd(), 18.5);
});

test("BS-06 settle of a missing reservation is refused, and a record forced in for one changes nothing", async () => {
  freshLedger();
  await reserve(15);
  const ghost = markerAt(new Date(), 9000000, "zzz999");
  const r = await settleReservation({ reservation: ghost, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
  assert.equal(r.code, 1);
  assert.match(r.reason, /no reservation/);
  assert.deepEqual(settles(), []);
  await writeSettleRecord({ reservation: ghost, realUsd: "0.21", proofPath: "a/spend.json", proofSha256: sha("p"), nonce: "0000000a" });
  assert.equal(await spentLast30DaysUsd(), 15);
  assert.equal(await spentLast30DaysUsd(), await spentLast30DaysUsdOnMain());
});

test("BS-07 a reservation outside the window is refused (it already counts nothing)", async () => {
  freshLedger();
  const old = markerAt(dayAgo(40), 15000000);
  seedMarker(old);
  const r = await settleReservation({ reservation: old, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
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
      const r = await settleReservation({ reservation: markers()[0], realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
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
  const good = { reservation: res, reservationMicros: 15000000, realUsd: "0.21", realMicros: 210000, proofPath: "a/spend.json", proofSha256: sha("p"), settledAt: "2026-12-18T12:00:00.000Z" };
  const at = (micros = 210000, nonce = "0000000b") => `budget/settle/${day}/${stem}__${nonce}__${micros}.json`;
  const cases = [
    ["not JSON", at(), "{not json"],
    ["duplicate key", at(), settleBody(good).replace('"schema":"budget-settle/1",', '"schema":"budget-settle/1","schema":"budget-settle/1",')],
    ["extra key", at(), settleBody(good).replace(/}$/, ',"note":"x"}')],
    ["pretty-printed", at(), JSON.stringify(JSON.parse(settleBody(good)), null, 1)],
    ["wrong schema", at(), settleBody(good).replace("budget-settle/1", "budget-settle/2")],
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
  const r = await settleReservation({ reservation: res, realUsd: "0.21", proofPath: spendFile(), log: (l) => lines.push(l) });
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
  const r = await settleReservation({ reservation: res, realUsd: "0.21", proofPath: proof, yes: true, now: new Date("2026-12-18T12:00:00.000Z"), nonce: "deadbeef", ...quiet });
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
    const r = await settleReservation({ ...args, yes: true, ...quiet });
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
    const r = await settleReservation({ reservation: res, realUsd: "0.21", proofPath: spendFile(), yes: true, ...quiet });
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
  const d = spawnSync(node, [...base, "--reservation", markerAt(new Date(), 15000000), "--real-usd", "0.21", "--proof", spendFile()], { encoding: "utf8", env });
  assert.equal(d.status, 1, d.stdout + d.stderr);
  assert.match(d.stdout, /no reservation .* inside the rolling window/);
});
