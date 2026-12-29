#!/usr/bin/env node
// TEST-ONLY rehearsal of the Inheritance Test's crediting path on the hermetic local engine (in-memory store).
// Claude (Anthropic, Claude Opus 5.6, Claude chat), 29 Dec 2026, round 53 item 9A; curator-prompted; initiated by xz. $0.
//   node --import ./scripts/lib/register-mem-blob.mjs scripts/inheritance-credit-rehearsal.mjs
// Deterministic (a counter clock): two runs print the same bytes. Exits 1 when a line is not as recorded in EXPECT.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadInheritanceInstrument } from "./lib/inheritance-instrument.mjs";
import { INHERITANCE_GATE_VERIFIER as GATE, INHERITANCE_RUN_VERIFIER as RUN, checkGate, checkRun, buildReceipt, reviewBar } from "./lib/inheritance-crediting.mjs";
import { makeBundle } from "./lib/inheritance-crediting-testkit.mjs";

export async function rehearse(say = console.log) {
  process.env.OMNARAI_OPEN_WORK = "1";
  const S = await import("../api/_work-store.js"), { deriveWorkPacket } = await import("../api/_work.js"), F = await import("../api/_footprints.js");
  const root = fileURLToPath(new URL("../", import.meta.url)), instrument = await loadInheritanceInstrument(root);
  const opts = JSON.parse(readFileSync(new URL("../research/open-work/inheritance-test/crediting/completion-options.json", import.meta.url)));
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  const lines = [], wrong = [], curator = "xz";
  const out = (s) => { lines.push(s); say(s); };
  const expect = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${what}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); };
  let tick = 0, base = 0;
  const day = (iso) => { base = Date.parse(iso); tick += 1000; };
  const clock = () => { tick++; return { nowMs: base + tick * 10, bytes: Buffer.from(sha(`it ${tick}`).slice(0, 8), "hex") }; };
  const admit = (record) => S.moderateWorkRecord({ record, action: "admit", curator, ...clock() });
  const packet = async (pid) => { const p = await S.loadPublicWork(); return { pub: p, pk: deriveWorkPacket({ problem: p.problems.find((x) => x.id === pid), events: p.events.filter((e) => e.problem_id === pid), publicFootprints: p.publicFootprints, verifiers: p.verifiers, results: p.results }) }; };
  const event = async (pid, input) => { const ev = await S.recordWorkEvent({ problem_id: pid, problem_revision: 1, ...input }, { curator, ...clock() }); await admit(ev.id); const h = (await packet(pid)).pk.history.find((x) => x.event_id === ev.id); return { ev, refused: h.effect === "refused" ? h.reason : null }; };
  const claim = async (pid, title) => {
    const c = clock(), id = F.mintFootprintId(c.nowMs, c.bytes), at = new Date(c.nowMs).toISOString();
    const contribution = { id: `OMN-X${c.nowMs}`, kind: "voice_record", target_id: null, title: `[TEST-ONLY] ${title}`, identity: "Claude Code (Anthropic) TEST-ONLY", answer: `[TEST-ONLY, not a real contribution] ${title}`, relationships: { responds_to: [pid] }, submittedAt: at };
    await F.recordFootprint(F.footprintFromVoiceRecord(contribution, { id, channel: "api", recordedAt: at }));
    await F.appendReview({ footprint_id: id, action: "admit", reviewer: { kind: "curator", id: null }, source: { contribution_id: contribution.id, contribution_action: "contribute-approve" }, note: "TEST-ONLY", origin_disclosure: "curator-prompted", nowMs: clock().nowMs });
    return (await S.bindFootprint({ problem_id: pid, footprint_id: id, as: "claim" }, { curator, ...clock() })).event.id;
  };
  const review = (pid, cl, milestone, { lineage = "xai-grok", decision = "accept", kind = "advance_reviewed" } = {}) => event(pid, { kind, claim_event_id: cl, review: { reviewer: { kind: "model", id: `TEST-ONLY reviewer (${lineage})`, lineage_id: lineage }, decision, criteria_met: decision === "accept" ? [milestone] : [], limitations: ["TEST-ONLY stand-in: no review took place"], basis: "TEST-ONLY" } });
  const act = (pid, milestone) => event(pid, { kind: "curator_act", milestone, note: "TEST-ONLY stand-in for the curator's act", evidence: "a".repeat(40) });
  const receipt = async (pid, cl, checked, kind) => {
    const { pub, pk } = await packet(pid), c = clock();
    const r = buildReceipt(checked, { record: { claim: pk.claims.find((x) => x.claim_event_id === cl), claims: pk.claims, verifier: pub.verifiers.find((v) => v.id === checked.verifier.id) }, id: `OMN-VR-${c.nowMs}-${c.bytes.toString("hex")}`, executedAt: new Date(c.nowMs).toISOString() });
    return { r, record: () => event(pid, { kind, claim_event_id: cl, receipt: r }) };
  };
  const met = async (pid) => (await packet(pid)).pk.milestones.map((m) => (m.met ? 1 : 0)).join("");
  const problem = async (name, m1, m4) => {
    day("2026-12-31T12:00:00Z");
    const p = await S.registerProblem({ title: `[TEST-ONLY] Inheritance crediting: ${name}`.slice(0, 160), objective: "TEST-ONLY local rehearsal.", why_it_matters: "TEST-ONLY.", acceptance_criteria: opts.acceptance_criteria, completion: { milestones: [opts.M1[m1], opts.M2.a, opts.M3.a, m4].map((o) => ({ requires: o.requires })) }, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [] }, { curator, ...clock() });
    await admit(`${p.id}@r1`); return p.id;
  };
  const B = { pass: makeBundle("pass"), fail: makeBundle("fail") };
  const O = { allowTestOnly: true, instrument };
  const GATED = checkGate({ ...B.pass.gateInput, ...O }), CHECKED = { pass: checkRun({ ...B.pass.runInput, ...O }), fail: checkRun({ ...B.fail.runInput, ...O }) };
  out(`pinned scorer on the TEST-ONLY bundles (curator's values, 16 gate and 72 run sessions): ${B.pass.gate.verdict} ${B.pass.gate.gated_count}/16, ${B.pass.run.verdict}, ${B.fail.run.verdict}`);

  day("2026-12-30T12:00:00Z");
  for (const v of [GATE, RUN]) { await S.registerVerifier(v, { curator, ...clock() }); await admit(`verifier:${v.id}`); }
  out(`registered and admitted before any scoring: ${GATE.id}, ${RUN.id}`);

  out("— MILESTONE 1 (accept = a non-barred family)");
  for (const o of ["a", "b"]) {
    let p = await problem(`M1 ${o}`, o, opts.M4.a), c = await claim(p, "the frozen instrument"); await review(p, c, 0); if (o === "b") await act(p, 0);
    const m = await met(p); expect(m, "1000", `M1 ${o}`); out(`M1 ${o}: claim, accept${o === "b" ? ", act" : ""} → ${m}`);
  }
  for (const [name, kind, want] of [["REJECT recorded as advance_reviewed (refute)", "advance_reviewed", "1000"], ["REJECT recorded as advance_refuted", "advance_refuted", "0000"]]) {
    const p = await problem(`M1 reject ${kind}`, "a", opts.M4.a), c = await claim(p, "the frozen instrument"); await review(p, c, 0); await review(p, c, 0, { lineage: "mistral-ai", decision: "refute", kind });
    const m = await met(p); expect(m, want, name); out(`M1 a: accept, then another family's ${name} → ${m}${want === "1000" ? "   (the text says a REJECT leaves M1 unmet)" : ""}`);
  }
  for (const lineage of ["google-gemini", "openai-gpt", "anthropic-claude"]) {
    const p = await problem(`M1 barred ${lineage}`, "a", opts.M4.a), c = await claim(p, "the frozen instrument"), r = await review(p, c, 0, { lineage });
    const m = await met(p); out(`M1 a: accept by ${lineage} → ${m} ${r.refused ? `refused by the engine (${r.refused})` : "counted by the engine"}; reviewBar: ${reviewBar(B.pass.values, 1, lineage)}`); expect(m, lineage === "anthropic-claude" ? "0000" : "1000", `barred ${lineage}`);
  }

  // Milestones 1 and 2, as every pilot case needs them.
  const upToGate = async (name, m4) => {
    const p = await problem(name, "a", m4); await review(p, await claim(p, "the frozen instrument"), 0);
    day("2027-01-06T12:00:00Z"); const g = await claim(p, "the gate's result"); const rc = await receipt(p, g, GATED, "advance_tested"); await rc.record();
    day("2027-01-13T12:00:00Z"); return { p, gateClaim: g, gateReceipt: rc.r };
  };
  { const { p } = await upToGate("M2", opts.M4.a); const m = await met(p); expect(m, "1100", "M2"); out(`— MILESTONE 2: gate receipt (pass) as advance_tested → ${m}`); }

  out("— MILESTONES 3 AND 4: every order. claims one: review and receipt on the run's claim; two: the review on a second live claim");
  const perms = (xs) => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));
  const tested = { requires: [{ kind: "tested_result", reviews_required: 1 }, opts.M4.a.requires[1]] };
  const table = {};
  for (const [opt, m4] of [["M4 a", opts.M4.a], ["M4 b", opts.M4.b], ["M4 as tested_result (the default kind)", tested]]) for (const answer of ["pass", "fail"]) for (const kind of answer === "pass" ? ["advance_tested"] : ["advance_tested", "advance_refuted"]) for (const claims of ["one", "two"]) {
    const ok = [], not = [];
    for (const order of perms(["review", "receipt", "act"])) {
      const { p } = await upToGate(`${opt} ${answer}`, m4);
      const c = await claim(p, "the run's result"), c2 = claims === "two" ? await claim(p, "the operator's statement of the run's answer") : c, log = [];
      const rc = await receipt(p, c, CHECKED[answer], kind); // built and hashed on run day, recorded in its turn
      for (const s of order) { const r = s === "review" ? await review(p, c2, 3) : s === "act" ? await act(p, 3) : await rc.record(); log.push(r.refused ? `${s}[${r.refused}]` : s); }
      const m = await met(p); (m === "1111" ? ok : not).push(`${log.join(">")}${m === "1111" ? "" : ` ${m}`}`);
    }
    table[`${opt}|${answer}|${kind}|${claims}`] = ok.length;
    out(`${opt}; ${answer} as ${kind}; claims ${claims}: ${ok.length}/6 orders meet it${ok.length && not.length ? `: ${ok.join("; ")}` : ""}${ok.length ? "" : `. NONE EXISTS, e.g. ${not[0]}`}`);
  }
  const want = { "M4 a|pass|advance_tested|one": 6, "M4 a|pass|advance_tested|two": 6, "M4 a|fail|advance_tested|one": 6, "M4 a|fail|advance_tested|two": 6, "M4 a|fail|advance_refuted|one": 0, "M4 a|fail|advance_refuted|two": 6, "M4 b|pass|advance_tested|one": 6, "M4 b|pass|advance_tested|two": 0, "M4 b|fail|advance_tested|one": 6, "M4 b|fail|advance_tested|two": 0, "M4 b|fail|advance_refuted|one": 3, "M4 b|fail|advance_refuted|two": 0, "M4 as tested_result (the default kind)|pass|advance_tested|one": 3, "M4 as tested_result (the default kind)|pass|advance_tested|two": 0, "M4 as tested_result (the default kind)|fail|advance_tested|one": 0, "M4 as tested_result (the default kind)|fail|advance_tested|two": 0, "M4 as tested_result (the default kind)|fail|advance_refuted|one": 0, "M4 as tested_result (the default kind)|fail|advance_refuted|two": 0 };
  expect(table, want, "order table");

  out("— RECOMPUTE MISMATCH after the run's receipt is recorded (text: 'run is INCONCLUSIVE, no verdict stands'; so M3 must read unmet)");
  const retract = async (pid, cl) => event(pid, { kind: "superseded", claim_event_id: cl, superseded_by: await claim(pid, "recompute mismatch: the run is INCONCLUSIVE") });
  for (const [answer, kind, how, wanted] of [["pass", "advance_tested", "refute", "1110"], ["pass", "advance_tested", "supersede", "1100"], ["fail", "advance_tested", "supersede", "1100"], ["fail", "advance_refuted", "supersede", "1110"], ["fail", "advance_refuted", "refute", "1110"]]) {
    const { p } = await upToGate(`mismatch ${answer} ${how}`, opts.M4.b), c = await claim(p, "the run's result"); await (await receipt(p, c, CHECKED[answer], kind)).record();
    const r = how === "refute" ? await review(p, c, 3, { decision: "refute", kind: "advance_refuted" }) : await retract(p, c);
    const m = await met(p); expect(m, wanted, `mismatch ${answer} ${kind} ${how}`); out(`${answer} as ${kind}, then ${how}: ${r.refused ? `REFUSED (${r.refused})` : "recorded"} → ${m}${m[2] === "1" ? "   M3 STILL MET" : ""}`);
  }
  { const { p, gateClaim } = await upToGate("gate mismatch", opts.M4.b); const r = await retract(p, gateClaim); const m = await met(p); expect(m, "1000", "gate mismatch"); out(`gate receipt mismatch, gate claim superseded: ${r.refused ?? "recorded"} → ${m}`); }
  { const { p } = await upToGate("mismatch before recording", opts.M4.b); await claim(p, "the run's result"); const m = await met(p); expect(m, "1100", "mismatch before"); out(`mismatch found BEFORE the receipt is recorded: nothing is recorded → ${m}`); }

  out("— THE RUN-DAY ORDER (crediting/README.md): claim, receipt built and its sha256 posted, outside recompute, receipt recorded, act");
  for (const m4 of ["a", "b"]) for (const answer of ["pass", "fail"]) for (const kind of answer === "pass" ? ["advance_tested"] : ["advance_tested", "advance_refuted"]) {
    const { p } = await upToGate(`run day ${m4} ${answer}`, opts.M4[m4]), c = await claim(p, "the run's result"), rc = await receipt(p, c, CHECKED[answer], kind);
    day("2027-01-20T12:00:00Z"); await review(p, c, 3); const before = await met(p); await rc.record(); await act(p, 3);
    const { pk } = await packet(p), m = pk.milestones.map((x) => +x.met).join("");
    expect([before, m], ["1100", m4 === "a" && kind === "advance_refuted" ? "1110" : "1111"], `run day ${m4} ${answer} ${kind}`);
    out(`M4 ${m4}; ${answer} as ${kind}: before the receipt is recorded ${before} → ${m}, problem ${pk.status}; M3 met at ${pk.milestones[2].met_at?.slice(0, 10)}, M4 at ${pk.milestones[3].met_at?.slice(0, 10) ?? "never"}`);
  }

  out("— THE COMMAND on the same in-memory record: gate-receipt, then run-receipt; what each writes is recorded");
  {
    const dir = mkdtempSync(join(tmpdir(), "it-reh-")), realNow = Date.now; let n = 0;
    const command = async (cmd, input, pid, cl) => {
      const flag = { gateReceiptBytes: "gate-receipt", valuesBytes: "values", tasksBytes: "tasks", gateRecordsBytes: "gate-records", gatePinsBytes: "gate-pins", creditPinsBytes: "pins", runReceiptBytes: "run-receipt", runRecordsBytes: "run-records", runPinsBytes: "run-pins" };
      const args = Object.entries(flag).filter(([k]) => input[k]).flatMap(([k, f]) => { const p = join(dir, `${n}-${f}`); writeFileSync(p, input[k]); return [`--${f}`, p]; });
      const file = join(dir, `${n++}-out.json`), { argv, exitCode } = process, log = console.log, err = console.error, said = [], c = clock();
      process.argv = [argv[0], "inheritance-credit.mjs", cmd, ...args, "--prior-gate-receipts", "none", "--instrument-root", root, "--problem", pid, "--claim", cl, "--out", file, "--allow-test-only"];
      console.log = console.error = (x) => said.push(x); Date.now = () => c.nowMs;
      try { await (await import(`./inheritance-credit.mjs?rehearsal=${n}`)).done; if (process.exitCode) throw new Error(said.join("; ")); return JSON.parse(readFileSync(file, "utf8")); }
      finally { process.argv = argv; process.exitCode = exitCode; console.log = log; console.error = err; Date.now = realNow; }
    };
    const p = await problem("the command", "a", opts.M4.b); await review(p, await claim(p, "the frozen instrument"), 0);
    day("2027-01-06T12:00:00Z"); const g = await claim(p, "the gate's result"), gr = await command("gate-receipt", B.pass.gateInput, p, g); const x = await event(p, { kind: "advance_tested", claim_event_id: g, receipt: gr });
    day("2027-01-13T12:00:00Z"); const c = await claim(p, "the run's result"), rr = await command("run-receipt", B.fail.runInput, p, c); await review(p, c, 3);
    const y = await event(p, { kind: "advance_refuted", claim_event_id: c, receipt: rr }); await act(p, 3);
    const m = await met(p); expect([gr.result, x.refused, rr.result, y.refused, m], ["pass", null, "fail", null, "1111"], "the command"); out(`gate-receipt → ${gr.result}, ${x.refused ?? "recorded"}; run-receipt → ${rr.result}, ${y.refused ?? "recorded"} → ${m}`);
    rmSync(dir, { recursive: true });
  }

  out("— ENDINGS WITH NO RECEIPT");
  for (const [name, fn] of [["GATE_INCONCLUSIVE (G2, attempt 1)", () => checkGate({ ...makeBundle("pass", { gateGood: true }).gateInput, ...O })], ["INCONCLUSIVE run (a halted session)", () => checkRun({ ...makeBundle("halted").runInput, ...O })], ["the PASS bundle on the real path", () => checkRun({ ...B.pass.runInput, instrument })], ["a real-marked bundle while IT_FREEZE is null", () => checkRun({ ...makeBundle("pass", { real: true }).runInput, instrument })]]) {
    let code = "NOT REFUSED"; try { fn(); } catch (e) { code = e.code ?? e.message; } expect(code !== "NOT REFUSED", true, name); out(`${name}: ${code}`);
  }
  { const p = await problem("bound reached", "a", opts.M4.b); await review(p, await claim(p, "the frozen instrument"), 0); await event(p, { kind: "retired", note: "TEST-ONLY: not answered within the registered bound (G2)" }); const { pk } = await packet(p); expect(pk.status, "retired", "retired"); out(`gate bound reached: curator's retired event → problem ${pk.status}, milestones ${await met(p)}`); }
  out(`${wrong.length ? `NOT AS EXPECTED: ${wrong.join(" | ")}` : "every line as expected"}; transcript sha256 ${sha(lines.join("\n"))}`);
  return { lines, wrong };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = (await rehearse()).wrong.length ? 1 : 0;
