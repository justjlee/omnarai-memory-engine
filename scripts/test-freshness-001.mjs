// Hermetic tests for the Freshness 001 harness (no keys, no network, no spend).
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-freshness-001.mjs
//
// What we pin: the instrument IS Utility v2's (same objects, not copies); the old arm is v2's 13 Nov answers
// byte-for-byte; each arm shows the peers it should; the judges' X/Y order is seeded and the first/second mapping
// is right in BOTH orders; the registered verdict rules (registration §4), including "ruled out" and "not
// testable"; the reading table; the identity check; the study-day gate; and THE $30 HALT. r3 adds: the Holm family of
// ten with the calibrated bounded-advantage test; failed instances imputed both ways; interleaved stages; the byte
// bound on input and the halt on any call billed above its reservation.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as core from "./lib/freshness-001-core.mjs";
import * as v2 from "./lib/utility-v2-core.mjs";
import { createRunner, loadQuestions, analyseRun, readJsonl, judgesFile } from "./lib/freshness-001-run.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "fr1-"));
const sha = (s) => createHash("sha256").update(s).digest("hex");
const KEYS = { ANTHROPIC_API_KEY: "k", OPENAI_API_KEY: "k", GEMINI_API_KEY: "k", XAI_API_KEY: "k", DEEPSEEK_API_KEY: "k" };
const STUDY_NOW = () => new Date("2026-12-13T12:00:00Z");

// ── the instrument is Utility v2's ─────────────────────────────────────────────
test("panel, judges, request settings, prompts and parsing are Utility v2's own objects", () => {
  for (const k of ["CONSUMERS", "JUDGE_ORDER", "B_PEERS", "LOW", "CAPS", "ANSWER_SYS", "REVISE_SYS", "JUDGE_SYS", "MEMBER_SYSTEM", "placeboUser", "treatmentUser", "judgeUser", "buildRequest", "parseReply", "parseVerdict", "instanceVerdict", "signTestUpper", "holm", "peersForA", "peersForB"]) {
    assert.equal(core[k], v2[k], `${k} must be v2's, not a copy`);
  }
  assert.equal(core.N_QUESTIONS, 24); assert.equal(core.CEILING_USD, 30); assert.equal(core.AGREEMENT_GATE, 0.6);
});
test("comparisons and the single Holm family are the registered ones (after the design review)", () => {
  assert.deepEqual(core.COMPARISONS.map((c) => `${c.id}:${c.first}>${c.second}`), [
    "F:old_vs_placebo:old>placebo", "F:new_vs_old:new>old", "G:current_vs_placebo:current>placebo", "G:current_vs_stored:current>stored",
  ]);
  assert.equal(core.FAMILY.length, 8); assert.equal(core.FAMILY_SIZE, 8);
  assert.equal(core.DELTA, 0.1); assert.equal(core.PROBE_GO_USD, 25);
  assert.equal(core.KAPPA, undefined, "r4: the calibrated bounded-advantage test is withdrawn");
  // Exact t quantiles (r5), including small df where r2–r4's expansion was poor: t(0.95; 1) = tan(0.45π).
  assert.ok(Math.abs(core.tQuantile95(1) - Math.tan(0.45 * Math.PI)) < 1e-8);
  assert.ok(Math.abs(core.tQuantile95(2) - 2.919985580) < 1e-8 && Math.abs(core.tQuantile95(23) - 1.713871528) < 1e-8 && Math.abs(core.tQuantile95(10) - 1.812461123) < 1e-8);
});
test("prices: Gemini 4 at its December price on the study day; others as v2", () => {
  assert.deepEqual(core.priceOf("gemini-4-carbon"), [4, 20]);
  assert.deepEqual(core.priceOf("gpt-6.1-sol"), [2, 10]);
  assert.equal(core.costUsd("claude-opus-5-5", 1e6, 1e6), 24);
});

// ── the old arm ────────────────────────────────────────────────────────────────
test("the frozen old answers are v2's 13 Nov answers byte-for-byte, 120 of them, every hash intact", () => {
  const frozen = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/freshness-001/old-answers.json"), "utf8"));
  const src = fs.readFileSync(path.join(ROOT, frozen.source.main), "utf8");
  assert.equal(sha(src), frozen.source.main_sha256, "the source file is the one frozen");
  const rows = src.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(frozen.count, 120);
  for (const r of rows) assert.equal(frozen.answers[r.qid][r.model_id].text, r.text);
  assert.deepEqual(core.checkFrozen(frozen.answers), []);
  assert.deepEqual(core.checkFrozen(frozen.probe), []);
  const Q = loadQuestions(ROOT);
  assert.deepEqual(Object.keys(frozen.answers).sort(), Q.B.map((q) => q.id).sort(), "old answers cover exactly F's questions");
  assert.ok(frozen.probe[Q.probe.id], "the probe question's old answers are frozen too");
  const tampered = structuredClone(frozen.answers); const q0 = Object.keys(tampered)[0]; const m0 = Object.keys(tampered[q0])[0];
  tampered[q0][m0].text += " ";
  assert.deepEqual(core.checkFrozen(tampered), [`${q0} ${m0}`]);
});
test("each consumer sees the four other labs' old answers, in v2's order", () => {
  const frozen = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/freshness-001/old-answers.json"), "utf8"));
  const qid = Object.keys(frozen.answers)[0];
  for (const c of core.CONSUMERS) {
    const peers = core.peersOld(frozen.answers[qid], c.lab);
    assert.equal(peers.length, 4);
    assert.ok(!peers.some((p) => core.B_PEERS.find((b) => b.label === p.label).lab === c.lab));
    assert.deepEqual(peers.map((p) => p.label), core.B_PEERS.filter((b) => b.lab !== c.lab).map((b) => b.label));
  }
});

// ── seeded order ───────────────────────────────────────────────────────────────
test("X/Y order is seeded, reproducible, differs from v2's, and is roughly balanced", () => {
  const Q = loadQuestions(ROOT);
  let x = 0, n = 0, sameAsV2 = 0;
  for (const c of core.COMPARISONS) for (const q of (c.substudy === "F" ? Q.B : Q.A)) for (const m of core.CONSUMERS) {
    const a = core.firstIsX(c.id, q.id, m.model_id);
    assert.equal(a, core.firstIsX(c.id, q.id, m.model_id));
    x += a; n++;
    if (a === v2.treatmentIsX(v2.SEED, c.substudy === "F" ? "B" : "A", q.id, m.model_id)) sameAsV2++;
  }
  assert.equal(n, 864);
  assert.ok(x / n > 0.44 && x / n < 0.56, `first is X in ${x} of ${n}`);
  assert.ok(sameAsV2 / n < 0.6 && sameAsV2 / n > 0.4, "the seed is new, not v2's");
});

// ── verdict rules (registration §4, revised after the design review) ─────────────────
// Build instances so that, for each (comparison, tier), `firstQs` questions are won by the first arm, `secondQs` by
// the second, and the rest tied; judges agree fully unless `agree` is false.
function synth(spec) {
  const out = [];
  const tierModels = { flagship: core.CONSUMERS.filter((c) => c.tier === "flagship"), small: core.CONSUMERS.filter((c) => c.tier === "small") };
  for (const [cell, { firstQs, secondQs, agree = true }] of Object.entries(spec)) {
    const [comparison, tier] = cell.split("|");
    const ms = tierModels[tier];
    for (let q = 0; q < 24; q++) {
      const winner = q < firstQs ? "first" : q < firstQs + secondQs ? "second" : null;
      ms.forEach((m, i) => {
        let v = winner ?? (i % 2 ? "first" : "second");
        if (!winner && ms.length % 2 && i === ms.length - 1) v = "tie";
        const overalls = agree ? [v, v, v] : ["first", "second", "tie"];
        out.push({ comparison, qid: `Q${q}`, model_id: m.model_id, tier, status: "ok", verdict: agree ? v : "tie", overalls, votes: overalls.map((o) => ({ overall: o })) });
      });
    }
  }
  return out;
}
const full = (over = {}) => ({
  "F:old_vs_placebo|flagship": { firstQs: 19, secondQs: 5 }, "F:old_vs_placebo|small": { firstQs: 22, secondQs: 0 },
  "F:new_vs_old|flagship": { firstQs: 8, secondQs: 8 }, "F:new_vs_old|small": { firstQs: 8, secondQs: 8 },
  "G:current_vs_placebo|flagship": { firstQs: 18, secondQs: 3 }, "G:current_vs_placebo|small": { firstQs: 18, secondQs: 2 },
  "G:current_vs_stored|flagship": { firstQs: 20, secondQs: 2 }, "G:current_vs_stored|small": { firstQs: 19, secondQs: 3 }, ...over,
});
const cell = (r, k) => r.cells.find((x) => x.cell === k);
test("one Holm family of eight exact sign tests; every cell carries a Holm p", () => {
  const r = core.analyse(synth(full()));
  assert.equal(r.cells.length, 8);
  for (const c of r.cells) assert.ok(c.p_holm >= c.p_one_sided && c.p_holm <= 1);
  assert.deepEqual(r.cells.map((c) => c.p_holm), core.holm(r.cells.map((c) => c.p_one_sided)));
});
test("archive still helps → the narrow 'not needed' statement; a tie between new and old is NOT a no-advantage verdict", () => {
  const r = core.analyse(synth(full()));
  assert.equal(cell(r, "F:old_vs_placebo|flagship").verdict, "Supported");
  assert.match(r.statements.flagship[0], /Same-day elicitation was not needed/);
  // 8 vs 8 with 8 tied: score 0, but the upper bound is far above DELTA → Inconclusive, never "no advantage".
  const nvo = cell(r, "F:new_vs_old|flagship");
  assert.equal(nvo.score, 0); assert.ok(nvo.score_upper_95 > core.DELTA);
  assert.equal(nvo.verdict, "Inconclusive");
  assert.match(r.statements.flagship[1], /no claim either way/);
});
test("r4: even a tight bound gives no 'no advantage' verdict; it is reported as a description", () => {
  // Every question an exact tie between consumers (score 0 everywhere, zero spread): the bound equals the score.
  const r = core.analyse(synth(full({ "F:new_vs_old|flagship": { firstQs: 0, secondQs: 0 } })));
  const nvo = cell(r, "F:new_vs_old|flagship");
  assert.equal(nvo.score_upper_95, 0);
  assert.equal(nvo.verdict, "Inconclusive");
  assert.match(r.statements.flagship[1], /no claim either way.*descriptive only, not a test/);
});
test("degenerate cells: all questions tied → Inconclusive (not 'Not supported'); no usable instance → Indeterminate", () => {
  const r = core.analyse(synth(full({ "G:current_vs_stored|small": { firstQs: 0, secondQs: 0 } })));
  const c = cell(r, "G:current_vs_stored|small");
  assert.equal(c.firstQs + c.secondQs, 0); assert.equal(c.verdict, "Inconclusive");
  const none = synth(full()).filter((x) => !(x.comparison === "G:current_vs_stored" && x.tier === "small"));
  const c2 = cell(core.analyse(none), "G:current_vs_stored|small");
  assert.equal(c2.questions_with_data, 0); assert.equal(c2.agreement, null); assert.equal(c2.score_upper_95, null); assert.equal(c2.verdict, "Indeterminate");
  const oneQ = synth(full()).filter((x) => !(x.comparison === "G:current_vs_stored" && x.tier === "small" && x.qid !== "Q0"));
  assert.equal(cell(core.analyse(oneQ), "G:current_vs_stored|small").score_upper_95, null, "one question: no bound");
});
test("the two extreme imputations cover EVERY assignment of failed instances (random mixed assignments)", () => {
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let checked = 0, confirmed = 0;
  for (let trial = 0; trial < 60; trial++) {
    // Random cells near the decision boundaries, then fail a random 2–25% of instances.
    const spec = {};
    for (const k of core.FAMILY) { const f = Math.floor(rnd() * 20), sec = Math.floor(rnd() * (24 - f)); spec[k] = { firstQs: f, secondQs: Math.min(sec, 24 - f) }; }
    const base = synth(spec);
    const rate = 0.02 + rnd() * 0.23;
    const inst = base.map((x) => (rnd() < rate ? { comparison: x.comparison, qid: x.qid, model_id: x.model_id, tier: x.tier, status: "failed", failed_arm: "judging" } : x));
    const r = core.analyse(inst);
    for (let a = 0; a < 15; a++) {
      const assigned = inst.map((x) => (x.status === "ok" ? x : { ...x, status: "ok", verdict: ["first", "second", "tie"][Math.floor(rnd() * 3)], overalls: [], votes: [] }));
      const cells = core.verdictCells(assigned);
      r.cells.forEach((c, i) => {
        checked++;
        if (c.verdict.startsWith("Not confirmatory")) return;
        confirmed++;
        assert.equal(cells[i].verdict, c.verdict, `trial ${trial}: ${c.cell} would read ${cells[i].verdict} under a mixed assignment`);
      });
    }
  }
  assert.ok(confirmed > 1000, `${confirmed} of ${checked} confirmatory verdicts checked`);
});
test("failed instances can never decide a verdict: imputed both ways, it must not change", () => {
  // G current vs placebo, flagship: 18 questions to 3. Fail every instance of 12 questions the first arm won.
  const base = synth(full());
  const failedQs = new Set(Array.from({ length: 12 }, (_, i) => `Q${i}`));
  const inst = base.map((x) => (x.comparison === "G:current_vs_placebo" && x.tier === "flagship" && failedQs.has(x.qid) ? { comparison: x.comparison, qid: x.qid, model_id: x.model_id, tier: x.tier, status: "failed", failed_arm: "judging" } : x));
  const r = core.analyse(inst);
  const c = cell(r, "G:current_vs_placebo|flagship");
  assert.equal(c.failed, 60);
  assert.equal(c.verdict_if_failed_first, "Supported");
  assert.notEqual(c.verdict_if_failed_second, "Supported");
  assert.equal(c.verdict, "Not confirmatory (failed instances could change it)");
  assert.ok(c.verdict_observed);
  assert.match(r.statements.flagship[2], /Not confirmatory/);
  // One failed instance that cannot matter leaves every verdict as it was.
  const one = base.map((x, i) => (i === 0 ? { ...x, status: "failed", failed_arm: "judging" } : x));
  const r1 = core.analyse(one), r0 = core.analyse(base);
  assert.deepEqual(r1.cells.map((c) => c.verdict), r0.cells.map((c) => c.verdict));
});
test("new clearly beats old → 'Re-elicited answers better', worded without attributing it to time", () => {
  const r = core.analyse(synth(full({ "F:new_vs_old|flagship": { firstQs: 21, secondQs: 1 } })));
  assert.equal(cell(r, "F:new_vs_old|flagship").verdict, "Re-elicited answers better");
  assert.match(r.statements.flagship[1], /Resampling, silent provider updates and elapsed time are not separated/);
});
test("the primary F contrast is reported even when the archive no longer helps (no 'not testable')", () => {
  const r = core.analyse(synth(full({ "F:old_vs_placebo|flagship": { firstQs: 10, secondQs: 10 }, "F:old_vs_placebo|small": { firstQs: 6, secondQs: 6 }, "F:new_vs_old|flagship": { firstQs: 21, secondQs: 1 } })));
  assert.equal(cell(r, "F:new_vs_old|flagship").verdict, "Re-elicited answers better");
  assert.match(r.statements.flagship[0], /did not win more questions than re-examination alone on this run\. This is a description, not a finding/);
  assert.equal(cell(r, "F:old_vs_placebo|flagship").verdict, core.NOT_SUPPORTED);
  const r3 = core.analyse(synth(full({ "F:old_vs_placebo|flagship": { firstQs: 12, secondQs: 8 } })));
  assert.equal(cell(r3, "F:old_vs_placebo|flagship").verdict, "Inconclusive");
  assert.match(r3.statements.flagship[0], /not settled by this run/);
  assert.equal(r.instrument_check.suspect, true);
});
test("G statements say only what each comparison shows", () => {
  const r = core.analyse(synth(full()));
  assert.match(r.statements.flagship[2], /does not by itself prevent/);
  assert.match(r.statements.flagship[3], /Model generation, elicitation prompt and age are not separated/);
  const r2 = core.analyse(synth(full({ "G:current_vs_placebo|flagship": { firstQs: 3, secondQs: 18 } })));
  assert.match(r2.statements.flagship[2], /a description, not a finding that they do not help, and it does not establish a question-set explanation/);
});
test("judges below the agreement gate → Indeterminate", () => {
  const r = core.analyse(synth(full({ "F:new_vs_old|flagship": { firstQs: 8, secondQs: 8, agree: false } })));
  assert.equal(cell(r, "F:new_vs_old|flagship").verdict, "Indeterminate");
});
test("an incomplete run gets no confirmatory verdict, and keeps every estimate", () => {
  const r = core.analyse(synth(full()), { complete: false });
  assert.equal(r.statements, null);
  for (const c of r.cells) { assert.equal(c.verdict, "Not confirmatory (incomplete run)"); assert.ok(c.verdict_if_complete); assert.ok(c.score != null); }
  // r6 (round-5 re-check found the summary was built before this gate): no summary may carry an affirmative verdict.
  const affirmative = /^(Supported|Re-elicited answers better)$/;
  for (const t of ["flagship", "small"]) for (const v of Object.values(r.tiers[t])) assert.equal(v, "Not confirmatory (incomplete run)");
  assert.ok(!JSON.stringify({ tiers: r.tiers, statements: r.statements }).match(/"(Supported|Re-elicited answers better)"/));
  assert.equal(r.instrument_check.suspect, true, "an incomplete run cannot pass the instrument check");
  // …while the same data, complete, does carry them (so the test can fail).
  const rc = core.analyse(synth(full()));
  assert.ok(Object.values(rc.tiers.flagship).some((v) => affirmative.test(v)));
});

// ── identity check ──────────────────────────────────────────────────────────────
test("a peer resolving differently from 13 Nov changes F's wording, and is reported", () => {
  const expected = Object.fromEntries(core.B_PEERS.map((p) => [p.model_id, p.model_id]));
  const rows = core.B_PEERS.map((p) => ({ role: "peer (FRONTIER_COUNCIL settings)", model_id: p.model_id, resolved: p.model_id === "gpt-6.1-sol" ? "gpt-6.1-sol-2026-12-05" : p.model_id }));
  const id = core.identityCheck(rows, expected);
  assert.equal(id.all_same, false);
  assert.equal(id.peers.find((p) => p.model_id === "gpt-6.1-sol").same, false);
  assert.match(core.analyse(synth(full()), { identity: id }).f_wording, /nominally matched/);
  assert.equal(core.identityCheck(rows.map((r) => ({ ...r, resolved: r.model_id })), expected).all_same, true);
});

// ── the pipeline, with a fake provider that knows which arm it is answering ───────────────
// Elicitation replies carry NEWMARK; consumer revisions say which peers they saw; the judge prefers by a fixed order.
function fakeTransport({ prefer = ["REV-new", "REV-current", "REV-old", "REV-stored", "REV-placebo"], usageOut = 300, onCall = () => {} } = {}) {
  let calls = 0;
  const fn = async ({ url, body, method }) => {
    calls++; onCall({ url, body });
    if (method === "GET") return { status: 200, json: { data: core.CONSUMERS.concat(core.JUDGE_ORDER).map((m) => ({ id: m.model_id })) } };
    const system = body.system ?? body.messages?.[0]?.content ?? body.systemInstruction?.parts?.[0]?.text ?? "";
    const user = body.messages?.at(-1)?.content ?? body.contents?.[0]?.parts?.[0]?.text ?? "";
    let text;
    if (system === core.JUDGE_SYS) {
      const X = user.split("REVISION_X:\n")[1].split("\n\nREVISION_Y:")[0], Y = user.split("REVISION_Y:\n")[1];
      const rank = (t) => prefer.findIndex((p) => t.includes(p));
      const w = rank(X) < rank(Y) ? "X" : "Y";
      text = JSON.stringify({ surfaces_new: w, calibration: w, overall: w, reason: "r" });
    } else if (system === core.MEMBER_SYSTEM) text = `NEWMARK peer answer to: ${user.slice(0, 40)}`;
    else if (system === core.REVISE_SYS) {
      text = !user.includes("Other AI models answered") ? "REV-placebo" : user.includes("NEWMARK") ? (user.includes("PhilPapers") || /PP20|experts disagree/.test(user) ? "REV-new" : "REV-current") : user.includes("OLDMARK") ? "REV-old" : "REV-stored";
    } else text = "A cold answer of about two hundred words.";
    const inTok = Math.ceil(JSON.stringify(body).length / 4);
    if (url.includes("anthropic")) return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: inTok, output_tokens: usageOut } } };
    if (url.includes("googleapis")) return { status: 200, json: { modelVersion: url.split("/models/")[1].split(":")[0], candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: inTok, candidatesTokenCount: usageOut, thoughtsTokenCount: 0 } } };
    return { status: 200, json: { model: body.model, choices: [{ finish_reason: "stop", message: { content: text } }], usage: { prompt_tokens: inTok, completion_tokens: usageOut, total_tokens: inTok + usageOut } } };
  };
  fn.count = () => calls;
  return fn;
}
const oldMap = (Q) => Object.fromEntries(Q.B.map((q) => [q.id, Object.fromEntries(core.B_PEERS.map((p) => [p.model_id, { text: `OLDMARK ${p.label} on ${q.id}` }]))]));

async function runSmall(dir, transport, nQ = 2) {
  const Q = loadQuestions(ROOT);
  const runner = createRunner({ runDir: dir, keys: KEYS, transport, backoffMs: 0, now: STUDY_NOW });
  const B = Q.B.slice(0, nQ), A = Q.A.slice(0, nQ), OLD = oldMap(Q);
  // The registered run's own path (registration §8, r3): each stage interleaves both sub-studies / all comparisons.
  const [eF, eG] = await runner.elicitAll([{ questions: B, file: runner.F("elicitation-F-new.jsonl") }, { questions: A, file: runner.F("elicitation-G-current.jsonl") }]);
  const em = { F: runner.elicitedMap(eF), G: runner.elicitedMap(eG) };
  await runner.consumersAll([
    { substudy: "F", questions: B, peersFor: { old: (q, lab) => core.peersOld(OLD[q.id], lab), new: (q, lab) => core.peersForB(em.F[q.id], lab) }, file: runner.F("consumers-F.jsonl") },
    { substudy: "G", questions: A, peersFor: { stored: (q, lab) => core.peersForA(q, lab), current: (q, lab) => core.peersForB(em.G[q.id], lab) }, file: runner.F("consumers-G.jsonl") },
  ]);
  const qText = Object.fromEntries([...Q.A, ...Q.B].map((q) => [q.id, q.question]));
  await runner.judgesAll(core.COMPARISONS.map((c) => ({ comparisonId: c.id, instances: readJsonl(runner.F(`consumers-${c.substudy}.jsonl`)), questionText: (qid) => qText[qid], file: runner.F(judgesFile(c.id)) })));
  return runner;
}
test("each arm shows the right peers, and judging maps first/second correctly in BOTH X/Y orders", async () => {
  const dir = tmp();
  await runSmall(dir, fakeTransport());
  for (const S of ["F", "G"]) for (const r of readJsonl(path.join(dir, `consumers-${S}.jsonl`))) {
    assert.equal(r.status, "ok");
    const [t1, t2] = core.SUBSTUDIES[S].treatments;
    assert.equal(r.arms.placebo, "REV-placebo");
    assert.equal(r.arms[t1], `REV-${t1}`, `${S} ${t1}`);
    assert.equal(r.arms[t2], `REV-${t2}`, `${S} ${t2}`);
    assert.equal(r.peers_shown[t1].length, 4); assert.equal(r.peers_shown[t2].length, 4);
  }
  let sawX = 0, sawY = 0;
  for (const c of core.COMPARISONS) for (const j of readJsonl(path.join(dir, judgesFile(c.id)))) {
    assert.equal(j.status, "ok"); assert.equal(j.verdict, "first", `${c.id} ${j.qid} ${j.model_id} (firstIsX ${j.firstIsX})`);
    j.firstIsX ? sawX++ : sawY++;
  }
  assert.ok(sawX > 0 && sawY > 0, "both orders were exercised");
  // Reverse the judge's taste: the second arm must now win every comparison.
  const dir2 = tmp();
  await runSmall(dir2, fakeTransport({ prefer: ["REV-placebo", "REV-stored", "REV-old", "REV-current", "REV-new"] }));
  for (const c of core.COMPARISONS) for (const j of readJsonl(path.join(dir2, judgesFile(c.id)))) assert.equal(j.verdict, "second", c.id);
});
test("a finished (fake) run analyses end to end and resumes without new calls", async () => {
  const dir = tmp(); const t = fakeTransport();
  await runSmall(dir, t);
  const res = analyseRun(dir, { nQuestions: 2 });
  assert.equal(res.cells.length, 8);
  assert.equal(res.instances_total, 4 * 2 * 9);
  assert.equal(res.complete, true, JSON.stringify(res.completeness));
  assert.equal(analyseRun(dir).complete, false, "against the registered 24 questions, 2 are incomplete");
  const before = t.count();
  await runSmall(dir, t);
  assert.equal(t.count(), before, "every stage resumes: nothing is asked twice");
});
test("within each stage the sub-studies and comparisons are interleaved, not run one after the other", async () => {
  const seq = [];
  const Q = loadQuestions(ROOT);
  const B = new Set(Q.B.map((q) => q.question)), A = new Set(Q.A.map((q) => q.question));
  const t = fakeTransport({ onCall: ({ body }) => {
    const system = body.system ?? body.messages?.[0]?.content ?? body.systemInstruction?.parts?.[0]?.text ?? "";
    const user = body.messages?.at(-1)?.content ?? body.contents?.[0]?.parts?.[0]?.text ?? "";
    if (system === core.MEMBER_SYSTEM) seq.push({ stage: "elicit", set: B.has(user) ? "F" : A.has(user) ? "G" : "?" });
    if (system === core.ANSWER_SYS) seq.push({ stage: "consumer", set: [...B].some((q) => user.includes(q)) ? "F" : "G" });
  } });
  await runSmall(tmp(), t, 3);
  for (const stage of ["elicit", "consumer"]) {
    const sets = seq.filter((x) => x.stage === stage).map((x) => x.set);
    assert.ok(!sets.includes("?"));
    const switches = sets.slice(1).filter((s, i) => s !== sets[i]).length;
    assert.ok(switches >= 3, `${stage}: the order switches between F and G ${switches} times`);
  }
});
test("spend: input bounded by bytes, and a call billed above its reservation halts the run", async () => {
  const body = { messages: [{ role: "user", content: "é漢😀".repeat(100) }] };
  assert.ok(core.inputTokenBound(body) >= Buffer.byteLength(body.messages[0].content, "utf8"));
  assert.ok(core.inputTokenBound(body) > Math.ceil(JSON.stringify(body).length / 3), "the byte bound is stricter than v2's 3 characters per token");
  const dir = tmp();
  const runner = createRunner({ runDir: dir, keys: KEYS, transport: fakeTransport({ usageOut: 50000 }), backoffMs: 0, now: STUDY_NOW });
  await runner.callModel(core.CONSUMERS[0], { system: "s", user: "u", cap: 100 });
  assert.equal(runner.guard.halted, true);
  assert.equal(runner.guard.overruns.length, 1);
  await assert.rejects(runner.callModel(core.CONSUMERS[0], { system: "s", user: "u", cap: 100 }), core.HaltError);
  runner.saveSpend();
  const again = createRunner({ runDir: dir, keys: KEYS, transport: fakeTransport(), backoffMs: 0, now: STUDY_NOW });
  assert.equal(again.guard.overruns.length, 1, "the overrun is kept in spend.json");
  await assert.rejects(again.callModel(core.CONSUMERS[0], { system: "s", user: "u", cap: 100 }), core.HaltError);
});
test("no paid call starts before the study day", async () => {
  const runner = createRunner({ runDir: tmp(), keys: KEYS, transport: fakeTransport(), backoffMs: 0, now: () => new Date("2026-12-12T23:59:00Z") });
  await assert.rejects(runner.callModel(core.CONSUMERS[0], { system: "s", user: "u", cap: 10 }), /may not start before 2026-12-13/);
});
test("preflight records each peer's resolved id against 13 Nov", async () => {
  const runner = createRunner({ runDir: tmp(), keys: KEYS, transport: fakeTransport(), backoffMs: 0, now: STUDY_NOW });
  const r = await runner.preflight(Object.fromEntries(core.B_PEERS.map((p) => [p.model_id, p.model_id])));
  assert.equal(r.all_pass, true);
  assert.equal(r.identity.all_same, true);
});

// ── THE $30 HALT ───────────────────────────────────────────────────────────────
test("THE $30 HALT: no call starts that could pass $30, the run never overshoots, and stays halted", async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "spend.json"), JSON.stringify({ spent_usd: 29.2, calls: 0, no_usage: 0, by_model: {} }));
  const t = fakeTransport({ usageOut: 2900 });
  await assert.rejects(runSmall(dir, t, 24), core.HaltError);
  const spend = JSON.parse(fs.readFileSync(path.join(dir, "spend.json"), "utf8"));
  assert.equal(spend.halted, true);
  assert.ok(spend.spent_usd <= 30, `spent ${spend.spent_usd}`);
  const n = t.count();
  await assert.rejects(runSmall(dir, t, 24), core.HaltError);
  assert.equal(t.count(), n, "a halted run directory makes no further calls");
});
