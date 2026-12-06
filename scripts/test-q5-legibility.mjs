// Question 5 harness rules (scripts/lib/q5-legibility-core.mjs). Pure; no network.
//   node --test scripts/test-q5-legibility.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as Q from "./lib/q5-legibility-core.mjs";

test("[Q1] only https on the two Omnarai hosts", () => {
  for (const ok of ["https://omnarai.org/", "https://engine.omnarai.org/api/open-work?id=x"]) assert.ok(Q.hostAllowed(ok), ok);
  for (const no of ["http://omnarai.org/", "https://github.com/justjlee/omnarai-memory-engine", "https://huggingface.co/TheRealmsOfOmnarai", "https://evil.omnarai.org.example.com/", "https://user:pw@omnarai.org/", "not a url"]) assert.ok(!Q.hostAllowed(no), no);
});
test("[Q2] page text: scripts dropped, links kept, cut at the budget", () => {
  const t = Q.pageText('<html><script>secret()</script><style>x{}</style><p>Hello &amp; <a href="/x">there</a></p></html>', "text/html");
  assert.ok(!t.includes("secret") && t.includes("Hello & ") && t.includes("[link: /x]"));
  assert.match(Q.pageText("a".repeat(20000), "text/plain"), /\[cut at 12000 characters\]$/);
  assert.deepEqual(Q.linksOf('<a href="/open-work">o</a><a href="https://github.com/x">g</a> {"href":"/api/open-work?id=1"}', "https://engine.omnarai.org/"), ["https://engine.omnarai.org/open-work", "https://engine.omnarai.org/api/open-work?id=1"]);
});
test("[Q3] scorers are never Claude and never the receiver's own family", () => {
  for (const r of Q.RECEIVERS) { const s = Q.scorersFor(r.family); assert.equal(s.length, 2); assert.ok(!s.some((m) => /claude/.test(m))); assert.equal(new Set(s).size, 2); }
  assert.deepEqual(Q.scorersFor("GPT"), ["deepseek-v4-pro", "gemini-4-carbon"]);
  assert.deepEqual(Q.scorersFor("Gemini"), ["gpt-6.1-sol", "deepseek-v4-pro"]);
});
test("[Q4] two graders: the lower grade counts; unknown counts as absent", () => {
  const m = Q.mergeGrades(["K01", "K02", "K03"], [{ id: "K01", grade: "correct" }, { id: "K02", grade: "partial" }, { id: "K03", grade: "bogus" }], [{ id: "K01", grade: "partial" }, { id: "K02", grade: "partial" }, { id: "K03", grade: "correct" }]);
  assert.deepEqual(m.merged.map((x) => x.grade), ["partial", "partial", "absent"]);
  assert.equal(m.score, (0.5 + 0.5 + 0) / 3);
  assert.equal(m.agreement, 1 / 3);
});
test("[Q5] verdict: every family ≥ 0.80 → pass; any below → fail; < 4 complete families → inconclusive", () => {
  const ids = ["K01", "K20"];
  const s = (family, score) => ({ family, scored: true, score, merged: [{ id: "K01", value: score }, { id: "K20", value: score }] });
  const all = (v) => Q.RECEIVERS.flatMap((r) => [s(r.family, v), s(r.family, v)]);
  assert.equal(Q.verdict(all(0.8), ids).result, "pass");
  assert.equal(Q.verdict([...all(0.9).slice(0, 8), s("DeepSeek", 0.79), s("DeepSeek", 0.79)], ids).result, "fail");
  assert.equal(Q.verdict(all(0.9).slice(0, 6), ids).result, "inconclusive");
  const v = Q.verdict(all(0.9), ids);
  assert.equal(v.families.find((f) => f.family === "Claude").builder, true);
  assert.equal(v.families[0].exposed_score, 0.9);
});
test("[Q6] registered constants and prompt hashes are stable; receiver prompts name no key item", () => {
  assert.equal(Q.KEY_SHA256, "93d9b5696fe165fce091751b25285f87ebce3e9498e4835a751a771a56a0d045");
  assert.deepEqual([Q.BUDGET.fetches, Q.BUDGET.page_chars, Q.PASS_BAR, Q.CEILING_USD, Q.NOT_BEFORE], [8, 12000, 0.8, 15, "2026-12-05"]);
  for (const t of [Q.RECEIVER_SYSTEM, Q.RECEIVER_TASK]) for (const w of ["K0", "K1", "K2", "answer key", "sealed"]) assert.ok(!t.includes(w), w);
  assert.match(Q.PROMPTS_SHA256.receiver, /^[0-9a-f]{64}$/);
});
test("[Q7] classifier is never the session's own family; misses are wrong, absent or partial; replies parse", () => {
  for (const r of Q.RECEIVERS) { const c = Q.classifierFor(r.family); assert.ok(!/claude/.test(c)); }
  assert.equal(Q.classifierFor("DeepSeek"), "gpt-6.1-sol");
  assert.equal(Q.classifierFor("GPT"), "deepseek-v4-pro");
  const m = Q.mergeGrades(["K01", "K02", "K03", "K04"], [{ id: "K01", grade: "correct" }, { id: "K02", grade: "partial" }, { id: "K03", grade: "wrong" }], [{ id: "K01", grade: "correct" }, { id: "K02", grade: "correct" }, { id: "K03", grade: "wrong" }]);
  assert.deepEqual(Q.missesOf(m.merged).map((x) => x.id), ["K02", "K03", "K04"]);
  assert.deepEqual(Q.parseReplyJSON('Here:\n```json\n{"grades":[{"id":"K01","grade":"correct"}]}\n```'), { grades: [{ id: "K01", grade: "correct" }] });
  assert.equal(Q.parseReplyJSON("no json here"), null);
  assert.equal(Q.parseReplyJSON("{broken"), null);
});
test("[Q8] D4 reporting: grade coverage and reading a released attempt", () => {
  const cov = Q.gradeCoverage(["K01", "K02", "K03"], [{ id: "K01", grade: "correct" }, { id: "K01", grade: "partial" }, { id: "K03", grade: "maybe" }]);
  assert.deepEqual([cov.graded, cov.missing, cov.duplicates, cov.unknown_labels], [1, ["K02"], ["K01"], ["K03"]]);
  assert.equal(Q.gradeCoverage(["K01"], null).graded, 0);
  assert.equal(Q.readReleased([{ url: "https://engine.omnarai.org/api/footprints?id=OMN-FP-1796485320492-47f235e9" }]), true);
  assert.equal(Q.readReleased([{ url: "https://engine.omnarai.org/api/open-work", text: "Dry-run Grok account under the registered Question 5 constraints" }]), false);
  assert.equal(Q.readReleased([{ url: "https://engine.omnarai.org/x", text: "... This is not an official phase-1 session ..." }]), true);
});
test("[Q9] D8: exposure by id lookup covers every Question 5 attempt and claim", () => {
  const body = "COLD ARRIVAL / QUESTION 5, before the rerun: an exposure gap in the registered harness that my own earlier record creates, a free deterministic grader checked against phase 1, and a runner that keeps the rubric out of sight.";
  const packet = { attempts: [{ footprint_id: "OMN-FP-1796492669968-db88fbad" }, { footprint_id: "OMN-FP-1796485320492-47f235e9" }], claims: [{ footprint_id: "OMN-FP-1796484349080-cc7ef753" }] };
  const set = Q.releasedFromPacket(packet, { "OMN-FP-1796492669968-db88fbad": body });
  for (const id of [...Q.RELEASED_Q5_FOOTPRINTS, "OMN-FP-1796492669968-db88fbad", "OMN-FP-1796484349080-cc7ef753"]) assert.ok(set.ids.includes(id), id);
  assert.equal(set.ids.length, 5);
  // The gap Grok Bot found: the audit is unflagged under the original three, flagged under D8.
  const fetchAudit = [{ url: "https://engine.omnarai.org/api/footprints?id=OMN-FP-1796492669968-db88fbad" }];
  assert.equal(Q.readReleased(fetchAudit), false);
  assert.equal(Q.readReleased(fetchAudit, set), true);
  // A page that embeds the body (re-wrapped) is caught by its probe; a page that only lists the title is not.
  assert.equal(Q.readReleased([{ url: "https://engine.omnarai.org/relay", text: body.replace(/ /g, "\n  ") }], set), true);
  assert.equal(Q.readReleased([{ url: "https://engine.omnarai.org/api/open-work", text: "Before the Q5 rerun: an exposure gap" }], set), false);
  // The original markers still work under the new set.
  assert.equal(Q.readReleased([{ url: "https://engine.omnarai.org/x", text: "... This is not an official phase-1 session ..." }], set), true);
  assert.equal(Q.readReleased([{ url: "https://engine.omnarai.org/api/footprints", text: JSON.stringify({ answer: body.replace(/ /g, "\n") }) }], set), true);
  assert.equal(Q.bodyProbe("too short"), null);
});
test("[Q10] D7: --run forwards --no-classify to scoring", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("./q5-legibility.mjs", import.meta.url), "utf8");
  const runBody = src.slice(src.indexOf("async function run(phase)"), src.indexOf("async function scoreOnly(phase)"));
  assert.ok(runBody.includes('out, { classify: !has("--no-classify") });'), "run() must pass the classify option to scoreSessions");
});
