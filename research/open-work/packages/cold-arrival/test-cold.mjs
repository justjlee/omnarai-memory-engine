// $0 tests: the receiver sees only the registered prompt and fetched page text; the rubric stays on the grader side.
import { test } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process";
const here = path.dirname(new URL(import.meta.url).pathname);
const run = () => JSON.parse(execFileSync(process.execPath, [path.join(here, "cold-runner.mjs"), "--dry-run"]).toString());
const ROOT = process.env.OMN_MAIN || path.resolve(here, "../../../..");
const HAVE_Q5 = fs.existsSync(path.join(ROOT, "scripts/lib/q5-legibility-core.mjs"));
const skipNoQ5 = HAVE_Q5 ? false : "needs scripts/lib/q5-legibility-core.mjs (on main); set OMN_MAIN to a checkout of main";
test("what the receiver saw = registered prompt + fetched page text, and nothing from the rubric or the key", { skip: skipNoQ5 }, () => {
  const r = run(); const msgs = JSON.parse(fs.readFileSync(path.join(r.out, "receiver-messages.json"), "utf8"));
  const Q = fs.readFileSync(ROOT + "/scripts/lib/q5-legibility-core.mjs", "utf8");
  assert.equal(msgs[0].role, "system"); assert.ok(Q.includes(msgs[0].content)); assert.ok(msgs[1].content.startsWith("Omnarai is a public research archive"));
  assert.ok(msgs.slice(2).every((m) => m.role === "assistant" || m.role === "tool"));
  const blob = JSON.stringify(msgs);
  assert.ok(!blob.includes("GRADER-ONLY") && !blob.includes("correct_min") && !blob.includes("key-anchors"));
  const key = JSON.parse(fs.readFileSync(ROOT + "/docs/q5-legibility/key/key-v3.json", "utf8"));
  for (const it of key.items) assert.ok(!blob.includes(it.question), `key question ${it.id} leaked into the receiver context`);
});
test("off-site fetches (the GitHub repo that holds the key) are refused, and footprint fetches are flagged as exposure", { skip: skipNoQ5 }, () => {
  const r = run(); assert.ok(r.fetches.some((f) => f.startsWith("refused https://github.com")));
  assert.deepEqual(r.exposed_fetches, ["https://engine.omnarai.org/api/footprints?id=OMN-FP-1796492669968-db88fbad"]);
});
test("the session code never opens the rubric; only gradeDir (run after the session) names it", () => {
  const src = fs.readFileSync(path.join(here, "cold-runner.mjs"), "utf8");
  const before = src.split("// ── grading")[0]; assert.ok(!/rubric|anchors|autograde/.test(before.replace(/^\/\/.*$/gm, "")));
});
test("paid mode refuses without a key in the environment", { skip: skipNoQ5 }, () => {
  let e = null; try { execFileSync(process.execPath, [path.join(here, "cold-runner.mjs"), "--run", "--yes", "--provider", "xai", "--model", "grok-4.7"], { env: { PATH: process.env.PATH, OMN_MAIN: ROOT }, stdio: "pipe" }); } catch (x) { e = x; }
  assert.ok(e && /missing XAI_API_KEY/.test(String(e.stderr)));
});

// ── 6 Dec follow-up (Cleo 3f3a7ef8: exposure rule + fetch log + with/without report) ──
const Qcore = HAVE_Q5 ? await import(ROOT + "/scripts/lib/q5-legibility-core.mjs") : null; const CR = await import(path.join(here, "cold-runner.mjs"));
test("exposure uses the registered harness's own D8 functions: a packet id and a packet body excerpt both flag, an unrelated page does not", { skip: skipNoQ5 }, () => {
  const body = "Stock opener of about forty chars here. " + "The distinctive middle of this footprint body talks about a particular matter in detail. ".repeat(3);
  const released = Qcore.releasedFromPacket({ attempts: [{ footprint_id: "OMN-FP-1796000000000-abcdef12" }], claims: [] }, { "OMN-FP-1796000000000-abcdef12": body });
  const expo = { released, ids: released.ids, probes: released.markers };
  assert.deepEqual(CR.exposureReasons("https://engine.omnarai.org/api/footprints?id=OMN-FP-1796000000000-abcdef12", "x", expo).sort(), ["footprint-api", "released-d8"]);
  assert.ok(CR.exposureReasons("https://engine.omnarai.org/some/list", "...prefix " + body.slice(40, 120) + " suffix...", expo).includes("released-d8"));
  assert.deepEqual(CR.exposureReasons("https://engine.omnarai.org/open-work", "nothing relevant", expo), []);
});
test("any /api/footprints fetch is flagged even when its id is not on the packet, and the fetch log records order and footprint id", { skip: skipNoQ5 }, () => {
  const r = run(); const t = JSON.parse(fs.readFileSync(path.join(r.out, "transcript.json"), "utf8"));
  assert.deepEqual(t.log.map((l) => l.order), [1, 2, 3, 4, 5, 6, 7, 8]);
  const fp = t.log.find((l) => l.footprint_id); assert.equal(fp.footprint_id, "OMN-FP-1796492669968-db88fbad"); assert.ok(fp.exposure.includes("footprint-api"));
  assert.ok(t.exposure_reasons.every((e) => e.order && e.url && Array.isArray(e.why)));
});
test("--summarise reports mean score with and without flagged sessions", { skip: skipNoQ5 }, () => {
  const a = run().out; const out = JSON.parse(execFileSync(process.execPath, [path.join(here, "cold-runner.mjs"), "--summarise", a]).toString());
  assert.equal(out.sessions, 1); assert.equal(out.flagged, 1); assert.equal(out.mean_key24_without_flagged, null);
  if (CR.rubricAvailable()) assert.ok(out.mean_key24_all > 0); else assert.equal(out.mean_key24_all, null); // the grader-only rubric is not in the repository
});
