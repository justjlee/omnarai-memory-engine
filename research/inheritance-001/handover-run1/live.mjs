// Hand-over Run 1, Stage A: the LIVE path. Claude Duet (Anthropic, Claude), round 23 item 8A. curator-prompted; initiated by xz.
// Path step 3: runStageA (harness.mjs) wired to adapters.mjs createHttpsTransport, behind adapters.mjs
// checkLiveAuthorization plus the checks this run adds. Nothing here can reach a provider unless ALL of these hold:
//   * the run config validates and its pre-run no-go passes (harness.mjs preRunCheck);
//   * checkLiveAuthorization passes: an approval file written from xz's own words for this study, naming every model,
//     whose plan_sha256 is sha256(canonicalJSON(run config)) (any change to the config voids it), with finite call and
//     USD caps; a registration with status "registered" and a commit sha; --live --yes --experiment <study_id>
//     --max-usd <approved> --max-calls <approved>; OMNARAI_LAB_LIVE=1; a price on file and a documented cap per model;
//   * the run-day yes (Cleo section 5B, [RUN_DAY_YES]): approval.run_day is today's UTC date, and approval.approved_at is
//     on that day and not after now. A yes from another day never counts;
//   * approval.max_calls equals the planned call count (40), and approval.max_usd equals the run config's ceilings.usd;
//   * the provider keys for both families are present in the environment (never read from a file, never logged);
//   * the checked-out HEAD is the run config's harness_commit, with no uncommitted change under the harness or lib.
// If any fails it throws LIVE_NOT_AUTHORIZED before a transport exists. Keys travel only in request headers
// (createHttpsTransport); any key text that reaches an error or the call log is redacted.
import { createHash } from "node:crypto";
import { checkLiveAuthorization, createHttpsTransport, redact } from "../../../scripts/inheritance-001/lib/adapters.mjs";
import { parseStrictUtcMs } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { canonicalJSON } from "../../../api/_footprints.js";
import { runStageA, validateRunConfig, preRunCheck } from "./harness.mjs";

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
export const LIVE_VERSION = "handover-run1-live/0.1-draft";
export const KEY_ENV = Object.freeze({ gemini: "GEMINI_API_KEY", deepseek: "DEEPSEEK_API_KEY" });
// The approval binds the whole run config: seed, families, price sheet, ceilings, harness commit.
export const runConfigSha256 = (config) => sha(canonicalJSON(config));
export const livePlan = (config) => ({ study_id: config.study_id, models: config.families.map((f) => ({ model_id: f.model_id, provider: f.provider, controls: f.controls })) });

// Every reason the live run may not start; [] means it may. `now` is an ISO time (the injected clock).
// The re-registration (../handover-run1-rerun/live-rerun.mjs, DL-0116) passes its own validate / preRun / extra; Run 1's
// path passes none and is gated exactly as before.
export function liveProblems({ config, approval, registration, argv = [], env = {}, now, head, dirty, validate = validateRunConfig, preRun = preRunCheck, extra = () => [] }) {
  const cfgErrs = validate(config);
  if (cfgErrs.length) return { problems: cfgErrs.map((e) => `run config: ${e}`), plan_sha256: null, pre: null };
  const p = [];
  const planSha = runConfigSha256(config);
  p.push(...checkLiveAuthorization({ approval, preregistration: registration, plan: livePlan(config), planSha256: planSha, argv, env, requireRegistration: true }));
  const pre = preRun(config);
  for (const f of pre.fails) p.push(`PRE_RUN_NO_GO ${f}`);
  p.push(...extra(config, registration));
  let nowMs = NaN;
  try { nowMs = parseStrictUtcMs(now, "now"); } catch { p.push("no valid clock time"); }
  const today = Number.isFinite(nowMs) ? new Date(nowMs).toISOString().slice(0, 10) : null;
  if (approval && typeof approval === "object") {
    if (typeof approval.run_day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(approval.run_day)) p.push("approval lacks run_day (YYYY-MM-DD, UTC): the curator's same-day yes names its day ([RUN_DAY_YES])");
    else if (approval.run_day !== today) p.push(`approval run_day ${approval.run_day} is not today (${today} UTC): a run-day yes counts on its own day only`);
    let atMs = NaN;
    try { atMs = parseStrictUtcMs(approval.approved_at, "approval.approved_at"); } catch { p.push("approval.approved_at is not a strict UTC time"); }
    if (Number.isFinite(atMs)) {
      if (new Date(atMs).toISOString().slice(0, 10) !== approval.run_day) p.push("approval.approved_at is not on run_day: the yes must be given on the run day");
      if (Number.isFinite(nowMs) && atMs > nowMs) p.push("approval.approved_at is after now");
    }
    if (approval.max_calls !== pre.worst.calls) p.push(`approval.max_calls ${approval.max_calls} must equal the planned calls ${pre.worst.calls} (one per arm per task per family, no retries)`);
    if (approval.max_usd !== config.ceilings.usd) p.push(`approval.max_usd ${approval.max_usd} must equal the run config's ceilings.usd ${config.ceilings.usd}`);
  }
  for (const f of config.families) {
    const k = KEY_ENV[f.provider];
    if (!k) p.push(`no key variable known for provider ${f.provider}`);
    else if (typeof env[k] !== "string" || !env[k].trim()) p.push(`${k} is not set`);
  }
  if (head !== config.harness_commit) p.push(`checked-out HEAD ${head} is not the run config's harness_commit ${config.harness_commit}`);
  if (dirty !== false) p.push("uncommitted changes under the harness or its libraries (or the tree state is unknown): the run would not be the pinned code");
  return { problems: p, plan_sha256: planSha, pre };
}

// The live run. post is injectable (adapters.mjs createHttpsTransport's own option) so the tests can hand the REAL
// transport a fake socket; the CLI passes none, so the transport's own HTTPS post is used.
export async function runLive({ config, approval, registration, argv, env, clock, head, dirty, post, validate, preRun, extra, stageA = runStageA }) {
  const keyNames = [...new Set((config?.families || []).map((f) => KEY_ENV[f.provider]).filter(Boolean))];
  const secrets = keyNames.map((k) => env?.[k]).filter((v) => typeof v === "string" && v.length >= 8);
  const gate = liveProblems({ config, approval, registration, argv, env, now: clock(), head, dirty, validate, preRun, extra });
  if (gate.problems.length) {
    const problems = gate.problems.map((x) => redact(x, secrets));
    throw Object.assign(new Error(`LIVE_NOT_AUTHORIZED: ${problems.join("; ")}`), { code: "LIVE_NOT_AUTHORIZED", problems });
  }
  const keys = Object.fromEntries(keyNames.map((k) => [k, env[k]]));
  const transport = createHttpsTransport(keys, post ? { post } : undefined);
  const send = async (req) => {
    try { return await transport(req); }
    catch (e) { throw Object.assign(new Error(redact(e?.message ?? String(e), secrets)), { code: e?.code }); }
  };
  let log = await stageA({ config, send, clock });
  const text = canonicalJSON(log);
  if (secrets.some((k) => text.includes(k))) log = { ...JSON.parse(redact(text, secrets)), key_text_redacted: true };
  return {
    ...log,
    live: { version: LIVE_VERSION, plan_sha256: gate.plan_sha256, approval_sha256: sha(canonicalJSON(approval)), run_day: approval.run_day, approved_by: approval.approved_by, registration_commit: registration.registered_commit_sha },
  };
}
