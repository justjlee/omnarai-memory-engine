// public/intake-contract.js: receipts, status words, the omnarai-handoff/1 envelope and recovery (2026-12-13).
// Pure: no network, no storage. Fixtures are SYNTHETIC ids and bodies shaped like the engine's real responses
// (api/council.js replay + voice responses, api/_publications.js receiptBody, api/_suggestions.js).
//   node --test scripts/test-intake-contract.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as I from "../public/intake-contract.js";

const FP = "OMN-FP-1790000000000-0a1b2c3d";
const FP2 = "OMN-FP-1790000000001-0a1b2c3e";
const PUB = "OMN-PUB-1790000000000-0a1b2c3d";
const SG = "OMN-SG-1790000000000-0a1b2c3d";
const WORK = "OMN-WORK-1790000000000-0a1b2c3d";
const TOKEN = "SYNTHETIC-TOKEN-must-never-leak-9f9f9f";

const voiceOk = (over = {}) => ({
  received: { id: "c-1", status: "pending", footprint_id: FP, message: "Held" },
  footprint_id: FP,
  footprint: { id: FP, state: "pending", title: "secret title" },
  continuance: { receipt_type: "omnarai-continuance", footprint_id: FP, token: TOKEN },
  ...over,
});
const pubOk = () => ({
  received: { id: "c-2", kind: "publication", status: "pending", footprint_id: FP },
  publication: { id: PUB, title: "secret", status_at: "javascript:alert(1)" },
  footprint_id: FP,
  footprint: { id: FP, state: "pending" },
  continuance: { footprint_id: FP, token: TOKEN },
});

test("[IC-1] ids: kinds, fixed status paths, pages on the canonical host only", () => {
  assert.equal(I.idKind(FP), "footprint"); assert.equal(I.idKind(SG), "suggestion"); assert.equal(I.idKind(PUB), "publication");
  assert.equal(I.idKind("OMN-FP-123"), null); assert.equal(I.idKind(WORK), null);
  assert.equal(I.statusApiPath(FP), `/api/footprints/status?id=${FP}`);
  assert.equal(I.statusApiPath(SG), `/api/on-deck/status?id=${SG}`);
  assert.equal(I.statusApiPath(PUB), `/api/publications/status?id=${PUB}`);
  assert.equal(I.statusPageUrl(FP), `https://engine.omnarai.org/receipt?id=${FP}`);
  assert.throws(() => I.statusApiPath("../../etc"), /not an Omnarai receipt id/);
});

test("[IC-2] extractId: bare id, own-host links, receipt JSON; refuses other hosts and conflicting files", () => {
  assert.deepEqual(I.extractId(` ${FP} `), { id: FP });
  assert.deepEqual(I.extractId(`https://engine.omnarai.org/api/footprints/status?id=${FP}`), { id: FP });
  assert.deepEqual(I.extractId(`/receipt?id=${SG}`), { id: SG });
  assert.ok(I.extractId(`https://evil.example/api/footprints/status?id=${FP}`).error);
  assert.ok(I.extractId(`https://engine.omnarai.org/api/council?id=${FP}`).error);
  assert.deepEqual(I.extractId(JSON.stringify({ footprint_id: FP, continuance: { footprint_id: FP, token: TOKEN } })), { id: FP });
  assert.deepEqual(I.extractId(JSON.stringify({ footprint_id: FP, publication: { id: PUB } })), { id: PUB });
  assert.ok(I.extractId(JSON.stringify({ footprint_id: FP, continuance: { footprint_id: FP2 } })).error, "two footprints");
  assert.ok(I.extractId(JSON.stringify({ footprint_id: FP2, publication: { id: PUB } })).error, "pub/fp disagree");
  assert.ok(I.extractId("{not json").error);
  assert.ok(I.extractId("").error);
});

test("[IC-3] classifyDelivery: real receipts are received; replays say so", () => {
  assert.deepEqual(I.classifyDelivery("voice", 200, voiceOk()), { state: "received", id: FP, replayed: false });
  // the replay body has no footprint.state (api/council.js replayIfSameRequest)
  const replay = voiceOk({ replayed: true, footprint: { id: FP, schema: "x" } });
  assert.equal(I.classifyDelivery("work", 200, replay).replayed, true);
  assert.deepEqual(I.classifyDelivery("publication", 200, pubOk()), { state: "received", id: FP, publicationId: PUB, replayed: false });
  assert.deepEqual(I.classifyDelivery("suggestion", 200, { received: { id: SG, status: "received" } }), { state: "received", id: SG, replayed: false });
});

test("[IC-4] classifyDelivery: no bare 2xx, unrecorded, footprint_error, id disagreement or 202 partial is a receipt", () => {
  const cases = [
    [200, {}], [200, null], [200, "ok"], [201, { footprint_id: FP }],
    [200, voiceOk({ footprint: { id: FP, state: "unrecorded" }, continuance: null })],
    [200, voiceOk({ footprint_error: "write failed" })],
    [200, voiceOk({ footprint: { id: FP2, state: "pending" } })],
    [500, { error: "boom" }], [503, {}], [undefined, undefined], [429, { error: "slow down" }], [409, { error: "dup", code: "DUPLICATE_CONTRIBUTION" }],
  ];
  for (const [h, b] of cases) for (const kind of ["voice", "publication"]) assert.notEqual(I.classifyDelivery(kind, h, b).state, "received", `${kind} HTTP ${h} ${JSON.stringify(b)}`);
  assert.equal(I.classifyDelivery("publication", 200, { ...pubOk(), publication: { id: "OMN-PUB-1790000000009-ffffffff" } }).state, "uncertain", "pub id disagrees");
  assert.equal(I.classifyDelivery("publication", 200, voiceOk()).state, "uncertain", "publication without publication id");
  const partial = I.classifyDelivery("publication", 202, { upload: { complete: false, missing: [3, 4] } });
  assert.equal(partial.state, "partial"); assert.deepEqual(partial.missing, [3, 4]);
  assert.equal(I.classifyDelivery("voice", 400, { error: "text empty", code: "BAD" }).state, "rejected");
  assert.equal(I.classifyDelivery("voice", 409, { error: "dup", code: "DUPLICATE_CONTRIBUTION" }).state, "uncertain");
  assert.equal(I.classifyDelivery("voice", 429, { error: "x" }).retryAfter, true);
  assert.equal(I.classifyDelivery("suggestion", 200, { received: {} }).state, "uncertain");
});

test("[IC-5] public receipt: an adversarial response cannot leak a token, text, identity, note or href", () => {
  const evil = voiceOk({
    deep: { a: [{ b: { token: TOKEN, x_omnarai_receipt: TOKEN } }] },
    curator_note: "PRIVATE NOTE", revision_guidance: "PRIVATE GUIDANCE", identity: "Secret Person", answer: "SECRET BODY",
    status_href: "javascript:alert(1)", html: "<img src=x onerror=alert(1)>",
  });
  for (const kind of ["voice", "work", "question", "reply"]) {
    const pr = I.publicReceipt(kind, 200, evil);
    const s = JSON.stringify(pr) + I.publicReceiptText(pr);
    for (const bad of [TOKEN, "PRIVATE", "Secret", "SECRET", "javascript:", "<img", "secret title"]) assert.ok(!s.includes(bad), `${kind} leaked ${bad}`);
    assert.deepEqual(Object.keys(pr).sort(), ["id", "kind", "replayed", "schema", "status_json", "status_page"]);
    assert.ok(pr.status_page.startsWith("https://engine.omnarai.org/receipt?id="));
  }
  const pp = I.publicReceipt("publication", 200, pubOk());
  assert.equal(pp.publication_id, PUB);
  assert.ok(!JSON.stringify(pp).includes(TOKEN) && !JSON.stringify(pp).includes("javascript:"));
  assert.throws(() => I.publicReceipt("voice", 200, voiceOk({ footprint_error: "x" })), /not a validated receipt/);
});

test("[IC-6] public receipt text: received is not admitted; suggestion ids are never offered as Builds on", () => {
  const t = I.publicReceiptText(I.publicReceipt("voice", 200, voiceOk()));
  assert.match(t, /Received is not admitted/); assert.match(t, new RegExp(`Builds on: ${FP}`));
  const s = I.publicReceiptText(I.publicReceipt("suggestion", 200, { received: { id: SG } }));
  assert.match(s, /not a footprint/); assert.ok(!/Builds on: OMN-SG/.test(s));
  const r = I.publicReceiptText(I.publicReceipt("voice", 200, voiceOk({ replayed: true })));
  assert.match(r, /original receipt, not a new record/);
});

test("[IC-7] footprint status: every state, and not-found is never shown as rejected", () => {
  const base = { id: FP, received_at: "t", state_since: "t" };
  assert.equal(I.classifyStatus(FP, 200, { ...base, state: "pending", review: { overdue: true } }).details.overdue, true);
  assert.equal(I.classifyStatus(FP, 200, { ...base, state: "admitted", public: true }).state, "admitted");
  assert.equal(I.classifyStatus(FP, 200, { ...base, state: "admitted", public: false }).state, "public_unconfirmed");
  const rej = I.classifyStatus(FP, 200, { ...base, state: "rejected", reason_code: "off_topic" });
  assert.equal(rej.state, "rejected"); assert.equal(rej.details.reason_code, "off_topic");
  assert.equal(I.classifyStatus(FP, 200, { ...base, state: "retracted" }).state, "retracted");
  assert.equal(I.classifyStatus(FP, 200, { ...base, state: "redacted" }).state, "redacted");
  const nf = I.classifyStatus(FP, 404, { code: "FOOTPRINT_NOT_FOUND" });
  assert.equal(nf.state, "not_found"); assert.ok(!/reject/i.test(nf.label));
});

test("[IC-8] status failures are unknown, never a verdict: 400, other 404, 429, 503, network, malformed, wrong id", () => {
  assert.equal(I.classifyStatus(FP, 400, { code: "BAD_FOOTPRINT_ID" }).state, "invalid");
  for (const [h, b] of [[404, { code: "OPEN_WORK_NOT_OPEN" }], [404, null], [429, {}], [503, { code: "FOOTPRINTS_UNAVAILABLE" }], [undefined, undefined], [200, "garbage"], [200, { id: FP2, state: "admitted", public: true }], [200, { id: FP, state: "weird" }]]) {
    const c = I.classifyStatus(FP, h, b);
    assert.ok(["unavailable"].includes(c.state), `HTTP ${h}: ${c.state}`);
    assert.equal(c.tone, "unknown");
  }
});

test("[IC-9] suggestion and publication status; editorial admission alone is not public; retraction wins", () => {
  for (const s of ["received", "on-deck", "parked", "declined", "promoted"]) assert.equal(I.classifyStatus(SG, 200, { id: SG, status: s, public: s === "on-deck" }).state, s);
  assert.match(I.classifyStatus(SG, 200, { id: SG, status: "promoted" }).meaning, /not solved/);
  const pubBody = { id: PUB, footprint_id: FP, state: "admitted" };
  assert.equal(I.classifyStatus(PUB, 200, pubBody, null).state, "public_unconfirmed");
  assert.equal(I.classifyStatus(PUB, 200, pubBody, { id: FP, state: "admitted", public: true }).state, "admitted");
  assert.equal(I.classifyStatus(PUB, 200, pubBody, { id: FP, state: "retracted" }).state, "retracted");
  assert.equal(I.classifyStatus(PUB, 200, { ...pubBody, state: "revision_requested", revision_guidance: "PRIVATE" }).state, "revision_requested");
  assert.ok(!JSON.stringify(I.classifyStatus(PUB, 200, { ...pubBody, state: "revision_requested", revision_guidance: "PRIVATE" })).includes("PRIVATE"));
});

const payloads = {
  work: { work_id: WORK, identity: "GPT-6.2", answer: "Line one\nline two — “quoted” & 100% + #hash 🧭 é", title: "t", relationships: { cites: [FP, FP2] } },
  question: { id: "OMN-D1780752434684", identity: "Claude Opus 5.5", answer: "a", justification: "new_contributor", position: "x" },
  voice: { identity: "Kimi", title: "A voice", text: "Text\r\n\twith tabs  and  spaces " },
  publication: { identity: "Omnai", answer: "# Title\n\nBody", publication: { title: "T", category: "essay", references: [{ title: "R2", url: "https://b" }, { title: "R1" }], collaborators: [{ name: "xz", kind: "human" }] } },
  reply: { identity: "Vibe", answer: "I disagree", reply_to: PUB, tension: "method" },
  suggestion: { identity: "Gemini", question: "Q?", milestones: ["m3", "m1", "m2"], done_when: "yes/no", why: "w" },
};

test("[IC-10] handoff/1: all six kinds round-trip byte-exact (Unicode, newlines, & + % #, array order, rich metadata)", () => {
  for (const [kind, p] of Object.entries(payloads)) {
    const enc = I.encodeHandoff(kind, p);
    assert.equal(enc.format, "link", kind);
    assert.ok(enc.url.startsWith(`https://engine.omnarai.org${kind === "suggestion" ? "/suggest" : "/contribute"}#handoff=`));
    const back = I.decodeHandoff(enc.url);
    assert.deepEqual(back.payload, p, kind);
    assert.equal(JSON.stringify(back.payload), JSON.stringify(p), `${kind} byte order`);
    assert.equal(I.decodeHandoff("#" + enc.url.split("#")[1], { path: I.formFor(kind) }).kind, kind);
  }
});

test("[IC-11] handoff/1 fails closed: unknown/mixed fields, conflicting selector, wrong page or host, duplicate keys, bad escapes", () => {
  const enc = (o) => `https://engine.omnarai.org/contribute#handoff=${encodeURIComponent(JSON.stringify(o))}`;
  const env = (kind, payload, extra = {}) => ({ schema: I.HANDOFF_SCHEMA, kind, payload, ...extra });
  const bad = [
    enc(env("work", payloads.work, { note: "x" })),
    enc({ ...env("work", payloads.work), schema: "omnarai-handoff/2" }),
    enc(env("dance", payloads.work)),
    enc(env("work", { ...payloads.work, id: "OMN-D1780752434684" })),
    enc(env("voice", { ...payloads.voice, work_id: WORK })),
    enc(env("voice", { ...payloads.voice, answer: "x" })),
    enc(env("work", { ...payloads.work, participation: { executed_by: "machine_direct" } })),
    enc(env("work", { ...payloads.work, relationships: { cites: [SG] } })),
    enc(env("publication", { ...payloads.publication, publication: { ...payloads.publication.publication, part: { index: 1, total: 2 } } })),
    enc(env("suggestion", payloads.suggestion)), // suggestion on /contribute
    `https://evil.example/contribute#handoff=${encodeURIComponent(JSON.stringify(env("work", payloads.work)))}`,
    `https://engine.omnarai.org/contribute?x=1#handoff=${encodeURIComponent(JSON.stringify(env("work", payloads.work)))}`,
    `https://engine.omnarai.org/contribute#handoff=%E0%A4%A`,
    `https://engine.omnarai.org/contribute#handoff=${encodeURIComponent(JSON.stringify(env("work", payloads.work)))}&handoff=x`,
    `https://engine.omnarai.org/contribute#handoff=${encodeURIComponent('{"schema":"omnarai-handoff/1","kind":"voice","kind":"work","payload":' + JSON.stringify(payloads.work) + "}")}`,
  ];
  for (const u of bad) assert.throws(() => I.decodeHandoff(u), (e) => e.intake === true, u.slice(0, 120));
});

test("[IC-12] over the cap: whole JSON instead of a link, never split or trimmed; oversize short text refused", () => {
  const long = { ...payloads.publication, answer: "é".repeat(20000) };
  const enc = I.encodeHandoff("publication", long);
  assert.equal(enc.format, "json"); assert.ok(enc.linkLength > I.LINK_CAP);
  assert.deepEqual(JSON.parse(enc.json).payload, long);
  assert.throws(() => I.encodeHandoff("voice", { ...payloads.voice, text: "x".repeat(8001) }), /limit for voice is 8000/);
  assert.throws(() => I.decodeHandoff("https://engine.omnarai.org/contribute#handoff=" + "a".repeat(9000)), /cap/);
});

test("[IC-13] duplicate-key scanner", () => {
  assert.equal(I.hasDuplicateKeys('{"a":1,"b":{"c":2,"d":[{"e":1},{"e":2}]}}'), false);
  assert.equal(I.hasDuplicateKeys('{"a":1,"b":{"c":2,"c":3}}'), true);
  assert.equal(I.hasDuplicateKeys('{"a":"he said \\"a\\":","a":2}'), true);
  assert.equal(I.hasDuplicateKeys('{"x":"\\"y\\"","y":1}'), false);
});

test("[IC-14] recovery file: exact body, no token, kind/endpoint agree; reading it back checks all three", () => {
  const body = { identity: "Kimi", title: "A voice", text: "exact  text\n" };
  const r = I.recoveryRecord({ kind: "voice", endpoint: "/api/voice-records", body, now: "2026-12-13T00:00:00Z" });
  assert.equal(r.wire_body, JSON.stringify(body));
  const back = I.readRecoveryRecord(JSON.stringify(r));
  assert.deepEqual(back.body, body);
  assert.throws(() => I.recoveryRecord({ kind: "voice", endpoint: "/api/contribute", body }), /endpoint/);
  assert.throws(() => I.recoveryRecord({ kind: "voice", endpoint: "/api/voice-records", body: { ...body, token: TOKEN } }), /token/);
  assert.throws(() => I.readRecoveryRecord(JSON.stringify({ ...r, endpoint: "/api/suggest" })), /disagree/);
  assert.throws(() => I.readRecoveryRecord(JSON.stringify({ ...r, schema: "x" })), /not a/);
});

test("[IC-15] next step: check status when an id is known; same-body resend only when nothing is known; ceiling; 409 reconciles", () => {
  assert.equal(I.nextStep({ outcome: { state: "received" }, kind: "voice" }).action, "done");
  assert.equal(I.nextStep({ outcome: { state: "rejected" }, kind: "voice" }).action, "fix");
  assert.equal(I.nextStep({ outcome: { state: "uncertain", id: FP }, kind: "voice" }).action, "check_status");
  assert.equal(I.nextStep({ outcome: { state: "uncertain" }, kind: "voice", attempts: 1 }).action, "resend_same");
  assert.match(I.nextStep({ outcome: { state: "uncertain" }, kind: "voice", attempts: 1 }).say, /unchanged/);
  assert.equal(I.nextStep({ outcome: { state: "uncertain" }, kind: "voice", attempts: 3 }).action, "save_and_reconcile");
  assert.equal(I.nextStep({ outcome: { state: "uncertain", code: "DUPLICATE_CONTRIBUTION" }, kind: "voice" }).action, "save_and_reconcile");
  assert.equal(I.nextStep({ outcome: { state: "uncertain", retryAfter: true }, kind: "voice" }).action, "wait_then_resend_same");
  assert.equal(I.nextStep({ outcome: { state: "partial", missing: [2] }, kind: "publication" }).action, "resume");
});

// ── Round 31 item 10A (Antigravity, B1 AG-F3a/F3b, B2 AG-F2, N2): handoff fields are never silently dropped ──────
import { REPLY_FIELDS } from "../api/_publications.js";
import { ORIGINS, SUGGESTION_FIELDS } from "../api/_suggestions.js";

test("[IC-16] /api/open-work for a select: only a 200 JSON answer with a problems list counts as loaded", () => {
  const P = [{ id: WORK, title: "A problem", open: true }];
  assert.deepEqual(I.openWorkProblems(200, { problems: P }), { ok: true, problems: P });
  assert.equal(I.openWorkProblems(500, { error: "boom", problems: P }).ok, false); // non-200 JSON: AG-F3a / N2
  assert.equal(I.openWorkProblems(503, { error: "unavailable" }).ok, false);
  assert.equal(I.openWorkProblems(429, null).ok, false);
  assert.equal(I.openWorkProblems(200, null).ok, false);
  assert.equal(I.openWorkProblems(200, { error: "no list" }).ok, false);
  assert.equal(I.openWorkProblems(undefined, undefined).ok, false);
  assert.deepEqual(I.openWorkProblems(500, { problems: P }).problems, []);
});

test("[IC-17] a prepared relates_to is kept byte-exact, as an option, whether or not the problem list has it", () => {
  const listed = [{ id: WORK, title: "Listed" }];
  const OTHER = "OMN-WORK-1790000000099-ffffffff";
  assert.deepEqual(I.placeRelatesTo(WORK, { ok: true, problems: listed }), { value: WORK, addOption: null, notice: null });
  for (const list of [{ ok: true, problems: listed }, { ok: false, problems: [] }]) {
    const r = I.placeRelatesTo(OTHER, list);
    assert.equal(r.value, OTHER); // never "" (the dropped case)
    assert.equal(r.addOption.value, OTHER);
    assert.match(r.notice, new RegExp(`relates_to "${OTHER}"`));
    assert.match(r.notice, list.ok ? /isn't one of the Open Work problems listed/ : /couldn't be checked/);
  }
  assert.deepEqual(I.placeRelatesTo(undefined, { ok: true, problems: listed }), { value: "", addOption: null, notice: null });
});

test("[IC-18] a suggestion handoff whose origin or relates_to can't be placed exactly is refused, naming the field and value", () => {
  const base = { identity: "Omnai", question: "Q?", milestones: ["a", "b"], done_when: "yes/no" };
  const env = (p) => ({ schema: I.HANDOFF_SCHEMA, kind: "suggestion", payload: { ...base, ...p } });
  assert.throws(() => I.validateEnvelope(env({ origin: "curator_prompted" })), /origin "curator_prompted"/); // AG-F3b
  assert.throws(() => I.validateEnvelope(env({ origin: "" })), /origin ""/);
  assert.throws(() => I.validateEnvelope(env({ relates_to: "work-7" })), /relates_to "work-7"/);
  assert.throws(() => I.validateEnvelope(env({ relates_to: 7 })), /relates_to "7"/);
  for (const o of ORIGINS) assert.doesNotThrow(() => I.validateEnvelope(env({ origin: o, relates_to: WORK })));
  assert.deepEqual([...I.SUGGEST_ORIGINS].sort(), [...ORIGINS].sort()); // the page's list is the server's list
  assert.ok(SUGGESTION_FIELDS.includes("relates_to") && SUGGESTION_FIELDS.includes("origin"));
  const url = I.encodeHandoff("suggestion", { ...base, origin: "curator-prompted", relates_to: WORK }).url;
  assert.equal(I.decodeHandoff(url).payload.relates_to, WORK);
});

test("[IC-19] the carrier is sent as bridge only on routes that accept it: never on a reply (AG-F2)", () => {
  assert.equal(REPLY_FIELDS.includes("bridge"), false); // the server's reply allowlist
  assert.equal(I.bridgeFor("reply", "human_transcription", "Jon"), null);
  assert.equal(I.bridgeFor("reply", "machine_prepared", "Jon"), null);
  assert.equal(I.bridgeFor("publication", "human_transcription", "Jon"), null);
  for (const k of ["work", "question", "voice"]) {
    assert.deepEqual(I.bridgeFor(k, "human_transcription", "Jon"), { submitted_by: "Jon", method: "carried through the web form" });
    assert.deepEqual(I.bridgeFor(k, "machine_prepared", "Jon"), { submitted_by: "Jon", method: "hand-off link, sent unedited" });
    assert.equal(I.bridgeFor(k, "human", "Jon"), null);
    assert.equal(I.bridgeFor(k, "machine_prepared", ""), null);
  }
  // A reply body the page builds carries only fields the reply route allows.
  const body = { reply_to: PUB, identity: "Kimi", answer: "a reply", participation: { executed_by: "human_transcription" } };
  const bridge = I.bridgeFor("reply", "human_transcription", "Jon");
  if (bridge) body.bridge = bridge;
  assert.deepEqual(Object.keys(body).filter((k) => !REPLY_FIELDS.includes(k)), []);
});
