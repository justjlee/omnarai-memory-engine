#!/usr/bin/env node
// Each truncation option's worst case from the harness's own pre-run plan, at Run 1's registered run config.
// Claude Duet (Anthropic, Claude), round 32 item 8A. curator-prompted; initiated by xz. Reads files; sends nothing.
//   node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1-rerun/run-options.mjs \
//        --run-config <Run 1 run-config.json> --call-log <Run 1 call-log.json>
// Two columns: prior_billed as Run 1 registered it (0), and prior_billed = Run 1's billed totals, in case the curator
// counts Run 1's spend against the new ceiling. Which one the re-registration uses is the curator's (prior_billed has no
// default). The output ceiling is set to each option's smallest fitting value so only the input and US$ checks can fail;
// the US$ ceiling is Run 1's US$5.00 (DL-0116: at most US$5).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { worstCaseByOption, OPTIONS_PATH } from "./rerun.mjs";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const rc = arg("--run-config"), cl = arg("--call-log");
  if (!rc || !cl) { console.error("--run-config <path> and --call-log <path> are required (no default)"); process.exit(2); }
  const fsha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
  const config = parseStrictJson(readFileSync(rc, "utf8"), "run-config.json");
  const log = parseStrictJson(readFileSync(cl, "utf8"), "call-log.json");
  const run1Billed = { input_tokens: log.billed.input_tokens, output_tokens: log.billed.output_tokens, usd: log.billed.usd };
  const rows = (prior) => worstCaseByOption({ ...config, prior_billed: prior });
  console.log(JSON.stringify({
    run_config_sha256: fsha(rc), call_log_sha256: fsha(cl), options_sha256: fsha(OPTIONS_PATH),
    run1_plan: log.pre_run.worst, run1_billed: run1Billed, usd_ceiling: config.ceilings.usd,
    prior_billed_zero: rows(config.prior_billed), prior_billed_run1: rows(run1Billed),
  }, null, 2));
}
