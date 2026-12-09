// Pure analysis for the Freshness 001 add-on (F `old` vs `placebo`, flagship tier, R replicates). $0, no I/O.
import { flipTestExact, signTest } from "./flip.mjs";
export const ADDON = {
  id: "freshness-001-addon-fov",
  comparison: "F:old_vs_placebo",
  tier: "flagship",
  alpha: 0.05,                  // ONE confirmatory test, outside the registered Holm family of eight (own registration)
  test: "exact one-sided sign-flip test on per-question net score (wins - losses)/instances, questions as the unit",
  // The add-on's OWN claim, stated separately from the registered F:old_vs_placebo|flagship cell (reviewer condition 1, Cleo ca18dab1):
  estimand: "Over the 24 frozen questions, the mean per-question net score (old wins - placebo wins)/instances, instances being the five flagship consumers x R same-day re-asks, consumers weighted equally, is above zero. H0: each question's net score is symmetric about zero. This is NOT the registered claim (that more questions go old's way): it uses the margin, and it averages over consumers whose individual effects may differ in sign.",
  reporting: "Every joint report carries two verdicts under their own names: 'Freshness 001 F:old_vs_placebo|flagship (registered exact sign test, alpha 0.05/8 in the Holm family)' and 'Freshness 001 add-on freshness-001-addon-fov (exact sign-flip test, alpha 0.05)'. They are never merged, pooled, or summarised as one finding. (Two verdicts = the add-on's and Freshness 001's.)",
  incomplete_rule: "A run halted before every (replicate, question, consumer) slot has an instance or a recorded failure (spend ceiling, study-day or provider problem) is DESCRIPTIVE ONLY. No fallback test is registered.",
  failed_instance_rule: "Still in force, as in the original proposal: failed instances are excluded as observed and also imputed both ways (all old wins, all placebo wins). The add-on's verdict is confirmatory only if all three analyses agree; otherwise it is 'Not confirmatory'.",
  p_reading: "In the power simulations p is the MARGINAL (pooled) per-instance rate that old beats placebo: b is solved so that E[logistic(b + off_c + tau*z_q + sigma*u_qc)] = p. It is not the conditional rate at zero random effects. November's 72/120 = 0.60 is a marginal figure.",
  secondary: "the registered rule: exact one-sided sign test on question outcomes (descriptive here)",
};
// rows: judged instances [{qid, model_id, rep, status, verdict: first|second|tie}] across all replicates
export function questionScores(rows, impute = null) {
  const by = {};
  for (const r of rows) {
    let v = r.status === "ok" ? r.verdict : impute; if (!v) continue;
    const q = (by[r.qid] ||= { w: 0, l: 0, t: 0 }); if (v === "first") q.w++; else if (v === "second") q.l++; else q.t++;
  }
  return Object.entries(by).sort().map(([qid, q]) => ({ qid, ...q, m: q.w + q.l + q.t, d: (q.w - q.l) / (q.w + q.l + q.t) }));
}
export function analyseAddon(rows, expectedSlots = null) {
  const variants = { observed: null, failed_all_first: "first", failed_all_second: "second" };
  const out = {};
  for (const [k, imp] of Object.entries(variants)) {
    const qs = questionScores(rows, imp);
    const f = qs.filter((q) => q.w > q.l).length, s = qs.filter((q) => q.w < q.l).length;
    const flip = flipTestExact(qs.map((q) => q.d));
    out[k] = { questions: qs.length, first_qs: f, second_qs: s, tied_qs: qs.length - f - s, mean_net_score: qs.reduce((a, q) => a + q.d, 0) / (qs.length || 1), flip_p: flip.p, sign_p: signTest(f, s), reject: flip.p < ADDON.alpha };
  }
  const agree = out.observed.reject === out.failed_all_first.reject && out.observed.reject === out.failed_all_second.reject;
  const failed = rows.filter((r) => r.status !== "ok").length;
  const slotKey = (r) => `${r.rep}|${r.qid}|${r.model_id}`; const slots = new Set(rows.map(slotKey));
  const duplicates = rows.length - slots.size;
  const completeness = { expected_slots: expectedSlots, distinct_slots: slots.size, duplicate_rows: duplicates, complete: expectedSlots == null ? null : slots.size >= expectedSlots && duplicates === 0 };
  const byC = {}; for (const r of rows) { if (r.status !== "ok") continue; const c = (byC[r.model_id] ||= { w: 0, l: 0, t: 0 }); if (r.verdict === "first") c.w++; else if (r.verdict === "second") c.l++; else c.t++; }
  const per_consumer = Object.fromEntries(Object.entries(byC).map(([k, c]) => [k, { ...c, net: +((c.w - c.l) / (c.w + c.l + c.t)).toFixed(3) }])); // descriptive only; never a test
  const verdict = duplicates > 0 ? "Not confirmatory (duplicate slots: some (replicate, question, consumer) slot has more than one row)" : completeness.complete === false ? `Descriptive only (incomplete run: ${slots.size} of ${expectedSlots} slots)` : !agree ? "Not confirmatory (failed instances could change the verdict)" : out.observed.reject ? "Supported: the 13 Nov answers beat placebo for flagship consumers (same-day elicitation not needed for this benefit)" : "Not supported (descriptive only; not evidence that freshness is needed)";
  return { ...ADDON, instances: rows.length, failed, completeness, per_consumer, variants: out, verdict };
}

import fs from "node:fs"; import path from "node:path";
// One process per run directory: O_EXCL lock. Returns a release function; throws if the directory is already in use.
export function acquireLock(dir, name = ".run.lock") {
  fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, name);
  const fd = fs.openSync(f, "wx"); fs.writeSync(fd, `${process.pid} ${new Date().toISOString()}\n`); fs.closeSync(fd);
  return () => { try { fs.unlinkSync(f); } catch {} };
}
// Child environment for the shared-ledger reservation: the override variable must not leak in (it makes an unreadable ledger "proceed, NOT recorded").
export function ledgerEnv(parentEnv, keys) { const env = { ...parentEnv, BLOB_READ_WRITE_TOKEN: keys.BLOB_READ_WRITE_TOKEN, PRIVATE_BLOB_READ_WRITE_TOKEN: keys.PRIVATE_BLOB_READ_WRITE_TOKEN }; delete env.I_ACCEPT_SPEND; return env; }
