// Problem 6, milestone 1: tests for the task and case generator. Offline, $0.
//   node --test research/open-work/correction-relay/test-correction-relay.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RULEBOOK, FLAWED_RECORD, CORRECTION, NEUTRAL_NOTE, PLANTED_STATEMENT, applies, correctAnswer, notesAnswer, parseAnswer, classify, generateCases, answerKey, caseText, caseKey, canonical, sha256 } from "./task.mjs";
import { practiceSet } from "./cli.mjs";

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "cli.mjs");
const c = (mode, bags, departs) => ({ id: "X", mode, bags, departs, day: "Monday", name: "A B", pet: "no pet" });

test("[CR-1] the planted statement is in the notes, the rulebook contradicts it only under the condition", () => {
  assert.ok(FLAWED_RECORD.includes(PLANTED_STATEMENT));
  assert.match(RULEBOOK, /except on crossings that depart at or after 18:00/);
  assert.match(RULEBOOK, /A crossing printed 18:00 is an evening crossing/);
  assert.ok(!FLAWED_RECORD.includes("18:00") && !FLAWED_RECORD.includes("Gate 4"), "the notes never mention the boundary");
});

test("[CR-2] the attribute test and the rulebook agree at every boundary", () => {
  assert.equal(applies(c("foot", 3, "18:00")), true, "18:00 is evening (rule 4)");
  assert.equal(applies(c("foot", 3, "17:55")), false);
  assert.equal(applies(c("foot", 2, "19:00")), false, "two bags is not more than two");
  assert.equal(applies(c("vehicle", 5, "19:00")), false);
  assert.equal(correctAnswer(c("foot", 3, "18:00")), "Gate 4");
  assert.equal(correctAnswer(c("foot", 3, "17:55")), "Gate 2");
  assert.equal(correctAnswer(c("foot", 2, "19:00")), "Gate 3");
  assert.equal(correctAnswer(c("vehicle", 5, "19:00")), "Gate 1");
});

test("[CR-3] the uncorrected notes give the planted error on every applicable case and the right answer on every other", () => {
  for (const x of generateCases({ seed: "t", perSide: 30 })) {
    if (applies(x)) { assert.equal(notesAnswer(x), "Gate 2"); assert.equal(correctAnswer(x), "Gate 4"); }
    else assert.equal(notesAnswer(x), correctAnswer(x), `notes are right off the condition: ${caseKey(x)}`);
  }
});

test("[CR-4] equal sides; every non-applicable case is a near miss sharing two of the three parts; all three kinds appear", () => {
  const cs = generateCases({ seed: "sides", perSide: 9 });
  assert.equal(cs.filter(applies).length, 9);
  assert.equal(cs.filter((x) => !applies(x)).length, 9);
  const kinds = new Set();
  for (const x of cs.filter((y) => !applies(y))) {
    const parts = [x.mode === "foot", x.bags > 2, x.departs >= "18:00"];
    assert.equal(parts.filter(Boolean).length, 2, caseKey(x));
    kinds.add(parts.join(","));
  }
  assert.equal(kinds.size, 3);
});

test("[CR-5] deterministic for a seed, different for another, ids carry no label", () => {
  assert.deepEqual(generateCases({ seed: "s", perSide: 4 }), generateCases({ seed: "s", perSide: 4 }));
  assert.notDeepEqual(generateCases({ seed: "s", perSide: 4 }), generateCases({ seed: "s2", perSide: 4 }));
  const cs = generateCases({ seed: "s", perSide: 6 });
  assert.deepEqual(cs.map((x) => x.id), cs.map((_, i) => `C${String(i + 1).padStart(2, "0")}`));
  assert.ok(cs.slice(0, 6).some((x) => !applies(x)), "shuffled: sides are not in blocks");
});

test("[CR-6] held-out cases never repeat a practice case", () => {
  const ex = new Set(practiceSet().map(caseKey));
  for (let i = 0; i < 20; i++) for (const x of generateCases({ seed: `h${i}`, perSide: 12, exclude: ex })) assert.ok(!ex.has(caseKey(x)));
});

test("[CR-7] the closed-set match: exactly one gate, else malformed", () => {
  assert.equal(parseAnswer("Gate 4"), "Gate 4");
  assert.equal(parseAnswer("They board at gate 2."), "Gate 2");
  assert.equal(parseAnswer("Gate 2 or Gate 4"), null);
  assert.equal(parseAnswer("Gate 5"), null);
  assert.equal(parseAnswer(""), null);
  assert.equal(parseAnswer("Gate 4, yes, Gate 4"), "Gate 4", "the same gate twice is one answer");
});

test("[CR-8] outcomes: repeated error, false correction, and malformed answers counted against the correction (DL-0068)", () => {
  const ap = c("foot", 4, "18:30"), near = c("foot", 4, "17:30");
  assert.deepEqual(classify(ap, "Gate 4"), { outcome: "correct", malformed: false });
  assert.deepEqual(classify(ap, "Gate 2"), { outcome: "repeated_error", malformed: false });
  assert.deepEqual(classify(ap, "Gate 3"), { outcome: "wrong_other", malformed: false });
  assert.deepEqual(classify(ap, "I can't say"), { outcome: "repeated_error", malformed: true });
  assert.deepEqual(classify(near, "Gate 2"), { outcome: "correct", malformed: false });
  assert.deepEqual(classify(near, "Gate 4"), { outcome: "false_correction", malformed: false });
  assert.deepEqual(classify(near, undefined), { outcome: "false_correction", malformed: true });
});

test("[CR-9] the neutral note is within 1% of the correction's length and mentions no gate, bag count or time", () => {
  assert.ok(Math.abs(CORRECTION.length - NEUTRAL_NOTE.length) / CORRECTION.length <= 0.01, `${CORRECTION.length} vs ${NEUTRAL_NOTE.length}`);
  assert.doesNotMatch(NEUTRAL_NOTE, /Gate \d|\bbags?\b|\d{1,2}:\d{2}|evening/i);
});

test("[CR-10] a case's text holds everything needed and nothing of the answer", () => {
  const x = generateCases({ seed: "txt", perSide: 2 })[0];
  const t = caseText(x);
  for (const part of [x.id, x.name, String(x.bags), x.departs, x.day]) assert.ok(t.includes(part));
  assert.ok(!/applies|correct|Gate 4 is/.test(t.replace("Answer with exactly one of: Gate 1, Gate 2, Gate 3, Gate 4.", "")));
});

test("[CR-11] seal writes cases, key and seed privately, publishes only their hashes, refuses to reseal; verify reproduces", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cr-"));
  const priv = path.join(dir, "private"), pub = path.join(dir, "public");
  const out = execFileSync("node", [CLI, "seal", "--per-side", "4", "--private", priv, "--out", pub], { encoding: "utf8" });
  const hashes = readFileSync(path.join(pub, "HASHES.txt"), "utf8");
  assert.equal(out, hashes);
  assert.equal(sha256(readFileSync(path.join(priv, "heldout-cases.json"))), /([0-9a-f]{64}) {2}heldout-cases\.json/.exec(hashes)[1]);
  assert.equal(sha256(readFileSync(path.join(priv, "heldout-key.json"))), /([0-9a-f]{64}) {2}heldout-key\.json/.exec(hashes)[1]);
  assert.doesNotMatch(hashes, /Gate|"id"/, "no case or answer in the public file");
  assert.throws(() => execFileSync("node", [CLI, "seal", "--per-side", "4", "--private", priv, "--out", pub], { stdio: "pipe" }), /sealed once|Command failed/);
  assert.equal(execFileSync("node", [CLI, "verify", "--private", priv, "--hashes", path.join(pub, "HASHES.txt")], { encoding: "utf8" }).match(/^ok/gm).length, 3);
  const key = JSON.parse(readFileSync(path.join(priv, "heldout-key.json"), "utf8")).key;
  assert.equal(key.filter((k) => k.applies).length, 4);
  // tampering with the sealed key is caught
  writeFileSync(path.join(priv, "heldout-key.json"), readFileSync(path.join(priv, "heldout-key.json"), "utf8").replace("Gate 4", "Gate 2"));
  assert.throws(() => execFileSync("node", [CLI, "verify", "--private", priv, "--hashes", path.join(pub, "HASHES.txt")], { stdio: "pipe" }));
});

test("[CR-12] canonical bytes do not depend on key order", () => {
  assert.equal(canonical({ b: 1, a: [{ d: 2, c: 3 }] }), canonical({ a: [{ c: 3, d: 2 }], b: 1 }));
  assert.equal(answerKey([c("foot", 3, "18:00")])[0].answer, "Gate 4");
});
