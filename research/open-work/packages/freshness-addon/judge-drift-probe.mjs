#!/usr/bin/env node
// Judge-drift probe (suggested by Gemini, OMN-FP-1796555401015-c27de160). DESCRIPTIVE ONLY: it touches no confirmatory test.
// Re-judges a fixed set of 12 archived 13 Nov (treatment, placebo) pairs with the same judge ids, same prompt, same X/Y order as 13 Nov,
// TWICE on the study day, and reports (a) Nov-vs-Dec agreement and (b) Dec-vs-Dec agreement (same-day test-retest). A cross-day agreement
// well below the same-day retest agreement points to judge drift; roughly equal means the judges are as consistent across a month as within a day.
//   node judge-drift-probe.mjs --harness <repo@04e24f5> --plan | --dry-run [--p-flip 0] | --run --yes --env-file keys.env [--out dir]   (paid; study day or later)
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
const argv = process.argv.slice(2); const has = (f) => argv.includes(f); const val = (f, d = null) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const HARNESS = path.resolve(val("--harness", process.env.F1_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../..")));
const core = await import(path.join(HARNESS, "scripts/lib/freshness-001-core.mjs")); const run = await import(path.join(HARNESS, "scripts/lib/freshness-001-run.mjs"));
const NOV = path.join(HARNESS, "analysis/utility-v2/run"); const N_PAIRS = 12, REPEATS = 2;
const FLAG = new Set(core.CONSUMERS.filter((c) => c.tier === "flagship").map((c) => c.model_id));
const COST = JSON.parse(fs.readFileSync(new URL("./cost_per_pair.json", import.meta.url)));
const Q = Object.fromEntries(run.loadQuestions(HARNESS).B.map((q) => [q.id, q.question]));
const jl = (f) => fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map(JSON.parse);
const cons = new Map(jl(path.join(NOV, "consumers-B.jsonl")).filter((r) => r.status === "ok" && FLAG.has(r.model_id)).map((r) => [`${r.qid}|${r.model_id}`, r]));
const jud = jl(path.join(NOV, "judges-B.jsonl")).filter((r) => r.status === "ok" && FLAG.has(r.model_id) && cons.has(`${r.qid}|${r.model_id}`));
const picked = core.seededShuffle(jud.slice().sort((a, b) => (`${a.qid}|${a.model_id}` < `${b.qid}|${b.model_id}` ? -1 : 1)), core.SEED, "probe|judge-drift").slice(0, N_PAIRS);
const nJudgeCalls = picked.reduce((a, j) => a + j.judges.length, 0) * REPEATS;
const estUsd = N_PAIRS * REPEATS * COST.flagship.judging_3_judges;
if (has("--plan")) { console.log(`judge-drift probe: ${N_PAIRS} archived pairs x ${REPEATS} same-day repeats = ~${nJudgeCalls} judge calls; expected $${estUsd.toFixed(2)} (x1.5 = $${(estUsd * 1.5).toFixed(2)}); descriptive only`); console.log("pairs:", picked.map((p) => `${p.qid}/${p.model_id}`).join(", ")); process.exit(0); }

function mock(pFlip, seed = 11) { let s = seed >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); let calls = 0;
  const fn = async ({ url, body }) => { calls++; const user = body.messages?.at(-1)?.content ?? body.contents?.[0]?.parts?.[0]?.text ?? ""; const tag = user.match(/PAIR:(\w)/)?.[1];
    const w = (user.includes("REVISION_X:\nMOCK-T") ? "X" : "Y"); const out = rnd() < pFlip ? (w === "X" ? "Y" : "X") : w;
    const text = JSON.stringify({ surfaces_new: out, calibration: out, overall: out, reason: "mock" }); const t = 300;
    if (url.includes("anthropic")) return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: 500, output_tokens: t } } };
    if (url.includes("googleapis")) return { status: 200, json: { modelVersion: url.split("/models/")[1].split(":")[0], candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 500, candidatesTokenCount: t, thoughtsTokenCount: 0 } } };
    return { status: 200, json: { model: body.model, choices: [{ finish_reason: "stop", message: { content: text } }], usage: { prompt_tokens: 500, completion_tokens: t, total_tokens: 500 + t } } }; };
  fn.count = () => calls; return fn; }

async function probe({ transport, keys, allowEarly, outDir, mockTexts }) {
  const runner = run.createRunner({ runDir: outDir, keys, transport, backoffMs: transport.count ? 0 : 3000, allowBeforeStudyDay: allowEarly, log: () => {} });
  const rows = [];
  for (const j of picked) {
    const c = cons.get(`${j.qid}|${j.model_id}`); const T = mockTexts ? "MOCK-T" : c.treatment, P = mockTexts ? "MOCK-P" : c.placebo;
    const user = core.judgeUser(Q[j.qid], c.original, j.treatIsX ? T : P, j.treatIsX ? P : T);   // same X/Y as 13 Nov
    const lab = core.CONSUMERS.find((m) => m.model_id === j.model_id).lab;
    for (const jj of j.judges) {
      const member = core.JUDGE_ORDER.find((m) => m.model_id === jj.judge); const nov = jj.parsed?.overall ?? null;
      const dec = [];
      for (let rep = 1; rep <= REPEATS; rep++) { const r = await runner.callModel(member, { system: core.JUDGE_SYS, user, cap: core.CAPS.judge });
        const p = r.ok && !r.refusal ? core.parseVerdict(r.text || "", j.treatIsX) : null; dec.push({ overall: p?.overall ?? null, resolved: r.resolved ?? null, truncated: Boolean(r.truncated) }); }
      rows.push({ qid: j.qid, consumer: j.model_id, judge: jj.judge, nov, dec1: dec[0].overall, dec2: dec[1].overall, resolved_dec: dec.map((d) => d.resolved), truncated: dec.some((d) => d.truncated) });
    }
  }
  runner.saveSpend(); return { rows, spent: runner.guard.spentUsd };
}
function summarise(rows) {
  const ok = rows.filter((r) => r.nov && r.dec1 && r.dec2); const frac = (f) => (ok.length ? +(ok.filter(f).length / ok.length).toFixed(3) : null);
  const byJudge = {}; for (const r of ok) { const b = (byJudge[r.judge] ||= { n: 0, nov_vs_dec: 0, dec_vs_dec: 0 }); b.n++; b.nov_vs_dec += (r.nov === r.dec1) + (r.nov === r.dec2); b.dec_vs_dec += r.dec1 === r.dec2; }
  for (const b of Object.values(byJudge)) { b.nov_vs_dec = +(b.nov_vs_dec / (2 * b.n)).toFixed(3); b.dec_vs_dec = +(b.dec_vs_dec / b.n).toFixed(3); }
  const cross = ok.length ? +(ok.reduce((a, r) => a + (r.nov === r.dec1) + (r.nov === r.dec2), 0) / (2 * ok.length)).toFixed(3) : null;
  return { judge_verdicts_compared: ok.length, cross_day_agreement_nov_vs_dec: cross, same_day_retest_agreement: frac((r) => r.dec1 === r.dec2), by_judge: byJudge,
    reading: "DESCRIPTIVE. Cross-day agreement clearly below same-day retest agreement suggests judge drift since 13 Nov; about equal does not. With ~36 judge verdicts per statistic this can flag only gross drift. Not evidence for or against freshness." };
}
if (has("--dry-run")) { const t = mock(Number(val("--p-flip", 0))); const dir = fs.mkdtempSync(path.join(os.tmpdir(), "drift-"));
  const { rows, spent } = await probe({ transport: t, keys: { ANTHROPIC_API_KEY: "m", OPENAI_API_KEY: "m", GEMINI_API_KEY: "m", XAI_API_KEY: "m", DEEPSEEK_API_KEY: "m" }, allowEarly: true, outDir: dir, mockTexts: true });
  console.log(`DRY RUN (mock): ${rows.length} judge slots, mock calls ${t.count()}, mock-priced $${spent.toFixed(4)}`); console.log(JSON.stringify(summarise(rows), null, 1)); process.exit(0); }
if (has("--run")) {
  if (!has("--yes")) { console.error("Paid mode needs --yes."); process.exit(2); }
  if (new Date().toISOString().slice(0, 10) < core.STUDY_DAY) { console.error(`Not before ${core.STUDY_DAY} (UTC). Nothing was called.`); process.exit(2); }
  const envFile = val("--env-file"); if (!envFile) { console.error("Paid mode needs --env-file."); process.exit(2); } const KEYS = {};
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && /_API_KEY$/.test(m[1])) KEYS[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
  const dir = path.resolve(val("--out", path.join(HARNESS, "analysis/freshness-001-addon/probe")));
  if (estUsd * 1.5 > 1) { console.error("probe estimate exceeds $1; refusing"); process.exit(2); }
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, ".run.lock"), String(process.pid), { flag: "wx" });
  const { rows, spent } = await probe({ transport: undefined, keys: KEYS, allowEarly: false, outDir: dir, mockTexts: false });
  fs.writeFileSync(path.join(dir, "probe.json"), JSON.stringify({ generated: new Date().toISOString(), spent_usd: spent, ...summarise(rows), rows }, null, 1)); fs.unlinkSync(path.join(dir, ".run.lock"));
  console.log(`spent $${spent.toFixed(4)}; ${dir}/probe.json`); process.exit(0); }
console.error("choose --plan, --dry-run or --run"); process.exit(2);
