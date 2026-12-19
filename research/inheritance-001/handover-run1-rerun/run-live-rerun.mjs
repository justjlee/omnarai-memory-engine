#!/usr/bin/env node
// Hand-over Run 1 re-registration (DL-0116), Stage A LIVE command. Claude Code (Anthropic), relay #20, 13 Dec 2026.
// curator-prompted; initiated by xz. The same command as ../handover-run1/run-live.mjs, on the re-run's gate
// (live-rerun.mjs); it spends money only on the run day, after the curator's dated yes is written into the approval file,
// with the keys in the environment. Every gate is in live.mjs and live-rerun.mjs; this file only reads files and writes
// the records. RUN-DAY-RERUN.md is the operator's checklist.
//   Check only (never sends):
//     OMNARAI_LAB_LIVE=1 MEM_BLOB_KEEP_ENV=1 node --import ./scripts/lib/register-mem-blob.mjs \
//          research/inheritance-001/handover-run1-rerun/run-live-rerun.mjs --check \
//          --config <run-config.json> --approval <approval.json> --registration <registration.json> \
//          --live --yes --experiment <study_id> --max-usd <approved> --max-calls <approved>
//   Run (on the run day, by the operator): the same without --check, plus --out <new empty dir>.
// Files are read with the verifier's strict JSON parser (V8: duplicate keys refused). The receipt is a separate step
// (../handover-run1/receipt-live.mjs).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { canonicalJSON } from "../../../api/_footprints.js";
import { buildRawRun } from "../handover-run1/harness.mjs";
import { liveProblemsRerun, runLiveRerun } from "./live-rerun.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const readJson = (path, label) => parseStrictJson(readFileSync(path, "utf8"), label);
// The pinned code of the re-run: Run 1's harness folder, this folder (options, rerun, live gate), the libraries.
export const PINNED_PATHS = Object.freeze(["research/inheritance-001/handover-run1", "research/inheritance-001/handover-run1-rerun", "scripts/inheritance-001/lib", "api/_footprints.js"]);
function repoState() {
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const st = execFileSync("git", ["status", "--porcelain", "--", ...PINNED_PATHS], { cwd: ROOT, encoding: "utf8" });
  return { head, dirty: st.trim() !== "" };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const need = (k) => { const v = arg(k); if (!v) { console.error(`${k} <path> is required (no default)`); process.exit(2); } return v; };
  const config = readJson(need("--config"), "run config");
  const approval = readJson(need("--approval"), "approval");
  const registration = readJson(need("--registration"), "registration");
  const { head, dirty } = repoState();
  const clock = () => new Date().toISOString();

  if (process.argv.includes("--check")) {
    const g = liveProblemsRerun({ config, approval, registration, argv: process.argv, env: process.env, now: clock(), head, dirty });
    console.log(JSON.stringify({ may_run: g.problems.length === 0, problems: g.problems, plan_sha256: g.plan_sha256, pre_run: g.pre }, null, 2));
    process.exit(g.problems.length ? 3 : 0);
  }
  const out = need("--out");
  if (existsSync(out) && readdirSync(out).length) { console.error(`--out ${out} is not empty: a live record is never overwritten`); process.exit(2); }
  let log;
  try { log = await runLiveRerun({ config, approval, registration, argv: process.argv, env: process.env, clock, head, dirty }); }
  catch (e) { console.error(e.code === "LIVE_NOT_AUTHORIZED" ? JSON.stringify({ code: e.code, problems: e.problems }, null, 2) : `${e.code || "ERROR"}: ${e.message}`); process.exit(3); }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "call-log.json"), canonicalJSON(log) + "\n");
  try {
    const built = buildRawRun(log);
    writeFileSync(join(out, "raw-run.json"), built.rawRunBytes);
    writeFileSync(join(out, "sidecar.json"), canonicalJSON(built.sidecar) + "\n");
    console.log(JSON.stringify({ calls: log.calls.length, planned: log.planned_calls, stopped: log.stopped, billed: log.billed, truncation_fix: log.truncation_fix, prior_billed_basis: log.prior_billed_basis, raw_run_sha256: built.raw_run_sha256 }, null, 2));
  } catch (e) {
    console.log(JSON.stringify({ calls: log.calls.length, planned: log.planned_calls, stopped: log.stopped, billed: log.billed, bundle_error: { code: e.code, message: e.message } }, null, 2));
    process.exit(4);
  }
}
