// TEST-ONLY rehearsal of withdrawn evidence's milestone-2 crediting path on the hermetic local engine
// (scripts/local-engine.mjs --withdrawn-evidence-rehearsal --exit-after-rehearsal; in-memory store, nothing can reach
// production). Claude Code (Anthropic), 23 Dec 2026, relay #41; curator-prompted; initiated by xz. $0.
//
// On TEST-ONLY copies of the live problem (acceptance criteria and completion block copied from the public record):
// register-verifier, milestone 1 (claim, review, act), the instrument's `run` and `score` on its own TEST-ONLY bundles,
// the run's claim bound, the accepting review, we-receipt, record-receipt, and what milestone 2 then reads.
// Writes go through the store library the curator tool calls, never through its --yes. The tool's own commands run here
// too, in this process, on the same in-memory store: register-verifier and record-receipt as dry runs, claim-subject,
// and we-receipt (which records nothing). record-receipt's event kind is read from its dry run and used as printed.
// Deterministic: every time and id comes from a counter clock.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { WITHDRAWN_EVIDENCE_VERIFIER, WE_FREEZE, WE_PIN_HASHES, WE_INSTRUMENT_EXPECTED } from "./we-crediting.mjs";
import { loadWeInstrument } from "./we-instrument.mjs";
import { isTestOnlyReceipt } from "./run-crediting.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const written = (o) => Buffer.from(JSON.stringify(o, null, 2) + "\n");
export const WE_FIXTURES = "research/open-work/withdrawn-evidence/fixtures/test-only";

let imports = 0;
/** Runs open-work-curator.mjs with these arguments inside this process (so it reads the same in-memory store). */
async function curatorTool(args) {
  if (args.includes("--yes")) throw new Error("the rehearsal never passes --yes");
  const { argv, exitCode } = process, log = console.log, err = console.error, out = [];
  process.argv = [argv[0], "open-work-curator.mjs", ...args];
  process.exitCode = undefined;
  console.log = (...a) => out.push(a.join(" ")); console.error = (...a) => out.push(a.join(" "));
  try {
    await (await import(`../open-work-curator.mjs?rehearsal=${++imports}`)).done;
    return { status: process.exitCode ?? 0, text: out.join("\n") };
  } finally { process.argv = argv; process.exitCode = exitCode; console.log = log; console.error = err; }
}

export async function weRehearsal({ root, say = (...a) => console.log("[we-rehearsal]", ...a) }) {
  const { registerProblem, registerVerifier, recordWorkEvent, moderateWorkRecord, bindFootprint, loadPublicWork } = await import("../../api/_work-store.js");
  const { deriveWorkPacket } = await import("../../api/_work.js");
  const { appendReview, recordFootprint, footprintFromVoiceRecord, mintFootprintId } = await import("../../api/_footprints.js");
  const instrument = await loadWeInstrument(root, WE_INSTRUMENT_EXPECTED);
  const live = JSON.parse(readFileSync(join(root, "scripts/fixtures/we-crediting/we-r1-completion.json"), "utf8"));
  const tmp = mkdtempSync(join(tmpdir(), "we-rehearsal-"));
  const lines = [], problems = [], results = {};
  const out = (s) => { lines.push(s); say(s); };
  const expect = (ok, what) => { if (!ok) problems.push(what); };
  // The counter clock starts after the bundles' reveal and decision times (15 Dec, 10:15 UTC); +1 s per call.
  let tick = 0;
  const T0 = Date.parse("2026-12-15T10:20:00.000Z");
  const clock = () => { tick++; return { nowMs: T0 + tick * 1000, bytes: Buffer.from(sha(`we-rehearsal ${tick}`).slice(0, 8), "hex") }; };
  const iso = (c) => new Date(c.nowMs).toISOString();
  const curator = "xz";
  const admit = (record) => moderateWorkRecord({ record, action: "admit", curator, ...clock() });
  const event = async (input) => { const ev = await recordWorkEvent({ problem_revision: 1, ...input }, { curator, ...clock() }); await admit(ev.id); return ev; };
  const packet = async (pid) => {
    const pub = await loadPublicWork();
    return deriveWorkPacket({ problem: pub.problems.find((x) => x.id === pid), events: pub.events.filter((e) => e.problem_id === pid), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
  };
  const footprint = async (pid, title, identity) => {
    const c = clock(), id = mintFootprintId(c.nowMs, c.bytes);
    const contribution = { id: `OMN-X${c.nowMs}`, kind: "voice_record", target_id: null, title: `[TEST-ONLY] ${title}`, identity, answer: `[TEST-ONLY, not a real contribution] Stand-in: ${title}.`, relationships: { responds_to: [pid] }, submittedAt: iso(c) };
    await recordFootprint(footprintFromVoiceRecord(contribution, { id, channel: "api", recordedAt: iso(c) }));
    await appendReview({ footprint_id: id, action: "admit", reviewer: { kind: "curator", id: null }, source: { contribution_id: contribution.id, contribution_action: "contribute-approve" }, note: "TEST-ONLY rehearsal admission", origin_disclosure: "curator-prompted", nowMs: clock().nowMs });
    return id;
  };
  const bind = async (pid, fp) => (await bindFootprint({ problem_id: pid, footprint_id: fp, as: "claim" }, { curator, ...clock() })).event;
  const review = async (pid, claim, milestone, id, lineage_id) => {
    const rv = await event({ problem_id: pid, kind: "advance_reviewed", claim_event_id: claim.id, review: { reviewer: { kind: "model", id: `TEST-ONLY ${id}`, lineage_id }, decision: "accept", criteria_met: [milestone], limitations: ["TEST-ONLY stand-in: no review took place"], basis: "TEST-ONLY: stands for the independent review" } });
    const h = (await packet(pid)).history.find((x) => x.event_id === rv.id);
    return h.effect === "refused" ? `REFUSED by the engine (${h.reason})` : "recorded";
  };

  try {
    const dry = await curatorTool(["register-verifier", WITHDRAWN_EVIDENCE_VERIFIER.id]);
    expect(dry.status === 0 && /DRY RUN/.test(dry.text), "register-verifier dry run");
    out(`register-verifier ${WITHDRAWN_EVIDENCE_VERIFIER.id}: known to the curator tool (dry run, exit ${dry.status})`);

    /** One TEST-ONLY copy. order: the steps after the claim is bound. kind: overrides record-receipt's event kind. */
    const copy = async (name, bundle, order, { kind = null, reviewer = ["reviewer (stand-in, Z.ai)", "zai-glm"], met = true, verifier = true } = {}) => {
      const p = await registerProblem({ title: `[TEST-ONLY] Withdrawn evidence crediting rehearsal: ${name}`, objective: `TEST-ONLY local rehearsal of crediting milestone 2 of ${live.problem_id}.`, why_it_matters: "WE-CL6: the crediting path is rehearsed at $0 before the run.", acceptance_criteria: live.acceptance_criteria, completion: live.completion, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [] }, { curator, ...clock() });
      await admit(`${p.id}@r1`);
      // Milestone 1, as on the live record: a claim, one accepting review, the curator's act.
      const m1 = await bind(p.id, await footprint(p.id, "the milestone-1 freeze", "Claude Code (Anthropic) TEST-ONLY"));
      await review(p.id, m1, 0, "milestone-1 reviewer (stand-in, Mistral)", "mistral-ai");
      const act = await event({ problem_id: p.id, kind: "curator_act", milestone: 0, note: "TEST-ONLY stand-in for the milestone-1 act", evidence: WE_FREEZE.freeze_commit });
      if (verifier && !results.verifier) {
        await registerVerifier(WITHDRAWN_EVIDENCE_VERIFIER, { curator, ...clock() });
        await admit(`verifier:${WITHDRAWN_EVIDENCE_VERIFIER.id}`);
        results.verifier = true;
        out(`verifier:${WITHDRAWN_EVIDENCE_VERIFIER.id} registered and admitted, before any run (WE-CL6)`);
      }
      // The run: `run`, then `score --tool-output`, on the instrument's own TEST-ONLY bundle.
      const at = (f) => join(root, WE_FIXTURES, bundle, `${f}.json`), rd = (f) => readFileSync(at(f));
      const five = { casesBytes: rd("cases"), manifestBytes: rd("manifest"), valuesBytes: rd("values") };
      // The INCONCLUSIVE bundle makes `run` refuse, so its stdout is empty, as in milestone 1's own fake run.
      let toolOutputBytes = Buffer.alloc(0);
      try { toolOutputBytes = written(instrument.runTool({ ...five, testOnly: true })); } catch (e) { if (e.name !== "Refusal") throw e; }
      const resultBytes = written(instrument.scoreRun({ ...five, keyBytes: rd("key"), sealingBytes: rd("sealing"), toolOutputBytes, executedAt: iso(clock()), testOnly: true }));
      const r = JSON.parse(resultBytes), file = (f, b) => { const q = join(tmp, `${name.replace(/[^a-z]+/gi, "-")}.${f}.json`); writeFileSync(q, b); return q; };
      const resultFile = file("result", resultBytes), toolFile = file("tool-output", toolOutputBytes);
      const pinsFile = file("pins", written({ schema: "we-crediting-pins/1", test_only: true, freeze_commit: WE_FREEZE.freeze_commit, ...Object.fromEntries(WE_PIN_HASHES.map((k) => [k, r.pins[k] ?? "0".repeat(64)])), m1_act_event_id: act.id, m1_act_at: act.occurred_at }));
      const claim = await bind(p.id, await footprint(p.id, `the run's result, ${r.verdict}`, "Claude Code (Anthropic) TEST-ONLY"));
      const log = [];
      for (const step of order) {
        if (step === "review") log.push(`review ${await review(p.id, claim, 1, ...reviewer)}`);
        else {
          const c = clock();
          const tool = await curatorTool(["we-receipt", p.id, claim.id, resultFile, "--tool-output", toolFile, ...["cases", "manifest", "key", "values", "sealing"].flatMap((f) => [`--${f}`, at(f)]), "--pins", pinsFile, "--instrument-root", root, "--attempt", "1", "--receipt-id", `OMN-VR-${c.nowMs}-${c.bytes.toString("hex")}`, "--executed-at", iso(c), "--allow-test-only"]);
          if (tool.status) { log.push(`we-receipt refused: ${tool.text.replace(/^error: /, "").split(":")[0]}`); break; }
          const receiptFile = `${resultFile}.work-receipt.json`, receipt = JSON.parse(readFileSync(receiptFile, "utf8"));
          const subject = JSON.parse((await curatorTool(["claim-subject", p.id, claim.id])).text);
          expect(JSON.stringify(receipt.subject) === JSON.stringify(subject) && isTestOnlyReceipt(receipt), `${name}: subject or TEST-ONLY mark`);
          const refused = await curatorTool(["record-receipt", p.id, claim.id, receiptFile]);
          expect(refused.status === 1 && /TEST_ONLY/.test(refused.text), `${name}: record-receipt took a TEST-ONLY receipt without the switch`);
          const plan = await curatorTool(["record-receipt", p.id, claim.id, receiptFile, "--allow-test-only"]);
          const planned = /as (advance_\w+), then admit/.exec(plan.text)?.[1];
          expect(plan.status === 0 && planned === "advance_tested", `${name}: record-receipt planned ${planned}`);
          const te = await event({ problem_id: p.id, kind: kind ?? planned, claim_event_id: claim.id, receipt });
          const h = (await packet(p.id)).history.find((x) => x.event_id === te.id);
          log.push(`${receipt.result} receipt ${kind ? `FORCED as ${kind}` : `recorded as ${planned}`}${h.effect === "refused" ? `, REFUSED by the engine (${h.reason})` : ""}`);
        }
      }
      const pk = await packet(p.id), m = pk.milestones;
      results[name] = { met: m[1].met, status: pk.status, claim: pk.claims.find((c) => c.claim_event_id === claim.id).state, log };
      expect(m[0].met === true, `${name}: milestone 1 unmet`);
      expect(m[1].met === met, `${name}: milestone 2 met=${m[1].met}, expected ${met}`);
      out(`${name}: ${log.join("; ") || "nothing recorded"} → milestone 1 met=${m[0].met}, milestone 2 met=${m[1].met}, run claim ${results[name].claim}, problem ${pk.status}`);
    };

    await copy("run before the verifier is registered", "pass", ["receipt"], { verifier: false, met: false });
    out("— THE RUN-DAY ORDER: accepting review, then receipt");
    await copy("PASS, the order", "pass", ["review", "receipt"]);
    await copy("FAIL, the order", "fail", ["review", "receipt"]);
    out("— the other order, with record-receipt as built (WE-CL7)");
    await copy("PASS, receipt first", "pass", ["receipt", "review"]);
    await copy("FAIL, receipt first", "fail", ["receipt", "review"]);
    out("— the trap, forced: a fail recorded as advance_refuted, against WE-CL7");
    await copy("FAIL as advance_refuted, receipt first", "fail", ["receipt", "review"], { kind: "advance_refuted", met: false });
    await copy("FAIL as advance_refuted, review first", "fail", ["review", "receipt"], { kind: "advance_refuted" });
    out("— what does not meet milestone 2");
    await copy("PASS, no review", "pass", ["receipt"], { met: false });
    await copy("PASS, reviewer of the runner's family", "pass", ["review", "receipt"], { reviewer: ["reviewer (stand-in, Anthropic)", "anthropic-claude"], met: false });
    await copy("INCONCLUSIVE", "inconclusive", ["review", "receipt"], { met: false });
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  out(`${problems.length ? `NOT AS EXPECTED: ${problems.join("; ")}` : "every step as expected"}; transcript sha256 ${sha(lines.join("\n"))}`);
  return { lines, problems, results };
}
