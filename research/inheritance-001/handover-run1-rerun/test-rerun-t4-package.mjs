// Hand-over Run 1 re-registration package (revision 4f, DL-0116): the files the curator signs and the operator runs agree
// with each other and with the harness. Claude Code (Anthropic), relay #20. curator-prompted; initiated by xz. $0.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1-rerun/test-rerun-t4-package.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseStrictJson } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { validateRerunConfig, preRunCheckRerun } from "./rerun.mjs";
import { rerunRegistrationProblems } from "./live-rerun.mjs";
import { fakeRerun } from "./run-fake-rerun.mjs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const CONFIG = parseStrictJson(read("./run-config.T4.json"), "run-config.T4.json");
const TEXT = read("../../open-work/drafts/handover-run1-SIGNING-TEXT-r4f-rerun-T4.md");
const HC = "7461aff8458b9b732bedfacaaf816462bd681fc7";

test("[PKG-1] run-config.T4.json: T4, fresh, 434,000, harness 7461aff; worst case US$4.983797; its seed is a placeholder the live gate refuses", () => {
  assert.deepEqual(validateRerunConfig(CONFIG).errors, []);
  assert.equal(CONFIG.harness_commit, HC);
  assert.equal(CONFIG.run_id, "is1-handover-run1-002");
  assert.deepEqual(CONFIG.truncation_fix, { option_id: "T4", producer_cap_tokens_by_model: { "gemini-4-carbon": 9700, "deepseek-v4-pro": 12000 } });
  assert.equal(CONFIG.prior_billed_basis, "fresh");
  const pre = preRunCheckRerun(CONFIG);
  assert.equal(pre.ok, true);
  assert.deepEqual(pre.worst, { calls: 40, input_tokens: 57668, output_tokens: 434000, usd: 4.983797 });
  assert.match(rerunRegistrationProblems(CONFIG, {}).join(), /placeholder seed never runs/);
});

test("[PKG-2] rerun-curator-inputs.json is Run 1's with only run_pin.run_id (-002), run_pin.harness_commit (and its note) changed", () => {
  const run1 = parseStrictJson(read("../handover-run1/run1-curator-inputs.json"), "run1");
  const rerun = parseStrictJson(read("./rerun-curator-inputs.json"), "rerun");
  assert.equal(rerun.run_pin.harness_commit, HC);
  assert.equal(rerun.run_pin.run_id, "is1-handover-run1-002"); assert.equal(run1.run_pin.run_id, "is1-handover-run1-001");
  assert.equal(rerun.policy_decided_at, null);
  const strip = ({ _what, run_pin: { harness_commit, run_id, ...rp }, ...rest }) => ({ ...rest, run_pin: rp });
  assert.deepEqual(strip(rerun), strip(run1));
});

test("[PKG-3] the signing text names the same figures as the harness and the config, and no Gemini 6,000 cap is left", () => {
  for (const s of [`**7461aff** (${HC}`, "Gemini 4 Carbon 9,700 billed output tokens per call, both arms (option T4, DL-0116)", "US$4.983797 (Gemini 3.995336, DeepSeek 0.988461)",
    "output_tokens 434,000", 'prior_billed_basis "fresh"', '"option_id": "T4"', "20 x 12,000 + 20 x 9,700 = 434,000", "[SIGNATURE: xz signs revision 4f", "| RUN_ID | is1-handover-run1-002 "]) assert.ok(TEXT.includes(s), s);
  const body = TEXT.slice(TEXT.indexOf("## §0."));
  assert.doesNotMatch(body.replace(/6,000-character|6,000 characters|6,000 limit|"at 6,000, none"|DL-0090 first set 6,000/g, ""), /6,000/);
  assert.doesNotMatch(body, /360,000|US\$3\.50\b|2\.515336/);
});

test("[PKG-4] the committed dry-run report is what run-fake-rerun.mjs gives for run-config.T4.json now", async () => {
  const report = JSON.parse(read("./fake-run-T4/REPORT.json"));
  for (const [name, want] of Object.entries(report.scenarios)) assert.deepEqual(await fakeRerun(CONFIG, name), want, name);
  assert.equal(report.scenarios["R32-IF-G"].reason_code, "INSTRUMENT_FAULT");
  assert.equal(report.worst_case.worst.usd, 4.983797);
});
