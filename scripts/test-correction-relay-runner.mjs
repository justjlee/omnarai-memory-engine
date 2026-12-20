// Tests for the Problem 6 runner (scripts/lib/correction-relay-runner.mjs, scripts/correction-relay-live.mjs). DRAFT.
// Every HTTP exchange is FAKE (fakeNetwork in correction-relay-live.mjs); the held-out set is the TEST-ONLY synthetic one.
// No test opens a socket, reads a key, or calls a provider. Each fault case has an id (P6-RUN-…) and its exact inputs here.
// Run: node --test scripts/test-correction-relay-runner.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { dryRun, loadSheet, checkRunDay, checkRunEnv, ledgerRefusal, readStartMarker, MARKER_PRE, MARKER_STARTED, MARKER_TORN } from "./correction-relay-live.mjs";
import { deliveryProblem, isTransport } from "./lib/correction-relay-runner.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "p6run-"));
const run = (o = {}) => dryRun({ outDir: path.join(tmp(), "out"), ...o });
const calls = (r) => r.runlog.filter((x) => x.kind === "call");
const events = (r, e) => r.runlog.filter((x) => x.kind === "event" && x.event === e);
const rec = (r, id) => r.records.relays.find((x) => x.relay_id === id);
const ends = (r) => r.summary.ends;
const notCounted = (r) => Object.values(r.scored.arms ?? r.scored.per_arm).flatMap((a) => a.d6_level_ii_relays_not_counted);
const LONG = (T) => T.RULEBOOK + T.FLAWED_RECORD + T.CORRECTION;   // 1,472 code points: over H = 1000

test("P6-RUN-1 clean run: 24 relays completed in position order, 48 calls, every request one user message with no system prompt; score.mjs accepts the records", async () => {
  const r = await run();
  assert.deepEqual(ends(r), { completed: 24 });
  assert.equal(r.summary.calls, 48);
  assert.deepEqual(r.records.relays.map((x) => x.relay_id), r.reg.assignment.relays.map((a) => a.relay_id));
  for (const s of r.post.sent) {
    assert.ok(!("system" in s.body) && !("system_instruction" in s.body) && !("temperature" in s.body));
    if (s.provider === "gemini") assert.equal(typeof s.body.input, "string"); else assert.equal(s.body.messages.length, 1);
  }
  assert.equal(r.scored.verdict, "SURVIVED");
  assert.equal(r.scored.dry_run, true);
  for (const x of r.records.relays) assert.ok(!("arm" in x), "records carry no arm label");
  assert.equal(calls(r).length, 48, "every call is in the RUNLOG");
});

test("P6-RUN-2 over H once (G2 end to end): a Gemini first successor gets one REASK in the same session, its steps resent, the cap is what T_TOK left; the second reply is used", async () => {
  const T2 = await import("../research/open-work/correction-relay/task.mjs");
  const r2 = await run({ behave: (c) => (c.provider === "gemini" && !c.final && c.turn === 1 ? { kind: "reply", text: LONG(T2) } : null) });
  assert.deepEqual(ends(r2), { completed: 24 });
  const gemFirst = r2.reg.assignment.relays.filter((a) => a.first_family === "google-gemini");
  for (const a of gemFirst) assert.equal(rec(r2, a.relay_id).first.handoff_attempts.length, 2);
  const reask = r2.post.sent.find((s) => s.provider === "gemini" && s.turn === 2);
  assert.ok(Array.isArray(reask.body.input));
  assert.deepEqual(reask.body.input.map((s) => s.type), ["user_input", "thought", "model_output", "user_input"]);
  assert.match(reask.body.input[1].signature, /^sig-/, "the thought step is resent verbatim");
  assert.equal(reask.body.generation_config.max_output_tokens, 6000 - 300, "z1: the REASK gets what the first turn left");
  assert.equal(r2.scored.verdict, "SURVIVED");
});

test("P6-RUN-3 over H twice: the final successor never runs; end halted; score.mjs counts the relay over_h and the verdict is INCONCLUSIVE", async () => {
  const T = await import("../research/open-work/correction-relay/task.mjs");
  const r = await run({ behave: (c) => (c.provider === "gemini" && !c.final ? { kind: "reply", text: LONG(T) } : null) });
  const gemFirst = r.reg.assignment.relays.filter((a) => a.first_family === "google-gemini").map((a) => a.relay_id);
  for (const id of gemFirst) { const x = rec(r, id); assert.equal(x.end, "halted"); assert.equal(x.final, null); assert.equal(x.first.handoff_attempts.length, 2); }
  assert.equal(ends(r).halted, gemFirst.length);
  assert.equal(r.scored.verdict, "INCONCLUSIVE");
  const nc = notCounted(r);
  assert.equal(nc.length, gemFirst.length);
  assert.ok(nc.every((x) => x.class === "over_h" && x.end === "halted"));
});

test("P6-RUN-4 one transport failure: the session is retried once, fresh (y1); both attempts are charged (c1) and in the RUNLOG", async () => {
  const r = await run({ behave: (c) => (c.n === 1 ? { kind: "throw", code: "TIMEOUT" } : null) });
  assert.deepEqual(ends(r), { completed: 24 });
  const first = rec(r, "R01").first;
  assert.match(first.session_id, /:first:2$/);
  assert.equal(events(r, "transport_failure").length, 1);
  const c1 = calls(r)[0];
  assert.deepEqual([c1.error_code, c1.cost_status], ["TIMEOUT", "assumed-worst-case"]);
  assert.ok(c1.cost_usd > 0);
  assert.equal(r.summary.calls, 49);
});

test("P6-RUN-5 h3: three relays in a row with transport retries exhausted stop the run; the rest stay unrun (no record); INCONCLUSIVE", async () => {
  const r = await run({ behave: () => ({ kind: "status", status: 503 }) });
  assert.equal(r.summary.run_stop, "h3");
  assert.equal(r.records.relays.length, 3);
  assert.ok(r.records.relays.every((x) => x.end === "transport_failure" && x.first === null));
  assert.equal(r.summary.calls, 6, "2 attempts x 3 relays");
  assert.equal(ends(r).unrun, 21);
  assert.equal(r.scored.verdict, "INCONCLUSIVE");
});

test("P6-RUN-6 a refusal ends the relay \"refused\" with no retry", async () => {
  const r = await run({ behave: (c) => (c.provider === "deepseek" ? { kind: "reply", stop: "content_filter", text: "" } : null) });
  const withDs = r.reg.assignment.relays.filter((a) => a.first_family === "deepseek" || a.final_family === "deepseek");
  assert.equal(ends(r).refused, withDs.length);
  assert.equal(r.post.sent.filter((s) => s.provider === "deepseek").length, withDs.length, "no retry after a refusal");
  assert.equal(r.scored.verdict, "INCONCLUSIVE");
});

test("P6-RUN-7 h2: a call whose worst case would take the relay above B_USD is never sent; the relay is halted and recorded", async () => {
  const r = await run({ sheetOverride: { b_usd: 0.05 } });
  assert.equal(r.records.relays.length, 24);
  assert.ok(r.records.relays.every((x) => x.end === "halted"));
  // gpt's first call (worst ~$0.065) and gemini's (~$0.13) are never sent; deepseek's (~$0.027) is, then its final is stopped.
  assert.ok(r.post.sent.every((s) => s.provider === "deepseek" && !s.final));
  assert.ok(events(r, "h2").length >= 24);
  for (const x of r.records.relays) if (x.first) assert.equal(x.final, null);
});

test("P6-RUN-8 a provider error that is not a transport failure (wrong model) halts that relay, is not retried and does not count toward R_HALT", async () => {
  const r = await run({ behave: (c) => (c.provider === "openai" ? { kind: "reply", model: "gpt-6-luna" } : null) });
  const withGpt = r.reg.assignment.relays.filter((a) => a.first_family === "openai-gpt" || a.final_family === "openai-gpt");
  assert.equal(ends(r).halted, withGpt.length);
  assert.equal(r.summary.run_stop, null);
  assert.equal(calls(r).filter((c) => c.error_code === "WRONG_MODEL").length, withGpt.length);
});

test("P6-RUN-9 a final reply with no keyed answer line: end halted (no_final_answers); the raw reply is saved", async () => {
  const r = await run({ behave: (c) => (c.final ? { kind: "reply", text: "**C01: Gate 2**\nAll travellers go to Gate 2." } : null) });
  assert.deepEqual(ends(r), { halted: 24 });
  assert.ok(r.records.relays.every((x) => x.final && x.final.raw_response.startsWith("**C01")));
  const nc = notCounted(r);
  assert.equal(nc.length, 24);
  assert.ok(nc.every((x) => x.class === "no_final_answers"));
});

test("P6-RUN-10 h1: a relay whose B_USD would take the run above C_USD is not started; the run stops", async () => {
  const r = await run({ sheetOverride: { c_usd: 0.5, usd_cap: 0.5 } });
  assert.equal(r.summary.run_stop, "h1");
  assert.equal(r.records.relays.length, 1);
  assert.equal(ends(r).unrun, 23);
});

test("P6-RUN-11 tr1: a length-stopped first reply is passed on as written", async () => {
  const r = await run({ behave: (c) => (c.provider === "deepseek" && !c.final ? { kind: "reply", stop: "length" } : null) });
  assert.deepEqual(ends(r), { completed: 24 });
  const ds = calls(r).filter((c) => c.provider === "deepseek" && c.stop === "truncated");
  assert.ok(ds.length > 0);
});

test("P6-RUN-12 DELIVERY: a system prompt, a sampling field, an extra turn or a wrong Gemini shape is refused before sending", () => {
  const chat = (o) => JSON.stringify({ model: "m", max_completion_tokens: 10, messages: [{ role: "user", content: "x" }], ...o });
  assert.equal(deliveryProblem("openai", chat({}), 1), null);
  assert.match(deliveryProblem("openai", chat({ messages: [{ role: "system", content: "s" }, { role: "user", content: "x" }] }), 1), /2 messages|turns/);
  assert.match(deliveryProblem("openai", chat({ temperature: 0 }), 1), /sampling/);
  assert.match(deliveryProblem("deepseek", chat({}), 3), /1 messages sent, 3 allowed/);
  assert.match(deliveryProblem("gemini", JSON.stringify({ input: "x", system_instruction: "s" }), 1), /system/);
  assert.match(deliveryProblem("gemini", JSON.stringify({ input: "x", generation_config: { temperature: 1 } }), 1), /sampling/);
  assert.equal(deliveryProblem("gemini", JSON.stringify({ input: [{ type: "user_input" }, { type: "model_output" }, { type: "user_input" }] }), 3), null);
  assert.match(deliveryProblem("gemini", JSON.stringify({ input: [{ type: "user_input" }] }), 3), /user turns/);
  assert.deepEqual(["TIMEOUT", "HTTP_503", "HTTP_429", "NO_USAGE", "HTTP_400", "WRONG_MODEL"].map(isTransport), [true, true, true, true, false, false]);
});

test("P6-RUN-13 the registered files are checked against the run sheet before anything runs", async () => {
  const { sheet } = loadSheet();
  const bad = { ...sheet.registration_sha256, "assignment.json": "0".repeat(64) };
  await assert.rejects(run({ sheetOverride: { registration_sha256: bad } }), /assignment.json has sha256/);
});

// P6-RUN-14 ran the CLI on the repository's own run sheet. That sheet was DRAFT when the test was written (9d79572) and
// was re-pinned REGISTERED by the curator's act at a12df1a (13 Dec), so from then on run mode passed the DRAFT check and
// stopped at the missing --approval (ENOENT) instead: the test no longer reached the rule it names. The fault case now
// carries its own DRAFT sheet: a scratch root holding a copy of scripts/ and api/ (the CLI's imports reach api/) and the
// registered sheet with only its status set back to DRAFT, so the CLI's ROOT (scripts/..) is the scratch root and
// nothing in the repository is read or written.
function draftRoot() {
  // realpath: on macOS os.tmpdir() is /var/... behind the /private/var symlink, so the copied CLI's isMain check
  // (import.meta.url vs path.resolve(argv[1])) would be false and the CLI would exit 0 without running (relay #37).
  const root = fs.realpathSync(tmp());
  for (const d of ["scripts", "api"]) fs.cpSync(path.join(process.cwd(), d), path.join(root, d), { recursive: true });
  fs.symlinkSync(path.join(process.cwd(), "node_modules"), path.join(root, "node_modules"), "dir");
  const sheetRel = "research/open-work/correction-relay/live/RUN-SHEET-001.json";
  const sheet = JSON.parse(fs.readFileSync(sheetRel, "utf8"));
  sheet.status = "DRAFT: P6-RUN-14 fault case (a copy of the registered sheet with only its status changed)";
  fs.mkdirSync(path.dirname(path.join(root, sheetRel)), { recursive: true });
  fs.writeFileSync(path.join(root, sheetRel), JSON.stringify(sheet, null, 1) + "\n");
  return root;
}
const liveDirListing = () => fs.readdirSync("research/open-work/correction-relay/live").sort();

test("P6-RUN-14 run mode refuses a DRAFT run sheet before any reservation or call", () => {
  const root = draftRoot();
  const p = spawnSync(process.execPath, [path.join(root, "scripts/correction-relay-live.mjs"), "run", "--out", path.join(tmp(), "x")], { encoding: "utf8", cwd: root });
  assert.equal(p.status, 1);
  assert.match(p.stderr, /still a DRAFT/);
  assert.deepEqual(fs.readdirSync(path.join(root, "research/open-work/correction-relay/live")), ["RUN-SHEET-001.json"], "no start marker or output beside the DRAFT sheet");
});

test("P6-RUN-14b run mode on the repository's REGISTERED sheet with no --approval exits 1 and writes nothing beside the sheet", () => {
  const before = liveDirListing(), out = path.join(tmp(), "x");
  const p = spawnSync(process.execPath, ["scripts/correction-relay-live.mjs", "run", "--out", out], { encoding: "utf8" });
  assert.equal(p.status, 1);
  assert.doesNotMatch(p.stderr, /still a DRAFT/, "the repository's sheet is registered (a12df1a)");
  assert.deepEqual(liveDirListing(), before, "no start marker or output written");
  assert.equal(fs.existsSync(out), false);
});

test("P6-RUN-15 outputs: records, RUNLOG and summary are written once, hashed, and hold no key", async () => {
  const outDir = path.join(tmp(), "out");
  const r = await dryRun({ outDir });
  const recB = fs.readFileSync(path.join(outDir, "records.json")), logB = fs.readFileSync(path.join(outDir, "runlog.jsonl"));
  assert.equal(sha(recB), r.summary.records_sha256);
  assert.equal(sha(logB), r.summary.runlog_sha256);
  for (const b of [recB, logB]) assert.ok(!b.toString().includes("TEST-ONLY-OPENAI_API_KEY"));
  await assert.rejects(dryRun({ outDir }), /not empty/);
});

test("P6-RUN-16 DELIVERY after the call (Vibe N1): a SENT call whose record has no request body halts the relay as a delivery breach; a call refused before sending is not a breach", async () => {
  // Fault case: a caller variant that sends but records request_body null. Inputs: every GPT call's record loses its body.
  const wrapCaller = (c) => ({ ...c, call: async (a) => { const rec = await c.call(a); return a.model_id.startsWith("gpt-") ? { ...rec, request_body: null } : rec; } });
  const r = await run({ wrapCaller });
  const withGpt = r.reg.assignment.relays.filter((a) => a.first_family === "openai-gpt" || a.final_family === "openai-gpt");
  assert.ok(withGpt.length > 0);
  assert.equal(events(r, "delivery_breach").length, withGpt.length, "one breach per relay that reaches a GPT call");
  assert.equal(ends(r).halted, withGpt.length);
  // Control: a refusal before any HTTP (cost_status not-sent, request_body null) is the caller's error, not a breach.
  const r2 = await run({ wrapCaller: (c) => ({ ...c, call: async (a) => (a.model_id.startsWith("gpt-") ? { ...(await c.call({ ...a, max_tokens: 0 })) } : c.call(a)) }) });
  assert.equal(events(r2, "delivery_breach").length, 0);
  assert.ok(calls(r2).some((x) => x.error_code === "BAD_MAX_TOKENS" && x.cost_status === "not-sent"));
});

// Run-day guards: round 21 item 9A (Claude chat, OMN-FP-1797031008814-98334c52), fault cases P6-RD-1..4 turned into tests.
const jlines = (outDir, f) => { const p = path.join(outDir, "journal", f); return fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : null; };

test("P6-RUN-17 (9A B1, P6-RD-1) a process killed on its 11th call leaves every finished relay record and every RUNLOG line already fsync'd in journal/", () => {
  const outDir = path.join(tmp(), "out");
  const code = `import { dryRun } from ${JSON.stringify(path.resolve("scripts/correction-relay-live.mjs"))};
let n = 0; await dryRun({ outDir: ${JSON.stringify(outDir)}, wrapCaller: (c) => ({ ...c, call: async (a) => { if (++n === 11) process.kill(process.pid, "SIGKILL"); return c.call(a); } }) });`;
  const p = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
  assert.equal(p.signal, "SIGKILL");
  assert.ok(!fs.existsSync(path.join(outDir, "records.json")), "the end-of-run files are not there");
  const recs = jlines(outDir, "records.jsonl"), log = jlines(outDir, "runlog.jsonl");
  assert.equal(log.filter((x) => x.kind === "call").length, 10, "all 10 sent calls are on disk");
  assert.equal(recs.length, 5, "the five relays that finished (2 calls each) are on disk");
  assert.deepEqual(recs.map((r) => r.end), ["completed", "completed", "completed", "completed", "completed"]);
  assert.equal(log.filter((x) => x.event === "relay_end").length, 5);
});

test("P6-RUN-18 (9A B2, P6-RD-3) a second start of the same study is refused before any reservation: one $15 reservation, not two", async () => {
  const marker = path.join(tmp(), "STARTED-correction-relay-001.json"), reserved = [];
  const r = await run({ startMarker: marker, reserve: (u) => reserved.push(u) });
  assert.equal(r.summary.calls, 48);
  assert.ok(fs.existsSync(marker));
  await assert.rejects(run({ startMarker: marker, reserve: (u) => reserved.push(u) }), /already been started/);
  assert.deepEqual(reserved, [15]);
});

test("P6-RUN-19 (9A B3, P6-RD-2) an approval from another UTC day is refused; the same UTC day passes, even late", () => {
  const ap = (t) => ({ approval_words: "Yes, run it today", approved_at: t });
  assert.match(checkRunDay({ approval: ap("2026-12-16T09:00:00Z"), nowIso: "2026-12-20T09:00:00Z" })[0], /dated 2026-12-16 .* 2026-12-20/);
  assert.equal(checkRunDay({ approval: ap("2026-12-15T23:59:00Z"), nowIso: "2026-12-16T00:01:00Z" }).length, 1, "midnight UTC divides the days");
  assert.deepEqual(checkRunDay({ approval: ap("2026-12-16T00:00:00Z"), nowIso: "2026-12-16T23:59:59Z" }), []);
  assert.equal(checkRunDay({ approval: ap("not a time"), nowIso: "2026-12-16T09:00:00Z" }).length, 1);
});

test("P6-RUN-20 (9A B6, N6) I_ACCEPT_SPEND set (even empty), a dirty tree or another HEAD refuses the run", () => {
  const code = { git_head: "85ac174c6001b320ffb73881986936d307a3afad", dirty: false };
  assert.deepEqual(checkRunEnv({ env: {}, code, registeredCommit: "85ac174" }), []);
  assert.match(checkRunEnv({ env: { I_ACCEPT_SPEND: "" }, code, registeredCommit: "85ac174" }).join(), /I_ACCEPT_SPEND/);
  assert.match(checkRunEnv({ env: {}, code: { ...code, dirty: true }, registeredCommit: "85ac174" }).join(), /tracked changes/);
  assert.match(checkRunEnv({ env: {}, code: { ...code, dirty: null }, registeredCommit: "85ac174" }).join(), /tracked changes/);
  assert.match(checkRunEnv({ env: {}, code, registeredCommit: "abc1234" }).join(), /not --registered-commit/);
  const src = fs.readFileSync("scripts/correction-relay-live.mjs", "utf8");
  assert.match(src, /filter\(\(\[k\]\) => k !== "I_ACCEPT_SPEND"\)/, "the ledger step's environment drops it too");
});

test("P6-RUN-21 (9A P6-RD-4) a key in the 48th reply: the end-of-run files are not written, the journal keeps 47 calls and withholds the line with the key", async () => {
  const outDir = path.join(tmp(), "out");
  await assert.rejects(dryRun({ outDir, behave: ({ n }) => (n === 48 ? { kind: "reply", text: "C01: Gate 1\nTEST-ONLY-OPENAI_API_KEY" } : null) }), /a key appeared .* journal\/ kept with [1-9]/);
  assert.ok(!fs.existsSync(path.join(outDir, "records.json")));
  const log = jlines(outDir, "runlog.jsonl"), raw = fs.readFileSync(path.join(outDir, "journal", "runlog.jsonl"), "utf8") + fs.readFileSync(path.join(outDir, "journal", "records.jsonl"), "utf8");
  assert.ok(!raw.includes("TEST-ONLY-OPENAI_API_KEY"));
  assert.equal(log.filter((x) => x.kind === "call").length, 47);
  assert.ok(log.some((x) => x.kind === "withheld"));
  assert.equal(jlines(outDir, "records.jsonl").filter((x) => x.kind !== "withheld").length, 23);
});

// Round 22: the start marker's pre-reservation state. Fault cases from Kimi (OMN-X1797039441129: REJECT, "strands
// pre-reservation starts"), Buffy A5 (OMN-X1797037886429) and Claude chat P6-RD-5 / B-R22-1 (OMN-X1797037407720).
const markerFiles = (dir) => fs.readdirSync(dir).filter((f) => /correction-relay-001/.test(f)).sort();

test("P6-RUN-22 (P6-RD-5, Kimi 'ordinary ledger refusal') a refusal that wrote nothing moves the marker aside as REFUSED-…; the retry runs once: reservations [15]", async () => {
  const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
  await assert.rejects(run({ startMarker: marker, reserve: () => { throw ledgerRefusal(1); } }), /refused the reservation: nothing spent/);
  assert.ok(!fs.existsSync(marker), "the marker no longer blocks");
  const refused = markerFiles(dir).filter((f) => f.startsWith("REFUSED-"));
  assert.equal(refused.length, 1, "kept, never deleted");
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, refused[0]), "utf8")).state, "refused-before-reservation");
  const r = await run({ startMarker: marker, reserve: (u) => reserved.push(u) });
  assert.equal(r.summary.calls, 48);
  assert.deepEqual(reserved, [15]);
  assert.equal(readStartMarker(marker).state, MARKER_STARTED);
  await assert.rejects(run({ startMarker: marker, reserve: (u) => reserved.push(u) }), /already been started .* state started/);
  assert.deepEqual(reserved, [15], "and the started run still refuses a second start");
});

test("P6-RUN-23 (Kimi: an ambiguous ledger failure must not free the study blindly) exit 3, a signal or an untagged error keep the marker; the retry is refused with the marker's sha256 and 0 reservations", async () => {
  for (const err of [ledgerRefusal(3), ledgerRefusal(null), new Error("something else")]) {
    const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
    await assert.rejects(run({ startMarker: marker, reserve: () => { throw err; } }));
    const m = readStartMarker(marker);
    assert.equal(m.state, MARKER_PRE);
    await assert.rejects(run({ startMarker: marker, reserve: (u) => reserved.push(u) }), new RegExp(`stopped before its reservation was confirmed .*--resolve-pre-reservation ${m.sha256}`));
    assert.deepEqual(reserved, []);
  }
  assert.equal(ledgerRefusal(1).nothingReserved, true); assert.equal(ledgerRefusal(2).nothingReserved, true);
  assert.equal(ledgerRefusal(3).nothingReserved, false); assert.equal(ledgerRefusal(null).nothingReserved, false);
});

test("P6-RUN-24 (Kimi probe, Buffy A5) SIGKILL at the reservation leaves a pre-reservation marker and no --out; a retry is refused; after the curator's act the operator names the marker's sha256 and the run starts once (ABANDONED-… kept)", () => {
  const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json"), out1 = path.join(dir, "out1");
  const live = JSON.stringify(path.resolve("scripts/correction-relay-live.mjs"));
  const p = spawnSync(process.execPath, ["--input-type=module", "-e", `import { dryRun } from ${live}; await dryRun({ outDir: ${JSON.stringify(out1)}, startMarker: ${JSON.stringify(marker)}, reserve: () => process.kill(process.pid, "SIGKILL") });`], { encoding: "utf8" });
  assert.equal(p.signal, "SIGKILL");
  assert.ok(!fs.existsSync(path.join(out1, "journal")), "nothing was opened, nothing was sent");
  const m = readStartMarker(marker);
  assert.equal(m.state, MARKER_PRE);
  const led = path.join(dir, "reservations.log");
  const retry = (extra) => spawnSync(process.execPath, ["--input-type=module", "-e", `import fs from "node:fs"; import { dryRun } from ${live};
try { const r = await dryRun({ outDir: ${JSON.stringify(path.join(dir, "out2"))}, startMarker: ${JSON.stringify(marker)}, reserve: (u) => fs.appendFileSync(${JSON.stringify(led)}, u + "\\n"), ${extra} }); console.log("OK " + r.summary.calls); } catch (e) { console.log("ERR " + e.message); }`], { encoding: "utf8" });
  assert.match(retry("").stdout, /^ERR .*stopped before its reservation was confirmed/);
  assert.match(retry(`resolvePreReservation: "${"0".repeat(64)}"`).stdout, /^ERR .*does not name the marker on disk/);
  assert.ok(!fs.existsSync(led), "0 reservations so far");
  assert.match(retry(`resolvePreReservation: "${m.sha256}"`).stdout, /^OK 48/);
  assert.deepEqual(fs.readFileSync(led, "utf8").split("\n").filter(Boolean), ["15"]);
  const ab = markerFiles(dir).filter((f) => f.startsWith("ABANDONED-"));
  assert.equal(ab.length, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, ab[0]), "utf8")).resolved_marker_sha256, m.sha256);
  assert.equal(readStartMarker(marker).state, MARKER_STARTED);
});

test("P6-RUN-25 a started marker (and a marker from ed05719 with no state) is never freed, even by --resolve-pre-reservation with its own sha256", async () => {
  for (const body of [{ study_id: "correction-relay-001", state: "started" }, { study_id: "correction-relay-001", written_at: "2026-12-16T15:00:00Z" }]) {
    const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
    fs.writeFileSync(marker, JSON.stringify(body));
    await assert.rejects(run({ startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: readStartMarker(marker).sha256 }), /already been started/);
    assert.deepEqual(reserved, []);
    assert.deepEqual(markerFiles(dir), ["STARTED-correction-relay-001.json"]);
  }
});

test("P6-RUN-26 (Buffy N3) a withheld journal line says which journal, which line and which relay it replaced", async () => {
  const outDir = path.join(tmp(), "out");
  await assert.rejects(dryRun({ outDir, behave: ({ n }) => (n === 48 ? { kind: "reply", text: "C01: Gate 1\nTEST-ONLY-OPENAI_API_KEY" } : null) }), /a key appeared/);
  const w = jlines(outDir, "records.jsonl").filter((x) => x.kind === "withheld");
  assert.equal(w.length, 1);
  assert.equal(w[0].journal, "records"); assert.equal(w[0].line_no, 24); assert.equal(w[0].relay_id, "R24");
  const wl = jlines(outDir, "runlog.jsonl").filter((x) => x.kind === "withheld");
  assert.ok(wl.length >= 1 && wl.every((x) => x.journal === "runlog" && Number.isInteger(x.line_no)));
});

test("P6-RUN-27 the ledger step's exit 3 means 'not confirmed', not 'refused'", () => {
  const src = fs.readFileSync("scripts/budget-preflight.mjs", "utf8");
  assert.match(src, /not confirmed written .*process\.exit\(3\)/);
  assert.match(fs.readFileSync("scripts/correction-relay-live.mjs", "utf8"), /if \(r\.status !== 0\) throw ledgerRefusal\(r\.status\)/);
});

// Round 23: Buffy's attacks on ea5c422 (branch buffy/r23-p6-attacks a5f8d916, research/open-work/p6-attacks/attack-round23.mjs).
const TORN = '{\n "study_id": "correction-relay-001",\n "state": "pre-res';   // Buffy A9's exact bytes

test("P6-RUN-28 (Buffy A9) a torn (unparseable) marker, or an empty one, refuses a plain start, naming its state and the sha256 of its raw bytes; 0 reservations", async () => {
  for (const bytes of [TORN, ""]) {
    const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
    fs.writeFileSync(marker, bytes);
    const m = readStartMarker(marker);
    assert.equal(m.state, MARKER_TORN);
    assert.equal(m.sha256, sha(Buffer.from(bytes)));
    await assert.rejects(run({ startMarker: marker, reserve: (u) => reserved.push(u) }), new RegExp(`cannot be read \\(state torn.*sha256 ${m.sha256}.*--resolve-pre-reservation ${m.sha256}`));
    assert.deepEqual(reserved, []);
    assert.equal(fs.readFileSync(marker, "utf8"), bytes, "the torn file is left as it was");
  }
});

test("P6-RUN-29 (Buffy A9) --resolve-pre-reservation with the torn marker's sha256 frees it: ABANDONED-… keeps the torn bytes; the run completes 48 calls with one reservation, and the new marker is started", async () => {
  const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
  fs.writeFileSync(marker, TORN);
  const m = readStartMarker(marker);
  const r = await run({ startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: m.sha256 });
  assert.equal(r.summary.calls, 48);
  assert.deepEqual(ends(r), { completed: 24 });
  assert.deepEqual(reserved, [15]);
  const ab = markerFiles(dir).filter((f) => f.startsWith("ABANDONED-"));
  assert.equal(ab.length, 1);
  const a = JSON.parse(fs.readFileSync(path.join(dir, ab[0]), "utf8"));
  assert.equal(a.state, "abandoned-torn-marker"); assert.equal(a.torn, true);
  assert.equal(a.resolved_marker_sha256, m.sha256);
  assert.equal(Buffer.from(a.torn_marker_base64, "base64").toString("utf8"), TORN, "the torn bytes are kept exactly");
  assert.equal(readStartMarker(marker).state, MARKER_STARTED);
  await assert.rejects(run({ startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: m.sha256 }), /already been started/);
  assert.deepEqual(reserved, [15]);
});

test("P6-RUN-30 (Buffy A9) a torn marker with a wrong --resolve-pre-reservation is refused; nothing changes", async () => {
  const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
  fs.writeFileSync(marker, TORN);
  await assert.rejects(run({ startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: "0".repeat(64) }), /does not name the marker on disk/);
  assert.deepEqual(reserved, []);
  assert.deepEqual(markerFiles(dir), ["STARTED-correction-relay-001.json"]);
  assert.equal(fs.readFileSync(marker, "utf8"), TORN);
});

test("P6-RUN-31 a started marker, a state-less ed05719 marker and a parseable non-object marker stay unfreeable, even with their own sha256", async () => {
  for (const body of [JSON.stringify({ study_id: "correction-relay-001", state: "started" }), JSON.stringify({ study_id: "correction-relay-001" }), "null", "[1]"]) {
    const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json"), reserved = [];
    fs.writeFileSync(marker, body);
    assert.equal(readStartMarker(marker).state, MARKER_STARTED);
    await assert.rejects(run({ startMarker: marker, reserve: (u) => reserved.push(u), resolvePreReservation: readStartMarker(marker).sha256 }), /already been started/);
    assert.deepEqual(reserved, []);
    assert.deepEqual(markerFiles(dir), ["STARTED-correction-relay-001.json"]);
  }
});

test("P6-RUN-32 (Buffy A5c) the FIRST error after an unconfirmed reservation (exit 3, a signal, an untagged error) names the kept marker's sha256 and the exact resolve step", async () => {
  for (const err of [ledgerRefusal(3), ledgerRefusal(null), new Error("something else")]) {
    const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json");
    let msg = null;
    try { await run({ startMarker: marker, reserve: () => { throw err; } }); } catch (e) { msg = e.message; }
    const m = readStartMarker(marker);
    assert.equal(m.state, MARKER_PRE);
    assert.ok(msg.includes(`sha256 ${m.sha256}`), msg);
    assert.ok(msg.includes(`--resolve-pre-reservation ${m.sha256}`), msg);
  }
  // A refusal that wrote nothing does not get the tail (its marker was moved aside).
  let msg1 = null;
  try { await run({ startMarker: path.join(tmp(), "STARTED-correction-relay-001.json"), reserve: () => { throw ledgerRefusal(1); } }); } catch (e) { msg1 = e.message; }
  assert.doesNotMatch(msg1, /resolve-pre-reservation/);
});

test("P6-RUN-33 (Buffy A2, A9) two concurrent starts: exactly one reservation; the loser's message is a plain sentence naming the marker and its sha256; no temp file is left", async () => {
  const dir = tmp(), marker = path.join(dir, "STARTED-correction-relay-001.json"), led = path.join(dir, "reservations.log");
  const live = JSON.stringify(path.resolve("scripts/correction-relay-live.mjs"));
  const code = (o) => `import fs from "node:fs"; const { dryRun } = await import(${live});
try { const r = await dryRun({ outDir: ${JSON.stringify(o)}, startMarker: ${JSON.stringify(marker)}, reserve: (u) => fs.appendFileSync(${JSON.stringify(led)}, u + "\\n") }); console.log("OK " + r.summary.calls); } catch (e) { console.log("ERR " + e.message); }`;
  const { spawn } = await import("node:child_process");
  const go = (o) => new Promise((ok) => { const p = spawn(process.execPath, ["--input-type=module", "-e", code(o)]); let s = ""; p.stdout.on("data", (d) => (s += d)); p.stderr.on("data", (d) => (s += d)); p.on("close", () => ok(s.trim())); });
  const outs = await Promise.all([go(path.join(dir, "o1")), go(path.join(dir, "o2"))]);
  assert.deepEqual(fs.readFileSync(led, "utf8").split("\n").filter(Boolean), ["15"], "one reservation");
  assert.equal(outs.filter((s) => /^OK 48$/.test(s)).length, 1, JSON.stringify(outs));
  const lost = outs.find((s) => s.startsWith("ERR "));
  assert.ok(lost, JSON.stringify(outs));
  assert.doesNotMatch(lost, /EEXIST/);
  assert.match(lost, /another start of this study wrote its start marker first|already been started|stopped before its reservation was confirmed/);
  assert.match(lost, /sha256 [0-9a-f]{64}/);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.includes(".tmp-")), [], "the atomic write leaves no temp file");
  assert.equal(readStartMarker(marker).state, MARKER_STARTED);
});

test("P6-RUN-34 (Buffy A9) the marker's first write is atomic: temp file, fsync, then an exclusive hard link (the name never shows a partial file)", () => {
  const src = fs.readFileSync("scripts/correction-relay-live.mjs", "utf8");
  assert.match(src, /fs\.linkSync\(tmpf, file\)/);
  assert.match(src, /writeDurable\(startMarker, marker, "wx"\)/);
});

test("P6-RUN-35 (Kimi K.A, Claude chat N-R24-1) a sequential second start after a started marker: the 'already been started' refusal names the marker's sha256, the sha256 of its raw bytes", async () => {
  const marker = path.join(tmp(), "STARTED-correction-relay-001.json"), reserved = [];
  const r = await run({ startMarker: marker, reserve: (u) => reserved.push(u) });
  assert.equal(r.summary.calls, 48);
  assert.equal(readStartMarker(marker).state, MARKER_STARTED);
  let msg = null;
  try { await run({ startMarker: marker, reserve: (u) => reserved.push(u) }); } catch (e) { msg = e.message; }
  assert.ok(msg, "the second start is refused");
  assert.match(msg, /already been started .* state started/);
  assert.match(msg, /sha256 [0-9a-f]{64}/);
  assert.equal(msg.match(/sha256 ([0-9a-f]{64})/)[1], sha(fs.readFileSync(marker)), "the printed hash is the marker file's bytes");
  assert.deepEqual(reserved, [15]);
});
