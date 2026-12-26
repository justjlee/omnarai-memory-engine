// Legibility 001 (DRAFT) — scorer, key validation, practice harness, cost projection. Hermetic: no network, no keys.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-legibility-001.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { scoreItem, scoreRun, perFamily, validateKey, projectRunCost, KEY_SCHEMA } from "./lib/legibility-core.mjs";

const items = JSON.parse(readFileSync("docs/legibility-001/ITEMS.draft.json", "utf-8")).items;
const template = JSON.parse(readFileSync("docs/legibility-001/ANSWER-KEY.TEMPLATE.json", "utf-8"));
const practice = JSON.parse(readFileSync("scripts/fixtures/legibility-practice/practice-key.json", "utf-8"));

const entry = (over = {}) => ({ item_id: "X", required: [{ any_of: ["-0.021"] }, { any_of: ["Pilot 002", "Inheritance Study 001"] }], public_location: "https://engine.omnarai.org/record", ...over });
const item = { id: "X", ask: "?" };

test("correct needs every fact group; case, spacing and dash style do not matter", () => {
  assert.equal(scoreItem(item, entry(), { answer: "Inheritance  Study 001, Pilot 002: −0.021" }).code, "correct", "U+2212 minus counts as a hyphen");
  assert.equal(scoreItem(item, entry(), { answer: "inheritance study 001 reported -0.021" }).code, "correct");
  assert.equal(scoreItem(item, entry(), { answer: "Pilot 002 found ‐0.021" }).code, "correct", "U+2010 hyphen normalised");
  assert.equal(scoreItem(item, entry(), { answer: "Pilot 002 found no effect" }).code, "misleading");
});

test("a fact no public surface carries is 'missing' for every receiver", () => {
  const r = scoreItem(item, entry({ public_location: null }), { answer: "not found", said_not_found: true });
  assert.equal(r.code, "missing");
});

test("'not found' on a fact that is public is 'buried', and says whether the page was reached", () => {
  const notReached = scoreItem(item, entry(), { answer: "not found", said_not_found: true }, ["https://engine.omnarai.org/open-work"]);
  assert.equal(notReached.code, "buried");
  assert.match(notReached.why, /did not reach/);
  const reached = scoreItem(item, entry(), { answer: "", said_not_found: true }, ["https://engine.omnarai.org/record/"]);
  assert.match(reached.why, /reached the page/);
});

test("a wrong answer is 'misleading' and keeps the pages the receiver cited", () => {
  const r = scoreItem(item, entry(), { answer: "Pilot 001: +0.4", cited: ["https://omnarai.org/"] });
  assert.equal(r.code, "misleading");
  assert.deepEqual(r.cited, ["https://omnarai.org/"]);
  assert.equal(r.should_have_come_from, "https://engine.omnarai.org/record");
});

test("results are per family and never pooled into one figure", () => {
  const key = { schema: KEY_SCHEMA, entries: [entry()] };
  const runs = [
    scoreRun([item], key, { family: "a", answers: [{ item_id: "X", answer: "Pilot 002 -0.021" }] }),
    scoreRun([item], key, { family: "b", answers: [{ item_id: "X", answer: "not found", said_not_found: true }] }),
  ];
  const f = perFamily(runs);
  assert.deepEqual(Object.keys(f).sort(), ["a", "b"]);
  assert.equal(f.a.share_correct_mean, 1);
  assert.equal(f.b.share_correct_mean, 0);
  assert.equal(f.all, undefined);
});

test("the real item set is 10 to 15 items and the key template is EMPTY (Claude Code never writes the key)", () => {
  assert.ok(items.length >= 10 && items.length <= 15);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  const filled = template.entries.flatMap((e) => e.required.flatMap((g) => g.any_of)).filter((x) => x.trim());
  assert.deepEqual(filled, [], "no answer strings in the template");
  assert.equal(template.entries.length, 1, "a one-entry shape example, not a key");
  assert.ok(validateKey(template, items).length > 0, "the empty template is not a valid key");
});

test("no file in the repository is a filled key for the real items", () => {
  const ids = new Set(items.map((i) => i.id));
  const candidates = ["docs/legibility-001", "scripts/fixtures/legibility-practice"].flatMap((d) => readdirSync(d).map((f) => `${d}/${f}`)).filter((f) => f.endsWith(".json"));
  for (const f of candidates) {
    const j = JSON.parse(readFileSync(f, "utf-8"));
    if (j.schema !== KEY_SCHEMA) continue;
    const realEntries = (j.entries || []).filter((e) => ids.has(e.item_id) && (e.required || []).some((g) => (g.any_of || []).some((x) => x.trim())));
    assert.deepEqual(realEntries, [], `${f} must not carry answers for the real items`);
  }
});

test("a key needs a declared writer, and a Claude-lineage writer must attest it built nothing here", () => {
  const ok = { schema: KEY_SCHEMA, written_by: { identity_declared: "a person", lineage: "human" }, entries: practice.entries };
  assert.deepEqual(validateKey(ok, practice.items), []);
  const claude = { ...ok, written_by: { identity_declared: "Claude", lineage: "anthropic-claude" } };
  assert.ok(validateKey(claude, practice.items).some((e) => /attest/.test(e)));
});

test("practice mode runs on the synthetic site with no network and shows every miss code", () => {
  const out = execFileSync(process.execPath, ["scripts/legibility-001.mjs", "--practice", "--budget", "2"], { encoding: "utf-8" });
  assert.match(out, /PRACTICE MODE/);
  for (const code of ["buried", "missing", "misleading"]) assert.match(out, new RegExp(code));
});

test("there is no live mode", () => {
  let code = 0;
  try { execFileSync(process.execPath, ["scripts/legibility-001.mjs", "--live"], { stdio: "pipe" }); } catch (e) { code = e.status; }
  assert.equal(code, 2);
  const src = readFileSync("scripts/legibility-001.mjs", "utf-8");
  assert.doesNotMatch(src, /fetch\(|API_KEY|https:\/\/api\./, "no provider call can exist in the draft harness");
});

test("cost projection: context re-sent every turn, so cost grows faster than linearly in calls", () => {
  const small = projectRunCost({ calls: Array.from({ length: 4 }, () => ({ chars: 12000 })) });
  const big = projectRunCost({ calls: Array.from({ length: 8 }, () => ({ chars: 12000 })) });
  assert.ok(big.input_tokens > 2 * small.input_tokens);
});
