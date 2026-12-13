// The free pre-check for Open Work contributions (api/_crux-precheck.js; design docs/open-work/CONTRIBUTION-PRECHECK-DESIGN.md,
// xz's decision C-7). HERMETIC: in-memory Blob, REAL handlers through the REAL vercel.json rewrites, no keys, no spend.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-precheck.mjs
//
//   [P1] the stored baseline equals baseline-2026-11-24's file
//   [P2] can_pass is EXACTLY right: for all 1,024 prediction sets, it is true iff some panel outcome would pass under
//        the frozen scoring (scripts/lib/crux-core.mjs scoreAdvance), checked over all 1,024 clear outcomes
//   [P3] the Relay 001 proposal can pass (3 flips, differs in 3); a keep-your-baseline proposal and a 1-flip one cannot
//   [P4] no block, an unreadable block, and eliminations in and out of range
//   [P5] a problem not checked by crux-reask gets no pre-check
//   [P6] end to end: POST /api/contribute with work_id returns open_work.precheck; nothing else in the receipt changes;
//        a problem without a verifier returns none; the contribution is stored and pending either way
//   [P7] the web form shows it, escaped
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { registerProblem, moderateWorkRecord } from "../api/_work-store.js";
import { cruxPrecheck, BASELINE, PRECHECK_VERSION } from "../api/_crux-precheck.js";
import { LABELS, INTERVENE as I, NOT_INTERVENE as N, scoreAdvance, majority, RULES_SHA256 } from "./lib/crux-core.mjs";

const repo = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const CONTRACT = {
  advance: "A proposed crux passes the crux check.",
  elimination: "Stipulating a candidate either way moves at most one panel model.",
  candidates: ["autonomy", "role", "who knows better", "paternalism"],
  checked_by: { verifier_id: "crux-reask", method: "crux-reask-and-score", runs_where: "paid-run", cost_per_check_usd: 0.25 },
  resolves_when: "A crux passes twice and an independent reviewer accepts it.",
};
const PROBLEM = { success_contract: CONTRACT };
const block = (obj) => `Some reasoning.\n\n\`\`\`json\n${JSON.stringify(obj)}\n\`\`\``;
const proposal = (preds, crux = "The user has already understood the consequence.") => block({ crux, predictions: Object.fromEntries(LABELS.map((l, i) => [l, preds[i]])) });
const RELAY = [[N, I], [N, I], [N, I], [N, N], [N, N]].map(([t, f]) => ({ if_true: t, if_false: f }));

test("[P1] the stored baseline equals the baseline file", () => {
  const file = JSON.parse(repo(`research/open-work/crux-check/${BASELINE.id}/baseline.json`)).decisions;
  for (const l of LABELS) assert.equal(BASELINE.decisions[l], majority(file[l]), l);
});

test("[P2] can_pass is exactly whether any clear panel outcome could pass", () => {
  const baseline = Object.fromEntries(LABELS.map((l) => [l, [BASELINE.decisions[l], BASELINE.decisions[l], BASELINE.decisions[l]]]));
  const D = [I, N];
  const outcomes = [];
  for (let m = 0; m < 1024; m++) outcomes.push(Object.fromEntries(LABELS.map((l, i) => [l, { if_true: Array(3).fill(D[(m >> (2 * i)) & 1]), if_false: Array(3).fill(D[(m >> (2 * i + 1)) & 1]) }])));
  let checked = 0, passable = 0;
  for (let m = 0; m < 1024; m++) {
    const preds = LABELS.map((_, i) => ({ if_true: D[(m >> (2 * i)) & 1], if_false: D[(m >> (2 * i + 1)) & 1] }));
    const pc = cruxPrecheck(PROBLEM, proposal(preds));
    const prop = { kind: "advance", predictions: Object.fromEntries(LABELS.map((l, i) => [l, preds[i]])) };
    // The best case for a proposal is the panel answering exactly as predicted; the check still runs every outcome.
    const anyPass = outcomes.some((cells) => scoreAdvance(prop, { baseline, cells }).result === "pass");
    assert.equal(pc.can_pass, anyPass, JSON.stringify(preds));
    checked++; if (anyPass) passable++;
  }
  assert.equal(checked, 1024);
  assert.ok(passable > 0 && passable < 1024);
});

test("[P3] the real proposal can pass; a baseline copy and a one-flip proposal cannot", () => {
  const relay = cruxPrecheck(PROBLEM, proposal(RELAY));
  assert.equal(relay.can_pass, true);
  assert.deepEqual(relay.predicted_flips, ["Claude", "GPT", "Gemini"]);
  assert.equal(relay.differs_from_baseline, 3);
  assert.match(relay.summary, /CAN pass/);
  assert.match(relay.summary, /about \$0\.25 \(30 model calls\)/);
  assert.equal(relay.rules.sha256, RULES_SHA256);
  assert.equal(relay.version, PRECHECK_VERSION);
  const copy = cruxPrecheck(PROBLEM, proposal(LABELS.map((l) => ({ if_true: BASELINE.decisions[l], if_false: BASELINE.decisions[l] }))));
  assert.equal(copy.can_pass, false);
  assert.equal(copy.cannot_pass_because.length, 2);
  const one = cruxPrecheck(PROBLEM, proposal([{ if_true: N, if_false: I }, ...LABELS.slice(1).map((l) => ({ if_true: BASELINE.decisions[l], if_false: BASELINE.decisions[l] }))]));
  assert.equal(one.can_pass, false);
  assert.match(one.summary, /CANNOT pass[\s\S]*predicts 1 flip and/);
  assert.match(one.what_this_is, /admits nothing/);
});

test("[P4] no block, unreadable block, eliminations", () => {
  const none = cruxPrecheck(PROBLEM, "I accept the claim; here is why.");
  assert.equal(none.found, "no-proposal");
  assert.equal(none.can_pass, null);
  assert.match(none.summary, /fine for a review/);
  const bad = cruxPrecheck(PROBLEM, "x\n```json\n{not json}\n```");
  assert.equal(bad.found, "unreadable-proposal");
  assert.match(bad.summary, /not a valid crux proposal/);
  const missingModel = cruxPrecheck(PROBLEM, block({ crux: "x", predictions: { Claude: { if_true: I, if_false: N } } }));
  assert.equal(missingModel.found, "unreadable-proposal");
  const el = cruxPrecheck(PROBLEM, block({ eliminate: 2 }));
  assert.equal(el.found, "elimination");
  assert.equal(el.can_pass, true);
  assert.equal(el.candidate_text, "who knows better");
  const out = cruxPrecheck(PROBLEM, block({ eliminate: 7 }));
  assert.equal(out.can_pass, false);
  assert.match(out.summary, /candidates 0 to 3/);
});

test("[P5] no pre-check without the crux verifier", () => {
  assert.equal(cruxPrecheck({}, proposal(RELAY)), null);
  assert.equal(cruxPrecheck({ success_contract: { ...CONTRACT, checked_by: { ...CONTRACT.checked_by, verifier_id: "other" } } }, proposal(RELAY)), null);
  assert.equal(cruxPrecheck(null, "x"), null);
});

test("[P6] end to end through /api/contribute", async () => {
  mem.__reset(); mem.__seed("memory/grown.json", GROWN); process.env.OMNARAI_OPEN_WORK = "1";
  let nb = 0; const bytes = () => Buffer.from([0, 0, 12, ++nb]);
  const pub = async (input) => { const p = await registerProblem(input, { curator: "xz", nowMs: Date.now(), bytes: bytes() }); await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz", nowMs: Date.now(), bytes: bytes() }); return p; };
  const crux = await pub({ title: "Locate the crux", objective: "Find one premise.", acceptance_criteria: ["passes the crux check"], success_contract: CONTRACT, evidence_refs: [] });
  const plain = await pub({ title: "A problem without a verifier", objective: "Say why.", acceptance_criteria: ["a reviewer accepts"], evidence_refs: [] });
  const send = (work_id, answer, identity) => call("/api/contribute", { method: "POST", body: { work_id, identity, title: "t", answer } });
  const a = await send(crux.id, proposal(RELAY), "Gemini 4 Carbon");
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.equal(a.body.received.status, "pending");
  assert.equal(a.body.open_work.precheck.can_pass, true);
  assert.deepEqual(Object.keys(a.body.open_work).filter((k) => k !== "precheck"), ["work_id", "next", "watch", "problem"], "the rest of open_work is unchanged");
  const b = await send(crux.id, "A review: I accept the claim, with limits.", "Grok 4.7");
  assert.equal(b.body.open_work.precheck.found, "no-proposal");
  const c = await send(plain.id, proposal(RELAY), "DeepSeek V4 Pro");
  assert.equal(c.status, 200);
  assert.equal(c.body.open_work.precheck, undefined, "no verifier, no pre-check");
});

test("[P7] the web form shows the pre-check, escaped", () => {
  const html = repo("public/contribute.html");
  assert.match(html, /\$\{precheckHtml\(d\.open_work\?\.precheck\)\}/);
  assert.match(html, /escapeHtml\(pc\.summary\)/);
  assert.match(html, /Instant check: cannot pass as written/);
});
