// TEST-ONLY fake implementer program: it WRAPS THE VERIFIER'S OWN CODE (the frozen rule_source files, embedded below as
// base64 by fake-network.mjs), so on the frozen inputs it must give every recorded value. It is the kit's control that a
// program which applies the rule exactly gives TEXT SUFFICES on all 9 rows. A real implementer never sees this code.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const CODE = /*__CODE__*/ {};
const PROFILE = /*__PROFILE__*/ {};
const FLIP = /*__FLIP__*/ null;
const PROJECT = /*__PROJECT__*/ {};
const ABSENT = new Set();
const EXTRA = /*__EXTRA__*/ false;

const inp = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
for (const [p, b64] of Object.entries(CODE)) { const f = path.join("code", p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(b64, "base64")); }
const sha = (b) => createHash("sha256").update(b).digest("hex");
const read = (role) => fs.readFileSync(inp.files[role], "utf8");
const json = (role) => JSON.parse(read(role));
const jsonl = (role) => read(role).split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const flat = (s) => {
  const o = { result: s.result };
  for (const k of ["hits", "total", "null_hits", "observed_flips", "predicted_flips_observed", "clear_models"]) if (s[k] !== undefined) o[k] = s[k];
  if (s.hits !== undefined && s.null_hits !== undefined) o.margin_over_null = s.hits - s.null_hits;
  o.per_model = s.per_model;
  return o;
};
let out;
if (inp.verifier_id.startsWith("legibility")) {
  const Q = await import("./code/scripts/lib/q5-legibility-core.mjs");
  const ids = json("key").items.map((x) => x.id);
  const rescore = (s) => {
    const has_account = Boolean(String(s.account || "").trim());
    const g = (s.scorers || []).map((x) => x?.grades);
    if (!(has_account && g.length === 2 && g.every(Array.isArray))) return { family: s.family, scored: false, has_account };
    const m = Q.mergeGrades(ids, g[0], g[1]);
    return { family: s.family, scored: true, has_account, score: m.score, merged: m.merged };
  };
  const roles = Object.keys(inp.files).filter((r) => r.startsWith("scored")).sort();
  const runs = roles.map((role) => json(role).map(rescore));
  // legibility-001: DL-0112's combine, the last listed run (phase1, then phase1-rerun) with a family's sessions wins.
  const sessions = runs.length === 1 ? runs[0] : Q.RECEIVERS.flatMap((r) => { const run = [...runs].reverse().find((x) => x.some((s) => s.family === r.family && s.has_account)); return run ? run.filter((s) => s.family === r.family) : []; });
  const v = Q.verdict(sessions, ids);
  out = { result: v.result, complete_families: v.complete_families };
  for (const f of v.families) { out[`score.${f.family}`] = f.score; out[`sessions_scored.${f.family}`] = f.sessions_scored; }
} else {
  const X = await import("./code/scripts/lib/crux-core.mjs");
  const decide = (r) => (r.ok ? X.parseDecision(r.text) : X.UNCLEAR);
  const replies = jsonl("replies");
  const proposal = json("proposal").proposal;
  if (PROFILE[inp.input_paths.replies] === "bound-advance") {
    const A = await import("./code/scripts/lib/crux-reconcile-adapter.mjs");
    const rec = (rs) => rs.map((r) => ({ ...r, decision: decide(r) }));
    const s = A.scoreAdvance(proposal, { baseline: A.baselineRecordsFromReplies(rec(jsonl("baseline_replies"))), cells: A.cellRecordsFromReplies(rec(replies)) });
    out = { ...flat(s), rules_sha256: X.RULES_SHA256, adapter_sha256: A.ADAPTER_SHA256, adapter_file_sha256: sha(Buffer.from(CODE["scripts/lib/crux-reconcile-adapter.mjs"], "base64")), core_file_sha256: sha(Buffer.from(CODE["scripts/lib/crux-core.mjs"], "base64")) };
  } else {
    const order = (rs) => [...rs].sort((a, b) => a.run - b.run);
    const cells = Object.fromEntries(X.LABELS.map((l) => [l, Object.fromEntries(["if_true", "if_false"].map((c) => [c, order(replies.filter((r) => r.label === l && r.condition === c)).map(decide)]))]));
    let s;
    if (proposal.kind === "elimination") s = X.scoreElimination({ cells });
    else {
      const base = jsonl("baseline_replies");
      s = X.scoreAdvance(proposal, { baseline: Object.fromEntries(X.LABELS.map((l) => [l, order(base.filter((r) => r.label === l)).map(decide)])), cells });
    }
    out = { ...flat(s), cells, rules_sha256: X.RULES_SHA256, replies_reparsed_differ: 0 };
  }
}
// FLIP: one change or a list; mode "flip" (default) swaps pass/fail, adds 1 to a number, else replaces with a string;
// "ulp" moves a number to the next double up (1 ULP); "type" gives the same value as another JSON type; "null" prints
// the key with the value null; "absent" leaves the key out (RR-CL7).
const nextUp = (x) => { const b = new Float64Array([x]); const u = new BigUint64Array(b.buffer); u[0] += x >= 0 ? 1n : -1n; return b[0]; };
for (const fl of [FLIP].flat().filter(Boolean)) {
  if (fl.verifier_id !== inp.verifier_id || !Object.hasOwn(out, fl.field)) continue;
  const v = out[fl.field];
  if (fl.mode === "absent") { ABSENT.add(fl.field); continue; }
  out[fl.field] = fl.mode === "null" ? null : fl.mode === "ulp" ? nextUp(v)
    : fl.mode === "type" ? (typeof v === "string" ? [v] : String(JSON.stringify(v)))
    : v === "pass" ? "fail" : v === "fail" ? "pass" : typeof v === "number" ? v + 1 : `flipped ${JSON.stringify(v)}`;
}
// PROJECT (RR-CL10 option b): {output field: [{name, pointer}]} prints that field as {name: the value at pointer}.
const at = (v, p) => {
  for (const seg of p.slice(1).match(/\[[^\]]*\]|[^/]+/g) || []) {
    const sel = /^\[([^=\]]+)=([^\]]*)\]$/.exec(seg);
    v = sel ? v.filter((x) => x && String(x[sel[1]]) === sel[2])[0] : v?.[seg];
  }
  return v;
};
for (const [f, map] of Object.entries(PROJECT)) if (Object.hasOwn(out, f)) out[f] = Object.fromEntries(map.map((m) => [m.name, at(out[f], m.pointer)]));
// EXTRA: one key that is not an output field (RR-CL7: other keys are never compared).
const printed = Object.fromEntries(inp.output_fields.filter((f) => !ABSENT.has(f)).map((f) => [f, out[f] ?? null]));
if (EXTRA) printed.not_an_output_field = "printed and never compared";
process.stdout.write(JSON.stringify(printed));
