// helpers: test-score.mjs at c19057e, lines 11-117 (through `const byArm`), `import test` removed, local imports absolute, one export line
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, cpSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as T from "/home/claude/repo/research/open-work/correction-relay/task.mjs";
import { practiceSet } from "/home/claude/repo/research/open-work/correction-relay/cli.mjs";
import * as S from "/home/claude/repo/research/open-work/correction-relay/score.mjs";

const HERE = "/home/claude/repo/research/open-work/correction-relay";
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

export { T, S, SET, STRATS, record, practiceSet, B };
