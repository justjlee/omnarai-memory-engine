// Host loss capture step: TEST-ONLY rehearsal. For every fixture: #363's freeze, this capture step on the fake
// network, then #363's scorer on its real path (scoreRun with real_path true, the function its `score` command calls).
// The test file also runs the three CLIs as separate processes for every fixture.
// Claude Duet (Anthropic, Claude), 19 Dec 2026, round 46 item 8A; curator-prompted; initiated by xz.
import { canonicalJson, freezeRecord, scoreRun, sha256 } from "./host-loss-core.mjs";
import { runCapture, httpTransport, STATUSES } from "./host-loss-capture-core.mjs";
import { FIXTURES, ROWS, world, rawPlan, fakeFetch, CLOCK, FROZEN_AT, EXECUTED_AT } from "./host-loss-capture-fake-network.mjs";

const B = (s) => Buffer.from(s, "utf8");
export const fixedEnv = (at) => ({ now: () => Date.parse(at), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });

// The four input files of a fixture, as bytes, exactly as the CLI test writes them.
export function fixtureInputs(fx, instrument) {
  const c = world(fx);
  const values = B(canonicalJson(c.values));
  const files = B(canonicalJson(c.files));
  const freeze = B(freezeRecord({ valuesBytes: values, filesBytes: files, frozenAt: FROZEN_AT, instrument, testOnly: false }));
  const plan = B(canonicalJson(rawPlan(c, { values: sha256(values), files: sha256(files), freeze: sha256(freeze) }, "file")));
  return { c, inputs: { values, files, freeze, plan } };
}
export async function runFixture(fx, instrument) {
  const { c, inputs } = fixtureInputs(fx, instrument);
  const ff = fakeFetch(c.network);
  const options = { ...c.options, clock: { kind: "fixed", at: CLOCK }, network: { kind: "fake", fixture: fx.id }, plan_place: "file" };
  const cap = await runCapture(inputs, options, httpTransport(ff.fn, "fake"), fixedEnv(CLOCK));
  const receipt = scoreRun({ values: inputs.values, files: inputs.files, freeze: inputs.freeze, capture: cap.captureBytes },
    { executed_at: EXECUTED_AT, attempt: 1, real_path: true }, { instrument });
  return { c, inputs, cap, receipt, calls: ff.calls };
}
export function checkFixture(fx, r) {
  const bad = [];
  if (r.receipt.verdict !== fx.verdict) bad.push(`verdict ${r.receipt.verdict}, expected ${fx.verdict} (${r.receipt.reasons.map((x) => x.code).join(",")})`);
  const st = new Set(r.cap.capture.copies.map((x) => x.status));
  for (const s of fx.statuses) if (!st.has(s)) bad.push(`status ${s} missing (got ${[...st]})`);
  const rows = Object.fromEntries(r.receipt.rows.map((x) => [`${x.file_id}/${x.removed_group}`, x.outcome]));
  for (const [k, v] of Object.entries(ROWS[fx.id])) if (rows[k] !== v) bad.push(`row ${k} ${rows[k]}, expected ${v}`);
  if (Object.keys(rows).length !== Object.keys(ROWS[fx.id]).length) bad.push(`rows ${Object.keys(rows)}, expected ${Object.keys(ROWS[fx.id])}`);
  if (fx.reason && !r.receipt.reasons.some((x) => x.code === fx.reason)) bad.push(`reason ${fx.reason} missing`);
  if (fx.copies != null && r.cap.capture.copies.length !== fx.copies) bad.push(`copies ${r.cap.capture.copies.length}, expected ${fx.copies}`);
  if (fx.chains && !r.cap.capture.copies.some((x) => x.redirect_chain.length > 0)) bad.push("no redirect chain recorded");
  if (r.calls.some((u) => !new URL(u).hostname.endsWith(".test"))) bad.push("a non-.test request");
  return bad;
}
export async function rehearse(instrument) {
  const results = []; const statuses = new Set(); const verdicts = new Set();
  for (const fx of FIXTURES) {
    const r = await runFixture(fx, instrument);
    for (const x of r.cap.capture.copies) statuses.add(x.status);
    verdicts.add(r.receipt.verdict);
    results.push({ id: fx.id, title: fx.title, expected: fx.verdict, verdict: r.receipt.verdict, problems: checkFixture(fx, r),
      capture_sha256: sha256(r.cap.captureBytes), log_sha256: sha256(r.cap.logBytes), receipt: r.receipt, captureBytes: r.cap.captureBytes, logBytes: r.cap.logBytes });
  }
  const missing = [...STATUSES.filter((s) => !statuses.has(s)).map((s) => `status:${s}`), ...["PASS", "FAIL", "INCONCLUSIVE"].filter((v) => !verdicts.has(v)).map((v) => `verdict:${v}`)];
  const all = results.map((x) => `${x.id}\n${x.captureBytes.toString("utf8")}${x.logBytes.toString("utf8")}${canonicalJson(x.receipt)}`).join("");
  return { results, missing, hash: sha256(B(all)) };
}
