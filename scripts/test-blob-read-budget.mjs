// Blob reads stay bounded, and the snapshot that bounds them never shows, keeps or revives what is not public (2026-12-29).
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-blob-read-budget.mjs
//
// Hermetic: the real handlers over an in-memory store of roughly production size. A record changed straight in the
// store below stands for a change made by ANOTHER server or a curator script: this one is told nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { seedStore, seedReview, reviewPathname, fpId, PUBLIC_READS, SIZES } from "./lib/blob-read-fixture.mjs";
import { snapshotWritesSettled, __resetSnapshotMemory, createSnapshot, SNAPSHOT_PREFIX } from "../api/_public-snapshot.js";
import { loadPublicFootprints, tombstoneFor, getDefaultStore } from "../api/_footprints.js";
import { loadPublicWork, moderateWorkRecord } from "../api/_work-store.js";
import { loadDerivedPositions } from "../api/_protocol.js";
import { loadApprovedContributions } from "../api/_approved-contributions.js";

process.env.OMNARAI_OPEN_WORK = "1"; process.env.OMNARAI_SIGNALS = "1"; process.env.INGEST_SECRET = "test-secret";
const BUDGET = 20;
const LATER = 1790000000000 + 9e7;
const curator = { authorization: "Bearer test-secret" };
const settle = async () => { await snapshotWritesSettled(); await new Promise((r) => setTimeout(r, 15)); };
const newServer = () => __resetSnapshotMemory();
const fresh = async (sizes = SIZES) => { newServer(); const s = seedStore(sizes); newServer(); return s; };
const SMALL = { ...SIZES, admitted: 40, pending: 6, rejected: 6, derived: 10, tensions: 5, problems: 2, eventsPerProblem: 3, publications: 2 };
const snapText = () => mem.__dumpPrivate(SNAPSHOT_PREFIX).map((p) => mem.__readPrivateRaw(p)).join("\n");
const ids = async () => (await loadPublicFootprints()).publicBodies.map((f) => f.id);
const warmAll = async () => { await loadPublicFootprints(); await loadPublicWork(); await loadPublicWork(); await loadDerivedPositions(getDefaultStore()); await loadApprovedContributions(); await settle(); };
const editPrivate = (path, fn) => mem.__seedPrivate(path, fn(mem.__readPrivate(path)));

test(`B1 every public read stays within ${BUDGET} Blob operations when warm, and on a new server`, async () => {
  for (const [name, url] of PUBLIC_READS) {
    await fresh();
    const count = async () => { mem.__resetOps(); const r = await call(url); await settle(); return { status: r.status, n: mem.__ops.reads + mem.__ops.lists }; };
    assert.ok((await count()).status < 500, `${name} failed`);
    const warm = await count();
    assert.ok(warm.n <= BUDGET, `${name} (${url}): ${warm.n} Blob operations when warm, limit ${BUDGET}`);
    newServer();
    const cold = await count();
    // A new server also reads the stored files, and any pending items once (never stored, by rule).
    assert.ok(cold.n <= BUDGET + 2 * SIZES.pending + 2 * SIZES.rejected, `${name}: ${cold.n} on a new server`);
  }
});

test("B2 the count does not grow with the archive", async () => {
  const at = async (admitted) => { await fresh({ ...SMALL, admitted }); await warmAll(); mem.__resetOps(); await loadPublicFootprints(); return mem.__ops.reads; };
  assert.equal(await at(40), 0);
  assert.equal(await at(400), 0);
});

test("S1 a footprint retracted by another server is gone on the very next read, everywhere", async () => {
  await fresh(SMALL); await warmAll();
  const id = fpId(1);
  assert.equal((await call(`/api/footprints?id=${id}`)).status, 200);
  seedReview(id, "retract", LATER);
  assert.equal((await call(`/api/footprints?id=${id}`)).status, 404);
  for (const url of ["/api/footprints?limit=100", "/api/questions", "/api/inheritance?identity=Claude"]) assert.ok(!JSON.stringify((await call(url)).body).includes(`"${id}"`), url);
  newServer(); // the stored snapshot may still hold it; it must not be served
  assert.ok(!(await ids()).includes(id));
});

test("S2 a retraction through the engine also takes the text out of the stored snapshot; re-admission shows it again", async () => {
  await fresh(SMALL); await warmAll();
  const { appendReview } = await import("../api/_footprints.js");
  const id = fpId(1);
  assert.ok(snapText().includes("ADMITTED-TEXT 1 "));
  await appendReview({ footprint_id: id, action: "retract", note: "test", nowMs: LATER });
  assert.ok(!mem.__readPrivate(`${SNAPSHOT_PREFIX}footprints.json`).entries[id]);
  await appendReview({ footprint_id: id, action: "admit", nowMs: LATER + 1 });
  assert.ok((await ids()).includes(id));
});

test("S3 redaction: the text is in no answer, no memory and no snapshot file, and cannot come back", async () => {
  await fresh(SMALL); await warmAll();
  const id = fpId(1);
  const r = await call("/api/council", { method: "POST", headers: curator, body: { action: "footprint-redact", id, reason_category: "privacy" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(!snapText().includes("ADMITTED-TEXT 1 "), "redacted text left in a snapshot file");
  for (const server of ["same", "new"]) {
    if (server === "new") newServer();
    for (const [, url] of PUBLIC_READS) assert.ok(!JSON.stringify((await call(url)).body).includes("ADMITTED-TEXT 1 "), `${server} server: ${url}`);
    await warmAll();
    assert.ok(!snapText().includes("ADMITTED-TEXT 1 "));
  }
});

test("S4 redaction whose snapshot clean-up fails says so (503), serves nothing, and a second request finishes it", async () => {
  await fresh(SMALL); await warmAll();
  const send = () => call("/api/council", { method: "POST", headers: curator, body: { action: "footprint-redact", id: fpId(1), reason_category: "privacy" } });
  mem.__faults.put = (p) => p.startsWith(SNAPSHOT_PREFIX);
  const r = await send();
  assert.equal(r.status, 503); assert.equal(r.body.code, "SNAPSHOT_PURGE_FAILED");
  assert.ok(!(await ids()).includes(fpId(1)));
  mem.__faults.put = null;
  assert.equal((await send()).status, 200);
  assert.ok(!snapText().includes("ADMITTED-TEXT 1 "));
});

test("S5 a server that listed the store before a redaction cannot write the text back after it", async () => {
  // Two servers share one stored file. A lists, then the record is purged by B, then A tries to write.
  let file = null, serial = 0, listedByA, letAWrite;
  const io = { read: async () => file && { data: structuredClone(file.data), etag: file.etag }, write: async (data, etag) => { if ((file?.etag || null) !== etag) throw new Error("precondition failed"); file = { data, etag: `e${++serial}` }; } };
  const a = createSnapshot("race", { io }), b = createSnapshot("race", { io });
  const item = { key: "x", version: "1" }, read = async () => ({ value: "SECRET", keep: true });
  const listed = new Promise((r) => { listedByA = r; }), gate = new Promise((r) => { letAWrite = r; });
  await a.load([item], read, { relist: async () => { listedByA(); await gate; return [item]; } });
  await listed;
  assert.equal(await b.purge("x"), true); // nothing stored yet: it still writes, so A's condition fails
  letAWrite(); await settle();
  assert.ok(!JSON.stringify(file.data).includes("SECRET"));
});

test("P1 nothing pending, rejected or curator-only is in any snapshot file, in memory or in a public answer", async () => {
  await fresh(SMALL);
  for (const [, url] of PUBLIC_READS) for (let i = 0; i < 2; i++) assert.doesNotMatch(JSON.stringify((await call(url)).body), /PENDING-TEXT|REJECTED-TEXT|PRIVATE-NOTE/, url);
  await settle();
  const files = mem.__dumpPrivate(SNAPSHOT_PREFIX);
  assert.ok(files.length >= 6, files.join());
  assert.doesNotMatch(snapText(), /PENDING-TEXT|REJECTED-TEXT|PRIVATE-NOTE/);
  for (const i of [41, 47]) assert.ok(!snapText().includes(fpId(i)), "a non-public id is in a snapshot");
  assert.deepEqual(mem.__dump(SNAPSHOT_PREFIX), [], "a snapshot reached the public store");
});

test("P2 a curator reading everything puts nothing in the public snapshot", async () => {
  await fresh(SMALL);
  const r = await call("/api/footprints?state=all&limit=100", { headers: curator });
  assert.match(JSON.stringify(r.body), /PENDING-TEXT/);
  await call("/api/manifest", { headers: curator });
  await settle();
  assert.doesNotMatch(snapText(), /PENDING-TEXT|REJECTED-TEXT|PRIVATE-NOTE/);
  assert.match(JSON.stringify((await call(`/api/footprints?state=admitted&limit=5`, { headers: curator })).body), /footprints/);
});

test("F1 an altered snapshot entry is not trusted: the record itself is read again", async () => {
  await fresh(SMALL); await warmAll();
  editPrivate(`${SNAPSHOT_PREFIX}footprints.json`, (s) => { s.entries[fpId(1)].value.body.content.answer = "FORGED"; return s; });
  newServer();
  const { publicBodies } = await loadPublicFootprints();
  assert.match(publicBodies.find((f) => f.id === fpId(1)).content.answer, /^ADMITTED-TEXT 1 /);
  mem.__seedPrivate(`${SNAPSHOT_PREFIX}footprints.json`, "{not json");
  newServer();
  assert.equal((await ids()).length, SMALL.admitted + SMALL.publications);
});

test("F2 a record altered in the store stops being public at once, and is not remembered", async () => {
  await fresh(SMALL); await warmAll();
  editPrivate(`footprints/events/${fpId(1)}.json`, (f) => { f.content.answer = "TAMPERED"; return f; });
  assert.ok(!(await ids()).includes(fpId(1)));
  await settle(); assert.ok(!snapText().includes("TAMPERED"));
});

test("F3 an unreadable admitting review keeps the record private; an unlistable store is an error, never old content", async () => {
  await fresh(SMALL);
  mem.__seedPrivate(reviewPathname(fpId(1), "admit", 1790000000000 + 1e7 + 1), "not json");
  assert.ok(!(await ids()).includes(fpId(1)));
  assert.equal((await ids()).length, SMALL.admitted + SMALL.publications - 1);
  mem.__faults.list = (p) => p.startsWith("footprints/");
  assert.ok((await call("/api/footprints")).status >= 500);
  mem.__faults.list = (p) => p.startsWith("work/");
  assert.equal((await call("/api/open-work")).status, 503);
  mem.__faults.list = null;
});

test("W1 Open Work: a withdrawn event or problem is gone at once and leaves the snapshot", async () => {
  const { problems } = await fresh(SMALL); await warmAll();
  const ev = (await loadPublicWork()).events.find((e) => e.problem_id === problems[0]);
  mem.__seedPrivate(`work/reviews/${ev.id}/${LATER}__retract__00000001.json`, {}); // another server
  assert.ok(!(await loadPublicWork()).events.some((e) => e.id === ev.id));
  await moderateWorkRecord({ record: `${problems[1]}@r1`, action: "retract", curator: "xz", note: "test", nowMs: LATER });
  assert.ok(!(await loadPublicWork()).problems.some((p) => p.id === problems[1]));
  assert.ok(!mem.__readPrivate(`${SNAPSHOT_PREFIX}work.json`).entries[`work/problems/${problems[1]}/r1.json`]);
});

test("W2 Open Work: a test's results leave the answers and the snapshot with the test", async () => {
  await fresh(SMALL); await warmAll();
  const pub = await loadPublicWork();
  const tested = pub.events.find((e) => e.receipt);
  const key = `work/results/${tested.receipt.id}/summary.json`;
  assert.ok(mem.__readPrivate(`${SNAPSHOT_PREFIX}work-extras.json`).entries[key]);
  await moderateWorkRecord({ record: tested.id, action: "retract", curator: "xz", note: "test", nowMs: LATER });
  assert.ok(!(await loadPublicWork()).results.some((r) => r.receipt_id === tested.receipt.id));
  assert.ok(!mem.__readPrivate(`${SNAPSHOT_PREFIX}work-extras.json`).entries[key]);
});

test("C1 contributions and machine positions: a reversed decision shows on the next read", async () => {
  await fresh(SMALL); await warmAll();
  const path = mem.__dumpPrivate("contributions/")[1];
  const before = (await loadApprovedContributions()).length;
  editPrivate(path, (c) => ({ ...c, status: "rejected" }));
  assert.equal((await loadApprovedContributions()).length, before - 1);
  editPrivate(path, (c) => ({ ...c, status: "approved" }));
  assert.equal((await loadApprovedContributions()).length, before);
  const [d] = await loadDerivedPositions(getDefaultStore());
  mem.__seedPrivate(`positions/reviews/${d.id}/${LATER}__reject__00000001.json`, {});
  assert.equal((await loadDerivedPositions(getDefaultStore())).find((x) => x.id === d.id).derivation.review.state, "rejected");
});

test("M1 a caller that changes what it was given does not change what the next caller gets", async () => {
  await fresh(SMALL); await warmAll();
  (await loadPublicFootprints()).publicBodies.forEach((f) => { f.content.answer = "CHANGED"; });
  assert.ok((await loadPublicFootprints()).publicBodies.every((f) => f.content.answer !== "CHANGED"));
});

test("M2 requests that arrive together on a new server share the reads", async () => {
  await fresh(SMALL);
  mem.__resetOps();
  await Promise.all(Array.from({ length: 8 }, () => loadPublicFootprints()));
  await settle();
  assert.ok(mem.__ops.reads <= 2 * (SMALL.admitted + SMALL.publications) + 10, `${mem.__ops.reads} reads`);
});

test("M3 a tampered or unreadable record stays out for every request that shares the read, not just the first", async () => {
  await fresh(SMALL);
  editPrivate(`footprints/events/${fpId(1)}.json`, (f) => { f.content.answer = "TAMPERED"; return f; });
  for (const l of await Promise.all(Array.from({ length: 6 }, ids))) { assert.equal(l.length, SMALL.admitted + SMALL.publications - 1); assert.ok(!l.includes(fpId(1))); }
});

test("F4 a stored snapshot that is behind the store is not believed: a new server serves the changed file", async () => {
  await fresh(SMALL); await warmAll();
  const [path] = mem.__dump("positions/derived/");
  mem.__seed(path, { ...mem.__read(path), summary: "CORRECTED" });
  newServer();
  assert.ok((await loadDerivedPositions(getDefaultStore())).some((d) => d.summary === "CORRECTED"));
});
