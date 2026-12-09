// Tests for the relay audit harness (the program that conducts a run). DRAFT, not registered (DL-0072, DL-0073).
// Run: node --test scripts/test-relay-audit-harness.mjs
// Every model call here is a FAKE provider's: no network, no cost. The property under test is that whatever the
// harness saves is exactly what the run check (verifier relay-audit-001) and the scorer accept or refuse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sha256 } from "./lib/relay-audit-core.mjs";
import { buildAssignment } from "./lib/relay-audit-design.mjs";
import { inspectRun } from "./lib/relay-audit-verifier.mjs";
import { sealedRelayAuditReceipt } from "./lib/relay-audit-verifier-receipt.mjs";
import { scoreRun, scorePractice } from "./lib/relay-audit-run.mjs";
import { rehearsalSetup } from "./lib/relay-audit-rehearsal.mjs";
import { conductRun, findPrompt, auditSessionPrompt, handoffText, SYSTEM_PROMPT } from "./lib/relay-audit-harness.mjs";
import { makeFakeProvider, realProviderNotBuilt } from "./lib/relay-audit-fake-provider.mjs";

const PANEL = ["alpha", "beta", "gamma"];
const SETUPS = new Map();
const setup = (overrides) => { const k = JSON.stringify(overrides || {}); if (!SETUPS.has(k)) SETUPS.set(k, rehearsalSetup({ seed: "dry-run-1", panel: PANEL, K: 6, repeats: 3, moduleIds: ["rehearsal-a", "rehearsal-b"], overrides })); return SETUPS.get(k); };
const open = ({ delivered, spec, schema }) => ({ delivered, spec, schema });
const materialsOf = (s) => ({ practice: s.practice, modules: Object.fromEntries(Object.entries(s.modules).map(([k, v]) => [k, open(v)])) });
const fake = (s, extra) => makeFakeProvider({ materials: { "rehearsal-practice": s.practice, ...s.modules }, strength: { alpha: 0.7, beta: 0.5, gamma: 0.3 }, relayBonus: 0.3, fullTokens: 4000, minTokens: 300, seed: "minds-1", costPerCall: 0.01, worstCase: 0.02, ...(extra || {}) });
const clock = (s) => { let t = Date.parse(s.registration.registered_at) + 60000; return { now: () => new Date((t += 1000)).toISOString(), later: () => new Date(t + 5000).toISOString() }; };
async function conduct(s, provider, c = clock(s)) { const saved = []; const r = await conductRun({ registrationBytes: s.registrationBytes, materials: materialsOf(s), provider, now: c.now, save: (l) => saved.push(l) }); return { ...r, saved, later: c.later() }; }
const check = (s, r) => { const p = scorePractice({ registrationBytes: s.registrationBytes, runLogBytes: r.runLogBytes, practice: s.practice }); return inspectRun({ registrationBytes: s.registrationBytes, runLogBytes: r.runLogBytes, ...p, rehearsal: true }); };

const S = setup();
const P = fake(S);
const RUN = await conduct(S, P);

test("H1 a complete dry run: what the harness saves passes the run check, seals a receipt and scores", () => {
  assert.equal(RUN.runLog.halt, null);
  assert.equal(RUN.calls, 2 * (6 + 72));
  const a = check(S, RUN);
  assert.deepEqual([a.result, a.assigned, a.complete, a.budget], ["pass", 72, 72, 4000]);
  const { receipt } = sealedRelayAuditReceipt({ registrationBytes: S.registrationBytes, runLogBytes: RUN.runLogBytes, practice: S.practice, rehearsal: true, id: "OMN-VR-0000000000000-00000000", executedAt: RUN.later });
  assert.equal(receipt.result, "pass");
  const sc = scoreRun({ registrationBytes: S.registrationBytes, runLogBytes: RUN.runLogBytes, practice: S.practice, modules: S.modules, rehearsal: true });
  assert.equal(sc.result.arm_runs.length, 72);
  assert.ok(sc.result.arm_runs.every((x) => Number.isInteger(x.score)));
});

test("H2 the same registration, provider seed and clock give the same run log, byte for byte", async () => {
  const again = await conduct(S, fake(S));
  assert.equal(sha256(again.runLogBytes), sha256(RUN.runLogBytes));
  const other = await conduct(S, fake(S, { seed: "minds-2" }));
  assert.notEqual(sha256(other.runLogBytes), sha256(RUN.runLogBytes));
});

test("H3 what a session is sent: rule, program and schema; never a key, the reference, or another session's prose", () => {
  const byId = (id, role) => P.calls.find((c) => c.meta.arm_run_id === id && c.meta.role === role);
  const relay = byId("rehearsal-a|r1|relay|alpha>beta", "audit"), single = byId("rehearsal-a|r1|single|alpha", "audit"), same = byId("rehearsal-a|r1|same|gamma>gamma", "audit");
  const m = S.modules["rehearsal-a"];
  for (const c of P.calls) {
    const text = c.messages.map((x) => x.content).join("\n");
    assert.equal(c.system, SYSTEM_PROMPT);
    assert.deepEqual(Object.keys(c).sort(), ["family", "maxTokens", "messages", "meta", "model", "system"]);   // no tools, nothing else
    assert.ok(!text.includes(m.source) && !text.includes(S.practice.source), "the reference must never be sent");
    assert.ok(!text.includes('"replacement"') && !text.includes('"witness"'), "nothing from a key may be sent");
  }
  // A relay's second session is fresh: one user message, with the list but not the first session's prose.
  assert.equal(relay.messages.length, 1);
  assert.ok(relay.messages[0].content.includes(m.delivered) && relay.messages[0].content.includes(m.spec));
  assert.ok(relay.messages[0].content.includes("A LIST LEFT BY AN EARLIER PASS"));
  assert.ok(!relay.messages[0].content.includes("REASONING-MARKER"));
  assert.equal(same.messages.length, 1);
  assert.ok(!same.messages[0].content.includes("REASONING-MARKER"));
  // A single arm's second turn continues its own conversation, prose included.
  assert.equal(single.messages.length, 3);
  assert.ok(single.messages[1].content.includes("REASONING-MARKER-alpha"));
  assert.equal(relay.family, "beta");
  assert.equal(byId("rehearsal-a|r1|relay|alpha>beta", "find").family, "alpha");
});

test("H4 every session's token cap is half the arm run's budget, and the prompt says so", () => {
  for (const c of P.calls) {
    assert.equal(c.maxTokens, c.meta.budget / 2);
    assert.ok(c.messages[c.messages.length - 1].content.includes(`about ${c.meta.budget / 2} tokens`));
  }
  assert.deepEqual([...new Set(P.calls.filter((c) => !c.meta.module_id.includes("practice")).map((c) => c.meta.budget))], [4000]);
});

test("H5 the handoff carries whole valid entries only, within the character cap", () => {
  const m = S.modules["rehearsal-a"];
  const entry = (age) => ({ input: { age, zones: 1, trips_this_week: 0, off_peak: false, concession: "none", weekly_income_cents: 100000 }, expected: { fare_cents: 250, free: false, basis: "full" }, clause: "1" });
  const reply = "prose that must not travel\n```candidates\n" + JSON.stringify([entry(20), { ...entry(21), score: 9 }, entry(22), entry(20), entry(23)]) + "\n```";
  const full = handoffText(reply, m.schema, 12, 4000);
  assert.ok(!full.includes("prose that must not travel") && !full.includes("score"));
  assert.deepEqual(JSON.parse(full.split("\n").slice(1, -1).join("\n")).map((c) => c.input.age), [20, 22, 23]);
  const cut = handoffText(reply, m.schema, 12, 420);
  assert.ok(cut.length <= 420);
  assert.deepEqual(JSON.parse(cut.split("\n").slice(1, -1).join("\n")).map((c) => c.input.age), [20, 22]);
  assert.equal(handoffText("no block", m.schema, 12, 4000), "```candidates\n[\n\n]\n```");
  assert.deepEqual(JSON.parse(handoffText(reply, m.schema, 1, 4000).split("\n").slice(1, -1).join("\n")).length, 1);
});

test("H6 a failed attempt is retried once; the retry's record is saved after it, and the run still passes", async () => {
  const id = buildAssignment(S.registration).main[3].id;
  for (const how of ["error", "refused", "truncated", "throw", "garbage"]) {
    const r = await conduct(S, fake(S, { script: { [`${id}#1#audit`]: how } }));
    const mine = r.runLog.records.filter((x) => x.arm_run_id === id);
    assert.deepEqual(mine.map((x) => x.attempt), [1, 2], how);
    assert.equal(mine[0].sessions[1].stop, how === "throw" || how === "garbage" ? "error" : how, how);
    assert.equal(r.runLog.halt, null, how);
    assert.equal(check(S, r).result, "pass", how);
  }
});

test("H7 an arm run that fails every attempt halts the run; the run check answers fail and every record is there", async () => {
  const plan = buildAssignment(S.registration).main, id = plan[3].id;
  const r = await conduct(S, fake(S, { script: { [`${id}#1#find`]: "error", [`${id}#2#find`]: "refused" } }));
  assert.equal(r.runLog.halt.reason, "incomplete-after-retries");
  assert.deepEqual(r.runLog.halt.not_started, plan.slice(4).map((a) => a.id));
  assert.equal(r.runLog.records.filter((x) => x.arm_run_id === id).length, 2);
  assert.equal(r.runLog.records[r.runLog.records.length - 1].sessions.length, 1);   // the second session was never started
  const a = check(S, r);
  assert.deepEqual([a.result, a.halt_reason, a.complete, a.incomplete, a.not_run.length], ["fail", "incomplete-after-retries", 3, [id], 68]);
  const sc = scoreRun({ registrationBytes: S.registrationBytes, runLogBytes: r.runLogBytes, practice: S.practice, modules: S.modules, rehearsal: true });
  assert.equal(sc.result.verdict.verdict, "INCONCLUSIVE");
});

test("H8 the ceiling is checked BEFORE each arm run: the run halts under it, never over it", async () => {
  for (const ceiling_usd of [0.5, 0.2, 0.05]) {
    const s = setup({ ceiling_usd });
    const r = await conduct(s, fake(s));
    assert.equal(r.runLog.halt.reason, "ceiling-reached", String(ceiling_usd));
    assert.ok(r.runLog.spend_usd <= ceiling_usd, String(ceiling_usd));
    const a = check(s, r);
    assert.deepEqual([a.result, a.halt_reason], ["fail", "ceiling-reached"], String(ceiling_usd));
    assert.equal(a.complete + a.incomplete.length + a.not_run.length, 72);
  }
  const s = setup({ ceiling_usd: 0.05 });          // too small even for the practice phase to decide
  const r = await conduct(s, fake(s));
  assert.equal(r.runLog.phase1.selected_budget, null);
  assert.equal(r.runLog.records.length, 0);
});

test("H9 the budget ladder: too weak everywhere halts; a cut-off rung moves up instead of failing", async () => {
  const weak = await conduct(S, fake(S, { strength: { alpha: 0.02, beta: 0.02, gamma: 0.02 } }));
  assert.equal(weak.runLog.halt.reason, "no-usable-budget");
  assert.equal(weak.runLog.phase1.records.length, 9);       // all three rungs were tried
  assert.equal(weak.runLog.records.length, 0);
  assert.equal(check(S, weak).result, "fail");
  // Sessions under 1,500 tokens are cut off: the 2,000 rung (1,000 per session) truncates, the 4,000 rung does not.
  const cut = await conduct(S, fake(S, { minTokens: 1500 }));
  assert.equal(cut.runLog.phase1.selected_budget, 4000);
  assert.ok(cut.runLog.phase1.records.slice(0, 3).every((x) => x.attempt === 1 && x.sessions[0].stop === "truncated"));
  const a = check(S, cut);
  assert.deepEqual([a.result, a.budget_steps[0].where, a.budget_steps[0].truncated], ["pass", "too-hard", 3]);
});

test("H10 a practice arm run that fails every attempt halts the run before any scored call", async () => {
  const id = buildAssignment(S.registration).practice[1].id;
  const r = await conduct(S, fake(S, { script: { [`${id}#1#find`]: "error", [`${id}#2#find`]: "error" } }));
  assert.equal(r.runLog.halt.reason, "incomplete-after-retries");
  assert.equal(r.runLog.records.length, 0);
  assert.equal(r.runLog.halt.not_started.length, 72);
  assert.deepEqual(check(S, r).result, "fail");
});

test("H11 refusals before any call: changed material, a key handed over, the wrong kind of provider, a clock before registration", async () => {
  const counting = () => { const p = fake(S); return p; };
  const tryWith = async (change, pattern, provider = counting(), now) => {
    const materials = materialsOf(S); change(materials);
    await assert.rejects(() => conductRun({ registrationBytes: S.registrationBytes, materials, provider, now: now || clock(S).now, save: () => {} }), pattern);
    if (provider.calls) assert.equal(provider.calls.length, 0, "no call may be made");
  };
  await tryWith((m) => { m.modules["rehearsal-a"].delivered += "\n"; }, /delivered file is not the registered one/);
  await tryWith((m) => { m.modules["rehearsal-b"].spec += " "; }, /rule text is not the registered one/);
  await tryWith((m) => { m.modules["rehearsal-a"].schema = { fields: [] }; }, /input schema is not the registered one/);
  await tryWith((m) => { m.modules["rehearsal-a"].key = S.modules["rehearsal-a"].key; }, /sealed key must not be given to the harness/);
  await tryWith((m) => { delete m.modules["rehearsal-b"]; }, /delivered, spec and schema are required/);
  await tryWith(() => {}, /TEST-ONLY registration may not be run against a real provider/, realProviderNotBuilt());
  await tryWith(() => {}, /clock is before the registration time/, counting(), () => "2026-11-30T00:00:00Z");
  await assert.rejects(() => conductRun({ registrationBytes: S.registrationBytes, materials: materialsOf(S), provider: fake(S), now: clock(S).now }), /now and save are required/);
  assert.throws(() => realProviderNotBuilt().call(), /real provider adapter is not built/);
});

test("H12 every record is saved as soon as it exists, so a crash loses at most the session in flight", () => {
  const counts = RUN.saved.map((l) => l.phase1.records.length + l.records.length);
  for (let j = 1; j < counts.length; j++) assert.ok(counts[j] - counts[j - 1] <= 1);
  assert.equal(counts[counts.length - 1], 78);
  assert.ok(RUN.saved.every((l, j) => j === 0 || l.spend_usd >= RUN.saved[j - 1].spend_usd));
});

test("H13 the prompts state the task, the format and the cap, and give no hint of what was planted", () => {
  const m = S.modules["rehearsal-a"];
  const p = findPrompt({ spec: m.spec, delivered: m.delivered, schema: m.schema, cap: 12, sessionTokens: 2000 });
  for (const part of ["THE WRITTEN RULE", "THE PROGRAM (one file)", "```candidates", "at most 12 entries", "about 2000 tokens", "Use whole numbers only"]) assert.ok(p.includes(part), part);
  for (const word of ["planted", "mutant", "mutation", "seed", "fault"]) assert.ok(!p.replace(m.delivered, "").replace(m.spec, "").toLowerCase().includes(word), word);
  const a = auditSessionPrompt({ spec: m.spec, delivered: m.delivered, schema: m.schema, cap: 12, sessionTokens: 2000, handoff: "```candidates\n[\n\n]\n```" });
  assert.ok(a.includes("You see only its list, not its reasoning."));
});
