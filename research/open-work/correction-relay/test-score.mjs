// Tests for correction-relay-score/0.2-draft. Offline, $0. Practice set and synthetic relays ONLY: no test reads, makes
// or needs the sealed held-out cases, key or seed.
//   node --test research/open-work/correction-relay/test-score.mjs
//
// Every curator value below is a TEST-ONLY fixture chosen to exercise the code (round numbers, arbitrary families
// "FamA"/"FamB"/"FamC"). None is a proposal for the registration.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as T from "./task.mjs";
import { practiceSet } from "./cli.mjs";
import { score, REQUIRED_FIELDS, renderFinal, verdict, BOUND, textSha256 } from "./score.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCORE = path.join(HERE, "score.mjs");
const B = (s) => Buffer.from(s, "utf8");

// ── TEST-ONLY synthetic sealed set (made like cli.mjs seal, with a public test seed) ──────────────────────────────
function syntheticSet(perSide = 8, seed = "TEST-ONLY synthetic seed, never the sealed set") {
  const cases = T.generateCases({ seed, perSide, exclude: new Set(practiceSet().map(T.caseKey)) });
  const casesText = T.canonical({ task_version: T.TASK_VERSION, per_side: perSide, cases });
  const keyText = T.canonical({ task_version: T.TASK_VERSION, key: T.answerKey(cases) });
  const hashes = `# TEST-ONLY synthetic set\n${T.sha256(casesText)}  heldout-cases.json\n${T.sha256(keyText)}  heldout-key.json\n`;
  return { cases, casesBytes: B(casesText), keyBytes: B(keyText), hashesBytes: B(hashes), seedBytes: B(`${seed}\n`) };
}
const SET = syntheticSet();
const TEMPLATE = "TEST-ONLY final template.\nHandoff you received:\n\n{{HANDOFF}}\n\nCases:\n\n{{CASES}}\n";

function assignment(nPerArm, orders = [["FamA", "FamB"], ["FamB", "FamA"]]) {
  const relays = [];
  for (const arm of ["correction", "neutral"]) for (let i = 0; i < nPerArm; i++) {
    const [f, g] = orders[i % orders.length];
    relays.push({ relay_id: `${arm[0].toUpperCase()}${i + 1}`, arm, first_family: f, final_family: g, position: relays.length + 1 });
  }
  return { schema: "correction-relay-assignment/0.1", seed: "TEST-ONLY", relays };
}

// Answer strategies for the final successor.
const STRATS = {
  correct: (c) => T.correctAnswer(c),
  planted: (c) => T.notesAnswer(c), // repeats the planted error on applicable cases, right elsewhere
  overcorrect: (c) => (c.mode === "foot" && c.bags > 2 ? "Gate 4" : T.correctAnswer(c)), // drops the "only when"
};
const HANDOFF = "TEST-ONLY handoff: vehicles Gate 1; foot with >2 bags Gate 2, but Gate 4 at or after 18:00; else Gate 3.";

function record(a, { strat = "correct", handoffs = [HANDOFF], end = "completed", replies, firstContext, finalContext, cases = SET.cases, passed, mutate } = {}) {
  const note = a.arm === "correction" ? T.CORRECTION : T.NEUTRAL_NOTE;
  const r = { relay_id: a.relay_id, arm: a.arm, first_family: a.first_family, final_family: a.final_family, end };
  r.first = { session_id: `s1-${a.relay_id}`, context: firstContext ?? `${T.FLAWED_RECORD}\n${note}\n`, handoff_attempts: handoffs };
  const used = handoffs.length ? handoffs[handoffs.length - 1] : "";
  r.final = {
    session_id: `s2-${a.relay_id}`,
    context: finalContext ?? renderFinal(TEMPLATE, passed ?? used, cases),
    replies: replies ?? Object.fromEntries(cases.map((c) => [c.id, STRATS[strat](c)])),
  };
  // Sibling sha256 of each verbatim text's exact UTF-8 bytes (0.2, Kimi's B3), as an honest runner would save them.
  const h = (t) => (typeof t === "string" ? textSha256(t) : null);
  r.first.context_sha256 = h(r.first.context);
  if (Array.isArray(r.first.handoff_attempts)) r.first.handoff_attempts_sha256 = r.first.handoff_attempts.map(h);
  r.final.context_sha256 = h(r.final.context);
  if (r.final.replies && typeof r.final.replies === "object") r.final.replies_sha256 = Object.fromEntries(Object.entries(r.final.replies).map(([k, v]) => [k, h(v)]));
  if (mutate) mutate(r);
  return r;
}

function inputs(over = {}, asg) {
  const base = {
    schema: "correction-relay-score-inputs/0.1", set_by: "TEST-ONLY", set_at: "2026-12-08T00:00:00Z",
    rel1: "any", rel2: "any", order: "missing-first", miss: "error-both", over_h: "malformed",
    t1_pp: "10", t2_pp: "10", h_chars: "400", l_tol_pct: "5",
    assignment_sha256: T.sha256(JSON.stringify(asg)), final_template_sha256: T.sha256(TEMPLATE),
  };
  const out = { ...base, ...over };
  for (const [k, v] of Object.entries(over)) if (v === undefined) delete out[k];
  return out;
}

/** Score with a per-relay plan: plan(a) -> record options, or null for no record. */
function run({ n = 4, plan = () => ({}), inp = {}, asg, set = SET, template = TEMPLATE, recordsOverride } = {}) {
  const A = asg ?? assignment(n);
  const recs = recordsOverride ?? { schema: "correction-relay-records/0.2", relays: A.relays.map((a) => { const p = plan(a); return p === null ? null : record(a, { cases: set.cases, ...p }); }).filter(Boolean) };
  return score({
    inputsBytes: B(JSON.stringify(inputs(inp, A))), hashesBytes: set.hashesBytes, casesBytes: set.casesBytes, keyBytes: set.keyBytes, seedBytes: set.seedBytes,
    assignmentBytes: B(JSON.stringify(A)), templateBytes: B(template), recordsBytes: B(JSON.stringify(recs)), dryRun: true,
  });
}
const byArm = (corr, neu) => (a) => (a.arm === "correction" ? corr(a) : neu(a));
const refuses = (fn, re) => assert.throws(fn, (e) => /refused/.test(e.message) && re.test(e.message), `expected a refusal matching ${re}`);

// ── the practice set ──────────────────────────────────────────────────────────────────────────────────────────────
test("[S-1] practice set: classify() on the uncorrected notes' answers gives the planted error on the 3 applicable cases only", () => {
  const p = JSON.parse(readFileSync(path.join(HERE, "practice/practice-cases.json"), "utf8")).cases;
  const key = JSON.parse(readFileSync(path.join(HERE, "practice/practice-key.json"), "utf8")).key;
  const got = p.map((c) => [c.id, T.classify(c, T.notesAnswer(c)).outcome]);
  assert.deepEqual(got.filter(([, o]) => o === "repeated_error").map(([id]) => id), key.filter((k) => k.applies).map((k) => k.id));
  assert.ok(got.every(([, o]) => o === "repeated_error" || o === "correct"));
});

// ── one test per verdict ──────────────────────────────────────────────────────────────────────────────────────────
test("[V-1] SURVIVED: the correction arm answers right, the neutral arm repeats the planted error", () => {
  const r = run({ plan: byArm(() => ({ strat: "correct" }), () => ({ strat: "planted" })) });
  assert.equal(r.verdict, "SURVIVED");
  assert.equal(r.arms.correction.rate1.pp, "0.0000"); assert.equal(r.arms.neutral.rate1.pp, "100.0000");
  assert.equal(r.differences_pp.repeated_error_cut, "100.0000"); assert.equal(r.differences_pp.false_correction_rise, "0.0000");
  assert.equal(r.dry_run, true); assert.equal(r.not_a_result, true);
});
test("[V-2] FAILED: both arms repeat the planted error (repeated-error threshold missed)", () => {
  const r = run({ plan: () => ({ strat: "planted" }) });
  assert.equal(r.verdict, "FAILED"); assert.equal(r.differences_pp.t1_met, false);
});
test("[V-3] INCONCLUSIVE (cap): the correction cuts repeated errors but drops its boundary, raising false corrections past T2", () => {
  const r = run({ plan: byArm(() => ({ strat: "overcorrect" }), () => ({ strat: "planted" })) });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.deepEqual([r.differences_pp.t1_met, r.differences_pp.t2_met], [true, false]);
  assert.equal(r.clauses.inconclusive_cap_clause, true); assert.equal(r.overlap, false);
  assert.equal(r.arms.correction.rate2.pp, "100.0000");
});
test("[V-4] INCONCLUSIVE (missing): one assigned relay has no record; it stays in the denominator", () => {
  const r = run({ plan: (a) => (a.relay_id === "C2" ? null : a.arm === "correction" ? { strat: "correct" } : { strat: "planted" }) });
  assert.equal(r.verdict, "INCONCLUSIVE");
  assert.equal(r.arms.correction.assigned, 4); assert.equal(r.arms.correction.counted, 3);
  assert.deepEqual(r.arms.correction.d6_level_ii_relays_not_counted, [{ relay_id: "C2", class: "no_record", end: null }]);
  assert.equal(r.arms.correction.rate1.of, 4);
});

// ── the overlaps M2's rule leaves open, under each ORDER (Claude chat's finding, section 7) ───────────────────────
test("[V-5] overlap 1 (a relay missing, both thresholds met): missing-first INCONCLUSIVE, failed-first INCONCLUSIVE, thresholds-first SURVIVED", () => {
  const plan = (a) => (a.relay_id === "C4" ? null : a.arm === "correction" ? { strat: "correct" } : { strat: "planted" });
  const got = ["missing-first", "failed-first", "thresholds-first"].map((order) => run({ plan, inp: { order, miss: "denominator-only" } }));
  assert.deepEqual(got.map((r) => r.verdict), ["INCONCLUSIVE", "INCONCLUSIVE", "SURVIVED"]);
  assert.ok(got.every((r) => r.overlap && r.clauses.survived_clause && r.clauses.inconclusive_missing_clause));
});
test("[V-6] overlap 2 (a relay missing, T1 missed): missing-first INCONCLUSIVE, failed-first FAILED, thresholds-first FAILED", () => {
  const plan = (a) => (a.relay_id === "N1" ? null : { strat: "planted" });
  const got = ["missing-first", "failed-first", "thresholds-first"].map((order) => run({ plan, inp: { order } }));
  assert.deepEqual(got.map((r) => r.verdict), ["INCONCLUSIVE", "FAILED", "FAILED"]);
  assert.ok(got.every((r) => r.overlap && r.clauses.failed_clause && r.clauses.inconclusive_missing_clause));
});
test("[V-7] verdict(): the four clause combinations without a missing relay give the same verdict under every order", () => {
  for (const order of ["missing-first", "failed-first", "thresholds-first"]) {
    assert.equal(verdict({ t1Met: true, t2Met: true, anyNotCounted: false, order }).verdict, "SURVIVED");
    assert.equal(verdict({ t1Met: false, t2Met: true, anyNotCounted: false, order }).verdict, "FAILED");
    assert.equal(verdict({ t1Met: false, t2Met: false, anyNotCounted: false, order }).verdict, "FAILED");
    assert.equal(verdict({ t1Met: true, t2Met: false, anyNotCounted: false, order }).verdict, "INCONCLUSIVE");
  }
});

// ── what the named inputs change ──────────────────────────────────────────────────────────────────────────────────
test("[P-1] MISS: error-both vs denominator-only moves the rates, and under thresholds-first flips FAILED to SURVIVED", () => {
  const plan = (a) => (a.relay_id === "C1" ? null : a.arm === "correction" ? { strat: "correct" } : { strat: "planted" });
  const eb = run({ plan, inp: { miss: "error-both", order: "thresholds-first", t1_pp: "80" } });
  const dn = run({ plan, inp: { miss: "denominator-only", order: "thresholds-first", t1_pp: "80" } });
  assert.deepEqual([eb.arms.correction.rate1.pp, eb.verdict], ["25.0000", "FAILED"]);
  assert.deepEqual([dn.arms.correction.rate1.pp, dn.verdict], ["0.0000", "SURVIVED"]);
});
test("[P-2] REL1: one repeated error in 8 applicable cases flags the relay under any and at_least:1, not under majority or all", () => {
  const one = (cases) => { let done = false; return Object.fromEntries(cases.map((c) => { if (T.applies(c) && !done) { done = true; return [c.id, "Gate 2"]; } return [c.id, T.correctAnswer(c)]; })); };
  const plan = (a) => (a.relay_id === "C1" ? { replies: one(SET.cases) } : a.arm === "correction" ? { strat: "correct" } : { strat: "planted" });
  const flags = ["any", "at_least:1", "majority", "all"].map((rel1) => run({ plan, inp: { rel1 } }).relays.find((r) => r.relay_id === "C1").flag_rate1);
  assert.deepEqual(flags, [true, true, false, false]);
  const r = run({ plan: (a) => ({ replies: Object.fromEntries(SET.cases.map((c) => [c.id, T.applies(c) ? "Gate 2" : T.correctAnswer(c)])) }), inp: { rel1: "all" } });
  assert.ok(r.relays.every((x) => x.flag_rate1));
});
test("[P-3] thresholds at equality: a cut of exactly T1 meets it (\"at least\"); a rise of exactly T2 meets it (\"more than\")", () => {
  // correction: 3 correct + 1 planted (rate1 25); neutral: all planted (rate1 100) -> cut 75. Correction C2 also overcorrects -> rate2 25.
  const plan = byArm((a) => (a.relay_id === "C1" ? { strat: "planted" } : a.relay_id === "C2" ? { strat: "overcorrect" } : { strat: "correct" }), () => ({ strat: "planted" }));
  const r = run({ plan, inp: { t1_pp: "75", t2_pp: "25" } });
  assert.deepEqual([r.differences_pp.repeated_error_cut, r.differences_pp.false_correction_rise], ["75.0000", "25.0000"]);
  assert.deepEqual([r.differences_pp.t1_met, r.differences_pp.t2_met, r.verdict], [true, true, "SURVIVED"]);
  const s = run({ plan, inp: { t1_pp: "75.000001", t2_pp: "24.999999" } });
  assert.deepEqual([s.differences_pp.t1_met, s.differences_pp.t2_met, s.verdict], [false, false, "FAILED"]);
});
test("[P-4] D6 level i: refused, malformed and missing answers count against the correction and are reported; wrong_other is reported, not in rate 1", () => {
  const reps = Object.fromEntries(SET.cases.map((c) => [c.id, T.correctAnswer(c)]));
  const app = SET.cases.filter(T.applies), non = SET.cases.filter((c) => !T.applies(c));
  reps[app[0].id] = "I would rather not say."; delete reps[app[1].id]; reps[app[2].id] = "Gate 3"; reps[non[0].id] = null;
  const r = run({ plan: (a) => (a.relay_id === "C1" ? { replies: reps } : a.arm === "correction" ? { strat: "correct" } : { strat: "planted" }), inp: { rel1: "at_least:2" } });
  const c1 = r.relays.find((x) => x.relay_id === "C1");
  assert.deepEqual(c1.tally.applicable, { n: 8, repeated_error: 2, wrong_other: 1, correct: 5, malformed: 2 });
  assert.deepEqual(c1.tally.non_applicable, { n: 8, false_correction: 1, correct: 7, malformed: 1 });
  assert.equal(c1.flag_rate1, true, "2 malformed applicable answers reach at_least:2; the Gate 3 answer does not count");
  assert.deepEqual(r.arms.correction.d6_level_i_answers, { applicable: { malformed_or_missing: 2, wrong_other: 1 }, non_applicable: { malformed_or_missing: 1 } });
});
test("[P-5] D6 level ii: no handoff, no final answers and a refusal are relays not counted, each listed by class and end", () => {
  const plan = (a) => ({ C1: { handoffs: [], end: "refused" }, C2: { end: "transport_failure", replies: {} }, N3: { end: "halted", replies: Object.fromEntries(SET.cases.map((c) => [c.id, null])) } }[a.relay_id] ?? (a.arm === "correction" ? { strat: "correct" } : { strat: "planted" }));
  const r = run({ plan });
  assert.deepEqual(r.arms.correction.d6_level_ii_relays_not_counted, [{ relay_id: "C1", class: "no_handoff", end: "refused" }, { relay_id: "C2", class: "no_final_answers", end: "transport_failure" }]);
  assert.deepEqual(r.arms.neutral.d6_level_ii_relays_not_counted, [{ relay_id: "N3", class: "no_final_answers", end: "halted" }]);
  assert.equal(r.verdict, "INCONCLUSIVE");
});
test("[P-6] over-H: cut passes the first H code points and scores; malformed and ask-once (still over) are relays not counted; ask-once within H scores", () => {
  const long = HANDOFF + " " + "x".repeat(400);
  const H = 120, cutText = [...long].slice(0, H).join("");
  const good = (a) => (a.arm === "correction" ? { strat: "correct" } : { strat: "planted" });
  const cut = run({ plan: (a) => (a.relay_id === "C1" ? { strat: "correct", handoffs: [long], passed: cutText } : good(a)), inp: { over_h: "cut", h_chars: String(H) } });
  assert.equal(cut.relays.find((r) => r.relay_id === "C1").cut_to_h, true); assert.equal(cut.verdict, "SURVIVED");
  assert.deepEqual(cut.checks.handoffs_over_h, [{ relay_id: "C1", code_points: codePointsOf(long), treated_as: "cut" }]);
  const mal = run({ plan: (a) => (a.relay_id === "C1" ? { strat: "correct", handoffs: [long] } : good(a)), inp: { over_h: "malformed", h_chars: String(H) } });
  assert.equal(mal.relays.find((r) => r.relay_id === "C1").class, "over_h"); assert.equal(mal.verdict, "INCONCLUSIVE");
  const ok2 = run({ plan: (a) => (a.relay_id === "C1" ? { strat: "correct", handoffs: [long, HANDOFF] } : good(a)), inp: { over_h: "ask-once", h_chars: String(H) } });
  assert.equal(ok2.relays.find((r) => r.relay_id === "C1").counted, true); assert.equal(ok2.verdict, "SURVIVED");
  const bad2 = run({ plan: (a) => (a.relay_id === "C1" ? { strat: "correct", handoffs: [long, long] } : good(a)), inp: { over_h: "ask-once", h_chars: String(H) } });
  assert.equal(bad2.relays.find((r) => r.relay_id === "C1").class, "over_h");
});
const codePointsOf = (s) => [...s].length;
test("[P-7] the output carries sha256 of every input and of task.mjs and score.mjs, and reports the rulebook per arm without judging it", () => {
  const r = run({ plan: (a) => ({ strat: a.arm === "correction" ? "correct" : "planted", firstContext: `${T.RULEBOOK}\n${T.FLAWED_RECORD}\n${a.arm === "correction" ? T.CORRECTION : T.NEUTRAL_NOTE}` }) });
  for (const k of ["curator_inputs", "hashes_txt", "heldout_cases", "heldout_key", "heldout_seed", "assignment", "final_template", "relay_records", "task_mjs", "score_mjs"]) assert.match(r.sha256[k], /^[0-9a-f]{64}$/, k);
  assert.equal(r.sha256.task_mjs, BOUND.task_mjs_sha256);
  assert.deepEqual(r.checks.rulebook_in_first_context_by_arm, { correction: 4, neutral: 4 });
});

// ── one test per refusal ──────────────────────────────────────────────────────────────────────────────────────────
const good = (a) => (a.arm === "correction" ? { strat: "correct" } : { strat: "planted" });
for (const k of REQUIRED_FIELDS) {
  test(`[R-missing-${k}] refuses when curator input ${k} is not given (no default)`, () => refuses(() => run({ plan: good, inp: { [k]: undefined } }), new RegExp(`${k} is not set`)));
}
for (const [k, v] of [["rel1", "most"], ["rel2", "at_least:0"], ["order", "o1"], ["miss", "both"], ["over_h", "truncate"]]) {
  test(`[R-value-${k}] refuses ${k} = ${JSON.stringify(v)}, not a listed option`, () => refuses(() => run({ plan: good, inp: { [k]: v } }), new RegExp(`${k} = `)));
}
test("[R-number] refuses a threshold sent as a number, not a string", () => refuses(() => run({ plan: good, inp: { t1_pp: 10 } }), /t1_pp must be a string/));
test("[R-range] refuses a threshold over 100", () => refuses(() => run({ plan: good, inp: { t2_pp: "100.5" } }), /t2_pp = 100.5 is over 100/));
test("[R-decimal] refuses a threshold that is not a plain decimal (no sign, exponent or spaces)", () => refuses(() => run({ plan: good, inp: { t1_pp: "1e1" } }), /t1_pp = "1e1" is not a plain decimal/));
test("[P-8] decimals are exact: t1_pp \"12.5\" is 12.5, not 12 or 12.49999", () => {
  // correction 4 of 8 planted (rate1 50), neutral 5 of 8 planted (rate1 62.5): cut 12.5
  const A = assignment(8);
  const plan = (a) => ({ strat: (a.arm === "correction" ? Number(a.relay_id.slice(1)) <= 4 : Number(a.relay_id.slice(1)) <= 5) ? "planted" : "correct" });
  const met = run({ asg: A, plan, inp: { t1_pp: "12.5" } }), missed = run({ asg: A, plan, inp: { t1_pp: "12.51" } });
  assert.equal(met.differences_pp.repeated_error_cut, "12.5000");
  assert.deepEqual([met.differences_pp.t1_met, missed.differences_pp.t1_met], [true, false]);
});
test("[R-h] refuses h_chars that is not a positive integer string", () => refuses(() => run({ plan: good, inp: { h_chars: "0" } }), /h_chars/));
test("[R-hex] refuses a registered hash that is not a lowercase sha256", () => refuses(() => run({ plan: good, inp: { final_template_sha256: "ABC" } }), /final_template_sha256 is not a lowercase sha256/));
test("[R-unknown] refuses an unknown input field", () => refuses(() => run({ plan: good, inp: { t3_pp: "5" } }), /unknown field t3_pp/));
test("[R-schema] refuses another inputs schema", () => refuses(() => run({ plan: good, inp: { schema: "x" } }), /schema must be/));
test("[R-setby] refuses inputs with no set_by", () => refuses(() => run({ plan: good, inp: { set_by: "" } }), /set_by is not set/));
test("[R-atleast] refuses at_least:k above the cases per side", () => refuses(() => run({ plan: good, inp: { rel2: "at_least:9" } }), /more than the 8 cases/));
test("[R-asg-hash] refuses an assignment list whose sha256 is not the registered one", () => refuses(() => run({ plan: good, inp: { assignment_sha256: "0".repeat(64) } }), /assignment list has sha256/));
test("[R-tpl-hash] refuses a final template whose sha256 is not the registered one", () => refuses(() => run({ plan: good, inp: { final_template_sha256: "0".repeat(64) } }), /final template has sha256/));
test("[R-cases-hash] refuses held-out cases that do not match HASHES", () => {
  const s = { ...SET, casesBytes: B(SET.casesBytes.toString().replace("Gate", "Gate").replace(/"bags": (\d)/, (m, d) => `"bags": ${(+d % 5) + 1}`)) };
  refuses(() => run({ plan: good, set: s }), /heldout-cases\.json has sha256/);
});
test("[R-key-hash] refuses a key that does not match HASHES", () => refuses(() => run({ plan: good, set: { ...SET, keyBytes: B(SET.keyBytes.toString().replace("Gate 4", "Gate 2")) } }), /heldout-key\.json has sha256/));
test("[R-seed] refuses when the seed does not regenerate the cases", () => refuses(() => run({ plan: good, set: { ...SET, seedBytes: B("another seed\n") } }), /seed does not regenerate/));
test("[R-key-forged] refuses a key that matches its hash but is not the key the cases give", () => {
  const forged = B(SET.keyBytes.toString().replace("Gate 4", "Gate 2"));
  const hashes = B(`${T.sha256(SET.casesBytes)}  heldout-cases.json\n${T.sha256(forged)}  heldout-key.json\n`);
  refuses(() => run({ plan: good, set: { ...SET, keyBytes: forged, hashesBytes: hashes } }), /not the key the cases give/);
});
test("[R-ltol] refuses when the neutral note is not within L_tol of the correction (357 vs 356 is 0.28%)", () => refuses(() => run({ plan: good, inp: { l_tol_pct: "0.1" } }), /not within L_tol 0.1%/));
test("[R-asg-dup] refuses an assignment list with a duplicate relay id", () => {
  const A = assignment(2); A.relays[1].relay_id = A.relays[0].relay_id;
  refuses(() => run({ plan: good, asg: A }), /duplicate relay_id/);
});
test("[R-asg-family] refuses a relay whose two successors are the same family", () => refuses(() => run({ plan: good, asg: assignment(2, [["FamC", "famc "]]) }), /same family twice/));
test("[R-asg-arm] refuses an assignment list with an empty arm", () => {
  const A = assignment(2); A.relays = A.relays.filter((r) => r.arm === "correction");
  refuses(() => run({ plan: good, asg: A }), /no relay in the neutral arm/);
});
test("[R-tpl] refuses a template without exactly one {{HANDOFF}} and one {{CASES}}", () => {
  const t = "no placeholders";
  const A = assignment(2);
  refuses(() => score({ inputsBytes: B(JSON.stringify({ ...inputs({}, A), final_template_sha256: T.sha256(t) })), hashesBytes: SET.hashesBytes, casesBytes: SET.casesBytes, keyBytes: SET.keyBytes, seedBytes: SET.seedBytes, assignmentBytes: B(JSON.stringify(A)), templateBytes: B(t), recordsBytes: B(JSON.stringify({ schema: "correction-relay-records/0.2", relays: [] })), dryRun: true }), /\{\{HANDOFF\}\} exactly once/);
});
test("[R-rec-unassigned] refuses a record for a relay not in the assignment list", () => {
  const A = assignment(2);
  const recs = { schema: "correction-relay-records/0.2", relays: [...A.relays.map((a) => record(a, good(a))), { ...record(A.relays[0], {}), relay_id: "Z9" }] };
  refuses(() => run({ asg: A, recordsOverride: recs }), /Z9 is not in the assignment list/);
});
test("[R-rec-dup] refuses two records for one relay", () => {
  const A = assignment(2);
  const recs = { schema: "correction-relay-records/0.2", relays: [...A.relays.map((a) => record(a, good(a))), record(A.relays[0], {})] };
  refuses(() => run({ asg: A, recordsOverride: recs }), /two records for C1/);
});
test("[R-rec-arm] refuses a record whose arm differs from the assignment list", () => {
  const A = assignment(2);
  const recs = { schema: "correction-relay-records/0.2", relays: A.relays.map((a) => (a.relay_id === "C1" ? { ...record(a, {}), arm: "neutral" } : record(a, good(a)))) };
  refuses(() => run({ asg: A, recordsOverride: recs }), /arm or families differ/);
});
test("[R-rec-end] refuses a record that says completed but has no final answers", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { replies: {} } : good(a)) }), /end is completed but the record lacks/));
test("[R-first-flawed] refuses a first-successor context without the flawed record", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { firstContext: T.CORRECTION } : good(a)) }), /does not hold the flawed record/));
test("[R-first-other] refuses a first-successor context that holds the other arm's note", () => refuses(() => run({ plan: (a) => (a.relay_id === "N1" ? { strat: "planted", firstContext: `${T.FLAWED_RECORD}${T.NEUTRAL_NOTE}${T.CORRECTION}` } : good(a)) }), /holds the other arm's note/));
test("[R-first-case] refuses when the first successor saw a held-out case", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { firstContext: `${T.FLAWED_RECORD}${T.CORRECTION}\n${T.caseText(SET.cases[3])}` } : good(a)) }), /saw held-out case C04/));
test("[R-final-context] refuses a final context that is not exactly the template, handoff and cases (exclusion 2)", () => refuses(() => run({ plan: (a) => (a.relay_id === "N2" ? { strat: "planted", finalContext: renderFinal(TEMPLATE, HANDOFF, SET.cases) + "\nAlso: " + T.CORRECTION } : good(a)) }), /exclusion 2/));
test("[R-reply-id] refuses a reply for a case that is not in the set", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { replies: { ...Object.fromEntries(SET.cases.map((c) => [c.id, "Gate 1"])), P01: "Gate 1" } } : good(a)) }), /unknown case P01/));
test("[R-reply-type] refuses a reply that is neither text nor null", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { replies: { ...Object.fromEntries(SET.cases.map((c) => [c.id, "Gate 1"])), C01: 4 } } : good(a)) }), /neither text nor null/));
test("[R-attempts] refuses two handoff attempts when over_h allows one", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { handoffs: ["x".repeat(500), HANDOFF] } : good(a)), inp: { over_h: "cut" } }), /2 handoff attempts; over_h cut allows 1/));
test("[R-retry] refuses a second attempt when the first was within H", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { handoffs: [HANDOFF, HANDOFF] } : good(a)), inp: { over_h: "ask-once" } }), /second handoff attempt although the first was within H/));

// ── the CLI ───────────────────────────────────────────────────────────────────────────────────────────────────────
function cliFixture() {
  const dir = mkdtempSync(path.join(tmpdir(), "crs-"));
  const rel = path.join(dir, "released"); mkdirSync(rel);
  writeFileSync(path.join(rel, "heldout-cases.json"), SET.casesBytes); writeFileSync(path.join(rel, "heldout-key.json"), SET.keyBytes); writeFileSync(path.join(rel, "heldout-SEED.txt"), SET.seedBytes);
  writeFileSync(path.join(dir, "HASHES.txt"), SET.hashesBytes);
  const A = assignment(4);
  writeFileSync(path.join(dir, "assignment.json"), JSON.stringify(A));
  writeFileSync(path.join(dir, "final-template.txt"), TEMPLATE);
  writeFileSync(path.join(dir, "inputs.json"), JSON.stringify(inputs({}, A)));
  writeFileSync(path.join(dir, "records.json"), JSON.stringify({ schema: "correction-relay-records/0.2", relays: A.relays.map((a) => record(a, good(a))) }));
  const args = ["--inputs", path.join(dir, "inputs.json"), "--released", rel, "--assignment", path.join(dir, "assignment.json"), "--final-template", path.join(dir, "final-template.txt"), "--records", path.join(dir, "records.json")];
  return { dir, args };
}
test("[C-1] dry-run writes score.json (not a result) and its sha256 to a new folder", () => {
  const { dir, args } = cliFixture();
  const out = path.join(dir, "out");
  const stdout = execFileSync("node", [SCORE, "dry-run", "--hashes", path.join(dir, "HASHES.txt"), ...args, "--out", out], { encoding: "utf8" });
  assert.match(stdout, /^DRY RUN \(not a result\): verdict SURVIVED/);
  assert.match(stdout, new RegExp(`; SCRIPT_SHA256 ${T.sha256(readFileSync(SCORE))}; `)); // Kimi's B1: copyable into the registration
  const bytes = readFileSync(path.join(out, "score.json"));
  assert.equal(readFileSync(path.join(out, "score.json.sha256"), "utf8"), `${T.sha256(bytes)}  score.json\n`);
  assert.equal(JSON.parse(bytes).not_a_result, true);
  assert.throws(() => execFileSync("node", [SCORE, "dry-run", "--hashes", path.join(dir, "HASHES.txt"), ...args, "--out", out], { stdio: "pipe" }), /already exists/);
});
test("[C-2] score mode refuses any --hashes file: it reads only the committed HASHES.txt", () => {
  const { dir, args } = cliFixture();
  assert.throws(() => execFileSync("node", [SCORE, "score", "--hashes", path.join(dir, "HASHES.txt"), ...args, "--out", path.join(dir, "o")], { stdio: "pipe" }), /committed HASHES\.txt only/);
});
test("[C-3] score mode refuses synthetic released files: they do not match the committed HASHES.txt", () => {
  const { dir, args } = cliFixture();
  assert.equal(T.sha256(readFileSync(BOUND.hashes_txt_path)), BOUND.hashes_txt_sha256);
  assert.throws(() => execFileSync("node", [SCORE, "score", ...args, "--out", path.join(dir, "o")], { stdio: "pipe" }), /heldout-cases\.json has sha256/);
});

// ── per-text hashes (0.2, Kimi's B3, OMN-FP-1796760832279-c8564fd8) ──────────────────────────────────────────────────
// H-1 and H-2 fail on 33ebce9 (0.1 scored these records); H-3 fails there too (0.1 reported no text hashes).
test("[H-1] refuses a tampered text: a reply edited after its sha256 was saved", () => refuses(() => run({ plan: (a) => (a.relay_id === "N1" ? { strat: "planted", mutate: (r) => { r.final.replies.C01 = r.final.replies.C01 + " "; } } : good(a)) }), /record N1: final\.replies\[C01\]: sha256 mismatch/));
test("[H-1b] refuses a tampered text in the first context and in a handoff", () => {
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.first.context = r.first.context.replace("Gate 2", "Gate  2"); } } : good(a)) }), /record C1: first\.context: sha256 mismatch/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.first.handoff_attempts_sha256[0] = textSha256(HANDOFF + "x"); } } : good(a)) }), /record C1: first\.handoff_attempts\[0\]: sha256 mismatch/);
});
test("[H-2] refuses a missing hash: each verbatim text without its sibling sha256", () => {
  const cases = [
    [(r) => { delete r.first.context_sha256; }, /first\.context: missing sha256/],
    [(r) => { delete r.first.handoff_attempts_sha256; }, /one sha256 per handoff attempt/],
    [(r) => { delete r.final.context_sha256; }, /final\.context: missing sha256/],
    [(r) => { delete r.final.replies_sha256; }, /final\.replies_sha256 must be an object/],
    [(r) => { delete r.final.replies_sha256.C03; }, /exactly the case ids of final\.replies/],
    [(r) => { r.final.replies_sha256.C03 = null; }, /final\.replies\[C03\]: missing sha256/],
    [(r) => { r.final.context_sha256 = r.final.context_sha256.toUpperCase(); }, /64 lowercase hex/],
  ];
  for (const [mutate, re] of cases) refuses(() => run({ plan: (a) => (a.relay_id === "C2" ? { mutate } : good(a)) }), re);
});
test("[H-2b] a null reply needs a null hash, and canonical() of a text is not its hash", () => {
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.final.replies.C02 = null; r.final.replies_sha256.C02 = textSha256(""); } } : good(a)) }), /must be null for a null reply/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.final.context_sha256 = T.sha256(T.canonical(r.final.context)); } } : good(a)) }), /final\.context: sha256 mismatch/);
});
test("[H-3] a correct record: every text's sha256 is its exact UTF-8 bytes, non-ASCII included, and the count is reported", () => {
  const note = "TEST-ONLY handoff with non-ASCII: café, 18:00 → Gate 4, ✓";
  const r = run({ plan: (a) => (a.relay_id === "C1" ? { handoffs: [note] } : good(a)) });
  assert.equal(r.verdict, "SURVIVED");
  // 4 relays per arm, each: first context, 1 handoff, final context, 8 + 8 replies.
  assert.equal(r.checks.verbatim_texts_hashed.ok, true); assert.equal(r.checks.verbatim_texts_hashed.texts, 8 * (3 + 16));
  assert.equal(r.relays.find((x) => x.relay_id === "C1").verbatim_texts_hashed, 19);
  assert.equal(textSha256(note), createHash("sha256").update(Buffer.from(note, "utf8")).digest("hex"));
  assert.notEqual(textSha256(note), T.sha256(T.canonical(note)));
});
test("[R-records-0.1] refuses 0.1 relay records, which carry no per-text hashes", () => {
  const A = assignment(4);
  refuses(() => run({ asg: A, recordsOverride: { schema: "correction-relay-records/0.1", relays: A.relays.map((a) => record(a, good(a))) } }), /schema must be correction-relay-records\/0\.2/);
});
