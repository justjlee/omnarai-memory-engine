#!/usr/bin/env node
// The Inheritance Test runner, command line. DRAFT, TEST-ONLY, $0. It has no command that calls a provider.
// Claude Duet (Anthropic, Claude), round 53 item 8A, curator-prompted; initiated by xz.
//
//   L="--import ./scripts/lib/register-mem-blob.mjs"   (live-caller.mjs reaches @vercel/blob; the loader stands in for it)
//   node $L scripts/inheritance-test-runner.mjs manifest
//   node $L scripts/inheritance-test-runner.mjs rehearse --out <new or empty directory>
//   node $L scripts/inheritance-test-runner.mjs cost --values <values.json> --price-date YYYY-MM-DD
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { parseStrictJson, validateValues } from "./lib/inheritance-test-core.mjs";
import { runnerSha256, worstCase } from "./lib/inheritance-test-runner.mjs";
import { rehearseAll, clock } from "./lib/inheritance-test-runner-fake.mjs";
import { createLiveCaller } from "./lib/live-caller.mjs";
import { THINKING_ON } from "./lib/live-caller-thinking.mjs";
import { controlsFor, capFor } from "./inheritance-001/lib/caps.mjs";
import { priceFor } from "./inheritance-001/lib/prices.mjs";

const die = (m) => { process.stderr.write(`${m}\n`); process.exit(2); };
const [cmd, ...rest] = process.argv.slice(2);
const flags = {};
for (let i = 0; i < rest.length; i += 2) {
  if (!/^--(out|values|price-date)$/.test(rest[i]) || rest[i + 1] === undefined || rest[i] in flags) die(`bad argument ${rest[i]}`);
  flags[rest[i]] = rest[i + 1];
}

/** Would live-caller.mjs take this model with these controls? Built with a TEST-ONLY authorization and a post that
 *  throws, so nothing can be sent. */
function accepted(model, controls) {
  const models = [{ model_id: model, provider: capFor(model)?.provider, controls }];
  try {
    const caller = createLiveCaller({
      authorization: { plan: { study_id: "cost-check", models }, planSha256: "TEST-ONLY", approval: { study_id: "cost-check", plan_sha256: "TEST-ONLY", approved_by: "TEST-ONLY", approved_at: "TEST-ONLY", approval_words: "TEST-ONLY", max_calls: 1, max_usd: 1, models: [model] },
        preregistration: { status: "registered", registered_commit_sha: "1".repeat(40) }, argv: ["--live", "--yes", "--experiment", "cost-check", "--max-usd", "1", "--max-calls", "1"], env: { OMNARAI_LAB_LIVE: "1" } },
      panel: models, keys: { [`${models[0].provider?.toUpperCase()}_API_KEY`]: "TEST-ONLY-placeholder" }, post: () => { throw new Error("nothing is sent by a cost check"); }, now: clock(),
      priceDate: flags["--price-date"], inputTokensPerChar: 1, timeoutMs: 1, onRecord: () => {},
    });
    return { accepted: true, caller };
  } catch (e) { return { accepted: false, why: e.message }; }
}

if (cmd === "manifest") {
  const r = runnerSha256();
  process.stdout.write(`${r.manifest}runner_sha256 ${r.sha256}\n`);
} else if (cmd === "rehearse") {
  const out = flags["--out"] ?? die("--out is required");
  if (existsSync(out) && readdirSync(out).length) die(`${out} is not empty`);
  const r = await rehearseAll(out);
  for (const x of r.rows) process.stdout.write(`${x.as_expected === null ? "report  " : x.as_expected ? "ok      " : "MISMATCH"} ${x.id.padEnd(17)} gate ${x.gate.padEnd(22)} run ${x.run.padEnd(17)} recorded ${x.recorded.padEnd(6)} real path ${x.real_path}\n         ${x.title}${x.stopped ? `\n         runner stopped: ${x.stopped}` : ""}${x.reasons ? `\n         scorer: ${x.reasons}` : ""}\n`);
  process.stdout.write(`instrument_sha256 ${r.instrument_sha256}\nrunner_sha256 ${r.runner_sha256}\nrehearsal_sha256 ${r.rehearsal_sha256}\n`);
  if (r.rows.some((x) => x.as_expected === false || x.real_path !== "refused")) process.exitCode = 1;
} else if (cmd === "cost") {
  if (!flags["--values"] || !flags["--price-date"]) die("--values and --price-date are required");
  const values = parseStrictJson(readFileSync(flags["--values"]), "values");
  const errs = validateValues(values);
  if (errs.length) die(errs.map((e) => `${e.code} ${e.path}`).join("\n"));
  const { model } = values.panel[0];
  const price = priceFor(model, flags["--price-date"]) ?? die(`no price on file for ${model}`);
  const out = {};
  for (const [reasoning, controls] of [["documented", controlsFor(model)], ["thinking_on", THINKING_ON[model]?.controls]]) {
    const a = accepted(model, controls);
    out[reasoning] = { controls, live_caller_accepts: a.accepted, ...(a.why ? { why: a.why } : { bound: THINKING_ON[model] && reasoning === "thinking_on" ? THINKING_ON[model].bound : "documented", caller_worst_case_usd: a.caller.worstCaseUsd(model, values.session_context_budget, values.session_inference_budget), caller_overrun_exposure_usd: a.caller.overrunExposureUsd(model) }) };
    for (const w of ["artifact_verbatim", "model_call"]) out[reasoning][`history_${w}`] = worstCase({ values, config: { reasoning, arm_b_summary: w, arm_c_record: w }, priceDate: flags["--price-date"], price });
  }
  process.stdout.write(JSON.stringify({ model, ...out }, null, 2) + "\n");
} else die("usage: manifest | rehearse --out <dir> | cost --values <file> --price-date YYYY-MM-DD");
