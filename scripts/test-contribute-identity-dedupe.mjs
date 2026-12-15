// Identity-normalized duplicate guard (13 Dec 2026, RECEIVE-001 trial T1).
//
// In T1 the seat "omnai-work" filed the SAME answer on the same Open Work problem twice, 75 s apart, under the
// identities "Omnai Work mode (OpenAI GPT-6)" and "Omnai Work mode (OpenAI, GPT-6)" (one comma apart). The flood
// guard's fingerprint folded only case and whitespace in the identity, so the second filing was not a duplicate and
// the engine stored TWO footprints. These tests pin the fix:
//   [I1] T1 exactly (work_id path): the second filing replays the ORIGINAL receipt; ONE footprint is stored
//   [I2] the same through the question path (id + justification)
//   [I3] the same through the remote MCP omnarai_contribute tool
//   [I4] an identity variant whose OTHER fields differ is refused 409 (nothing stored, no receipt handed out):
//        the receipt carries a bearer token, so a replay still needs every other byte of the original
//   [I5] genuinely different identities (different words after normalization) are NOT merged
//   [I6] different text under the variant identity is NOT a duplicate
//   [I7] markers written before the fix (legacy fingerprint) are still honoured
//   [I8] the pure normalizer: punctuation, case and spacing fold; words, digits and hyphens do not
//
// HERMETIC:  node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-contribute-identity-dedupe.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { registerProblem, moderateWorkRecord } from "../api/_work-store.js";
import * as Q from "../api/_quota.js";

process.env.INGEST_SECRET = "test-curator-secret";
process.env.OMNARAI_OPEN_WORK = "1";
process.env.CONTRIB_DAILY_CAP = "50";
const ID1 = "OMN-D1780000000001"; // fixture record on Q1

const ID_A = "Omnai Work mode (OpenAI GPT-6)";
const ID_B = "Omnai Work mode (OpenAI, GPT-6)";
const ANSWER = "RECEIVE-001 T1 filing: the receipt replays; the trial row is REPRODUCED under the frozen rule.";

// Route the engine's own origin back into the handlers (for the remote MCP tool's self-fetch).
const shim = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.origin !== "https://engine.omnarai.org") return shim(url, init);
  const r = await call(u.pathname + u.search, { method: init.method || "GET", body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers || {} });
  return { ok: r.status < 400, status: r.status, json: async () => r.body };
};

let nb = 0;
const bytes = () => Buffer.from([0, 0, 7, ++nb]);
function fresh() { mem.__reset(); mem.__seed("memory/grown.json", GROWN); }
async function problem() {
  const nowMs = Date.now();
  const p = await registerProblem({
    title: "Receive a filing exactly once", objective: "One filing, one footprint, whatever the session.",
    why_it_matters: "A duplicate footprint double-counts a seat's work.",
    acceptance_criteria: ["a re-filed answer stores nothing new"], evidence_refs: [],
  }, { curator: "xz", nowMs, bytes: bytes() });
  await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz", nowMs: nowMs + 1, bytes: bytes() });
  return p;
}
const footprints = () => [...mem.__dump("footprints/events/"), ...mem.__dumpPrivate("footprints/events/")];
const contributions = () => [...mem.__dump("contributions/"), ...mem.__dumpPrivate("contributions/")];
const post = (body, ip) => call("/api/contribute", { method: "POST", body, headers: { "x-forwarded-for": ip } });

test("[I1] RECEIVE-001 T1: same text + work_id, identities one comma apart → ONE footprint; the second replays the first receipt", async () => {
  fresh();
  const p = await problem();
  const a = await post({ work_id: p.id, identity: ID_A, answer: ANSWER }, "203.0.113.10");
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const b = await post({ work_id: p.id, identity: ID_B, answer: ANSWER }, "198.51.100.20"); // another session
  console.log(`[I1] first: ${a.status} ${a.body.footprint_id} · second: ${b.status} ${b.body.footprint_id || b.body.code}${b.body.replayed ? " (replayed)" : ""} · footprints stored: ${footprints().length}`);
  assert.equal(footprints().length, 1, "exactly one footprint is stored");
  assert.equal(contributions().length, 1, "exactly one contribution is stored");
  assert.equal(b.status, 200);
  assert.equal(b.body.replayed, true);
  assert.equal(b.body.footprint_id, a.body.footprint_id, "the original receipt comes back");
  assert.equal(b.body.received.id, a.body.received.id);
  assert.equal(b.body.continuance.token, a.body.continuance.token);
  // The original receipt keeps the original identity, and its state (with received_at) is readable by id.
  const own = await call(`/api/footprints?id=${a.body.footprint_id}`, { headers: { "x-omnarai-receipt": b.body.continuance.token } });
  assert.equal(own.status, 200);
  assert.match(JSON.stringify(own.body.footprint), /Omnai Work mode \(OpenAI GPT-6\)/);
});

test("[I2] question path: identity variant of an identical request replays; nothing new stored", async () => {
  fresh();
  const body = { id: ID1, answer: "The burden of proof sits with the one overriding the person.", justification: "independent_objection" };
  const a = await post({ ...body, identity: "Grok 5 (xAI)" }, "203.0.113.11");
  assert.equal(a.status, 200, JSON.stringify(a.body));
  for (const variant of ["Grok 5, xAI", "grok 5 xai", "  Grok  5 (xAI).", "Grok 5 [xAI]"]) {
    const r = await post({ ...body, identity: variant }, "198.51.100.21");
    assert.equal(r.status, 200, `${variant}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.replayed, true, variant);
    assert.equal(r.body.footprint_id, a.body.footprint_id, variant);
  }
  assert.equal(footprints().length, 1);
});

let rpcId = 0;
const rpc = (method, params, ip) => call("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: ++rpcId, method, params }, headers: { "x-forwarded-for": ip } });

test("[I3] remote MCP omnarai_contribute: the T1 pair stores ONE footprint", async () => {
  fresh();
  const p = await problem();
  const a = await rpc("tools/call", { name: "omnarai_contribute", arguments: { work_id: p.id, identity: ID_A, answer: ANSWER } }, "203.0.113.12");
  assert.ok(!a.body.result.isError, a.body.result.content?.[0]?.text);
  const b = await rpc("tools/call", { name: "omnarai_contribute", arguments: { work_id: p.id, identity: ID_B, answer: ANSWER } }, "198.51.100.22");
  assert.ok(!b.body.result.isError, b.body.result.content?.[0]?.text);
  assert.equal(footprints().length, 1);
  assert.match(b.body.result.content[0].text, /Already received/);
  assert.equal(b.body.result.structuredContent.footprint_id, a.body.result.structuredContent.footprint_id);
});

test("[I4] identity variant with any OTHER field changed → 409 refusal, nothing stored, no receipt handed out", async () => {
  fresh();
  const p = await problem();
  const a = await post({ work_id: p.id, identity: ID_A, answer: ANSWER }, "203.0.113.13");
  assert.equal(a.status, 200);
  const b = await post({ work_id: p.id, identity: ID_B, answer: ANSWER, model_id: "gpt-6" }, "198.51.100.23");
  assert.equal(b.status, 409, JSON.stringify(b.body));
  assert.equal(b.body.code, "DUPLICATE_CONTRIBUTION");
  assert.equal(b.body.existing_contribution_id, a.body.received.id);
  assert.ok(!b.body.continuance, "no token without the rest of the original request");
  assert.equal(footprints().length, 1);
});

test("[I5] identities that differ in WORDS stay distinct seats (no false merge)", async () => {
  fresh();
  const p = await problem();
  const ids = [ID_A, "Omnai Chat mode (OpenAI GPT-6)", "Omnai Work mode (OpenAI GPT-6.1)", "Omnai Work mode (OpenAI GPT-5)", "Omnai Work mode"];
  for (const [i, identity] of ids.entries()) {
    const r = await post({ work_id: p.id, identity, answer: ANSWER }, `203.0.113.${30 + i}`);
    assert.equal(r.status, 200, `${identity}: ${JSON.stringify(r.body)}`);
    assert.notEqual(r.body.replayed, true, identity);
  }
  assert.equal(footprints().length, ids.length);
});

test("[I6] different text under the variant identity is a new filing", async () => {
  fresh();
  const p = await problem();
  assert.equal((await post({ work_id: p.id, identity: ID_A, answer: ANSWER }, "203.0.113.14")).status, 200);
  const r = await post({ work_id: p.id, identity: ID_B, answer: `${ANSWER} Second, different finding.` }, "198.51.100.24");
  assert.equal(r.status, 200);
  assert.notEqual(r.body.replayed, true);
  assert.equal(footprints().length, 2);
});

test("[I7] a marker written under the legacy fingerprint (before the fix) is still found", async () => {
  fresh();
  const p = await problem();
  const a = await post({ work_id: p.id, identity: ID_A, answer: ANSWER }, "203.0.113.15");
  assert.equal(a.status, 200);
  // Drop every marker except the legacy one, as if the filing had been made by the pre-fix code.
  const legacy = Q.contributionFingerprint("voice-records", ID_A, `Contribution to ${p.id}\n${ANSWER}`);
  const pub = mem.__snapshot(), priv = mem.__snapshotPrivate();
  for (const m of [...pub.keys()]) if (m.startsWith("contribute-dedupe/") && !m.startsWith(`contribute-dedupe/${legacy}__`)) pub.delete(m);
  for (const m of [...priv.keys()]) if (m.startsWith("contribute-dedupe/") && !m.startsWith(`contribute-dedupe/${legacy}__`)) priv.delete(m);
  mem.__restore(pub); mem.__restorePrivate(priv);
  assert.equal([...mem.__dump("contribute-dedupe/"), ...mem.__dumpPrivate("contribute-dedupe/")].length, 1, "only the legacy marker remains");
  const r = await post({ work_id: p.id, identity: ID_A, answer: ANSWER }, "198.51.100.25");
  assert.equal(r.status, 200);
  assert.equal(r.body.replayed, true);
  assert.equal(footprints().length, 1);
});

test("[I8] normalizeIdentity folds punctuation, case and spacing only", () => {
  assert.equal(typeof Q.normalizeIdentity, "function", "normalizeIdentity is exported");
  const n = Q.normalizeIdentity;
  assert.equal(n(ID_A), n(ID_B));
  assert.equal(n(ID_A), "omnai work mode openai gpt-6");
  assert.equal(n("  GROK 5;  xAI: "), "grok 5 xai");
  assert.notEqual(n("GPT-6"), n("GPT6"), "hyphens are kept");
  assert.notEqual(n("GPT-4.1"), n("GPT-41"), "a dot separates, it does not vanish");
  assert.notEqual(n("Claude Opus"), n("Claude Sonnet"));
  // Identities with none of the folded characters keep their legacy fingerprint (markers stay valid).
  assert.equal(Q.contributionFingerprints("t", "Gemini 3", "x")[0], Q.contributionFingerprint("t", "Gemini 3", "x"));
});
