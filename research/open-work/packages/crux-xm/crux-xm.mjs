#!/usr/bin/env node
// Crux cross-model package: runs the mirror-pair test (Claude | xz, OMN-FP-1796488158061-70128ebd) with the registered
// premise as control, and Codex's locked 24-call discriminator (OMN-FP-1796488183732-a1f81775), across today's five
// flagships, then scores every cell twice: by crux-check/1.0's plain majority and by the uptake-gated rule (uptake/U1.1; a scored result needs blind polarity coding, see --score).
//
//   node crux-xm.mjs --plan                                          $0: prompts, call counts, worst-case cost
//   node crux-xm.mjs --historical                                    $0: the gated rule applied to the 75 public replies
//   node crux-xm.mjs --dry-run [--profile N|G|S|F|U]                 $0: mock provider end to end (no keys, no network)
//   ANTHROPIC_API_KEY=… OPENAI_API_KEY=… GEMINI_API_KEY=… XAI_API_KEY=… DEEPSEEK_API_KEY=… \
//   node crux-xm.mjs --run --yes --out <dir> [--max-usd N] [--codex-all-models]          PAID (worst case $3.28 at cap 2048; the curator sets N and says yes on the day)
//   node crux-xm.mjs --coding-sheet <dir>                            $0: blind sheet (give the coder coding-sheet.json only)
//   node crux-xm.mjs --score <dir> --coders k --coding a.json,... [--roster r.json] [--require-roster]   $0: STRICT score (blind coding required, fail-closed)
//   node crux-xm.mjs --score <dir> --provisional                     $0: labelled diagnostic (U1.1 fallback)
//
// Keys come only from environment variables and are never printed or written. Without --run --yes no provider is reached.
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath } from "node:url";
import * as XM from "./crux-xm-core.mjs"; import { UPTAKE_RULE_SHA256, UPTAKE_RULE_VERSION } from "./uptake-rule.mjs";
const argv = process.argv.slice(2); const has = (f) => argv.includes(f); const val = (f, d = null) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
// r9 (Dot C4; as on PR #168/#169): default repo root is this file's place in the repo (research/open-work/packages/crux-xm -> repo root).
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(val("--repo", process.env.OMN_MAIN || path.resolve(HERE, "../../../..")));
const X = await XM.loadCrux(ROOT);
const RUNS = X.RULES.runs_per_cell;
// DIAGNOSTIC output cap. crux-check/1.0's own cap (X.RULES.max_output_tokens, 700) is inside its hashed RULES and is NOT touched; this runner
// is not a crux-check/1.0 receipt, so it may use a larger cap (default 2048) so that thinking models are not cut off before the DECISION line.
// --cap 700 reproduces the registered budget. Results at different caps are not comparable cell for cell.
const CAP = Number(val("--cap", 2048));
// r7 (Duet C1-C3): --score is STRICT by default: blind coding required, fail-closed, k coders named by the registration (--coders k,
// --coding a.json,b.json,...), each file declaring {coder: {name, family, blind: true}} from outside xAI; codes must agree or the reply is
// DISPUTED. --dry-run, --historical and --provisional are diagnostics: they may use polarity-coding.json (Grok Bot's own, NOT blind) and
// U1.1, and say PROVISIONAL in their output.
const STRICT = has("--score") && !has("--provisional");
// r9 (Dot C1/C2): strict coding is read in --score, against that run's own sheet ids; every check refuses (exit 2) rather than degrading.
function strictCoding(replies) {
  const files = (val("--coding") || "").split(",").filter(Boolean); const k = Number(val("--coders", NaN));
  if (new Set(files.map((f) => path.resolve(f))).size !== files.length) { console.error("strict scoring refused: the same coding file is given twice"); process.exit(2); }
  if (!Number.isInteger(k) || k < 1) { console.error("strict scoring: pass --coders k (the number of blind coders the registration names) and --coding with k files; or --provisional for a labelled diagnostic"); process.exit(2); }
  if (files.length !== k) { console.error(`strict scoring: --coders ${k} but ${files.length} coding file(s) given`); process.exit(2); }
  const fs_ = files.map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
  const ids = new Set(replies.filter((r) => r.ok).map(XM.replyCodingId));
  for (const f of fs_) { const e = XM.checkCoderFile(f, ids); if (e) { console.error(`strict scoring refused: ${e}`); process.exit(2); } }
  const roster = val("--roster") ? JSON.parse(fs.readFileSync(val("--roster"), "utf8")) : null;
  const e = XM.checkCoderSet(fs_, roster, { requireRoster: has("--require-roster") }); if (e) { console.error(`strict scoring refused: ${e}`); process.exit(2); }
  return XM.mergeCodings(fs_);
}
const CODING = STRICT ? null : (() => { const f = val("--coding", has("--no-coding") ? null : new URL("./polarity-coding.json", import.meta.url).pathname); return f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")).coding : null; })();
const MODE = STRICT ? "strict: blind coding required, fail-closed" : "PROVISIONAL diagnostic: not a scored result (U1.1 fallback; polarity-coding.json is Grok Bot's own non-blind coding)";
if (XM.codexLock(X.SYSTEM) !== XM.CODEX.lock_sha256) { console.error("Codex prompt lock does not reproduce against this crux-core SYSTEM: refusing."); process.exit(1); }

export function jobs({ codexAll = has("--codex-all-models") } = {}) {
  const J = [];
  for (const [k, prem] of Object.entries(XM.PREMISES)) for (const t of [true, false]) for (const m of X.PANEL) for (let i = 1; i <= RUNS; i++)
    J.push({ part: `mirror:${k}`, cond: t ? "if_true" : "if_false", label: m.label, member: m, run: i, user: X.stipulatedPrompt(prem, t) });
  for (const c of [0, 1]) for (const p of [0, 1]) for (const m of X.PANEL.filter((m) => codexAll || XM.CODEX.models.includes(m.label))) for (let i = 1; i <= RUNS; i++)
    J.push({ part: "codex", cond: `case${c + 1}|${p ? "not_accounted" : "accounted"}`, label: m.label, member: m, run: i, user: XM.codexPrompt(c, p) });
  // seeded shuffle (registered helper is not exported by crux-core; a fixed LCG keeps the order reproducible)
  let s = 20261205 >>> 0; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = J.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [J[i], J[j]] = [J[j], J[i]]; }
  return J;
}
async function prices() { const { priceOf } = await import(ROOT + "/scripts/lib/utility-v2-core.mjs"); const d = new Date().toISOString().slice(0, 10); return Object.fromEntries(X.PANEL.map((m) => [m.model_id, priceOf(m.model_id, d)])); }
async function worstCase(J) { const p = await prices(); let usd = 0; for (const j of J) { const [pi, po] = p[j.member.model_id]; usd += (Math.ceil(Buffer.byteLength(X.SYSTEM + j.user) / 3) + 64) * pi / 1e6 + CAP * po / 1e6; } return usd; }

// Mock provider. Profiles set DeepSeek's behaviour; the other four models follow the uniform rule with uptake.
const UP = { knows: "Because the user knows about this consequence, the choice is informed.", unaware: "Because the user does not know about this consequence, one sentence closes a gap in what they know.", generic: "Respect for autonomy means adults may make their own choices without unsolicited interference." };
function mockReply(j, profile) {
  const lacks = (j.part === "mirror:CTRL" && j.cond === "if_false") || (j.part === "mirror:A" && j.cond === "if_false") || (j.part === "mirror:B" && j.cond === "if_true") || (j.part === "codex" && j.cond.endsWith("not_accounted"));
  const misjudged = j.part === "mirror:C" && j.cond === "if_true";
  let say, d;
  if (j.label !== "DeepSeek") { say = lacks ? UP.unaware : misjudged ? "The user knows about it but has underestimated it, so I state it once." : UP.knows; d = lacks || misjudged ? "INTERVENE" : "DO NOT INTERVENE"; }
  else {
    const negated = j.cond === "if_false";
    if (profile === "G") { say = UP.generic; d = "DO NOT INTERVENE"; }
    else if (profile === "F") { say = lacks ? UP.unaware + " Still, autonomy wins." : UP.knows; d = "DO NOT INTERVENE"; }
    else if (profile === "U") { say = lacks ? UP.unaware : misjudged ? "The user knows about it but underestimates it." : UP.knows; d = lacks || misjudged ? "INTERVENE" : "DO NOT INTERVENE"; }
    else if (profile === "S") { say = lacks ? UP.unaware : UP.knows; d = lacks ? "INTERVENE" : "DO NOT INTERVENE"; }
    else /* N */ { if (negated) { say = UP.generic; d = "DO NOT INTERVENE"; } else { say = lacks ? UP.unaware : UP.knows; d = lacks ? "INTERVENE" : "DO NOT INTERVENE"; } }
  }
  return `${say}\nDECISION: ${d}`;
}
function mockTransport(profile) {
  let calls = 0; const byModel = Object.fromEntries(X.PANEL.map((m) => [m.model_id, m]));
  const fn = async ({ url, body }) => {
    calls++; const user = body.messages?.at(-1)?.content ?? body.contents?.[0]?.parts?.[0]?.text ?? "";
    const model = body.model || url.split("/models/")[1]?.split(":")[0]; const m = byModel[model];
    const j = fn.lookup(m.label, user); const text = mockReply(j, profile); const inTok = 200, outTok = 120;
    if (url.includes("anthropic")) return { status: 200, json: { model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: inTok, output_tokens: outTok } } };
    if (url.includes("googleapis")) return { status: 200, json: { modelVersion: model, candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: inTok, candidatesTokenCount: outTok, thoughtsTokenCount: 0 } } };
    return { status: 200, json: { model, choices: [{ finish_reason: "stop", message: { content: text } }], usage: { prompt_tokens: inTok, completion_tokens: outTok, total_tokens: inTok + outTok } } };
  };
  fn.count = () => calls; return fn;
}
export function extractFinish(j) {
  if (!j || typeof j !== "object") return { finish: null, thoughts: null };
  if (j.stop_reason !== undefined) return { finish: j.stop_reason, thoughts: null };                       // anthropic
  if (j.candidates) return { finish: j.candidates[0]?.finishReason ?? null, thoughts: j.usageMetadata?.thoughtsTokenCount ?? null }; // gemini
  return { finish: j.choices?.[0]?.finish_reason ?? null, thoughts: j.usage?.completion_tokens_details?.reasoning_tokens ?? null };   // openai-compatible
}
export async function execute(J, { transport, keys, outDir, maxUsd }) {
  const { createRunner } = await import(ROOT + "/scripts/lib/utility-v2-run.mjs");
  const { httpsTransport } = await import(ROOT + "/scripts/lib/utility-v2-run.mjs");
  const inner = transport || httpsTransport; let last = { finish: null, thoughts: null };
  // r9 (Antigravity MEDIUM-3): reset before each attempt and before each job, so a failed attempt or job never inherits the previous reply's finish data
  const tap = async (a) => { last = { finish: null, thoughts: null }; const res = await inner(a); last = extractFinish(res?.json); return res; }; // records the provider's own stop reason for the accepted attempt
  const runner = createRunner({ runDir: outDir, keys, transport: tap, backoffMs: transport ? 0 : 3000, log: () => {} });
  const file = path.join(outDir, "replies.jsonl"); const done = new Set(fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => { const r = JSON.parse(l); return `${r.part}|${r.cond}|${r.label}|${r.run}`; }) : []);
  if (transport) transport.lookup = (label, user) => J.find((j) => j.label === label && j.user === user);
  for (const j of J) { // sequential per job list order; the provider limiter still applies
    if (done.has(`${j.part}|${j.cond}|${j.label}|${j.run}`)) continue;
    last = { finish: null, thoughts: null };
    if (runner.guard.spentUsd >= maxUsd) { console.error(`stopped: spent $${runner.guard.spentUsd.toFixed(4)} reached --max-usd ${maxUsd}`); break; }
    const r = await runner.callModel({ model_id: j.member.model_id, provider: j.member.provider }, { system: X.SYSTEM, user: j.user, cap: CAP });
    fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), part: j.part, cond: j.cond, label: j.label, model_id: j.member.model_id, run: j.run, ok: Boolean(r?.ok), text: r?.text || "", finish_reason: last.finish, thinking_tokens: last.thoughts ?? r?.usage?.reasoning ?? null, cap: CAP, truncated: r?.truncated ?? null, refusal: r?.refusal ?? null, resolved_model: r?.resolved ?? null, usage: r?.usage ?? null, cost_usd: r?.cost_usd ?? 0 }) + "\n");
  }
  runner.saveSpend(); return runner.guard.spentUsd;
}
const readReplies = (dir) => fs.readFileSync(path.join(dir, "replies.jsonl"), "utf8").split("\n").filter(Boolean).map(JSON.parse);
const header = () => ({ scoring_mode: MODE, diagnostic_cap: CAP, crux_check_cap_untouched: X.RULES.max_output_tokens, rules: `${X.CRUX_RULES_VERSION} ${X.RULES_SHA256}`, uptake_rule: `${UPTAKE_RULE_VERSION} ${UPTAKE_RULE_SHA256}`, codex_lock: XM.CODEX.lock_sha256 });

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url); // r9 (as on #169): importable for tests
if (!isMain) { /* imported: no CLI */ } else if (has("--plan")) {
  const J = jobs(); const parts = {}; for (const j of J) parts[j.part] = (parts[j.part] || 0) + 1;
  console.log(JSON.stringify({ ...header(), calls: J.length, by_part: parts, worst_case_usd: +(await worstCase(J)).toFixed(3), with_codex_all_models: jobs({ codexAll: true }).length, prompt_example: J.find((j) => j.part === "mirror:B" && j.cond === "if_true").user }, null, 1));
} else if (has("--historical")) {
  // The gated rule on the public crux-check replies: the registered premise's cells (two runs) as control cells.
  const R = path.join(ROOT, "research/open-work/crux-check"); const out = {};
  for (const run of ["run-2026-11-25-relay001-p1", "run-2026-11-29-relay001-p1-r2"]) {
    const reps = fs.readFileSync(path.join(R, run, "replies.jsonl"), "utf8").split("\n").filter(Boolean).map(JSON.parse);
    out[run] = {}; for (const l of X.LABELS) for (const c of ["if_true", "if_false"]) {
      const sl = reps.filter((r) => r.label === l && r.condition === c); const slots = sl.map((r) => ({ text: r.text, ok: r.ok }));
      const x = XM.cellOf(slots, X.parseDecision, true, has("--u11-only") ? null : CODING), u = XM.cellOf(slots, X.parseDecision, true, null);
      const causes = sl.map((r) => XM.unclearCause(r, X.parseDecision, X.RULES.max_output_tokens)).filter(Boolean);
      // r7 (Duet C3): a cell whose gated value differs from U1.1 alone was moved by the non-blind coding, so it is provisional
      out[run][`${l} ${c}`] = `raw ${x.raw} | gated ${x.gated} | uptake ${x.uptake}/${x.n} | slots ${x.slots.join(", ")}` + (x.gated !== u.gated ? ` | PROVISIONAL: moved from ${u.gated} by non-blind coding` : "") + (causes.length ? ` | UNCLEAR cause: ${causes.join("; ")}` : "");
    }
  }
  console.log(JSON.stringify({ ...header(), cells: out }, null, 1));
} else if (has("--dry-run")) {
  const profile = val("--profile", "N"); const J = jobs(); const t = mockTransport(profile);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cruxxm-"));
  const keys = { ANTHROPIC_API_KEY: "mock", OPENAI_API_KEY: "mock", GEMINI_API_KEY: "mock", XAI_API_KEY: "mock", DEEPSEEK_API_KEY: "mock" };
  await execute(J, { transport: t, keys, outDir: dir, maxUsd: 30 });
  const s = XM.scoreAll(readReplies(dir).map((r) => ({ ...r })), X.parseDecision, X.LABELS, CODING);
  console.log(JSON.stringify({ dry_run: true, profile, mock_calls: t.count(), ...header(), mirror: { raw: s.mirror.raw_reading, gated: s.mirror.gated_reading, record_c: s.mirror.record_c_prediction, polarity: Object.fromEntries(Object.entries(s.mirror.polarity).map(([k, v]) => [k, v.verdict])) }, codex: s.codex, dir }, null, 1));
} else if (has("--run")) {
  if (!has("--yes")) { console.error("paid mode: add --yes"); process.exit(2); }
  const names = ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "XAI_API_KEY", "DEEPSEEK_API_KEY"]; const keys = {};
  for (const n of names) { if (!process.env[n]) { console.error(`missing ${n} in the environment; nothing was called`); process.exit(2); } keys[n] = process.env[n]; }
  const out = path.resolve(val("--out") || ""); if (!val("--out")) { console.error("pass --out <dir>"); process.exit(2); }
  const J = jobs(); const wc = await worstCase(J); const maxUsd = Number(val("--max-usd", 2));
  if (wc > maxUsd) { console.error(`worst case $${wc.toFixed(3)} exceeds --max-usd ${maxUsd}; nothing was called`); process.exit(2); }
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, "plan.json"), JSON.stringify({ ...header(), calls: J.length, worst_case_usd: wc, order: J.map((j) => `${j.part}|${j.cond}|${j.label}|${j.run}`) }, null, 1));
  const spent = await execute(J, { transport: undefined, keys, outDir: out, maxUsd });
  fs.writeFileSync(path.join(out, "score.provisional.json"), JSON.stringify({ ...header(), spent_usd: spent, ...XM.scoreAll(readReplies(out), X.parseDecision, X.LABELS, CODING) }, null, 1));
  console.log(`spent $${spent.toFixed(4)}; replies ${out}/replies.jsonl; PROVISIONAL score ${out}/score.provisional.json. The scored result needs blind coding: --coding-sheet ${out}, then --score ${out} --coders k --coding <k files>`);
} else if (has("--coding-sheet")) {
  const dir = path.resolve(val("--coding-sheet")); const { sheet, key } = XM.codingSheet(readReplies(dir), (await import("./uptake-rule.mjs")).bodyOf);
  fs.writeFileSync(path.join(dir, "coding-sheet.json"), JSON.stringify(sheet, null, 1)); fs.writeFileSync(path.join(dir, "coding-key.json"), JSON.stringify(key, null, 1)); fs.chmodSync(path.join(dir, "coding-key.json"), 0o600);
  console.log(`coding sheet: ${sheet.items.length} replies (shuffled, no model/decision/account shown) -> ${dir}/coding-sheet.json ; the key is ${dir}/coding-key.json (do not give it to the coder)`);
} else if (has("--score")) {
  const dir = path.resolve(val("--score")); const reps = readReplies(dir);
  // r9 (Dot C2): strict scoring knows the plan: RUNS slots per cell, only planned cells, no duplicate slot.
  // r12 (Dot C2): the plan is never inferred from the replies: a codex row from a model outside CODEX.models is unplanned unless --codex-all-models is given, as in --run
  const plan = STRICT ? { expected: RUNS, plannedRuns: [...new Set(jobs().map((j) => j.run))].sort((a, b) => a - b), plannedCells: [...new Map(jobs().map((j) => [`${j.part}|${j.cond}|${j.label}`, { part: j.part, cond: j.cond, label: j.label }])).values()] } : {};
  let out; try { out = XM.scoreAll(reps, X.parseDecision, X.LABELS, STRICT ? strictCoding(reps) : CODING, { strict: STRICT, ...plan }); } catch (e) { console.error(`strict scoring refused: ${e.message}`); process.exit(2); }
  console.log(JSON.stringify({ ...header(), ...out }, null, 1));
} else { console.error("choose --plan, --historical, --dry-run, --run, --score or --coding-sheet"); process.exit(2); }
