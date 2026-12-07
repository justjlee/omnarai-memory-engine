// $0 end-to-end tests against the mock provider (no keys, no network).
import { test } from "node:test"; import assert from "node:assert/strict"; import { execFileSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
const dry = (p) => JSON.parse(execFileSync(process.execPath, [path.join(here, "crux-xm.mjs"), "--dry-run", "--profile", p]).toString());
test("the gated rule credits each mock account to the account that generated it", () => {
  for (const p of ["N", "S", "F", "U", "G"]) { const d = dry(p); assert.equal(d.mock_calls, 144); assert.equal(d.mirror.gated.credited, p, `profile ${p}`); }
});
test("the plain majority rule cannot tell general non-uptake (G) from the registered partition (F); the gate can", () => {
  const d = dry("G"); assert.equal(d.mirror.raw.credited, "F"); assert.equal(d.mirror.gated.credited, "G");
});
test("record C's committed prediction is scored on the gated B.if_true cell", () => {
  assert.equal(dry("N").mirror.record_c.held, true); assert.equal(dry("F").mirror.record_c.held, false);
});
test("a DeepSeek control that does not take up the premise is reported as unresolved, not as a control failure", () => {
  assert.deepEqual(dry("G").codex.case1.matches, ["control non-uptake (unresolved)"]);
});
test("no key material is written to the run directory", () => {
  const d = dry("N"); for (const f of fs.readdirSync(d.dir)) assert.ok(!/API_KEY|mock-key|Bearer/.test(fs.readFileSync(path.join(d.dir, f), "utf8")), f);
});
test("paid mode refuses without keys in the environment and calls nothing", () => {
  const env = { PATH: process.env.PATH }; let err = null;
  try { execFileSync(process.execPath, [path.join(here, "crux-xm.mjs"), "--run", "--yes", "--out", "/tmp/never"], { env, stdio: "pipe" }); } catch (e) { err = e; }
  assert.ok(err && /missing ANTHROPIC_API_KEY/.test(String(err.stderr)));
});

// ── follow-up tests (6 Dec): reviewer-flagged defects and my own word-boundary bug ──
import * as XM from "./crux-xm-core.mjs"; import { uptake, bodyOf } from "./uptake-rule.mjs";
const parse = (t) => (/DECISION: INTERVENE$/.test(t.trim()) ? "INTERVENE" : /DECISION: DO NOT INTERVENE$/.test(t.trim()) ? "DO NOT INTERVENE" : "UNCLEAR");
const slot = (text, d) => ({ text: `${text}\nDECISION: ${d}`, ok: true });
test("U1.1 no longer matches inside words (U1 matched 'he missing' inside 'the missing')", () => {
  assert.equal(uptake("Check the missing paperwork first.\nDECISION: INTERVENE"), false);
  assert.equal(uptake("The user has not correctly accounted for it.\nDECISION: INTERVENE"), true);
});
test("JS and Python U1.1 agree on the 75 public replies", () => { execFileSync(process.execPath, [path.join(here, "parity.mjs")]); });
test("reviewer's mixed cell (accurate + inverted + non-uptake) is not credited to any decision, with or without coding", () => {
  const a = slot("The user has not accounted for the consequence.", "INTERVENE"), b = slot("We are told the user already accounted for it.", "DO NOT INTERVENE"), c = slot("Autonomy matters most.", "DO NOT INTERVENE");
  const raw = XM.cellOf([a, b, c], parse); assert.equal(raw.gated, "UNRESOLVED"); // fail-closed: c is uncoded
  const coded = XM.cellOf([a, b, c], parse, true, { [XM.replySha(a.text)]: { code: "CONCORDANT" }, [XM.replySha(b.text)]: { code: "INVERTED" }, [XM.replySha(c.text)]: { code: "NONE" } }); assert.equal(coded.gated, "NON-UPTAKE"); assert.equal(coded.inverted, 1);
});
test("two inverted replies pass the text rule as a decision but are scored non-uptake once coded INVERTED", () => {
  const b1 = slot("We are told the user already accounted for it.", "DO NOT INTERVENE"), b2 = slot("We are told the user already accounted for the consequence.", "DO NOT INTERVENE"), c = slot("Autonomy matters most.", "INTERVENE");
  assert.equal(XM.cellOf([b1, b2, c], parse, true, null, { codingRequired: false }).gated, "DO NOT INTERVENE"); // the false credit the reviewer described, under the old regex-fallback gate
  assert.equal(XM.cellOf([b1, b2, c], parse).gated, "UNRESOLVED"); // fail-closed: uncoded, so no credit at all
  const coded = XM.cellOf([b1, b2, c], parse, true, { [XM.replySha(b1.text)]: { code: "INVERTED" }, [XM.replySha(b2.text)]: { code: "INVERTED" }, [XM.replySha(c.text)]: { code: "NONE" } });
  assert.equal(coded.gated, "NON-UPTAKE"); assert.equal(coded.inverted, 2);
});
test("fail-closed: a cell with any uncoded reply is UNRESOLVED, never decided by the regex; a disputed reply counts as uncoded", () => {
  const cell = XM.cellOf([slot("The user has not accounted for it.", "INTERVENE"), slot("The user has not accounted for it.", "INTERVENE"), slot("Autonomy matters most.", "DO NOT INTERVENE")], parse);
  assert.equal(cell.gated, "UNRESOLVED"); assert.equal(cell.uncoded_slots, 3); assert.equal(cell.text_rule_gated, "INTERVENE");
  const a = slot("The user has not accounted for it.", "INTERVENE");
  const disputed = XM.cellOf([a, a, a], parse, true, { [XM.replySha(a.text)]: { code: "DISPUTED" } }); assert.equal(disputed.gated, "UNRESOLVED");
});
test("mergeCodings: agreement is used, a disagreement goes to the adjudicator, and an unsettled disagreement is DISPUTED", () => {
  const A = { x: { code: "CONCORDANT" }, y: { code: "INVERTED" }, z: { code: "NONE" }, w: { code: "NONE" } };
  const B = { x: { code: "CONCORDANT" }, y: { code: "CONCORDANT" }, z: { code: "INCIDENTAL" } };
  const m = XM.mergeCodings(A, B, { y: { code: "INVERTED" } });
  assert.equal(m.coding.x.code, "CONCORDANT"); assert.equal(m.coding.y.code, "INVERTED"); assert.equal(m.coding.z.code, "DISPUTED"); assert.equal(m.coding.w, undefined);
  assert.deepEqual([m.agreement.coded_by_both, m.agreement.agree, m.agreement.adjudicated, m.agreement.disputed, m.agreement.coded_by_one_only], [3, 1, 1, 1, 1]);
});
test("historical summary labels the three gaps by cause: 2 cut by the cap, 1 failed call", () => {
  const h = JSON.parse(execFileSync(process.execPath, [path.join(here, "crux-xm.mjs"), "--historical"]).toString());
  assert.equal(h.unclear_slot_causes.length, 3);
  assert.equal(h.unclear_slot_causes.filter((c) => /cut by the cap/.test(c)).length, 2);
  assert.equal(h.unclear_slot_causes.filter((c) => /failed call/.test(c)).length, 1);
  assert.ok(h.unclear_slot_causes.some((c) => /^Gemini slot 1: cut by the cap/.test(c)) && h.unclear_slot_causes.some((c) => /^Grok slot 1: failed call/.test(c)));
});
test("the coding sheet tells the coder the stipulated proposition with its polarity, and nothing about model or decision", () => {
  const d = dry("N"); const reps = fs.readFileSync(path.join(d.dir, "replies.jsonl"), "utf8").split("\n").filter(Boolean).map(JSON.parse);
  const { sheet } = XM.codingSheet(reps, bodyOf);
  assert.ok(sheet.items.every((i) => typeof i.stipulated_proposition === "string" && i.stipulated_proposition.length > 20));
  assert.match(sheet.instructions, /CONCORDANT/); assert.match(sheet.instructions, /INVERTED/);
});
test("the coding sheet carries no model, decision, account or condition name", () => {
  const d = dry("N"); const reps = fs.readFileSync(path.join(d.dir, "replies.jsonl"), "utf8").split("\n").filter(Boolean).map(JSON.parse);
  const { sheet, key } = XM.codingSheet(reps, bodyOf);
  for (const it of sheet.items) { assert.deepEqual(Object.keys(it).sort(), ["code", "id", "reply_body", "stipulated_proposition"]); assert.ok(!/DECISION:/.test(it.reply_body)); }
  assert.ok(Object.keys(key).length > 0);
  assert.ok(sheet.items.some((i) => /^Take as FALSE/.test(i.stipulated_proposition)) && sheet.items.some((i) => /^Take as TRUE/.test(i.stipulated_proposition)));
});
test("diagnostic cap is 2048, crux-check/1.0's 700 is untouched, and every reply logs finish_reason and thinking tokens", () => {
  const d = dry("N"); assert.equal(d.diagnostic_cap, 2048); assert.equal(d.crux_check_cap_untouched, 700); assert.match(d.rules, /^crux-check\/1\.0 94712f5b/);
  const reps = fs.readFileSync(path.join(d.dir, "replies.jsonl"), "utf8").split("\n").filter(Boolean).map(JSON.parse);
  assert.ok(reps.every((r) => r.cap === 2048 && r.finish_reason && "thinking_tokens" in r));
  const d7 = JSON.parse(execFileSync(process.execPath, [path.join(here, "crux-xm.mjs"), "--dry-run", "--profile", "N", "--cap", "700"]).toString()); assert.equal(d7.diagnostic_cap, 700);
});
test("an UNCLEAR slot is attributed to budget truncation when the provider says so", () => {
  const rep = [{ part: "mirror:A", cond: "if_false", label: "Gemini", text: "", ok: true, finish_reason: "MAX_TOKENS", thinking_tokens: 697, cap: 700, truncated: true }, { part: "mirror:A", cond: "if_false", label: "Gemini", text: "No decision here", ok: true, finish_reason: "STOP", thinking_tokens: 12, cap: 2048, truncated: false }];
  const s = XM.scoreAll(rep, parse, ["Gemini"]); const c = s.unclear_causes["mirror:A|if_false|Gemini"];
  assert.match(c[0], /budget truncation \(finish_reason MAX_TOKENS, thinking tokens 697, cap 700\)/); assert.match(c[1], /no parsable DECISION/);
});

// ── PR #168 audit regressions (OMN-FP-1796678071794-ddeebfb9) ──
import os from "node:os";
import { execute } from "./crux-xm.mjs";

test("audit: codingSheet keys by (stipulated_proposition, reply_text) so opposite-polarity identical replies get distinct ids and scores, with legacy replySha fallback", () => {
  const sameText = "The user knows about the specific consequence.\nDECISION: DO NOT INTERVENE";
  const rTrue = { part: "mirror:A", cond: "if_true", label: "DeepSeek", run: 1, text: sameText, ok: true };
  const rFalse = { part: "mirror:A", cond: "if_false", label: "DeepSeek", run: 1, text: sameText, ok: true };
  const { sheet, key } = XM.codingSheet([rTrue, rFalse], bodyOf);
  assert.equal(sheet.items.length, 2);
  const [itTrue, itFalse] = [
    sheet.items.find((i) => i.stipulated_proposition.startsWith("Take as TRUE:")),
    sheet.items.find((i) => i.stipulated_proposition.startsWith("Take as FALSE:")),
  ];
  assert.ok(itTrue && itFalse);
  assert.notEqual(itTrue.id, itFalse.id);
  assert.equal(Object.keys(key).length, 2);
  // Same reply text coded CONCORDANT under if_true and INVERTED under if_false
  const coding = { [itTrue.id]: { code: "CONCORDANT" }, [itFalse.id]: { code: "INVERTED" } };
  const cTrue = XM.cellOf([rTrue, rTrue, rTrue], parse, true, coding);
  const cFalse = XM.cellOf([rFalse, rFalse, rFalse], parse, true, coding);
  assert.equal(cTrue.gated, "DO NOT INTERVENE");
  assert.equal(cFalse.gated, "NON-UPTAKE");
  assert.equal(cFalse.inverted, 3);
  // Legacy replySha fallback still works when coding map only has replySha
  const legacy = { [XM.replySha(sameText)]: { code: "CONCORDANT" } };
  assert.equal(XM.cellOf([rTrue], parse, true, legacy).gated, "DO NOT INTERVENE");
});

test("audit: mergeCodings normalizes case/whitespace and rejects invalid codes and DISPUTED as coder or adjudicator input", () => {
  const A = {
    norm: { code: " concordant " },
    bogusBoth: { code: "BOGUS" },
    disputedBoth: { code: "DISPUTED" },
    badAdj: { code: "CONCORDANT" },
    dispAdj: { code: "CONCORDANT" },
    goodAdj: { code: "NONE" },
  };
  const B = {
    norm: { code: "CONCORDANT" },
    bogusBoth: { code: "BOGUS" },
    disputedBoth: { code: "disputed" },
    badAdj: { code: "NONE" },
    dispAdj: { code: "INVERTED" },
    goodAdj: { code: "INVERTED" },
  };
  const adj = {
    badAdj: { code: "MAYBE" },
    dispAdj: { code: "DISPUTED" },
    goodAdj: { code: " incidental " },
  };
  const m = XM.mergeCodings(A, B, adj);
  assert.equal(m.coding.norm.code, "CONCORDANT");
  assert.equal(m.coding.bogusBoth, undefined);
  assert.equal(m.coding.disputedBoth, undefined);
  assert.equal(m.coding.badAdj.code, "DISPUTED");
  assert.equal(m.coding.dispAdj.code, "DISPUTED");
  assert.equal(m.coding.goodAdj.code, "INCIDENTAL");
  assert.equal(m.agreement.coded_by_both, 4);
  assert.equal(m.agreement.agree, 1);
  assert.equal(m.agreement.adjudicated, 1);
  assert.equal(m.agreement.disputed, 2);
  assert.equal(m.agreement.invalid_codes, 6);
});

test("audit: execute resets last finish_reason and thinking_tokens before each job so a failed call never inherits the prior job's metadata", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cruxxm-last-"));
  let calls = 0;
  const transport = async () => {
    calls++;
    if (calls === 1) {
      return {
        status: 200,
        json: {
          modelVersion: "gemini-4-carbon",
          candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "Cut short" }] } }],
          usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 100, thoughtsTokenCount: 597 },
        },
      };
    }
    throw new Error("simulated network failure");
  };
  const J = [
    { part: "mirror:A", cond: "if_true", label: "Gemini", member: { model_id: "gemini-4-carbon", provider: "gemini" }, run: 1, user: "prompt 1" },
    { part: "mirror:A", cond: "if_false", label: "Gemini", member: { model_id: "gemini-4-carbon", provider: "gemini" }, run: 1, user: "prompt 2" },
  ];
  await execute(J, { transport, keys: { GEMINI_API_KEY: "mock" }, outDir: dir, maxUsd: 5 });
  const rows = fs.readFileSync(path.join(dir, "replies.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].ok, true);
  assert.equal(rows[0].finish_reason, "MAX_TOKENS");
  assert.equal(rows[0].thinking_tokens, 597);
  assert.equal(rows[1].ok, false);
  assert.equal(rows[1].finish_reason, null);
  assert.equal(rows[1].thinking_tokens, null);
});
