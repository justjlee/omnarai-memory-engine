#!/usr/bin/env node
// Problem 6, milestone 3: four run-day fault cases against the runner at #242 (85ac174). $0: fake network, TEST-ONLY set,
// a stub reservation; no key, no provider, no ledger. Claude chat (Anthropic, Claude Opus 5.5), round 21 item 9A.
// Each case prints what the runner does today. They are written as checks of the CURRENT behaviour, so each prints
// "as found"; a fix to the runner should turn the named line into "fixed" (and the case can then become a test).
//
//   node research/open-work/correction-relay/live/run-day-faults.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const L = await import(path.join(ROOT, "scripts/correction-relay-live.mjs"));
const G = await import(path.join(ROOT, "scripts/crux-gate-live.mjs"));
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `p6rd-${n}-`));
const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : null);

// P6-RD-1: the process dies after 10 calls (SIGKILL from inside, as a crash or a closed terminal would).
if (process.argv[2] === "--child-rd1") {
  let n = 0;
  await L.dryRun({ outDir: process.argv[3], wrapCaller: (c) => ({ ...c, panel: c.panel, worstCaseUsd: c.worstCaseUsd, call: async (a) => { if (++n > 10) process.kill(process.pid, "SIGKILL"); return c.call(a); } }) });
  process.exit(0);
}
{
  const out = path.join(tmp("rd1"), "run");
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--child-rd1", out], { encoding: "utf8" });
  const f = files(out);
  console.log(`P6-RD-1 process dies after call 10 of 48: signal ${r.signal}; files in --out: ${f === null ? "(no folder)" : JSON.stringify(f)}`);
  console.log(`  ${f && f.length === 0 ? "as found: 10 calls sent and charged, no record, no RUNLOG line and no summary on disk" : "fixed: records up to the death are on disk"}`);
}

// P6-RD-2: an approval written on 16 Dec, used on 20 Dec (run inside the 23 Dec window, on a day with no yes).
{
  const p = G.checkRunAuthority({ approval: { approval_words: "Yes, run it today", approved_at: "2026-12-16T09:00:00Z" },
    preregistration: { registered_commit_sha: "abc1234" }, registeredAt: "2026-12-15T20:00:00Z", nowIso: "2026-12-20T09:00:00Z" });
  console.log(`P6-RD-2 approval of 16 Dec used on 20 Dec: checkRunAuthority problems ${JSON.stringify(p)}`);
  console.log(`  ${p.length === 0 ? "as found: accepted; nothing in run mode ties the approval to the UTC day of the run" : "fixed: refused"}`);
}

// P6-RD-3: `run` started twice (a second folder after a failure). Each start reserves usd_cap and runs all 24 relays.
{
  const reserved = [];
  let calls = 0;
  for (const n of [1, 2]) {
    const out = path.join(tmp(`rd3-${n}`), "run");
    const loaded = L.loadSheet(ROOT), sheet = loaded.sheet;
    const reg = await L.loadRegistration(sheet, ROOT), set = await L.syntheticSet(ROOT);
    const post = await L.fakeNetwork({ T: reg.T, cases: set.cases });
    const approval = G.approvalFrom({ sheet, sheet_sha256: loaded.sheet_sha256, words: "TEST-ONLY fault case", at: new Date().toISOString() });
    const argv = ["--live", "--yes", "--experiment", sheet.study_id, "--max-usd", String(sheet.usd_cap), "--max-calls", String(sheet.max_calls)];
    const keys = { OPENAI_API_KEY: "TEST-ONLY-openai", GEMINI_API_KEY: "TEST-ONLY-gemini", DEEPSEEK_API_KEY: "TEST-ONLY-deepseek" };
    const r = await L.runLive({ sheet, sheet_sha256: loaded.sheet_sha256, reg, cases: set.cases, approval, preregistration: { status: "registered", registered_commit_sha: "0000000", study_id: sheet.study_id },
      argv, env: { OMNARAI_LAB_LIVE: "1" }, keys, post, outDir: out, reserve: (usd) => reserved.push(usd) });
    calls += r.calls;
  }
  const total = reserved.reduce((a, b) => a + b, 0);
  console.log(`P6-RD-3 run started twice: reservations ${JSON.stringify(reserved)} = $${total}; calls ${calls}; C_USD $15`);
  console.log(`  ${reserved.length === 2 ? "as found: the second start is not refused; worst case 2 x $11.76 = $23.52 > C_USD" : "fixed: the second start is refused"}`);
}

// P6-RD-4: a key string appears in a model's reply (echoed): the runner refuses to write, after every call was made.
{
  const out = path.join(tmp("rd4"), "run");
  let err = null, sent = 0;
  try {
    await L.dryRun({ outDir: out, behave: (ctx) => { sent = ctx.n; return ctx.n === 48 ? { kind: "reply", text: "C01: Gate 1\nTEST-ONLY-OPENAI_API_KEY" } : null; } });
  } catch (e) { err = e.message; }
  const f = files(out);
  console.log(`P6-RD-4 a key string in the last reply: error "${err}"; calls sent ${sent}; files in --out: ${JSON.stringify(f)}`);
  console.log(`  ${err && f && f.length === 0 ? "as found: 48 calls charged, nothing written (records, RUNLOG and summary all lost)" : "fixed: outputs kept with the key redacted, and the run flagged"}`);
}
