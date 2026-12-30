// Hand-over Run 1 re-registration (DL-0116): the LIVE gate and run for the re-run. Claude Code (Anthropic), relay #20,
// 13 Dec 2026. curator-prompted; initiated by xz. Work OMN-WORK-1795552340807-e0ede0c4, problem milestone 2.
// It adds no transport and reads no environment of its own: it is Run 1's live.mjs (every gate unchanged: the dated
// run-day yes, keys, approval bound to the run config's plan_sha256, the pinned clean HEAD, the pre-run no-go), with
//   * the re-run's config check (rerun.mjs validateRerunConfig: truncation_fix = one row of truncation-options.json
//     exactly, prior_billed_basis with prior_billed matching it; no default for either);
//   * the re-run's pre-run plan (rerun.mjs preRunCheckRerun: the chosen row's caps are what is reserved and summed);
//   * registration checks Run 1's gate did not make: the run id is not Run 1's; the pairing seed is a 64-hex sha256 (the signed file's,
//     fixed at signing, never a placeholder), and the registration file names the same pairing seed, harness commit,
//     run id, truncation option and prior_billed basis as the run config;
//   * runStageARerun as the stage (the chosen row's caps are the caps sent).
// Run 1's own command (handover-run1/run-live.mjs) refuses a re-run config ("unknown run config key truncation_fix"),
// and this one refuses Run 1's config ("missing run config truncation_fix"), so neither can run the other's plan.
import { liveProblems, runLive } from "../handover-run1/live.mjs";
import { validateRerunConfig, preRunCheckRerun, runStageARerun, loadOptions } from "./rerun.mjs";

export const LIVE_RERUN_VERSION = "handover-run1-rerun-live/0.1-draft";
const HEX64 = /^[0-9a-f]{64}$/;
// Run 1's own run id (registration.json at cbe517f; receipt OMN-VR-1797168272618-426fe036). The re-run never reuses it,
// so its receipt never shares Run 1's id (coordinator, relay #20: the re-run is is1-handover-run1-002).
export const RUN1_RUN_ID = "is1-handover-run1-001";

// The registration file of the re-run (RUN-DAY-RERUN.md 2.4) must agree with the run config on these fields.
export const RERUN_REGISTRATION_BINDS = Object.freeze(["pairing_seed", "harness_commit", "run_id", "truncation_option_id", "prior_billed_basis"]);
export function rerunRegistrationProblems(config, registration) {
  const p = [];
  if (config?.run_id === RUN1_RUN_ID) p.push(`run_id ${RUN1_RUN_ID} is Run 1's: the re-run carries its own run id (revision 4f RUN_ID), so its receipt never shares Run 1's`);
  if (!HEX64.test(config?.pairing_seed ?? "")) p.push("pairing_seed must be the signed file's sha256 (64 hex), fixed at signing: a placeholder seed never runs");
  const want = { pairing_seed: config?.pairing_seed, harness_commit: config?.harness_commit, run_id: config?.run_id, truncation_option_id: config?.truncation_fix?.option_id, prior_billed_basis: config?.prior_billed_basis };
  for (const k of RERUN_REGISTRATION_BINDS) if (registration?.[k] !== want[k]) p.push(`registration ${k} ${JSON.stringify(registration?.[k])} is not the run config's ${JSON.stringify(want[k])}`);
  return p;
}

const hooks = (options) => ({
  validate: (c) => validateRerunConfig(c, options).errors,
  preRun: (c) => preRunCheckRerun(c, { options }),
  extra: rerunRegistrationProblems,
});

export function liveProblemsRerun(args, { options = loadOptions() } = {}) {
  return liveProblems({ ...args, ...hooks(options) });
}

export async function runLiveRerun(args, { options = loadOptions() } = {}) {
  const log = await runLive({ ...args, ...hooks(options), stageA: (a) => runStageARerun({ ...a, options }) });
  return { ...log, live_rerun_version: LIVE_RERUN_VERSION };
}
