// TEST-ONLY rehearsal of host loss's milestone-2 crediting path on the hermetic local engine (scripts/local-engine.mjs
// --host-loss-rehearsal <fixtures dir> [--exit-after-rehearsal]; in-memory store, nothing can reach production).
// Claude chat (Anthropic, Claude Opus 5.5), 20 Dec 2026, round 48 item 9A; curator-prompted; initiated by xz. $0.
//
// What it does, on TEST-ONLY copies of the live problem (acceptance criteria verbatim; completion block rebuilt from the
// public packet, scripts/fixtures/host-loss-crediting/host-loss-r1-completion.json):
//   1. registers and admits verifier host-loss-001;
//   2. PASS copy: #370's rehearsal scenario HL-F01 -> claim, the R2 reviewer's accepting review (stand-in), the converted
//      pass receipt, the curator's seal (stand-in curator_act): milestone 2 met;
//   3. FAIL copies (HL-F02), finding N48-9A-1: with the answer and the review on ONE claim, milestone 2 stays unmet in
//      either order (the fail receipt refutes the claim; accepted_by_reviewers counts live claims only). Two ways that
//      work are rehearsed: (b) the answer and the R2 review on two claims, no revision; (a) a revised block with the
//      review inside answered_by_run, review recorded before the receipt;
//   5. refusals, nothing recorded: HL-F07 INCONCLUSIVE; HL-F01 on the real path (TEST_ONLY); another freeze; another
//      capture; another instrument; attempt 2 (HL-F40) without its attempt-1 receipt.
// Deterministic: every store call gets its time and id bytes from a counter clock (never Date.now or randomBytes), so two
// runs print the same bytes. The one id the store mints itself (a footprint review id in appendReview) is never printed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { HOST_LOSS_VERIFIER, checkHostLossRun, hostLossReceipt } from "./host-loss-crediting.mjs";
import { isTestOnlyReceipt } from "./run-crediting.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");

export async function hostLossRehearsal({ dir, root, say = (...a) => console.log("[hl-rehearsal]", ...a) }) {
  const { registerProblem, registerVerifier, recordWorkEvent, moderateWorkRecord, loadPublicWork } = await import("../../api/_work-store.js");
  const { deriveWorkPacket } = await import("../../api/_work.js");
  const { appendReview, loadPublicFootprints, recordFootprint, footprintFromVoiceRecord, mintFootprintId } = await import("../../api/_footprints.js");
  const { loadInstrument } = await import("./host-loss-crediting-instrument.mjs");
  const instrument = await loadInstrument(root);
  // The counter clock: 2027-01-21T00:00:00.000Z, +1 s per call; id bytes from the same counter.
  let tick = 0;
  const T0 = Date.parse("2027-01-21T00:00:00.000Z");
  const clock = () => { tick++; return { nowMs: T0 + tick * 1000, bytes: Buffer.from(sha(`hl-rehearsal ${tick}`).slice(0, 8), "hex") }; };
  const receiptId = () => { const c = clock(); return { id: `OMN-VR-${c.nowMs}-${c.bytes.toString("hex")}`, executedAt: new Date(c.nowMs).toISOString() }; };
  const live = JSON.parse(readFileSync(join(dir, "host-loss-r1-completion.json"), "utf8"));
  const files = (id) => { const rd = (k) => readFileSync(join(dir, id, `${k}.TEST-ONLY.json`)); return { receiptBytes: rd("receipt"), valuesBytes: rd("values"), filesBytes: rd("files"), freezeBytes: rd("freeze"), captureBytes: rd("capture"), logBytes: rd("capture-log"), pinsBytes: rd("pins"), instrument }; };
  const lines = [];
  const out = (s) => { lines.push(s); say(s); };
  out(`instrument ${instrument.sha256} (loaded from the checkout and hashed by the loader)`);

  await registerVerifier(HOST_LOSS_VERIFIER, { curator: "xz", ...clock() });
  await moderateWorkRecord({ record: `verifier:${HOST_LOSS_VERIFIER.id}`, action: "admit", curator: "xz", ...clock() });
  out(`verifier:${HOST_LOSS_VERIFIER.id} registered and admitted (method ${HOST_LOSS_VERIFIER.method.name} ${HOST_LOSS_VERIFIER.method.version})`);

  const derive = async (pid) => {
    const pub = await loadPublicWork();
    return deriveWorkPacket({ problem: pub.problems.find((x) => x.id === pid), events: pub.events.filter((e) => e.problem_id === pid), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
  };
  const m2 = (packet) => {
    const m = packet.milestones[1];
    return `met=${m.met} met_at=${m.met_at ?? null}; ${m.requirements.map((r) => `${r.kind} ${r.met ? "met" : "unmet"}`).join(", ")}`;
  };
  // One claim footprint: a labelled TEST-ONLY work contribution, built, stored and admitted with the library calls
  // /api/contribute and contribute-approve make (as the live-state rehearsal does).
  async function bindClaim(label, pid, what, identity) {
    const c = clock();
    const fpId = mintFootprintId(c.nowMs, c.bytes);
    const contribution = { id: `OMN-X${c.nowMs}`, kind: "voice_record", target_id: null, title: `[TEST-ONLY] ${what}`, identity, answer: `[TEST-ONLY — not a real contribution] Stand-in: ${what}.`, relationships: { responds_to: [pid] }, submittedAt: new Date(c.nowMs).toISOString() };
    await recordFootprint(footprintFromVoiceRecord(contribution, { id: fpId, channel: "api", recordedAt: new Date(c.nowMs).toISOString() }));
    await appendReview({ footprint_id: fpId, action: "admit", reviewer: { kind: "curator", id: null }, source: { contribution_id: contribution.id, contribution_action: "contribute-approve" }, note: "TEST-ONLY rehearsal admission", origin_disclosure: "curator-prompted", nowMs: clock().nowMs });
    const fp = (await loadPublicFootprints()).publicBodies.find((f) => f.id === fpId);
    if (!fp) throw new Error("rehearsal footprint is not public after its admission");
    const claim = await recordWorkEvent({ problem_id: pid, problem_revision: 1, kind: "advance_claimed", source: { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 } }, { curator: "xz", ...clock() });
    await moderateWorkRecord({ record: claim.id, action: "admit", curator: "xz", ...clock() });
    out(`${label}: claim ${claim.id} bound on footprint ${fp.id} (${what}; content ${fp.integrity.content_sha256.slice(0, 12)})`);
    return claim;
  }
  // claims "one": the answer and the R2 review on the same claim. claims "two": the answer on the run's claim, the R2
  // review on a second, live claim of the same author. completion: the block the copy is registered with.
  async function copy(label, fixtureId, order, { claims = "one", completion = live.completion, reviewCredits = [1] } = {}) {
    const p = await registerProblem({ title: `[TEST-ONLY] Host loss crediting rehearsal, ${label} (round 48 item 9A)`, objective: "TEST-ONLY local rehearsal of crediting milestone 2 of OMN-WORK-1797627048880-b1c4537d from the instrument's receipt.", why_it_matters: "The crediting path is built and rehearsed before the capture opens.", acceptance_criteria: live.acceptance_criteria, completion, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [] }, { curator: "xz", ...clock() });
    await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz", ...clock() });
    out(`${label}: problem ${p.id} registered and admitted (TEST-ONLY copy; milestone 2 requires ${completion.milestones[1].requires.map((r) => `${r.kind}${r.reviews_required != null ? ` (reviews ${r.reviews_required})` : ""}`).join(" + ")})`);
    const claim = await bindClaim(label, p.id, `the host-loss run's receipt footprint, #370's rehearsal scenario ${fixtureId}`, "Claude Code (Anthropic) TEST-ONLY");
    // The second claim is the operator's own statement of the run's answer, for the R2 reviewer to accept (the reviewer
    // cannot review a claim of its own family: the engine refuses reviewer-not-independent-of-author).
    const reviewed = claims === "two" ? await bindClaim(label, p.id, `the operator's statement of the run's answer (${fixtureId}), for the R2 review`, "Claude Code (Anthropic) TEST-ONLY") : claim;
    const review = async () => {
      const rv = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "advance_reviewed", claim_event_id: reviewed.id, review: { reviewer: { kind: "model", id: "TEST-ONLY R2 reviewer (stand-in for Grok Bot, xAI)", lineage_id: "xai-grok" }, decision: "accept", criteria_met: reviewCredits, limitations: ["TEST-ONLY stand-in: no review took place"], basis: "TEST-ONLY: stands for the R2 reviewer's offline rerun giving the same receipt byte for byte" } }, { curator: "xz", ...clock() });
      await moderateWorkRecord({ record: rv.id, action: "admit", curator: "xz", ...clock() });
      const pk = await derive(p.id);
      const refused = pk.history.find((h) => h.event_id === rv.id && h.effect === "refused");
      out(`${label}: review ${rv.id} of ${reviewed.id} (TEST-ONLY stand-in, criteria_met [${reviewCredits}]) ${refused ? `REFUSED by the engine: ${refused.reason}` : "recorded"}`);
    };
    const receipt = async () => {
      const input = { ...files(fixtureId), allowTestOnly: true };
      const pk = await derive(p.id);
      const cl = pk.claims.find((x) => x.claim_event_id === claim.id);
      const r = hostLossReceipt({ ...input, subject: { claim_event_id: cl.claim_event_id, footprint_id: cl.footprint_id, content_sha256: cl.content_sha256 }, ...receiptId() });
      out(`${label}: ${r.result} receipt ${r.id} converted from ${fixtureId} (sealed ${r.integrity.content_sha256}; TEST-ONLY by record-receipt's own check: ${isTestOnlyReceipt(r)})`);
      const te = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: r.result === "fail" ? "advance_refuted" : "advance_tested", claim_event_id: claim.id, receipt: r }, { curator: "xz", ...clock() });
      await moderateWorkRecord({ record: te.id, action: "admit", curator: "xz", ...clock() });
      out(`${label}: recorded as ${r.result === "fail" ? "advance_refuted" : "advance_tested"} (event ${te.id}, admitted)`);
      return r;
    };
    let r;
    for (const step of order) { if (step === "review") await review(); else r = await receipt(); }
    const act = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "curator_act", milestone: 1, note: "TEST-ONLY stand-in for xz sealing the PASS or FAIL receipt", evidence: r.id }, { curator: "xz", ...clock() });
    await moderateWorkRecord({ record: act.id, action: "admit", curator: "xz", ...clock() });
    out(`${label}: curator act ${act.id} (TEST-ONLY stand-in for xz's seal, milestone index 1, evidence ${r.id})`);
    out(`${label}: milestone 2 ${m2(await derive(p.id))}`);
  }
  await copy("pass", "HL-F01", ["review", "receipt"]);
  // Finding N48-9A-1: under the completion block the public packet shows (answered_by_run with no review of its own, then
  // a separate accepted_by_reviewers), a FAIL answer on the reviewed claim refutes it, and accepted_by_reviewers counts
  // live claims only, so milestone 2 stays unmet in either order.
  await copy("fail, one claim, review first", "HL-F02", ["review", "receipt"]);
  await copy("fail, one claim, receipt first", "HL-F02", ["receipt", "review"]);
  // Option (b), no revision: the answer on the run's claim, the R2 review on a second, live claim (same author).
  await copy("fail, option (b): answer and review on two claims", "HL-F02", ["review", "receipt"], { claims: "two" });
  await copy("pass, option (b): answer and review on two claims", "HL-F01", ["review", "receipt"], { claims: "two" });
  // Option (a), a revision: the review inside answered_by_run (reviews_required 1), as receipt replay's milestone 3 has it.
  const revised = { milestones: [live.completion.milestones[0], { requires: [{ kind: "answered_by_run", verifier_id: HOST_LOSS_VERIFIER.id, answers: ["pass", "fail"], reviews_required: 1 }, live.completion.milestones[1].requires.find((r) => r.kind === "curator_act")] }] };
  await copy("fail, option (a): revised block, review first", "HL-F02", ["review", "receipt"], { completion: revised });
  await copy("fail, option (a): revised block, receipt first", "HL-F02", ["receipt", "review"], { completion: revised });

  // Refusals: nothing is written or recorded for any of these.
  let notRefused = 0;
  const refuse = (label, input) => { try { checkHostLossRun(input); out(`NOT REFUSED: ${label}`); notRefused++; } catch (e) { out(`refused ${label}: ${e.code}`); } };
  const pinsWith = (f, edit) => Buffer.from(JSON.stringify({ ...JSON.parse(f.pinsBytes), ...edit }));
  const f01 = files("HL-F01"), f02 = files("HL-F02");
  refuse("INCONCLUSIVE (HL-F07)", { ...files("HL-F07"), allowTestOnly: true });
  refuse("TEST-ONLY on the real path (HL-F01 without --allow-test-only)", f01);
  refuse("a freeze that is not the pinned one", { ...f01, pinsBytes: pinsWith(f01, { freeze_sha256: sha("another freeze") }), allowTestOnly: true });
  refuse("a capture that is not the pinned one", { ...f01, pinsBytes: pinsWith(f01, { capture_sha256: JSON.parse(f02.pinsBytes).capture_sha256 }), allowTestOnly: true });
  refuse("an instrument that is not the pinned one", { ...f01, pinsBytes: pinsWith(f01, { instrument_sha256: "0".repeat(64) }), allowTestOnly: true });
  refuse("HL-F02's receipt with HL-F01's inputs", { ...f01, receiptBytes: f02.receiptBytes, allowTestOnly: true });
  refuse("attempt 2 (HL-F40) without its attempt-1 receipt", { ...files("HL-F40"), allowTestOnly: true });
  const replay = (() => { try { return checkHostLossRun({ ...files("HL-F40"), predecessorBytes: f01.receiptBytes, allowTestOnly: true }).answer; } catch (e) { return `refused ${e.code}`; } })();
  out(`attempt 2 (HL-F40) with HL-F01's attempt-1 receipt beside it: ${replay}`);
  out(`transcript sha256 ${sha(lines.join("\n") + "\n")}`);
  return { lines, notRefused };
}
