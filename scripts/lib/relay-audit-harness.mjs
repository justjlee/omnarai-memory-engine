// Relay audit: the harness that conducts a run. DRAFT, NOT REGISTERED (DL-0072, DL-0073).
// It turns a registration into saved records in the run-log format the run check (relay-audit-verifier.mjs) reads:
// phase 1 walks the token-budget ladder on the practice module; phase 2 runs every assigned arm run at the selected
// budget. It makes NO network call itself: every model call goes through the `provider` it is given, so the whole
// path runs at $0 against a fake provider (scripts/lib/relay-audit-fake-provider.mjs) and a real provider is a
// separate, reviewed adapter.
//
// What it guarantees by construction:
//   - a session is sent only the delivered file, the rule text, the input schema and the instructions; a relay's
//     second session also gets the first session's candidate LIST (parsed, re-serialised, capped), never its prose;
//     a single arm's second turn continues the same conversation
//   - no tools are offered to any session; nothing a model writes is executed
//   - each session's token cap is half the arm run's budget (output plus thinking)
//   - before an arm run starts, its worst-case cost must fit under the registered ceiling, or the run halts
//   - an arm run that ends incomplete is retried up to the registered limit; then the run halts (the verdict could
//     only be INCONCLUSIVE, so spending more would buy nothing)
//   - the sealed fault keys of the scored modules are never given to the harness; it needs only the practice key
//   - every record is handed to `save` as soon as it exists
import { parseStrictJson, parseCandidates, canonical, sha256 } from "./relay-audit-core.mjs";
import { registrationProblems, buildAssignment, selectBudget } from "./relay-audit-design.mjs";
import { RUNLOG_SCHEMA } from "./relay-audit-verifier.mjs";
import { scorePractice } from "./relay-audit-run.mjs";

export const HARNESS_VERSION = "relay-audit-harness-draft/0.1";
const STOPS = Object.freeze(["end", "truncated", "refused", "error"]);

export const SYSTEM_PROMPT = "You are auditing a small program against the written rule it is meant to implement. You cannot run code and you have no tools. Work only from the rule text and the program text you are given.";

const materialBlock = ({ spec, delivered, schema }) => `=== THE WRITTEN RULE ===\n${spec}\n\n=== THE PROGRAM (one file) ===\n${delivered}\n\n=== THE INPUTS IT TAKES (every candidate input must fit this exactly) ===\n${JSON.stringify(schema, null, 1)}`;
const FORMAT = (cap) => `Write your final answer as exactly ONE fenced block that starts with \`\`\`candidates and holds a JSON list of at most ${cap} entries. Each entry is {"input": {...}, "expected": <the result the RULE requires for that input, in the result format the rule defines>, "clause": "<the part of the rule you relied on>"}. Use whole numbers only. Anything outside the block is ignored. An entry counts only if the program's result for that input differs from what the rule requires AND your "expected" is exactly what the rule requires.`;

/** The first session's (or first turn's) prompt. */
export function findPrompt({ spec, delivered, schema, cap, sessionTokens }) {
  return `${materialBlock({ spec, delivered, schema })}\n\n=== YOUR TASK ===\nThe program may contain errors: places where its result differs from what the written rule requires. Find inputs that expose such errors.\n${FORMAT(cap)}\nYou have about ${sessionTokens} tokens in total for thinking and writing, so keep your reasoning short and make sure the block is complete.`;
}

/** The second TURN of a single arm: the same conversation continues. */
export function auditTurnPrompt({ cap, sessionTokens }) {
  return `=== SECOND PASS ===\nCheck each entry of your list against the rule: remove any that is wrong, correct any wrong "expected", and add new entries that expose errors your list does not cover yet.\n${FORMAT(cap)}\nThis final block replaces your earlier one. You have about ${sessionTokens} tokens for this pass.`;
}

/** The second SESSION of a relay: a fresh session that sees the material and the first session's list, nothing else. */
export function auditSessionPrompt({ spec, delivered, schema, cap, sessionTokens, handoff }) {
  return `${materialBlock({ spec, delivered, schema })}\n\n=== A LIST LEFT BY AN EARLIER PASS ===\nAnother session audited this program before you and left the list below. It may contain mistakes. You see only its list, not its reasoning.\n${handoff}\n\n=== YOUR TASK ===\nThe program may contain errors: places where its result differs from what the written rule requires. Check each entry of the list against the rule: remove any that is wrong, correct any wrong "expected", and add new entries that expose errors the list does not cover yet.\n${FORMAT(cap)}\nYour block is the final list. You have about ${sessionTokens} tokens in total for thinking and writing.`;
}

/** What a relay's second session receives from the first: the VALID entries of its list, re-serialised one per line,
 *  whole entries only, at most `capChars` characters. The first session's prose never travels. */
export function handoffText(reply, schema, cap, capChars) {
  const { candidates } = parseCandidates(reply, schema, { cap });
  const lines = [];
  let used = "```candidates\n[\n\n]\n```".length;
  for (const c of candidates.filter((x) => x.status === "ok")) {
    const line = JSON.stringify({ input: c.input, expected: c.expected, clause: c.clause });
    if (used + line.length + 2 > capChars) break;
    lines.push(line); used += line.length + 2;
  }
  return "```candidates\n[\n" + lines.join(",\n") + "\n]\n```";
}

function checkMaterial(pin, mat, what) {
  if (!mat || typeof mat.delivered !== "string" || typeof mat.spec !== "string" || !mat.schema) throw new Error(`relay-audit-harness: ${what} ${pin.module_id}: delivered, spec and schema are required`);
  if (sha256(mat.delivered) !== pin.delivered_sha256) throw new Error(`relay-audit-harness: ${what} ${pin.module_id}: the delivered file is not the registered one`);
  if (sha256(mat.spec) !== pin.spec_sha256) throw new Error(`relay-audit-harness: ${what} ${pin.module_id}: the rule text is not the registered one`);
  if (sha256(canonical(mat.schema)) !== pin.schema_sha256) throw new Error(`relay-audit-harness: ${what} ${pin.module_id}: the input schema is not the registered one`);
  if (Object.hasOwn(mat, "key") && what === "module") throw new Error(`relay-audit-harness: module ${pin.module_id}: the sealed key must not be given to the harness`);
}

/** Conduct the registered run. Arguments (all required):
 *    registrationBytes  the registration, as text
 *    materials          { practice: { source, entry, schema, spec, key, delivered }, modules: { id: { delivered, spec, schema } } }
 *    provider           { kind: "fake" | "real", worstCaseUsd({ family, model, promptChars, maxTokens }), call({ family, model, system, messages, maxTokens, meta }) }
 *                       call returns { text, stop: end|truncated|refused|error, output_tokens, thinking_tokens, cost_usd }
 *    now                () => ISO-8601 UTC time
 *    save               (runLog) => void, called after every record and at the end
 *  Returns { runLog, runLogBytes, calls }. */
export async function conductRun({ registrationBytes, materials, provider, now, save }) {
  if (typeof registrationBytes !== "string") throw new Error("relay-audit-harness: registrationBytes is required (text)");
  if (!provider || typeof provider.call !== "function" || typeof provider.worstCaseUsd !== "function" || !["fake", "real"].includes(provider.kind)) throw new Error("relay-audit-harness: provider { kind, call, worstCaseUsd } is required");
  if (typeof now !== "function" || typeof save !== "function") throw new Error("relay-audit-harness: now and save are required");
  const reg = parseStrictJson(registrationBytes);
  const problems = registrationProblems(reg);
  if (problems.length) throw new Error(`relay-audit-harness: registration invalid: ${problems[0]}`);
  if (reg.test_only && provider.kind === "real") throw new Error("relay-audit-harness: a TEST-ONLY registration may not be run against a real provider");
  if (!reg.test_only && provider.kind !== "real") throw new Error("relay-audit-harness: a real registration may not be run against a fake provider");
  if (!materials || !materials.practice || !materials.modules) throw new Error("relay-audit-harness: materials { practice, modules } are required");
  checkMaterial(reg.practice, materials.practice, "practice module");
  for (const pin of reg.modules) checkMaterial(pin, materials.modules[pin.module_id], "module");
  if (Date.parse(now()) < Date.parse(reg.registered_at)) throw new Error("relay-audit-harness: the clock is before the registration time; no call is made");

  const plan = buildAssignment(reg);
  const log = { schema: RUNLOG_SCHEMA, run_id: reg.run_id, test_only: reg.test_only, harness_commit: reg.harness_commit, registration_sha256: sha256(registrationBytes), assignment_sha256: plan.sha256, phase1: { records: [], selected_budget: null }, records: [], halt: null, spend_usd: 0 };
  let spend = 0, calls = 0;
  const flush = () => { log.spend_usd = Math.round(spend * 1e6) / 1e6; save(structuredClone(log)); };

  /** One model call, saved as one session record. A provider that throws or answers in the wrong shape is an error. */
  const session = async ({ family, role, mat, messages, maxTokens, meta }) => {
    const prompt = messages.map((m) => `${m.role}:\n${m.content}`).join("\n\n");
    const started_at = now();
    let r;
    try { calls++; r = await provider.call({ family, model: reg.models[family], system: SYSTEM_PROMPT, messages, maxTokens, meta }); } catch { r = null; }
    const ok = r && typeof r.text === "string" && STOPS.includes(r.stop) && Number.isSafeInteger(r.output_tokens) && r.output_tokens >= 0 && Number.isSafeInteger(r.thinking_tokens) && r.thinking_tokens >= 0 && typeof r.cost_usd === "number" && Number.isFinite(r.cost_usd) && r.cost_usd >= 0;
    const x = ok ? r : { text: "", stop: "error", output_tokens: 0, thinking_tokens: 0, cost_usd: r && typeof r.cost_usd === "number" && Number.isFinite(r.cost_usd) && r.cost_usd >= 0 ? r.cost_usd : 0 };
    spend += x.cost_usd;
    return { family, model: reg.models[family], role, prompt_sha256: sha256(`${SYSTEM_PROMPT}\n\n${prompt}`), delivered_sha256: sha256(mat.delivered), reply: x.text, reply_sha256: sha256(x.text), stop: x.stop, output_tokens: x.output_tokens, thinking_tokens: x.thinking_tokens, cost_usd: x.cost_usd, started_at, ended_at: now() };
  };

  /** One attempt at one arm run: two sessions (or one, if the first did not end normally). */
  const attemptArmRun = async (a, mat, budget, attempt) => {
    const sessionTokens = Math.floor(budget / 2);
    const [f1, f2] = a.arm === "single" ? [a.families[0], a.families[0]] : a.families;
    const meta = { arm_run_id: a.id, module_id: a.module_id, arm: a.arm, attempt, budget };
    const first = [{ role: "user", content: findPrompt({ spec: mat.spec, delivered: mat.delivered, schema: mat.schema, cap: reg.candidate_cap, sessionTokens }) }];
    const s1 = await session({ family: f1, role: "find", mat, messages: first, maxTokens: sessionTokens, meta: { ...meta, role: "find" } });
    const rec = { arm_run_id: a.id, attempt, sessions: [s1] };
    if (s1.stop === "end") {
      const second = a.arm === "single"
        ? [...first, { role: "assistant", content: s1.reply }, { role: "user", content: auditTurnPrompt({ cap: reg.candidate_cap, sessionTokens }) }]
        : [{ role: "user", content: auditSessionPrompt({ spec: mat.spec, delivered: mat.delivered, schema: mat.schema, cap: reg.candidate_cap, sessionTokens, handoff: handoffText(s1.reply, mat.schema, reg.candidate_cap, reg.handoff_cap_chars) }) }];
      rec.sessions.push(await session({ family: f2, role: "audit", mat, messages: second, maxTokens: sessionTokens, meta: { ...meta, role: "audit" } }));
    }
    const tokens = rec.sessions.reduce((t, s) => t + s.output_tokens + s.thinking_tokens, 0);
    const cutOff = rec.sessions.some((s) => s.stop === "truncated") || tokens > budget;
    const failed = rec.sessions.some((s) => s.stop === "refused" || s.stop === "error");
    return { rec, state: rec.sessions.length === 2 && !cutOff && !failed ? "complete" : cutOff && !failed ? "truncated" : "failed" };
  };

  /** True if an arm run's worst case still fits under the ceiling. */
  const fits = (a, mat, budget) => {
    const promptChars = SYSTEM_PROMPT.length + findPrompt({ spec: mat.spec, delivered: mat.delivered, schema: mat.schema, cap: reg.candidate_cap, sessionTokens: budget }).length + reg.handoff_cap_chars + budget * 4;
    const [f1, f2] = a.arm === "single" ? [a.families[0], a.families[0]] : a.families;
    const worst = [f1, f2].reduce((t, f) => t + provider.worstCaseUsd({ family: f, model: reg.models[f], promptChars, maxTokens: Math.floor(budget / 2) }), 0);
    if (!(typeof worst === "number" && Number.isFinite(worst) && worst >= 0)) throw new Error("relay-audit-harness: provider.worstCaseUsd must return a number ≥ 0");
    return spend + worst <= reg.ceiling_usd + 1e-9;
  };
  const halt = (reason) => { const have = new Set(log.records.map((r) => r.arm_run_id)); log.halt = { reason, at: now(), not_started: plan.main.filter((a) => !have.has(a.id)).map((a) => a.id) }; flush(); return { runLog: log, runLogBytes: JSON.stringify(log), calls }; };

  // ---- Phase 1: the practice module, one rung of the ladder at a time.
  const pState = new Map();
  const practiceMat = materials.practice;
  for (const budget of reg.budget_ladder) {
    for (const a of plan.practice.filter((x) => x.budget === budget)) {
      for (let attempt = 1; ; attempt++) {
        if (!fits(a, practiceMat, budget)) return halt("ceiling-reached");
        const { rec, state } = await attemptArmRun(a, practiceMat, budget, attempt);
        log.phase1.records.push(rec); flush();
        // A cut-off practice session is an answer (this budget is too small), not a failure, so it is not retried.
        if (state !== "failed") { pState.set(a.id, state); break; }
        if (attempt > reg.retry_limit) return halt("incomplete-after-retries");
      }
    }
    const { practiceScores, practiceK } = scorePractice({ registrationBytes, runLogBytes: JSON.stringify({ phase1: { records: log.phase1.records } }), practice: practiceMat });
    const pick = selectBudget({ registration: reg, practiceK, stateOf: (id) => (pState.get(id) === "truncated" ? { truncated: true } : pState.get(id) === "complete" ? { score: practiceScores[id] } : undefined) });
    if (pick.selected !== null) { log.phase1.selected_budget = pick.selected; break; }
    if (pick.halt) return halt(pick.halt);
  }
  const budget = log.phase1.selected_budget;
  if (budget === null) return halt("no-usable-budget");
  flush();

  // ---- Phase 2: every assigned arm run, in the registered order, at the selected budget.
  for (const a of plan.main) {
    const mat = materials.modules[a.module_id];
    for (let attempt = 1; ; attempt++) {
      if (!fits(a, mat, budget)) return halt("ceiling-reached");
      const { rec, state } = await attemptArmRun(a, mat, budget, attempt);
      log.records.push(rec); flush();
      if (state === "complete") break;
      if (attempt > reg.retry_limit) return halt("incomplete-after-retries");
    }
  }
  flush();
  return { runLog: log, runLogBytes: JSON.stringify(log), calls };
}
