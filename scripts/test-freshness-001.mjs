// Hermetic tests for the Freshness 001 harness (no keys, no network, no spend).
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-freshness-001.mjs
//
// What we pin: the instrument IS Utility v2's (same objects, not copies); the old arm is v2's 13 Nov answers
// byte-for-byte; each arm shows the peers it should; the judges' X/Y order is seeded and the first/second mapping
// is right in BOTH orders; the registered verdict rules (registration §4), including "ruled out" and "not
// testable"; the reading table; the identity check; the study-day gate; and THE $30 HALT.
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
test("comparisons and the primary family are the registered ones", () => {
  assert.deepEqual(core.COMPARISONS.map((c) => `${c.id}:${c.first}>${c.second}:${c.role}`), [
    "F:new_vs_old:new>old:primary", "F:old_vs_placebo:old>placebo:replication",
    "G:current_vs_placebo:current>placebo:primary", "G:stored_vs_placebo:stored>placebo:replication",
  ]);
  assert.deepEqual(core.PRIMARY_CELLS, ["F:new_vs_old|flagship", "F:new_vs_old|small", "G:current_vs_placebo|flagship", "G:current_vs_placebo|small"]);
  assert.equal(core.RULED_OUT_FRACTION, 0.5);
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

// ── verdict rules (registration §4) ──────────────────────────────────────────────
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
  "F:new_vs_old|flagship": { firstQs: 8, secondQs: 8 }, "F:new_vs_old|small": { firstQs: 8, secondQs: 8 },
  "F:old_vs_placebo|flagship": { firstQs: 19, secondQs: 5 }, "F:old_vs_placebo|small": { firstQs: 22, secondQs: 0 },
  "G:current_vs_placebo|flagship": { firstQs: 18, secondQs: 3 }, "G:current_vs_placebo|small": { firstQs: 18, secondQs: 2 },
  "G:stored_vs_placebo|flagship": { firstQs: 2, secondQs: 22 }, "G:stored_vs_placebo|small": { firstQs: 4, secondQs: 11 }, ...over,
});
test("freshness ruled out + current helps → 'who answered, not when'", () => {
  const r = core.analyse(synth(full()));
  assert.equal(r.tiers.flagship.F, "Freshness ruled out");
  assert.equal(r.tiers.flagship.G, "Supported");
  assert.match(r.reading.flagship, /^Who answered/);
  const c = r.cells.find((x) => x.cell === "F:new_vs_old|flagship");
  assert.equal(c.margin, 0); assert.equal(c.ruled_out_threshold, 0.5 * 14 / 24);
  assert.equal(r.cells.find((x) => x.cell === "G:stored_vs_placebo|flagship").verdict, "Refuted");
  assert.equal(r.instrument_check.suspect, false);
});
test("new clearly beats old → freshness supported (Holm across the four primaries)", () => {
  const r = core.analyse(synth(full({ "F:new_vs_old|flagship": { firstQs: 20, secondQs: 2 } })));
  assert.equal(r.tiers.flagship.F, "Freshness supported");
  assert.match(r.reading.flagship, /^Time of writing matters/);
  assert.ok(r.cells.find((x) => x.cell === "F:new_vs_old|flagship").p_holm < 0.05);
});
test("a gain above half the replication's margin but not significant → Inconclusive, never 'ruled out'", () => {
  // threshold = ½ × 14/24 = 7/24; new−old margin 8/24 is above it, and 12 vs 4 is not significant after Holm.
  const r = core.analyse(synth(full({ "F:new_vs_old|flagship": { firstQs: 12, secondQs: 4 } })));
  assert.equal(r.tiers.flagship.F, "Inconclusive");
  assert.match(r.reading.flagship, /^No reading/);
});
test("the November effect does not come back → Not testable, and the small tier flags the instrument", () => {
  const r = core.analyse(synth(full({ "F:old_vs_placebo|flagship": { firstQs: 10, secondQs: 10 }, "F:old_vs_placebo|small": { firstQs: 6, secondQs: 6 } })));
  assert.equal(r.tiers.flagship.F, "Not testable");
  assert.equal(r.instrument_check.suspect, true);
});
test("judges below the agreement gate → Indeterminate", () => {
  const r = core.analyse(synth(full({ "F:new_vs_old|flagship": { firstQs: 8, secondQs: 8, agree: false } })));
  assert.equal(r.tiers.flagship.F, "Indeterminate");
});
test("ruled out + current does not help on Atlas questions → 'the question set'", () => {
  const r = core.analyse(synth(full({ "G:current_vs_placebo|flagship": { firstQs: 5, secondQs: 15 } })));
  assert.equal(r.tiers.flagship.G, "Refuted");
  assert.match(r.reading.flagship, /^The question set/);
});
test("replications are outside the Holm family; the primaries carry Holm p", () => {
  const r = core.analyse(synth(full()));
  for (const c of r.cells) assert.equal(c.family === "primary", core.PRIMARY_CELLS.includes(c.cell));
  for (const c of r.cells.filter((x) => x.family === "replication")) assert.equal(c.p_holm, null);
});

// ── identity check ──────────────────────────────────────────────────────────────
test("a peer resolving differently from 13 Nov changes F's wording, and is reported", () => {
  const expected = Object.fromEntries(core.B_PEERS.map((p) => [p.model_id, p.model_id]));
  const rows = core.B_PEERS.map((p) => ({ role: "peer (FRONTIER_COUNCIL settings)", model_id: p.model_id, resolved: p.model_id === "gpt-6.1-sol" ? "gpt-6.1-sol-2026-12-05" : p.model_id }));
  const id = core.identityCheck(rows, expected);
  assert.equal(id.all_same, false);
  assert.equal(id.peers.find((p) => p.model_id === "gpt-6.1-sol").same, false);
  assert.equal(core.analyse(synth(full()), { identity: id }).wording, "time and model version together");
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
  const em = { F: runner.elicitedMap(await runner.elicit(B, runner.F("elicitation-F-new.jsonl"))), G: runner.elicitedMap(await runner.elicit(A, runner.F("elicitation-G-current.jsonl"))) };
  await runner.consumers("F", B, { old: (q, lab) => core.peersOld(OLD[q.id], lab), new: (q, lab) => core.peersForB(em.F[q.id], lab) }, runner.F("consumers-F.jsonl"));
  await runner.consumers("G", A, { stored: (q, lab) => core.peersForA(q, lab), current: (q, lab) => core.peersForB(em.G[q.id], lab) }, runner.F("consumers-G.jsonl"));
  const qText = Object.fromEntries([...Q.A, ...Q.B].map((q) => [q.id, q.question]));
  for (const c of core.COMPARISONS) await runner.judges(c.id, readJsonl(runner.F(`consumers-${c.substudy}.jsonl`)), (qid) => qText[qid], runner.F(judgesFile(c.id)));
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
  const res = analyseRun(dir);
  assert.equal(res.cells.length, 8);
  assert.equal(res.instances_total, 4 * 2 * 9);
  const before = t.count();
  await runSmall(dir, t);
  assert.equal(t.count(), before, "every stage resumes: nothing is asked twice");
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
