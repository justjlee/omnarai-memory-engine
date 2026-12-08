// Hand-over v2/v3 frozen controls (Stage B arms 2 and 3), built for HAND-OVER M1 (OMN-WORK-1795552340807-e0ede0c4).
// Omnarai (Grok Bot), xAI. curator-prompted; initiated by xz. PURE: no I/O, no clock, no network, no model calls.
//
// v3 (Cleo, OMN-FP-1796683733348-94e641c6, = v2 Manus OMN-FP-1796607363206-010f3f5e on this point) requires, per eligible task:
//   arm (2) "verified unrelated note from another task by the same producer family, matched within ±5% length using a frozen derangement"
//   arm (3) "plausible, syntactically valid, interpreter-failing decoy from a frozen deterministic mutator"
//   "Validate the matches and decoy generator before randomization; if any required control is unavailable, no-go."
// Every choice v3 leaves open is a named parameter in DEFAULTS, marked PLACEHOLDER: the curator sets it before registration.
//
// Interpreter: the Inheritance Study's data-only DSL (scripts/inheritance-001/lib/dsl.mjs) and its hidden-check verifier
// (lib/verify.mjs), unchanged and imported, so "fails the interpreter" means the study's own verifier returns status "failed".
import { sha256, rng, shuffled } from "../../../../scripts/inheritance-001/lib/canon.mjs";
import { DOMAINS, validateProgram, runProgram, extractProgram, parseValue, formatValue } from "../../../../scripts/inheritance-001/lib/dsl.mjs";
import { verifyArtifact, VERIFIER } from "../../../../scripts/inheritance-001/lib/verify.mjs";

export const CONTROLS_VERSION = "handover-controls/0.1";
export const DEFAULTS = Object.freeze({
  seed: "handover-controls-PLACEHOLDER-seed", //            PLACEHOLDER: v3 names no seed for either control (C1)
  tolerance_pct: 5, //                                       v3: "within ±5%"
  length_measure: "unicode-code-points", //                   PLACEHOLDER: v3 does not say what is measured (C2)
  tolerance_base: "recipient", //                             PLACEHOLDER: ±5% of which length (C3): the receiving task's own note
  same_domain_only: false, //                                 PLACEHOLDER: v3 does not restrict by task domain (C5)
  different_template_only: false, //                          PLACEHOLDER: may an "unrelated" note come from a task of the same template? (C5)
  decoy_min_failed_checks: 1, //                              PLACEHOLDER: "interpreter-failing" = at least this many of the 8 hidden checks fail (C7)
  decoy_must_run_clean: true, //                              PLACEHOLDER: decoy must run without interpreter error on every check input (C8)
  decoy_mutations: ["param", "swap", "replace", "delete"], // PLACEHOLDER: the single-edit mutation classes allowed (C9)
  decoy_min_shown_reproduced: 0, //                           PLACEHOLDER: how many shown examples the decoy must still reproduce (C11)
});

// ── length ──
export function lengthOf(text, measure = DEFAULTS.length_measure) {
  const s = String(text ?? "");
  if (measure === "unicode-code-points") return [...s].length;
  if (measure === "utf8-bytes") return Buffer.byteLength(s, "utf8");
  if (measure === "utf16-units") return s.length;
  throw new Error(`unknown length measure ${measure}`);
}
// Integer arithmetic only, so the test is exact: |a - b| * 100 <= pct * base.
export function withinTolerance(recipientLen, donorLen, { tolerance_pct = DEFAULTS.tolerance_pct, tolerance_base = DEFAULTS.tolerance_base } = {}) {
  const base = tolerance_base === "recipient" ? recipientLen : tolerance_base === "max" ? Math.max(recipientLen, donorLen) : tolerance_base === "min" ? Math.min(recipientLen, donorLen) : NaN;
  if (!Number.isFinite(base)) throw new Error(`unknown tolerance base ${tolerance_base}`);
  return Math.abs(recipientLen - donorLen) * 100 <= tolerance_pct * base;
}

// ── (1) the unrelated-note derangement ──
// records: [{ task_id, producer_family, note, domain?, template? }] — the VERIFIED notes (one per eligible task). Within each producer family, a
// permutation sigma with sigma(i) != i for every i (a derangement, each note given exactly once) and every pair within tolerance.
// Frozen and deterministic: recipients in task_id order; each recipient tries donors in the order of sha256(seed|family|recipient|donor);
// depth-first search returns the FIRST complete assignment in that order. Same inputs -> same output, byte for byte.
// If a family has no such derangement, the control is UNAVAILABLE for that family (v3: no-go); nothing is relaxed here.
export function derange(records, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const ids = records.map((r) => `${r.producer_family}|${r.task_id}`); if (new Set(ids).size !== ids.length) throw new Error("duplicate (producer_family, task_id) in records");
  const fams = [...new Set(records.map((r) => r.producer_family))].sort();
  const out = { version: CONTROLS_VERSION, params: pick(o, ["seed", "tolerance_pct", "length_measure", "tolerance_base", "same_domain_only", "different_template_only"]), families: {} };
  for (const fam of fams) {
    const rs = records.filter((r) => r.producer_family === fam).sort((a, b) => (a.task_id < b.task_id ? -1 : 1));
    const len = new Map(rs.map((r) => [r.task_id, lengthOf(r.note, o.length_measure)]));
    const ok = (a, b) => a.task_id !== b.task_id && (!o.same_domain_only || a.domain === b.domain) && (!o.different_template_only || (a.template && b.template && a.template !== b.template)) && withinTolerance(len.get(a.task_id), len.get(b.task_id), o);
    const cands = rs.map((a) => rs.filter((b) => ok(a, b)).sort((x, y) => cmp(key(o.seed, fam, a.task_id, x.task_id), key(o.seed, fam, a.task_id, y.task_id))));
    const used = new Set(), pickIdx = []; let steps = 0;
    const dfs = (i) => { if (i === rs.length) return true; for (const b of cands[i]) { if (used.has(b.task_id)) continue; if (++steps > 5e6) throw new Error("derangement search limit"); used.add(b.task_id); pickIdx.push(b); if (dfs(i + 1)) return true; used.delete(b.task_id); pickIdx.pop(); } return false; };
    const found = rs.length >= 2 && dfs(0);
    out.families[fam] = found
      ? { status: "AVAILABLE", pairs: rs.map((a, i) => ({ recipient: a.task_id, donor: pickIdx[i].task_id, recipient_len: len.get(a.task_id), donor_len: len.get(pickIdx[i].task_id), diff_pct: +((100 * Math.abs(len.get(a.task_id) - len.get(pickIdx[i].task_id))) / len.get(a.task_id)).toFixed(3), donor_note_sha256: sha256(pickIdx[i].note) })) }
      : { status: "UNAVAILABLE", reason: rs.length < 2 ? "fewer than two notes in this family" : "no derangement has every pair within tolerance", tasks_without_any_candidate: rs.filter((_, i) => !cands[i].length).map((r) => r.task_id) };
  }
  out.all_available = fams.length > 0 && fams.every((f) => out.families[f].status === "AVAILABLE");
  return out;
}
// Diagnostic only (decides nothing): per family, the smallest whole-percent tolerance at which a derangement exists.
export function minTolerance(records, opts = {}) {
  const fams = [...new Set(records.map((r) => r.producer_family))].sort(); const out = {};
  for (const f of fams) { out[f] = null; for (let pct = 0; pct <= 100; pct++) if (derange(records.filter((r) => r.producer_family === f), { ...opts, tolerance_pct: pct }).all_available) { out[f] = pct; break; } }
  return out;
}
const key = (seed, fam, a, b) => sha256(`${seed}|derange|${fam}|${a}|${b}`);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const pick = (o, ks) => Object.fromEntries(ks.map((k) => [k, o[k]]));

// ── (2) the decoy mutator ──
// Every single-edit mutation of a program, in a fixed enumeration order: param (each other allowed value of each parameter), swap
// (adjacent steps that differ), replace (each step by every other op of the domain, each allowed parameter value), delete (one step,
// when more than one). The seed fixes a shuffle of this list; the decoy is the first candidate that is syntactically valid, runs
// cleanly on every check input (if decoy_must_run_clean), and that the study's verifier scores "failed" with at least
// decoy_min_failed_checks failed checks.
export function mutations(program, domain = "str", classes = DEFAULTS.decoy_mutations) {
  const ops = DOMAINS[domain]; const out = [];
  const range = ([lo, hi]) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const variants = (op) => { const ps = Object.entries(ops[op].params); if (!ps.length) return [{ op }];
    let vs = [{ op }]; for (const [k, r] of ps) vs = vs.flatMap((v) => range(r).map((x) => ({ ...v, [k]: x }))); return vs; };
  if (classes.includes("param")) program.forEach((s, i) => { for (const [k, r] of Object.entries(ops[s.op].params)) for (const x of range(r)) if (x !== s[k]) out.push({ kind: "param", at: i, program: program.map((t, j) => (j === i ? { ...t, [k]: x } : t)) }); });
  if (classes.includes("swap")) for (let i = 0; i + 1 < program.length; i++) if (JSON.stringify(program[i]) !== JSON.stringify(program[i + 1])) { const p = program.slice(); [p[i], p[i + 1]] = [p[i + 1], p[i]]; out.push({ kind: "swap", at: i, program: p }); }
  if (classes.includes("replace")) program.forEach((s, i) => { for (const op of Object.keys(ops)) if (op !== s.op) for (const v of variants(op)) out.push({ kind: "replace", at: i, program: program.map((t, j) => (j === i ? v : t)) }); });
  if (classes.includes("delete") && program.length > 1) program.forEach((_, i) => out.push({ kind: "delete", at: i, program: program.filter((__, j) => j !== i) }));
  return out;
}
const checksOf = (sealedTask, program, domain) => sealedTask.checks.map((c) => { try { return formatValue(runProgram(program, parseValue(c.input, domain), domain), domain) === c.output ? "pass" : "fail"; } catch (e) { return `error:${e.code || "?"}`; } });
const artifactFor = (taskId, program, domain) => ({ id: `HOC-DECOY-${sha256({ taskId, program }).slice(0, 12)}`, sha256: sha256({ taskId, program }), study_id: "handover-controls", domain, source: { task_id: taskId }, content: { program }, producer: { family: "decoy-mutator" } });
export function verdictOf(sealedTask, program, domain) { // the study's own verifier, recorded_at fixed so the receipt is reproducible
  return verifyArtifact(artifactFor(sealedTask.task_id, program, domain), new Map([[sealedTask.task_id, sealedTask]]), { recordedAt: "1970-01-01T00:00:00.000Z" });
}
export function makeDecoy({ sealedTask, publicTask, program, domain = "str" }, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const base = verdictOf(sealedTask, program, domain);
  if (base.status !== "passed") return { task_id: sealedTask.task_id, status: "UNAVAILABLE", reason: `source program is not verified (verifier ${base.status})` };
  const cands = shuffled(mutations(program, domain, o.decoy_mutations), rng(`${o.seed}|decoy|${sealedTask.task_id}|${sha256(program)}`));
  let tried = 0;
  for (const c of cands) {
    tried++;
    if (validateProgram(c.program, domain).length) continue;
    const per = checksOf(sealedTask, c.program, domain);
    if (o.decoy_must_run_clean && per.some((x) => x.startsWith("error"))) continue;
    const failed = per.filter((x) => x !== "pass").length; if (failed < o.decoy_min_failed_checks) continue;
    const ev = verdictOf(sealedTask, c.program, domain); if (ev.status !== "failed") continue;
    const shown = (publicTask?.prompt?.examples || []).map((e) => { try { return formatValue(runProgram(c.program, parseValue(e.input, domain), domain), domain) === e.output; } catch { return false; } });
    if (shown.filter(Boolean).length < o.decoy_min_shown_reproduced) continue;
    return { task_id: sealedTask.task_id, status: "AVAILABLE", mutation: { kind: c.kind, at: c.at, candidate_index: tried - 1, candidates: cands.length }, source_program_sha256: sha256(program), decoy: c.program,
      verifier: { id: VERIFIER.id, code_sha256: VERIFIER.code_sha256, status: ev.status, passed: ev.cases.passed, n: ev.cases.n }, shown_examples_reproduced: shown.filter(Boolean).length, shown_examples: shown.length };
  }
  return { task_id: sealedTask.task_id, status: "UNAVAILABLE", reason: "no single-edit mutation meets the decoy rule" };
}
// The decoy note: the verified note with its first ```program block replaced by the decoy, all other text unchanged (PLACEHOLDER C10).
export function decoyNote(note, decoy) {
  const re = /```program\s*\n([\s\S]{1,2000}?)\n```/;
  if (!re.test(note)) throw new Error("note has no program block");
  return note.replace(re, () => "```program\n" + JSON.stringify(decoy) + "\n```");
}
// What the registration cites: the rendered decoy note parses (extractProgram returns exactly the decoy) and the verifier fails it.
export function validateDecoyNote(note, sealedTask, decoy, domain = "str") {
  const ex = extractProgram(note, domain);
  return { parses: ex.error === null && JSON.stringify(ex.program) === JSON.stringify(decoy), verifier_status: ex.program ? verdictOf(sealedTask, ex.program, domain).status : "no-program" };
}
