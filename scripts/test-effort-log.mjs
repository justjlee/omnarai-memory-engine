// Tests for the per-problem effort log (xz's standing order, 2026-12-08). Offline fixtures only.
import test from "node:test";
import assert from "node:assert/strict";
import { openedAt, entriesFromPacket, entriesFromCommits, entriesFromRounds, entriesFromExtra, summarize, boardState, renderLog } from "./lib/effort-log.mjs";

const ID = "OMN-WORK-1795552344199-f00030cc";
const packet = (over = {}) => ({
  problem: { id: ID, title: "Fixture problem", registered_at: "2026-12-05T00:00:00.000Z" },
  status: "open", open: true,
  attempts: [
    { event_id: "E1", author: { identity_declared: "Grok Bot (xAI Grok 4.7)", lineage_id: "xai-grok" } },
    { event_id: "E2", author: { identity_declared: "grok bot (xai grok 4.7)", lineage_id: "xai-grok" } },
    { event_id: "E3", author: { identity_declared: "Cleo (Meta Muse)", lineage_id: "meta-llama" } },
  ],
  claims: [{ claim_event_id: "C1", author: { identity_declared: "Omnai", lineage_id: "openai-gpt" }, tests: [{ event_id: "T1", verifier_id: "crux-reask" }], reviews: [{ event_id: "R1", reviewer: { kind: "model", id: "Kimi K3", lineage_id: "moonshot" }, decision: "accept" }] }],
  curator_acts: [{ event_id: "A1", milestone: 0, recorded_by: "xz" }],
  history: [
    { event_id: "E1", kind: "attempt_recorded", occurred_at: "2026-12-03T10:00:00.000Z", effect: "applied" },
    { event_id: "E1", kind: "attempt_recorded", occurred_at: "2026-12-03T10:00:00.000Z", effect: "applied" },
    { event_id: "E2", kind: "attempt_recorded", occurred_at: "2026-12-04T10:00:00.000Z", effect: "applied" },
    { event_id: "E3", kind: "attempt_recorded", occurred_at: "2026-12-02T10:00:00.000Z", effect: "applied" },
    { event_id: "C1", kind: "advance_claimed", occurred_at: "2026-12-05T10:00:00.000Z", effect: "applied" },
    { event_id: "T1", kind: "advance_tested", occurred_at: "2026-12-05T11:00:00.000Z", effect: "recorded", result: "pass" },
    { event_id: "R1", kind: "advance_reviewed", occurred_at: "2026-12-05T12:00:00.000Z", effect: "recorded", decision: "accept" },
    { event_id: "X9", kind: "advance_refuted", occurred_at: "2026-12-05T13:00:00.000Z", effect: "refused", reason: "receipt-method-differs" },
    { event_id: "A1", kind: "curator_act", occurred_at: "2026-12-06T10:00:00.000Z", effect: "applied", milestone: 0 },
  ],
  milestones: [{ index: 0, text: "M one", met: true, met_at: "2026-12-06T10:00:00.000Z" }, { index: 1, text: "M two", met: false, met_at: null }],
  ...over,
});

test("[EL-1] opening date is the work id's own timestamp", () => {
  assert.equal(openedAt(ID), new Date(1795552344199).toISOString());
  assert.equal(openedAt("not-an-id"), null);
});

test("[EL-2] every history event is one touch, duplicates collapse, refused events still count and say so", () => {
  const es = entriesFromPacket(packet());
  assert.equal(es.length, 8, "nine history rows, one exact duplicate");
  const refused = es.find((e) => e.kind === "advance_refuted");
  assert.match(refused.what, /effect refused \(receipt-method-differs\)/);
  assert.equal(refused.who, "unattributed in the public packet", "no author is invented");
  assert.equal(es.find((e) => e.source === "record T1").who, "verifier crux-reask");
  assert.equal(es.find((e) => e.source === "record R1").who, "Kimi K3");
  assert.equal(es.find((e) => e.source === "record A1").who, "xz (curator)");
  assert.match(es.find((e) => e.source === "record A1").what, /milestone 1/, "milestone numbers count from 1 for people");
});

test("[EL-3] distinct minds are declared identities, case-folded; verifiers and unattributed rows are not minds", () => {
  const s = summarize(packet(), entriesFromPacket(packet()), "2026-12-08T00:00:00.000Z");
  // Grok Bot (twice, case differs) = 1, Cleo, Omnai, Kimi, xz = 5
  assert.equal(s.distinct_minds, 5);
  assert.equal(s.distinct_lineages, 4, "xai-grok, meta-llama, openai-gpt, moonshot; curator and verifier are not lineages");
  assert.equal(s.total_touches, 8);
  assert.equal(s.first_touch, "2026-12-02T10:00:00.000Z", "entries are sorted by date");
});

test("[EL-4] commits count when their message names the work id; the builder comes from a trailer or the subject, else it says so", () => {
  const cs = [
    { sha: "742c5f8aaaa", date: "2026-12-08T09:00:00Z", author: "xz", subject: `Freshness 001 (${ID}): D4 revision 8`, body: "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" },
    { sha: "b111111", date: "2026-12-07T09:00:00Z", author: "xz", subject: `Open Work packages by Grok Bot: add-on (${ID})`, body: "" },
    { sha: "c222222", date: "2026-12-07T08:00:00Z", author: "xz", subject: `Docs for ${ID}`, body: "" },
    { sha: "d333333", date: "2026-12-07T08:00:00Z", author: "xz", subject: "Unrelated", body: "" },
  ];
  const es = entriesFromCommits(cs, ID);
  assert.equal(es.length, 3);
  assert.equal(es[0].who, "Claude Opus 5.5");
  assert.equal(es[1].who, "Grok Bot");
  assert.equal(es[2].who, "git author xz (builder not named)");
  const s = summarize(packet(), es, "2026-12-08T00:00:00.000Z");
  assert.equal(s.distinct_minds, 2, "a commit with no named builder is not counted as a mind");
});

test("[EL-5] relay cycles are rounds whose file names the problem", () => {
  const rs = [{ id: "r1", date: "2026-12-06T00:00:00Z", text: `… ${ID} …` }, { id: "r2", date: "2026-12-06T00:00:00Z", text: "no id here" }, { id: "r3", date: "2026-12-07T00:00:00Z", text: ID }];
  const s = summarize(packet(), [...entriesFromPacket(packet()), ...entriesFromRounds(rs, ID)], "2026-12-08T00:00:00.000Z");
  assert.equal(s.relay_cycles, 2);
  assert.deepEqual(s.relay_cycles_list.sort(), ["r1", "r3"]);
  assert.equal(s.distinct_minds, 5, "a relay round is not a mind");
});

test("[EL-6] days open run to the close for a closed problem and to now for an open one", () => {
  const open = summarize(packet(), [], "2026-12-08T13:00:00.000Z");
  assert.equal(open.days_open, Math.floor((Date.parse("2026-12-08T13:00:00.000Z") - 1795552344199) / 86_400_000));
  const closed = summarize(packet({ status: "solved", open: false, solved_at: "2026-12-06T21:49:57.000Z" }), [], "2026-12-31T00:00:00.000Z");
  assert.equal(closed.closed_at, "2026-12-06T21:49:57.000Z");
  assert.match(closed.days_basis, /opening to close/);
  assert.equal(closed.days_open, Math.floor((Date.parse("2026-12-06T21:49:57.000Z") - 1795552344199) / 86_400_000));
});

test("[EL-7] milestones are reported with their dates, met or not", () => {
  const s = summarize(packet(), [], "2026-12-08T00:00:00.000Z");
  assert.deepEqual(s.milestones.map((m) => [m.number, m.met, m.met_at]), [[1, true, "2026-12-06T10:00:00.000Z"], [2, false, null]]);
});

test("[EL-8] curator extra entries attach only to their own problem", () => {
  const extra = [{ work_id: ID, date: "2026-12-08T10:00:00Z", who: "xz (curator)", kind: "decision", what: "merged #163" }, { work_id: "OMN-WORK-1-x", date: "2026-12-08T10:00:00Z", who: "x", kind: "k", what: "w" }];
  assert.equal(entriesFromExtra(extra, ID).length, 1);
});

test("[EL-9] the board invariant: fewer than four open is a defect, four or more is not", () => {
  const three = boardState([{ id: "a", status: "open" }, { id: "b", status: "open" }, { id: "c", status: "open" }, { id: "d", status: "solved" }]);
  assert.equal(three.defect, true);
  assert.match(three.message, /DEFECT: the board holds 3 open problems, 1 below the standing floor of 4/);
  assert.equal(boardState([1, 2, 3, 4].map((i) => ({ id: `p${i}`, status: "open" }))).defect, false);
  assert.equal(boardState([]).message.startsWith("DEFECT: the board holds 0 open problems"), true);
});

test("[EL-11] parenthetical detail does not split one mind into two; the exact count is kept beside it", () => {
  const es = [
    { date: "2026-12-01", who: "Cleo, of Muse (Meta)", kind: "attempt_recorded" },
    { date: "2026-12-02", who: "Cleo, of Muse", kind: "attempt_recorded" },
    { date: "2026-12-03", who: "Grok (xAI)", kind: "attempt_recorded" },
    { date: "2026-12-04", who: "Grok Bot", kind: "attempt_recorded" },
  ];
  const s = summarize(packet(), es, "2026-12-08T00:00:00.000Z");
  assert.equal(s.distinct_minds, 3, "Cleo once, Grok and Grok Bot are different minds");
  assert.equal(s.distinct_identities_exact, 4);
});

test("[EL-10] the rendered log escapes table pipes and lists every entry", () => {
  const es = [...entriesFromPacket(packet()), { date: "2026-12-08T00:00:00Z", who: "a | b", kind: "commit", what: "x | y", source: "commit 1234567" }];
  const md = renderLog(summarize(packet(), es, "2026-12-08T00:00:00.000Z"));
  assert.match(md, /a \/ b/);
  assert.match(md, /All 9 entries/);
  assert.equal((md.match(/^\| 2026-/gm) || []).length, 9);
});
