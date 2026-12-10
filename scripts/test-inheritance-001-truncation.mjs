// Inheritance Study 001 — stop reasons, truncation grading and thinking-budget telemetry.
// HERMETIC: in-memory Blob loader, no key, no network, $0.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-truncation.mjs
//
// [Q] provider stop reason and thinking tokens are captured · [G] a cut-off reply is "truncated", not "no program"/"abstain" ·
// [K] the pinned verifier and oracle are untouched · [U] a full run: new grades, the opt-out, old runs unaffected
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseProviderResponse } from "./inheritance-001/lib/adapters.mjs";
import { callTelemetry, callLogRecord, stopBlock, programFenceState, gradeTruncatedProducer, gradeTruncatedConsumer, isTruncatedStop, THINKING_WARN_SHARE } from "./inheritance-001/lib/stop.mjs";
import { makeArtifact, foldArtifactState } from "./inheritance-001/lib/artifacts.mjs";
import { verifyArtifact, VERIFIER } from "./inheritance-001/lib/verify.mjs";
import { ORACLE } from "./inheritance-001/lib/oracle.mjs";
import { buildPlan } from "./inheritance-001/lib/plan.mjs";
import { validateRecord } from "./inheritance-001/lib/schemas.mjs";
import { runStudy } from "./inheritance-001/lib/runner.mjs";
import { analyze } from "./inheritance-001/lib/analyze.mjs";
import { createMockAdapter } from "./inheritance-001/lib/mock-model.mjs";
import { demoStudy } from "./inheritance-001/fixtures/worlds.mjs";

const T = "2026-12-05T00:00:00.000Z";
const ok = (provider, json, headers = {}) => parseProviderResponse(provider, { status: 200, headers, json, duration_ms: 5 });

// ── [Q] capture ──────────────────────────────────────────────────────────────────────────────
test("[Q1] every provider's stop reason and thinking tokens reach provider_response_metadata", () => {
  const an = ok("anthropic", { model: "claude-sonnet-5-5", stop_reason: "max_tokens", content: [{ type: "text", text: "x" }], usage: { input_tokens: 10, output_tokens: 99 } });
  assert.equal(an.provider_response_metadata.stop_reason, "max_tokens");
  assert.equal(an.provider_response_metadata.thinking_tokens, null, "Anthropic does not report thinking apart from output_tokens");
  const oa = ok("openai", { model: "gpt-6.1-sol", choices: [{ message: { content: "" }, finish_reason: "length" }], usage: { prompt_tokens: 5, completion_tokens: 100, completion_tokens_details: { reasoning_tokens: 100 } } });
  assert.equal(oa.provider_response_metadata.finish_reason, "length");
  assert.equal(oa.provider_response_metadata.thinking_tokens, 100);
  assert.equal(oa.usage.out, 100, "OpenAI completion_tokens already includes reasoning");
  const xa = ok("xai", { model: "grok-x", choices: [{ message: { content: "a" }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 40, completion_tokens_details: { reasoning_tokens: 60 } } });
  assert.equal(xa.provider_response_metadata.thinking_tokens, 60);
  assert.equal(xa.usage.out, 100);
  const ds = ok("deepseek", { model: "deepseek-x", choices: [{ message: { content: "a" }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 7 } });
  assert.equal(ds.provider_response_metadata.thinking_tokens, 0);
  const gi = ok("gemini", { model: "gemini-4-carbon", status: "incomplete", steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text: "cut" }] }], usage: { total_input_tokens: 9, total_output_tokens: 300, total_thought_tokens: 4200 } });
  assert.equal(gi.provider_response_metadata.finish_reason, "incomplete");
  assert.equal(gi.provider_response_metadata.thinking_tokens, 4200);
  assert.equal(gi.usage.out, 4500, "Gemini's cap counts thinking: billed output = output + thought");
  const gg = ok("gemini", { modelVersion: "gemini-x", candidates: [{ content: { parts: [{ text: "t" }] }, finishReason: "MAX_TOKENS" }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 10, thoughtsTokenCount: 90 } });
  assert.equal(gg.provider_response_metadata.finish_reason, "MAX_TOKENS");
  assert.equal(gg.provider_response_metadata.thinking_tokens, 90);
});

test("[Q2] truncation stops, per provider; a normal stop or a refusal is not truncation", () => {
  for (const s of ["max_tokens", "length", "MAX_TOKENS", "incomplete", "model_context_window_exceeded"]) assert.equal(isTruncatedStop(s), true, s);
  for (const s of ["end_turn", "stop", "STOP", "completed", "refusal", "tool_use", null, undefined]) assert.equal(isTruncatedStop(s), false, String(s));
});

test("[Q3] telemetry: truncated from the stop reason; billed output at the cap only when no stop reason came back; the mock never", () => {
  const cut = ok("gemini", { model: "g", status: "incomplete", steps: [], usage: { total_input_tokens: 1, total_output_tokens: 300, total_thought_tokens: 4200 } });
  const t = callTelemetry({ result: cut, cap: 4500 });
  assert.equal(t.truncated, true); assert.equal(t.truncated_basis, "stop_reason");
  assert.equal(t.thinking_tokens, 4200); assert.equal(t.visible_tokens, 300); assert.equal(t.cap_used, 1);
  assert.deepEqual(t.warnings, ["TRUNCATED_AT_OUTPUT_CAP", "THINKING_USED_MOST_OF_BUDGET"]);
  const done = callTelemetry({ result: ok("openai", { model: "m", choices: [{ message: { content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 50 } }), cap: 4500 });
  assert.equal(done.truncated, false); assert.deepEqual(done.warnings, []);
  const noStop = { provider_returned_model_id: "x", usage: { in: 1, out: 4500 }, provider_response_metadata: {}, error: null };
  const inferred = callTelemetry({ result: noStop, cap: 4500 });
  assert.equal(inferred.truncated, true); assert.equal(inferred.truncated_basis, "usage_at_cap"); assert.ok(inferred.warnings.includes("NO_STOP_REASON"));
  assert.equal(callTelemetry({ result: { ...noStop, provider_response_metadata: { mock: true } }, cap: 4500 }).truncated, false);
  const err = callTelemetry({ result: { error: { code: "TIMEOUT" }, usage: null }, cap: 4500 });
  assert.equal(err.truncated, false); assert.equal(err.cap_used, null);
});

test("[Q4] the thinking warning fires at the documented share and not below it", () => {
  assert.equal(THINKING_WARN_SHARE, 0.8);
  const r = (thought) => ok("gemini", { model: "g", status: "completed", steps: [], usage: { total_input_tokens: 1, total_output_tokens: 100, total_thought_tokens: thought } });
  assert.ok(callTelemetry({ result: r(3600), cap: 4500 }).warnings.includes("THINKING_USED_MOST_OF_BUDGET"));
  assert.ok(!callTelemetry({ result: r(3599), cap: 4500 }).warnings.includes("THINKING_USED_MOST_OF_BUDGET"));
});

test("[Q5] the call-log line keeps Pilot 002's keys in order and adds truncated, thinking_tokens, cap_used, warnings", () => {
  const result = ok("anthropic", { model: "claude-sonnet-5-5", stop_reason: "refusal", content: [], usage: { input_tokens: 10, output_tokens: 3 }, stop_details: { type: "refusal", category: "cyber" } });
  const line = callLogRecord({ n: 7, at: T, req: { tracing_id: "T-1", model_id: "claude-sonnet-5-5", max_output_tokens: 1000 }, result });
  assert.deepEqual(Object.keys(line), ["n", "at", "tracing_id", "model_id", "max_output_tokens", "returned", "error", "usage", "stop", "stop_details", "duration_ms", "truncated", "thinking_tokens", "cap_used", "warnings"]);
  assert.equal(line.stop, "refusal"); assert.equal(line.stop_details.category, "cyber"); assert.equal(line.truncated, false);
  assert.equal(line.cap_used, 0.003);
  const err = callLogRecord({ n: 8, at: T, req: { tracing_id: "T-2", model_id: "m", max_output_tokens: 10 }, result: { error: { code: "HTTP_500" }, usage: null } });
  assert.equal(err.error, "HTTP_500"); assert.equal(err.truncated, false); assert.equal(err.stop, null);
});

// ── [G] grading ──────────────────────────────────────────────────────────────────────────────
const { study } = demoStudy({ world: "positive-shared", resamples: 100 });
const { tasks } = buildPlan(study);
const sealedIndex = new Map(tasks.map((t) => [t.public.id, t.sealed]));
const work0 = tasks.find((t) => t.public.role === "work" && t.public.generation === 0);
const art = (text) => makeArtifact({ studyId: study.study_id, generation: 0, producer: { provider: "mock", model_id_requested: "mock-gamma-1", model_id_returned: "mock-gamma-1" }, source: { task_id: work0.public.id, family_id: work0.public.family_id }, text, createdAt: T });
const evalOf = (a) => verifyArtifact(a, sealedIndex, { recordedAt: T });
const CUT = { truncated: true, truncated_basis: "stop_reason", stop: "incomplete", thinking_tokens: 4200, cap: 4500 };
const NOCUT = { truncated: false };
const goodProgram = JSON.stringify(sealedIndex.get(work0.public.id).program);

test("[G1] cut before the fence, or inside it: 'truncated', not 'inconclusive (NO_PROGRAM)'; sealed, schema-valid, not inheritable", () => {
  for (const [text, where] of [["Let me think about the shift step by step. First the examples", /before any program fence/], ["Method note.\n```program\n[{\"op\":\"rev", /inside the program fence/]]) {
    const a = art(text);
    const base = evalOf(a);
    assert.equal(base.status, "inconclusive", "the pinned verifier still says inconclusive");
    const g = gradeTruncatedProducer(base, a, CUT);
    assert.equal(g.status, "truncated");
    assert.match(g.detail, /^TRUNCATED_AT_OUTPUT_CAP/); assert.match(g.detail, where); assert.match(g.detail, /thinking 4200 of the 4500-token cap/);
    assert.match(g.scope_note, /not the same as a note with no program/i);
    assert.deepEqual(validateRecord("evaluation", g), []);
    assert.equal(g.id, base.id); assert.equal(g.artifact_sha256, base.artifact_sha256); assert.deepEqual(g.verifier, base.verifier);
    assert.equal(foldArtifactState(a, [g]).state, "unverifiable", "fail closed, like inconclusive");
    assert.equal(gradeTruncatedProducer(base, a, NOCUT).status, "inconclusive", "same reply, finished: still no program");
  }
});

test("[G2] a cut-off reply that still holds a complete, checkable program is verified as before; a complete bad fence is not blamed on the cap", () => {
  const withProgram = art(`Method note.\n\`\`\`program\n${goodProgram}\n\`\`\`\nAnd then I was going to explain why but`);
  const e = evalOf(withProgram);
  assert.equal(e.status, "passed");
  assert.equal(gradeTruncatedProducer(e, withProgram, CUT), e, "returned unchanged");
  const badFence = art("Method note.\n```program\nnot json at all\n```\nand then it ran on");
  assert.equal(programFenceState(badFence.content.text), "closed");
  assert.equal(gradeTruncatedProducer(evalOf(badFence), badFence, CUT).status, "inconclusive");
  const wrong = art("Method note.\n```program\n[{\"op\":\"reverse\"},{\"op\":\"double\"}]\n```");
  assert.equal(gradeTruncatedProducer(evalOf(wrong), wrong, CUT).status, "failed", "a wrong program stays failed");
});

test("[G3] consumer: cut off with no <answer> is 'truncated' and still scores 0; an answer that arrived keeps its grade", () => {
  assert.deepEqual(gradeTruncatedConsumer({ outcome: "abstain", score: 0 }, CUT), { outcome: "truncated", score: 0 });
  assert.deepEqual(gradeTruncatedConsumer({ outcome: "abstain", score: 0 }, NOCUT), { outcome: "abstain", score: 0 });
  assert.deepEqual(gradeTruncatedConsumer({ outcome: "pass", score: 1 }, CUT), { outcome: "pass", score: 1 });
  assert.deepEqual(gradeTruncatedConsumer({ outcome: "fail", score: 0 }, CUT), { outcome: "fail", score: 0 });
  assert.equal(stopBlock(NOCUT), null);
  assert.deepEqual(stopBlock({ stop: "max_tokens", truncated: true, thinking_tokens: null, cap_used: 1 }), { stop_reason: "max_tokens", truncated: true, thinking_tokens: null, cap_used: 1 });
});

// ── [K] pinned code ──────────────────────────────────────────────────────────────────────────
test("[K1] the verifier and oracle hashes that Pilot 001/002 pinned are unchanged by this fix", () => {
  assert.equal(VERIFIER.code_sha256, "245e4132b2dbee461883b6b36521cc38c00f3f9e7476b25cab5640b4b9f05ff1");
  assert.equal(ORACLE.code_sha256, "e7d8195a92f782f40698fbfdef9d9ab1f8190a2aed56a037e949a2d742403c25");
});

// ── [U] a whole run ──────────────────────────────────────────────────────────────────────────
// Wrap the mock so that one producer family and one consumer are "cut off at the cap" the way a Gemini thinking budget does.
function cuttingAdapter(mockWorld) {
  const inner = createMockAdapter(mockWorld);
  return { ...inner, async call(req) {
    const r = await inner.call(req);
    if (r.error) return r;
    const cutProducer = req.tracing_id.startsWith("P-") && req.model_id === "mock-gamma-1";
    const cutConsumer = req.tracing_id.startsWith("T-") && req.model_id === "mock-alpha-1";
    if (!cutProducer && !cutConsumer) return r;
    return { ...r, output: "Working through it carefully, first the examples", usage: { in: r.usage.in, out: req.max_output_tokens }, provider_response_metadata: { finish_reason: "incomplete", thinking_tokens: req.max_output_tokens - 20 } };
  } };
}
async function runCut(params = {}) {
  const { study: st, mockWorld } = demoStudy({ world: "positive-shared", resamples: 100 });
  st.params = { ...st.params, ...params };
  return runStudy({ study: st, adapter: cuttingAdapter(mockWorld) });
}
const finish = (r) => analyze({ study: r.store.list("study")[0], plan: { plan_sha256: r.plan.plan_sha256 }, trials: r.store.list("trial"), snapshots: r.store.list("snapshot"), artifacts: r.store.list("artifact"), evaluations: r.store.list("evaluation"), runs: [r.run] }).report;

test("[U1] a run with cut-off replies records 'truncated' apart from no-program/abstain, schema-valid, with the stop on each trial", async () => {
  const r = await runCut();
  const evals = r.store.list("evaluation");
  const trunc = evals.filter((e) => e.status === "truncated");
  assert.ok(trunc.length > 0, "producer notes cut at the cap are graded truncated");
  assert.ok(trunc.every((e) => /^TRUNCATED_AT_OUTPUT_CAP: cut off before any program fence/.test(e.detail)));
  assert.equal(r.run.counters.producer_truncated, trunc.length);
  assert.ok(!evals.some((e) => e.status === "inconclusive" && /NO_PROGRAM/.test(e.detail) && trunc.some((t) => t.artifact_id === e.artifact_id)));
  const trials = r.store.list("trial");
  const cutT = trials.filter((t) => t.consumer.model_id_requested === "mock-alpha-1");
  assert.ok(cutT.length > 0 && cutT.every((t) => t.outcome === "truncated" && t.score === 0), "every cut-off consumer reply is truncated and scored 0");
  assert.ok(cutT.every((t) => t.call.stop?.truncated === true && t.call.stop.stop_reason === "incomplete" && t.call.stop.thinking_tokens > 0 && t.call.stop.cap_used === 1));
  assert.equal(r.run.counters.trials_truncated, cutT.length);
  assert.ok(trials.filter((t) => t.consumer.model_id_requested !== "mock-alpha-1").every((t) => t.outcome !== "truncated" && t.call.stop === undefined), "complete replies carry no stop block");
  for (const rec of [...evals, ...trials]) assert.deepEqual(validateRecord(rec.schema_version.endsWith("trial/0.1") ? "trial" : "evaluation", rec), []);
  const rep = finish(r);
  assert.ok(Object.values(rep.missingness.outcome_counts).some((o) => o.truncated > 0), "outcome_counts lists truncated apart from abstain");
  assert.match(rep.missingness.policy.truncated, /scored 0/);
  const vbg = rep.ratchet.verification_by_generation ?? rep.verification_by_generation;
  assert.ok(vbg.some((v) => v.truncated > 0), "producer verification table lists truncated apart from inconclusive");
});

test("[U2] params.truncation_grading:false restores the old labels exactly (opt-out for a study registered under the old rule)", async () => {
  const r = await runCut({ truncation_grading: false });
  assert.ok(!r.store.list("evaluation").some((e) => e.status === "truncated"));
  assert.ok(!r.store.list("trial").some((t) => t.outcome === "truncated"));
  assert.ok(r.store.list("trial").some((t) => t.outcome === "abstain"), "cut-off consumer replies are abstain again");
  assert.equal(r.run.counters.producer_truncated, undefined);
});

test("[U3] an ordinary offline run (no stop information) is unchanged: no truncated grade, no stop block, no new counters", async () => {
  const { study: st, mockWorld } = demoStudy({ world: "positive-shared", resamples: 100 });
  const r = await runStudy({ study: st, adapter: createMockAdapter(mockWorld) });
  assert.ok(!r.store.list("evaluation").some((e) => e.status === "truncated"));
  assert.ok(r.store.list("trial").every((t) => t.outcome !== "truncated" && t.call.stop === undefined));
  assert.equal(r.run.counters.producer_truncated, undefined); assert.equal(r.run.counters.trials_truncated, undefined);
  const rep = finish(r);
  assert.equal(rep.missingness.policy.truncated, undefined);
});
