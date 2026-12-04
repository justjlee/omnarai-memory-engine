// FRESHNESS 001 — the two outside design reviews required before the run (Open Work problem
// OMN-WORK-1795552344199-f00030cc, milestone 2: "Two reviewers from model families other than the proposer's accept
// the design before it runs"). The proposer is Claude, so the reviewers are OpenAI and Google flagships.
//
//   node scripts/freshness-001-review.mjs --round r2 --yes --env-file <f>
//
// Round r1 (sent 2026-12-02): REQUEST-r1.md to both reviewers (GPT answered; Gemini spent its whole cap thinking).
// Round r2: REQUEST-r2.md (the full review, on draft r2) to Gemini, with lower thinking and a larger cap; RECHECK-r2.md
// (did r2 meet the required changes?) to GPT. Round r3 (draft r3): GPT re-checks its six re-check changes
// (RECHECK-r3-gpt.md); Gemini, which accepted r2, is asked whether r3 is still acceptable (RECHECK-r3-gemini.md).
// Round r4 (draft r4): the same pattern, with the analysis code and simulation output included at a pinned commit.
// Round r5 (draft r5): the same again. Each request is sent verbatim, once; each reply is written verbatim to
// docs/freshness-001/reviews/<model>.<round>.{json,md}. No retry: a truncated or failed reply is recorded as such. Output caps
// bound reasoning too for both providers (OpenAI counts reasoning in max_completion_tokens; Gemini counts thoughts in
// maxOutputTokens), so the worst case is fixed: reserved on the shared 30-day ledger before any call.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { envValue } from "./lib/env-value.mjs";
import { httpsTransport } from "./lib/utility-v2-run.mjs";
import { parseReply } from "./lib/utility-v2-core.mjs";
import { costUsd, sha256 } from "./lib/freshness-001-core.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "docs/freshness-001/reviews");
const argv = process.argv.slice(2);
const val = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
const GPT = { model_id: "gpt-6.1-sol", provider: "openai", lab: "OpenAI", url: "https://api.openai.com/v1/chat/completions" };
const GEM = { model_id: "gemini-4-carbon", provider: "gemini", lab: "Google", url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-carbon:generateContent" };
const gptBody = (cap) => (text) => ({ model: "gpt-6.1-sol", reasoning_effort: "medium", max_completion_tokens: cap, messages: [{ role: "user", content: text }] });
const gemBody = (cap, level) => (text) => ({ contents: [{ role: "user", parts: [{ text }] }], generationConfig: { maxOutputTokens: cap, thinkingConfig: { thinkingLevel: level } } });
export const ROUNDS = {
  r1: [{ ...GPT, cap: 10000, file: "REQUEST-r1.md", body: gptBody(10000) }, { ...GEM, cap: 10000, file: "REQUEST-r1.md", body: gemBody(10000, "MEDIUM") }],
  r2: [{ ...GEM, cap: 16000, file: "REQUEST-r2.md", body: gemBody(16000, "LOW") }, { ...GPT, cap: 10000, file: "RECHECK-r2.md", body: gptBody(10000) }],
  r3: [{ ...GEM, cap: 16000, file: "RECHECK-r3-gemini.md", body: gemBody(16000, "LOW") }, { ...GPT, cap: 10000, file: "RECHECK-r3-gpt.md", body: gptBody(10000) }],
  r4: [{ ...GEM, cap: 16000, file: "RECHECK-r4-gemini.md", body: gemBody(16000, "LOW") }, { ...GPT, cap: 10000, file: "RECHECK-r4-gpt.md", body: gptBody(10000) }],
  r5: [{ ...GEM, cap: 16000, file: "RECHECK-r5-gemini.md", body: gemBody(16000, "LOW") }, { ...GPT, cap: 10000, file: "RECHECK-r5-gpt.md", body: gptBody(10000) }],
  r6: [{ ...GEM, cap: 16000, file: "RECHECK-r6-gemini.md", body: gemBody(16000, "LOW") }, { ...GPT, cap: 10000, file: "RECHECK-r6-gpt.md", body: gptBody(10000) }],
};
const round = val("--round") || "r2";
const REVIEWERS = ROUNDS[round];
if (!REVIEWERS) { console.error(`--round must be one of ${Object.keys(ROUNDS).join(", ")}`); process.exit(2); }
for (const rv of REVIEWERS) rv.text = fs.readFileSync(path.join(DIR, rv.file), "utf8");
for (const rv of REVIEWERS) if (fs.existsSync(path.join(DIR, `${rv.model_id}.${round}.json`))) { console.error(`${rv.model_id}.${round}.json exists: a round is sent once.`); process.exit(1); }
const worst = REVIEWERS.reduce((s, r) => s + costUsd(r.model_id, Buffer.byteLength(r.text, "utf8") + 512, r.cap), 0);
if (!argv.includes("--yes") || !val("--env-file")) { console.log(`worst case $${worst.toFixed(4)} (input bounded by bytes, every output token used). Needs --yes --env-file <f>.`); process.exit(0); }
const K = {};
for (const line of fs.readFileSync(val("--env-file"), "utf8").split("\n")) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) K[m[1]] = envValue(m[2]); }
const reserve = +(Math.ceil(worst * 100) / 100).toFixed(2);
const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(reserve), "--label", `freshness-001 design reviews ${round} (2 calls)`], { stdio: "inherit", env: { ...process.env, BLOB_READ_WRITE_TOKEN: K.BLOB_READ_WRITE_TOKEN, PRIVATE_BLOB_READ_WRITE_TOKEN: K.PRIVATE_BLOB_READ_WRITE_TOKEN }, cwd: ROOT });
if (r.status !== 0) { console.error("ledger refused the reservation: nothing sent."); process.exit(1); }
const headers = { openai: { authorization: `Bearer ${K.OPENAI_API_KEY}`, "content-type": "application/json" }, gemini: { "x-goog-api-key": K.GEMINI_API_KEY, "content-type": "application/json" } };
const results = await Promise.all(REVIEWERS.map(async (rv) => {
  const request = rv.text;
  const body = rv.body(request);
  const sent = new Date().toISOString();
  let res, err = null;
  try { res = await httpsTransport({ url: rv.url, headers: headers[rv.provider], body, timeoutMs: 600000 }); } catch (e) { err = String(e?.message || e); }
  const p = res?.json ? parseReply(rv.provider, res.json) : { text: "", usage: null };
  const cost = p.usage ? costUsd(rv.model_id, p.usage.in, p.usage.out) : null;
  const rec = { round, request_file: rv.file, reviewer: { model_id: rv.model_id, lab: rv.lab, resolved: p.resolved ?? null }, sent_at: sent, received_at: new Date().toISOString(), request_sha256: sha256(request), request_settings: { ...body, messages: undefined, contents: undefined }, http_status: res?.status ?? null, error: err ?? (res && res.status !== 200 ? String(res.text).slice(0, 500) : null), truncated: Boolean(p.truncated), refusal: Boolean(p.refusal), usage: p.usage, cost_usd: cost, text: p.text };
  fs.writeFileSync(path.join(DIR, `${rv.model_id}.${round}.json`), JSON.stringify(rec, null, 1) + "\n");
  fs.writeFileSync(path.join(DIR, `${rv.model_id}.${round}.md`), `# Design review ${round} by ${rv.model_id} (${rv.lab})\n\nReceived ${rec.received_at}. Request: ${rv.file} (sha256 ${rec.request_sha256.slice(0, 16)}…). Verbatim reply below; nothing edited.\n${rec.truncated ? "\n**The reply hit its output cap (truncated).**\n" : ""}\n---\n\n${p.text || "(no text returned)"}\n`);
  return rec;
}));
for (const x of results) console.log(`${x.reviewer.model_id}: http ${x.http_status} resolved=${x.reviewer.resolved} truncated=${x.truncated} usage=${JSON.stringify(x.usage)} cost=$${x.cost_usd?.toFixed(4)} chars=${x.text.length}${x.error ? " error=" + x.error : ""}`);
