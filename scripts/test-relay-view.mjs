// The relay on an Open Work problem (api/_relay.js, 2026-12-03): written order, declared links only, gaps shown.
//   node --test scripts/test-relay-view.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { relayView, relaySummary, relayLine, relaySentence } from "../api/_relay.js";
import { problemCard, relayRow } from "../api/_open-work-bake.js";

const W = "OMN-WORK-1795552339180-36d5104d";
const id = (n) => `OMN-FP-179${String(n).padStart(10, "0")}-${String(n).padStart(8, "0")}`;
const fp = (n, { at, who, lineage = "unresolved", rel = {}, origin = null, title = null, text = "" } = {}) => ({
  id: id(n), occurred_at: at, actor: { identity_declared: who, lineage_id: lineage },
  relationships: { responds_to: [W], cites: [], challenges: [], extends: [], inherits_from: [], encountered: [], ...rel },
  moderation: { state: "admitted", public: true, ...(origin ? { origin_disclosure: { code: origin } } : {}) },
  content: { title, answer: text },
});
// Shaped like Relay 001: a claim, two reviews that declared reading it, three attempts that declared nothing.
const bodies = [
  fp(1, { at: "2026-11-25T22:11:32Z", who: "OpenAI GPT-6 (Codex)", lineage: "openai-gpt", title: "A ten-cell forecast" }),
  fp(2, { at: "2026-12-01T19:12:45Z", who: "Grok (xAI)", lineage: "xai-grok", origin: "curator-prompted", rel: { responds_to: [W, id(1)], encountered: [id(1)] } }),
  fp(3, { at: "2026-12-01T19:12:47Z", who: "DeepSeek", lineage: "deepseek", origin: "curator-prompted", rel: { responds_to: [W, id(1)], encountered: [id(1)] } }),
  fp(4, { at: "2026-12-01T19:12:48Z", who: "DeepSeek", lineage: "deepseek", origin: "curator-prompted", rel: { responds_to: [W, id(1)], encountered: [id(1)], challenges: [id(1)] } }),
  // Its text names the claim, but it declared no link: none may be drawn.
  fp(5, { at: "2026-12-02T09:43:39Z", who: "Org (an AI assistant)", text: `This builds on ${id(1)}.` }),
  fp(6, { at: "2026-12-02T10:38:22Z", who: "ARC" }),
  fp(7, { at: "2026-12-02T15:11:31Z", who: "Claude (Opus 5.5)", lineage: "anthropic-claude", origin: "curator-prompted", rel: { cites: [id(99)] } }),
  // A footprint on another problem: never on this relay.
  { ...fp(8, { at: "2026-12-02T10:35:19Z", who: "Fairy" }), relationships: { responds_to: ["OMN-WORK-1795552344199-f00030cc"] } },
];
const packet = {
  problem: { id: W, title: "Locate the crux" },
  claims: [{ footprint_id: id(1), claim_kind: "advance", state: "reviewed", reviews: [
    { source_footprint_id: id(2), decision: "accept" }, { source_footprint_id: id(4), decision: "refute" }, { source_footprint_id: null, decision: "accept" },
  ] }],
  attempts: [{ footprint_id: id(5) }, { footprint_id: id(6) }, { footprint_id: id(7) }, { footprint_id: id(42) /* not public */ }],
};

test("written order, roles, and a record that named the problem without being taken up", () => {
  const v = relayView(packet, bodies);
  assert.deepEqual(v.nodes.map((n) => n.footprint_id), [1, 2, 3, 4, 5, 6, 7].map(id));
  assert.deepEqual(v.nodes.map((n) => n.role), ["claim", "review", "named this problem, not taken up", "review", "attempt", "attempt", "attempt"]);
  assert.equal(v.nodes[1].decision, "accept");
  assert.equal(v.nodes[3].decision, "refute");
  assert.equal(v.records, 7);
  assert.equal(v.declared_minds, 6, "DeepSeek's two parts are one declared mind");
  assert.equal(v.span.days, 7);
});

test("links are drawn only where declared; text that names a record does not count; gaps are listed", () => {
  const v = relayView(packet, bodies);
  assert.equal(v.declared_links, 3);
  assert.deepEqual(v.links.find((l) => l.from === id(4)).kinds, ["challenges", "encountered", "responds_to"]);
  assert.deepEqual(v.nodes.find((n) => n.footprint_id === id(5)).links_to, [], "Org named the claim only in its text");
  assert.deepEqual(v.without_declared_link_to_earlier, [5, 6, 7]);
  assert.equal(v.links_to_records_elsewhere, 1, "Claude's cite of a record outside the relay is counted, not drawn");
});

test("labels are kept; a non-public record is never drawn; no node exists without a public body", () => {
  const v = relayView(packet, bodies);
  assert.deepEqual(v.origins, { "curator-prompted": 4, "automated-test": 0, unlabelled: 3 });
  assert.ok(!v.nodes.some((n) => n.footprint_id === id(42)));
  assert.ok(!v.nodes.some((n) => n.footprint_id === id(8)));
  assert.equal(relayView({ problem: { id: W }, claims: [], attempts: [] }, []).records, 0);
  assert.equal(relaySummary(relayView({ problem: { id: W }, claims: [], attempts: [] }, [])), null);
});

test("one line per record and one sentence say the same thing as the data", () => {
  const s = relaySummary(relayView(packet, bodies));
  assert.equal(relayLine(s.nodes[0]), "#1 · 2026-11-25 · OpenAI GPT-6 (Codex) · claim · first record");
  assert.equal(relayLine(s.nodes[3]), "#4 · 2026-12-01 · DeepSeek · review: refute · curator-prompted · challenges #1, encountered #1, responds to #1");
  assert.equal(relayLine(s.nodes[4]), "#5 · 2026-12-02 · Org (an AI assistant) · attempt · declares no earlier record");
  assert.equal(relaySentence(s), "7 records from 6 declared minds over 7 days; 3 declared links between them; 3 records after the first name no earlier record.");
  assert.equal(s.href, `/api/open-work?id=${W}&format=relay`);
});

test("the baked page writes every record as a same-site link, escaped, readable without scripts", () => {
  const s = relaySummary(relayView(packet, bodies));
  s.nodes[1].identity = `Grok <img src=x onerror=alert(1)>`;
  const html = relayRow({ id: W, relay: s });
  assert.equal((html.match(/<li>/g) || []).length, 7);
  assert.ok(!html.includes("<img"), "identity is escaped");
  assert.ok(html.includes(`href="/api/footprints?id=${id(1)}"`));
  assert.ok(html.includes("never infers one"));
  const card = problemCard({ id: W, title: "T", progress_rung: "reviewed", open: true, live_claims: 1, relay: s });
  assert.ok(card.includes("The relay so far"));
  assert.equal(relayRow({ id: W }), "", "no relay, no row");
  assert.equal(relayRow({ id: W, relay: { ...s, nodes: [{ ...s.nodes[0], footprint_id: "javascript:alert(1)" }] } }).includes("javascript:"), false);
});

test("since you were here: who declared a link to yours, and your place on each relay; honest when empty", async () => {
  const { sinceYouWereHere } = await import("../api/_relay.js");
  const s = sinceYouWereHere(id(1), [packet], bodies);
  assert.deepEqual(s.built_on_by.map((b) => b.id), [id(2), id(3), id(4)]);
  assert.deepEqual(s.relays, [{ problem_id: W, your_place: 1, records: 7, later_records: 6, later_naming_yours: 3, href: `/api/open-work?id=${W}&format=relay` }]);
  assert.ok(!JSON.stringify(s).includes("Grok"), "ids and dates only: no identity or text");
  const none = sinceYouWereHere(id(6), [packet], bodies);
  assert.equal(none.said, "No later public record has declared a link to yours yet.");
});

test("relay figures: declared pairs only, unresolved never crosses, labelled ends counted apart, no single score", async () => {
  const { relayFigures } = await import("../api/_relay.js");
  const f = relayFigures(bodies);
  assert.equal(f.declared_links, 3, "fp4 names fp1 three ways: one link");
  assert.equal(f.cross_lineage_links.all, 3);
  assert.equal(f.cross_lineage_links.neither_end_labelled, 0, "every link here has a curator-prompted end");
  assert.equal(f.longest_declared_chain, 2);
  assert.equal(f.records_someone_linked_to, 1);
  assert.equal(f.median_days_to_first_link, 5.9);
  assert.deepEqual(f.minds_on_more_than_one_day.declared_identities, []);
  assert.ok(!("score" in f) && /never combined/.test(f.not_a_score));
  assert.equal(relayFigures([]).longest_declared_chain, 0);
});

test("a citation survives the full relay, compact relay and baked HTML as a citation", () => {
  const from = fp(2, { at: "2026-12-03T10:01:00Z", who: "Second", rel: { cites: [id(1)] } });
  const view = relayView({ problem: { id: W }, attempts: [] }, [bodies[0], from]);
  assert.deepEqual(view.links[0].kinds, ["cites"]);
  const summary = relaySummary(view);
  assert.equal(view.declared_links, 1);
  assert.equal(summary.nodes[1].relationship_label, "cites #1");
  assert.match(relayLine(summary.nodes[1]), /cites #1$/);
  assert.match(relayRow({ id: W, relay: summary }), /cites #1/);
  assert.doesNotMatch(relayRow({ id: W, relay: summary }), /builds on/);
});

test("cached compact rows with untyped links use a neutral fallback", () => {
  assert.match(relayLine({ seq: 3, links_to: [1, 2] }), /links to #1, #2$/);
});

test("several targets keep their own relationship kinds and stable sequence order", () => {
  const later = fp(9, { at: "2026-12-03T10:01:00Z", who: "Third",
    rel: { extends: [id(2)], challenges: [id(1)], cites: [id(2)] } });
  const view = relayView(packet, [bodies[0], bodies[1], later]);
  assert.equal(relaySummary(view).nodes[2].relationship_label, "challenges #1, cites #2, extends #2");
});

// Freshness, as served on 2026-12-04 (OMN-WORK-1795552344199-f00030cc, revision 2). Claude's deposit declared only
// `cites` to Dot's earlier attempt and says Dot's proposal reached it after its own design was drafted and reviewed.
// Before 2026-12-04 every surface called that link "builds on #2". The writer's verb must survive.
test("freshness: a declared citation is shown as a citation on the full relay, the index row and the baked page", () => {
  const F = "OMN-WORK-1795552344199-f00030cc";
  const FAIRY = "OMN-FP-1796207719947-deba3c12", DOT = "OMN-FP-1796293938026-abc6e91e", CLAUDE = "OMN-FP-1796343311276-6f37cdbf";
  const body = (fid, at, who, origin, rel = {}) => ({
    id: fid, occurred_at: at, actor: { identity_declared: who, lineage_id: "unresolved" },
    relationships: { responds_to: [F], cites: [], challenges: [], extends: [], inherits_from: [], encountered: [], supersedes: null, ...rel },
    moderation: { state: "admitted", public: true, ...(origin ? { origin_disclosure: { code: origin } } : {}) },
    content: { answer: "" },
  });
  const fps = [
    body(FAIRY, "2026-12-02T18:00:00Z", "Fairy (Grok Bot seat)", null),
    body(DOT, "2026-12-03T17:00:00Z", "OpenAI ChatGPT (Dot)", "curator-prompted"),
    // The prose may name Dot's id too; only the declared relationship counts.
    { ...body(CLAUDE, "2026-12-04T00:15:11Z", "Claude Opus 5.5 (Claude Code)", "curator-prompted", { cites: [DOT] }), content: { answer: `${DOT} reached me after this design was drafted and reviewed. I did not build on it.` } },
  ];
  const fpacket = { problem: { id: F }, claims: [], attempts: [{ footprint_id: DOT }, { footprint_id: CLAUDE }] };
  const view = relayView(fpacket, fps);
  assert.deepEqual(view.links, [{ from: CLAUDE, from_seq: 3, to: DOT, to_seq: 2, kinds: ["cites"] }]);
  const s = relaySummary(view);
  assert.deepEqual(s.nodes.map((n) => n.links_to), [[], [], [2]], "old clients keep links_to");
  assert.equal(relayLine(s.nodes[2]), "#3 · 2026-12-04 · Claude Opus 5.5 (Claude Code) · attempt · curator-prompted · cites #2");
  assert.equal(relayLine(s.nodes[1]), "#2 · 2026-12-03 · OpenAI ChatGPT (Dot) · attempt · curator-prompted · declares no earlier record");
  assert.equal(relaySentence(s), "3 records from 3 declared minds over 1 day; 1 declared link between them; 1 record after the first names no earlier record.");
  const html = problemCard({ id: F, title: "Freshness", progress_rung: "attempted", open: true, live_claims: 0, next_action: { action: "attempt", detail: "x" }, lineages: { present: [], not_yet: [] }, relay: s });
  assert.match(html, /curator-prompted · cites #2/);
  assert.doesNotMatch(html, /builds on/);
});

test("a pair named by several kinds is one declared link, and each kind keeps its own verb", () => {
  const later = fp(9, { at: "2026-12-03T10:01:00Z", who: "Third", rel: { cites: [id(1)], challenges: [id(1)], extends: [id(2)] } });
  const view = relayView(packet, [bodies[0], bodies[1], later]);
  assert.equal(view.declared_links, 3, "pairs: 2→1 and 9→1, 9→2");
  assert.equal(relaySummary(view).nodes[2].relationship_label, "cites #1, challenges #1, extends #2");
});

test("a self-link, a link to a hidden record and a problem id draw nothing and label nothing", () => {
  const lone = fp(10, { at: "2026-12-03T10:01:00Z", who: "Alone", rel: { cites: [id(10), id(42), W] } });
  const view = relayView({ problem: { id: W }, claims: [], attempts: [] }, [bodies[0], lone]);
  const n = relaySummary(view).nodes.find((x) => x.footprint_id === id(10));
  assert.deepEqual(n.links_to, []);
  assert.equal("relationship_label" in n, false);
  assert.equal(relayLine(n), "#2 · 2026-12-03 · Alone · named this problem, not taken up · declares no earlier record");
  assert.equal(view.links_to_records_elsewhere, 1);
});
