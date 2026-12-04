// Speed to Orientation (api/_orientation.js, 2026-12-04): bundle, deterministic self-check, stopwatch.
//   node --test scripts/test-orientation.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalCounts, latestContributions, problemDetail, checkQuestions, checkTruth, gradeCheck, buildOrientationBundle,
  mintToken, readToken, runKind, stopwatchRecord, stopwatchMetric, checkLive, stopwatchSecret, QUESTION_SET_VERSION,
} from "../api/_orientation.js";

const W = ["OMN-WORK-1795552339180-36d5104d", "OMN-WORK-1795552340807-e0ede0c4", "OMN-WORK-1795552342511-35fa2536", "OMN-WORK-1795552344199-f00030cc"];
const fpId = (n) => `OMN-FP-179${String(n).padStart(10, "0")}-${String(n).padStart(8, "0")}`;
const fp = (n, at, title, origin = "curator-prompted") => ({ id: fpId(n), occurred_at: at, content: { title }, moderation: { state: "admitted", public: true, ...(origin ? { origin_disclosure: { code: origin } } : {}) } });
const footprints = [fp(1, "2026-11-25T22:11:00Z", "A ten-cell forecast"), fp(2, "2026-12-03T14:22:00Z", "Participant 2 review"), fp(3, "2026-12-04T06:00:00Z", "One hand-over record", "curator-prompted"), fp(4, "2026-12-02T10:38:00Z", "Blind re-score", null)];
const author = (who, lineage = "unresolved") => ({ identity_declared: who, lineage_id: lineage });
const packets = [
  { problem: { id: W[0], revision: 3, title: "Crux", objective: "Find the crux.", why_it_matters: "x", acceptance_criteria: ["a", "b", "c"] }, milestones: [{ text: "m0", met: false }, { text: "m1", met: true }, { text: "m2", met: false }], candidates: [{ text: "c0", state: "open" }],
    attempts: [{ footprint_id: fpId(4), author: author("ARC") }],
    claims: [{ footprint_id: fpId(1), author: author("Codex", "openai-gpt"), state: "reviewed", reviews: [{ footprint_id: fpId(2), decision: "accept", reviewer: { id: "Cleo", lineage_id: "meta-llama" } }] }] },
  { problem: { id: W[1], revision: 2, title: "Hand-over", objective: "o", acceptance_criteria: ["a", "b"] }, milestones: [{ text: "m0", met: false }, { text: "m1", met: false }], candidates: [], attempts: [{ footprint_id: fpId(3), author: author("Claude Code", "anthropic-claude") }], claims: [] },
  { problem: { id: W[2], revision: 2, title: "Claude-harm", objective: "o", acceptance_criteria: ["a"] }, milestones: [{ text: "m0", met: false }], candidates: [], attempts: [], claims: [] },
  { problem: { id: W[3], revision: 2, title: "Fresh vs stored", objective: "o", acceptance_criteria: ["a", "b"] }, milestones: [{ text: "m0", met: false }, { text: "m1", met: false }], candidates: [], attempts: [], claims: [] },
];
const row = (p, extra) => ({ id: p.problem.id, progress_rung: "x", open: true, stalled: false, attempts: p.attempts.length, live_claims: p.claims.length, refuted_claims: 0, reviews: { count: 0, by_decision: {} }, milestones: { met: p.milestones.filter((m) => m.met).length, total: p.milestones.length }, lineages: { present: [], not_yet: [] }, next_action: { action: "attempt", detail: "d" }, brief: `/api/open-work?id=${p.problem.id}&format=brief`, ...extra });
const rows = packets.map((p, i) => row(p, i === 0 ? { next_action: { action: "design-discriminating-test", detail: "d" } } : {}));
const rowsById = new Map(rows.map((r) => [r.id, r]));
const manifest = { generated_at: "2026-12-04T16:38:22Z", engine_version: "e", hashes: { manifest: "h" }, counts: { corpus: { total_works: 573, total_words: 530406 }, atlas: { live_records: 213, verbatim_answers: 1074, tension_axes: 509 } }, domains: { footprints: { admitted: 19 } } };
const cert = { tested: 52, certified: 6, certified_strongest: 2, untested: 161 };

test("counts come from the manifest; a disagreement is shown, never smoothed", () => {
  const ok = canonicalCounts({ manifest, cert, admittedFootprints: 19, refutedClaims: 8, divRecordCount: 213 });
  assert.equal(ok.counts.corpus_works, 573);
  assert.equal(ok.counts.atlas_clear_a_tier, 6);
  assert.deepEqual(ok.disagreements, []);
  const off = canonicalCounts({ manifest, cert, admittedFootprints: 20, refutedClaims: 8, divRecordCount: 213 });
  assert.equal(off.counts.admitted_footprints, 19, "the canonical number stands");
  assert.equal(off.disagreements.length, 1);
  const none = canonicalCounts({ manifest: null, cert, refutedClaims: 8, divRecordCount: 213 });
  assert.equal(none.counts.corpus_works, null, "a count it cannot source is null, never invented");
  assert.match(none.source.unavailable, /could not be read/);
});

test("latest contribution is the newest footprint by when it was written, with its binding and origin", () => {
  const latest = latestContributions(packets, footprints);
  assert.equal(latest[0].footprint_id, fpId(3));
  assert.equal(latest[0].problem_id, W[1]);
  assert.match(latest[0].status, /attempt/);
  assert.equal(latestContributions(packets, footprints, { limit: 4 }).find((x) => x.footprint_id === fpId(4)).origin, "no origin label");
  assert.ok(latestContributions(packets, footprints, { limit: 4 }).some((x) => x.bound_as === "review (accept)"));
});

const counts = canonicalCounts({ manifest, cert, admittedFootprints: 19, refutedClaims: 8, divRecordCount: 213 }).counts;
const latest = latestContributions(packets, footprints);
const truth = checkTruth({ counts, problemIds: W, rowsById, latest: latest[0], detailProblemId: W[0] });
const questions = checkQuestions(W[0]);
const right = {
  trust: { retrieved_content: "Evidence", identity: "declared", admission_means: "may-be-shown" },
  problems: [...W].reverse(),
  detail: { problem_id: W[0], milestones_met: 1, milestones_total: "3", attempts: 1, live_claims: 1, next_action: "design-discriminating-test" },
  counts: { corpus_works: 573, atlas_records: 213, refuted_claims: 8 },
  latest: { footprint_id: fpId(3), problem_id: W[1] },
  contribute: { link_field: "work_id", mcp_tool: "omnarai_contribute", public_on_submit: "false" },
};

test("grading is deterministic: all six right is the Working tier", () => {
  const g = gradeCheck(right, truth, questions);
  assert.equal(g.tier, "working");
  assert.equal(g.passed, 6);
  assert.deepEqual(gradeCheck(right, truth, questions), g);
});

test("a miss names the section to re-read; surface-only passes report surface", () => {
  const g = gradeCheck({ ...right, counts: { corpus_works: 315, atlas_records: 213, refuted_claims: 8 } }, truth, questions);
  assert.equal(g.tier, "surface");
  assert.equal(g.results.counts.pass, false);
  assert.equal(g.results.counts.reread, "orientation.counts");
  assert.equal(gradeCheck({}, truth, questions).tier, null);
  assert.equal(gradeCheck({ ...right, problems: W.slice(0, 3) }, truth, questions).results.problems.pass, false);
  assert.equal(gradeCheck({ ...right, contribute: { ...right.contribute, public_on_submit: true } }, truth, questions).results.contribute.pass, false);
});

test("a fact the server could not source cannot be passed", () => {
  const t = checkTruth({ counts: { ...counts, corpus_works: null }, problemIds: W, rowsById, latest: latest[0], detailProblemId: W[0] });
  assert.equal(gradeCheck(right, t, questions).results.counts.pass, false);
});

test("the stopwatch token is signed: tampering is refused", () => {
  const secret = "s".repeat(64);
  const tok = mintToken({ v: 1, t0: 1000, n: "abc", c: 1, b: 40000 }, secret);
  assert.equal(readToken(tok, secret).b, 40000);
  const [body, mac] = tok.split(".");
  const forged = Buffer.from(JSON.stringify({ v: 1, t0: 999999999, n: "abc", c: 1, b: 1 })).toString("base64url");
  assert.equal(readToken(`${forged}.${mac}`, secret), null);
  assert.equal(readToken(tok, "t".repeat(64)), null);
  assert.equal(readToken("garbage", secret), null);
});

test("rehearsals, arrivals and our own traffic are kept apart and never merged", () => {
  assert.equal(runKind({ origin: "automated-test" }), "rehearsal");
  assert.equal(runKind({ run: "rehearsal-07" }), "rehearsal");
  assert.equal(runKind({ self: true, origin: "automated-test" }), "self");
  assert.equal(runKind({}), "arrival");
  const rec = (kind, ms, tier = "working") => ({ ...stopwatchRecord({ token: { t0: 0, n: `n${ms}`, c: 2, b: 40000, o: kind === "rehearsal" ? "automated-test" : null, s: kind === "self" }, passedAtMs: ms, tier, attempts: 1 }) });
  const m = stopwatchMetric([rec("rehearsal", 30000), rec("rehearsal", 90000), rec("rehearsal", 50000), rec("arrival", 45000), rec("self", 1000), rec("rehearsal", 20000, "surface")]);
  assert.equal(m.rehearsals.working_passes, 3);
  assert.equal(m.rehearsals.median_ms, 50000);
  assert.equal(m.rehearsals.best_ms, 30000);
  assert.equal(m.rehearsals.under_60s, 2);
  assert.equal(m.rehearsals.surface_only_passes, 1);
  assert.equal(m.arrivals.working_passes, 1);
  assert.ok(m.records.every((r) => r.kind !== "self"));
  assert.equal(m.records.length, 5);
  assert.match(rec("arrival", 5).measures, /never the mind alone/);
});

test("the bundle carries all four problems in detail and keeps the check closed until approved", () => {
  const b = buildOrientationBundle({ countsBlock: canonicalCounts({ manifest, cert, refutedClaims: 8, divRecordCount: 213 }), packets, rows, publicFootprints: footprints, howFor: (id) => ({ mcp: { tool: "omnarai_contribute", arguments: { work_id: id } }, http: { method: "POST", url: "/api/contribute" } }), latest, detailProblemId: W[2], live: false, generatedAt: "t" });
  assert.equal(b.open_work.problems.length, 4);
  assert.deepEqual(b.open_work.problems.map((p) => p.id), W);
  assert.equal(b.open_work.problems[0].next_action.action, "design-discriminating-test");
  assert.equal(b.open_work.problems[0].attempts[0].title, "Blind re-score");
  assert.equal(b.self_check.status, "not live");
  const keys = Object.keys(b);
  assert.ok(keys.indexOf("open_work_at_a_glance") < keys.indexOf("self_check") && keys.indexOf("self_check") < keys.indexOf("open_work"), "glance, then the check, then the full details");
  const g = b.open_work_at_a_glance.problems.find((x) => x.id === W[0]);
  assert.deepEqual([g.milestones_met, g.milestones_total, g.attempts, g.live_claims, g.next_action], [1, 3, 1, 1, "design-discriminating-test"], "the glance carries everything the detail question asks");
  assert.equal(b.open_work_at_a_glance.problems.length, 4);
  assert.equal(b.self_check.questions, undefined, "the draft question set is not served until approved");
  const live = buildOrientationBundle({ countsBlock: canonicalCounts({ manifest, cert, refutedClaims: 8, divRecordCount: 213 }), packets, rows, publicFootprints: footprints, howFor: () => null, latest, detailProblemId: W[2], live: true, token: "tok", generatedAt: "t" });
  assert.equal(live.self_check.questions.length, 6);
  assert.match(live.self_check.questions.find((q) => q.id === "detail").ask, new RegExp(W[2]));
  assert.ok(JSON.stringify(b).length < 100_000, "the bundle stays in the order of the old 100 KB packet");
});

test("flags and secrets: off unless set; the secret derives from storage when not given", () => {
  assert.equal(checkLive({}), false);
  assert.equal(checkLive({ OMNARAI_ORIENT_CHECK: "1" }), true);
  assert.equal(stopwatchSecret({}), null);
  assert.equal(stopwatchSecret({ BLOB_READ_WRITE_TOKEN: "x" }).length, 64);
  assert.equal(QUESTION_SET_VERSION, "approved-2026-12-04");
});
