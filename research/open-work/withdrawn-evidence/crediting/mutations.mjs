// Withdrawn evidence crediting: the mutation list. Each entry disables one check, runs scripts/test-we-crediting.mjs,
// and names the tests that then fail. A mutation nothing catches exits 1. The files are restored at the end.
// Claude Code (Anthropic), 23 Dec 2026, relay #41. $0, offline. From the repository root:
//   node research/open-work/withdrawn-evidence/crediting/mutations.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const LIB = "scripts/lib/we-crediting.mjs", INST = "scripts/lib/we-instrument.mjs", RUN = "scripts/lib/run-crediting.mjs";
const off = (start) => [start, start.replace("need(", "need(true || ")]; // the check stays written, and always passes
const M = [
  ["V1 pins need not be the freeze's", LIB, ...off('need(pins[k] === freeze[k], "PIN_NOT_FROZEN"')],
  ["V1 files not compared with the pins", LIB, ...off('need(h === pins[k], "PIN_MISMATCH"')],
  ["V1 the result's own pins not compared", LIB, ...off('need(result.pins[k] === pins[k], "PIN_MISMATCH"')],
  ["V1 tool output not bound to the result", LIB, ...off('need(result.pins.tool_output_sha256 === toolSha, "PIN_MISMATCH"')],
  ["V1 rubric not bound to the cases", LIB, ...off('need(files.cases.rubric_sha256 === pins.rubric_sha256, "PIN_MISMATCH"')],
  ["V1 instrument not checked by the converter", LIB, 'need(isObj(instrument) && instrument.sha256 === pins.instrument_sha256 && instrument.sha256 === WE_FREEZE.instrument_sha256 && same(instrument.support, WE_FREEZE.support), ', 'need(isObj(instrument), '],
  ["V1 instrument not checked by the loader", INST, "if (wrong.length) throw", "if (false) throw"],
  ["V1 benchmark and verifier names not checked", LIB, "if (!testOnly) need([result, files.cases", "if (false) need([result, files.cases"],
  ["V2 verdict not recomputed", LIB, ...off('need(result.verdict === re.verdict, "RESULT_MISMATCH"')],
  ["V2 counts not recomputed", LIB, ...off('need(result.counts[k] === v, "RESULT_MISMATCH"')],
  ["V2 metrics not recomputed", LIB, ...off('need(same(result.metrics, re.metrics), "RESULT_MISMATCH"')],
  ["V2 row outcome not recomputed", LIB, ...off('need(r.outcome === o, "ROW_MISMATCH"')],
  ["V2 key label not read from the key", LIB, ...off('need(r.key_label === k, "ROW_MISMATCH"')],
  ["V2 tool label not read from the tool output", LIB, ...off('need(r.tool_label === tl, "ROW_MISMATCH"')],
  ["V2 labels of unscored rows not checked", LIB, ...off('need(tl === null && r.baseline_label === null')],
  ["V2 table hash not recomputed", LIB, ...off('need(r.table_sha256 === sha256')],
  ["V2 result hash not recomputed", LIB, ...off('need(result_sha256 === sha256')],
  ["V2 tool not re-run", LIB, ...off('need(again.tool.equals(')],
  ["V2 score not re-run", LIB, ...off('need(again.result.equals(')],
  ["V3 unknown row accepted", LIB, ...off('need(wanted.has(id), "ROW_MISMATCH"')],
  ["V3 repeated row accepted", LIB, ...off('need(!seen.has(id), "ROW_MISMATCH"')],
  ["V3 missing row accepted", LIB, ...off('need(seen.size === wanted.size, "ROW_MISMATCH"')],
  ["V4 TEST-ONLY accepted on the real path", LIB, ["need(!result.test_only || allowTestOnly,", "need(!testOnly || allowTestOnly,"], ["need(true,", "need(true,"]],
  ["V4 a marked file mixes with real ones", LIB, ...off("need(marks.every(([, m]) => m === testOnly)")],
  ["V5 act may follow the run", LIB, ...off("need(t(pins.m1_act_at) < t(T.executed_at)")],
  ["V5 act may precede the reveal", LIB, ...off("need(frozenOrder <= t(pins.m1_act_at)")],
  ["V5 no run cutoff", LIB, ...off("need(t(T.executed_at) <= t(cutoff)")],
  ["V5 receipt may precede the run", LIB, ...off("need(t(executedAt) >= t(T.executed_at)")],
  ["V5 no final deadline", LIB, ...off("need(t(executedAt) <= t(D.m2_final_review_deadline)")],
  ["V5 act not looked up", LIB, ...off("need(act && act.event_id === run.pins.m1_act_event_id")],
  ["V5 act time and commit not compared", LIB, ...off("need(act.occurred_at === run.pins.m1_act_at")],
  ["WE-CL6 verifier need not be registered", LIB, "need(verifier && verifier.id === WITHDRAWN_EVIDENCE_VERIFIER.id && same(verifier.method, WITHDRAWN_EVIDENCE_VERIFIER.method),", "need(true,"],
  ["WE-CL6 verifier may be registered after the run", LIB, ...off("need(isUtc(verifier.registered_at) && t(verifier.registered_at) < t(ran)")],
  ["subject may be a claim older than the run", LIB, ...off("need(isUtc(claim.claimed_at) && t(claim.claimed_at) >= t(ran)")],
  ["subject may be a run file's hash", LIB, ...off("need(![...Object.values(run.hashes)")],
  ["INCONCLUSIVE accepted", LIB, ...off('need(result.verdict !== "INCONCLUSIVE", "INCONCLUSIVE"')],
  ["inconclusive reasons ignored", LIB, ...off('need(!result.inconclusive_reasons.length, "RESULT_MISMATCH"')],
  ["attempt defaults", LIB, ...off("need(attempt === 1 || attempt === 2")],
  ["rerun without its first run", LIB, ...off("need((firstResultBytes != null) !== Boolean(noFirstResult)")],
  ["rerun on changed pins", LIB, ...off("need(f.pins[k] === pins[k] ||")],
  ["V6 rows left out are not counted", LIB, "if (left) { const tail", "if (false) { const tail"],
  ["V7 a missing pin accepted", LIB, 'exactKeys(p, ["schema", "test_only", ...PIN_FIELDS], "BAD_PINS", "the pins file");', ""],
  ["V8 duplicate keys accepted", LIB, "try { return strictJSON(bytes, what); }", "try { return JSON.parse(bytes); }"],
  ["WE-CL7 a fail recorded as advance_refuted", RUN, "r.verifier_id === WITHDRAWN_EVIDENCE_VERIFIER.id ? WE_FAIL_EVENT_KIND :", "false ? WE_FAIL_EVENT_KIND :"],
];
const original = Object.fromEntries([LIB, INST, RUN].map((f) => [f, readFileSync(f, "utf8")]));
const suite = () => {
  const r = spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "--test", "--test-reporter", "tap", "scripts/test-we-crediting.mjs"], { encoding: "utf8" });
  return [...r.stdout.matchAll(/^not ok \d+ - (\[[^\]]+\])?/gm)].map((m) => m[1] ?? "the file");
};
let missed = 0;
try {
  const base = suite();
  if (base.length) throw new Error(`the suite fails before any mutation: ${base.join(" ")}`);
  for (const [name, file, from, to] of M) {
    let src = original[file];
    [from].flat().forEach((a, i) => { if (src.split(a).length !== 2) throw new Error(`${name}: found ${src.split(a).length - 1} times: ${a}`); src = src.replace(a, () => [to].flat()[i]); });
    writeFileSync(file, src);
    const failed = suite();
    writeFileSync(file, original[file]);
    if (!failed.length) missed++;
    console.log(`${failed.length ? "caught" : "NOT CAUGHT"}  ${name}${failed.length ? `: ${failed.join(" ")}` : ""}`);
  }
} finally { for (const [f, s] of Object.entries(original)) writeFileSync(f, s); }
console.log(`${M.length - missed} of ${M.length} caught`);
process.exitCode = missed ? 1 : 0;
