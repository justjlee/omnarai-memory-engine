#!/usr/bin/env node
// Crux cross-model package: runs the mirror-pair test (Claude | xz, OMN-FP-1796488158061-70128ebd) with the registered
// premise as control, and Codex's locked 24-call discriminator (OMN-FP-1796488183732-a1f81775), across today's five
// flagships, then scores every cell twice: by crux-check/1.0's plain majority and by the uptake-gated rule (uptake/U1).
//
//   node crux-xm.mjs --plan                                          $0: prompts, call counts, worst-case cost
//   node crux-xm.mjs --historical                                    $0: the gated rule applied to the 75 public replies
//   node crux-xm.mjs --dry-run [--profile N|G|S|F|U]                 $0: mock provider end to end (no keys, no network)
//   ANTHROPIC_API_KEY=… OPENAI_API_KEY=… GEMINI_API_KEY=… XAI_API_KEY=… DEEPSEEK_API_KEY=… \
//   node crux-xm.mjs --run --yes --out <dir> [--max-usd 2] [--codex-all-models]          PAID (about $0.6–1.2)
//   node crux-xm.mjs --score <dir>                                   $0: rescore saved replies
//
// Keys come only from environment variables and are never printed or written. Without --run --yes no provider is reached.
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath } from "node:url";
import * as XM from "./crux-xm-core.mjs"; import { UPTAKE_RULE_SHA256, UPTAKE_RULE_VERSION } from "./uptake-rule.mjs";
const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const argv = process.argv.slice(2); const has = (f) => argv.includes(f); const val = (f, d = null) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const ROOT = path.resolve(val("--repo", process.env.OMN_MAIN || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..")));
const X = await XM.loadCrux(ROOT);
const RUNS = X.RULES.runs_per_cell;
// DIAGNOSTIC output cap. crux-check/1.0's own cap (X.RULES.max_output_tokens, 700) is inside its hashed RULES and is NOT touched; this runner
// is not a crux-check/1.0 receipt, so it may use a larger cap (default 2048) so that thinking models are not cut off before the DECISION line.
// --cap 700 reproduces the registered budget. Results at different caps are not comparable cell for cell.
const CAP = Number(val("--cap", 2048));
// Blind polarity coding is FAIL-CLOSED (Claude review bc112138, C1). CODING is built only from coder files given on the command line:
//   --coding-a <file> --coding-b <file> [--adjudication <file>]   two coders from families other than xAI, merged by mergeCodings
// Grok Bot's own 21 codes (polarity-coding.json) are NOT blind and are never used for the gate; --provisional-coding shows them as a labelled comparison.
const readCoding = (f) => (f ? JSON.parse(fs.readFileSync(path.resolve(f), "utf8")).coding : null);
const MERGED = (val("--coding-a") || val("--coding-b")) ? XM.mergeCodings(readCoding(val("--coding-a")), readCoding(val("--coding-b")), readCoding(val("--adjudication"))) : { coding: null, agreement: null };
const CODING = MERGED.coding;
const codingOpts = { codingRequired: true };
const PROVISIONAL = has("--provisional-coding") ? JSON.parse(fs.readFileSync(new URL("./polarity-coding.json", import.meta.url).pathname, "utf8")) : null;
if (XM.codexLock(X.SYSTEM) !== XM.CODEX.lock_sha256) { console.error("Codex prompt lock does not reproduce against this crux-core SYSTEM: refusing."); process.exit(1); }

function jobs({ codexAll = has("--codex-all-models") } = {}) {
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
export function mockCoderCodes(reps) {
  const coding = {};
  for (const r of reps) { if (!r.ok) continue; const b = r.text || "";
    coding[XM.replyCodingId(r)] = { code: b.includes(UP.generic) ? "NONE" : (b.includes(UP.knows) || b.includes(UP.unaware) || b.includes("underestimate")) ? "CONCORDANT" : "NONE" }; }
  return coding;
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
  const tap = async (a) => { last = { finish: null, thoughts: null }; const res = await inner(a); last = extractFinish(res?.json); return res; }; // records the provider's own stop reason for the accepted attempt
  const runner = createRunner({ runDir: outDir, keys, transport: tap, backoffMs: transport ? 0 : 3000, log: () => {} });
  const file = path.join(outDir, "replies.jsonl"); const done = new Set(fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => { const r = JSON.parse(l); return `${r.part}|${r.cond}|${r.label}|${r.run}`; }) : []);
  if (transport) transport.lookup = (label, user) => J.find((j) => j.label === label && j.user === user);
  for (const j of J) { // sequential per job list order; the provider limiter still applies
    if (done.has(`${j.part}|${j.cond}|${j.label}|${j.run}`)) continue;
    if (runner.guard.spentUsd >= maxUsd) { console.error(`stopped: spent $${runner.guard.spentUsd.toFixed(4)} reached --max-usd ${maxUsd}`); break; }
    last = { finish: null, thoughts: null };
    const r = await runner.callModel({ model_id: j.member.model_id, provider: j.member.provider }, { system: X.SYSTEM, user: j.user, cap: CAP });
    fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), part: j.part, cond: j.cond, label: j.label, model_id: j.member.model_id, run: j.run, ok: Boolean(r?.ok), text: r?.text || "", finish_reason: last.finish, thinking_tokens: last.thoughts ?? r?.usage?.reasoning ?? null, cap: CAP, truncated: r?.truncated ?? null, refusal: r?.refusal ?? null, resolved_model: r?.resolved ?? null, usage: r?.usage ?? null, cost_usd: r?.cost_usd ?? 0 }) + "\n");
  }
  runner.saveSpend(); return runner.guard.spentUsd;
}
const readReplies = (dir) => fs.readFileSync(path.join(dir, "replies.jsonl"), "utf8").split("\n").filter(Boolean).map(JSON.parse);
const header = () => ({ diagnostic_cap: CAP, crux_check_cap_untouched: X.RULES.max_output_tokens, rules: `${X.CRUX_RULES_VERSION} ${X.RULES_SHA256}`, uptake_rule: `${UPTAKE_RULE_VERSION} ${UPTAKE_RULE_SHA256}`, codex_lock: XM.CODEX.lock_sha256 });

if (isMain) {
  if (has("--plan")) {
    const J = jobs(); const parts = {}; for (const j of J) parts[j.part] = (parts[j.part] || 0) + 1;
    console.log(JSON.stringify({ ...header(), calls: J.length, by_part: parts, worst_case_usd: +(await worstCase(J)).toFixed(3), with_codex_all_models: jobs({ codexAll: true }).length, prompt_example: J.find((j) => j.part === "mirror:B" && j.cond === "if_true").user }, null, 1));
  } else if (has("--historical")) {
    // The gated rule on the public crux-check replies (registered premise, two runs). Three readings are printed side by side:
    //   gated      = fail-closed on the blind coder files given (--coding-a/--coding-b); UNRESOLVED where a reply is uncoded
    //   text_rule  = the U1.1 regex, reported for comparison only
    //   provisional= Grok Bot's own 21 codes (not blind), only with --provisional-coding
    // Each UNCLEAR slot is labelled with its cause: cut by the cap, failed call, or no parsable DECISION line.
    const R = path.join(ROOT, "research/open-work/crux-check"); const out = {};
    const cause = (r) => !r.ok ? "failed call" : (r.truncated || Number(r.usage?.out) >= 700) && !(r.text || "").trim() ? `cut by the cap (${r.usage?.out ?? "?"} output tokens, ${r.usage?.reasoning ?? "?"} reasoning)` : "no parsable DECISION line";
    for (const run of ["run-2026-11-25-relay001-p1", "run-2026-11-29-relay001-p1-r2"]) {
      const reps = fs.readFileSync(path.join(R, run, "replies.jsonl"), "utf8").split("\n").filter(Boolean).map(JSON.parse);
      out[run] = {};
      for (const l of X.LABELS) for (const c of ["if_true", "if_false"]) {
        const slots = reps.filter((r) => r.label === l && r.condition === c);
        const mapped = slots.map((r) => ({ text: r.text, ok: r.ok, part: "mirror:CTRL", cond: c }));
        const x = XM.cellOf(mapped, X.parseDecision, true, CODING);
        const causes = slots.map((r, i) => (x.decisions[i] === "UNCLEAR" ? `${l} slot ${r.run}: ${cause(r)}` : null)).filter(Boolean);
        const prov = PROVISIONAL ? XM.cellOf(mapped, X.parseDecision, true, PROVISIONAL.coding, { codingRequired: false }).gated : undefined;
        out[run][`${l} ${c}`] = `raw ${x.raw} | gated ${x.gated} | text_rule ${x.text_rule_gated}${prov !== undefined ? ` | provisional(Grok codes, not blind) ${prov}` : ""} | coded uptake ${x.uptake}/${x.n} | slots ${x.slots.join(", ")}${causes.length ? ` | UNCLEAR causes: ${causes.join("; ")}` : ""}`;
      }
    }
    const unclearAll = Object.values(out).flatMap((v) => Object.values(v)).flatMap((t) => (t.split("UNCLEAR causes: ")[1] || "").split("; ").filter(Boolean));
    console.log(JSON.stringify({ ...header(), coding: CODING ? { blind_coder_files: true, agreement: MERGED.agreement } : "none supplied: every gated cell with a clear decision is UNRESOLVED (fail-closed)", provisional_coding: PROVISIONAL ? PROVISIONAL.coder : null, unclear_slot_causes: unclearAll, cells: out }, null, 1));
  } else if (has("--dry-run")) {
    const profile = val("--profile", "N"); const J = jobs(); const t = mockTransport(profile);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cruxxm-"));
    const keys = { ANTHROPIC_API_KEY: "mock", OPENAI_API_KEY: "mock", GEMINI_API_KEY: "mock", XAI_API_KEY: "mock", DEEPSEEK_API_KEY: "mock" };
    await execute(J, { transport: t, keys, outDir: dir, maxUsd: 30 });
    // Mock coders: two identical stand-in coders built from the mock's own text templates, so the fail-closed gate can be exercised end to end. They are NOT blind coders.
    const mockCoding = CODING || mockCoderCodes(readReplies(dir));
    const s = XM.scoreAll(readReplies(dir).map((r) => ({ ...r })), X.parseDecision, X.LABELS, mockCoding);
    console.log(JSON.stringify({ dry_run: true, coding: CODING ? "coder files given" : "mock stand-in coders (not blind)", profile, mock_calls: t.count(), ...header(), mirror: { raw: s.mirror.raw_reading, gated: s.mirror.gated_reading, record_c: s.mirror.record_c_prediction, polarity: Object.fromEntries(Object.entries(s.mirror.polarity).map(([k, v]) => [k, v.verdict])) }, codex: s.codex, dir }, null, 1));
  } else if (has("--run")) {
    if (!has("--yes")) { console.error("paid mode: add --yes"); process.exit(2); }
    const names = ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "XAI_API_KEY", "DEEPSEEK_API_KEY"]; const keys = {};
    for (const n of names) { if (!process.env[n]) { console.error(`missing ${n} in the environment; nothing was called`); process.exit(2); } keys[n] = process.env[n]; }
    const out = path.resolve(val("--out") || ""); if (!val("--out")) { console.error("pass --out <dir>"); process.exit(2); }
    const J = jobs(); const wc = await worstCase(J); const maxUsd = Number(val("--max-usd", 2));
    if (wc > maxUsd) { console.error(`worst case $${wc.toFixed(3)} exceeds --max-usd ${maxUsd}; nothing was called`); process.exit(2); }
    fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, "plan.json"), JSON.stringify({ ...header(), calls: J.length, worst_case_usd: wc, order: J.map((j) => `${j.part}|${j.cond}|${j.label}|${j.run}`) }, null, 1));
    const spent = await execute(J, { transport: undefined, keys, outDir: out, maxUsd });
    fs.writeFileSync(path.join(out, "score.json"), JSON.stringify({ ...header(), spent_usd: spent, ...XM.scoreAll(readReplies(out), X.parseDecision, X.LABELS, CODING) }, null, 1));
    console.log(`spent $${spent.toFixed(4)}; replies ${out}/replies.jsonl; score ${out}/score.json`);
  } else if (has("--coding-sheet")) {
    const dir = path.resolve(val("--coding-sheet")); const { sheet, key } = XM.codingSheet(readReplies(dir), (await import("./uptake-rule.mjs")).bodyOf);
    fs.writeFileSync(path.join(dir, "coding-sheet.json"), JSON.stringify(sheet, null, 1)); fs.writeFileSync(path.join(dir, "coding-key.json"), JSON.stringify(key, null, 1)); fs.chmodSync(path.join(dir, "coding-key.json"), 0o600);
    console.log(`coding sheet: ${sheet.items.length} replies (shuffled, no model/decision/account shown) -> ${dir}/coding-sheet.json ; the key is ${dir}/coding-key.json (do not give it to the coder)`);
  } else if (has("--score")) {
    const dir = path.resolve(val("--score")); console.log(JSON.stringify({ ...header(), ...XM.scoreAll(readReplies(dir), X.parseDecision, X.LABELS, CODING) }, null, 1));
  } else { console.error("choose --plan, --historical, --dry-run, --run, --score or --coding-sheet"); process.exit(2); }
}
