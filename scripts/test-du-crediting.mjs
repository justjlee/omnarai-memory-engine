// Design uptake crediting (scripts/lib/du-crediting.mjs): each refusal, and a TEST-ONLY rehearsal of the whole path on
// the in-memory store. Claude Code (Anthropic), 24 Dec 2026, relay #41. $0, offline.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-du-crediting.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { registerProblem, registerVerifier, recordWorkEvent, moderateWorkRecord, bindFootprint, loadPublicWork } from "../api/_work-store.js";
import { deriveWorkPacket } from "../api/_work.js";
import { appendReview, recordFootprint, footprintFromVoiceRecord, mintFootprintId } from "../api/_footprints.js";
import { score, sha256 } from "./lib/design-uptake-001-scorer.mjs";
import { DU_VERIFIER, DU_DECIDED, lessonsFromFrozenList, checkDuRun, duReceipt } from "./lib/du-crediting.mjs";
import { RUN_VERIFIERS } from "./lib/run-crediting.mjs";

const J = (v) => Buffer.from(`${JSON.stringify(v, null, 1)}\n`);
const scorerBytes = readFileSync("scripts/lib/design-uptake-001-scorer.mjs");
const realList = readFileSync("research/open-work/design-uptake-001/frozen-list.txt");
const live = JSON.parse(readFileSync("scripts/fixtures/du-crediting/du-r1-completion.json", "utf8"));
const NA = "NOT APPLICABLE", AB = "ABSENT", EN = "EMBODIED NOT CITED", EC = "EMBODIED AND CITED";
const testList = Buffer.from([1, 2, 3, 4, 5].map((n) => `${n}. TEST-ONLY lesson ${n}.\nP: TEST-ONLY precondition ${n}?\nS: TEST-ONLY signature ${n}?\nD: TEST-SRC-${n} | TEST-ONLY note.`).join("\n\n"));
const GRID = { pass: [EC, EC, NA, EN, EC], fail: [AB, AB, NA, AB, EC], zero: [NA, NA, NA, NA, NA] };
const code = (want) => (e) => { assert.equal(e.code, want, e.message); return true; };

/** A run's files. `grids`: one row of labels per checker, the same for every draft. */
function run({ testOnly = true, list = testList, values = {}, draftIds = ["D1", "D2"], entries = null, grids = [GRID.pass, GRID.pass], families = ["TEST-FAM-A", "TEST-FAM-B"], names = ["CHECKER-A", "CHECKER-B"], labelledAt = "2027-02-02T00:00:00Z", bound = "2027-01-31T23:59:59Z", cutoff = null, failed = null } = {}) {
  const mark = testOnly ? { test_only: true } : {};
  const lessonsBytes = lessonsFromFrozenList(list, { testOnly });
  const drafts = entries ?? draftIds.map((id, i) => ({ id, registered_at: `2027-01-1${i}T00:00:00Z`, first_filed_at: `2027-01-0${i + 1}T00:00:00Z`, revision: "1", content_sha256: sha256(id) }));
  cutoff ??= drafts.map((d) => d.registered_at).sort().at(-1);
  const valuesBytes = J({ schema: "design-uptake-001-values/0.1", ...mark, decided_at: "2026-12-19T15:45:00Z", ...DU_DECIDED.values, m2_bound_at: bound, lessons_sha256: sha256(lessonsBytes), pinned_list: { revision: "engine@TEST", cutoff }, barred_families: ["Meta"], ...values });
  const draftsBytes = J({ schema: "design-uptake-001-drafts/0.1", ...mark, revision: "engine@TEST", cutoff, fetch: "whole", drafts });
  const ids = JSON.parse(lessonsBytes).lessons.map((l) => l.id);
  const labels = (n) => {
    const bad = (d) => n === 0 && d === failed;
    return J({ schema: "design-uptake-001-labels/0.1", ...mark, checker: names[n], family: families[n], labelled_at: labelledAt, lessons_sha256: sha256(lessonsBytes), lessons_list_fetch: "whole",
      drafts: Object.fromEntries(drafts.map((d) => [d.id, bad(d.id) ? "failed" : "whole"])), content_sha256: Object.fromEntries(drafts.map((d) => [d.id, bad(d.id) ? null : d.content_sha256])),
      labels: Object.fromEntries(ids.map((l, i) => [l, Object.fromEntries(drafts.map((d) => [d.id, bad(d.id) ? null : grids[n][i % 5]]))])) });
  };
  const checkerABytes = labels(0), checkerBBytes = labels(1), p = (b) => JSON.parse(b);
  const r = score({ values: p(valuesBytes), lessons: p(lessonsBytes), drafts: p(draftsBytes), checkers: [p(checkerABytes), p(checkerBBytes)], testOnly, shas: { values: sha256(valuesBytes), lessons: sha256(lessonsBytes), drafts: sha256(draftsBytes), checkers: [sha256(checkerABytes), sha256(checkerBBytes)] } });
  return { frozenListBytes: list, scorerBytes, valuesBytes, lessonsBytes, draftsBytes, checkerABytes, checkerBBytes, resultBytes: J(r), attempt: 1, allowTestOnly: testOnly };
}
const real = (o = {}) => run({ testOnly: false, list: realList, families: ["Mistral", "Google"], ...o });
const asFirst = ({ resultBytes, draftsBytes, checkerABytes, checkerBBytes }) => ({ resultBytes, draftsBytes, checkerABytes, checkerBBytes });
const DIS = [EC, AB, AB, AB, AB]; // against GRID.pass: far below the 0.8 floor

test("[DU-REAL] the curator's own values and the real frozen list pass the file checks, both answers", () => {
  assert.equal(checkDuRun(real()).answer, "pass");
  assert.equal(checkDuRun(real({ grids: [GRID.fail, GRID.fail] })).answer, "fail");
  assert.equal(RUN_VERIFIERS["design-uptake-001"], DU_VERIFIER);
});
test("[DU-LIST] the lessons file is the frozen list word for word; another layout or list is refused", () => {
  const text = realList.toString("utf8"), l = JSON.parse(lessonsFromFrozenList(realList)).lessons;
  assert.equal(sha256(realList), DU_DECIDED.frozen_list_sha256);
  assert.equal(l.length, 10);
  assert.ok(l.every((x) => text.includes(`\nP: ${x.precondition}\nS: ${x.signature}\nD: ${x.source} | `)));
  assert.throws(() => lessonsFromFrozenList(Buffer.from(`${text}\n`)), code("BAD_LIST"));
  assert.throws(() => lessonsFromFrozenList(Buffer.from(text.replace("\nS: ", "\nX: "))), code("BAD_LIST"));
  assert.throws(() => checkDuRun({ ...real(), lessonsBytes: lessonsFromFrozenList(testList) }), code("LESSONS_NOT_FROZEN"));
  assert.throws(() => checkDuRun(real({ list: Buffer.from(text.replace("1. ", "1. x")) })), code("PIN_MISMATCH"));
});
test("[DU-V1] scorer pin and curator values", () => {
  assert.throws(() => checkDuRun({ ...real(), scorerBytes: Buffer.concat([scorerBytes, Buffer.from("\n")]) }), code("PIN_MISMATCH"));
  for (const values of [{ N: 1 }, { embodied_threshold: 0.4 }, { cited_threshold: 0.4 }, { agreement_floor: 0.7 }, { agreement_below_floor_rule: "b" }, { m1_freeze_act_at: "2026-12-18T18:11:11Z" }, { barred_families: ["Someone"] }, { list_maker_family: "xAI" }]) assert.throws(() => checkDuRun(real({ values })), code("NOT_DECIDED"), JSON.stringify(values));
  assert.throws(() => checkDuRun(real({ bound: "2027-01-30T23:59:59Z" })), code("NOT_DECIDED"));
  // DL-0140: neither the bound nor any other later time is the cutoff
  for (const cutoff of ["2027-01-31T23:59:59Z", "2027-01-11T00:00:01Z"]) assert.throws(() => checkDuRun(real({ cutoff })), code("NOT_DECIDED"), cutoff);
  assert.throws(() => checkDuRun(real({ families: ["Mistral", "xAI"] })), code("NOT_DECIDED"));
});
test("[DU-V2] a result the scorer does not give back is refused", () => {
  const r = real();
  assert.throws(() => checkDuRun({ ...r, resultBytes: Buffer.from(r.resultBytes.toString().replace('"PASS"', '"FAIL"')) }), code("RESCORE_MISMATCH"));
  assert.throws(() => checkDuRun({ ...r, checkerABytes: Buffer.concat([r.checkerABytes, Buffer.from("\n")]) }), code("RESCORE_MISMATCH"));
});
test("[DU-V4] TEST-ONLY files are refused without the switch, and never mix with real ones", () => {
  assert.throws(() => checkDuRun({ ...run(), allowTestOnly: false }), code("TEST_ONLY"));
  assert.throws(() => checkDuRun({ ...real(), checkerABytes: run().checkerABytes }), /TEST-ONLY input on the real path/);
});
test("[DU-V7] every input is required", () => {
  for (const k of ["frozenListBytes", "scorerBytes", "valuesBytes", "lessonsBytes", "draftsBytes", "checkerABytes", "checkerBBytes", "resultBytes"]) assert.throws(() => checkDuRun({ ...real(), [k]: null }), code("MISSING_INPUT"), k);
  assert.throws(() => checkDuRun({ ...real(), attempt: undefined }), code("BAD_ATTEMPT"));
});
test("[DU-V8] a duplicate key is refused", () => {
  const r = real();
  assert.throws(() => checkDuRun({ ...r, valuesBytes: Buffer.from(r.valuesBytes.toString().replace('"N": 2,', '"N": 2, "N": 2,')) }), /duplicate key/);
});
test("[DU-INC] INCONCLUSIVE and NO ANSWER make no receipt", () => {
  for (const o of [{ failed: "D2" }, { grids: [GRID.zero, GRID.zero] }, { grids: [GRID.pass, DIS] }, { draftIds: ["D1"] }]) assert.throws(() => checkDuRun(real(o)), code("NOT_AN_ANSWER"), JSON.stringify(o));
});
test("[DU-RERUN] the one re-check is bound to the INCONCLUSIVE run it follows", () => {
  const later = { labelledAt: "2027-02-05T00:00:00Z" }, fresh = { ...later, names: ["CHECKER-C", "CHECKER-D"], families: ["Moonshot", "xAI"] };
  const go = (first, second) => checkDuRun({ ...real(second), attempt: 2, first: first && asFirst(real(first)) });
  assert.equal(go({ failed: "D2" }, later).prior.causes[0], "fetch failure");
  assert.equal(go({ grids: [GRID.pass, DIS] }, fresh).answer, "pass");
  assert.throws(() => go({ grids: [GRID.pass, DIS] }, { ...fresh, names: ["CHECKER-A", "CHECKER-D"] }), code("BAD_ATTEMPT"));
  assert.throws(() => go({ grids: [GRID.zero, GRID.zero] }, later), code("NOT_DECIDED"));
  assert.throws(() => go({}, later), code("BAD_ATTEMPT"));
  assert.throws(() => go(null, later), code("BAD_ATTEMPT"));
  assert.throws(() => go({ failed: "D2" }, {}), code("BAD_ATTEMPT"));
  assert.throws(() => go({ failed: "D2" }, { ...later, draftIds: ["D1", "D3"] }), code("BAD_ATTEMPT"));
  assert.throws(() => checkDuRun({ ...real(later), attempt: 3, first: asFirst(real({ failed: "D2" })) }), code("BAD_ATTEMPT"));
  const rule = (r) => () => checkDuRun({ ...run({ ...fresh, values: { agreement_below_floor_rule: r } }), attempt: 2, first: asFirst(run({ grids: [GRID.pass, DIS], values: { agreement_below_floor_rule: r } })) });
  assert.equal(rule("c")().answer, "pass");
  assert.throws(rule("a"), code("BAD_ATTEMPT"));
  assert.throws(rule("b"), code("NOT_DECIDED"));
  assert.throws(() => checkDuRun({ ...real(), first: asFirst(real({ failed: "D2" })) }), code("BAD_ATTEMPT"));
});

// ── The rehearsal: the whole path on the in-memory store, with the live problem's own completion rule ────────────────
let tick = 0;
const at = (iso) => { tick++; return { nowMs: Date.parse(iso) + tick, bytes: Buffer.from(createHash("sha256").update(`du ${tick}`).digest("hex").slice(0, 8), "hex") }; };
const curator = "xz";
const admit = (record, iso) => moderateWorkRecord({ record, action: "admit", curator, ...at(iso) });
async function newProblem(title, iso, completion) {
  const p = await registerProblem({ title: `[TEST-ONLY] ${title}`, objective: "TEST-ONLY rehearsal.", why_it_matters: "TEST-ONLY.", success_contract: live.success_contract ?? { advance: "TEST-ONLY", elimination: "TEST-ONLY", candidates: [], resolves_when: "TEST-ONLY" }, acceptance_criteria: completion ? live.acceptance_criteria : ["TEST-ONLY criterion"], ...(completion ? { completion } : {}), exclusions: ["TEST-ONLY"], open_questions: [], known_failures: [], evidence_refs: [] }, { curator, ...at(iso) });
  await admit(`${p.id}@r1`, iso);
  return p;
}
async function filing(pid, as, text, iso, identity) {
  const c = at(iso), id = mintFootprintId(c.nowMs, c.bytes), when = new Date(c.nowMs).toISOString();
  const contribution = { id: `OMN-X${c.nowMs}`, kind: "voice_record", target_id: null, title: "[TEST-ONLY] filing", identity, answer: `[TEST-ONLY] ${text}`, relationships: { responds_to: [pid] }, submittedAt: when };
  await recordFootprint(footprintFromVoiceRecord(contribution, { id, channel: "api", recordedAt: when }));
  await appendReview({ footprint_id: id, action: "admit", reviewer: { kind: "curator", id: null }, source: { contribution_id: contribution.id, contribution_action: "contribute-approve" }, note: "TEST-ONLY", origin_disclosure: "curator-prompted", ...at(iso) });
  return { id, event: (await bindFootprint({ problem_id: pid, footprint_id: id, as }, { curator, ...at(iso) })).event };
}
const event = async (input, iso) => { const ev = await recordWorkEvent({ problem_revision: 1, ...input }, { curator, ...at(iso) }); await admit(ev.id, iso); return ev; };
const packet = async (pid) => { const pub = await loadPublicWork(); return deriveWorkPacket({ problem: pub.problems.find((x) => x.id === pid), events: pub.events.filter((e) => e.problem_id === pid), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results }); };
const accept = (pid, claim, lineage_id, iso = "2027-02-04T00:00:00Z") => event({ problem_id: pid, kind: "advance_reviewed", claim_event_id: claim, review: { reviewer: { kind: "model", id: `TEST-ONLY ${lineage_id}`, lineage_id }, decision: "accept", criteria_met: [1], limitations: ["TEST-ONLY"], basis: "TEST-ONLY stand-in" } }, iso);
await registerVerifier(DU_VERIFIER, { curator, ...at("2027-01-02T00:00:00Z") });
await admit(`verifier:${DU_VERIFIER.id}`, "2027-01-02T00:00:00Z");
const DRAFTS = [await newProblem("draft one", "2027-01-10T00:00:00Z"), await newProblem("draft two", "2027-01-12T00:00:00Z")];
const other = await newProblem("another seat's draft", "2027-01-11T00:00:00Z");
const ENTRIES = DRAFTS.map((p) => ({ id: p.id, registered_at: p.registered_at, first_filed_at: "2027-01-05T00:00:00Z", revision: "1", content_sha256: p.integrity.content_sha256 }));

async function setUp(o = {}, { pinAt = "2027-02-01T00:00:00Z", pinText = null } = {}) {
  const p = await newProblem("Design uptake rehearsal", "2026-12-16T20:25:00Z", live.completion);
  const act = await event({ problem_id: p.id, kind: "curator_act", milestone: 0, note: `TEST-ONLY stand-in: frozen list sha256 ${sha256(testList)}`, evidence: "TEST-ONLY" }, "2026-12-18T18:11:10Z");
  const files = run({ entries: ENTRIES, ...o, values: { m1_freeze_act_at: act.occurred_at, ...o.values } });
  const pin = await filing(p.id, "attempt", pinText ?? `values ${sha256(files.valuesBytes)} drafts ${sha256(files.draftsBytes)}`, pinAt, "TEST-ONLY operator");
  const claim = await filing(p.id, "claim", "the scored run", "2027-02-03T00:00:00Z", "Vibe (Mistral) TEST-ONLY");
  const make = async (x = {}) => duReceipt({ ...files, pub: await loadPublicWork(), problemId: p.id, claimEventId: claim.event.id, pinFootprintId: pin.id, id: "OMN-VR-1801800000000-0000abcd", executedAt: "2027-02-06T00:00:00Z", ...x });
  return { p, files, pin, claim: claim.event.id, make };
}
for (const [name, grid, kind, state] of [["pass", GRID.pass, "advance_tested", "reviewed"], ["fail", GRID.fail, "advance_refuted", "refuted"]]) {
  test(`[DU-RH-${name}] review, then the ${name} receipt: milestone 2 is met`, async () => {
    const s = await setUp({ grids: [grid, grid] });
    await assert.rejects(s.make(), code("REVIEW_FIRST"));
    await accept(s.p.id, s.claim, "moonshot-kimi");
    assert.equal((await packet(s.p.id)).milestones[1].met, false);
    const receipt = await s.make();
    assert.equal(receipt.result, name);
    assert.ok(receipt.limitations.some((l) => l.includes(other.id)), "the unlisted problem is named");
    assert.ok(receipt.limitations.join().includes("L5/d2"), "every pair is listed");
    const ev = await event({ problem_id: s.p.id, kind, claim_event_id: s.claim, receipt }, "2027-02-06T00:00:01Z");
    const k = await packet(s.p.id);
    assert.notEqual(k.history.find((h) => h.event_id === ev.id).effect, "refused");
    assert.equal(k.milestones[1].met, true);
    assert.ok([state, "tested"].includes(k.claims.find((c) => c.claim_event_id === s.claim).state));
  });
}
test("[DU-TRAP] a claim already refuted takes no second receipt", async () => {
  const s = await setUp({ grids: [GRID.fail, GRID.fail] });
  await accept(s.p.id, s.claim, "moonshot-kimi");
  const receipt = await s.make();
  await event({ problem_id: s.p.id, kind: "advance_refuted", claim_event_id: s.claim, receipt: { ...receipt } }, "2027-02-06T00:00:01Z");
  await assert.rejects(s.make(), code("BAD_SUBJECT")); // one receipt, and the claim is closed
});
test("[DU-TRAP-2] why the review comes first: after a fail receipt the engine refuses it, and milestone 2 stays unmet", async () => {
  const s = await setUp({ grids: [GRID.fail, GRID.fail] });
  await accept(s.p.id, s.claim, "moonshot-kimi");
  const receipt = await s.make(), claim2 = (await filing(s.p.id, "claim", "same run, no review yet", "2027-02-03T01:00:00Z", "Vibe (Mistral) TEST-ONLY")).event.id;
  const c = (await packet(s.p.id)).claims.find((x) => x.claim_event_id === claim2);
  const { seal } = await import("../api/_work.js"); const { integrity, ...body } = receipt;
  await event({ problem_id: s.p.id, kind: "advance_refuted", claim_event_id: claim2, receipt: seal({ ...body, subject: { claim_event_id: claim2, footprint_id: c.footprint_id, content_sha256: c.content_sha256 } }) }, "2027-02-06T00:00:01Z");
  const late = await accept(s.p.id, claim2, "moonshot-kimi", "2027-02-07T00:00:00Z");
  const k = await packet(s.p.id);
  assert.equal(k.history.find((h) => h.event_id === late.id).effect, "refused");
  assert.equal(k.milestones[1].met, false);
});
test("[DU-CL20] a review from a barred, unknown or the claimant's family does not open the receipt", async () => {
  const s = await setUp({ families: ["Mistral", "Google"] });
  for (const l of ["anthropic-claude", "openai-gpt", "google-gemini", "meta-llama"]) await accept(s.p.id, s.claim, l);
  await assert.rejects(s.make(), code("REVIEW_FIRST"));
  await accept(s.p.id, s.claim, "xai-grok");
  assert.equal((await s.make()).result, "pass");
});
test("[DU-FAMILY] on the real path a checker's family must be one whose lineage is known, or DU-CL20 cannot be checked", () => {
  assert.throws(() => checkDuRun({ ...real({ labelledAt: "2027-02-05T00:00:00Z", names: ["CHECKER-C", "CHECKER-D"], families: ["Moonshot", "Undeclared"] }), attempt: 2, first: asFirst(real({ grids: [GRID.pass, DIS] })) }), code("UNKNOWN_FAMILY"));
});
test("[DU-RECORD] pins, times, drafts and subject against the public record", async () => {
  const s = await setUp(); await accept(s.p.id, s.claim, "moonshot-kimi");
  await assert.rejects(s.make({ pinFootprintId: "OMN-FP-1800000000000-00000000" }), code("PIN_NOT_PUBLIC"));
  await assert.rejects(s.make({ claimEventId: "OMN-WE-1800000000000-00000000" }), code("BAD_SUBJECT"));
  await assert.rejects(s.make({ executedAt: "2027-02-02T00:00:00Z" }), code("BAD_TIME"));
  await assert.rejects(s.make({ id: "OMN-VR-1" }), code("BAD_ID"));
  await assert.rejects(s.make({ problemId: "OMN-WORK-1800000000000-00000000" }), code("NOT_PUBLIC"));
  const pub = await loadPublicWork();
  await assert.rejects(s.make({ pub: { ...pub, verifiers: [] } }), code("VERIFIER_NOT_REGISTERED"));
  await assert.rejects(s.make({ pub: { ...pub, verifiers: pub.verifiers.map((v) => ({ ...v, registered_at: "2027-02-02T12:00:00.000Z" })) } }), code("VERIFIER_LATE"));
  const with_ = async (o, p) => { const x = await setUp(o, p); return x.make(); };
  await assert.rejects(with_({}, { pinText: "no hashes" }), code("PIN_NOT_PUBLIC"));
  await assert.rejects(with_({}, { pinAt: "2027-01-11T12:00:00Z" }), code("PIN_EARLY"));
  await assert.rejects(with_({}, { pinAt: "2027-02-02T12:00:00Z" }), code("PIN_LATE"));
  await assert.rejects(with_({ labelledAt: "2027-02-03T12:00:00Z" }), code("BAD_SUBJECT"));
  await assert.rejects(with_({ values: { m1_freeze_act_at: "2026-12-18T00:00:00Z" } }), code("ACT_MISMATCH"));
  await assert.rejects(with_({ entries: [ENTRIES[0], { ...ENTRIES[1], content_sha256: "0".repeat(64) }] }), code("DRAFT_NOT_PUBLIC"));
  await assert.rejects(with_({ entries: [{ ...ENTRIES[0], registered_at: "2027-01-09T00:00:00Z" }, ENTRIES[1]] }), code("DRAFT_NOT_PUBLIC"));
  assert.throws(() => duReceipt({ ...real(), pub, problemId: s.p.id, claimEventId: s.claim, pinFootprintId: s.pin.id, id: "x", executedAt: "x" }), code("WRONG_PROBLEM"));
});
