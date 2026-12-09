// Lineage credits (api/_lineage-credits.js): the curator re-reads a sealed footprint's declared name under today's
// lineage map, BESIDE the body, never inside it. HERMETIC: real handlers through the real vercel.json rewrites over the
// in-memory Blob store.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lineage-credits.mjs
//
// The historical case this exists for: nine Kimi footprints of 5–8 Dec 2026 were admitted before the lineage map knew
// Kimi, so they are sealed "unresolved". The tests recreate that by removing Kimi from the map while one is admitted.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import * as FP from "../api/_footprints.js";
import { SYNTHETIC_LINEAGES } from "../api/_lineages.js";
import { CREDIT_PREFIX, foldCredit, checkCreditRequest, __resetCreditCache } from "../api/_lineage-credits.js";

process.env.INGEST_SECRET = "test-curator-secret";
const CURATOR = { authorization: "Bearer test-curator-secret" };
const REC2 = "OMN-D1781000000003";
const KIMI_NAME = "Kimi K3.1 (Moonshot AI)";

function fresh() { mem.__reset(); mem.__seed("memory/grown.json", GROWN); __resetCreditCache(); }
const tick = () => new Promise((r) => setTimeout(r, 3));
const contribute = (body) => call("/api/contribute", { method: "POST", body: { justification: "independent_objection", ...body } });
async function admitted(body) {
  await tick();
  const r = await contribute(body);
  assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 300));
  const a = await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id }, headers: CURATOR });
  assert.equal(a.status, 200);
  return r.body.footprint_id;
}
// Admit a footprint while the map does not know Kimi: exactly what happened before 2026-12-08 19:00 UTC.
async function admittedBeforeKimi(body) {
  const i = SYNTHETIC_LINEAGES.findIndex((f) => f.family === "Kimi");
  assert.ok(i >= 0, "the map knows Kimi today");
  const [kimi] = SYNTHETIC_LINEAGES.splice(i, 1);
  try { return await admitted(body); } finally { SYNTHETIC_LINEAGES.splice(i, 0, kimi); }
}
const credit = (body, headers = CURATOR) => call("/api/council", { method: "POST", body: { action: "lineage-credit", ...body }, headers });
const one = async (id) => (await call(`/api/footprints?id=${id}`)).body;

test("[LC1] a footprint sealed 'unresolved' before the map knew Kimi can be credited; the sealed body is untouched", async () => {
  fresh();
  const id = await admittedBeforeKimi({ id: REC2, answer: "Kimi: the split is about recoverability.", identity: KIMI_NAME });
  const before = await one(id);
  assert.equal(before.footprint.actor.lineage_id, "unresolved", "sealed at admission, before the map knew Kimi");
  assert.equal(before.lineage_credit, undefined, "no credit until the curator decides");
  const eventsBefore = mem.__dumpPrivate(FP.EVENTS_PREFIX);
  const reviewsBefore = mem.__dumpPrivate("footprints/reviews/");

  const r = await credit({ id, credited_lineage_id: "moonshot-kimi", decided_by: "xz", basis: "declared name re-read under the map of 2026-12-08", content_sha256: before.footprint.integrity.content_sha256 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.changed, true);
  assert.equal(r.body.sealed_lineage_id, "unresolved");
  assert.equal(r.body.lineage_credit.credited_lineage_id, "moonshot-kimi");

  const after = await one(id);
  assert.deepEqual(after.footprint, before.footprint, "the footprint body is byte-for-byte what it was");
  assert.equal(after.footprint.integrity.verified, true, "and still verifies");
  assert.deepEqual(mem.__dumpPrivate(FP.EVENTS_PREFIX), eventsBefore, "no footprint event written");
  assert.deepEqual(mem.__dumpPrivate("footprints/reviews/"), reviewsBefore, "no review written");
  const c = after.lineage_credit;
  assert.equal(c.state, "credited");
  assert.equal(c.sealed_lineage_id, "unresolved");
  assert.equal(c.credited_lineage_id, "moonshot-kimi");
  assert.equal(c.credited_provider, "Moonshot AI");
  assert.equal(c.identity_declared, KIMI_NAME);
  assert.equal(c.method, "declared-name-refold");
  assert.equal(c.scope, "label-only");
  assert.equal(c.decided_by, "xz");
  assert.equal(c.pinned_content_sha256, before.footprint.integrity.content_sha256);
  assert.match(c.note, /never verified/);

  const list = (await call("/api/footprints?limit=100")).body;
  assert.deepEqual(Object.keys(list.lineage_credits), [id], "the listing carries the credit beside the bodies");
  assert.equal(list.lineage_credits[id].credited_lineage_id, "moonshot-kimi");
  assert.ok(list.lineage_credits_note);
  assert.equal(list.footprints.find((f) => f.id === id).actor.lineage_id, "unresolved");
});

test("[LC2] label only: the ?lineage= filter and every count still read the sealed value", async () => {
  fresh();
  const id = await admittedBeforeKimi({ id: REC2, answer: "Kimi: a second reading.", identity: KIMI_NAME });
  await admitted({ id: REC2, answer: "Grok reads it differently.", identity: "Grok" });
  const unresolvedBefore = (await call("/api/footprints?lineage=unresolved&limit=100")).body;
  const ok = await credit({ id, credited_lineage_id: "moonshot-kimi", decided_by: "xz" });
  assert.equal(ok.status, 200);
  const unresolved = (await call("/api/footprints?lineage=unresolved&limit=100")).body;
  assert.ok(unresolved.footprints.some((f) => f.id === id), "still listed under its sealed lineage");
  assert.equal(unresolved.matched, unresolvedBefore.matched);
  assert.equal((await call("/api/footprints?lineage=moonshot-kimi&limit=100")).body.matched, 0, "a credit does not move it into the Kimi filter");
  const plain = (await call("/api/footprints?lineage=grok")).body;
  assert.equal(plain.lineage_credits, undefined, "pages with no credited footprint carry no credit block");
});

test("[LC3] a credit can only re-read the declared name, and only for an admitted, verified footprint", async () => {
  fresh();
  const kimi = await admittedBeforeKimi({ id: REC2, answer: "Kimi reading.", identity: KIMI_NAME });
  const manus = await admitted({ id: REC2, answer: "Manus reading.", identity: "Manus" });
  const claude = await admitted({ id: REC2, answer: "Claude reading.", identity: "Claude" });
  const expect = async (body, status, code, headers) => {
    const r = await credit(body, headers);
    assert.equal(r.status, status, JSON.stringify(r.body));
    if (code) assert.equal(r.body.code, code);
  };
  await expect({ id: kimi, credited_lineage_id: "moonshot-kimi", decided_by: "xz" }, 401, null, {});
  await expect({ id: kimi, credited_lineage_id: "openai-gpt", decided_by: "xz" }, 400, "NOT_WHAT_THE_NAME_SAYS");
  await expect({ id: manus, credited_lineage_id: "openai-gpt", decided_by: "xz" }, 400, "NOT_WHAT_THE_NAME_SAYS");
  await expect({ id: claude, credited_lineage_id: "anthropic-claude", decided_by: "xz" }, 400, "ALREADY_SEALED_AS");
  await expect({ id: kimi, credited_lineage_id: "moonshot", decided_by: "xz" }, 400, "UNKNOWN_LINEAGE");
  await expect({ id: kimi, credited_lineage_id: "moonshot-kimi" }, 400, "BAD_DECIDED_BY");
  await expect({ id: kimi, credited_lineage_id: "moonshot-kimi", decided_by: "xz", content_sha256: "0".repeat(64) }, 409, "PIN_MISMATCH");
  await expect({ id: "OMN-FP-1", credited_lineage_id: "moonshot-kimi", decided_by: "xz" }, 400, "BAD_ID");
  await expect({ id: "OMN-FP-1790000000000-0000abcd", credited_lineage_id: "moonshot-kimi", decided_by: "xz" }, 404, "NOT_FOUND");
  // A pending footprint is not on the public record, so it cannot carry a public credit.
  const i = SYNTHETIC_LINEAGES.findIndex((f) => f.family === "Kimi");
  const [k] = SYNTHETIC_LINEAGES.splice(i, 1);
  let pending;
  try { pending = (await contribute({ id: REC2, answer: "Kimi, not yet admitted.", identity: KIMI_NAME })).body.footprint_id; } finally { SYNTHETIC_LINEAGES.splice(i, 0, k); }
  await expect({ id: pending, credited_lineage_id: "moonshot-kimi", decided_by: "xz" }, 409, "NOT_ADMITTED_OR_UNVERIFIED");
  assert.equal(mem.__dumpPrivate(CREDIT_PREFIX).length + mem.__dump(CREDIT_PREFIX).length, 0, "no refusal wrote anything");
  // …and the check above can see a credit when one IS written (credits live in the private store, under footprints/).
  assert.equal((await credit({ id: kimi, credited_lineage_id: "moonshot-kimi", decided_by: "xz" })).status, 200);
  assert.equal(mem.__dumpPrivate(CREDIT_PREFIX).length, 1);
  assert.equal(mem.__dump(CREDIT_PREFIX).length, 0, "never in the public store");
});

test("[LC4] append-only: repeating is a no-op, a withdrawal hides the credit, a later credit restores it", async () => {
  fresh();
  const id = await admittedBeforeKimi({ id: REC2, answer: "Kimi reading.", identity: KIMI_NAME });
  assert.equal((await credit({ id, credited_lineage_id: "moonshot-kimi", decided_by: "xz" })).body.changed, true);
  const again = await credit({ id, credited_lineage_id: "moonshot-kimi", decided_by: "xz" });
  assert.equal(again.body.changed, false);
  assert.equal(again.body.events, 1);
  const w = await credit({ id, withdraw: true, decided_by: "xz", basis: "test withdrawal" });
  assert.equal(w.status, 200);
  assert.equal(w.body.changed, true);
  assert.equal((await one(id)).lineage_credit, undefined, "withdrawn: nothing shown");
  assert.equal((await credit({ id, withdraw: true, decided_by: "xz" })).body.changed, false, "withdrawing twice appends nothing");
  const back = await credit({ id, credited_lineage_id: "moonshot-kimi", decided_by: "xz" });
  assert.equal(back.body.events, 3, "credit, withdraw, credit: all three kept");
  assert.equal((await one(id)).lineage_credit.events, 3);
});

test("[LC5] a credit whose pin no longer matches the record is shown as not applied", () => {
  const fp = { id: "OMN-FP-1790000000000-0000abcd", actor: { identity_declared: KIMI_NAME, lineage_id: "unresolved" }, integrity: { content_sha256: "a".repeat(64) } };
  const blob = { footprint_id: fp.id, events: [{ type: "credit", content_sha256: "b".repeat(64), sealed_lineage_id: "unresolved", credited_lineage_id: "moonshot-kimi", identity_declared: KIMI_NAME, method: "declared-name-refold", decided_by: "xz", recorded_at: "2026-12-09T00:00:00.000Z" }] };
  assert.equal(foldCredit(blob, fp).state, "not-applied");
  assert.match(foldCredit(blob, fp).not_applied_because, /pin/);
  assert.equal(foldCredit({ ...blob, events: [{ ...blob.events[0], content_sha256: "a".repeat(64) }] }, fp).state, "credited");
  assert.equal(foldCredit({ ...blob, events: [{ ...blob.events[0], content_sha256: "a".repeat(64), sealed_lineage_id: "perplexity" }] }, fp).state, "not-applied");
  assert.equal(foldCredit(null, fp), null);
  assert.equal(foldCredit({ events: [] }, fp), null);
});

test("[LC6] the pure checks agree with the map: a bare harness or an unknown name has nothing to credit", () => {
  const fp = (identity, lineage_id = "unresolved") => ({ id: "OMN-FP-1790000000000-0000abcd", actor: { identity_declared: identity, lineage_id }, integrity: { content_sha256: "a".repeat(64) } });
  assert.equal(checkCreditRequest(fp(KIMI_NAME), { credited_lineage_id: "moonshot-kimi", decided_by: "xz" }), null);
  assert.equal(checkCreditRequest(fp("Kimi Chat (Moonshot AI), version undeclared; carried by the human user"), { credited_lineage_id: "moonshot-kimi", decided_by: "xz" }), null);
  for (const name of ["Manus", "Buffy (Freebuff coding agent)", "ARC", "Zephyrine 2"]) {
    assert.equal(checkCreditRequest(fp(name), { credited_lineage_id: "moonshot-kimi", decided_by: "xz" }).code, "NOT_WHAT_THE_NAME_SAYS", name);
  }
  assert.equal(checkCreditRequest(fp(KIMI_NAME), { decided_by: "xz" }), null, "a withdrawal names no lineage");
});
