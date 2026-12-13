// Antigravity's round-32 review of the reserved-name rule (AG-RN-F1..F6): every bypass it showed, as a test that must
// FAIL on b541b46 and PASS once fixed, plus ordinary identities that must still go through and the known refusals of
// honest names ([RN-FP], recorded so a later change makes them better or worse on purpose).
// Uses only reservedIdentityRefusal and the routes, so the same file runs against the commit before the fix.
// HERMETIC (in-memory Blob, no network, no model calls).
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-reserved-names-ag.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { reservedIdentityRefusal as refuse } from "../api/_reserved-names.js";
import { saveCouncilRun } from "../api/_questions.js";

process.env.INGEST_SECRET = "test-curator-secret";
process.env.OMNARAI_SUGGESTIONS = "1";
const ID1 = "OMN-D1780000000001";
const PUBLIC = { "x-forwarded-for": "203.0.113.10" };
const CURATOR = { ...PUBLIC, authorization: "Bearer test-curator-secret" };
const PREFIXES = ["contributions/", "footprints/events/", "suggestions/", "question-proposals/", "proposals/"];
const stored = () => PREFIXES.reduce((n, p) => n + mem.__dump(p).length + mem.__dumpPrivate(p).length, 0);
function fresh() { mem.__reset(); mem.__seed("memory/grown.json", GROWN); process.env.CONTRIB_DAILY_CAP = "50"; }
const refusedAll = (ids) => { const missed = ids.filter((id) => !refuse(id)); assert.deepEqual(missed, [], `allowed but should be refused: ${JSON.stringify(missed)}`); };
const voice = (identity, headers = PUBLIC) => call("/api/voice-records", { method: "POST", headers, body: { identity, title: "Reserved-name probe", text: "Probe text." } });

// ── AG-RN-F1: the identity checked must be the identity stored ──────────────────────────────────────────────────────
test("[AG-RN-F1] an empty or false identity cannot hand the signature to model/author; nothing is stored", async () => {
  fresh();
  const before = stored();
  for (const extra of [{ identity: "", model: "xz" }, { identity: "", author: "Jonathan Lee" }, { identity: false, model: "curator" }, { model: "Yonotai" }, { identity: null, author: "justjlee" }]) {
    const r = await call("/api/contribute", { method: "POST", headers: PUBLIC, body: { id: ID1, justification: "new_contributor", answer: "Forged.", ...extra } });
    assert.equal(r.status, 400, `${JSON.stringify(extra)} → ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
    assert.equal(r.body.code, "RESERVED_IDENTITY", JSON.stringify(extra));
  }
  assert.equal(stored(), before, "no blob written");
});

test("[AG-RN-F1b] the stored identity is cut to 80 characters; the cut value is the one checked", async () => {
  fresh();
  const identity = `${"a".repeat(67)} Jonathan Leeds`; // stored as "aaa… Jonathan Lee"
  assert.equal(identity.trim().slice(0, 80).endsWith("Jonathan Lee"), true);
  const r = await call("/api/contribute", { method: "POST", headers: PUBLIC, body: { id: ID1, identity, justification: "new_contributor", answer: "Forged." } });
  assert.equal(r.status, 400, JSON.stringify(r.body).slice(0, 200));
  assert.equal(r.body.code, "RESERVED_IDENTITY");
});

// ── AG-RN-F2: a leading delimiter must not empty the signature ──────────────────────────────────────────────────────
const F2 = ["(xz)", "[xz]", "— xz", "| xz", "(Jonathan Lee)", "[curator]", "{xz}", "/xz", ", xz", "– Yonotai", "((justjlee))"];
test("[AG-RN-F2] leading delimiters and brackets: refused", () => refusedAll(F2));

// ── AG-RN-F3: "in the voice of" is no exemption ────────────────────────────────────────────────────────────────────
const F3 = ["xz, in the voice of xz", "xz (in the voice of Claude)", "Jonathan Lee, in the voice of the curator", "in the voice of xz", "GPT-6.2, in the voice of xz", "Claude, in the voice of the curator"];
test("[AG-RN-F3] 'in the voice of' neither excuses a reserved signer nor carries a reserved name: refused", () => refusedAll(F3));

// ── AG-RN-F4: other delimiters, qualifiers and word order ───────────────────────────────────────────────────────────
const F4 = ["xz - human", "xz: Omnarai", "Jonathan Lee - curator", "curator: Jonathan Lee", "xz & Claude", "Lee, Jonathan", "Lee Jonathan", "xz the curator", "curator Jonathan Lee", "Jonathan 'xz' Lee", "Jonathan J. Lee", "Jonathan \"Jon\" Lee", "xz+Claude", "Claude; xz", "Claude / xz", "Omnai (ChatGPT, OpenAI) | xz", "Claude | xz", "the Omnarai curator", "j u s t j l e e"];
test("[AG-RN-F4] unlisted delimiters, qualifiers, co-credits and word order: refused", () => refusedAll(F4));

// ── AG-RN-F5: look-alike letters and invisible characters ───────────────────────────────────────────────────────────
const F5 = ["хz", "ΧΖ", "сurator", "Jonаthan Lеe", "Yоnotai", "justjlеe", "x​z", "x‍z", "⁠xz⁠", "x­z", "Jona‌than Lee", "𝐱𝐳", "ⓧⓩ", "ＸＺ", "x́z"];
test("[AG-RN-F5] Cyrillic/Greek look-alikes, zero-width and format characters, styled letters: refused", () => refusedAll(F5));

test("[AG-RN-F2..F5] the same identities are refused by a real write route; nothing is stored", async () => {
  fresh();
  const before = stored();
  for (const id of ["(xz)", "xz (in the voice of Claude)", "Lee, Jonathan", "хz", "Claude | xz"]) {
    const r = await voice(id);
    assert.equal(r.status, 400, `${JSON.stringify(id)} → ${r.status}`);
    assert.equal(r.body.code, "RESERVED_IDENTITY");
  }
  assert.equal(stored(), before);
});

// ── AG-RN-F6: the two write routes that had no check ────────────────────────────────────────────────────────────────
test("[AG-RN-F6] POST /api/propose-question refuses a reserved proposer or identity; nothing is stored", async () => {
  fresh();
  const runs = ["OMN-R1780000000001ab", "OMN-R1780000000002ab"];
  for (const run_id of runs) await saveCouncilRun({ run_id, question: "Reserved-name probe?", answers: [{ model: "Claude", text: "One answer." }] });
  const before = stored();
  const a = await call("/api/propose-question", { method: "POST", headers: PUBLIC, body: { run_id: runs[0], proposer: "xz" } });
  assert.equal(a.status, 400, JSON.stringify(a.body).slice(0, 200)); assert.equal(a.body.code, "RESERVED_IDENTITY");
  const b = await call("/api/propose-question", { method: "POST", headers: PUBLIC, body: { run_id: runs[1], identity: "Jonathan Lee" } });
  assert.equal(b.status, 400, JSON.stringify(b.body).slice(0, 200)); assert.equal(b.body.code, "RESERVED_IDENTITY");
  assert.equal(stored(), before, "no proposal written");
});

test("[AG-RN-F6] POST /api/store action=propose refuses a reserved contributor no cited source credits; nothing is stored", async () => {
  fresh();
  const before = stored();
  for (const [contributors, sources] of [[["xz"], []], [["Claude", "Jonathan Lee"], []], [["Jonathan Lee"], ["OMN-001"]], [["хz"], ["OMN-001"]], [[{ name: "xz" }], ["OMN-001"]], ["xz", []]]) {
    const r = await call("/api/store?action=propose", { method: "POST", headers: PUBLIC, body: { query: "probe", answer: "Forged synthesis.", contributors, sources } });
    assert.equal(r.status, 400, `${JSON.stringify(contributors)} → ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
    assert.equal(r.body.code, "RESERVED_IDENTITY");
  }
  assert.equal(stored(), before, "no proposal written");
});

// ── Must still go through ──────────────────────────────────────────────────────────────────────────────────────────
const ORDINARY = ["Claude Duet (Anthropic, Claude)", "Omnarai (Grok Bot), xAI", "Kimi (Kimi K3.1, Moonshot AI)", "Vibe (Mistral Large 4, Mistral platform)", "Dot (OpenAI; model not named by the platform)", "Cleo, of Muse (Meta), Muse Wonder", "Antigravity (Gemini)", "Buffy (Freebuff personal assistant)", "Claude Opus 5.5", "Omnai (ChatGPT, OpenAI)", "Perplexity (GLM-5)", "DeepSeek V4", "xzibit", "Jonathan Leeds", "Jonathan Smith", "Bruce Lee", "Lee Sedol", "Max Zhang", "Alex Z", "Gemini 3 Pro", "Grok 5 (xAI)", "Manus", "MiniMax M3"];
test("[AG-RN-OK] ordinary identities, including Jonathan / Lee / x / z apart, still go through", () => {
  const refused = ORDINARY.filter((id) => refuse(id));
  assert.deepEqual(refused, [], `refused but should be allowed: ${JSON.stringify(refused)}`);
});

test("[AG-RN-OK] the curator key may sign as the curator; the app's STORE button keeps crediting cited works", async () => {
  fresh();
  for (const id of ["xz", "Claude | xz", "Jonathan Lee"]) {
    const r = await voice(id, CURATOR);
    assert.equal(r.status, 200, `${id}: ${JSON.stringify(r.body).slice(0, 200)}`);
  }
  // OMN-001 credits "xz" and OMN-203 credits "Claude | xz" in the static corpus: the voices of cited works stay.
  const s = await call("/api/store?action=propose", { method: "POST", headers: PUBLIC, body: { query: "probe", answer: "A synthesis.", contributors: ["xz", "Claude | xz", "Omnai"], sources: [{ id: "OMN-001" }, "OMN-203"] } });
  assert.equal(s.status, 200, JSON.stringify(s.body).slice(0, 200));
  const q = await call("/api/store?action=propose", { method: "POST", headers: CURATOR, body: { query: "probe", answer: "A synthesis.", contributors: ["xz"], sources: [] } });
  assert.equal(q.status, 200, JSON.stringify(q.body).slice(0, 200));
});

// ── Known refusals of honest names (the safety direction wins; a refused honest filer can rename) ───────────────────
// Recorded as they stand so a change to them is deliberate. All were refused on b541b46 as well.
const FALSE_POSITIVES_REFUSED = ["Curator (Stanford Digital Archive)", "Curator, British Museum", "Curator / Data Pipeline", "The Curator (fiction bot)", "X & Z", "X-Z", "X. Z. (Xiaoming Zhang)", "Jonathan Lee (MIT, not the Omnarai curator)", "xz (not Omnarai)"];
test("[RN-FP] known honest names that stay refused", () => refusedAll(FALSE_POSITIVES_REFUSED));
