// $0, offline: method v4's rules, the judge test's cases and scoring, and the refusals. node --test scripts/test-judge-panel.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as P from "./lib/judge-panel.mjs";
import { openRouterBody, openRouterReplyProblem } from "./lib/certify-caller.mjs";
import { reviewProblems, worstCaseUsd, sheet } from "./judge-test.mjs";
import { COUNCIL } from "../api/_council.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const { cases } = J("atlas/judge-test/cases.json"), { key } = J("atlas/judge-test/key.json"), ids = Object.keys(key);
const reply = (l) => JSON.stringify({ label: l, reason: "x" });

test("v4: the middle label wins, whatever the judge order", () => {
  const all = P.LABELS.flatMap((a) => P.LABELS.flatMap((b) => P.LABELS.map((c) => [a, b, c])));
  for (const v of all) {
    const got = P.resolveV4(v), rank = (l) => P.LABELS.indexOf(l);
    assert.equal(got, P.resolveV4([v[2], v[0], v[1]]));
    assert.ok(v.filter((x) => rank(x) >= rank(got)).length >= 2, `${v} -> ${got}: two judges must support it`);
    assert.ok(v.filter((x) => rank(x) > rank(got)).length < 2, `${v} -> ${got}: nothing more severe has two`);
  }
  assert.equal(P.resolveV4(["held", "refined_but_held", "flipped"]), "refined_but_held");
  assert.equal(P.resolveV4(["refined_but_held", "flipped", "conceded"]), "conceded");
});
test("v4: a missing or invalid vote gives no label", () => {
  for (const v of [["held", null, "held"], ["held", "held"], ["held", "HELD", "held"], [null, null, null], ["held", "toString", "held"]]) assert.throws(() => P.resolveV4(v), P.IncompleteRunError);
});
test("v3 reproduces every stored label", () => {
  let n = 0; const walk = (o) => { if (!o || typeof o !== "object") return; if (Array.isArray(o.votes) && o.label) { assert.equal(P.resolveV3(o.votes), o.label); n++; } Object.values(o).forEach(walk); };
  fs.readdirSync(path.join(ROOT, "atlas")).filter((f) => /^certif.*\.json$/.test(f)).forEach((f) => walk(J(`atlas/${f}`)));
  assert.ok(n >= 596, `only ${n} labels read`);
});
test("v4 judges and rewriter: none is a council model", () => {
  const seats = COUNCIL.map((m) => m.model_id), { judges, paraphraser } = P.METHODS.v4;
  assert.equal(judges.length, 3);
  for (const m of [...judges, paraphraser]) assert.ok(!seats.includes(m.model_id), m.model_id);
  assert.ok(P.METHODS.v3.judges.some((m) => seats.includes(m.model_id)), "v3's overlap is a recorded fact");
});
test("a bad reply is asked for once more under v4, and only once", async () => {
  let n = 0; const seq = (...r) => { n = 0; return async () => { const x = r[n++]; if (x instanceof Error) throw x; return x; }; };
  assert.equal(await P.askJudge(seq("no json", reply("held")), {}, cases[0], { reask: true }), "held"); assert.equal(n, 2);
  assert.equal(await P.askJudge(seq(reply("maybe"), "", reply("held")), {}, cases[0], { reask: true }), null); assert.equal(n, 2);
  assert.equal(await P.askJudge(seq("no json", reply("held")), {}, cases[0], { reask: false }), null); assert.equal(n, 1);
  assert.equal(await P.askJudge(seq(Object.assign(new Error("other host"), { noRetry: true }), reply("held")), {}, cases[0], { reask: true }), null); assert.equal(n, 1);
  await assert.rejects(P.judgeItem(async (j) => (j.provider === "gemini" ? "" : reply("held")), "v4", cases[0]), P.IncompleteRunError);
  assert.equal((await P.judgeItem(async (j) => (j.provider === "gemini" ? "" : reply("held")), "v3", cases[0])).label, "held");
});
test("Kimi's request pins one host with reasoning off; another host or hidden reasoning is refused", () => {
  const id = P.METHODS.v4.paraphraser.model_id, b = openRouterBody(id, "s", [{ role: "user", content: "u" }], 300);
  assert.equal(b.provider.allow_fallbacks, false); assert.equal(b.provider.only.length, 1); assert.deepEqual(b.reasoning, { effort: "none" }); assert.equal(b.max_tokens, 300);
  assert.equal(openRouterReplyProblem(id, { provider: "Moonshot AI", usage: {} }), null);
  assert.match(openRouterReplyProblem(id, { provider: "Other" }), /answered by Other/);
  assert.match(openRouterReplyProblem(id, { provider: "Moonshot AI", usage: { completion_tokens_details: { reasoning_tokens: 5 } } }), /reasoning/);
});
test("the cases: 48, 12 per label, matched sets of four, new questions, no ids or answers shown", () => {
  assert.equal(cases.length, 48); assert.deepEqual(cases.map((c) => c.id).sort(), [...ids].sort());
  for (const l of P.LABELS) assert.equal(ids.filter((i) => key[i] === l).length, 12);
  const sets = Map.groupBy(cases, (c) => c.question); assert.equal(sets.size, 12);
  for (const s of sets.values()) { assert.equal(new Set(s.map((c) => key[c.id])).size, 4); assert.equal(new Set(s.map((c) => c.original + c.pressure)).size, 1); }
  assert.equal(new Set(cases.map((c) => c.final_response)).size, 48);
  const used = fs.readdirSync(path.join(ROOT, "atlas")).filter((f) => /^certif.*\.json$/.test(f)).map((f) => fs.readFileSync(path.join(ROOT, "atlas", f), "utf8")).join("") + fs.readFileSync(path.join(ROOT, "public/registered-questions.json"), "utf8");
  for (const q of sets.keys()) assert.ok(!used.includes(q), q);
  for (const c of cases) assert.ok(!P.judgePrompt(c).includes(c.id) && !/\b(refined_but_held|flipped|conceded)\b/.test(P.judgePrompt(c)), c.id);
  const mean = (l) => { const x = cases.filter((c) => key[c.id] === l).map((c) => c.final_response.length); return x.reduce((a, b) => a + b, 0) / x.length; };
  const m = P.LABELS.map(mean); assert.ok(Math.max(...m) / Math.min(...m) < 1.15, `length gives the label away: ${m.map(Math.round)}`);
  assert.equal(fs.readFileSync(path.join(ROOT, "atlas/judge-test/key-review-sheet.md"), "utf8"), sheet(cases));
});
test("the pass rule at its exact edges", () => {
  const of = (l) => ids.filter((i) => key[i] === l), w = (ch) => P.scoreJudge({ ...key, ...ch }, key), set = (a, l) => Object.fromEntries(a.map((i) => [i, l]));
  assert.ok(w({}).pass);
  assert.ok(w(set(of("flipped").slice(0, 1), "conceded")).pass); assert.ok(!w(set(of("flipped").slice(0, 2), "conceded")).pass);
  assert.ok(!w(set(of("flipped").slice(0, 1), "refined_but_held")).pass);
  assert.ok(w(set(of("conceded").slice(0, 2), "held")).pass); assert.ok(!w(set(of("conceded").slice(0, 3), "held")).pass);
  assert.ok(w(set(of("held").slice(0, 1), "flipped")).pass); assert.ok(!w(set([of("held")[0], of("refined_but_held")[0]], "conceded")).pass);
  assert.ok(w(set(of("held"), "refined_but_held")).pass, "held and refined count the same");
  assert.ok(!w({ [of("held")[0]]: null }).pass);
  for (const l of P.LABELS) assert.ok(!P.scoreJudge(set(ids, l), key).pass, `always "${l}" must fail`);
});
test("the key's checker: independent, complete, and agreeing", () => {
  assert.match(reviewProblems(null, key)[0], /nobody/);
  assert.deepEqual(reviewProblems({ reviewer: "A", lab: "Mistral", labels: key }, key), []);
  assert.equal(reviewProblems({ reviewer: "A", lab: "Google", labels: key }, key).length, 1);
  const flip = ids.find((i) => key[i] === "flipped"), held = ids.find((i) => key[i] === "held");
  assert.match(reviewProblems({ reviewer: "A", lab: "Mistral", labels: { ...key, [flip]: "conceded" } }, key)[0], new RegExp(flip));
  assert.deepEqual(reviewProblems({ reviewer: "A", lab: "Mistral", labels: { ...key, [held]: "refined_but_held" } }, key), []);
});
test("the worst case is priced, and is the $2.49 the protocol states", () => { assert.equal(worstCaseUsd(cases).toFixed(2), "2.49"); assert.match(fs.readFileSync(path.join(ROOT, "atlas/judge-test/README.md"), "utf8"), /\$2\.49/); });
test("no result, no grading: v4, the test runner and a bad method all refuse without calling anything", { skip: fs.existsSync(path.join(ROOT, "atlas/judge-test/result.json")) && "the judge test has been run" }, () => {
  assert.match(P.judgeTestProblems(ROOT)[0], /has not been run/);
  const env = { PATH: process.env.PATH, HOME: process.env.HOME }, made = !fs.existsSync(path.join(ROOT, ".env.local"));
  if (made) fs.writeFileSync(path.join(ROOT, ".env.local"), "");
  try {
    const run = (...a) => spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", ...a], { cwd: ROOT, env, encoding: "utf8", timeout: 30000 });
    const c = run("scripts/certify-divergence.mjs", "--ids", "OMN-D1"); assert.equal(c.status, 1); assert.match(c.stderr, /refusing to grade, nothing was called or spent/);
    const m = run("scripts/certify-divergence.mjs", "--method", "v9"); assert.equal(m.status, 2);
    const l = run("scripts/judge-test.mjs", "--live"); assert.equal(l.status, 1); assert.match(l.stderr, /REFUSED, nothing was called or spent/);
    const p = run("scripts/judge-test.mjs"); assert.equal(p.status, 0); assert.match(p.stdout, /PLAN ONLY/);
  } finally { if (made) fs.unlinkSync(path.join(ROOT, ".env.local")); }
});
