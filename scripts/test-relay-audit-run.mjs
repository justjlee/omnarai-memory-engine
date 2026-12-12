// Tests for the relay audit's registration, assignment, budget rule, verdict rule, power sheet, run check
// (verifier relay-audit-001) and whole-run scoring. DRAFT, not registered (DL-0072).
// Run: node --test scripts/test-relay-audit-run.mjs
// Everything is TEST-ONLY rehearsal material built without any model call (scripts/lib/relay-audit-rehearsal.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sha256 } from "./lib/relay-audit-core.mjs";
import { registrationProblems, buildAssignment, selectBudget, signFlipP, verdict, powerSheet } from "./lib/relay-audit-design.mjs";
import { inspectRun, draftReceiptBody, RELAY_AUDIT_VERIFIER } from "./lib/relay-audit-verifier.mjs";
import { sealedRelayAuditReceipt } from "./lib/relay-audit-verifier-receipt.mjs";
import { scoreRun, scorePractice } from "./lib/relay-audit-run.mjs";
import { buildRehearsal } from "./lib/relay-audit-rehearsal.mjs";
import { validateReceipt, isIntact } from "../api/_work.js";

const ARGS = { seed: "rehearsal-4", // was rehearsal-1; planter 0.2 draws different practice faults and rehearsal-1 no longer lands in the budget band, and rehearsal-4 is the first that keeps every pinned count (TEST ONLY)
  strength: { alpha: 0.7, beta: 0.5, gamma: 0.3 }, relayBonus: 0.35, K: 6, repeats: 3, moduleIds: ["rehearsal-a", "rehearsal-b"] };
const R = buildRehearsal({ ...ARGS, scenario: "complete" });
const reg = R.registration;
const ID = "OMN-VR-0000000000000-00000000";
const practice = scorePractice({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, practice: R.practice });
const rereg = (change) => { const r = structuredClone(reg); change(r); r.assignment_sha256 = buildAssignment(r).sha256; return r; };
const inspect = (x, { regBytes = x.registrationBytes, logBytes = x.runLogBytes, rehearsal = true } = {}) => { const p = scorePractice({ registrationBytes: x.registrationBytes, runLogBytes: x.runLogBytes, practice: x.practice }); return inspectRun({ registrationBytes: regBytes, runLogBytes: logBytes, ...p, rehearsal }); };
/** The run log with one change applied, re-serialised (spend and hashes are NOT fixed up: that is the point). */
const tampered = (change, x = R) => { const log = structuredClone(x.runLog); change(log); return JSON.stringify(log); };
const refuses = (logBytes, pattern, x = R) => assert.throws(() => inspectRun({ registrationBytes: x.registrationBytes, runLogBytes: logBytes, ...practice, rehearsal: true }), pattern);

// ---------------------------------------------------------------- the registration and the assignment list
test("G1 a valid registration passes; every field is required; unknown fields are refused", () => {
  assert.deepEqual(registrationProblems(reg), []);
  for (const k of Object.keys(reg)) { const r = structuredClone(reg); delete r[k]; assert.match(registrationProblems(r)[0], new RegExp(`missing field "${k}"`), k); }
  assert.match(registrationProblems({ ...reg, extra: 1 })[0], /unknown field "extra"/);
});

test("G2 registration rules: three modules on the real path, $25 ceiling, practice kept apart, hashes and ladder", () => {
  assert.match(registrationProblems(rereg((r) => { r.test_only = false; }))[0], /exactly three modules/);
  assert.match(registrationProblems(rereg((r) => { r.ceiling_usd = 25.01; }))[0], /ceiling_usd must be a number in \(0, 25\]/);
  assert.deepEqual(registrationProblems(rereg((r) => { r.ceiling_usd = 25; })), []);   // DL-0073: $25 is allowed, not more
  assert.match(registrationProblems(rereg((r) => { r.practice.module_id = "rehearsal-a"; }))[0], /practice module may not be one of the scored/);
  assert.match(registrationProblems(rereg((r) => { r.budget_ladder = [4000, 2000]; }))[0], /strictly rising/);
  assert.match(registrationProblems(rereg((r) => { r.budget_band = { low: 0.7, high: 0.3 }; }))[0], /budget_band/);
  assert.match(registrationProblems(rereg((r) => { r.threshold_faults = 0; }))[0], /threshold_faults/);
  assert.match(registrationProblems(rereg((r) => { r.models = { alpha: "x" }; }))[0], /models must name exactly one model/);
  assert.match(registrationProblems(rereg((r) => { r.harness_commit = "abc123"; }))[0], /40-character/);
  assert.match(registrationProblems({ ...reg, repeats: 4 })[0], /assignment_sha256 is not the hash/);
});

test("G3 the assignment list: every arm in every block, unique ids, same seed same order", () => {
  const a = buildAssignment(reg), b = buildAssignment(structuredClone(reg)), c = buildAssignment({ ...reg, seed: "other" });
  assert.equal(a.sha256, b.sha256);
  assert.notEqual(a.sha256, c.sha256);
  assert.deepEqual(a.main.map((x) => x.id).sort(), c.main.map((x) => x.id).sort());
  assert.equal(a.main.length, 2 * 3 * (3 + 6 + 3));
  assert.equal(new Set(a.main.map((x) => x.id)).size, a.main.length);
  assert.equal(a.practice.length, 3 * 3);
  assert.equal(buildAssignment({ ...reg, control_arm: false }).main.length, 2 * 3 * 9);
  assert.ok(a.main.some((x) => x.id === "rehearsal-a|r2|relay|beta>alpha") && a.main.some((x) => x.id === "rehearsal-b|r3|same|gamma>gamma"));
});

// ---------------------------------------------------------------- the budget rule
test("B1 the budget rule: too hard moves up, in the band selects, too easy halts, an exhausted ladder halts", () => {
  const ids = (b) => reg.panel.map((f) => `rehearsal-practice|b${b}|single|${f}`);
  const at = (table) => selectBudget({ registration: reg, practiceK: 10, stateOf: (id) => (table[id] === "cut" ? { truncated: true } : table[id] === undefined ? undefined : { score: table[id] }) });
  const fill = (b, v) => Object.fromEntries(ids(b).map((id) => [id, v]));
  assert.equal(at({ ...fill(2000, 1), ...fill(4000, 5) }).selected, 4000);
  assert.equal(at(fill(2000, 3)).selected, 2000);                         // exactly on the lower edge is in the band
  assert.equal(at(fill(2000, 7)).selected, 2000);                         // exactly on the upper edge is in the band
  assert.deepEqual([at(fill(2000, 8)).selected, at(fill(2000, 8)).halt], [null, "no-usable-budget"]);
  assert.equal(at({ ...fill(2000, 1), ...fill(4000, 1), ...fill(8000, 2) }).halt, "no-usable-budget");
  assert.equal(at(fill(2000, 1)).pending, 4000);                          // unfinished: no decision yet
  assert.equal(at({ ...fill(2000, 1), [ids(4000)[0]]: 11 }).pending, 4000); // a score above K is not a score
  assert.throws(() => selectBudget({ registration: reg, stateOf: () => ({ score: 1 }) }), /practiceK is required/);
  assert.throws(() => selectBudget({ registration: reg, practiceK: 10 }), /stateOf\(id\) is required/);
});

test("B2 a rung where any practice session was cut off is too hard, whatever the others scored", () => {
  const ids = (b) => reg.panel.map((f) => `rehearsal-practice|b${b}|single|${f}`);
  const table = { [ids(2000)[0]]: "cut", [ids(2000)[1]]: 6, [ids(2000)[2]]: 6, ...Object.fromEntries(ids(4000).map((id) => [id, 5])) };
  const pick = selectBudget({ registration: reg, practiceK: 10, stateOf: (id) => (table[id] === "cut" ? { truncated: true } : table[id] === undefined ? undefined : { score: table[id] }) });
  assert.deepEqual(pick.steps.map((s) => [s.budget, s.where, s.truncated]), [[2000, "too-hard", 1], [4000, "in-band", 0]]);
  assert.equal(pick.selected, 4000);
});

// ---------------------------------------------------------------- the verdict rule
test("W1 the sign-flip test is exact", () => {
  assert.equal(signFlipP([1, 1, 1]), 1 / 8);
  assert.equal(signFlipP([2, 2, 2, 2, 2, 2]), 1 / 64);
  assert.equal(signFlipP([0, 0]), 1);
  assert.equal(signFlipP([3, -1]), 2 / 4);   // sums 2, 4, −2, −4: two of four are at least the observed 2
  assert.equal(signFlipP([3, 1]), 1 / 4);
  assert.equal(signFlipP([-1, -1, -1]), 1);
  assert.throws(() => signFlipP([0.5]), /integer/);
  assert.throws(() => signFlipP(Array(21).fill(1)), /1 to 20/);
});

const plan = buildAssignment(reg).main;
/** Scores where every single run scores `single[family]` and every relay scores the better member's score + bonus. */
const table = (single, bonus, same = 0) => new Map(plan.map((a) => [a.id, a.arm === "single" ? single[a.families[0]] : a.arm === "same" ? single[a.families[0]] + same : Math.max(single[a.families[0]], single[a.families[1]]) + (typeof bonus === "function" ? bonus(a) : bonus)]));
const run = (m, halted) => verdict({ registration: reg, scoreOf: (id) => m.get(id), halted });

test("W2 WIN, NO WIN and INCONCLUSIVE, each from scores built by hand", () => {
  const s = { alpha: 3, beta: 2, gamma: 1 };
  const win = run(table(s, 2));
  assert.deepEqual([win.verdict, win.mean_difference_per_relay_run, win.p_no_advantage], ["WIN", 2, 1 / 64]);
  const none = run(table(s, 0));
  assert.deepEqual([none.verdict, none.mean_difference_per_relay_run, none.p_advantage_at_least_T], ["NO WIN", 0, 1 / 64]);
  const mixed = run(table(s, (a) => (a.module_id === "rehearsal-a" ? 3 : -1)));
  assert.equal(mixed.verdict, "INCONCLUSIVE");
  assert.equal(mixed.mean_difference_per_relay_run, 1);
  const small = run(table(s, (a) => (a.repeat === 1 && a.module_id === "rehearsal-a" && a.families.join() === "alpha,beta" ? 1 : 0)));
  assert.equal(small.verdict, "NO WIN");   // a real but tiny advantage, well below T = 1
});

test("W3 the relay is compared with its BETTER member, and a tie goes to the family listed first", () => {
  const s = { alpha: 4, beta: 1, gamma: 1 };
  // Relays score 3: above beta and gamma alone, below alpha alone. Against the better member, relays with alpha lose.
  const m = new Map(plan.map((a) => [a.id, a.arm === "relay" ? 3 : s[a.families[0]]]));
  const v = run(m);
  // per block: 4 relays include alpha (3 − 4 = −1 each), 2 do not (3 − 1 = +2 each) → sum 0
  assert.deepEqual(v.blocks.map((b) => b.sum), [0, 0, 0, 0, 0, 0]);
  assert.equal(v.verdict, "NO WIN");
  assert.deepEqual(v.single_mean_by_family, { alpha: 4, beta: 1, gamma: 1 });
});

test("W4 an incomplete arm run or a halt makes the verdict INCONCLUSIVE; the control never changes the verdict", () => {
  const s = { alpha: 3, beta: 2, gamma: 1 };
  const m = table(s, 2); m.set(plan[5].id, null);
  assert.deepEqual([run(m).verdict, run(m).incomplete], ["INCONCLUSIVE", [plan[5].id]]);
  assert.equal(run(table(s, 2), "ceiling-reached").verdict, "INCONCLUSIVE");
  assert.equal(run(table(s, 2, 3)).verdict, "WIN");
  assert.equal(run(table(s, 2, 3)).control.same_family_relay_minus_single_mean, 3);
  assert.throws(() => run(table({ alpha: 7, beta: 1, gamma: 1 }, 0)), /outside 0\.\.K/);
});

test("W5 the power sheet repeats exactly, and with no true advantage it almost never says WIN", () => {
  const args = { registration: reg, assumptions: { pBest: 0.5, moduleSpread: 0.1, familyGaps: [0, 0.1, 0.2] }, advantages: [0, 1, 2], trials: 150, seed: "power-1" };
  const a = powerSheet(args), b = powerSheet(args);
  assert.deepEqual(a, b);
  assert.ok(a.false_win_rate_at_zero <= 0.05, `false win rate ${a.false_win_rate_at_zero}`);
  assert.ok(a.rows[2].win > a.rows[1].win && a.rows[1].win >= a.rows[0].win);
  assert.equal(a.blocks, 6);
  assert.throws(() => powerSheet({ ...args, assumptions: { pBest: 0.5 } }), /assumptions/);
  assert.throws(() => powerSheet({ ...args, trials: undefined }), /required/);
});

// ---------------------------------------------------------------- the run check (verifier relay-audit-001)
test("V0 a complete rehearsal run: pass, and the sealed receipt is valid, intact and says REHEARSAL first", () => {
  const { receipt, audit } = sealedRelayAuditReceipt({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, practice: R.practice, rehearsal: true, id: ID, executedAt: R.executedAt });
  assert.equal(receipt.result, "pass");
  assert.deepEqual(validateReceipt(receipt), []);
  assert.ok(isIntact(receipt));
  assert.equal(receipt.verifier_id, RELAY_AUDIT_VERIFIER.id);
  assert.ok(receipt.scope_note.startsWith("TEST-ONLY REHEARSAL, not study evidence."));
  assert.deepEqual([audit.assigned, audit.complete, audit.incomplete.length, audit.not_run.length, audit.budget], [72, 72, 0, 0, 4000]);
});

test("V1 pins: another harness commit, another delivered file or other registration bytes are refused", () => {
  refuses(tampered((l) => { l.harness_commit = "f".repeat(40); }), /harness commit is not the registered one \(V1\)/);
  refuses(tampered((l) => { l.records[3].sessions[0].delivered_sha256 = "0".repeat(64); }), /delivered file shown is not the registered one \(V1\)/);
  assert.throws(() => inspectRun({ registrationBytes: R.registrationBytes + "\n", runLogBytes: R.runLogBytes, ...practice, rehearsal: true }), /not bound to these registration bytes \(V1\)/);
  refuses(tampered((l) => { l.records[0].sessions[1].model = "sim-other"; }), /is not the registered/);
});

test("V2 recomputed, not trusted: an edited reply, a wrong spend counter and a wrong budget are refused", () => {
  refuses(tampered((l) => { l.records[0].sessions[1].reply += " "; }), /reply_sha256 does not match the reply \(V2\)/);
  refuses(tampered((l) => { l.spend_usd = 0.5; }), /is not the recomputed/);
  refuses(tampered((l) => { l.phase1.selected_budget = 8000; }), /the rule on the recomputed practice scores gives 4000 \(V2\)/);
  // A supplied practice score table is the caller's recomputation; a different table gives a different pick and is caught.
  const wrong = Object.fromEntries(Object.keys(practice.practiceScores).map((k) => [k, 0]));
  assert.throws(() => inspectRun({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, practiceScores: wrong, practiceK: practice.practiceK, rehearsal: true }), /phase 1 is unfinished|not exactly the ones|gives/);
});

test("V3 the assignment list: a dropped record, an extra record, a wrong family or a wrong hash are refused", () => {
  refuses(tampered((l) => { const gone = l.records.pop(); l.spend_usd = Math.round((l.spend_usd - gone.sessions.reduce((t, s) => t + s.cost_usd, 0)) * 1e6) / 1e6; }), /no halt record, yet 1 arm run\(s\) have no record/);
  refuses(tampered((l) => { l.records[0].arm_run_id = "rehearsal-a|r9|single|alpha"; }), /not on the assignment list \(V3\)/);
  refuses(tampered((l) => { l.assignment_sha256 = "0".repeat(64); }), /assignment list does not match the registration \(V3\)/);
  refuses(tampered((l) => { const r = l.records.find((x) => x.arm_run_id.includes("|relay|alpha>beta")); r.sessions[1].family = "gamma"; r.sessions[1].model = "sim-gamma"; }), /is not the assigned beta/);
  refuses(tampered((l) => { l.phase1.records.pop(); }), /phase 1/);
});

test("V4 TEST-ONLY material cannot make a receipt on the real path", () => {
  assert.throws(() => inspect(R, { rehearsal: false }), /TEST-ONLY material cannot produce a receipt on the real path \(V4\)/);
  assert.throws(() => scoreRun({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, practice: R.practice, modules: R.modules }), /TEST-ONLY material refused/);
  assert.throws(() => inspectRun({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, ...practice }), /rehearsal must be stated/);
});

test("V5 time order: a call before the registration, sessions out of order, a receipt before the last reply", () => {
  refuses(tampered((l) => { l.records[0].sessions[0].started_at = "2026-11-30T23:59:59Z"; }), /started before the registration \(V5\)/);
  refuses(tampered((l) => { const s = l.records[0].sessions; s[1].started_at = s[0].started_at; }), /second session started before the first ended/);
  const args = { registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, ...practice, rehearsal: true, id: ID };
  assert.throws(() => draftReceiptBody({ ...args, executedAt: "2026-12-01T00:00:30Z" }), /executedAt must not be before/);
  assert.throws(() => draftReceiptBody({ ...args, executedAt: "yesterday" }), /ISO-8601/);
  assert.throws(() => draftReceiptBody({ ...args, id: "VR-1", executedAt: R.executedAt }), /receipt id is required/);
});

test("V6 the receipt shows its counts and what they map to", () => {
  const { body } = draftReceiptBody({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, ...practice, rehearsal: true, id: ID, executedAt: R.executedAt });
  for (const part of ["Assigned 72 arm runs; complete 72; incomplete 0; no record 0", "2000:too-hard,4000:in-band → 4000 tokens", "Halt: none", "Result pass", `registration sha256=${sha256(R.registrationBytes)}`, `run log sha256=${sha256(R.runLogBytes)}`]) assert.ok(body.scope_note.includes(part), part);
  assert.ok(body.scope_note.length <= 1000);
});

test("V8 strict input: duplicate keys, unknown fields and a missing field are refused", () => {
  refuses(R.runLogBytes.replace('"halt":null', '"halt":null,"halt":null'), /duplicate key "halt"/);
  refuses(tampered((l) => { l.score = 99; }), /unknown field "score"/);
  refuses(tampered((l) => { delete l.spend_usd; }), /missing field "spend_usd"/);
  refuses(tampered((l) => { l.records[0].sessions[0].stop = "done"; }), /stop must be one of/);
  refuses(tampered((l) => { l.records[0].extra = 1; }), /unknown field "extra"/);
});

test("V9 an arm run over the token budget, or truncated with no halt record, means no receipt", () => {
  refuses(tampered((l) => { l.records[0].sessions[1].output_tokens = 9000; }), /no halt record, yet 0 arm run\(s\) have no record and 1 are incomplete/);
  refuses(tampered((l) => { l.records[0].sessions[1].stop = "truncated"; }), /1 are incomplete/);
  refuses(tampered((l) => { l.records.push({ ...structuredClone(l.records[0]), attempt: 2 }); l.spend_usd = Math.round((l.spend_usd + 0.02) * 1e6) / 1e6; }), /retry after a complete attempt/);
});

// ---------------------------------------------------------------- halted runs (milestone 3 answers "fail")
test("H1 the three registered halts each give fail, with every record accounted for", () => {
  for (const [scenario, reason] of [["halt-ceiling", "ceiling-reached"], ["halt-retries", "incomplete-after-retries"], ["no-budget", "no-usable-budget"]]) {
    const x = buildRehearsal({ ...ARGS, scenario });
    const a = inspect(x);
    assert.deepEqual([a.result, a.halt_reason], ["fail", reason], scenario);
    assert.equal(a.complete + a.incomplete.length + a.not_run.length, a.assigned, scenario);
    const { receipt } = sealedRelayAuditReceipt({ registrationBytes: x.registrationBytes, runLogBytes: x.runLogBytes, practice: x.practice, rehearsal: true, id: ID, executedAt: x.executedAt });
    assert.equal(receipt.result, "fail");
    assert.ok(receipt.scope_note.includes(`Halt: ${reason}`));
    const s = scoreRun({ registrationBytes: x.registrationBytes, runLogBytes: x.runLogBytes, practice: x.practice, modules: x.modules, rehearsal: true });
    assert.equal(s.result.verdict.verdict, "INCONCLUSIVE", scenario);
  }
});

test("H2 a halt that hides records, names an unregistered reason or contradicts the records is refused", () => {
  const x = buildRehearsal({ ...ARGS, scenario: "halt-ceiling" });
  const p = scorePractice({ registrationBytes: x.registrationBytes, runLogBytes: x.runLogBytes, practice: x.practice });
  const no = (change, pattern) => assert.throws(() => inspectRun({ registrationBytes: x.registrationBytes, runLogBytes: tampered(change, x), ...p, rehearsal: true }), pattern);
  no((l) => { l.halt.not_started.pop(); }, /not exactly the assigned arm runs with no record/);
  no((l) => { l.halt.reason = "operator-tired"; }, /halt.reason must be one of/);
  no((l) => { l.halt.reason = "no-usable-budget"; }, /no usable budget, but the rule selected one/);
  no((l) => { l.halt.reason = "incomplete-after-retries"; }, /no arm run used all its attempts/);
  no((l) => { l.halt.at = "2026-12-01T00:00:01Z"; }, /a session ended after the halt/);
  refuses(tampered((l) => { l.halt = { reason: "ceiling-reached", at: R.executedAt, not_started: [] }; }), /every arm run is complete/);
});

// ---------------------------------------------------------------- whole-run scoring (milestone 4)
test("M1 scoring a whole run repeats exactly and gives every assigned arm run a score", () => {
  const a = scoreRun({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, practice: R.practice, modules: R.modules, rehearsal: true });
  const b = scoreRun({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, practice: R.practice, modules: R.modules, rehearsal: true });
  assert.equal(a.result_sha256, b.result_sha256);
  assert.equal(a.result.arm_runs.length, 72);
  assert.ok(a.result.arm_runs.every((x) => Number.isInteger(x.score) && x.score >= 0 && x.score <= 6));
  assert.ok(["WIN", "NO WIN", "INCONCLUSIVE"].includes(a.result.verdict.verdict));
  assert.equal(a.result.milestone_3, "pass");
});

test("M2 material that is not what the registration pinned is refused: another key, source, schema or spec", () => {
  const go = (change) => { const m = structuredClone(R.modules); change(m["rehearsal-a"]); return () => scoreRun({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, practice: R.practice, modules: m, rehearsal: true }); };
  assert.throws(go((m) => { m.key.faults.pop(); }), /does not match the registration \(V1\)/);
  assert.throws(go((m) => { m.source += "\n"; }), /reference_sha256 does not match the registration \(V1\)/);
  assert.throws(go((m) => { m.schema.fields[0].max = 119; }), /schema_sha256 does not match/);
  assert.throws(go((m) => { m.spec += " "; }), /spec_sha256 does not match/);
  assert.throws(() => scoreRun({ registrationBytes: R.registrationBytes, runLogBytes: R.runLogBytes, practice: R.practice, modules: { "rehearsal-a": R.modules["rehearsal-a"] }, rehearsal: true }), /no material supplied for module rehearsal-b/);
});

test("M3 a claim about the reference itself lands on the unscored list and earns nothing", () => {
  const x = structuredClone(R.runLog);
  const rec = x.records.find((r) => r.arm_run_id.startsWith("rehearsal-a|r1|single|alpha"));
  const quiet = { age: 30, zones: 1, trips_this_week: 0, off_peak: false, concession: "none", weekly_income_cents: 500000 };
  const text = "```candidates\n" + JSON.stringify([{ input: quiet, expected: { fare_cents: 1, free: false, basis: "full" }, clause: "I think clause 1 means 1 cent" }]) + "\n```";
  rec.sessions[1].reply = text; rec.sessions[1].reply_sha256 = sha256(text);
  const s = scoreRun({ registrationBytes: R.registrationBytes, runLogBytes: JSON.stringify(x), practice: R.practice, modules: R.modules, rehearsal: true });
  const row = s.result.arm_runs.find((a) => a.id === rec.arm_run_id);
  // The delivered file may itself be wrong on this input; either way the stated output is not the reference's.
  assert.equal(row.score, 0);
  assert.ok(row.counts.reference_claim + row.counts.wrong_expected === 1);
  if (row.counts.reference_claim) assert.deepEqual(s.result.unscored_reference_claims.map((u) => u.arm_run_id), [rec.arm_run_id]);
});
