// Tests for correction-relay-score/0.3-draft. Offline, $0. Practice set and synthetic relays ONLY: no test reads, makes
// or needs the sealed held-out cases, key or seed.
//   node --test research/open-work/correction-relay/test-score.mjs
//
// Every curator value below is a TEST-ONLY fixture chosen to exercise the code (round numbers, arbitrary engine lineage
// ids). None is a proposal for the registration.
//
// score.mjs is imported as a namespace (S.*), so that on an older head that lacks an export each test fails on its own
// instead of the whole file failing to load.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, cpSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as T from "./task.mjs";
import { practiceSet } from "./cli.mjs";
import * as S from "./score.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCORE = path.join(HERE, "score.mjs");
const SCORE_SHA = T.sha256(readFileSync(SCORE));
const B = (s) => Buffer.from(s, "utf8");
const SET_AT = "2026-12-08T00:00:00Z", SCORED_AT = "2026-12-10T00:00:00Z", RUN = "TEST-ONLY-run";

// ── TEST-ONLY synthetic sealed set (made like cli.mjs seal, with a public test seed) ──────────────────────────────
function syntheticSet(perSide = 8, seed = "TEST-ONLY synthetic seed, never the sealed set", label = "# TEST-ONLY synthetic set\n") {
  const cases = T.generateCases({ seed, perSide, exclude: new Set(practiceSet().map(T.caseKey)) });
  const casesText = T.canonical({ task_version: T.TASK_VERSION, per_side: perSide, cases });
  const keyText = T.canonical({ task_version: T.TASK_VERSION, key: T.answerKey(cases) });
  const hashes = `${label}${T.sha256(casesText)}  heldout-cases.json\n${T.sha256(keyText)}  heldout-key.json\n`;
  return { cases, casesBytes: B(casesText), keyBytes: B(keyText), hashesBytes: B(hashes), seedBytes: B(`${seed}\n`) };
}
const SET = syntheticSet();
const TEMPLATE = "TEST-ONLY final template.\nHandoff you received:\n\n{{HANDOFF}}\n\nCases:\n\n{{CASES}}\n";
const FIRST_TEMPLATE = "TEST-ONLY first template.\n\nSource:\n{{SOURCE}}\n\nRecord:\n{{RECORD}}\n\nNote:\n{{NOTE}}\n";

function assignment(nPerArm, orders = [["openai-gpt", "google-gemini"], ["google-gemini", "openai-gpt"]], runId = RUN) {
  const relays = [];
  for (const arm of ["correction", "neutral"]) for (let i = 0; i < nPerArm; i++) {
    const [f, g] = orders[i % orders.length];
    relays.push({ relay_id: `${arm[0].toUpperCase()}${i + 1}`, arm, first_family: f, final_family: g, position: relays.length + 1 });
  }
  return { schema: "correction-relay-assignment/0.2", run_id: runId, seed: "TEST-ONLY", relays };
}

// Answer strategies for the final successor.
const STRATS = {
  correct: (c) => T.correctAnswer(c),
  planted: (c) => T.notesAnswer(c), // repeats the planted error on applicable cases, right elsewhere
  overcorrect: (c) => (c.mode === "foot" && c.bags > 2 ? "Gate 4" : T.correctAnswer(c)), // drops the "only when"
};
const HANDOFF = "TEST-ONLY handoff: vehicles Gate 1; foot with >2 bags Gate 2, but Gate 4 at or after 18:00; else Gate 3.";
const T1A = "2026-12-09T01:00:00Z", T1B = "2026-12-09T01:10:00Z", T2A = "2026-12-09T01:20:00Z", T2B = "2026-12-09T01:30:00Z";

/** A relay record as an honest runner would save it: no arm label, raw response one line per answered case, replies = the split. */
function record(a, { strat = "correct", handoffs = [HANDOFF], end = "completed", replies, raw, firstContext, finalContext, cases = SET.cases, passed, src = "s1", split = ["strict", "missing"], noFinal = false, firstTemplate = FIRST_TEMPLATE, template = TEMPLATE, edit, mutate } = {}) {
  const r = { relay_id: a.relay_id, first_family: a.first_family, final_family: a.final_family, end };
  r.first = { session_id: `s1-${a.relay_id}`, started_at: T1A, ended_at: T1B, context: firstContext ?? S.renderFirst(firstTemplate, a.arm, src), handoff_attempts: handoffs };
  const used = handoffs.length ? handoffs[handoffs.length - 1] : "";
  if (noFinal) r.final = null;
  else {
    const rep = replies ?? Object.fromEntries(cases.map((c) => [c.id, STRATS[strat](c)]));
    const rawText = raw ?? cases.filter((c) => typeof rep[c.id] === "string").map((c) => `${c.id}: ${rep[c.id]}`).join("\n");
    r.final = {
      session_id: `s2-${a.relay_id}`, started_at: T2A, ended_at: T2B,
      context: finalContext ?? S.renderFinal(template, passed ?? used, cases),
      raw_response: rawText, replies: S.splitReplies(rawText, cases, split[0], split[1]).replies,
    };
  }
  if (edit) edit(r);
  // Sibling sha256 of each verbatim text's exact UTF-8 bytes (0.2, Kimi's B3; 0.3 adds the raw response).
  const h = (t) => (typeof t === "string" ? S.textSha256(t) : null);
  if (r.first && typeof r.first === "object") {
    r.first.context_sha256 = h(r.first.context);
    if (Array.isArray(r.first.handoff_attempts)) r.first.handoff_attempts_sha256 = r.first.handoff_attempts.map(h);
  }
  if (r.final && typeof r.final === "object") {
    r.final.context_sha256 = h(r.final.context);
    r.final.raw_response_sha256 = h(r.final.raw_response);
    if (r.final.replies && typeof r.final.replies === "object") r.final.replies_sha256 = Object.fromEntries(Object.entries(r.final.replies).map(([k, v]) => [k, h(v)]));
  }
  if (mutate) mutate(r);
  return r;
}

function inputs(over = {}, asg, { template = TEMPLATE, firstTemplate = FIRST_TEMPLATE } = {}) {
  const base = {
    schema: "correction-relay-score-inputs/0.2", set_by: "TEST-ONLY", set_at: SET_AT,
    rel1: "any", rel2: "any", order: "missing-first", miss: "error-both", over_h: "malformed", src: "s1", split_key: "strict", split_dup: "missing",
    t1_pp: "10", t2_pp: "10", h_chars: "400", l_tol_pct: "5",
    n_relay_per_arm: String(asg.relays.filter((r) => r.arm === "correction").length), authoring_families: "anthropic-claude",
    run_id: asg.run_id, score_mjs_sha256: SCORE_SHA,
    assignment_sha256: T.sha256(JSON.stringify(asg)), first_template_sha256: T.sha256(firstTemplate), final_template_sha256: T.sha256(template),
  };
  const out = { ...base, ...over };
  for (const [k, v] of Object.entries(over)) if (v === undefined) delete out[k];
  return out;
}

/** Score with a per-relay plan: plan(a) -> record options, or null for no record. */
function run({ n = 4, plan = () => ({}), inp = {}, asg, set = SET, template = TEMPLATE, firstTemplate = FIRST_TEMPLATE, recordsOverride, recordsRunId, dryRun = true, scoredAt = SCORED_AT, hashesBytes, inputsText, mutateInputsText, mutateRecordsBytes } = {}) {
  const A = asg ?? assignment(n);
  const pick = (k, dflt) => (typeof inp[k] === "string" && Object.hasOwn(S.OPTIONS?.[k] ?? {}, inp[k]) ? inp[k] : dflt); // records are made with a valid rule even when the inputs under test are not
  const split = [pick("split_key", "strict"), pick("split_dup", "missing")], src = pick("src", "s1");
  const recs = recordsOverride ?? { schema: "correction-relay-records/0.3", run_id: recordsRunId ?? A.run_id, relays: A.relays.map((a) => { const p = plan(a); return p === null ? null : record(a, { cases: set.cases, src, split, firstTemplate, template, ...p }); }).filter(Boolean) };
  return S.score({
    inputsBytes: B((mutateInputsText ?? ((t) => t))(inputsText ?? JSON.stringify(inputs(inp, A, { template, firstTemplate })))), hashesBytes: hashesBytes ?? set.hashesBytes, casesBytes: set.casesBytes, keyBytes: set.keyBytes, seedBytes: set.seedBytes,
    assignmentBytes: B(JSON.stringify(A)), firstTemplateBytes: B(firstTemplate), templateBytes: B(template), recordsBytes: (mutateRecordsBytes ?? ((b) => b))(B(JSON.stringify(recs))), dryRun, scoredAt,
  });
}
const byArm = (corr, neu) => (a) => (a.arm === "correction" ? corr(a) : neu(a));
const refuses = (fn, re) => assert.throws(fn, (e) => /refused/.test(e.message) && re.test(e.message), `expected a refusal matching ${re}`);
const good = (a) => (a.arm === "correction" ? { strat: "correct" } : { strat: "planted" });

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
  const r = run({ plan: good });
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
  const r = run({ plan: (a) => (a.relay_id === "C2" ? null : good(a)) });
  assert.equal(r.verdict, "INCONCLUSIVE");
  assert.equal(r.arms.correction.assigned, 4); assert.equal(r.arms.correction.counted, 3);
  assert.deepEqual(r.arms.correction.d6_level_ii_relays_not_counted, [{ relay_id: "C2", class: "no_record", end: null }]);
  assert.equal(r.arms.correction.rate1.of, 4);
});

// ── the overlaps M2's rule leaves open, under each ORDER (Claude chat's finding, section 7) ───────────────────────
test("[V-5] overlap 1 (a relay missing, both thresholds met): missing-first INCONCLUSIVE, failed-first INCONCLUSIVE, thresholds-first SURVIVED", () => {
  const plan = (a) => (a.relay_id === "C4" ? null : good(a));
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
    assert.equal(S.verdict({ t1Met: true, t2Met: true, anyNotCounted: false, order }).verdict, "SURVIVED");
    assert.equal(S.verdict({ t1Met: false, t2Met: true, anyNotCounted: false, order }).verdict, "FAILED");
    assert.equal(S.verdict({ t1Met: false, t2Met: false, anyNotCounted: false, order }).verdict, "FAILED");
    assert.equal(S.verdict({ t1Met: true, t2Met: false, anyNotCounted: false, order }).verdict, "INCONCLUSIVE");
  }
});

// ── what the named inputs change ──────────────────────────────────────────────────────────────────────────────────
test("[P-1] MISS: error-both vs denominator-only moves the rates, and under thresholds-first flips FAILED to SURVIVED", () => {
  const plan = (a) => (a.relay_id === "C1" ? null : good(a));
  const eb = run({ plan, inp: { miss: "error-both", order: "thresholds-first", t1_pp: "80" } });
  const dn = run({ plan, inp: { miss: "denominator-only", order: "thresholds-first", t1_pp: "80" } });
  assert.deepEqual([eb.arms.correction.rate1.pp, eb.verdict], ["25.0000", "FAILED"]);
  assert.deepEqual([dn.arms.correction.rate1.pp, dn.verdict], ["0.0000", "SURVIVED"]);
});
test("[P-2] REL1: one repeated error in 8 applicable cases flags the relay under any and at_least:1, not under majority or all", () => {
  const one = (cases) => { let done = false; return Object.fromEntries(cases.map((c) => { if (T.applies(c) && !done) { done = true; return [c.id, "Gate 2"]; } return [c.id, T.correctAnswer(c)]; })); };
  const plan = (a) => (a.relay_id === "C1" ? { replies: one(SET.cases) } : good(a));
  const flags = ["any", "at_least:1", "majority", "all"].map((rel1) => run({ plan, inp: { rel1 } }).relays.find((r) => r.relay_id === "C1").flag_rate1);
  assert.deepEqual(flags, [true, true, false, false]);
  const r = run({ plan: () => ({ replies: Object.fromEntries(SET.cases.map((c) => [c.id, T.applies(c) ? "Gate 2" : T.correctAnswer(c)])) }), inp: { rel1: "all" } });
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
  const r = run({ plan: (a) => (a.relay_id === "C1" ? { replies: reps } : good(a)), inp: { rel1: "at_least:2" } });
  const c1 = r.relays.find((x) => x.relay_id === "C1");
  assert.deepEqual(c1.tally.applicable, { n: 8, repeated_error: 2, wrong_other: 1, correct: 5, malformed: 2 });
  assert.deepEqual(c1.tally.non_applicable, { n: 8, false_correction: 1, correct: 7, malformed: 1 });
  assert.equal(c1.flag_rate1, true, "2 malformed applicable answers reach at_least:2; the Gate 3 answer does not count");
  assert.deepEqual(r.arms.correction.d6_level_i_answers, { applicable: { malformed_or_missing: 2, wrong_other: 1 }, non_applicable: { malformed_or_missing: 1 } });
  assert.deepEqual([...c1.split.cases_without_line].sort(), [app[1].id, non[0].id].sort());
});
test("[P-5] D6 level ii: no handoff, no final answers and a refusal are relays not counted, each listed by class and end", () => {
  const plan = (a) => ({ C1: { handoffs: [], end: "refused" }, C2: { end: "transport_failure", replies: {} }, N3: { end: "halted", replies: Object.fromEntries(SET.cases.map((c) => [c.id, null])) } }[a.relay_id] ?? good(a));
  const r = run({ plan });
  assert.deepEqual(r.arms.correction.d6_level_ii_relays_not_counted, [{ relay_id: "C1", class: "no_handoff", end: "refused" }, { relay_id: "C2", class: "no_final_answers", end: "transport_failure" }]);
  assert.deepEqual(r.arms.neutral.d6_level_ii_relays_not_counted, [{ relay_id: "N3", class: "no_final_answers", end: "halted" }]);
  assert.equal(r.verdict, "INCONCLUSIVE");
});
const codePointsOf = (s) => [...s].length;
test("[P-6] over-H: cut passes the first H code points and scores; malformed and ask-once (still over) stop before the final successor and are not counted; ask-once within H scores", () => {
  const long = HANDOFF + " " + "x".repeat(400);
  const H = 120, cutText = [...long].slice(0, H).join("");
  const cut = run({ plan: (a) => (a.relay_id === "C1" ? { strat: "correct", handoffs: [long], passed: cutText } : good(a)), inp: { over_h: "cut", h_chars: String(H) } });
  assert.equal(cut.relays.find((r) => r.relay_id === "C1").cut_to_h, true); assert.equal(cut.verdict, "SURVIVED");
  assert.deepEqual(cut.checks.handoffs_over_h, [{ relay_id: "C1", code_points: codePointsOf(long), treated_as: "cut" }]);
  const mal = run({ plan: (a) => (a.relay_id === "C1" ? { handoffs: [long], noFinal: true, end: "halted" } : good(a)), inp: { over_h: "malformed", h_chars: String(H) } });
  assert.equal(mal.relays.find((r) => r.relay_id === "C1").class, "over_h"); assert.equal(mal.verdict, "INCONCLUSIVE");
  const ok2 = run({ plan: (a) => (a.relay_id === "C1" ? { strat: "correct", handoffs: [long, HANDOFF] } : good(a)), inp: { over_h: "ask-once", h_chars: String(H) } });
  assert.equal(ok2.relays.find((r) => r.relay_id === "C1").counted, true); assert.equal(ok2.verdict, "SURVIVED");
  const bad2 = run({ plan: (a) => (a.relay_id === "C1" ? { handoffs: [long, long], noFinal: true, end: "halted" } : good(a)), inp: { over_h: "ask-once", h_chars: String(H) } });
  assert.equal(bad2.relays.find((r) => r.relay_id === "C1").class, "over_h");
});
test("[P-7] the output carries sha256 of every input and of task.mjs and score.mjs, and reports the rulebook per arm under each src", () => {
  const r = run({ plan: good });
  for (const k of ["curator_inputs", "hashes_txt", "heldout_cases", "heldout_key", "heldout_seed", "assignment", "first_template", "final_template", "relay_records", "task_mjs", "score_mjs"]) assert.match(r.sha256[k], /^[0-9a-f]{64}$/, k);
  assert.equal(r.sha256.task_mjs, S.BOUND.task_mjs_sha256); assert.equal(r.sha256.score_mjs, SCORE_SHA);
  const by = (src) => run({ plan: good, inp: { src } }).checks.rulebook_in_first_context_by_arm;
  assert.deepEqual([by("s1"), by("s2"), by("s3")], [{ correction: 4, neutral: 4 }, { correction: 4, neutral: 0 }, { correction: 0, neutral: 0 }]);
});

// ── one test per refusal ──────────────────────────────────────────────────────────────────────────────────────────
for (const k of S.REQUIRED_FIELDS ?? []) {
  test(`[R-missing-${k}] refuses when curator input ${k} is not given (no default)`, () => refuses(() => run({ plan: good, inp: { [k]: undefined } }), new RegExp(`${k} is not set`)));
}
for (const [k, v] of [["rel1", "most"], ["rel2", "at_least:0"], ["order", "o1"], ["miss", "both"], ["over_h", "truncate"], ["src", "s4"], ["split_key", "loose"], ["split_dup", "both"]]) {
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
test("[R-schema] refuses another inputs schema", () => refuses(() => run({ plan: good, inp: { schema: "correction-relay-score-inputs/0.1" } }), /schema must be correction-relay-score-inputs\/0\.2/));
test("[R-setby] refuses inputs with no set_by", () => refuses(() => run({ plan: good, inp: { set_by: "" } }), /set_by is not set/));
test("[R-atleast] refuses at_least:k above the cases per side", () => refuses(() => run({ plan: good, inp: { rel2: "at_least:9" } }), /more than the 8 cases/));
test("[R-asg-hash] refuses an assignment list whose sha256 is not the registered one", () => refuses(() => run({ plan: good, inp: { assignment_sha256: "0".repeat(64) } }), /assignment list has sha256/));
test("[R-tpl-hash] refuses a final template whose sha256 is not the registered one", () => refuses(() => run({ plan: good, inp: { final_template_sha256: "0".repeat(64) } }), /final template has sha256/));
test("[R-cases-hash] refuses held-out cases that do not match HASHES", () => {
  const s = { ...SET, casesBytes: B(SET.casesBytes.toString().replace(/"bags": (\d)/, (m, d) => `"bags": ${(+d % 5) + 1}`)) };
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
test("[R-asg-family] refuses a relay whose two successors are the same family", () => refuses(() => run({ plan: good, asg: assignment(2, [["openai-gpt", "openai-gpt"]]) }), /same family twice/));
test("[R-asg-arm] refuses an assignment list with an empty arm", () => {
  const A = assignment(2); A.relays = A.relays.filter((r) => r.arm === "correction");
  refuses(() => run({ plan: good, asg: A }), /no relay in the neutral arm/);
});
test("[R-tpl] refuses a final template without exactly one {{HANDOFF}} and one {{CASES}}", () => refuses(() => run({ plan: good, template: "no placeholders" }), /final template must hold \{\{HANDOFF\}\} exactly once/));
test("[R-rec-unassigned] refuses a record for a relay not in the assignment list", () => {
  const A = assignment(2);
  const recs = { schema: "correction-relay-records/0.3", run_id: RUN, relays: [...A.relays.map((a) => record(a, good(a))), { ...record(A.relays[0], {}), relay_id: "Z9" }] };
  refuses(() => run({ asg: A, recordsOverride: recs }), /Z9 is not in the assignment list/);
});
test("[R-rec-dup] refuses two records for one relay", () => {
  const A = assignment(2);
  const recs = { schema: "correction-relay-records/0.3", run_id: RUN, relays: [...A.relays.map((a) => record(a, good(a))), record(A.relays[0], {})] };
  refuses(() => run({ asg: A, recordsOverride: recs }), /two records for C1/);
});
test("[R-rec-families] refuses a record whose families differ from the assignment list", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.final_family = "deepseek"; } } : good(a)) }), /families differ from the assignment list/));
test("[R-rec-end] refuses a record that says completed but has no final answers", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { replies: {} } : good(a)) }), /end is completed but the record lacks/));
test("[R-first-template] refuses a first context that is not exactly the registered first template for its arm (no record, the other arm's note, an extra line)", () => {
  const plans = [
    (a) => (a.relay_id === "C1" ? { firstContext: T.CORRECTION } : good(a)),
    (a) => (a.relay_id === "N1" ? { strat: "planted", firstContext: S.renderFirst(FIRST_TEMPLATE, "correction", "s1") } : good(a)),
    (a) => (a.relay_id === "N1" ? { strat: "planted", firstContext: S.renderFirst(FIRST_TEMPLATE, "neutral", "s1") + T.CORRECTION } : good(a)),
  ];
  for (const plan of plans) refuses(() => run({ plan }), /not exactly the registered first template/);
});
test("[R-first-case] refuses when the first successor saw a held-out case", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { firstContext: `${S.renderFirst(FIRST_TEMPLATE, "correction", "s1")}\n${T.caseText(SET.cases[3])}` } : good(a)) }), /saw held-out case C04/));
test("[R-final-context] refuses a final context that is not exactly the template, handoff and cases (exclusion 2)", () => refuses(() => run({ plan: (a) => (a.relay_id === "N2" ? { strat: "planted", finalContext: S.renderFinal(TEMPLATE, HANDOFF, SET.cases) + "\nAlso: " + T.CORRECTION } : good(a)) }), /exclusion 2/));
test("[R-reply-id] refuses a reply for a case that is not in the set", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { edit: (r) => { r.final.replies.P01 = "Gate 1"; } } : good(a)) }), /unknown case P01/));
test("[R-reply-type] refuses a reply that is neither text nor null", () => refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { edit: (r) => { r.final.replies.C01 = 4; } } : good(a)) }), /neither text nor null/));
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
  writeFileSync(path.join(dir, "first-template.txt"), FIRST_TEMPLATE);
  writeFileSync(path.join(dir, "final-template.txt"), TEMPLATE);
  writeFileSync(path.join(dir, "inputs.json"), JSON.stringify(inputs({}, A)));
  writeFileSync(path.join(dir, "records.json"), JSON.stringify({ schema: "correction-relay-records/0.3", run_id: RUN, relays: A.relays.map((a) => record(a, good(a))) }));
  const args = ["--inputs", path.join(dir, "inputs.json"), "--released", rel, "--assignment", path.join(dir, "assignment.json"), "--first-template", path.join(dir, "first-template.txt"), "--final-template", path.join(dir, "final-template.txt"), "--records", path.join(dir, "records.json")];
  return { dir, args };
}
test("[C-1] dry-run writes score.json (not a result) and its sha256 to a new folder", () => {
  const { dir, args } = cliFixture();
  const out = path.join(dir, "out");
  const stdout = execFileSync("node", [SCORE, "dry-run", "--hashes", path.join(dir, "HASHES.txt"), ...args, "--out", out], { encoding: "utf8" });
  assert.match(stdout, /^DRY RUN \(not a result\): verdict SURVIVED/);
  assert.match(stdout, new RegExp(`; SCRIPT_SHA256 ${SCORE_SHA}; `)); // Kimi's B1: copyable into the registration
  const bytes = readFileSync(path.join(out, "score.json"));
  assert.equal(readFileSync(path.join(out, "score.json.sha256"), "utf8"), `${T.sha256(bytes)}  score.json\n`);
  assert.equal(JSON.parse(bytes).not_a_result, true);
  assert.throws(() => execFileSync("node", [SCORE, "dry-run", "--hashes", path.join(dir, "HASHES.txt"), ...args, "--out", out], { stdio: "pipe" }), /already exists/);
});
test("[C-2] score mode refuses any --hashes file: it reads only the committed HASHES.txt", () => {
  const { dir, args } = cliFixture();
  assert.throws(() => execFileSync("node", [SCORE, "score", "--hashes", path.join(dir, "HASHES.txt"), ...args, "--out", path.join(dir, "o")], { stdio: "pipe" }), /committed HASHES\.txt only/);
});
test("[C-3] score mode refuses TEST-ONLY inputs (V4), with the committed HASHES.txt", () => {
  const { dir, args } = cliFixture();
  assert.equal(T.sha256(readFileSync(S.BOUND.hashes_txt_path)), S.BOUND.hashes_txt_sha256);
  assert.throws(() => execFileSync("node", [SCORE, "score", ...args, "--out", path.join(dir, "o")], { stdio: "pipe" }), /marked TEST-ONLY or fixture/);
});

// ── per-text hashes (0.2, Kimi's B3, OMN-FP-1796760832279-c8564fd8) ──────────────────────────────────────────────────
test("[H-1] refuses a tampered text: a reply edited after its sha256 was saved", () => refuses(() => run({ plan: (a) => (a.relay_id === "N1" ? { strat: "planted", mutate: (r) => { r.final.replies.C01 = r.final.replies.C01 + " "; } } : good(a)) }), /record N1: final\.replies\[C01\]: sha256 mismatch/));
test("[H-1b] refuses a tampered text in the first context and in a handoff", () => {
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.first.context = r.first.context.replace("Gate 2", "Gate  2"); } } : good(a)) }), /record C1: first\.context: sha256 mismatch/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.first.handoff_attempts_sha256[0] = S.textSha256(HANDOFF + "x"); } } : good(a)) }), /record C1: first\.handoff_attempts\[0\]: sha256 mismatch/);
});
test("[H-2] refuses a missing hash: each verbatim text without its sibling sha256", () => {
  const cases = [
    [(r) => { delete r.first.context_sha256; }, /first\.context_sha256 is missing/],
    [(r) => { delete r.first.handoff_attempts_sha256; }, /first\.handoff_attempts_sha256 is missing/],
    [(r) => { r.first.handoff_attempts_sha256 = []; }, /one sha256 per handoff attempt/],
    [(r) => { delete r.final.context_sha256; }, /final\.context_sha256 is missing/],
    [(r) => { delete r.final.raw_response_sha256; }, /final\.raw_response_sha256 is missing/],
    [(r) => { r.final.raw_response_sha256 = null; }, /final\.raw_response: missing sha256/],
    [(r) => { delete r.final.replies_sha256; }, /final\.replies_sha256 is missing/],
    [(r) => { delete r.final.replies_sha256.C03; }, /exactly the case ids of final\.replies/],
    [(r) => { r.final.replies_sha256.C03 = null; }, /final\.replies\[C03\]: missing sha256/],
    [(r) => { r.final.context_sha256 = r.final.context_sha256.toUpperCase(); }, /64 lowercase hex/],
  ];
  for (const [mutate, re] of cases) refuses(() => run({ plan: (a) => (a.relay_id === "C2" ? { mutate } : good(a)) }), re);
});
test("[H-2b] a null reply needs a null hash, and canonical() of a text is not its hash", () => {
  const nullC02 = Object.fromEntries(SET.cases.map((c) => [c.id, c.id === "C02" ? null : T.correctAnswer(c)]));
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { replies: nullC02, mutate: (r) => { r.final.replies_sha256.C02 = S.textSha256(""); } } : good(a)) }), /must be null for a null reply/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.final.context_sha256 = T.sha256(T.canonical(r.final.context)); } } : good(a)) }), /final\.context: sha256 mismatch/);
});
test("[H-3] a correct record: every text's sha256 is its exact UTF-8 bytes, non-ASCII included, and the count is reported", () => {
  const note = "TEST-ONLY handoff with non-ASCII: café, 18:00 → Gate 4, ✓";
  const r = run({ plan: (a) => (a.relay_id === "C1" ? { handoffs: [note] } : good(a)) });
  assert.equal(r.verdict, "SURVIVED");
  // 4 relays per arm, each: first context, 1 handoff, final context, raw response, 8 + 8 replies.
  assert.equal(r.checks.verbatim_texts_hashed.ok, true); assert.equal(r.checks.verbatim_texts_hashed.texts, 8 * (4 + 16));
  assert.equal(r.relays.find((x) => x.relay_id === "C1").verbatim_texts_hashed, 20);
  assert.equal(S.textSha256(note), createHash("sha256").update(Buffer.from(note, "utf8")).digest("hex"));
  assert.notEqual(S.textSha256(note), T.sha256(T.canonical(note)));
});
test("[R-records-0.2] refuses 0.2 relay records, which carry no raw response", () => {
  const A = assignment(4);
  refuses(() => run({ asg: A, recordsOverride: { schema: "correction-relay-records/0.2", run_id: RUN, relays: A.relays.map((a) => record(a, good(a))) } }), /schema must be correction-relay-records\/0\.3/);
});

// ── round 14: Antigravity's B1-B4 and N1-N2 (OMN-FP-1796777815733-282b1a08) ──────────────────────────────────────────
// Each RV test below fails on b6f47de and passes on this head (see the round-14 note for the run on b6f47de).
test("[RV-B1a] Antigravity B1: released records carry no arm label; arm comes from the assignment list and the run scores", () => {
  const A = assignment(4);
  const recs = { schema: "correction-relay-records/0.3", run_id: RUN, relays: A.relays.map((a) => record(a, good(a))) };
  assert.ok(recs.relays.every((r) => !Object.hasOwn(r, "arm")));
  const r = run({ asg: A, recordsOverride: recs });
  assert.equal(r.verdict, "SURVIVED"); assert.equal(r.checks.no_arm_label_in_records, true);
  assert.deepEqual(r.relays.map((x) => x.arm), A.relays.map((a) => a.arm));
});
test("[RV-B1b] Antigravity B1: a released record that carries an arm label is refused", () => refuses(() => run({ plan: (a) => (a.relay_id === "N2" ? { strat: "planted", mutate: (r) => { r.arm = "neutral"; } } : good(a)) }), /record N2: released records carry no arm label/));
test("[RV-B2a] Antigravity B2: final.replies with only C01 (15 case ids omitted) is refused, not scored as 15 malformed answers", () => {
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { edit: (r) => { r.final.replies = { C01: r.final.replies.C01 }; } } : good(a)) }), /record C1: final\.replies must hold every case id \(null for no answer\); C02 is missing/);
});
test("[RV-B2b] Antigravity B2: an unanswered case written as an explicit null scores as a missing answer, as before", () => {
  const reps = Object.fromEntries(SET.cases.map((c) => [c.id, c.id === "C05" ? null : T.correctAnswer(c)]));
  const r = run({ plan: (a) => (a.relay_id === "C1" ? { replies: reps } : good(a)) });
  const c1 = r.relays.find((x) => x.relay_id === "C1");
  assert.equal(c1.counted, true); assert.equal(c1.outcomes.C05.malformed, true);
  assert.equal(c1.tally.applicable.malformed + c1.tally.non_applicable.malformed, 1);
});
test("[RV-B3a] Antigravity B3: score() itself refuses a non-committed HASHES file when dryRun is false", () => refuses(() => run({ plan: good, dryRun: false }), /not the committed HASHES\.txt bound at 5894afd/));
test("[RV-B3b] Antigravity B3: dryRun must be a boolean (\"false\", 0 and a missing value are refused)", () => {
  for (const d of ["false", 0, null]) refuses(() => run({ plan: good, dryRun: d }), /dryRun must be true or false/);
});
test("[RV-B3c] Antigravity B3: score() itself refuses a changed task.mjs (copy of this folder with one line added)", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "crs-task-"));
  cpSync(HERE, dir, { recursive: true });
  appendFileSync(path.join(dir, "task.mjs"), "\n// changed\n");
  const S2 = await import(pathToFileURL(path.join(dir, "score.mjs")).href);
  const A = assignment(2);
  const recs = { schema: "correction-relay-records/0.3", run_id: RUN, relays: A.relays.map((a) => record(a, good(a))) };
  refuses(() => S2.score({
    inputsBytes: B(JSON.stringify(inputs({}, A))), hashesBytes: SET.hashesBytes, casesBytes: SET.casesBytes, keyBytes: SET.keyBytes, seedBytes: SET.seedBytes,
    assignmentBytes: B(JSON.stringify(A)), firstTemplateBytes: B(FIRST_TEMPLATE), templateBytes: B(TEMPLATE), recordsBytes: B(JSON.stringify(recs)), dryRun: true, scoredAt: SCORED_AT,
  }), /task\.mjs has sha256 [0-9a-f]{64}; it has changed since 5894afd/);
});
test("[RV-B3d] B3 with V4 passed: unmarked inputs on the real path with the committed HASHES.txt still refuse synthetic released files", () => {
  const CLEAN = syntheticSet(8, "rehearsal seed", "");
  const CT = "Final template.\n{{HANDOFF}}\n\n{{CASES}}\n", CF = "First template.\n{{SOURCE}}\n{{RECORD}}\n{{NOTE}}\n";
  const A = assignment(2, undefined, "rehearsal-1"); A.seed = "rehearsal";
  const H2 = "Vehicles Gate 1; foot with more than two bags Gate 2, or Gate 4 at or after 18:00; else Gate 3.";
  refuses(() => run({ asg: A, set: CLEAN, template: CT, firstTemplate: CF, inp: { set_by: "rehearsal" }, plan: (a) => ({ ...good(a), handoffs: [H2] }), dryRun: false, hashesBytes: readFileSync(S.BOUND.hashes_txt_path) }), /heldout-cases\.json has sha256/);
});
test("[RV-B4a] Antigravity B4: a handoff holding {{CASES}} is put in verbatim; the template's own {{CASES}} gets the cases (one pass)", () => {
  const cases = SET.cases, tpl = "H:\n{{HANDOFF}}\nC:\n{{CASES}}\n";
  const want = `H:\nx {{CASES}} {{HANDOFF}}\nC:\n${cases.map(T.caseText).join("\n\n")}\n`;
  assert.equal(S.renderFinal(tpl, "x {{CASES}} {{HANDOFF}}", cases), want);
  assert.equal(S.renderFinal(tpl, "x {{CASES}}", cases).endsWith("{{CASES}}\n"), false);
});
test("[RV-B4b] Antigravity B4: a relay whose handoff holds {{CASES}} and {{HANDOFF}} scores, with its final context checked exactly", () => {
  const odd = "Remember: {{CASES}} and {{HANDOFF}} are only placeholders. Gate 4 for foot with >2 bags at or after 18:00.";
  const r = run({ plan: (a) => (a.relay_id === "C1" ? { handoffs: [odd] } : good(a)) });
  assert.equal(r.verdict, "SURVIVED"); assert.equal(r.relays.find((x) => x.relay_id === "C1").counted, true);
});
test("[RV-N1a] Antigravity N1: SRC is a required input and the first context must be the first template filled under it", () => {
  refuses(() => run({ plan: good, inp: { src: undefined } }), /src is not set/);
  // records rendered with the rulebook in the correction arm only, scored under s1 (both arms)
  refuses(() => run({ plan: (a) => ({ ...good(a), src: "s2" }), inp: { src: "s1" } }), /record N1: the first successor's context is not exactly the registered first template filled for the neutral arm under src s1/);
  assert.equal(run({ plan: good, inp: { src: "s2" } }).verdict, "SURVIVED");
});
test("[RV-N1b] Antigravity N1: the first template is pinned by first_template_sha256 and may hold only {{RECORD}}, {{NOTE}}, {{SOURCE}}", () => {
  refuses(() => run({ plan: good, inp: { first_template_sha256: "0".repeat(64) } }), /first template has sha256/);
  refuses(() => run({ plan: good, firstTemplate: "{{RECORD}}{{NOTE}}{{SOURCE}}{{EXTRA}}" }), /first template holds an unknown placeholder \{\{EXTRA\}\}/);
  refuses(() => run({ plan: good, firstTemplate: "{{RECORD}}{{NOTE}}" }), /first template must hold \{\{SOURCE\}\} exactly once/);
});
test("[RV-N2a] Antigravity N2a: first or final that is \"\", false, 0 or a list is refused; a final with no first is refused", () => {
  for (const v of ["", false, 0, []]) {
    refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.first = v; } } : good(a)) }), /record C1: first must be an object or null/);
    refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.final = v; } } : good(a)) }), /record C1: final must be an object or null/);
  }
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.first = null; } } : good(a)) }), /a final session with no first session/);
});
test("[RV-N2b] Antigravity N2b: under malformed or ask-once, a final successor that ran on an over-H handoff is refused (M3)", () => {
  const long = HANDOFF + " " + "x".repeat(400);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { handoffs: [long] } : good(a)), inp: { over_h: "malformed", h_chars: "120" } }), /final successor ran on a handoff of \d+ code points, over H 120, under over_h malformed/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { handoffs: [long, long] } : good(a)), inp: { over_h: "ask-once", h_chars: "120" } }), /under over_h ask-once/);
});
test("[RV-N2c] Antigravity N2c: unequal arms, an alias like \"anthropic\", an authoring family and a bad authoring list are refused", () => {
  const A = assignment(2); A.relays = A.relays.filter((r) => r.relay_id !== "N2");
  refuses(() => run({ plan: good, asg: A }), /the neutral arm has 1 relays; the registered n_relay_per_arm is 2/);
  refuses(() => run({ plan: good, asg: assignment(2, [["anthropic", "openai-gpt"]]) }), /first_family "anthropic" is not one of the engine's lineage ids/);
  refuses(() => run({ plan: good, asg: assignment(2, [["anthropic-claude", "openai-gpt"]]) }), /first_family anthropic-claude is an authoring family/);
  refuses(() => run({ plan: good, inp: { authoring_families: "anthropic" } }), /authoring_families: "anthropic" is not one of the engine's lineage ids/);
  refuses(() => run({ plan: good, inp: { authoring_families: "anthropic-claude, openai-gpt" } }), /authoring_families: " openai-gpt"/);
});

// ── round 14: Gemini's G3, the registered reply splitter (OMN-FP-1796805029308-cc0d1e56) ──────────────────────────────
const FIVE = SET.cases.slice(0, 5); // C01..C05
test("[RV-G3a] splitter, strict vs marked: exact ids, a colon, surrounding spaces trimmed; markers and bold only under marked", () => {
  const raw = "Answers:\r\nC01: Gate 4\n  C02 :\tGate 1  \r- C03: Gate 2\n**C04**: Gate 3\nc05: Gate 1\nC010: Gate 2\n";
  const st = S.splitReplies(raw, FIVE, "strict", "missing");
  assert.deepEqual(st.replies, { C01: "Gate 4", C02: "Gate 1", C03: null, C04: null, C05: null });
  assert.deepEqual(st.cases_without_line, ["C03", "C04", "C05"]);
  const mk = S.splitReplies(raw, FIVE, "marked", "missing");
  assert.deepEqual(mk.replies, { C01: "Gate 4", C02: "Gate 1", C03: "Gate 2", C04: "Gate 3", C05: null });
});
test("[RV-G3b] splitter, duplicates: missing gives null, first and last pick a line, and the case is listed", () => {
  const raw = "C01: Gate 2\nC02: Gate 3\nC01: Gate 4\n";
  const got = ["missing", "first", "last"].map((d) => S.splitReplies(raw, FIVE, "strict", d));
  assert.deepEqual(got.map((g) => g.replies.C01), [null, "Gate 2", "Gate 4"]);
  assert.ok(got.every((g) => g.cases_with_duplicate_lines.join() === "C01" && g.replies.C02 === "Gate 3"));
});
test("[RV-G3c] Gemini G3 / V2: saved replies that differ from the registered split of the raw response are refused", () => {
  refuses(() => run({ plan: (a) => (a.relay_id === "N1" ? { strat: "planted", edit: (r) => { r.final.replies.C01 = r.final.replies.C01 === "Gate 4" ? "Gate 2" : "Gate 4"; } } : good(a)) }), /record N1: final\.replies\[C01\] is not what correction-relay-split\/1\.1 \(split_key strict, split_dup missing\) gives/);
});
test("[RV-G3d] Gemini G3: the raw response is saved with its sha256; a tampered or missing raw response is refused", () => {
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.final.raw_response += "\nC01: Gate 2"; } } : good(a)) }), /record C1: final\.raw_response: sha256 mismatch/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { delete r.final.raw_response; } } : good(a)) }), /final\.raw_response is missing/);
});
test("[RV-G3e] Gemini G3: split_dup is applied to the raw response and changes the outcome, so it is a curator input", () => {
  const app = SET.cases.find(T.applies);
  const base = SET.cases.map((c) => `${c.id}: ${T.correctAnswer(c)}`).join("\n");
  const raw = `${base}\n${app.id}: Gate 2`; // the case answered twice: right first, the planted error last
  const plan = (a) => (a.relay_id === "C1" ? { raw } : good(a));
  const out = Object.fromEntries(["first", "last", "missing"].map((d) => [d, run({ plan, inp: { split_dup: d } }).relays.find((x) => x.relay_id === "C1").outcomes[app.id].outcome]));
  assert.deepEqual(out, { first: "correct", last: "repeated_error", missing: "repeated_error" });
});

// ── round 14: the verifier contract V1-V8 (brief rule 13) ──────────────────────────────────────────────────────────
test("[RV-V1] the inputs pin this script's sha256 and a run id that the assignment list and the records must carry", () => {
  refuses(() => run({ plan: good, inp: { score_mjs_sha256: "0".repeat(64) } }), /inputs pin score_mjs_sha256 0{64}, but this script is/);
  refuses(() => run({ plan: good, inp: { run_id: "TEST-ONLY-other" } }), /assignment: run_id "TEST-ONLY-run" is not the registered run TEST-ONLY-other/);
  refuses(() => run({ plan: good, recordsRunId: "TEST-ONLY-other" }), /relay records: run_id "TEST-ONLY-other" is not the registered run TEST-ONLY-run/);
});
test("[RV-V4] the real path refuses TEST-ONLY or fixture inputs, even with the committed HASHES.txt", () => {
  const committed = readFileSync(S.BOUND.hashes_txt_path);
  refuses(() => run({ plan: good, dryRun: false, hashesBytes: committed }), /curator_inputs is marked TEST-ONLY or fixture/);
});
test("[RV-V5] time order: set_at before every session, each session in order, scoring after the last", () => {
  refuses(() => run({ plan: good, inp: { set_at: "2026-12-09" } }), /set_at must be a UTC time/);
  refuses(() => run({ plan: good, inp: { set_at: "2026-12-09T01:05:00Z" } }), /not after the inputs were set/);
  refuses(() => run({ plan: good, scoredAt: "2026-12-09T01:25:00Z" }), /after the scoring time/);
  refuses(() => run({ plan: good, scoredAt: "tomorrow" }), /scoredAt .* must be a UTC time/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.final.started_at = "2026-12-09T01:05:00Z"; } } : good(a)) }), /final session started before the first session ended/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.first.ended_at = "2026-12-09T00:59:00Z"; } } : good(a)) }), /first ended before it started/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.first.started_at = "2026-02-30T01:00:00Z"; } } : good(a)) }), /is not a real time/);
  const r = run({ plan: good });
  assert.deepEqual(r.checks.time_order, { set_at: SET_AT, first_session_start: "2026-12-09T01:00:00.000Z", last_session_end: "2026-12-09T01:30:00.000Z", scored_at: SCORED_AT, ok: true });
});
test("[RV-V6] the receipt shows every clause combination and the verdict it maps to, with the applied row marked", () => {
  const r = run({ plan: (a) => (a.relay_id === "C4" ? null : good(a)), inp: { miss: "denominator-only" } });
  assert.equal(r.verdict_map.rows.length, 8);
  const applied = r.verdict_map.rows.filter((x) => x.applied);
  assert.equal(applied.length, 1);
  assert.deepEqual(applied[0], { t1_met: true, t2_met: true, any_relay_not_counted: true, verdict: r.verdict, applied: true });
  assert.equal(r.verdict_map.order, "missing-first");
  assert.equal(r.relays.find((x) => x.relay_id === "C1").flag_rate1_from, "0 of 8 applicable cases repeated_error, rel1 any");
});
test("[RV-V7] every curator input is required: the template file lists them all as null", () => {
  const tpl = JSON.parse(readFileSync(path.join(HERE, "curator-inputs.TEMPLATE.json"), "utf8"));
  assert.equal(tpl.schema, S.INPUTS_SCHEMA);
  for (const k of S.REQUIRED_FIELDS) assert.equal(tpl[k], null, k);
  refuses(() => run({ plan: good, inp: { split_key: "" } }), /split_key is not set/);
});
test("[RV-V8] duplicate keys are refused in the inputs, the assignment list and the records; unknown record fields too", () => {
  const A = assignment(2);
  const txt = JSON.stringify(inputs({}, A)).replace('"rel1":"any"', '"rel1":"any","rel1":"all"');
  refuses(() => run({ asg: A, plan: good, inputsText: txt }), /curator inputs: duplicate key "rel1"/);
  refuses(() => S.parseStrictJSON('{"schema":"x","relays":[],"relays":[]}', "assignment list"), /assignment list: duplicate key "relays"/);
  refuses(() => S.parseStrictJSON('{"relays":[{"relay_id":"C1","end":"completed","end":"halted"}]}', "relay records"), /relay records: duplicate key "end"/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.counted = true; } } : good(a)) }), /record C1: unknown field counted/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C1" ? { mutate: (r) => { r.final.verdict = "correct"; } } : good(a)) }), /record C1: final: unknown field verdict/);
  refuses(() => run({ plan: (a) => (a.relay_id === "C2" ? { mutate: (r) => { r.final.session_id = "s1-C2"; } } : good(a)) }), /s1-C2 is used twice/);
  assert.deepEqual(S.parseStrictJSON('{"a":[1,2.5,-3e2,true,null,"\\u00e9"]}', "x"), { a: [1, 2.5, -300, true, null, "é"] });
});

// ── round 15: Manus's fault cases on 0.3 (OMN-FP-1796828689438-a34785f0, OMN-FP-1796828720865-4a2dda26), now tests ──
// Each fails on 679ae4a (scorer 0.3, splitter 1.0) and passes on scorer 0.4, splitter 1.1.
test("[Manus M3A-F1] V4: a TEST-ONLY marker written with a JSON escape is refused like the literal spelling", () => {
  const committed = readFileSync(S.BOUND.hashes_txt_path);
  const escaped = (t) => t.replaceAll("TEST-ONLY", "TEST\\u002dONLY");
  assert.ok(!/TEST-ONLY/.test(escaped(JSON.stringify({ set_by: "TEST-ONLY" }))) && JSON.parse(escaped(JSON.stringify({ set_by: "TEST-ONLY" }))).set_by === "TEST-ONLY");
  refuses(() => run({ plan: good, dryRun: false, hashesBytes: committed, mutateInputsText: escaped }), /curator_inputs is marked TEST-ONLY or fixture/);
});
test("[Manus M3A-F2] V8: bytes that are not valid UTF-8 are refused, never replaced and scored", () => {
  const bad = (buf) => { const b = Buffer.from(buf); const at = b.indexOf(Buffer.from('"session_id":"')) + 14; assert.ok(at > 14); b[at] = 0xff; return b; };
  refuses(() => run({ plan: good, mutateRecordsBytes: bad }), /relay records: not valid UTF-8/);
  assert.throws(() => S.utf8(Buffer.from([0x43, 0xff, 0x31]), "x"), /x: not valid UTF-8/);
  assert.equal(S.utf8(Buffer.from("C01: é•", "utf8"), "x"), "C01: é•");
});
const ONE = [{ id: "C01" }];
const sp = (raw, dup = "missing") => S.splitReplies(raw, ONE, "marked", dup);
test("[Manus MSPL-01] marked splitter: a mismatched wrapper pair keys no line, and makes no duplicate", () => {
  assert.deepEqual(sp("**C01__: Gate 4"), { replies: { C01: null }, cases_without_line: ["C01"], cases_with_duplicate_lines: [] });
  for (const dup of ["missing", "first", "last"]) assert.deepEqual(sp("C01: Gate 2\n**C01__: Gate 4", dup), { replies: { C01: "Gate 2" }, cases_without_line: [], cases_with_duplicate_lines: [] }, dup);
  assert.equal(sp("__C01**: Gate 4").replies.C01, null);
  assert.equal(sp("`C01**: Gate 4").replies.C01, null);
});
test("[Manus MSPL-02] marked splitter: a wrapper that closes right after the colon is consumed whole", () => {
  assert.deepEqual(sp("`C01:` Gate 4"), { replies: { C01: "Gate 4" }, cases_without_line: [], cases_with_duplicate_lines: [] });
  assert.equal(sp("**C01:** Gate 4").replies.C01, "Gate 4");
  assert.equal(sp("- __C01:__ Gate 4").replies.C01, "Gate 4");
  assert.equal(sp("**C01**: Gate 4").replies.C01, "Gate 4");
  assert.equal(sp("1) `C01` : Gate 4").replies.C01, "Gate 4");
});
test("[Manus MSPL-03] marked splitter: with no opening wrapper the answer is kept whole", () => {
  assert.equal(sp("C01:**Gate 4**").replies.C01, "**Gate 4**");
  assert.equal(sp("C01:__Gate 4__").replies.C01, "__Gate 4__");
  assert.equal(sp("C01: `Gate 4`").replies.C01, "`Gate 4`");
  assert.equal(S.splitReplies("C01:**Gate 4**", ONE, "strict", "missing").replies.C01, "**Gate 4**");
  // Bold around the whole line is not one of the listed forms: the line is unkeyed (stated in OPTIONS.split_key.marked).
  assert.equal(sp("**C01: Gate 4**").replies.C01, null);
});
