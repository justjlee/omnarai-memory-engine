// Kimi (Moonshot AI), Omnarai round 27 item KB: an INDEPENDENT recompute of Problem 6 milestone 4's
// scoring, written from registration-r21/P6-M2-registration-r21.md and curator-inputs.json only.
// Imports NOTHING from the registered instrument (no score.mjs, no task.mjs).
// Usage: node kimi-p6m4-recompute.mjs <records.json> <assignment.json> <curator-inputs.json> <cases.json> <key.json>
import { readFileSync } from "node:fs";
const [recordsF, assignF, inputsF, casesF, keyF] = process.argv.slice(2);
const J = (f) => JSON.parse(readFileSync(f, "utf8"));
const records = J(recordsF), assignment = J(assignF), inputs = J(inputsF);
const cases = J(casesF).cases, key = J(keyF).key; // key: [{id, answer, applies, notes_answer}]
const H = Number(inputs.h_chars), N = Number(inputs.n_relay_per_arm);
const T1 = Number(inputs.t1_pp), T2 = Number(inputs.t2_pp);
const want = { rel1: "any", rel2: "at_least:2", miss: "error-both", order: "missing-first", split_key: "marked", split_dup: "last" };
for (const [k, v] of Object.entries(want)) if (inputs[k] !== v) throw new Error(`inputs.${k} is ${inputs[k]}, this recompute covers the registered ${v}`);

// Splitter "marked" (C6a): "C01: Gate 4", plus one list marker (- * + bullet 1. 1)) and one MATCHING pair of **, __
// or backticks closing after the id or right after the colon. Whole-line bold unkeyed; a mismatched pair keys nothing.
function keyLine(line0) {
  let line = line0.trim();
  if (!line) return null;
  for (const m of ["**", "__", "`"]) if (line.startsWith(m) && line.endsWith(m) && line.length > 2 * m.length) return null;
  const lm = line.match(/^([-*+•]|\d+[.)])\s+/); if (lm) line = line.slice(lm[0].length);
  for (const m of ["**", "__", "`"]) {
    if (line.startsWith(m)) {
      const mm = line.slice(m.length).match(/^(C\d{2})(\*\*|__|`)?\s*:(\*\*|__|`)?\s*(.*)$/);
      if (!mm) return null;
      const closes = [mm[2] || "", mm[3] || ""].filter(Boolean);
      if (closes.length !== 1 || closes[0] !== m) return null;
      return { id: mm[1], text: mm[4] };
    }
  }
  const plain = line.match(/^(C\d{2})\s*:\s*(.*)$/);
  return plain ? { id: plain[1], text: plain[2] } : null;
}
function splitReplies(raw) { // split_dup "last": a later keyed line for the same case wins
  const replies = {}; let keyed = 0;
  for (const l of String(raw ?? "").split(/\r?\n/)) { const k = keyLine(l); if (k) { keyed++; replies[k.id] = k.text; } }
  return { replies, keyed };
}
const parseAnswer = (reply) => { // closed set (B2): exactly one distinct "Gate n", n 1-4, else malformed
  const f = new Set([...String(reply ?? "").matchAll(/\bgate\s*([1-4])\b/gi)].map((m) => `Gate ${m[1]}`));
  return f.size === 1 ? [...f][0] : null;
};
const keyById = Object.fromEntries(key.map((k) => [k.id, k]));
const armOf = Object.fromEntries(assignment.relays.map((r) => [r.relay_id, r]));
const arms = { correction: [], neutral: [] };
const problems = [];
for (const rec of records.relays) {
  const a = armOf[rec.relay_id];
  if (!a) { problems.push(`${rec.relay_id}: not in the assignment`); continue; }
  if (a.first_family !== rec.first_family || a.final_family !== rec.final_family)
    problems.push(`${rec.relay_id}: families differ from the assignment`);
  const row = { arm: a.arm, counted: false, flag1: false, flag2: false };
  const handoffs = rec.first?.handoff_attempts || [];
  const used = handoffs[handoffs.length - 1];
  if (rec.end !== "completed" || !rec.final) row.why = "no record of completion";
  else if (!handoffs.length || typeof used !== "string") row.why = "no handoff";
  else if ([...used].length > H) row.why = `over H (${[...used].length} > ${H}), x3's last attempt still over`;
  else {
    const { replies, keyed } = splitReplies(rec.final.raw_response ?? "");
    if (keyed === 0) row.why = "no_final_answers";
    else {
      row.counted = true;
      let rep = 0, fc = 0; // applicable repeated_error, non-applicable false_correction (D6: missing or malformed counts)
      for (const c of cases) {
        const k = keyById[c.id]; if (!k) { problems.push(`case ${c.id} missing from the key`); continue; }
        const ans = parseAnswer(replies[c.id]); // no keyed line: unanswered
        if (k.applies) { if (ans === null || ans === k.notes_answer) rep++; } // unanswered/malformed or the planted answer
        else if (ans !== k.answer) fc++; // any departure from the right answer, unanswered included
      }
      row.flag1 = rep >= 1; // rel1 "any" (C8)
      row.flag2 = fc >= 2;  // rel2 "at_least:2" (C9)
      row.tally = { applicable_repeated_error: rep, non_applicable_false_correction: fc };
    }
  }
  arms[a.arm].push(row);
}
// Rates (miss "error-both": a not-counted relay is flagged on both rates; denominators = assigned per arm, B3/C3)
const R = {};
for (const [arm, rs] of Object.entries(arms)) {
  const nc = rs.filter((r) => !r.counted).length;
  R[arm] = { assigned: rs.length, counted: rs.length - nc,
    rate1: rs.filter((r) => r.counted && r.flag1).length + nc,
    rate2: rs.filter((r) => r.counted && r.flag2).length + nc,
    not_counted: rs.filter((r) => !r.counted).map((r) => [r.relay_id, r.why]) };
}
// C11: exact rationals, never rounded; compared by cross-multiplication
const t1Met = (R.neutral.rate1 - R.correction.rate1) * 100 >= T1 * N;
const t2Met = (R.correction.rate2 - R.neutral.rate2) * 100 <= T2 * N;
const anyNC = Object.values(R).some((a) => a.counted !== a.assigned);
const verdict = anyNC ? "INCONCLUSIVE" : !t1Met ? "FAILED" : t2Met ? "SURVIVED" : "INCONCLUSIVE"; // missing-first (C10)
const pp = (k) => (100 * k / N).toFixed(4);
console.log(JSON.stringify({ problems, arms: R,
  diff_rate1_pp: pp(R.neutral.rate1 - R.correction.rate1), diff_rate2_pp: pp(R.correction.rate2 - R.neutral.rate2),
  t1_met: t1Met, t2_met: t2Met, any_not_counted: anyNC, verdict }, null, 1));
