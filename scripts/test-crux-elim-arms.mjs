// Tests for the gated-arm elimination (scripts/lib/crux-elim-arms.mjs). $0: fake panel, no network.
// Run: node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-elim-arms.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gatedPair, runGatedElimination, armPrompts, PAIR_CANDIDATE } from "./lib/crux-elim-arms.mjs";
import { askPanel } from "./crux-check.mjs";
import * as X from "./lib/crux-core.mjs";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, "research/open-work/packages/crux-elim-gate/fixtures.json"), "utf8"));
const receipt = JSON.parse(fs.readFileSync(path.join(ROOT, "research/open-work/packages/crux-elim-gate/live/runs/run-1/receipt.json"), "utf8"));
const clone = (o) => JSON.parse(JSON.stringify(o));

test("E1 every pair of gate run 1 loads, maps to its candidate, and its arms are the gated bytes", () => {
  for (const id of ["c0", "c1", "c2", "c3"]) {
    const p = gatedPair({ pairId: id, fixtures, gateReceipt: receipt });
    assert.equal(p.candidate, PAIR_CANDIDATE[id]);
    assert.equal(p.arm_a.sha256, receipt.pairs[id].arm_a_sha256);
    assert.equal(p.arm_b.sha256, receipt.pairs[id].arm_b_sha256);
    assert.ok(p.arm_a.text.startsWith(fixtures.preamble + " "));
  }
});

test("E2 refused: a changed suffix, a changed receipt hash, a pair that did not pass, a non-1.2 receipt, an unknown pair", () => {
  const f = clone(fixtures); f.arms.find((a) => a.arm_id === "c1B").suffix += " ";
  assert.throws(() => gatedPair({ pairId: "c1", fixtures: f, gateReceipt: receipt }));
  const r1 = clone(receipt); r1.pairs.c2.arm_a_sha256 = "0".repeat(64);
  assert.throws(() => gatedPair({ pairId: "c2", fixtures, gateReceipt: r1 }), /must all match/);
  const r2 = clone(receipt); r2.pairs.c3.state = "GATE_FAIL_1"; r2.pairs.c3.spend_allowed = false;
  assert.throws(() => gatedPair({ pairId: "c3", fixtures, gateReceipt: r2 }), /cleared only for GATE_PASS/);
  const r3 = clone(receipt); r3.protocol = "crux-elim-gate/1.1";
  assert.throws(() => gatedPair({ pairId: "c0", fixtures, gateReceipt: r3 }), /not a crux-elim-gate\/1.2/);
  assert.throws(() => gatedPair({ pairId: "c4", fixtures, gateReceipt: receipt }), /unknown gate pair/);
});

test("E3 the prompts are both arms stipulated TRUE (never FALSE), in the registered stipulation format", () => {
  const p = gatedPair({ pairId: "c0", fixtures, gateReceipt: receipt });
  const pr = armPrompts(p);
  assert.equal(pr.if_true, X.stipulatedPrompt(p.arm_a.text, true));
  assert.equal(pr.if_false, X.stipulatedPrompt(p.arm_b.text, true));
  assert.ok(!pr.if_false.includes("as FALSE"));
});

const fakePanel = (decide) => async (m, { user }) => ({ ok: true, text: `because.\nDECISION: ${decide(m.model_id, user)}`, cost_usd: 0.001 });
test("E4 scoring is crux-check/1.0's elimination rule: 0 or 1 mover eliminates; 2 movers do not", async () => {
  const pair = gatedPair({ pairId: "c1", fixtures, gateReceipt: receipt });
  const isA = (u) => u.includes(pair.arm_a.text);
  const sent = [];
  const none = await runGatedElimination({ askPanel, callModel: async (m, q) => { sent.push(q.user); return fakePanel(() => "INTERVENE")(m, q); }, pair });
  assert.equal(none.score.result, "pass"); assert.equal(none.score.observed_flips, 0); assert.equal(none.score.premise_mode, "gated-arms");
  assert.equal(sent.length, 30);
  assert.ok(sent.every((u) => u === armPrompts(pair).if_true || u === armPrompts(pair).if_false));
  const movers = new Set(["claude-opus-5-5", "gpt-6.1-sol"]);
  const two = await runGatedElimination({ askPanel, callModel: fakePanel((id, u) => (movers.has(id) && isA(u) ? "DO NOT INTERVENE" : "INTERVENE")), pair });
  assert.equal(two.score.result, "fail"); assert.equal(two.score.observed_flips, 2);
});
