// The budget settle step (round 44, 2026-12-18): a settled reservation counts its real
// spend in place of its estimate; every rule fails toward counting the reservation in full.
// Round 45 (relay #34): Dot's B1-B4 + NOTE as R45-* regressions, and the curator's policy (xz, 18 Dec 2026) as POL-*.
// Round 46 (relay #35): Dot's R46-F1, R46-F2, R46-F3 and NOTE 3 as R46-* regressions (schema budget-settle/3: the
// spend file is bound to its own reservation, parsed strictly, and the curator's act is a verified mac).
// Round 47 (relay #35, round 47 item 5A): Dot's R47-F1 as R47-* regressions (an entry authorizes a settle only through
// one structured, affirmative SETTLE-AUTHORIZE line bound to the reservation, digest and amount).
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
// Names that existed at ce2f92e are imported by name; the round-46 names through the namespace, so this file still
// loads at ce2f92e and each R46 test there fails on its finding, not on an import.
import * as B from "../api/_budget.js";
import {
  spentLast30DaysUsd, checkBudget, budgetStatus, settleLedger, checkSettleRecord, usdToMicrosCeil, settleBody,
  writeSettleRecord, parseMarker,
} from "../api/_budget.js";
import { preflightSpend } from "./budget-preflight.mjs";
import { settleReservation, decisionLogNames } from "./budget-settle.mjs";

// The act key in this hermetic run only (the real one derives from the curator's INGEST_SECRET).
process.env.INGEST_SECRET = "r46-hermetic-test-curator-secret";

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
const writeTmp = (name, text) => { const p = path.join(tmp(), name); fs.writeFileSync(p, text); return p; };
// A run's spend.json. Round 46: it names its own reservation (the pathname preflightSpend returned).
const spendText = (res, spent = 0.21, extra = {}) => JSON.stringify({ ceiling_usd: 15, reservation: res, spent_usd: spent, calls: 3, no_usage: 0, halted: false, by_model: {}, ...extra }, null, 1);
const spendFile = (res, spent = 0.21, extra) => writeTmp("spend.json", spendText(res, spent, extra));
// Round 47 (Dot R47-F1): the one structured, affirmative authorization line a decision-log entry carries.
const authLine = (res, digest, amount, decision = "authorize") =>
  `SETTLE-AUTHORIZE: ${JSON.stringify({ reservation: res, spend_sha256: digest, amount_usd: amount, decision })}`;
// A decision-log text with one entry `dl` whose section is `body` (lines), followed by an unrelated entry.
const logText = (body, dl = "DL-0999", title = "Settle the paid-run reservation") => [
  "# Decision log (test fixture)", "",
  `## ${dl} · 2026-12-19 · ${title}`, ...body, "",
  "## DL-1000 · 2026-12-19 · Another decision", "- Unrelated.", "",
].join("\n");
// A decision log whose entry `dl` is the curator's act for this reservation, this spend file and this amount.
const actLog = (res, proofPath, amount, dl = "DL-0999") => {
  const digest = sha(fs.readFileSync(proofPath));
  return writeTmp("decision-log.md", logText([
    `- Decider: xz. Reservation ${res}; spend file sha256 ${digest}; settled at $${amount}.`,
    authLine(res, digest, amount),
  ], dl));
};
const quiet = { log: () => {} };
// The settle CLI step with a bound spend file and a decision-log act, unless the caller gives its own.
async function settle(res, { spent = 0.21, proof, dl = "DL-0999", decisionLogPath, amount, ...rest } = {}) {
  const proofPath = proof ?? spendFile(res, spent);
  const logPath = decisionLogPath ?? actLog(res, proofPath, amount ?? String(spent), dl);
  return settleReservation({ reservation: res, proofPath, dl, decisionLogPath: logPath, ...quiet, ...rest });
}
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
const recordAt = (res, micros, nonce = "000000a1") => { const { day, stem } = parseMarker(res); return `budget/settle/${day}/${stem}__${nonce}__${micros}.json`; };
const studyAt = (micros = 15000000, rand = "study1", p = markerAt(new Date(), micros, rand)) => { __seedPrivate(p, { at: "x", kind: "study", usd: micros / 1e6 }); return p; };
// A schema-3 record's fields for `res`, its proof text naming `res`; the act's mac is computed over the final fields
// (so each override below fails on its own rule alone) unless `actMac` is overridden.
function fieldsFor(res, spent = 0.21, over = {}, key = B.settleActKey()) {
  const proofText = "proofText" in over ? over.proofText : JSON.stringify({ reservation: res, spent_usd: spent });
  const realUsd = "realUsd" in over ? over.realUsd : String(spent);
  const f = {
    reservation: res, reservationMicros: parseMarker(res).micros, realUsd, realMicros: usdToMicrosCeil(String(realUsd)),
    proofPath: "runs/p6/spend.json", proofSha256: sha(String(proofText)), proofText, dl: "DL-0999",
    actedAt: "2026-12-18T12:00:00.000Z", settledAt: "2026-12-18T12:00:00.000Z", ...over,
  };
  if (!("actMac" in over)) f.actMac = key ? B.settleActMac(f, key) : "0".repeat(64);
  return f;
}
const bodyFor = (res, spent, over, key) => settleBody(fieldsFor(res, spent, over, key));
// Arguments for writeSettleRecord (a record valid on its own).
const writeArgs = (res, spent, nonce) => {
  const f = fieldsFor(res, spent);
  return { reservation: res, proofPath: f.proofPath, proofText: f.proofText, dl: f.dl, actedAt: f.actedAt, actMac: f.actMac, now: new Date(f.settledAt), nonce };
};

test("BS-01 reserve 15 then settle 0.21: the window counts 0.21", async () => {
  freshLedger();
  const res = await reserve(15);
  assert.equal(await spentLast30DaysUsd(), 15);
  const r = await settle(res, { realUsd: "0.21", yes: true });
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
  assert.equal((await settle(res, { realUsd: "0.21", yes: true })).code, 0);
  assert.equal(await spentLast30DaysUsd(), 0.33);
});

test("BS-03 a second settle of the same reservation is refused and writes nothing", async () => {
  freshLedger();
  const res = await reserve(15);
  assert.equal((await settle(res, { yes: true })).code, 0);
  const once = settles();
  for (const yes of [false, true]) {
    const r = await settle(res, { spent: 0.05, realUsd: "0.05", yes });
    assert.equal(r.code, 1);
    assert.match(r.reason, /settles once/);
  }
  assert.deepEqual(settles(), once);
  assert.equal(await spentLast30DaysUsd(), 0.21);
});

test("BS-04 two settle records for one reservation (a race, or one forced in) are a conflict: both at 0.21, the reservation counts in full", async () => {
  freshLedger();
  const res = await reserve(15);
  await writeSettleRecord(writeArgs(res, 0.21, "00000001"));
  assert.equal(await spentLast30DaysUsd(), 0.21);
  await writeSettleRecord(writeArgs(res, 0.21, "00000002"));
  assert.equal(settles().length, 2);
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("BS-05 settle above the reservation: the larger (the real spend) counts", async () => {
  freshLedger();
  const res = await reserve(15);
  assert.equal((await settle(res, { spent: 18.5, realUsd: "18.5", yes: true })).code, 0);
  assert.equal(await spentLast30DaysUsd(), 18.5);
});

test("BS-06 settle of a missing reservation is refused, and a record forced in for one changes nothing", async () => {
  freshLedger();
  await reserve(15);
  const ghost = markerAt(new Date(), 9000000, "zzz999");
  const r = await settle(ghost, { yes: true });
  assert.equal(r.code, 1);
  assert.match(r.reason, /no reservation/);
  assert.deepEqual(settles(), []);
  await writeSettleRecord(writeArgs(ghost, 0.21, "0000000a"));
  assert.equal(await spentLast30DaysUsd(), 15);
  assert.equal(await spentLast30DaysUsd(), await spentLast30DaysUsdOnMain());
});

test("BS-07 a reservation outside the window is refused (it already counts nothing)", async () => {
  freshLedger();
  const old = markerAt(dayAgo(40), 15000000);
  seedMarker(old);
  const r = await settle(old, { yes: true });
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
    const res = await reserve(15);
    const proof = spendFile(res);
    const log = actLog(res, proof, "0.21");
    faults.list = (p) => String(p || "").startsWith(prefix);
    try {
      await assert.rejects(spentLast30DaysUsd(), /injected list failure/);
      const b = await checkBudget("council");
      assert.equal(b.allowed, false);
      assert.equal(b.reason, "ledger-unavailable-failclosed");
      const r = await settle(res, { proof, decisionLogPath: log, yes: true });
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
  const good = fieldsFor(res, 0.21);
  const at = (micros = 210000, nonce = "0000000b") => `budget/settle/${day}/${stem}__${nonce}__${micros}.json`;
  const cases = [
    ["not JSON", at(), "{not json"],
    ["duplicate key", at(), settleBody(good).replace('"schema":"budget-settle/3",', '"schema":"budget-settle/3","schema":"budget-settle/3",')],
    ["extra key", at(), settleBody(good).replace(/}$/, ',"note":"x"}')],
    ["pretty-printed", at(), JSON.stringify(JSON.parse(settleBody(good)), null, 1)],
    ["wrong schema", at(), settleBody(good).replace("budget-settle/3", "budget-settle/4")],
    ["pathname micros differ from body", at(200000), settleBody(good)],
    ["body micros not the ceiling of real_usd", at(200000), bodyFor(res, 0.21, { realMicros: 200000 })],
    ["reservation amount wrong", at(), bodyFor(res, 0.21, { reservationMicros: 1 })],
    ["names another reservation", at(), bodyFor(res, 0.21, { reservation: markerAt(new Date(), 15000000, "oth111") })],
    ["real_usd with an exponent", at(), bodyFor(res, 0.21, { realUsd: "2.1e-1" })],
    ["real_usd a number, not text", at(), bodyFor(res, 0.21, { realUsd: 0.21 })],
    ["proof sha256 not hex", at(), bodyFor(res, 0.21, { proofSha256: "XYZ" })],
    ["proof path empty", at(), bodyFor(res, 0.21, { proofPath: " " })],
    ["proof text missing", at(), bodyFor(res, 0.21, { proofText: undefined })],
    ["settled_at not an instant", at(), bodyFor(res, 0.21, { settledAt: "yesterday" })],
    ["acted_at not an instant", at(), bodyFor(res, 0.21, { actedAt: "2026-12-18" })],
    ["malformed pathname", `budget/settle/${day}/${stem}__nothex__210000.json`, settleBody(good)],
    ["round-44 shape (schema 1, no DL, no spent_usd)", at(), JSON.stringify({ schema: "budget-settle/1", reservation: res, reservation_usd_micros: 15000000, real_usd: "0.21", real_usd_micros: 210000, proof: { path: "a/spend.json", sha256: sha("p") }, settled_at: good.settledAt })],
    ["round-45 shape (schema 2: a DL string, no act, no proof text)", at(), JSON.stringify({ schema: "budget-settle/2", reservation: res, reservation_usd_micros: 15000000, real_usd: "0.21", real_usd_micros: 210000, proof: { path: "a/spend.json", sha256: sha("p"), spent_usd: 0.21 }, dl: "DL-0999", settled_at: good.settledAt })],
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
  const r = await settle(res, { realUsd: "0.21", log: (l) => lines.push(l) });
  assert.equal(r.code, 0);
  assert.equal(r.dryRun, true);
  assert.deepEqual(settles(), []);
  assert.equal(await spentLast30DaysUsd(), 15);
  assert.ok(lines.some((l) => /window before \$15\.000000/.test(l)), lines.join("\n"));
  assert.ok(lines.some((l) => /window after  \$0\.210000/.test(l)), lines.join("\n"));
  assert.ok(lines.some((l) => /DRY RUN: nothing written/.test(l)));
});

test("BS-13 --yes writes exactly one record: it names the reservation, the real spend, the spend file (text and sha256) and a verified act", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = spendFile(res);
  const r = await settle(res, { proof, realUsd: "0.21", yes: true, now: new Date("2026-12-18T12:00:00.000Z"), nonce: "deadbeef" });
  assert.equal(r.code, 0);
  assert.deepEqual(settles(), [r.pathname]);
  const raw = __readPrivateRaw(r.pathname);
  const body = JSON.parse(raw);
  assert.equal(body.schema, "budget-settle/3");
  assert.equal(body.reservation, res);
  assert.equal(body.real_usd, "0.21");
  assert.equal(body.real_usd_micros, 210000);
  assert.equal(body.proof.path, proof);
  assert.equal(body.proof.text, fs.readFileSync(proof, "utf8"));
  assert.equal(body.proof.sha256, sha(fs.readFileSync(proof)));
  assert.equal(body.act.dl, "DL-0999");
  assert.equal(body.act.acted_at, "2026-12-18T12:00:00.000Z");
  assert.equal(body.act.mac, B.settleActMac({ reservation: res, reservationMicros: 15000000, proofSha256: body.proof.sha256, realUsd: "0.21", realMicros: 210000, dl: "DL-0999", actedAt: body.act.acted_at }, B.settleActKey()));
  assert.equal(checkSettleRecord(r.pathname, raw).ok, true);
  assert.match(r.pathname, /__deadbeef__210000\.json$/);
});

test("BS-14 refusals before any read: a bad pathname, a bad amount, a missing proof file", async () => {
  freshLedger();
  const res = await reserve(15);
  for (const [args, re] of [
    [{ reservation: "budget/spend/2026-12-18/x.json", realUsd: "0.21", proofPath: spendFile(res) }, /not a reservation marker/],
    [{ reservation: res, realUsd: "-0.21", proofPath: spendFile(res) }, /not a plain decimal/],
    [{ reservation: res, realUsd: "0.21", proofPath: path.join(tmp(), "missing.json") }, /proof file cannot be read/],
  ]) {
    const r = await settleReservation({ dl: "DL-0999", decisionLogPath: actLog(res, spendFile(res), "0.21"), ...args, yes: true, ...quiet });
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
    const r = await settle(res, { yes: true });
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

test("BS-17 the command line: usage exits 2; no act key refuses; a dry run on an empty in-memory ledger refuses with exit 1 and writes nothing", () => {
  const node = process.execPath;
  const base = [`--import`, `./scripts/lib/register-mem-blob.mjs`, `scripts/budget-settle.mjs`];
  const env = { ...process.env, BLOB_READ_WRITE_TOKEN: "", PRIVATE_BLOB_READ_WRITE_TOKEN: "" };
  const m = markerAt(new Date(), 15000000);
  const proof = spendFile(m);
  const log = actLog(m, proof, "0.21");
  const u = spawnSync(node, [...base, "--reservation", m], { encoding: "utf8", env });
  assert.equal(u.status, 2, u.stderr);
  const noDl = spawnSync(node, [...base, "--reservation", m, "--proof", proof], { encoding: "utf8", env });
  assert.equal(noDl.status, 2, "a settle without --dl is a usage error");
  const args = [...base, "--reservation", m, "--real-usd", "0.21", "--proof", proof, "--dl", "DL-0999", "--decision-log", log];
  const noKey = spawnSync(node, args, { encoding: "utf8", env: { ...env, INGEST_SECRET: "" } });
  assert.equal(noKey.status, 1, noKey.stdout + noKey.stderr);
  assert.match(noKey.stdout, /INGEST_SECRET .* is not set/);
  const d = spawnSync(node, args, { encoding: "utf8", env });
  assert.equal(d.status, 1, d.stdout + d.stderr);
  assert.match(d.stdout, /no reservation .* inside the rolling window/);
});

// ── Round 45 (Dot, OpenAI, item 5A: REJECT at 5e81778) regressions, and the curator's policy (xz, 18 Dec 2026) ──
// Each R45 test failed at 5e81778 and passed from ce2f92e on; from round 46 they use the schema-3 record.

test("R45-B1 a proof sha256 given as an array (that prints as the hex) is refused: the reservation counts in full", async () => {
  freshLedger();
  const res = studyAt();
  const f = fieldsFor(res, 0.21);
  const bad = settleBody({ ...f, proofSha256: [f.proofSha256] });
  __seedPrivate(recordAt(res, 210000), bad);
  const c = checkSettleRecord(recordAt(res, 210000), bad);
  assert.equal(c.ok, false);
  assert.equal(c.reason, "malformed-proof");
  assert.equal(await spentLast30DaysUsd(), 15);
  // The control: the same record with the digest as a string is counted.
  freshLedger(); studyAt(15000000, "study1", res); __seedPrivate(recordAt(res, 210000), settleBody(f));
  assert.equal(await spentLast30DaysUsd(), 0.21);
});

test("R45-B2 a conflict never counts less than the reservation or the highest valid settled amount", async () => {
  freshLedger();
  const res = studyAt();
  __seedPrivate(recordAt(res, 18500000, "000000a1"), bodyFor(res, 18.5));
  assert.equal(await spentLast30DaysUsd(), 18.5, "one valid record above the reservation counts its amount");
  __seedPrivate(recordAt(res, 18500000, "000000a2"), bodyFor(res, 18.5));
  assert.equal(await spentLast30DaysUsd(), 18.5, "the duplicate must not drop the count to the reservation");
  freshLedger(); studyAt(15000000, "study1", res);
  __seedPrivate(recordAt(res, 210000, "000000b1"), bodyFor(res, 0.21));
  __seedPrivate(recordAt(res, 18500000, "000000b2"), bodyFor(res, 18.5));
  assert.equal(await spentLast30DaysUsd(), 18.5);
  freshLedger(); studyAt(15000000, "study1", res);
  __seedPrivate(recordAt(res, 210000, "000000c1"), bodyFor(res, 0.21));
  __seedPrivate(recordAt(res, 10000, "000000c2"), bodyFor(res, 0.01));
  assert.equal(await spentLast30DaysUsd(), 15);
  freshLedger(); studyAt(15000000, "study1", res);
  __seedPrivate(recordAt(res, 210000, "000000d1"), bodyFor(res, 0.21));
  __seedPrivate(recordAt(res, 210000, "000000d2"), "{");
  assert.equal(await spentLast30DaysUsd(), 15);
  const kinds = new Map([[res, "study"]]);
  const out = settleLedger(new Map([[res, 15000000]]), [
    { pathname: recordAt(res, 18500000, "000000e1"), body: bodyFor(res, 18.5) },
    { pathname: recordAt(res, 18500000, "000000e2"), body: bodyFor(res, 18.5) },
  ], kinds);
  assert.equal(out.adjustMicros, 3500000);
  assert.equal(out.conflicts.length, 1);
  assert.equal(out.settled.length, 0);
  const mixed = settleLedger(new Map([[res, 15000000]]), [
    { pathname: recordAt(res, 210000, "000000f1"), body: bodyFor(res, 0.21) },
    { pathname: recordAt(res, 18500000, "000000f2"), body: bodyFor(res, 18.5, { dl: undefined }) },
  ], kinds);
  assert.equal(mixed.adjustMicros, 0);
});

test("R45-B3 the amount is the spend file's: an operator amount below it is refused, and a record carrying one is ignored", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = spendFile(res, 0.21);
  for (const yes of [false, true]) {
    const r = await settle(res, { proof, realUsd: "0.01", yes });
    assert.equal(r.code, 1, JSON.stringify(r));
    assert.match(r.reason, /differs from the proof file's spent_usd/);
  }
  assert.deepEqual(settles(), []);
  const body = bodyFor(res, 0.21, { realUsd: "0.01" });
  __seedPrivate(recordAt(res, 10000), body);
  assert.equal(checkSettleRecord(recordAt(res, 10000), body).reason, "amount-not-from-proof");
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("R45-Q3 a council marker cannot be settled: the CLI refuses and a record forced in for it is ignored", async () => {
  freshLedger();
  const council = markerAt(new Date(), 120000, "council1");
  __seedPrivate(council, { kind: "council", usd: 0.12 });
  const r = await settle(council, { spent: 0, realUsd: "0", yes: true });
  assert.equal(r.code, 1, JSON.stringify(r));
  assert.match(r.reason, /only a paid-run reservation/);
  assert.deepEqual(settles(), []);
  __seedPrivate(recordAt(council, 0), bodyFor(council, 0));
  assert.equal(await spentLast30DaysUsd(), 0.12);
});

test("R45-NOTE an impossible ISO-shaped settled_at is refused as malformed-settled-at, never thrown; spending is not paused", async () => {
  freshLedger();
  const res = studyAt();
  const body = bodyFor(res, 0.21, { settledAt: "2026-99-18T12:00:00.000Z" });
  __seedPrivate(recordAt(res, 210000), body);
  let c;
  assert.doesNotThrow(() => { c = checkSettleRecord(recordAt(res, 210000), body); });
  assert.equal(c.reason, "malformed-settled-at");
  assert.equal(await spentLast30DaysUsd(), 15);
  const b = await checkBudget("council");
  assert.equal(b.allowed, true, b.reason);
  assert.equal(b.spent, 15);
});

test("POL-Q2a a settle without a decision-log number: the CLI refuses and a record without one is ignored", async () => {
  freshLedger();
  const res = await reserve(15);
  const r = await settleReservation({ reservation: res, proofPath: spendFile(res), yes: true, ...quiet });
  assert.equal(r.code, 1);
  assert.match(r.reason, /--dl is missing/);
  assert.deepEqual(settles(), []);
  const body = bodyFor(res, 0.21, { dl: undefined });
  assert.equal(checkSettleRecord(recordAt(res, 210000), body).reason, "missing-or-malformed-dl");
  __seedPrivate(recordAt(res, 210000), body);
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("POL-Q2b a malformed decision-log number: refused by the CLI, ignored by the window", async () => {
  for (const dl of ["DL-12", "dl-0001", "DL-00001", " DL-0001", "DL-0001\n", "DL 0001", "", 1, ["DL-0001"], null]) {
    freshLedger();
    const res = await reserve(15);
    const r = await settle(res, { dl, yes: true });
    assert.equal(r.code, 1, JSON.stringify(dl));
    assert.deepEqual(settles(), [], JSON.stringify(dl));
    __seedPrivate(recordAt(res, 210000), bodyFor(res, 0.21, { dl }));
    assert.equal(await spentLast30DaysUsd(), 15, JSON.stringify(dl));
  }
  freshLedger();
  const res = await reserve(15);
  assert.equal((await settle(res, { yes: true })).code, 0);
  assert.equal(await spentLast30DaysUsd(), 0.21);
});

test("POL-Q3 a marker that is not a paid-run reservation (council, cron, no kind, unreadable body) cannot be settled", async () => {
  for (const body of [{ kind: "council", usd: 15 }, { kind: "cron", usd: 15 }, { usd: 15 }, { kind: "Study", usd: 15 }, "{not json", "[]"]) {
    freshLedger();
    const m = markerAt(new Date(), 15000000, "mk0001");
    __seedPrivate(m, body);
    const r = await settle(m, { yes: true });
    assert.equal(r.code, 1, JSON.stringify(body));
    assert.match(r.reason, /only a paid-run reservation/);
    assert.deepEqual(settles(), []);
    __seedPrivate(recordAt(m, 210000), bodyFor(m));
    assert.equal(await spentLast30DaysUsd(), 15, JSON.stringify(body));
  }
});

test("POL-Q1a --real-usd is only a cross-check: any difference from the spend file refuses; exact agreement, or no --real-usd, takes the file's amount", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = spendFile(res, 0.21);
  for (const realUsd of ["0.22", "0.2100001", "0.2", "15", "0.2099999"]) {
    const r = await settle(res, { proof, realUsd, yes: true });
    assert.equal(r.code, 1, realUsd);
    assert.match(r.reason, /differs from the proof file's spent_usd/, realUsd);
  }
  assert.deepEqual(settles(), []);
  for (const realUsd of ["0.21", "0.210000", undefined]) {
    const r = await settle(res, { proof, realUsd });
    assert.equal(r.code, 0, String(realUsd));
    assert.equal(r.realMicros, 210000);
    assert.equal(r.after, 210000);
  }
  const w = await settle(res, { proof, yes: true, nonce: "0000beef" });
  assert.equal(w.code, 0);
  const body = JSON.parse(__readPrivateRaw(w.pathname));
  assert.equal(body.real_usd, "0.21");
  assert.equal(body.act.dl, "DL-0999");
  assert.equal(await spentLast30DaysUsd(), 0.21);
});

test("POL-Q1b a spend file without a usable spent_usd (missing, negative, NaN, null, text, not JSON, an array, an exponent) is refused", async () => {
  freshLedger();
  const res = await reserve(15);
  const r0 = JSON.stringify(res);
  for (const [name, text, re] of [
    ["missing", `{"reservation":${r0},"ceiling_usd":15,"calls":3}`, /has no spent_usd/],
    ["negative", `{"reservation":${r0},"spent_usd":-0.21}`, /not a plain, non-negative decimal/],
    ["NaN text", `{"reservation":${r0},"spent_usd":"NaN"}`, /not a plain, non-negative decimal/],
    ["NaN literal", `{"reservation":${r0},"spent_usd": NaN}`, /is not JSON/],
    ["null (what JSON.stringify makes of NaN)", `{"reservation":${r0},"spent_usd":null}`, /not a plain, non-negative decimal/],
    ["a string amount", `{"reservation":${r0},"spent_usd":"0.21"}`, /not a plain, non-negative decimal/],
    ["below a microdollar (prints with an exponent)", `{"reservation":${r0},"spent_usd":1e-7}`, /not a plain, non-negative decimal/],
    ["an exponent token", `{"reservation":${r0},"spent_usd":2.1e-1}`, /not a plain, non-negative decimal/],
    ["not JSON", "spent_usd=0.21", /is not JSON/],
    ["an array", "[0.21]", /is not a JSON object/],
  ]) {
    const proof = writeTmp("spend.json", text);
    const r = await settle(res, { proof, amount: "0.21", yes: true });
    assert.equal(r.code, 1, name);
    assert.match(r.reason, re, name);
  }
  assert.deepEqual(settles(), []);
  for (const t of [`{"reservation":${r0},"spent_usd":-0.21}`, `{"reservation":${r0},"spent_usd":"0.21"}`, `{"reservation":${r0},"spent_usd":null}`, `{"reservation":${r0}}`]) {
    __reset(); seedMarker(res);
    __seedPrivate(recordAt(res, 210000), bodyFor(res, 0.21, { proofText: t }));
    assert.equal(await spentLast30DaysUsd(), 15, t);
  }
  assert.equal(await spentLast30DaysUsd(), 15);
});

// ── Round 46 (Dot, OpenAI, item 5A: REJECT at ce2f92e) regressions ──
// Each FAILS at ce2f92e13dbbfc98417a557c7eb8ae2eda74ab61 on its finding (the first assertions use only the CLI and
// shapes ce2f92e understood) and passes from the round-46 fix on.

test("R46-F1 another run's spend file is refused for this reservation, by the CLI and by the window", async () => {
  freshLedger();
  const res = await reserve(15);
  const own = spendFile(res, 0.21);
  // Dot's case: an independent run's spend file reporting $0.01, naming no reservation.
  const other = writeTmp("spend.json", JSON.stringify({ ceiling_usd: 15, spent_usd: 0.01, calls: 1, no_usage: 0, halted: false, by_model: {} }));
  // ... and one naming another reservation (even one that is in the window).
  const otherRes = await reserve(15);
  const named = spendFile(otherRes, 0.01);
  for (const proof of [other, named]) {
    for (const yes of [false, true]) {
      const r = await settle(res, { proof, amount: "0.01", yes });
      assert.equal(r.code, 1, `${proof} ${yes}: ${JSON.stringify(r)}`);
    }
  }
  assert.deepEqual(settles(), []);
  assert.equal(await spentLast30DaysUsd(), 30);
  const r1 = await settle(res, { proof: other, amount: "0.01" });
  assert.match(r1.reason, /names no reservation/);
  const r2 = await settle(res, { proof: named, amount: "0.01" });
  assert.match(r2.reason, /spend report of .*, not of /);
  // The control: the reservation's own spend file settles.
  const ok = await settle(res, { proof: own });
  assert.equal(ok.code, 0, JSON.stringify(ok));
  assert.equal(ok.after, 210000 + 15000000);
  // The window: a record whose carried spend report names another reservation, or none, or whose text does not match
  // its pinned sha256, is ignored even with a valid act over its fields.
  for (const [name, over, reason] of [
    ["names another reservation", { proofText: JSON.stringify({ reservation: otherRes, spent_usd: 0.01 }) }, "proof-not-bound-to-reservation"],
    ["names none", { proofText: JSON.stringify({ spent_usd: 0.01 }) }, "spend-report-no-reservation"],
    ["text swapped after pinning", { proofSha256: sha(JSON.stringify({ reservation: res, spent_usd: 0.21 })) }, "proof-digest-mismatch"],
  ]) {
    freshLedger();
    const m = studyAt();
    const body = bodyFor(m, 0.01, over);
    assert.equal(checkSettleRecord(recordAt(m, 10000), body).reason, reason, name);
    __seedPrivate(recordAt(m, 10000), body);
    assert.equal(await spentLast30DaysUsd(), 15, name);
  }
});

test("R46-F2 an ambiguous spend report (a duplicate key anywhere) is refused before any reduction", async () => {
  freshLedger();
  const res = await reserve(15);
  const r0 = JSON.stringify(res);
  // Dot's case: two spent_usd members, 0.21 then 0.01.
  const dup = writeTmp("spend.json", `{"reservation":${r0},"spent_usd":0.21,"spent_usd":0.01}`);
  for (const yes of [false, true]) {
    const r = await settle(res, { proof: dup, amount: "0.01", yes });
    assert.equal(r.code, 1, JSON.stringify(r));
  }
  for (const text of [
    `{"reservation":${r0},"spent_usd":0.01,"spent_usd":0.21}`,
    `{"reservation":${r0},"spent_usd":0.21,"spent\\u005fusd":0.01}`,
    `{"reservation":${r0},"reservation":${r0},"spent_usd":0.21}`,
    `{"reservation":${r0},"spent_usd":0.21,"by_model":{"a":{"usd":1},"a":{"usd":2}}}`,
  ]) {
    const r = await settle(res, { proof: writeTmp("spend.json", text), amount: "0.21", yes: true });
    assert.equal(r.code, 1, text);
    assert.match(r.reason, /duplicate key/, text);
  }
  assert.deepEqual(settles(), []);
  assert.equal(await spentLast30DaysUsd(), 15);
  // The parser itself: exactly one validated spent_usd.
  assert.deepEqual(B.parseSpendReport(`{"reservation":${r0},"spent_usd":0.21,"spent_usd":0.01}`), { ok: false, reason: "duplicate-key" });
  assert.equal(B.parseSpendReport(`{"reservation":${r0}}`).reason, "no-spent-usd");
  assert.equal(B.parseSpendReport("{" + " ".repeat(1000001) + "}").reason, "too-large");
  assert.equal(B.parseSpendReport(`{"reservation":${r0},"spent_usd":[0.21]}`).reason, "malformed-spent-usd");
  assert.equal(B.parseSpendReport(`{"reservation":${r0},"x":{"spent_usd":0.01},"spent_usd":0.21}`).spentText, "0.21", "a nested member is not the report's spent_usd");
  assert.deepEqual(B.parseSpendReport(`{"reservation":${r0},"spent_usd":0.21}`), { ok: true, reservation: res, spentText: "0.21", spentMicros: 210000 });
  // The window: a record carrying the ambiguous report is ignored, even with a valid act over its fields.
  const body = bodyFor(res, 0.01, { proofText: `{"reservation":${r0},"spent_usd":0.21,"spent_usd":0.01}` });
  assert.equal(checkSettleRecord(recordAt(res, 10000), body).reason, "spend-report-duplicate-key");
  __seedPrivate(recordAt(res, 10000), body);
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("R46-F3 a form-only DL is not a curator act: an unrelated DL-0001 is refused by the CLI and ignored by the window", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = spendFile(res, 0.21);
  // Dot's case: DL-0001, the real decision log's unrelated 1 Oct footprint decision (the checkout's governance/decision-log.md).
  for (const yes of [false, true]) {
    const r = await settleReservation({ dl: "DL-0001", reservation: res, proofPath: proof, yes, ...quiet });
    assert.equal(r.code, 1, JSON.stringify(r));
  }
  assert.deepEqual(settles(), []);
  // A schema-2 record carrying DL-0001 (Dot's fixture) does not lower the window.
  const res2 = studyAt(15000000, "study2");
  __seedPrivate(recordAt(res2, 210000), JSON.stringify({ schema: "budget-settle/2", reservation: res2, reservation_usd_micros: 15000000, real_usd: "0.21", real_usd_micros: 210000, proof: { path: "runs/p6/spend.json", sha256: sha("p"), spent_usd: 0.21 }, dl: "DL-0001", settled_at: "2026-12-18T12:00:00.000Z" }));
  assert.equal(await spentLast30DaysUsd(), 30);
  // The CLI: an entry that exists but names another reservation, another sha256 or another amount is not the act.
  const r = await settleReservation({ dl: "DL-0001", reservation: res, proofPath: proof, ...quiet });
  // (round 47: the reason is now that DL-0001 carries no structured authorization; at round 46 it did not name the three.)
  assert.match(r.reason, /DL-0001 (does not name the reservation pathname, the spend file's sha256, the amount 0\.21|carries no SETTLE-AUTHORIZE line)/);
  const otherProof = spendFile(res, 0.21, { calls: 4 });
  for (const [log, re] of [
    [actLog(markerAt(new Date(), 15000000, "elsewh"), proof, "0.21"), /does not name the reservation pathname/],
    [actLog(res, otherProof, "0.21"), /does not name the spend file's sha256/],
    [actLog(res, proof, "0.215"), /does not name the amount 0\.21/],
    [actLog(res, proof, "0.21", "DL-0998"), /DL-0999 is not an entry/],
  ]) {
    const x = await settleReservation({ dl: "DL-0999", reservation: res, proofPath: proof, decisionLogPath: log, yes: true, ...quiet });
    assert.equal(x.code, 1);
    assert.match(x.reason, re);
  }
  // The window: the act's mac must verify under the curator's key, over this reservation, sha256, amount and DL.
  freshLedger();
  const m = studyAt();
  const wrongKey = Buffer.alloc(32, 7);
  const good = fieldsFor(m, 0.21);
  for (const [name, body, reason] of [
    ["a mac under another key", bodyFor(m, 0.21, {}, wrongKey), "act-not-verified"],
    ["a mac over another DL", settleBody({ ...good, dl: "DL-0001" }), "act-not-verified"],
    ["a mac over another reservation", settleBody({ ...good, actMac: fieldsFor(markerAt(new Date(), 15000000, "elsewh"), 0.21).actMac }), "act-not-verified"],
    ["a mac over another spend file", settleBody({ ...good, actMac: B.settleActMac({ ...good, proofSha256: sha("other") }, B.settleActKey()) }), "act-not-verified"],
    ["a mac over another amount", settleBody({ ...good, actMac: B.settleActMac({ ...good, realUsd: "0.2", realMicros: 200000 }, B.settleActKey()) }), "act-not-verified"],
    ["no mac", settleBody({ ...good, actMac: "" }), "act-not-verified"],
  ]) {
    assert.equal(checkSettleRecord(recordAt(m, 210000), body).reason, reason, name);
    __reset(); studyAt(15000000, "study1", m); __seedPrivate(recordAt(m, 210000), body);
    assert.equal(await spentLast30DaysUsd(), 15, name);
  }
  // No act key in the environment: no act verifies, every reservation counts in full.
  __reset(); studyAt(15000000, "study1", m); __seedPrivate(recordAt(m, 210000), settleBody(good));
  assert.equal(await spentLast30DaysUsd(), 0.21, "control: the verified act lowers the window");
  const saved = process.env.INGEST_SECRET;
  try {
    delete process.env.INGEST_SECRET;
    assert.equal(checkSettleRecord(recordAt(m, 210000), settleBody(good)).reason, "act-key-unavailable");
    assert.equal(await spentLast30DaysUsd(), 15);
  } finally { process.env.INGEST_SECRET = saved; }
});

test("R46-NOTE3 the --real-usd cross-check needs exact decimal agreement, not the same microdollar", async () => {
  freshLedger();
  const res = await reserve(15);
  const proof = spendFile(res, 0.2099999);
  // Both round up to 210000 microdollars; they are not the same amount.
  const r = await settle(res, { proof, amount: "0.2099999", realUsd: "0.21" });
  assert.equal(r.code, 1, JSON.stringify(r));
  assert.match(r.reason, /agree exactly/);
  const p2 = spendFile(res, 0.21);
  assert.equal((await settle(res, { proof: p2, realUsd: "0.2099999" })).code, 1);
  assert.equal((await settle(res, { proof: p2, realUsd: "0.210" })).code, 0, "0.210 is exactly 0.21");
  const ok = await settle(res, { proof, amount: "0.2099999", realUsd: "0.2099999" });
  assert.equal(ok.code, 0);
  assert.equal(ok.realMicros, 210000, "the window still rounds the file's amount up");
  assert.equal(B.sameDecimal("0.2099999", "0.21"), false);
  assert.equal(B.sameDecimal("0.210", "0.21"), true);
  assert.deepEqual(settles(), []);
});

test("R46-BIND the reservation pathname reaches the run: preflightSpend returns it, the preflight CLI can write it to a file", async () => {
  freshLedger();
  const before = new Set(markers());
  const r = await preflightSpend({ estUsd: 15, label: "bind test" });
  assert.equal(r.recorded, true);
  assert.deepEqual(markers().filter((m) => !before.has(m)), [r.reservation]);
  const out = path.join(tmp(), "reservation.txt");
  const env = { ...process.env, BLOB_READ_WRITE_TOKEN: "", PRIVATE_BLOB_READ_WRITE_TOKEN: "" };
  const c = spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/budget-preflight.mjs", "--reserve", "15", "--label", "bind test", "--reservation-out", out], { encoding: "utf8", env });
  assert.equal(c.status, 0, c.stderr);
  assert.ok(parseMarker(fs.readFileSync(out, "utf8").trim()), fs.readFileSync(out, "utf8"));
});

// ── Round 47 (Dot, OpenAI, item 5A: R47-F1 at 3ce8253) regressions ──────────────────────────────────────────────
// The writer accepted a decision that declined the settle because it repeated the reservation, digest and amount.
// From round 47 an entry authorizes a settle only through one structured, affirmative SETTLE-AUTHORIZE line.
// Each R47 test fails at 3ce8253 (the prose check returns null, "matched", or the CLI accepts any --decision-log).

// A fresh R46-F3-style fixture: a study reservation, its own spend file ($0.21), the file's sha256.
async function r47Fixture() {
  freshLedger();
  const res = await reserve(15);
  const proof = spendFile(res, 0.21);
  const digest = sha(fs.readFileSync(proof));
  const prose = `- Decider: xz. Reservation ${res}; spend file sha256 ${digest}; amount $0.21.`;
  const check = (body) => decisionLogNames(logText(body), { dl: "DL-0999", reservation: res, proofSha256: digest, realUsd: "0.21" });
  const cli = (body, yes = true) => settleReservation({ dl: "DL-0999", reservation: res, proofPath: proof, decisionLogPath: writeTmp("decision-log.md", logText(body)), yes, ...quiet });
  return { res, proof, digest, prose, check, cli };
}

test("R47-F1 an approved/declined pair with identical details: the approval is an act, the declined decision is refused", async () => {
  const { res, digest, prose, check, cli } = await r47Fixture();
  const approved = [prose, "- Disposition: Settlement authorized.", authLine(res, digest, "0.21")];
  assert.equal(check(approved), null, "control: the affirmative structured authorization is the act");
  // Dot's negative case, verbatim disposition: the same reservation, digest and amount, declined.
  const declinedProse = [prose, "- Disposition: Settlement declined; retain the original reservation."];
  // The same pair with the structured line itself declining.
  const declinedLine = [prose, "- Disposition: Settlement declined; retain the original reservation.", authLine(res, digest, "0.21", "decline")];
  for (const [name, body, re] of [
    ["declined in prose", declinedProse, /carries no SETTLE-AUTHORIZE line/],
    ["declined in the structured line", declinedLine, /decision is not exactly "authorize"/],
  ]) {
    const why = check(body);
    assert.notEqual(why, null, `${name}: a declined decision must be refused (observed null, matched)`);
    assert.match(why, re, name);
    for (const yes of [false, true]) {
      const r = await cli(body, yes);
      assert.equal(r.code, 1, `${name}: ${JSON.stringify(r)}`);
    }
  }
  for (const d of ["Authorize", "authorized", "approve", "yes", " authorize", "authorize ", "decline", "declined", ""]) {
    assert.match(check([prose, authLine(res, digest, "0.21", d)]) || "", /decision is not exactly "authorize"/, JSON.stringify(d));
  }
  assert.deepEqual(settles(), []);
  assert.equal(await spentLast30DaysUsd(), 15, "nothing declined lowered the window");
  const ok = await cli(approved, true);
  assert.equal(ok.code, 0, JSON.stringify(ok));
  assert.equal(await spentLast30DaysUsd(), 0.21, "control: the approved twin settles");
});

test("R47-F1 a prose-only mention is refused: describing the settle, even as approved, is not the structured act", async () => {
  const { res, digest, prose, check, cli } = await r47Fixture();
  const line = authLine(res, digest, "0.21");
  for (const [name, body] of [
    ["prose naming all three, approved in words", [prose, "- Disposition: Settlement approved; settle at $0.21."]],
    ["the authorization quoted inside a list item", [prose, `- Approved: ${line}`]],
    ["the authorization indented", [prose, `  ${line}`]],
    ["the authorization as a blockquote", [prose, `> ${line}`]],
    ["the authorization in inline code", [prose, `\`${line}\``]],
    ["two authorization lines (even identical)", [prose, line, line]],
    ["an authorization plus a prose mention of the token", [prose, line, "- Note: SETTLE-AUTHORIZE was reviewed."]],
    ["no space after the colon", [prose, line.replace("SETTLE-AUTHORIZE: ", "SETTLE-AUTHORIZE:")]],
    ["lower-case prefix", [prose, line.replace("SETTLE-AUTHORIZE", "settle-authorize")]],
  ]) {
    assert.notEqual(check(body), null, name);
    const r = await cli(body, true);
    assert.equal(r.code, 1, `${name}: ${JSON.stringify(r)}`);
  }
  assert.deepEqual(settles(), []);
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("R47-F1 a structured authorization for another reservation, digest or amount is refused (the prose names the right ones)", async () => {
  const { res, digest, prose, check, cli } = await r47Fixture();
  const other = markerAt(new Date(), 15000000, "elsewh");
  for (const [name, line, re] of [
    ["another reservation", authLine(other, digest, "0.21"), /does not name the reservation pathname/],
    ["another digest", authLine(res, sha("another spend file"), "0.21"), /does not name the spend file's sha256/],
    ["another amount", authLine(res, digest, "0.215"), /does not name the amount 0\.21/],
    ["a lower amount", authLine(res, digest, "0.2"), /does not name the amount 0\.21/],
    ["the microdollar but not the decimal", authLine(res, digest, "0.2099999"), /does not name the amount 0\.21/],
    ["all three", authLine(other, sha("x"), "15"), /does not name the reservation pathname, the spend file's sha256, the amount 0\.21/],
  ]) {
    assert.match(check([prose, line]) || "", re, name);
    const r = await cli([prose, line], true);
    assert.equal(r.code, 1, `${name}: ${JSON.stringify(r)}`);
  }
  // "0.210" is the same exact decimal as the spend file's 0.21 (NOTE 3's rule).
  assert.equal(check([prose, authLine(res, digest, "0.210")]), null);
  assert.deepEqual(settles(), []);
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("R47-F1 a malformed authorization is refused by the one strict parser: duplicate key, BOM, trailing content, extra or missing keys", async () => {
  const { res, digest, prose, check, cli } = await r47Fixture();
  const r0 = JSON.stringify(res), d0 = JSON.stringify(digest);
  const P = "SETTLE-AUTHORIZE: ";
  const good = `{"reservation":${r0},"spend_sha256":${d0},"amount_usd":"0.21","decision":"authorize"}`;
  assert.equal(check([prose, P + good]), null, "control");
  for (const [name, json, reason] of [
    ["duplicate decision (decline, then authorize)", `{"reservation":${r0},"spend_sha256":${d0},"amount_usd":"0.21","decision":"decline","decision":"authorize"}`, "duplicate-key"],
    ["duplicate decision via an escape", `{"reservation":${r0},"spend_sha256":${d0},"amount_usd":"0.21","decision":"decline","decisio\\u006e":"authorize"}`, "duplicate-key"],
    ["duplicate amount", `{"reservation":${r0},"spend_sha256":${d0},"amount_usd":"0.01","amount_usd":"0.21","decision":"authorize"}`, "duplicate-key"],
    ["a BOM before the object", "\uFEFF" + good, "not-json"],
    ["trailing content", good + " # declined", "not-json"],
    ["a second object", good + good, "not-json"],
    ["an extra key", `{"reservation":${r0},"spend_sha256":${d0},"amount_usd":"0.21","decision":"authorize","note":"declined"}`, "unknown-key"],
    ["no decision", `{"reservation":${r0},"spend_sha256":${d0},"amount_usd":"0.21"}`, "missing-decision"],
    ["no amount", `{"reservation":${r0},"spend_sha256":${d0},"decision":"authorize"}`, "missing-amount_usd"],
    ["the amount as a number", `{"reservation":${r0},"spend_sha256":${d0},"amount_usd":0.21,"decision":"authorize"}`, "malformed-amount_usd"],
    ["the amount with a sign", `{"reservation":${r0},"spend_sha256":${d0},"amount_usd":"+0.21","decision":"authorize"}`, "malformed-amount_usd"],
    ["the decision as true", `{"reservation":${r0},"spend_sha256":${d0},"amount_usd":"0.21","decision":true}`, "malformed-decision"],
    ["an upper-case digest", `{"reservation":${r0},"spend_sha256":${JSON.stringify(digest.toUpperCase())},"amount_usd":"0.21","decision":"authorize"}`, "malformed-spend_sha256"],
    ["a reservation that is not a marker", `{"reservation":"budget/spend/x.json","spend_sha256":${d0},"amount_usd":"0.21","decision":"authorize"}`, "malformed-reservation"],
    ["an array", `[${good}]`, "not-an-object"],
    ["not JSON", `reservation=${res} decision=authorize`, "not-json"],
  ]) {
    const why = check([prose, P + json]);
    assert.notEqual(why, null, `${name}: a malformed authorization must be refused (observed null, matched)`);
    const r = await cli([prose, P + json], true);
    assert.equal(r.code, 1, `${name}: ${JSON.stringify(r)}`);
    assert.ok(why.includes(reason), `${name}: ${why}`);
    assert.equal(typeof B.parseSettleAuthorization, "function", "the one strict authorization parser exists");
    assert.deepEqual(B.parseSettleAuthorization(json), { ok: false, reason }, name);
  }
  assert.deepEqual(B.parseSettleAuthorization(good), { ok: true, reservation: res, spendSha256: digest, amountUsd: "0.21" });
  assert.equal(B.parseSettleAuthorization("{" + " ".repeat(5000) + "}").reason, "too-large");
  assert.deepEqual(settles(), []);
  assert.equal(await spentLast30DaysUsd(), 15);
});

test("R47-F1 an untrusted record: the CLI's --yes takes the act only from the canonical governance/decision-log.md", () => {
  const node = process.execPath;
  const env = { ...process.env, BLOB_READ_WRITE_TOKEN: "", PRIVATE_BLOB_READ_WRITE_TOKEN: "" };
  const m = markerAt(new Date(), 15000000);
  const proof = spendFile(m);
  const log = actLog(m, proof, "0.21");
  const args = ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/budget-settle.mjs", "--reservation", m, "--proof", proof, "--dl", "DL-0999", "--decision-log", log];
  const w = spawnSync(node, [...args, "--yes"], { encoding: "utf8", env });
  assert.equal(w.status, 1, w.stdout + w.stderr);
  assert.match(w.stdout, /--yes takes the curator's act only from the canonical decision log/);
  // A dry run may still read another log (rehearsal); here it then refuses on the empty in-memory ledger.
  const d = spawnSync(node, args, { encoding: "utf8", env });
  assert.equal(d.status, 1, d.stdout + d.stderr);
  assert.match(d.stdout, /no reservation .* inside the rolling window/);
});
