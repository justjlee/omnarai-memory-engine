// "Unreachable endings" (OMN-WORK-1798647536221-3e834842), milestone 2: the frozen auditor's output → a sealed receipt.
// Claude Code (Anthropic), 30 Dec 2026, relay #42; curator-prompted; initiated by xz. $0, no network, no model call.
//
// The pins are never typed in. The curator's public milestone-1 act names the freeze commit and the sha256 of the freeze's
// SHA256SUMS; that file names every other byte. The verifier then
//   1. checks SHA256SUMS against the act, and every file it lists against its sha256;
//   2. re-runs the frozen auditor on the frozen pool and values, and requires the result back byte for byte;
//   3. recomputes the counts and the verdict from the rows, separately from the auditor's own verdictOf;
//   4. answers pass (PASS) or fail (FAIL). INCONCLUSIVE gets no receipt.
// The outside rerun milestone 2 also needs is a review on the same claim, not this receipt. A FAIL is recorded as
// advance_refuted, so the review goes on the claim FIRST, then the receipt (host loss's and known-answer control 2's order).
import { createHash } from "node:crypto";
import { seal, isIntact, validateReceipt, RECEIPT_ID_RE } from "../../api/_work.js";
import { strictParse } from "../unreachable-endings.mjs";

export const UE_PROBLEM_ID = "OMN-WORK-1798647536221-3e834842";
export const UE_M1_DIR = "research/open-work/unreachable-endings/m1";
export const UE_SUMS = `${UE_M1_DIR}/SHA256SUMS`;
export const UE_POOL = `${UE_M1_DIR}/pool.json`;
export const UE_VALUES = `${UE_M1_DIR}/values-2026-12-30.json`;
/** Files the freeze must pin, whatever else it lists. */
export const UE_REQUIRED = Object.freeze([UE_POOL, UE_VALUES, "scripts/unreachable-endings.mjs", "scripts/unreachable-endings-pool.mjs", "api/_work-completion.js", "api/_work.js"]);

export const UNREACHABLE_ENDINGS_VERIFIER = Object.freeze({
  id: "unreachable-endings-001",
  kind: "deterministic-test",
  description: `Unreachable endings (${UE_PROBLEM_ID}) milestone 2: checks every frozen file against the SHA256SUMS that the curator's milestone-1 act names, re-runs the frozen auditor on the frozen pool and values and requires its output byte for byte, recomputes the counts and verdict from the rows, and answers pass (at most K pairs unreachable with one claim) or fail (more). INCONCLUSIVE gets no receipt. Runs where: data-only. Cost per check: US$0. Code: scripts/lib/ue-crediting.mjs. Claude Code (Anthropic), 30 Dec 2026; curator-prompted; initiated by xz.`,
  method: Object.freeze({ name: "unreachable-endings-audit-to-receipt", version: "ue-receipt/1" }),
  lineage_id: null,
  runs_where: "data-only",
  cost_per_check_usd: 0,
  code: Object.freeze({ path: "scripts/lib/ue-crediting.mjs" }),
});

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const need = (ok, code, msg) => { if (!ok) { const e = new Error(`${code}: ${msg}`); e.code = code; throw e; } };
const ROWS = ["REACHABLE", "REACHABLE-ONLY-WITH-SECOND-CLAIM", "UNREACHABLE"];
const isTest = (s) => /TEST-?ONLY|DRY-?RUN/i.test(String(s));

/** The act's evidence must hold exactly one 40-hex commit and one 64-hex sha256 (of SHA256SUMS). */
export function pinsFromAct(act) {
  need(act && act.milestone === 0, "ACT_NOT_PUBLIC", "no public curator act on milestone 1");
  const hex = String(act.evidence || "").match(/\b[0-9a-f]{40,64}\b/g) || [];
  const commit = hex.filter((h) => h.length === 40), sums = hex.filter((h) => h.length === 64);
  need(commit.length === 1 && sums.length === 1, "ACT_MISMATCH", "the act's evidence must name one freeze commit (40 hex) and one SHA256SUMS sha256 (64 hex)");
  return { freeze_commit: commit[0], sums_sha256: sums[0], act_event_id: act.event_id, act_at: act.occurred_at };
}

/** readFile(path) returns the bytes in the freeze checkout. */
export function checkFreeze(pins, readFile) {
  const sums = readFile(UE_SUMS);
  need(sha256(sums) === pins.sums_sha256, "SUMS_MISMATCH", `${UE_SUMS} is not the file the act names`);
  const listed = new Map();
  for (const line of sums.toString("utf8").split("\n").filter(Boolean)) {
    const m = /^([0-9a-f]{64})  (\S.*)$/.exec(line);
    need(m && !listed.has(m[2]) && !m[2].split("/").includes(".."), "BAD_SUMS", `not a usable line: ${line.slice(0, 120)}`);
    listed.set(m[2], m[1]);
  }
  for (const f of UE_REQUIRED) need(listed.has(f), "BAD_SUMS", `${f} is not pinned`);
  for (const [f, h] of listed) need(sha256(readFile(f)) === h, "FILE_MISMATCH", `${f} does not match SHA256SUMS`);
  return { files: listed.size, poolBytes: readFile(UE_POOL), valuesBytes: readFile(UE_VALUES), auditor_sha256: listed.get("scripts/unreachable-endings.mjs"), projection_sha256: listed.get("api/_work-completion.js") };
}

const pairId = (r) => `${r.problem_id}@r${r.revision} M${r.milestone + 1} ${r.answer}`; // the auditor counts milestones from 0

export function checkUeRun({ resultBytes, rerunBytes, poolBytes, valuesBytes, allowTestOnly = false }) {
  need(Buffer.compare(resultBytes, rerunBytes) === 0, "RERUN_MISMATCH", "the frozen auditor does not give these bytes back");
  const r = strictParse(resultBytes.toString("utf8"), "result"), pool = strictParse(poolBytes.toString("utf8"), "pool"), v = strictParse(valuesBytes.toString("utf8"), "values").values;
  const testOnly = Boolean(r.test_only || pool.test_only);
  need(!testOnly || allowTestOnly, "TEST_ONLY", "a TEST-ONLY pool never makes a receipt");
  need(r.pool_sha256 === sha256(poolBytes) && r.values_sha256 === sha256(valuesBytes), "INPUT_MISMATCH", "the result names another pool or other values");
  need(r.run === "OK" && ["PASS", "FAIL"].includes(r.verdict), "INCONCLUSIVE", "an INCONCLUSIVE run gets no receipt");
  need(Number.isInteger(v.K) && v.K >= 0 && v.solved_and_retired_counted === true && typeof v.second_claim_counted_as_unreachable === "boolean", "BAD_VALUES", "the frozen values are not usable");
  need(Array.isArray(r.rows) && r.rows.length > 0 && r.rows.every((x) => ROWS.includes(x.row)), "BAD_ROWS", "a row is missing or has another label");
  need(new Set(r.rows.map((x) => `${x.control_id ?? ""} ${pairId(x)}`)).size === r.rows.length, "BAD_ROWS", "a pair is listed twice");
  const counts = Object.fromEntries(ROWS.map((k) => [k, r.rows.filter((x) => x.row === k).length]));
  const counted = r.rows.filter((x) => x.row === "UNREACHABLE" || (v.second_claim_counted_as_unreachable && x.row === "REACHABLE-ONLY-WITH-SECOND-CLAIM"));
  const verdict = counted.length <= v.K ? "PASS" : "FAIL";
  need(verdict === r.verdict && counted.length === r.counted_unreachable && v.K === r.K && r.pairs === r.rows.length, "VERDICT_MISMATCH", `recomputed ${verdict} with ${counted.length} counted, the result says ${r.verdict} with ${r.counted_unreachable}`);
  return { answer: verdict === "PASS" ? "pass" : "fail", verdict, counts, counted, K: v.K, pairs: r.rows.length, testOnly, cutoffs: v.review_cutoffs, result_sha256: sha256(resultBytes), pool_sha256: r.pool_sha256, values_sha256: r.values_sha256 };
}

/** Packs the counted pairs into at most `room` lines of 1,000 characters; what does not fit is said, never dropped silently. */
export function packPairs(counted, room) {
  if (!counted.length) return ["Pairs counted as unreachable: none."];
  const lines = []; let cur = "Pairs counted as unreachable: ", shown = 0;
  for (const x of counted) {
    const s = `${pairId(x)} (${x.row === "UNREACHABLE" ? "UNREACHABLE" : `needs ${x.layout}`}); `;
    if (cur.length + s.length > 900) { if (lines.length + 1 === room) break; lines.push(cur.trim()); cur = "Continued: "; }
    cur += s; shown++;
  }
  lines.push((cur + (shown < counted.length ? `and ${counted.length - shown} more, in the result file.` : "")).trim());
  return lines;
}

export function ueReceipt({ run, freeze, pins, verifier, claim, id, executedAt }) {
  const T = Date.parse, iso = (s) => typeof s === "string" && !Number.isNaN(T(s)) && s.endsWith("Z");
  need(verifier && verifier.id === UNREACHABLE_ENDINGS_VERIFIER.id && verifier.method?.name === UNREACHABLE_ENDINGS_VERIFIER.method.name && verifier.method?.version === UNREACHABLE_ENDINGS_VERIFIER.method.version, "VERIFIER_NOT_REGISTERED", `${UNREACHABLE_ENDINGS_VERIFIER.id} is not publicly registered with this method`);
  need(claim && iso(claim.claimed_at) && T(claim.claimed_at) >= T(pins.act_at), "BAD_SUBJECT", "the receipt goes on the run's own new claim, bound after the milestone-1 act, never on milestone 1's claim");
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(iso(executedAt) && T(executedAt) >= T(claim.claimed_at) && T(executedAt) >= T(verifier.registered_at), "BAD_TIME", "the receipt cannot be earlier than its claim or its verifier");
  const cutoff = run.cutoffs?.milestone_2;
  need(run.testOnly || (/^\d{4}-\d{2}-\d{2}$/.test(cutoff || "") && T(executedAt) <= T(`${cutoff}T23:59:59.999Z`)), "LATE", `the receipt would be made ${executedAt}, after milestone 2's cutoff ${cutoff}: the registered text closes it then`);
  const tag = run.testOnly ? "[TEST-ONLY, not study evidence] " : "", c = run.counts;
  const scope_note = `${tag}Unreachable endings (${UE_PROBLEM_ID}) milestone 2 answer: ${run.answer} (${run.verdict}). ${run.pairs} pairs of a registered milestone and one of its registered answers: ${c.REACHABLE} reachable with one claim, ${c["REACHABLE-ONLY-WITH-SECOND-CLAIM"]} only with a second live claim, ${c.UNREACHABLE} unreachable. ${run.counted.length} counted as unreachable against K = ${run.K}. It speaks for the frozen pool on the frozen projection code only.`;
  const head = [
    ...(run.testOnly ? ["TEST-ONLY: built from a TEST-ONLY pool for a rehearsal on a local engine; never record it on the live engine."] : []),
    "Shows that this result follows from the frozen pool, values and code. It does not show that the snapshot was complete, or that an order was allowed by a problem's prose, which is not read. The outside rerun milestone 2 needs is a review on this claim, not this receipt.",
    `Pins: freeze commit ${pins.freeze_commit}; SHA256SUMS ${pins.sums_sha256} (${freeze.files} files, all matched); pool ${run.pool_sha256}; values ${run.values_sha256}; auditor ${freeze.auditor_sha256}; projection ${freeze.projection_sha256}.`,
    `Result file sha256 ${run.result_sha256}; it came back byte for byte from the frozen auditor. Milestone-1 act ${pins.act_event_id} of ${pins.act_at}; claim bound ${claim.claimed_at}.`,
  ];
  const limitations = [...head, ...packPairs(run.counted, 12 - head.length)];
  need(run.testOnly || !isTest([scope_note, ...limitations].join(" ")), "TEST_ONLY", "a real receipt cannot spell TEST-ONLY or DRY-RUN");
  const body = { schema: "verifier-receipt/1.0", id, verifier_id: UNREACHABLE_ENDINGS_VERIFIER.id, subject: { claim_event_id: claim.claim_event_id, footprint_id: claim.footprint_id, content_sha256: claim.content_sha256 }, result: run.answer, method: { ...UNREACHABLE_ENDINGS_VERIFIER.method }, scope_note, limitations, executed_at: executedAt, cost: { usd: 0, model_tokens: 0 } };
  const errors = validateReceipt(body);
  need(!errors.length, "BAD_RECEIPT", errors.join("; "));
  const r = seal(body);
  need(isIntact(r), "BAD_RECEIPT", "sealing failed");
  return r;
}
