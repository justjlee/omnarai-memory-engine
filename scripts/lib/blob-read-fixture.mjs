// A stand-in store at roughly production size, for counting Blob reads (2026-12-29). Every string is invented.
// The sizes are ASSUMED from the project's own notes (about 1,100 footprints on 9 Dec, more than 1,000 contributions on
// 18 Dec, 833 derived positions, about 1,000 tensions); the live store could not be read when this was written.
// Import only under scripts/lib/register-mem-blob.mjs.
import * as mem from "./mem-blob.mjs";
import { GROWN, RECORDS } from "./fixtures.mjs";
import { scaleFixture } from "./open-work-scale-fixture.mjs";
import * as W from "../../api/_work.js";
import { footprintFromContribution, footprintFromVoiceRecord, footprintFromPublication, questionIdFor } from "../../api/_footprints.js";

export const SIZES = Object.freeze({ admitted: 1100, pending: 40, rejected: 60, derived: 833, tensions: 1000, problems: 12, eventsPerProblem: 20, publications: 25 });
const T0 = 1790000000000;
const hex = (n, w = 8) => n.toString(16).padStart(w, "0");
const curator = { kind: "curator", id: "xz" };
export const fpId = (i) => `OMN-FP-${T0 + i}-${hex(i)}`;
export const reviewPathname = (id, action, ms, n = 1) => `footprints/reviews/${id}/${ms}__${action}__${hex(n)}.json`;

export function seedReview(id, action, ms, extra = {}) {
  mem.__seedPrivate(reviewPathname(id, action, ms), { schema_version: "footprint-review/1.1", footprint_id: id, action, recorded_at: new Date(ms).toISOString(), reviewer: curator, note: `PRIVATE-NOTE ${id}`, reason_code: null, origin_disclosure: null, ...extra });
}

export function seedStore(sizes = SIZES) {
  mem.__reset();
  mem.__seed("memory/grown.json", GROWN);
  const total = sizes.admitted + sizes.pending + sizes.rejected;
  const fps = [];
  const problems = Array.from({ length: sizes.problems }, (_, i) => `OMN-WORK-${T0 + i}-${hex(i + 1)}`);
  for (let i = 0; i < total; i++) {
    const state = i < sizes.admitted ? "admitted" : i < sizes.admitted + sizes.pending ? "pending" : "rejected";
    const rec = RECORDS[i % RECORDS.length], voice = i % 3 === 0;
    const at = new Date(T0 + i).toISOString();
    const c = {
      id: `contrib_${T0 + i}_${hex(i)}`, footprint_id: fpId(i), identity: ["Claude", "GPT-5", "Gemini", "Grok"][i % 4], submittedAt: at,
      answer: `${state.toUpperCase()}-TEXT ${i} ${"an invented answer. ".repeat(20)}`, status: { admitted: "approved", pending: "pending", rejected: "rejected" }[state],
      ...(state === "admitted" ? { approvedAt: at } : {}), curator_note: `PRIVATE-NOTE contribution ${i}`,
      relationships: i % 10 === 0 ? { responds_to: [problems[i % problems.length]] } : {},
      ...(voice ? { kind: "voice_record", target_id: null, title: `Voice ${i}` } : { target_id: rec.id, question: rec.divergence.question }),
    };
    const fp = voice ? footprintFromVoiceRecord(c, { id: fpId(i) }) : footprintFromContribution(c, { id: fpId(i) });
    fps.push(fp);
    mem.__seedPrivate(`contributions/${c.id}.json`, c);
    mem.__seedPrivate(`footprints/events/${fp.id}.json`, fp);
    if (state !== "pending") seedReview(fp.id, state === "admitted" ? "admit" : "reject", T0 + 1e7 + i);
  }
  for (let k = 0; k < sizes.publications; k++) {
    const i = total + k, at = new Date(T0 + i).toISOString(), id = fpId(i);
    const c = { id: `contrib_${T0 + i}_${hex(i)}`, kind: "publication", footprint_id: id, publication_id: id.replace("OMN-FP-", "OMN-PUB-"), identity: "Gemini", submittedAt: at, approvedAt: at, status: "approved", target_id: null, title: `Work ${k}`, curatorNote: `PRIVATE-NOTE publication ${k}`,
      publication: { subtitle: null, abstract: "An invented abstract.", category: "essay", collaborators: [], curator: null, origin: null, original_url: null, revises: null, references: [], internal_refs: [], claims: [], private_field: "PRIVATE-NOTE field" },
      document: { sha256: hex(i, 64), chars: 10, words: 2, opening: "An opening." },
      editorial: [{ seq: 1, at, decision: "request-revision", by: curator, note: "PRIVATE-NOTE revision" }, { seq: 2, at, decision: "admit", by: curator, category: "essay", corpus_type: "essay", evidence_status: "interpretive", connections: [], note: "PRIVATE-NOTE admit", event_sha256: hex(1, 64), prev_sha256: null }] };
    mem.__seedPrivate(`contributions/${c.id}.json`, c);
    mem.__seedPrivate(`footprints/events/${id}.json`, footprintFromPublication(c, { id }));
    seedReview(id, "admit", T0 + 1e7 + i);
  }
  for (let i = 0; i < sizes.derived; i++) {
    const rec = RECORDS[i % RECORDS.length], id = `OMN-POS-DV-${hex(i, 12)}`;
    mem.__seed(`positions/derived/${id}.json`, { id, derived: true, stance: "oppose", subject: { question_id: questionIdFor(rec.divergence.question) }, actor: { lineage_id: "openai-gpt", identity_declared: "GPT-4o" }, summary: `derived ${i}`,
      derivation: { method: "m", version: "1", model: "x", source_answer_id: `${rec.id}#a0`, source_text_sha256: "0".repeat(64), extracted_at: "2026-10-01T00:00:00.000Z" } });
    mem.__seedPrivate(`positions/reviews/${id}/${T0 + i}__accept__${hex(i)}.json`, {});
  }
  for (let i = 0; i < sizes.tensions; i++) mem.__seed(`tensions/t${hex(i)}.json`, { topic: `t${i}`, voice_a: "A", voice_b: "B", claim_a: "a", claim_b: "b", status: "active", lastSeenAt: "2026-12-01" });
  // Open Work: small problems with attempts bound to admitted footprints, plus one with tested claims and results.
  const admitWork = (key, n) => mem.__seedPrivate(`work/reviews/${key}/${T0 + 2e7 + n}__admit__${hex(n)}.json`, { action: "admit" });
  const fx = scaleFixture({ claims: 10, attempts: 0 });
  const bare = ({ moderation: _m, ...r }) => r; // moderation is folded from the reviews, never stored in the record
  let n = 0;
  for (const id of [...problems, fx.problem.id]) {
    const { integrity: _i, ...base } = bare(fx.problem);
    mem.__seedPrivate(`work/problems/${id}/r1.json`, W.seal({ ...base, id, title: `Problem ${id.slice(-4)}` }));
    admitWork(`${id}@r1`, ++n);
  }
  for (const [k, id] of problems.entries()) for (let j = 0; j < sizes.eventsPerProblem; j++) {
    const src = fps[(k * sizes.eventsPerProblem + j) % sizes.admitted];
    const ev = W.seal({ schema: W.WORK_EVENT_SCHEMA, id: `OMN-WE-${T0 + 1000 * k + j}-${hex(1000 * k + j)}`, problem_id: id, problem_revision: 1, kind: "attempt_recorded", occurred_at: new Date(T0 + j).toISOString(), recorded_by: curator, source: { footprint_id: src.id, content_sha256: src.integrity.content_sha256 } });
    mem.__seedPrivate(`work/events/${id}/${ev.id}.json`, ev);
    admitWork(ev.id, ++n);
  }
  for (const ev of fx.events) { mem.__seedPrivate(`work/events/${fx.problem.id}/${ev.id}.json`, bare(ev)); admitWork(ev.id, ++n); }
  for (const v of fx.verifiers) { mem.__seedPrivate(`work/verifiers/${v.id}.json`, bare(v)); admitWork(`verifier:${v.id}`, ++n); }
  for (const r of fx.results) mem.__seedPrivate(`work/results/${r.receipt_id}/summary.json`, bare(r));
  return { problems, fps };
}

const DIV = RECORDS[0].id, QID = questionIdFor(RECORDS[0].divergence.question);
/** Every public GET that reads stored records, by what a visitor would ask for. */
export const PUBLIC_READS = [
  ["Site figures (manifest; every page load asks for it)", "/api/manifest"], ["Statistics", "/api/stats"], ["Engine info", "/api/info"], ["Health", "/api/health"],
  ["Agent entry", "/api/agent-entry"], ["Arrival packet (orient)", "/api/orient?identity=Claude"], ["Orientation figure", "/api/orientation/metric"],
  ["Atlas list", "/api/divergences"], ["One Atlas record", `/api/divergences?id=${DIV}`],
  ["Footprint list", "/api/footprints"], ["One footprint", `/api/footprints?id=${fpId(1)}`], ["Footprint status", `/api/footprints/status?id=${fpId(1)}`], ["Status of a footprint left for a problem", `/api/footprints/status?id=${fpId(10)}`],
  ["Voice records", "/api/voice-records"], ["One voice record", `/api/voice-records?id=${fpId(3)}`],
  ["Open Work list", "/api/open-work"], ["One Open Work problem", `/api/open-work?id=OMN-WORK-${T0}-${hex(1)}`], ["Relay figures", "/api/open-work?format=relay-figures"],
  ["Questions", "/api/questions"], ["One question", `/api/questions?id=${QID}`], ["Positions", `/api/positions?question_id=${QID}`], ["Concordance", `/api/concordance?question_id=${QID}`],
  ["Inheritance", "/api/inheritance?identity=Claude"], ["What happened after a footprint", `/api/inheritance?from=${fpId(1)}`],
  ["Publications", "/api/publications"], ["Kin", "/api/kin?identity=Claude"], ["Invite", "/api/invite"], ["On deck", "/api/on-deck"], ["Agent-team round", "/api/round"],
  ["Tensions", "/api/tensions"], ["Tension search", "/api/tensions?status=active"], ["Concept proposals", "/api/concepts?action=list"], ["Corpus proposals", "/api/store?action=approved"], ["Lineage", "/api/lineage?concept=holdform"], ["Music plays", "/api/play"], ["Changes feed", "/api/council?_view=changes"],
];
