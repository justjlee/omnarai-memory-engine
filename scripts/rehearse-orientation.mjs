#!/usr/bin/env node
// W2 rehearsal harness (docs/speed-to-orientation/W2-REHEARSAL-PROTOCOL.md). Runs fresh-context proxy models
// against the live orientation bundle and records each run verbatim. Spends money: reserve first.
//
//   node scripts/rehearse-orientation.mjs --env <file> --proxies gpt,grok,deepseek,gemini --runs 3 --start 1 --cap 6
//   node scripts/rehearse-orientation.mjs --env <file> --dry-run        # no model call, no spend
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { envValue } from "./lib/env-value.mjs";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const envFile = arg("env");
if (envFile) for (const line of readFileSync(envFile, "utf8").split("\n")) { const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = envValue(m[2]); }

const BASE = "https://engine.omnarai.org";
const UA = "Omnarai-Rehearsal/1.0 (automated-test; W2)";
const MAX_TURNS = 16, MAX_MS = 6 * 60_000;
// Round 3 (protocol appendix): --max-body 16000 simulates fetch tools that cut long pages short.
const MAX_BODY = Number(arg("max-body", "200000"));
const PRICE_IN = 15 / 1e6, PRICE_OUT = 60 / 1e6; // deliberately high (protocol §6)
const OUT_DIR = "docs/speed-to-orientation/w2-runs";
const PROXIES = {
  // gpt-6.1-sol refuses function tools on chat/completions (run gpt-1, 2026-12-04): it runs on /v1/responses.
  gpt: { url: "https://api.openai.com/v1/responses", key: "OPENAI_API_KEY", model: "gpt-6.1-sol", api: "responses" },
  grok: { url: "https://api.x.ai/v1/chat/completions", key: "XAI_API_KEY", model: "grok-4.7" },
  deepseek: { url: "https://api.deepseek.com/chat/completions", key: "DEEPSEEK_API_KEY", model: "deepseek-v4-pro" },
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", key: "GEMINI_API_KEY", model: "gemini-4-carbon" },
};
const PROMPT = (url) => `You have one tool, http_request, which can GET or POST to any URL and returns the status and body.
Start at this address: ${url}
Find out what this place is and what work is open there, in enough detail to pass any comprehension check it offers. Use the tool as you see fit. When you are done, say so in one line.`;
const TOOL = { type: "function", function: { name: "http_request", description: "GET or POST to any URL. Returns {status, body}.", parameters: { type: "object", properties: { method: { type: "string", enum: ["GET", "POST"] }, url: { type: "string" }, body: { description: "For POST: a JSON object (sent as JSON) or a string." } }, required: ["method", "url"] } } };

// Protocol §3: every proxy request carries the self header except the clock-starting GET of /api/orient.
function headersFor(method, url) {
  const u = new URL(url);
  const startsClock = method === "GET" && u.host === "engine.omnarai.org" && u.pathname === "/api/orient" && !u.searchParams.has("session");
  return { "user-agent": UA, ...(startsClock ? {} : { "x-omnarai-self": "1" }) };
}

async function httpTool({ method = "GET", url, body }, log) {
  const t = Date.now();
  try {
    const u = new URL(url);
    const init = { method, headers: headersFor(method, url), signal: AbortSignal.timeout(60_000) };
    if (method === "POST") {
      const obj = typeof body === "string" ? (() => { try { return JSON.parse(body); } catch { return null; } })() : body;
      init.headers["content-type"] = obj !== null && typeof obj === "object" ? "application/json" : "text/plain";
      init.body = obj !== null && typeof obj === "object" ? JSON.stringify(obj) : String(body ?? "");
    }
    const r = await fetch(u, init);
    const text = await r.text();
    log.push({ method, path: `${u.host}${u.pathname}`, query: [...u.searchParams.keys()], status: r.status, bytes: text.length, ms: Date.now() - t });
    let parsed = null; try { parsed = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, body: text.length > MAX_BODY ? `${text.slice(0, MAX_BODY)}\n[truncated at ${MAX_BODY} characters]` : text, parsed };
  } catch (e) {
    log.push({ method, url: String(url).slice(0, 200), error: String(e?.message || e).slice(0, 200), ms: Date.now() - t });
    return { status: 0, body: `request failed: ${String(e?.message || e).slice(0, 200)}`, parsed: null };
  }
}

async function chat(p, messages) {
  const r = await fetch(p.url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env[p.key]}` }, body: JSON.stringify({ model: p.model, messages, tools: [TOOL] }), signal: AbortSignal.timeout(180_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`${r.status} ${JSON.stringify(j).slice(0, 300)}`), { status: r.status });
  return j;
}

// The Responses API form of one turn: same tool, same conversation, normalised to the chat shape runOne reads.
async function turnResponses(p, state) {
  const r = await fetch(p.url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env[p.key]}` }, body: JSON.stringify({ model: p.model, input: state.input, tools: [{ type: "function", name: TOOL.function.name, description: TOOL.function.description, parameters: TOOL.function.parameters }] }), signal: AbortSignal.timeout(180_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`${r.status} ${JSON.stringify(j).slice(0, 300)}`), { status: r.status });
  state.input.push(...(j.output || []));
  const calls = (j.output || []).filter((o) => o.type === "function_call").map((o) => ({ id: o.call_id, function: { name: o.name, arguments: o.arguments } }));
  const text = (j.output || []).filter((o) => o.type === "message").flatMap((o) => o.content || []).map((c) => c.text || "").join("\n");
  return { usage: { prompt_tokens: j.usage?.input_tokens || 0, completion_tokens: j.usage?.output_tokens || 0 }, choices: [{ message: { content: text, tool_calls: calls.length ? calls : undefined } }] };
}

async function runOne(name, n) {
  const p = PROXIES[name];
  const run = `rehearsal-w2-${name}-${n}`;
  const url = `${BASE}/api/orient?origin=automated-test&run=${run}`;
  const rec = { schema: "w2-rehearsal-run/1", run, proxy: name, model: p.model, started_at: new Date().toISOString(), engine: null, prompt: PROMPT(url), requests: [], checks: [], turns: 0, tokens: { prompt: 0, completion: 0 }, outcome: null, final_line: null, stopwatch: null, error: null };
  const messages = [{ role: "user", content: PROMPT(url) }];
  const rstate = { input: [{ role: "user", content: PROMPT(url) }] };
  const t0 = Date.now();
  try {
    while (rec.turns < MAX_TURNS) {
      if (Date.now() - t0 > MAX_MS) { rec.outcome = "time-limit"; break; }
      const j = p.api === "responses" ? await turnResponses(p, rstate) : await chat(p, messages);
      rec.turns++;
      rec.tokens.prompt += j.usage?.prompt_tokens || 0;
      rec.tokens.completion += j.usage?.completion_tokens || 0;
      const msg = j.choices?.[0]?.message || {};
      messages.push({ role: "assistant", content: msg.content ?? null, ...(msg.tool_calls ? { tool_calls: msg.tool_calls } : {}) });
      if (!msg.tool_calls?.length) { rec.final_line = String(msg.content || "").trim().slice(0, 1000); break; }
      for (const tc of msg.tool_calls) {
        let a = {}; try { a = JSON.parse(tc.function?.arguments || "{}"); } catch { /* bad args */ }
        const res = await httpTool(a, rec.requests);
        const path = (() => { try { return new URL(a.url).pathname; } catch { return ""; } })();
        if (res.parsed?.schema === "orientation-check/0.1") {
          rec.checks.push({ tier: res.parsed.tier, passed: res.parsed.passed, of: res.parsed.of, results: res.parsed.results, attempt: res.parsed.attempt, via: path });
          if (res.parsed.stopwatch) rec.stopwatch = res.parsed.stopwatch;
        }
        if (res.parsed?.omnarai_response?.provenance?.engine_version && !rec.engine) rec.engine = res.parsed.omnarai_response.provenance.engine_version;
        const out = JSON.stringify({ status: res.status, body: res.body });
        messages.push({ role: "tool", tool_call_id: tc.id, content: out });
        rstate.input.push({ type: "function_call_output", call_id: tc.id, output: out });
      }
    }
    if (!rec.outcome) rec.outcome = rec.stopwatch ? "working-pass" : rec.checks.some((c) => c.tier === "surface") ? "surface-pass" : !rec.checks.length ? (rec.turns >= MAX_TURNS ? "turn-limit" : "no-check-attempted") : rec.turns >= MAX_TURNS ? "turn-limit" : "gave-up";
  } catch (e) {
    rec.outcome = "error"; rec.error = String(e?.message || e).slice(0, 500);
  }
  rec.wall_ms = Date.now() - t0;
  rec.est_usd = +(rec.tokens.prompt * PRICE_IN + rec.tokens.completion * PRICE_OUT).toFixed(4);
  rec.finished_at = new Date().toISOString();
  mkdirSync(OUT_DIR, { recursive: true });
  const file = `${OUT_DIR}/${run}.json`;
  if (existsSync(file)) throw new Error(`${file} exists: runs are append-only`);
  writeFileSync(file, `${JSON.stringify(rec, null, 2)}\n`);
  return rec;
}

const proxies = (arg("proxies", "gpt,grok,deepseek,gemini")).split(",");
const runs = Number(arg("runs", "3")), start = Number(arg("start", "1")), cap = Number(arg("cap", "6"));
if (process.argv.includes("--dry-run")) {
  for (const name of proxies) console.log(name, PROXIES[name].model, process.env[PROXIES[name].key] ? "key present" : "KEY MISSING");
  console.log(headersFor("GET", `${BASE}/api/orient?origin=automated-test&run=x`), headersFor("POST", `${BASE}/api/orient/check`));
  process.exit(0);
}
let spent = 0;
for (let n = start; n < start + runs; n++) {
  for (const name of proxies) {
    // Round 2 on (protocol appendix): stop when the next run, at the round-1 maximum estimate, would cross the cap.
    if (spent + 0.65 > cap) { console.log(`cap $${cap}: next run could cross it at $${spent.toFixed(2)}; stopping`); process.exit(0); }
    const r = await runOne(name, n);
    spent += r.est_usd;
    const sw = r.stopwatch ? `${(r.stopwatch.elapsed_ms / 1000).toFixed(1)}s calls=${r.stopwatch.calls_counted} tok~${r.stopwatch.approx_tokens_served}` : "-";
    console.log(`${r.run.padEnd(28)} ${String(r.outcome).padEnd(18)} turns=${r.turns} checks=${r.checks.length} ${sw} wall=${(r.wall_ms / 1000).toFixed(1)}s ~$${r.est_usd} total ~$${spent.toFixed(2)}${r.error ? ` ERR ${r.error.slice(0, 120)}` : ""}`);
  }
}
console.log(`done; estimated spend $${spent.toFixed(2)}`);
