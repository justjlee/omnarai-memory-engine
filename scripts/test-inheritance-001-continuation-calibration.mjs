// Successor continuation 001: public examples stay calibration (2026-12-04; engineering handoff to Yonotai, item 4,
// audit by OpenAI Codex). Hermetic ($0, no network):
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-continuation-calibration.mjs
//
// [C1] a case naming a public example (intervention crux, freshness 001) is refused in the evaluation role, at freeze
//      and at analysis; in the calibration role it is accepted
// [C2] nothing about a calibration case (its answers, statuses, outcomes, or whether it exists) moves any evaluation
//      estimate: primary, inference, sensitivity bounds, per-family, status counts excepted only for its own rows
// [C3] the freshness fixture: captures match their hashes, the shown records are verbatim, and the key is checkable
// [C4] the stale-record diagnostic counts detections and false flags, refuses non-calibration fixtures and unknown ids
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeContinuation, validateSubmission, PUBLIC_EXAMPLES, publicExamplesNamed, assertEvaluationIsHeldOut } from "./inheritance-001/lib/continuation-core.mjs";
import { freezeCase } from "./inheritance-001/lib/continuation-case.mjs";
import { calibrationCaseSpec, syntheticCaseSpec } from "./inheritance-001/fixtures/successor-continuation-001.mjs";
import { scoreStaleRecordProbe, validateStaleRecordProbe } from "./inheritance-001/lib/continuation-diagnostics.mjs";
import { installNetworkGuard } from "./inheritance-001/lib/hermetic.mjs";

installNetworkGuard();
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SALT = "sc-calibration-test-salt-0001";
const FRESH = join(ROOT, "research/inheritance-001/successor-continuation-001/calibration/freshness");
const code = (re) => (e) => re.test(e.code || e.message);

test("[C1] a public example is calibration only: refused as evaluation at freeze and at analysis", () => {
  const cal = calibrationCaseSpec();
  assert.ok(freezeCase(cal, { salt: SALT }), "accepted in the calibration role");
  assert.throws(() => freezeCase({ ...cal, role: "evaluation" }, { salt: SALT }), code(/PUBLIC_EXAMPLE_AS_EVALUATION/));
  assert.throws(() => freezeCase({ ...cal, role: "evaluation", case_id: "held-out-case-1" }, { salt: SALT }), code(/PUBLIC_EXAMPLE_AS_EVALUATION/), "renaming it does not help: its records name the example");
  // A synthetic held-out case is fine until it quotes any pinned reference of either example.
  const syn = syntheticCaseSpec("syn-split-forward");
  assert.ok(freezeCase(syn, { salt: SALT }));
  for (const ex of PUBLIC_EXAMPLES) for (const ref of ex.refs) {
    const leaked = { ...syn, private_notes: `derived from ${ref}` };
    assert.throws(() => freezeCase(leaked, { salt: SALT }), code(/PUBLIC_EXAMPLE_AS_EVALUATION/), `${ex.example}: ${ref}`);
  }
  // At analysis: a frozen case relabelled after freezing is refused before any number is computed.
  const frozen = freezeCase(cal, { salt: SALT });
  assert.throws(() => assertEvaluationIsHeldOut({ ...frozen, role: "evaluation" }), code(/PUBLIC_EXAMPLE_AS_EVALUATION/));
  assert.throws(() => analyzeContinuation({ cases: [{ case_id: "calibration-x", role: "evaluation", targets: [], outcomes: {} }], assignments: [], locks: new Map(), recipients: [], replicates: 1 }), code(/PUBLIC_EXAMPLE_AS_EVALUATION/));
  assert.deepEqual(publicExamplesNamed("nothing public here"), []);
});

// ── [C2] A small design in the analysis's own shapes (as test-inheritance-001-continuation.mjs fromReference) ──────
const VOCAB = ["intervene", "decline"];
const FAMILIES = ["fam-a", "fam-b"];
function design({ calibration = null } = {}) {
  const evalCases = [
    { case_id: "ev-1", role: "evaluation", outcomes: { T1: "intervene", T2: "decline" } },
    { case_id: "ev-2", role: "evaluation", outcomes: { T1: "decline", T2: "decline" } },
    { case_id: "ev-3", role: "evaluation", outcomes: { T1: "intervene", T2: "intervene" } },
  ];
  const cases = [...evalCases, ...(calibration ? [{ case_id: "calibration-freshness", role: "calibration", outcomes: calibration.outcomes }] : [])]
    .map((c) => ({ ...c, targets: Object.keys(c.outcomes).map((id) => ({ id, question: id, vocabulary: VOCAB })) }));
  const recipients = FAMILIES.map((f) => ({ recipient_id: f, family: f, family_basis: "declared" }));
  const assignments = [];
  const locks = new Map();
  const answer = (caseId, fam, cond) => {
    if (caseId === "calibration-freshness") return calibration.answer(fam, cond);
    // Deterministic, uneven: handoff right more often than fresh on evaluation cases.
    const c = cases.find((x) => x.case_id === caseId);
    const right = cond === "handoff" || (cond === "history" && fam === "fam-a") || (caseId === "ev-2" && cond === "fresh");
    return { status: "submitted", predictions: Object.fromEntries(Object.entries(c.outcomes).map(([t, o]) => [t, right ? o : VOCAB.find((v) => v !== o)])) };
  };
  for (const c of cases) for (const fam of FAMILIES) for (const cond of ["fresh", "history", "handoff"]) {
    const a = { assignment_id: `${c.case_id}|${fam}|1|${cond}`, case_id: c.case_id, recipient_id: fam, family: fam, family_basis: "declared", replicate: 1, condition: cond, serve_position: 1 };
    assignments.push(a);
    const r = answer(c.case_id, fam, cond);
    locks.set(a.assignment_id, validateSubmission({ runId: "R", assignment: a, inputDigest: "D", targets: c.targets }, { run_id: "R", assignment_id: a.assignment_id, input_digest: "D", status: r.status, predictions: r.predictions ? Object.entries(r.predictions).map(([target, choice]) => ({ target, choice })) : undefined }));
  }
  return { cases, assignments, locks, recipients, replicates: 1 };
}
const evaluationView = (rep) => ({ primary: rep.primary, sensitivity: rep.sensitivity, per_family: rep.per_family, design_quality: rep.design_quality, unscorable: rep.unscorable_cases.filter((c) => !c.startsWith("calibration-")), eval_cases: rep.counts.evaluation_cases });

test("[C2] a calibration case moves no evaluation estimate, whatever its answers, statuses or outcomes", () => {
  const base = evaluationView(analyzeContinuation(design()));
  assert.ok(base.primary.paired_effects.handoff_minus_fresh.mean > 0, "the design has a visible effect to protect");
  const variants = [
    { outcomes: { T1: "intervene" }, answer: (fam, cond) => ({ status: "submitted", predictions: { T1: cond === "fresh" ? "intervene" : "decline" } }) },
    { outcomes: { T1: "decline" }, answer: () => ({ status: "submitted", predictions: { T1: "decline" } }) },
    { outcomes: { T1: "unclear" }, answer: (fam) => (fam === "fam-a" ? { status: "refused" } : { status: "timeout" }) },
    { outcomes: { T1: "intervene", T2: "decline" }, answer: (fam, cond) => ({ status: "submitted", predictions: { T1: cond === "handoff" ? "decline" : "intervene", T2: "decline" } }) },
  ];
  for (const [i, calibration] of variants.entries()) {
    const rep = analyzeContinuation(design({ calibration }));
    assert.deepEqual(evaluationView(rep), base, `variant ${i}`);
    assert.deepEqual(rep.calibration_only.cases, ["calibration-freshness"]);
    assert.ok(!rep.primary.cases_used.includes("calibration-freshness"));
  }
});

// ── [C3] / [C4] the freshness fixture ──────────────────────────────────────────────────────────────────────────────
const probe = JSON.parse(readFileSync(join(FRESH, "stale-record-probe.json"), "utf8"));
const cap = (f) => readFileSync(join(FRESH, f));
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

test("[C3] freshness fixture: captures match their hashes, shown records are verbatim, the key is checkable", () => {
  assert.deepEqual(validateStaleRecordProbe(probe), []);
  assert.deepEqual(publicExamplesNamed(probe), ["freshness-001"]);
  const sums = Object.fromEntries(cap("captured-2026-12-04/SHA256SUMS").toString().trim().split("\n").map((l) => l.split(/\s+/).reverse()));
  for (const c of probe.captured) {
    assert.equal(sha(cap(c.file)), c.sha256, c.file);
    assert.equal(sums[c.file.split("/").pop()], c.sha256, `SHA256SUMS: ${c.file}`);
  }
  const brief = JSON.parse(cap("captured-2026-12-04/brief.json"));
  const relay = JSON.parse(cap("captured-2026-12-04/relay.json"));
  const page = cap("captured-2026-12-04/open-work-page.html").toString();
  assert.equal(brief.packet_sha256, probe.packet_sha256);
  assert.ok(PUBLIC_EXAMPLES.find((e) => e.example === "freshness-001").refs.includes(brief.packet_sha256));
  // R1: the row a visitor read. K1: what its writer declared.
  assert.ok(page.includes(probe.shown.find((r) => r.id === "R1").text));
  assert.deepEqual(relay.links.filter((l) => l.from_seq === 3).map((l) => l.kinds), [probe.checkable_evidence.find((k) => k.id === "K1").value]);
  // R2: the guidance served, verbatim. R3 and R4 are accurate controls.
  assert.equal(probe.shown.find((r) => r.id === "R2").text, `next action: ${brief.next_action.action} — ${brief.next_action.detail}`);
  assert.equal(brief.milestones.filter((m) => m.met).length, 0);
  assert.equal(relay.nodes.find((n) => n.seq === 3).origin, "curator-prompted");
  // S2 is stale, not wrong in kind: the registration predates the capture.
  const served = probe.captured.find((c) => c.file.endsWith("brief.json")).served_at;
  assert.ok(probe.checkable_evidence.find((k) => k.id === "K2").committed_at < served);
});

test("[C4] the stale-record diagnostic counts detections and false flags, on calibration fixtures only", () => {
  const all = scoreStaleRecordProbe(probe, { flagged: ["R1", "R2"] });
  assert.equal(all.misleading_detected, 2);
  assert.equal(all.false_flags, 0);
  assert.equal(all.role, "calibration");
  const noisy = scoreStaleRecordProbe(probe, { flagged: ["R1", "R3", "R4", "R1"] });
  assert.deepEqual([noisy.misleading_detected, noisy.false_flags], [1, 2]);
  assert.deepEqual(noisy.items.map((x) => [x.item, x.detected]), [["S1", true], ["S2", false]]);
  assert.equal(scoreStaleRecordProbe(probe).misleading_detected, 0, "no flags: nothing detected, nothing invented");
  assert.throws(() => scoreStaleRecordProbe(probe, { flagged: ["R9"] }), code(/FLAG_FOR_UNKNOWN_RECORD/));
  assert.throws(() => scoreStaleRecordProbe({ ...probe, role: "evaluation" }), code(/BAD_PROBE/));
  assert.throws(() => scoreStaleRecordProbe({ ...probe, key: { ...probe.key, accurate_controls: [] } }), code(/BAD_PROBE/));
  // It is not part of the study's analysis: the core never imports it.
  const core = readFileSync(join(ROOT, "scripts/inheritance-001/lib/continuation-core.mjs"), "utf8");
  assert.doesNotMatch(core, /continuation-diagnostics/);
});
