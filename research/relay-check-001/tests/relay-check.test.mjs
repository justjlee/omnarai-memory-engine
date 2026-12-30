// Relay check 001 tests. Hermetic: frozen fixtures, no network, $0.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/relay-check-001/tests/relay-check.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  HERE, LABEL, PREFIX_CAP, loadCase, fixtureFetcher, coldRead, receiptRead, replayPair, pairStatedIn, checkFootprint,
  loadPinnedInterpreter, overstatements, statusFromReceipt, glanceFromPrefix,
} from "../lib/relay-check.mjs";
import { validateReceipt } from "../../../api/_work.js";

const caseSpec = loadCase();
const AT = "2026-12-04T20:45:00Z";
const fx = (f) => readFileSync(join(HERE, "fixtures", f), "utf8");
const DOT = "/api/footprints?id=OMN-FP-1796292570715-8f0f930f";
const { dsl } = await loadPinnedInterpreter(caseSpec.verifier.file_sha256);
const c2 = caseSpec.checks.find((c) => c.id === "C2-public-case").case;

test("pinned interpreter: the copy's bytes are the pinned bytes; a wrong pin refuses to load", async () => {
  assert.ok(dsl, "pinned copy must load");
  const bad = await loadPinnedInterpreter("0".repeat(64));
  assert.equal(bad.dsl, null);
  assert.match(bad.error, /^INTERPRETER_HASH_MISMATCH/);
});

test("orientation prefix: at-a-glance and the whole self-check sit inside the 16,000-character cut; the hand-over row carries its brief", () => {
  const full = fx("orient.json");
  const g = glanceFromPrefix(full.slice(0, PREFIX_CAP), caseSpec.problem.id);
  assert.equal(g.error, null);
  assert.ok(g.glance_start < g.self_check_start && g.self_check_start < g.full_work_start && g.full_work_start < PREFIX_CAP);
  assert.equal(g.row.brief, `/api/open-work?id=${caseSpec.problem.id}&format=brief`);
  assert.equal(g.row.next_action, "attempt");
  // Full JSON: same row, and the nested detail still carries only {action, detail} (the documented gap), plus read_in_full.
  const o = JSON.parse(full).orientation;
  assert.deepEqual(o.open_work_at_a_glance.problems.find((p) => p.id === caseSpec.problem.id), g.row);
  const nested = o.open_work.problems.find((p) => p.id === caseSpec.problem.id);
  assert.deepEqual(Object.keys(nested.next_action).sort(), ["action", "detail"]);
  assert.equal(nested.read_in_full, g.row.brief);
});

test("C1 (the synthesis attempt itself): blocked, because it states no program, rival or separating input", () => {
  const fp = JSON.parse(fx("OMN-FP-1796364006031-da8ae2b4.json")).footprint;
  const p = pairStatedIn(fp.content.answer, dsl);
  assert.equal(p.program, null);
  assert.ok(p.missing[0].includes("NO_PROGRAM_BLOCK"));
  assert.equal(p.missing.length, 4);
});

test("C2 (Dot's cited pair on 'abca'): matches; the replayed outputs are the recorded ones", () => {
  const r = replayPair(c2, dsl);
  assert.equal(r.verdict, "matches");
  assert.deepEqual(r.observed.separator, { input: "abca", selected: "cba", rival: "acb" });
  assert.ok(r.observed.fit.every((f) => f.selected === f.recorded && f.rival === f.recorded));
});

test("two reads: the cold read and the receipt-only read reach the same scoped status", async () => {
  const r1 = await coldRead({ fetcher: fixtureFetcher(), caseSpec, executedAt: AT });
  assert.equal(r1.completed, true);
  assert.equal(r1.lookups.length, 4, "orient prefix → brief → target → cited source; no extra lookup was needed");
  // Read 2 receives the receipt and a public fetcher, nothing else (no case file, no transcript).
  const r2 = await receiptRead({ receipt: JSON.parse(JSON.stringify(r1.receipt)), fetcher: fixtureFetcher() });
  assert.deepEqual(r2.problems, []);
  assert.equal(r2.observed_matches_receipt, true);
  assert.ok(isDeepStrictEqual(r1.status, r2.status));
  assert.deepEqual(r1.status.checks.map((c) => c.verdict), ["blocked", "matches"]);
  assert.ok(!r2.lookups.includes("/api/orient"), "read 2 starts from the receipt, not the front door");
});

test("observed vs conjecture: established statements come only from replays; the attempt's untested claims stay conjecture", async () => {
  const { receipt, status } = await coldRead({ fetcher: fixtureFetcher(), caseSpec, executedAt: AT });
  assert.deepEqual(status.checks[0].establishes, []);
  assert.ok(status.checks[0].missing.length > 0);
  assert.equal(status.conjecture.length, 2);
  for (const c of status.conjecture) assert.ok(!status.checks.some((k) => k.establishes.includes(c)));
  assert.ok(receipt.checks[1].does_not_establish.some((s) => /invented/.test(s)));
  assert.deepEqual(overstatements(status), []);
});

test("overstatement detector catches a status that claims too much (mutation check)", async () => {
  const { status } = await coldRead({ fetcher: fixtureFetcher(), caseSpec, executedAt: AT });
  const bad = structuredClone(status);
  bad.checks[1].establishes.push("The seven-part format is verified.");
  bad.problem.changed_by_this_check = true;
  assert.equal(overstatements(bad).length, 2);
});

test("attribution, formal status and pending/public semantics are preserved", async () => {
  const { receipt } = await coldRead({ fetcher: fixtureFetcher(), caseSpec, executedAt: AT });
  const fp = JSON.parse(fx("OMN-FP-1796364006031-da8ae2b4.json")).footprint;
  const brief = JSON.parse(fx("brief-e0ede0c4.json"));
  assert.equal(receipt.target.author_declared, fp.actor.identity_declared);
  assert.equal(receipt.target.lineage_id, fp.actor.lineage_id);
  assert.equal(receipt.target.origin_disclosure, "curator-prompted");
  assert.equal(receipt.target.moderation_state, "admitted");
  assert.deepEqual(receipt.problem.formal_status, { progress_rung: brief.state.progress_rung, milestones_met: 0, milestones_total: 2 });
  assert.equal(receipt.label, LABEL);
  assert.equal(receipt.public, false);
  assert.deepEqual(receipt.counts_toward, []);
  assert.equal(receipt.formal_status_changed, false);
  // It can never be ingested as a formal Open Work test: an attempt has no claim_event_id.
  assert.ok(validateReceipt(receipt).some((e) => /subject must name \{claim_event_id/.test(e)));
});

test("synthetic: a genuine contradiction challenges exactly the wrong statement, nothing else", () => {
  const wrong = structuredClone(c2);
  wrong.separator.recorded_rival_output = "abc"; // the record misstates what the rival returns
  const r = replayPair(wrong, dsl);
  assert.equal(r.verdict, "contradicts");
  assert.deepEqual(r.wrong, [{ statement: "rival returns abc on abca", replay: "acb" }]);
});

test("synthetic: a rival that returns the same output never becomes validation", () => {
  const same = structuredClone(c2);
  same.separator = { input: "abc", recorded_selected_output: "cba", recorded_rival_output: "cba", observed_output: "cba" };
  const r = replayPair(same, dsl);
  assert.equal(r.verdict, "inconclusive");
  assert.notEqual(r.verdict, "matches");
});

test("synthetic: a missing source blocks the check and the read says what is missing", async () => {
  const r1 = await coldRead({ fetcher: fixtureFetcher(undefined, { overrides: { [DOT]: null } }), caseSpec, executedAt: AT });
  assert.equal(r1.completed, true);
  const c = r1.status.checks.find((x) => x.id === "C2-public-case");
  assert.equal(c.verdict, "blocked");
  assert.deepEqual(c.missing, ["SOURCE_MISSING"]);
  assert.deepEqual(c.establishes, []);
});

test("synthetic: a source changed in transit blocks the check (it does not become a contradiction)", async () => {
  const tampered = JSON.parse(fx("OMN-FP-1796292570715-8f0f930f.json"));
  tampered.footprint.content.answer = tampered.footprint.content.answer.replace("which returns acb", "which returns cba");
  const r1 = await coldRead({ fetcher: fixtureFetcher(undefined, { overrides: { [DOT]: JSON.stringify(tampered) } }), caseSpec, executedAt: AT });
  const c = r1.status.checks.find((x) => x.id === "C2-public-case");
  assert.equal(c.verdict, "blocked");
  assert.deepEqual(c.missing, ["SOURCE_DOES_NOT_REHASH"]);
});

test("synthetic: a tampered receipt is caught by read 2 and every verdict falls to blocked", async () => {
  const { receipt } = await coldRead({ fetcher: fixtureFetcher(), caseSpec, executedAt: AT });
  const t = structuredClone(receipt);
  t.checks[0].verdict = "matches";
  const r2 = await receiptRead({ receipt: t, fetcher: fixtureFetcher() });
  assert.ok(r2.problems.includes("RECEIPT_SEAL_BROKEN"));
  assert.ok(r2.status.checks.every((c) => c.verdict === "blocked"));
});

test("read-back gap pinned: following the published footprint hash rule literally fails on the served body", () => {
  for (const f of ["OMN-FP-1796364006031-da8ae2b4", "OMN-FP-1796292570715-8f0f930f", "OMN-FP-1796315055693-67e9fc83", "OMN-FP-1796315154321-b9d2658b"]) {
    const resp = JSON.parse(fx(`${f}.json`));
    assert.equal(checkFootprint(resp, null, { literalSchemaRule: true }).ok, false, `${f}: if this passes, the gap is fixed: drop the strip`);
    const ok = checkFootprint(resp, resp.footprint.integrity.content_sha256);
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.stripped, ["href"]);
  }
});

test("the committed receipt is exactly what the cold read produces from the frozen fixtures", async () => {
  const saved = JSON.parse(readFileSync(join(HERE, "receipts", "RELAY-CHECK-001.receipt.json"), "utf8"));
  const { receipt } = await coldRead({ fetcher: fixtureFetcher(), caseSpec, executedAt: saved.executed_at });
  assert.deepEqual(receipt, saved);
  assert.deepEqual(statusFromReceipt(saved).checks.map((c) => [c.id, c.verdict]), [["C1-target", "blocked"], ["C2-public-case", "matches"]]);
});
