#!/usr/bin/env node
// Hand-over Run 1, Stage A LIVE command. Claude Duet (Anthropic, Claude), round 23 item 8A. curator-prompted; initiated by xz.
// It spends money only on the run day, after the curator's dated yes is written into the approval file, with the keys in
// the environment. Every gate is in live.mjs; this file only reads files and writes the records.
//   Check only (never sends):
//     node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-live.mjs --check \
//          --config <run-config.json> --approval <approval.json> --registration <registration.json>
//   Run (on the run day, by the operator):
//     OMNARAI_LAB_LIVE=1 GEMINI_API_KEY=... DEEPSEEK_API_KEY=... node --import ./scripts/lib/register-mem-blob.mjs \
//          research/inheritance-001/handover-run1/run-live.mjs --config <..> --approval <..> --registration <..> \
//          --out <new empty dir> --live --yes --experiment <study_id> --max-usd <approved> --max-calls <approved>
// Files are read with the verifier's strict JSON parser (V8: duplicate keys refused). The receipt is a separate step.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { canonicalJSON } from "../../../api/_footprints.js";
import { buildRawRun } from "./harness.mjs";
import { liveProblems, runLive } from "./live.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const readJson = (path, label) => parseStrictJson(readFileSync(path, "utf8"), label);
function repoState() {
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const st = execFileSync("git", ["status", "--porcelain", "--", "research/inheritance-001/handover-run1", "scripts/inheritance-001/lib", "api/_footprints.js"], { cwd: ROOT, encoding: "utf8" });
  return { head, dirty: st.trim() !== "" };
}

const need = (k) => { const v = arg(k); if (!v) { console.error(`${k} <path> is required (no default)`); process.exit(2); } return v; };
const config = readJson(need("--config"), "run config");
const approval = readJson(need("--approval"), "approval");
const registration = readJson(need("--registration"), "registration");
const { head, dirty } = repoState();
const clock = () => new Date().toISOString();

if (process.argv.includes("--check")) {
  const g = liveProblems({ config, approval, registration, argv: process.argv, env: process.env, now: clock(), head, dirty });
  console.log(JSON.stringify({ may_run: g.problems.length === 0, problems: g.problems, plan_sha256: g.plan_sha256, pre_run: g.pre }, null, 2));
  process.exit(g.problems.length ? 3 : 0);
}
const out = need("--out");
if (existsSync(out) && readdirSync(out).length) { console.error(`--out ${out} is not empty: a live record is never overwritten`); process.exit(2); }
let log;
try { log = await runLive({ config, approval, registration, argv: process.argv, env: process.env, clock, head, dirty }); }
catch (e) { console.error(e.code === "LIVE_NOT_AUTHORIZED" ? JSON.stringify({ code: e.code, problems: e.problems }, null, 2) : `${e.code || "ERROR"}: ${e.message}`); process.exit(3); }
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "call-log.json"), canonicalJSON(log) + "\n");
try {
  const built = buildRawRun(log);
  writeFileSync(join(out, "raw-run.json"), built.rawRunBytes);
  writeFileSync(join(out, "sidecar.json"), canonicalJSON(built.sidecar) + "\n");
  console.log(JSON.stringify({ calls: log.calls.length, planned: log.planned_calls, stopped: log.stopped, billed: log.billed, raw_run_sha256: built.raw_run_sha256 }, null, 2));
} catch (e) {
  console.log(JSON.stringify({ calls: log.calls.length, planned: log.planned_calls, stopped: log.stopped, billed: log.billed, bundle_error: { code: e.code, message: e.message } }, null, 2));
  process.exit(4);
}
