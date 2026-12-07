#!/usr/bin/env node
// Freshness 001 add-on: F `old` vs `placebo`, FLAGSHIP tier only, R independent replicates of every (question, consumer)
// pair, ONE confirmatory test (exact one-sided sign-flip on per-question net score, alpha 0.05).
// It reuses the registered harness's own objects (prompts, panel, judges, request builder, spend guard, study-day gate,
// X/Y seeding) by importing them from a checkout of branch freshness-001 at 04e24f5. It changes NO registered file.
// 6 Dec changes (reviews ca18dab1, c27de160, 1aceb4b3, 6bcb151c): X/Y order is re-seeded PER RE-ASK (the re-ask index is part of the seed), the
// study-day gate runs before any ledger reservation, one process per run directory (lock file), distinct-slot completeness, peer-text hashes.
//
//   node freshness-001-addon.mjs --harness <repo@04e24f5> --plan [--replicates 3]                   $0: calls and cost
//   node freshness-001-addon.mjs --harness <repo@04e24f5> --dry-run [--replicates 2] [--questions 4] [--p-old 0.6]
//                                                                                     $0: mock provider, end to end
//   node freshness-001-addon.mjs --harness <repo@04e24f5> --run --yes --env-file keys.env --replicates 3 --ceiling 20
//                                                                                     PAID; not before 2026-12-13 UTC
//   node freshness-001-addon.mjs --harness <repo@04e24f5> --analyse --run-dir <dir>                  $0
//
// Keys are read only from --env-file (ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, XAI_API_KEY, DEEPSEEK_API_KEY),
// never printed. Without --run --yes nothing can reach a provider: --dry-run swaps in an in-memory transport.
import crypto from "node:crypto"; import { spawnSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { analyseAddon, acquireLock, ledgerEnv } from "./addon-core.mjs";
import { checkAllGuards, addonLedgerAmount, ledgerAmountIsDistinct, makeCallLog } from "./addon-guards.mjs";
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f); const val = (f, d = null) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const HARNESS = path.resolve(val("--harness", process.env.F1_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../..")));
const core = await import(path.join(HARNESS, "scripts/lib/freshness-001-core.mjs"));
const run = await import(path.join(HARNESS, "scripts/lib/freshness-001-run.mjs"));
const R = Number(val("--replicates", 3));
const MAIN_RUN_DIR = path.resolve(val("--main-run-dir", path.join(HARNESS, "analysis/freshness-001/run")));
const FLAG = core.CONSUMERS.filter((c) => c.tier === "flagship");
const cmpId = (k) => `F:old_vs_placebo|addon-rep${k}`;
const COST = JSON.parse(fs.readFileSync(new URL("./cost_per_pair.json", import.meta.url)));

function plan() {
  const per = COST.flagship.per_instance_usd, n = core.N_QUESTIONS * FLAG.length * R;
  console.log(`add-on F old vs placebo, flagship: ${core.N_QUESTIONS} questions x ${FLAG.length} consumers x ${R} replicates = ${n} instances`);
  console.log(`  calls ~ ${Math.round(n * COST.flagship.http_calls_per_instance)} (baseline, placebo, old revision, 3 judges; Utility v2's observed retry rate)`);
  console.log(`  expected $${(n * per).toFixed(2)}  (x1.5 = $${(n * per * 1.5).toFixed(2)}), priced at ${COST.study_day} with the harness's own table`);
}

function loadOld() { const j = JSON.parse(fs.readFileSync(path.join(HARNESS, "docs/freshness-001/old-answers.json"), "utf8")); const bad = [...core.checkFrozen(j.answers), ...core.checkFrozen(j.probe || {})]; if (bad.length) throw new Error(`old answers fail their hashes: ${bad.join(", ")}`); return j; }

// A deterministic mock: cold answers and revisions are labelled; judges prefer the `old` revision with probability pOld.
function mockTransport(pOld = 0.6, seed = 7) {
  let s = seed >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); let calls = 0;
  const fn = async ({ url, body, method }) => {
    calls++;
    if (method === "GET") return { status: 200, json: { data: core.CONSUMERS.concat(core.JUDGE_ORDER).map((m) => ({ id: m.model_id })) } };
    const system = body.system ?? body.messages?.[0]?.content ?? body.systemInstruction?.parts?.[0]?.text ?? "";
    const user = body.messages?.at(-1)?.content ?? body.contents?.[0]?.parts?.[0]?.text ?? "";
    let text;
    if (system === core.JUDGE_SYS) {
      const X = user.split("REVISION_X:\n")[1].split("\n\nREVISION_Y:")[0];
      const oldIsX = X.includes("REV-old"); const w = rnd() < pOld ? (oldIsX ? "X" : "Y") : (oldIsX ? "Y" : "X");
      text = JSON.stringify({ surfaces_new: w, calibration: w, overall: w, reason: "mock" });
    } else if (system === core.REVISE_SYS) text = user.includes("Other AI models answered") ? "REV-old" : "REV-placebo";
    else text = "A cold answer (mock).";
    const inTok = Math.ceil(JSON.stringify(body).length / 4), outTok = 300;
    if (url.includes("anthropic")) return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: inTok, output_tokens: outTok } } };
    if (url.includes("googleapis")) return { status: 200, json: { modelVersion: url.split("/models/")[1].split(":")[0], candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: inTok, candidatesTokenCount: outTok, thoughtsTokenCount: 0 } } };
    return { status: 200, json: { model: body.model, choices: [{ finish_reason: "stop", message: { content: text } }], usage: { prompt_tokens: inTok, completion_tokens: outTok, total_tokens: inTok + outTok } } };
  };
  fn.count = () => calls; return fn;
}

async function execute({ runDir, keys, transport, questions, allowEarly, ceiling }) {
  const callLog = makeCallLog(transport || run.httpsTransport);
  const runner = run.createRunner({ runDir, keys, transport: callLog.transport, backoffMs: transport.count ? 0 : 3000, allowBeforeStudyDay: allowEarly, log: () => {} });
  const OLD = loadOld();
  const usable = (r) => r.ok && r.text && !r.truncated && !r.refusal;
  const once = async (m, a) => { const f = await runner.callModel(m, a); if (usable(f)) return { final: f, attempts: [f] }; const g = await runner.callModel(m, a); return { final: g, attempts: [f, g] }; };
  const meta = (r) => ({ ok: r.ok, resolved: r.resolved ?? null, truncated: Boolean(r.truncated), refusal: Boolean(r.refusal), usage: r.usage ?? null, cost_usd: r.cost_usd ?? 0 });
  const qText = Object.fromEntries(questions.map((q) => [q.id, q.question]));
  const all = [];
  // X/Y position is seeded by (comparison id, question, consumer). The registered id gives every re-ask of a pair the SAME slot, so a position
  // effect would enter the per-question net score at full strength. Here each re-ask gets its own in-memory comparison id; no registered file changes.
  for (let k = 1; k <= R; k++) if (!core.COMPARISONS.some((c) => c.id === cmpId(k))) core.COMPARISONS.push({ id: cmpId(k), substudy: "F", first: "old", second: "placebo" });
  for (let k = 1; k <= R; k++) {
    const cf = runner.F(`consumers-rep${k}.jsonl`), jf = runner.F(`judges-rep${k}.jsonl`);
    const done = new Set(run.readJsonl(cf).map((r) => `${r.qid}|${r.model_id}`));
    const order = core.seededShuffle(questions.flatMap((q) => FLAG.map((c) => [q, c])), core.SEED, `order|addon-fov|rep${k}`);
    await Promise.all(order.filter(([q, c]) => !done.has(`${q.id}|${c.model_id}`)).map(async ([q, c]) => {
      if (runner.guard.spentUsd >= ceiling) return; // the add-on's own ceiling, below the harness's $30
      const base = await once(c, { system: core.ANSWER_SYS, user: q.question, cap: core.CAPS.consumer });
      const row = { substudy: "F", rep: k, qid: q.id, model_id: c.model_id, tier: c.tier, lab: c.lab, date: new Date().toISOString(), calls: { baseline: base.attempts.map(meta) } };
      if (!usable(base.final)) { fs.appendFileSync(cf, JSON.stringify({ ...row, status: "failed", failed_arm: "baseline" }) + "\n"); return; }
      const a1 = base.final.text, peers = core.peersOld(OLD.answers[q.id], c.lab);
      row.peers_shown = { old: peers.map((p) => p.label), sha256: peers.map((p) => crypto.createHash("sha256").update(String(p.text ?? JSON.stringify(p))).digest("hex")) };
      const [pl, ol] = await Promise.all([
        once(c, { system: core.REVISE_SYS, user: core.placeboUser(q.question, a1), cap: core.CAPS.consumer }),
        once(c, { system: core.REVISE_SYS, user: core.treatmentUser(q.question, a1, peers), cap: core.CAPS.consumer }),
      ]);
      row.calls.placebo = pl.attempts.map(meta); row.calls.old = ol.attempts.map(meta); row.original = a1;
      const arms = { placebo: pl.final, old: ol.final }; const failed = Object.keys(arms).find((x) => !usable(arms[x]));
      fs.appendFileSync(cf, JSON.stringify({ ...row, status: failed ? "failed" : "ok", failed_arm: failed || undefined, arms: { placebo: pl.final.text || null, old: ol.final.text || null }, lengths: { placebo: (pl.final.text || "").length, old: (ol.final.text || "").length } }) + "\n");
    }));
    const inst = run.readJsonl(cf);
    const judged = await runner.judges(cmpId(k), inst, (qid) => qText[qid], jf);
    const failedC = inst.filter((r) => r.status !== "ok").map((r) => ({ qid: r.qid, model_id: r.model_id, rep: k, status: "failed" }));
    all.push(...judged.map((r) => ({ ...r, rep: k })), ...failedC);
  }
  runner.saveSpend();
  const call_log = callLog.attach(runDir); // stop reason + echoed alias on every stored consumer and judge attempt
  return { rows: all, spent: runner.guard.spentUsd, call_log };
}

if (has("--plan")) { plan(); process.exit(0); }
if (has("--check-guards")) { // $0, read-only: shows whether the add-on would be allowed to start
  const dir = path.resolve(val("--run-dir", path.join(HARNESS, "analysis/freshness-001-addon/run")));
  const g = checkAllGuards({ todayUtc: new Date().toISOString().slice(0, 10), studyDay: core.STUDY_DAY, goAhead: val("--addon-go-ahead"), harnessRoot: HARNESS, mainRunDir: MAIN_RUN_DIR, addonRunDir: dir, comparisons: core.COMPARISONS.filter((c) => !c.id.includes("addon-rep")) });
  console.log(JSON.stringify(g, null, 1)); process.exit(g.ok ? 0 : 2);
}
const Q = run.loadQuestions(HARNESS);
if (has("--analyse")) {
  const dir = path.resolve(val("--run-dir")); const rows = [];
  for (let k = 1; fs.existsSync(path.join(dir, `consumers-rep${k}.jsonl`)); k++) {
    const j = run.readJsonl(path.join(dir, `judges-rep${k}.jsonl`)); rows.push(...j.map((r) => ({ ...r, rep: k })));
    rows.push(...run.readJsonl(path.join(dir, `consumers-rep${k}.jsonl`)).filter((r) => r.status !== "ok").map((r) => ({ qid: r.qid, rep: k, status: "failed" })));
  }
  console.log(JSON.stringify(analyseAddon(rows, Q.B.length * FLAG.length * (rows.length ? Math.max(...rows.map((r) => r.rep)) : R)), null, 1)); process.exit(0);
}
if (has("--dry-run")) {
  const nq = Number(val("--questions", 4)); const t = mockTransport(Number(val("--p-old", 0.6)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fov-dry-"));
  const KEYS = { ANTHROPIC_API_KEY: "mock", OPENAI_API_KEY: "mock", GEMINI_API_KEY: "mock", XAI_API_KEY: "mock", DEEPSEEK_API_KEY: "mock" };
  const { rows, spent, call_log } = await execute({ runDir: dir, keys: KEYS, transport: t, questions: Q.B.slice(0, nq), allowEarly: true, ceiling: 30 });
  console.log(`call log (stop reason + echoed alias): ${JSON.stringify(call_log)}`);
  const res = analyseAddon(rows, nq * FLAG.length * R);
  console.log(`DRY RUN (mock provider, no network): ${nq} questions x ${FLAG.length} flagship consumers x ${R} replicates; mock calls ${t.count()}; mock-priced spend $${spent.toFixed(4)} (not real money)`);
  console.log(JSON.stringify({ verdict: res.verdict, instances: res.instances, failed: res.failed, observed: res.variants.observed }, null, 1));
  console.log(`run dir: ${dir}`); process.exit(0);
}
if (has("--run")) {
  if (!has("--yes")) { console.error("Paid mode needs --yes."); process.exit(2); }
  const envFile = val("--env-file"); if (!envFile) { console.error("Paid mode needs --env-file <path>."); process.exit(2); }
  const KEYS = {};
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && /(_API_KEY|BLOB_READ_WRITE_TOKEN)$/.test(m[1])) KEYS[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
  const ceiling = Number(val("--ceiling", 20)); const dir = path.resolve(val("--run-dir", path.join(HARNESS, "analysis/freshness-001-addon/run")));
  // 1. Guards FIRST, before the lock, any reservation or any write (Cleo 6bcb151c fault 1; Claude 5a3c77dd conditions 2-4):
  //    study day; the add-on's OWN go-ahead given today; Freshness 001's judging complete and its study lock free; own run directory;
  //    Freshness 001's D4 hash list still matches. Read-only on Freshness 001's files.
  const guards = checkAllGuards({ todayUtc: new Date().toISOString().slice(0, 10), studyDay: core.STUDY_DAY, goAhead: val("--addon-go-ahead"), harnessRoot: HARNESS, mainRunDir: MAIN_RUN_DIR, addonRunDir: dir, comparisons: core.COMPARISONS.filter((c) => !c.id.includes("addon-rep")) });
  if (!guards.ok) { console.error("The add-on may not start:\n  - " + guards.problems.join("\n  - ") + "\nNothing was reserved or called."); process.exit(2); }
  // 2. one process per run directory (Claude 1aceb4b3, finding 1: two processes on one directory each keep their own spend guard and bill twice).
  let release; try { release = acquireLock(dir); } catch { console.error(`${path.join(dir, ".run.lock")} exists: another run is using this directory (or a crashed run left it; remove it by hand only after checking). Nothing was called.`); process.exit(2); }
  process.on("exit", release);
  // 3. reserve the ceiling on the SAME shared rolling-30-day ledger as Freshness 001, with I_ACCEPT_SPEND removed from the child environment (Claude 1aceb4b3, finding 2).
  const ledgerFile = path.join(dir, "ledger.json");
  if (!fs.existsSync(ledgerFile)) {
    if (!KEYS.BLOB_READ_WRITE_TOKEN || !KEYS.PRIVATE_BLOB_READ_WRITE_TOKEN) { console.error("--env-file needs BLOB_READ_WRITE_TOKEN and PRIVATE_BLOB_READ_WRITE_TOKEN to reserve on the shared ledger, so nothing is spent."); process.exit(1); }
    const env = ledgerEnv(process.env, KEYS);
    // The add-on's own ledger entry: $20 plus 1-999 micro-dollars, an amount Freshness 001's --reconcile (which matches $30 plus 1-999 micro-dollars) cannot match.
    const ledgerUsd = addonLedgerAmount(path.join(dir, "ADDON-RESERVATION-LOG.jsonl"));
    if (!ledgerAmountIsDistinct(ledgerUsd)) { console.error(`ledger amount $${ledgerUsd} is not distinct from Freshness 001's range; nothing reserved.`); process.exit(1); }
    fs.appendFileSync(path.join(dir, "ADDON-RESERVATION-LOG.jsonl"), JSON.stringify({ at: new Date().toISOString(), decision: "attempt", ledger_usd: ledgerUsd, ceiling_usd: ceiling }) + "\n");
    const r = spawnSync(process.execPath, [path.join(HARNESS, "scripts/budget-preflight.mjs"), "--reserve", ledgerUsd.toFixed(6), "--label", `freshness-001 add-on fov (ceiling $${ceiling})`], { stdio: "inherit", env, cwd: HARNESS });
    if (r.status !== 0) { console.error("shared ledger refused the reservation: nothing spent."); process.exit(1); }
    fs.writeFileSync(ledgerFile, JSON.stringify({ reserved_usd: ceiling, ledger_usd: ledgerUsd, at: new Date().toISOString(), label: "freshness-001 add-on fov" }, null, 1) + "\n"); // written only after the reservation succeeded
    fs.writeFileSync(path.join(dir, "ADDON-RESERVATION.json"), JSON.stringify({ label: "freshness-001 add-on fov", ledger_usd: ledgerUsd, reserved_usd: ceiling, at: new Date().toISOString(), note: "the add-on's own study marker; Freshness 001's STUDY-RESERVATION.json is not read for permission and never written" }, null, 1) + "\n");
  }
  const { rows, spent, call_log } = await execute({ runDir: dir, keys: KEYS, transport: undefined, questions: Q.B, allowEarly: false, ceiling });
  fs.writeFileSync(path.join(dir, "results.json"), JSON.stringify({ generated: new Date().toISOString(), spent_usd: spent, call_log, ...analyseAddon(rows, Q.B.length * FLAG.length * R) }, null, 1));
  console.log(`spent $${spent.toFixed(4)}; results in ${dir}/results.json`); process.exit(0);
}
console.error("choose --plan, --dry-run, --run or --analyse"); process.exit(2);
