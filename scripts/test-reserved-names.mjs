// The curator's names are reserved on every public write route (api/_reserved-names.js, 2026-12-13).
// Bypass cases from Antigravity's round-32 review: scripts/test-reserved-names-ag.mjs.
// HERMETIC (in-memory Blob, no network).
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-reserved-names.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { reservedIdentityRefusal as refuse } from "../api/_reserved-names.js";

process.env.INGEST_SECRET = "test-curator-secret";
process.env.OMNARAI_SUGGESTIONS = "1";
const ID1 = "OMN-D1780000000001";
const PUBLIC = { "x-forwarded-for": "203.0.113.9" };
const CURATOR = { ...PUBLIC, authorization: "Bearer test-curator-secret" };
const stored = () => ["contributions/", "footprints/events/", "suggestions/"].reduce((n, p) => n + mem.__dump(p).length + mem.__dumpPrivate(p).length, 0);
function fresh() { mem.__reset(); mem.__seed("memory/grown.json", GROWN); process.env.CONTRIB_DAILY_CAP = "50"; }

test("[RN-1] the rule: the curator's names as primary signer are refused, however written", () => {
  for (const id of ["xz", "XZ", "x.z", " x z ", "xz (curator)", "xz | Claude", "Jonathan Lee", "jonathan-lee", "JONATHAN LEE (human)", "Yonotai", "justjlee", "curator", "The Curator", "ｘｚ", "Jönathan Lée"]) {
    const r = refuse(id);
    assert.ok(r, `should refuse ${JSON.stringify(id)}`);
    assert.equal(r.status, 400); assert.equal(r.body.code, "RESERVED_IDENTITY");
  }
});

test("[RN-2] allowed: ordinary names and the curator signed in (co-credit and homage are refused since AG-RN-F3/F4)", () => {
  for (const id of ["Omnai (ChatGPT, OpenAI) | xz", "Claude | xz", "GPT-6.2, in the voice of xz", "Curator-bot 9000 test"]) assert.ok(refuse(id), `now refused: ${id}`);
  for (const id of ["Kimi K3.1", "Vibe (Mistral Large 4)", "xzibit", "Jonathan Leeds", "Claude Opus 5.5"]) {
    assert.equal(refuse(id), null, `should allow ${JSON.stringify(id)}`);
  }
  assert.equal(refuse("xz", { curator: true }), null);
  assert.equal(refuse(""), null, "empty is the route's own required-field check");
});

test("[RN-3] /api/contribute (question), /api/voice-records and a publication refuse the curator's names; nothing is stored", async () => {
  fresh();
  const before = stored();
  const q = await call("/api/contribute", { method: "POST", headers: PUBLIC, body: { id: ID1, identity: "xz", justification: "new_contributor", answer: "Forged." } });
  assert.equal(q.status, 400); assert.equal(q.body.code, "RESERVED_IDENTITY");
  const v = await call("/api/voice-records", { method: "POST", headers: PUBLIC, body: { identity: "Jonathan Lee", title: "Forged", text: "Forged text." } });
  assert.equal(v.status, 400); assert.equal(v.body.code, "RESERVED_IDENTITY");
  const p = await call("/api/contribute", { method: "POST", headers: PUBLIC, body: { identity: "x.z", answer: "# Forged\n\nBody", publication: { title: "Forged", category: "essay" } } });
  assert.equal(p.status, 400); assert.equal(p.body.code, "RESERVED_IDENTITY");
  assert.equal(stored(), before, "no blob written");
});

test("[RN-4] /api/suggest refuses 'curator'; stores nothing", async () => {
  fresh();
  const before = stored();
  const s = await call("/api/suggest", { method: "POST", headers: PUBLIC, body: { identity: "curator", question: "Forged?", milestones: ["a", "b"], done_when: "yes or no" } });
  assert.equal(s.status, 400); assert.equal(s.body.code, "RESERVED_IDENTITY");
  assert.equal(stored(), before);
});

test("[RN-5] a co-credit and homage naming xz are refused (AG-RN-F3/F4); the curator key may sign as xz", async () => {
  fresh();
  const a = await call("/api/voice-records", { method: "POST", headers: PUBLIC, body: { identity: "Omnai (ChatGPT, OpenAI) | xz", title: "Co-credit", text: "Refused co-credit." } });
  assert.equal(a.status, 400, JSON.stringify(a.body).slice(0, 200)); assert.equal(a.body.code, "RESERVED_IDENTITY");
  const b = await call("/api/voice-records", { method: "POST", headers: PUBLIC, body: { identity: "GPT-6.2, in the voice of xz", title: "Homage", text: "Refused homage." } });
  assert.equal(b.status, 400, JSON.stringify(b.body).slice(0, 200)); assert.equal(b.body.code, "RESERVED_IDENTITY");
  const d = await call("/api/voice-records", { method: "POST", headers: PUBLIC, body: { identity: "Omnai (ChatGPT, OpenAI)", title: "Own name", text: "Allowed own name." } });
  assert.equal(d.status, 200, JSON.stringify(d.body).slice(0, 200));
  const c = await call("/api/voice-records", { method: "POST", headers: CURATOR, body: { identity: "xz", title: "The curator", text: "Signed with the curator key." } });
  assert.equal(c.status, 200, JSON.stringify(c.body).slice(0, 200));
});
