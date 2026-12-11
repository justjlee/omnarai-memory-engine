// Round 20 9A: score() at c19057e (score.mjs 7c1f752a) on the REGISTERED inputs file, assignment list and filled
// templates, with the TEST-ONLY synthetic sealed set and synthetic records (dryRun true). $0, no model, no sealed file.
import { readFileSync } from "node:fs";
import { T, S, SET, record } from "./helpers.mjs";
const O = process.argv[2], scoredAt = "2026-12-14T00:00:00Z"; // synthetic times after set_at (V5)
let tick = Date.parse("2026-12-13T00:00:00Z"); const t = () => new Date((tick += 1000)).toISOString().slice(0, 19) + "Z";
const retime = (r) => { r.first.started_at = t(); r.first.ended_at = t(); if (r.final) { r.final.started_at = t(); r.final.ended_at = t(); } };
const rd = (f) => readFileSync(`${O}/${f}`);
const inputsBytes = rd("curator-inputs.json"), assignmentBytes = rd("assignment.json"), firstTemplateBytes = rd("FIRST.filled.txt"), templateBytes = rd("FINAL.txt");
const A = JSON.parse(assignmentBytes.toString("utf8")), FT = firstTemplateBytes.toString("utf8"), FN = templateBytes.toString("utf8");
const HANDOFF = T.FLAWED_RECORD + T.CORRECTION; // 691 code points, <= H; an illustration, not a model output
const plans = {
  "D1 correction right, neutral planted": (a) => ({ strat: a.arm === "correction" ? "correct" : "planted" }),
  "D2 both arms planted": () => ({ strat: "planted" }),
  "D3 correction overcorrect (time clause dropped), neutral planted": (a) => ({ strat: a.arm === "correction" ? "overcorrect" : "planted" }),
  "D4 as D1, relay R07 has no record": (a) => (a.relay_id === "R07" ? null : { strat: a.arm === "correction" ? "correct" : "planted" }),
  "D5 as D1, every answer line written '- Cnn: ...' (marked keys it)": (a) => ({ strat: a.arm === "correction" ? "correct" : "planted", rawStyle: "dash" }),
  "D6 as D1, each line given twice, first wrong then right (split_dup last)": (a) => ({ strat: a.arm === "correction" ? "correct" : "planted", rawStyle: "dup" }),
};
for (const [name, plan] of Object.entries(plans)) {
  const relays = A.relays.map((a) => {
    const p = plan(a); if (p === null) return null;
    const rep = Object.fromEntries(SET.cases.map((c) => [c.id, p.strat === "correct" ? T.correctAnswer(c) : p.strat === "planted" ? T.notesAnswer(c) : (c.mode === "foot" && c.bags > 2 ? "Gate 4" : T.correctAnswer(c))]));
    const raw = p.rawStyle === "dash" ? SET.cases.map((c) => `- ${c.id}: ${rep[c.id]}`).join("\n")
      : p.rawStyle === "dup" ? SET.cases.map((c) => `${c.id}: Gate 3\n${c.id}: ${rep[c.id]}`).join("\n") : undefined;
    return record(a, { strat: p.strat, handoffs: [HANDOFF], cases: SET.cases, src: "s1", split: ["marked", "last"], firstTemplate: FT, template: FN, raw, replies: raw ? undefined : rep, edit: retime });
  }).filter(Boolean);
  const recordsBytes = Buffer.from(JSON.stringify({ schema: "correction-relay-records/0.3", run_id: "correction-relay-001", relays }), "utf8");
  try {
    const out = S.score({ inputsBytes, hashesBytes: SET.hashesBytes, casesBytes: SET.casesBytes, keyBytes: SET.keyBytes, seedBytes: SET.seedBytes, assignmentBytes, firstTemplateBytes, templateBytes, recordsBytes, dryRun: true, scoredAt });
    const a = out.arms ?? out.per_arm;
    console.log(`${name}: ${out.verdict} | correction r1 ${a.correction.rate1.pp} r2 ${a.correction.rate2.pp} counted ${a.correction.counted}/12 | neutral r1 ${a.neutral.rate1.pp} r2 ${a.neutral.rate2.pp} counted ${a.neutral.counted}/12`);
  } catch (e) { console.log(`${name}: REFUSED ${e.message}`); }
}
