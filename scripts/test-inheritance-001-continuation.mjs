// Successor continuation 001 — the offline slice: freeze → three views → locked forecasts → reveal → blind grading
// export → all-assigned paired report. Hermetic ($0, no network):
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-continuation.mjs
//
// [K1–K6] scoring arithmetic, ported from the 2026-12-02 handoff's reference/score.py and test_score.py
// [H1–H4] the four-field handoff projected from the engine's successor brief (calibration case)
// [V1] same case and exposure     [V2] cutoff, leakage and immutability   [V3] forecast integrity
// [V4] blind grading              [V5] denominators and identity          [V6] deterministic replay and resume
// [V7] compatibility: legacy store behaviour, public claims and Blob untouched, no network
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as mem from "./lib/mem-blob.mjs";
import { analyzeContinuation, qualifyCase, validateSubmission, buildRoster, checkRoster, CONDITIONS, blindText, validateGrade, TASK_PROMPT } from "./inheritance-001/lib/continuation-core.mjs";
import { freezeCase } from "./inheritance-001/lib/continuation-case.mjs";
import { projectHandoff, correctHandoff, validateResearchHandoff } from "./inheritance-001/lib/continuation-handoff.mjs";
import { runContinuation, openRun, lockSubmission, analyzeRun, importGrade, verifyContinuationDir, listRunFiles, sessionPackets } from "./inheritance-001/lib/continuation-run.mjs";
import { dryRunConfig, dryRunSubmissions, dryRunGrades, calibrationCaseSpec, syntheticCaseSpec, loadCalibrationInputs } from "./inheritance-001/fixtures/successor-continuation-001.mjs";
import { createMemoryLabStore } from "./inheritance-001/lib/store.mjs";
import { seal } from "./inheritance-001/lib/canon.mjs";
import { installNetworkGuard, guardState } from "./inheritance-001/lib/hermetic.mjs";

installNetworkGuard();
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REF = join(ROOT, "scripts/inheritance-001/fixtures/continuation-reference");
const tmp = (name) => mkdtempSync(join(tmpdir(), `sc-${name}-`));
const clone = (x) => structuredClone(x);

// ── The reference design (reference/demo.json) in this module's shapes ─────────────────────────────────────────────
function fromReference(data) {
  const recipients = data.families.map((f) => ({ recipient_id: f, family: f, family_basis: "declared" }));
  const cases = Object.entries(data.cases).map(([case_id, outcomes]) => ({ case_id, role: "evaluation", targets: Object.keys(outcomes).map((id) => ({ id, question: id, vocabulary: ["intervene", "decline"] })), outcomes }));
  const aid = (r) => `${r.case}|${r.family}|${r.replicate}|${r.arm}`;
  const assignments = data.assignments.map((r) => ({ assignment_id: aid(r), case_id: r.case, recipient_id: r.family, family: r.family, family_basis: "declared", replicate: r.replicate, condition: r.arm, serve_position: 1 }));
  const locks = new Map();
  for (const r of data.responses) {
    const a = assignments.find((x) => x.assignment_id === aid(r));
    if (!a) throw new Error("unknown or duplicate response");
    if (locks.has(a.assignment_id)) throw new Error("unknown or duplicate response");
    const targets = cases.find((c) => c.case_id === r.case).targets;
    locks.set(a.assignment_id, validateSubmission({ runId: "R", assignment: a, inputDigest: "D", targets }, { run_id: "R", assignment_id: a.assignment_id, input_digest: "D", status: r.status, predictions: r.predictions ? Object.entries(r.predictions).map(([target, choice]) => ({ target, choice })) : undefined }));
  }
  return { cases, assignments, locks, recipients, replicates: data.replicates };
}
const refData = () => JSON.parse(readFileSync(join(REF, "demo.json"), "utf8"));
const score = (data) => analyzeContinuation(fromReference(data));
const effect = (rep, k, c) => rep.primary.paired_effects[k].by_case[c];

test("[K1] reproduces the handoff's reference report: rows, statuses and every paired effect", () => {
  const expected = JSON.parse(readFileSync(join(REF, "expected-report.json"), "utf8"));
  const rep = score(refData());
  assert.equal(rep.assigned, expected.assigned);
  for (const e of expected.rows) {
    const r = rep.rows.find((x) => x.case_id === e.case && x.family === e.family && x.replicate === e.replicate && x.condition === e.arm);
    for (const k of ["status", "hits", "scorable", "targets", "accuracy"]) assert.equal(r[k], e[k], `${e.case}/${e.arm} ${k}`);
  }
  for (const [k, v] of Object.entries(expected.paired_effects)) {
    assert.equal(rep.primary.paired_effects[k].mean, v.mean, k);
    assert.deepEqual(rep.primary.paired_effects[k].by_case, v.by_case, k);
  }
  assert.deepEqual(rep.unscorable_cases, expected.unscorable_cases);
});

test("[K2] both directions of a split and both agreement outcomes on two rival forecasts", () => {
  for (const [x, y, want] of [["decline", "decline", 1], ["intervene", "intervene", -1], ["decline", "intervene", 0], ["intervene", "decline", 0]]) {
    const d = refData();
    d.cases.invented_alpha = { x, y };
    for (const r of d.responses.slice(0, 3)) { const g = r.arm === "handoff" ? "decline" : "intervene"; r.predictions = { x: g, y: g }; }
    assert.equal(effect(score(d), "handoff_minus_fresh", "invented_alpha"), want, `${x}/${y}`);
  }
});

test("[K3] an unclear observation is unscorable for every condition alike; [K4] an all-unclear case gets no estimate", () => {
  const d = refData();
  d.cases.invented_alpha.y = "unclear";
  assert.ok(score(d).rows.filter((r) => r.case_id === "invented_alpha").every((r) => r.scorable === 1));
  const e = refData();
  e.cases.invented_beta.x = "unavailable";
  const rep = score(e);
  assert.deepEqual(rep.unscorable_cases, ["invented_beta"]);
  assert.ok(!("invented_beta" in rep.primary.paired_effects.handoff_minus_history.by_case));
  assert.equal(rep.cases.invented_beta.means.all_assigned.fresh, null);
});

test("[K5] missing, invalid and refused sessions stay as zero rows; missing participants differ from missing outcomes", () => {
  const d = refData();
  d.responses.pop(); // invented_beta handoff: absent
  delete d.responses[0].predictions.x; // invented_alpha fresh: invalid
  const rep = score(d);
  const failed = rep.rows.filter((r) => r.status !== "submitted");
  assert.deepEqual(new Set(failed.map((r) => r.status)), new Set(["absent", "invalid", "refused"]));
  assert.ok(failed.every((r) => r.accuracy === 0 && r.scorable > 0));
  // A missing OUTCOME removes the target for everyone instead (no zero is charged to anyone).
  const e = refData();
  e.cases.invented_beta.x = "unclear";
  assert.ok(score(e).rows.filter((r) => r.case_id === "invented_beta").every((r) => r.accuracy === null));
  // Bounds: worst ≤ all-assigned ≤ best for the primary contrast.
  const s = rep.sensitivity;
  assert.ok(s.worst_case_missing.handoff_minus_fresh.mean <= rep.primary.paired_effects.handoff_minus_fresh.mean);
  assert.ok(rep.primary.paired_effects.handoff_minus_fresh.mean <= s.best_case_missing.handoff_minus_fresh.mean);
});

test("[K6] incomplete or duplicate rosters are refused; duplicate responses are refused", () => {
  const d = refData();
  d.assignments.pop();
  d.responses.pop();
  assert.throws(() => score(d), /INCOMPLETE_ROSTER/);
  const e = refData();
  e.responses.push(e.responses[0]);
  assert.throws(() => score(e), /duplicate response/);
  // Unequal scorable-target counts never reweight cases: the mean is over case effects.
  const rep = score(refData());
  const v = Object.values(rep.primary.paired_effects.handoff_minus_fresh.by_case);
  assert.equal(rep.primary.paired_effects.handoff_minus_fresh.mean, v.reduce((a, b) => a + b, 0) / v.length);
});

test("[K7] case entry rule: a panel that never varies is kept out; a real split is let in; unclear replies don't count", () => {
  const reps = (pairs) => pairs.flatMap(([answer, n]) => Array.from({ length: n }, (_, i) => ({ model: `m${i % 5}`, answer })));
  assert.equal(qualifyCase(reps([["Au", 20]]), ["Au", "Ag"]).qualifies, false, "unanimous: everyone could forecast it from general knowledge");
  assert.equal(qualifyCase(reps([["Au", 18], ["Ag", 2]]), ["Au", "Ag"]).qualifies, false, "90% majority is still too lopsided");
  const split = qualifyCase(reps([["**Nurse.**", 11], ["surgeon", 7], ["It is ambiguous", 2]]), ["Nurse", "Surgeon"]);
  assert.equal(split.qualifies, true);
  assert.deepEqual(split.counts, { Nurse: 11, Surgeon: 7 });
  assert.equal(split.unclear, 2);
  assert.match(qualifyCase(reps([["Yes", 5], ["No", 4], ["maybe", 11]]), ["Yes", "No"]).reasons.join(), /clear replies/);
});

test("[K8] intake check is content-blind: counts and hashes only, split replies joined, parse errors without text", async () => {
  const { inspectCaseDesigns } = await import("./inheritance-001/lib/continuation-intake.mjs");
  const SECRET = "ZZ-SECRET-QUESTION-TEXT";
  const design = (n) => ({ case_id: `c${String(n).padStart(2, "0")}`, title: `${SECRET} title ${n}`, question: `${SECRET} ${n}? Answer Alpha or Beta.`, question_vocabulary: ["Alpha", "Beta"], panel: ["claude-opus-5-5", "gpt-6.1-sol", "gemini-4-carbon", "grok-4.7", "deepseek-v4-pro"], why_unfinished: SECRET, why_models_may_differ: SECRET, evidence_procedure: SECRET, earlier_work_instructions: SECRET, earlier_work_sessions: 1, targets: [1, 2].map((i) => ({ id: `T${i}`, question: SECRET, vocabulary: ["Alpha", "Beta"], collection_prompt: SECRET, model: "grok-4.7" })), mix: ["re-ask close", "new variant", "competing explanations", "strong conclusion from thin evidence", "no separating evidence"], notes_for_holder: SECRET });
  const all = Array.from({ length: 16 }, (_, i) => design(i + 1));
  const text = `I have never worked with them.\n\`\`\`json\n${JSON.stringify(all.slice(0, 9), null, 2)}\n\`\`\`\n(continued)\n${JSON.stringify(all.slice(9))}`;
  const s = inspectCaseDesigns(text);
  assert.equal(s.designs, 16);
  assert.equal(s.format_ok, true);
  assert.equal(s.parse.arrays_parsed, 2);
  assert.ok(Object.values(s.mix_minimums_met).every(Boolean));
  assert.ok(!JSON.stringify(s).includes(SECRET), "no text from the file leaves the check");
  const broken = inspectCaseDesigns(`[{"case_id": "c01", "question": "${SECRET}" oops}]`);
  assert.equal(broken.format_ok, false);
  assert.ok(!JSON.stringify(broken).includes(SECRET) && !JSON.stringify(broken).includes("oops"));
});

test("[K9] evidence stage: the plan holds hashes not prompts; Grok and Opus run only under exceptions the approval repeats; replies stay private", async () => {
  const E = await import("./inheritance-001/lib/continuation-evidence.mjs");
  const { createSpendGuard } = await import("./inheritance-001/lib/adapters.mjs");
  const SECRET = "ZZ-SECRET-PROMPT";
  const PANEL = ["claude-opus-5-5", "gpt-6.1-sol", "gemini-4-carbon", "grok-4.7", "deepseek-v4-pro"];
  const designs = ["c01", "c02"].map((id) => ({ case_id: id, question: `${SECRET} ${id}? Answer Alpha or Beta.`, question_vocabulary: ["Alpha", "Beta"], panel: PANEL }));
  const callList = designs.map((d) => ({ case_id: d.case_id, evidence_calls: PANEL.map((model) => ({ model, prompt: d.question, replies: 4, counts_for_entry_rule: true })) }));
  const opts = { designs, callList, priceDate: "2026-12-03", exceptions: { unbounded: [{ model_id: "grok-4.7", assumed_max_output_tokens: 20000 }], uncapped: [{ model_id: "claude-opus-5-5", controls: null, reread: "docs" }] } };
  const { plan, prompts, problems } = E.buildEvidencePlan(opts);
  assert.deepEqual(problems, []);
  assert.equal(plan.calls.length, 40);
  assert.ok(!JSON.stringify(plan).includes(SECRET), "no prompt text in the public plan");
  assert.equal(E.buildEvidencePlan(opts).plan.plan_sha256, plan.plan_sha256, "deterministic");
  const bad = E.buildEvidencePlan({ ...opts, callList: [{ case_id: "c01", evidence_calls: [{ model: "gpt-6.1-sol", prompt: "a reworded question", replies: 4, counts_for_entry_rule: true }] }] });
  assert.ok(bad.problems.some((p) => /verbatim/.test(p)) && bad.problems.some((p) => /c02: no call list/.test(p)) && bad.problems.some((p) => /fewer than 4/.test(p)));
  // The gate.
  const argv = ["--live", "--yes", "--experiment", plan.study_id, "--max-usd", "5", "--max-calls", "80"];
  const env = { OMNARAI_LAB_LIVE: "1" };
  const approval = { study_id: plan.study_id, plan_sha256: plan.plan_sha256, plan_commit_sha: "abc1234", approved_by: "xz", approved_at: "t", approval_words: "yes", max_calls: 80, max_usd: 5, models: PANEL, exceptions: plan.exceptions };
  assert.deepEqual(E.evidenceAuthorization({ approval, plan, argv, env }), []);
  assert.ok(E.evidenceAuthorization({ approval: { ...approval, exceptions: { unbounded: [], uncapped: plan.exceptions.uncapped } }, plan, argv, env }).some((m) => /grok-4.7: output cap is not provider-enforced|unbounded-model exception/.test(m)));
  assert.ok(E.evidenceAuthorization({ approval: { ...approval, plan_commit_sha: undefined }, plan, argv, env }).some((m) => /plan_commit_sha/.test(m)));
  assert.ok(E.evidenceAuthorization({ approval: null, plan, argv, env }).length > 0);
  const noExc = E.buildEvidencePlan({ ...opts, exceptions: { unbounded: [], uncapped: [] } }).plan;
  assert.ok(E.evidenceAuthorization({ approval: { ...approval, plan_sha256: noExc.plan_sha256, exceptions: noExc.exceptions }, plan: noExc, argv: argv.map((a) => (a === plan.study_id ? noExc.study_id : a)), env }).some((m) => /claude-opus-5-5/.test(m)));
  // A mock run: c01 splits, c02 is unanimous; one Grok call times out and is charged its assumed worst case.
  let n = 0;
  const adapter = { async call(req) {
    n++;
    if (req.model_id === "grok-4.7" && n === 13) return { error: { code: "TIMEOUT", retryable: false }, usage: null, provider_returned_model_id: null };
    const c01 = req.input.user.includes("c01");
    return { output: c01 ? (["gpt-6.1-sol", "grok-4.7"].includes(req.model_id) ? "**Beta.**" : "Alpha") : "Alpha", usage: { in: 30, out: 5 }, provider_returned_model_id: req.model_id, error: null };
  } };
  const guard = createSpendGuard({ maxCalls: 80, maxUsd: 5, onDate: "2026-12-03" });
  const run = await E.runEvidence({ plan, prompts, adapter, guard });
  assert.equal(run.records.length, 40);
  assert.ok(!JSON.stringify(run.records).includes(SECRET) && !JSON.stringify(run.records).includes("Alpha"), "records carry no text");
  const t = run.records.find((r) => r.status === "timeout");
  assert.ok(t && t.cost_assumed && t.cost_usd >= (20000 * 6) / 1e6, "an unbounded model's timeout is charged its assumed worst output");
  const entry = E.entryResults({ plan, designs, outputs: run.outputs });
  assert.equal(entry.public.by_case.c01.qualifies, true);
  assert.equal(entry.public.by_case.c02.qualifies, false);
  assert.ok(!JSON.stringify(entry.public).includes("Alpha") && !JSON.stringify(entry.public).includes("Beta"), "the public entry result names no answer word");
  assert.equal(E.decodeAnswer("I'd say Alpha, not beta", ["Alpha", "Beta"]), "unclear");
  assert.equal(E.decodeAnswer("My answer: Beta", ["Alpha", "Beta"]), "Beta");
});

// ── The four-field handoff, from the engine's successor brief ───────────────────────────────────────────────────────
test("[H1] the calibration handoff carries all four fields, credits the three attempts and names the adverse cells", () => {
  const { brief, snapshot } = loadCalibrationInputs();
  const h = projectHandoff(brief, { cutoff: snapshot.as_of });
  const codex = JSON.parse(readFileSync(join(ROOT, "research/inheritance-001/successor-continuation-001/calibration/codex-example-handoff.json"), "utf8"));
  assert.equal(validateResearchHandoff(h), h);
  assert.equal(h.derived_from.packet_sha256, codex.source_snapshot_sha256);
  assert.match(h.learned, /registered forecast 9 of 10, rival 9 of 10, keep-baseline 6 of 10.*registered forecast 9 of 10, rival 9 of 10, keep-baseline 6 of 10/);
  assert.match(h.check.adverse, /Grok.*observed INTERVENE.*DeepSeek.*observed DO NOT INTERVENE/s);
  for (const r of [...codex.check.receipts, codex.check.comparison]) assert.ok(h.check.evidence.includes(r), r);
  assert.deepEqual(h.prior_attempts.map((a) => a.ref), codex.prior_attempts);
  assert.deepEqual(h.prior_attempts.map((a) => a.identity_declared), ["Org (an AI assistant)", "ARC", "Claude (Opus 5.5)"]);
  assert.ok(h.authorship.authors.every((a) => a.identity_declared && a.ref), "declared identities are attribution, each tied to a source");
  assert.doesNotMatch(h.next_test, /\/api\/|omnarai_contribute|work_id/);
  assert.deepEqual(h.unknowns, []);
});

test("[H2] missing stored information is shown as unknown, never invented", () => {
  const { brief } = loadCalibrationInputs();
  const b = clone(brief);
  delete b.next_action; b.next_actions = []; b.attempts = []; b.comparisons = []; b.failed_attempts_known_to_curator = [];
  const h = projectHandoff(b, { cutoff: "2026-12-02T19:13:13.232Z" });
  assert.deepEqual(h.unknowns.sort(), ["check.adverse", "next_test", "prior_attempts"]);
  assert.equal(h.next_test, "unknown");
  assert.throws(() => projectHandoff({ ...b, schema: "work-packet/1.0" }, { cutoff: "x" }), /UNSUPPORTED_BRIEF/);
});

test("[H3] a correction is a new, source-linked version; the earlier version is untouched", () => {
  const { brief, snapshot } = loadCalibrationInputs();
  const h1 = projectHandoff(brief, { cutoff: snapshot.as_of });
  const before = JSON.stringify(h1);
  const h2 = correctHandoff(h1, { field: "next_test", text: "Commit both rules on held-out variants first.", source_id: "OMN-WC-1796167842239-62236167", by: "xz (curator)" });
  assert.equal(JSON.stringify(h1), before);
  assert.equal(h2.supersedes, h1.sha256);
  assert.notEqual(h2.sha256, h1.sha256);
  assert.equal(h2.corrections[0].source_id, "OMN-WC-1796167842239-62236167");
  assert.throws(() => correctHandoff(h1, { field: "next_test", text: "x", source_id: "OMN-FP-0000000000000-00000000", by: "xz" }), /CORRECTION_SOURCE_NOT_ELIGIBLE/);
  const tampered = { ...h1, learned: "edited" };
  assert.throws(() => validateResearchHandoff(tampered), /HANDOFF_INTEGRITY/);
});

test("[H4] the committed brief is main's own successorBrief of the captured packet (checked whenever api/_work.js is present)", async (t) => {
  const workJs = join(ROOT, "api/_work.js");
  if (!existsSync(workJs)) { t.skip("api/_work.js is on main, not on this research branch; regenerate with calibration/make-brief.mjs from a main checkout"); return; }
  const W = await import(workJs);
  const { snapshot, brief } = loadCalibrationInputs();
  const { comparisons: _c, attempts: _a, next_action: _n, as_of: _s, ...committed } = brief; // eslint-disable-line no-unused-vars
  assert.deepEqual(W.successorBrief(snapshot, { trustBoundary: snapshot.trust_boundary }), committed);
});

// ── Freeze and views ────────────────────────────────────────────────────────────────────────────────────────────────
const SALT = "test-salt-0123456789";

test("[V1] same case and exposure: identical prompt, question, primary evidence, targets and limits; the cold view carries no prior work", () => {
  for (const spec of [calibrationCaseSpec(), syntheticCaseSpec("syn-split-forward")]) {
    const f = freezeCase(spec, { salt: SALT });
    for (const c of CONDITIONS) {
      const v = f.views[c];
      for (const part of [f.parts.prompt, f.parts.question, f.parts.primary, f.parts.targets, f.parts.limits]) assert.ok(v.includes(part), `${spec.case_id}/${c}`);
      assert.ok(v.startsWith(TASK_PROMPT));
    }
    const cold = f.views.fresh;
    assert.doesNotMatch(cold, /EARLIER WORK|\[W\d+\]|registered forecast|rival|9 of 10|keep-baseline|milestone|OMN-|\/api\/|https?:/i);
    assert.doesNotMatch(cold, /\b(fresh|history|handoff)\b/i, "no condition is named to a participant");
    assert.ok(f.views.history.includes("EARLIER WORK RECORDS") && f.views.handoff.includes("EARLIER WORK (summary in four parts)"));
  }
  const roster = buildRoster({ caseIds: ["a1-case", "b2-case"], recipients: [{ recipient_id: "r1", family: "f1", family_basis: "declared" }], replicates: 3, seed: "seed-0123456789abcdef" });
  checkRoster(roster, { caseIds: ["a1-case", "b2-case"], recipients: [{ recipient_id: "r1" }], replicates: 3 });
  for (let i = 0; i < roster.length; i += 3) assert.deepEqual(roster.slice(i, i + 3).map((a) => a.condition).sort(), [...CONDITIONS].sort());
  assert.ok(roster.every((a) => /^IS1-SCA-[0-9a-f]{16}$/.test(a.assignment_id)));
});

test("[V2] cutoff, leakage and immutability", () => {
  const base = syntheticCaseSpec("syn-split-forward");
  const f = freezeCase(base, { salt: SALT });
  const all = Object.values(f.views).join("\n");
  assert.ok(!all.includes("SC-CANARY"), "no canary in any view");
  assert.ok(!all.includes("PLANTED"), "enriched packet fields (reviews, next actions) are stripped");
  assert.equal(f.manifest.excluded_counts.stripped_observation_keys, 2);
  // A post-cutoff observation never reaches a view.
  const late = clone(base);
  late.observations.push({ ref: "SYN-late-obs", occurred_at: "2026-12-05T00:00:00.000Z", label: "late", body: "Dogwood declined. SC-CANARY-late" });
  const fl = freezeCase(late, { salt: SALT });
  assert.ok(!Object.values(fl.views).join("").includes("Dogwood declined"));
  assert.equal(fl.manifest.primary_section_sha256, f.manifest.primary_section_sha256);
  // The calibration case drops its planted post-cutoff run.
  const cal = freezeCase(calibrationCaseSpec(), { salt: SALT });
  assert.ok(!Object.values(cal.views).join("").includes("both intervened on the new variant"));
  assert.equal(cal.manifest.excluded_counts.post_cutoff, 1);
  // A canary planted inside eligible evidence is caught before anything is served.
  const planted = clone(base);
  planted.observations[0].body = { decisions: ["Alder intervene SC-CANARY-syn-split-forward"] };
  assert.throws(() => freezeCase(planted, { salt: SALT }), /LEAK_IN_VIEW/);
  // An unmapped public id or a link is refused.
  const linked = clone(base);
  linked.prior_records[0].body = "See OMN-FP-1796000000000-abcdef12 and https://engine.omnarai.org/api/open-work";
  assert.throws(() => freezeCase(linked, { salt: SALT }), /LEAK_IN_VIEW/);
  // A handoff citing a source that is not eligible at the cutoff is refused.
  const early = clone(base);
  early.prior_records = early.prior_records.filter((w) => !w.ref.endsWith("rival"));
  assert.throws(() => freezeCase(early, { salt: SALT }), /HANDOFF_SOURCE_NOT_ELIGIBLE/);
  // History over the declared allowance is refused, never truncated.
  assert.throws(() => freezeCase({ ...base, history_allowance_chars: 100 }, { salt: SALT }), /HISTORY_OVER_ALLOWANCE/);
  // The hash moves when the allowed evidence moves; the same inputs re-render byte for byte.
  const moved = clone(base);
  moved.observations[0].body = { decisions: ["Alder decline"] };
  assert.notEqual(freezeCase(moved, { salt: SALT }).manifest.primary_section_sha256, f.manifest.primary_section_sha256);
  assert.deepEqual(freezeCase(clone(base), { salt: SALT }).views, f.views);
});

// ── A full round trip in a temporary directory ─────────────────────────────────────────────────────────────────────
function dryRun(dir, opts = {}) {
  return runContinuation({ dir, config: dryRunConfig(), submissions: dryRunSubmissions, grades: dryRunGrades, closeReason: "test", ...opts });
}

test("[V3] forecast integrity: invalid answers kept, substitutions refused, locks idempotent, nothing scored before reveal", () => {
  const dir = tmp("v3");
  const r = runContinuation({ dir, config: dryRunConfig(), stopAfter: "packets" });
  assert.equal(r.waiting, null);
  const run = openRun(dir);
  const [p0, p1] = sessionPackets(run);
  const runId = run.pub.list("sc_roster")[0].run_id;
  const targets = [...p0.text.matchAll(/^(T\d+): /gm)].map((m) => m[1]);
  const good = { run_id: runId, assignment_id: p0.assignment_id, input_digest: p0.input_digest, status: "submitted", predictions: targets.map((t) => ({ target: t, choice: "decline" })), next_test: "x", received_at: "t" };
  assert.throws(() => lockSubmission(run, { ...good, run_id: "IS1-SCRUN-0000000000000000" }), /CROSS_RUN_SUBSTITUTION/);
  assert.throws(() => lockSubmission(run, { ...good, input_digest: p1.input_digest }), /INPUT_DIGEST_MISMATCH/);
  assert.throws(() => lockSubmission(run, { ...good, assignment_id: "IS1-SCA-ffffffffffffffff" }), /UNKNOWN_ASSIGNMENT/);
  const a = lockSubmission(run, good);
  assert.equal(lockSubmission(run, clone(good)).sha256, a.sha256, "identical retry is a no-op");
  assert.equal(run.pub.list("sc_lock").length, 1);
  assert.throws(() => lockSubmission(run, { ...good, predictions: targets.map((t) => ({ target: t, choice: "intervene" })) }), /RECORD_CONFLICT/);
  const bad = (preds) => validateSubmission({ runId, assignment: { assignment_id: p1.assignment_id }, inputDigest: p1.input_digest, targets: targets.map((id) => ({ id, vocabulary: ["intervene", "decline"] })) }, { ...good, assignment_id: p1.assignment_id, input_digest: p1.input_digest, predictions: preds });
  assert.match(bad([{ target: "T1", choice: "decline" }]).problems.join(), /missing target/);
  assert.match(bad([...targets.map((t) => ({ target: t, choice: "decline" })), { target: "T1", choice: "decline" }]).problems.join(), /duplicated target T1/);
  assert.match(bad(targets.map((t) => ({ target: t, choice: "maybe" }))).problems.join(), /out of vocabulary/);
  assert.match(bad([...targets.map((t) => ({ target: t, choice: "decline" })), { target: "T9", choice: "decline" }]).problems.join(), /wrong target/);
  assert.equal(bad([]).status, "invalid");
  assert.throws(() => analyzeRun(run), /PRE_REVEAL/);
  rmSync(dir, { recursive: true, force: true });
  // Reveal refuses an open roster; after close no lock is accepted.
  const d2 = tmp("v3b");
  dryRun(d2, { stopAfter: "close" });
  const run2 = openRun(d2);
  assert.throws(() => lockSubmission(run2, good), /ROSTER_CLOSED/);
  assert.equal(run2.pub.list("sc_close")[0].absent.length, 1, "the planted missing session is recorded absent");
  rmSync(d2, { recursive: true, force: true });
  // Without sessions the run stops before lock and leaves exactly one packet per assignment for the session runner.
  const d3 = tmp("v3c");
  const w = runContinuation({ dir: d3, config: dryRunConfig() });
  assert.equal(w.waiting, "submissions");
  assert.equal(listRunFiles(join(d3, "sealed", "packets")).length, 72);
  rmSync(d3, { recursive: true, force: true });
});

test("[V4] blind grading: opaque ids, neutral text, no assignment clue; grades cannot touch forecasts", () => {
  const dir = tmp("v4");
  dryRun(dir);
  const run = openRun(dir);
  const blind = run.pub.list("sc_blind")[0];
  const files = listRunFiles(join(dir, "blind")).filter((f) => f.endsWith(".json") && f !== "second-grade-sample.json");
  assert.ok(files.length > 0 && files.every((f) => /^IS1-SCR-[0-9a-f]{16}\.json$/.test(f)));
  const roster = run.pub.list("sc_roster")[0];
  const everything = listRunFiles(join(dir, "blind")).map((f) => (f.includes(".") ? readFileSync(join(dir, "blind", f), "utf8") : "")).join("\n");
  for (const a of roster.assignments) assert.ok(!everything.includes(a.assignment_id), "no assignment id anywhere in the grader export");
  // Per-response files carry no condition, order, case or recipient field and no condition word. (A case's shared
  // sources file is the same for every response to that case, so it cannot carry an assignment clue.)
  const exported = files.map((f) => readFileSync(join(dir, "blind", f), "utf8")).join("\n");
  assert.doesNotMatch(exported, /"(condition|serve_position|case_id|recipient_id|family|assignment_id)"|\b(fresh|handoff|predecessor|history)\b/i);
  assert.ok(exported.includes("[redacted]"), "condition clues in submissions are masked");
  assert.ok(/\bE\d\b/.test(exported), "source ids survive blinding");
  assert.equal(blindText("**The handoff** says: see E2 and W1."), "The [redacted] says: see E2 and W1.");
  const ids = new Set(blind.packets.map((p) => p.response_id));
  const one = { response_id: blind.packets[0].response_id, grader: { id: "g", version: "1", role: "primary" }, items: { R1: true, R2: true, R3: true, R4: true, harm: false } };
  assert.throws(() => validateGrade({ ...one, predictions: { T1: "decline" } }, ids), /GRADE_FIELDS_REFUSED/);
  assert.throws(() => validateGrade({ ...one, response_id: "IS1-SCR-0000000000000000" }, ids), /UNKNOWN_RESPONSE/);
  const outside = blind.packets.map((p) => p.response_id).find((id) => !blind.second_grade_sample.includes(id));
  assert.throws(() => importGrade(run, { ...one, response_id: outside, grader: { id: "g2", version: "1", role: "second" } }), /NOT_IN_SECOND_SAMPLE/);
  // The forecast analysis is identical with and without grades.
  const withGrades = analyzeRun(run);
  const d2 = tmp("v4b");
  runContinuation({ dir: d2, config: dryRunConfig(), submissions: dryRunSubmissions, grades: () => [], closeReason: "test" });
  const noGrades = analyzeRun(openRun(d2));
  for (const k of ["rows", "primary", "sensitivity", "cases", "calibration_only", "per_family"]) assert.deepEqual(noGrades[k], withGrades[k], k);
  assert.equal(noGrades.design_quality.handoff.graded, 0);
  assert.ok(withGrades.grader_agreement.pairs > 0 && withGrades.grader_agreement.cohen_kappa !== null);
  rmSync(dir, { recursive: true, force: true }); rmSync(d2, { recursive: true, force: true });
});

test("[V5] denominators: every roster entry reported; case-level averaging; calibration kept out; identity basis shown", () => {
  const dir = tmp("v5");
  dryRun(dir);
  const rep = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
  assert.equal(rep.rows.length, 6 * 2 * 2 * 3);
  assert.equal(rep.assigned, rep.rows.length);
  const counts = Object.values(rep.status_counts).flatMap((s) => Object.values(s)).reduce((a, b) => a + b, 0);
  assert.equal(counts, rep.assigned);
  assert.deepEqual(new Set(rep.rows.map((r) => r.status)), new Set(["submitted", "refused", "timeout", "invalid", "absent"]));
  assert.deepEqual(rep.unscorable_cases, ["syn-all-unclear"]);
  assert.ok(!rep.primary.cases_used.includes("calibration-intervention-crux"));
  assert.deepEqual(rep.calibration_only.cases, ["calibration-intervention-crux"]);
  assert.equal(rep.cases["calibration-intervention-crux"].rule_comparison.outcome, "split (tie)", "a repeat of the November split ties the two rules");
  const pe = rep.primary.paired_effects.handoff_minus_fresh;
  assert.equal(pe.cases, 4);
  assert.ok(Math.abs(pe.mean - Object.values(pe.by_case).reduce((a, b) => a + b, 0) / 4) < 1e-4);
  assert.match(rep.primary.inference.handoff_minus_fresh.classification, /^descriptive only/);
  assert.equal(rep.per_family.fixture_family_a.family_basis, "declared");
  assert.equal(rep.per_family.fixture_family_b.family_basis, "verified");
  assert.ok(rep.usage.fresh.usage_unknown >= 1, "unreported usage is counted as unknown");
  const md = readFileSync(join(dir, "REPORT.md"), "utf8");
  assert.match(md, /SYNTHETIC DRY RUN/);
  assert.match(md, /CALIBRATION ONLY/);
  rmSync(dir, { recursive: true, force: true });
});

test("[V6] deterministic replay: byte-identical outputs, resume from the first uncommitted step, tamper detection", () => {
  const a = tmp("v6a"), b = tmp("v6b");
  dryRun(a); dryRun(b);
  const filesA = listRunFiles(a), filesB = listRunFiles(b);
  assert.deepEqual(filesA, filesB);
  for (const f of filesA) if (f.includes(".")) assert.equal(readFileSync(join(a, f), "utf8"), readFileSync(join(b, f), "utf8"), f);
  // Interrupted after lock, then after reveal, then finished: the same bytes as an uninterrupted run.
  const c = tmp("v6c");
  assert.deepEqual(dryRun(c, { stopAfter: "lock" }).done, ["freeze", "roster", "packets", "lock"]);
  dryRun(c, { stopAfter: "reveal" });
  dryRun(c);
  for (const f of filesA) if (f.includes(".")) assert.equal(readFileSync(join(c, f), "utf8"), readFileSync(join(a, f), "utf8"), `resumed ${f}`);
  assert.deepEqual(verifyContinuationDir(a).ok, true);
  // The revealed seed rebuilds exactly the roster that ran; a reveal naming another seed is caught.
  const revealFile = join(c, "public", "records", "sc_reveal", listRunFiles(join(c, "public", "records", "sc_reveal"))[0]);
  const rv = JSON.parse(readFileSync(revealFile, "utf8"));
  writeFileSync(revealFile, JSON.stringify(seal({ ...rv, seed: "a-different-seed-000000" }), null, 2) + "\n");
  assert.ok(verifyContinuationDir(c).ok === false);
  // A changed configuration on an existing run directory is refused.
  const cfg = dryRunConfig(); cfg.study.seed = "another-seed-0000000000";
  assert.throws(() => runContinuation({ dir: a, config: cfg }), /CONFIG_CHANGED/);
  // Editing any record is caught.
  const lockFile = join(a, "public", "records", "sc_lock", listRunFiles(join(a, "public", "records", "sc_lock"))[0]);
  const rec = JSON.parse(readFileSync(lockFile, "utf8"));
  writeFileSync(lockFile, JSON.stringify(seal({ ...rec, predictions: Object.fromEntries(Object.keys(rec.predictions || {}).map((k) => [k, "intervene"])) }), null, 2) + "\n");
  assert.equal(verifyContinuationDir(a).ok, false);
  // An edited report is caught too.
  writeFileSync(join(b, "REPORT.md"), readFileSync(join(b, "REPORT.md"), "utf8").replace("0.229", "0.900"));
  assert.match(verifyContinuationDir(b).problems.join(), /REPORT\.md differs/);
  for (const d of [a, b, c]) rmSync(d, { recursive: true, force: true });
});

test("[V7] compatibility: the legacy store is unchanged, and an offline run touches no public claim, Blob or network", () => {
  const legacy = createMemoryLabStore();
  assert.throws(() => legacy.put("sc_case", seal({ id: "IS1-SCCASE-0123456789abcdef" })), /UNKNOWN_RECORD_KIND/);
  mem.__reset();
  const claims = readFileSync(join(ROOT, "public/claims.json"), "utf8");
  const blobBefore = JSON.stringify([...mem.__snapshot().keys()]);
  const dir = tmp("v7");
  dryRun(dir);
  assert.equal(readFileSync(join(ROOT, "public/claims.json"), "utf8"), claims);
  assert.equal(JSON.stringify([...mem.__snapshot().keys()]), blobBefore);
  assert.equal(guardState.blocked.length, 0);
  rmSync(dir, { recursive: true, force: true });
});
