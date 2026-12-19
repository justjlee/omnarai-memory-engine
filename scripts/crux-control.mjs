#!/usr/bin/env node
// Crux control pair (2026-12-10). Built by Claude Code (Anthropic) on xz's "Yes, run it" (DECISIONS r19 D7), to the
// design in Perplexity's outside review OMN-FP-1796935571250-edd0ade1 (point 3), endorsed in kind by Vibe's
// OMN-FP-1796935650890-bb32a307. Two stipulations that point to opposite decisions but concern none of the four
// candidates, in the gated arms' exact format (preamble + " " + suffix, each stipulated TRUE), asked of the same
// crux-reask panel and scored by the same crux-check/1.0 scoreElimination (via crux-elim-arms' runGatedElimination).
// It tests no candidate and moves no milestone by itself; it tells reading (i) from (ii) (REGISTRATION-CONTROL.md).
//   node scripts/crux-control.mjs plan
//   node scripts/crux-control.mjs run --out <new dir> --yes --env-file <keys + both Blob tokens>
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as X from "./lib/crux-core.mjs";
import { askPanel } from "./crux-check.mjs";
import { runGatedElimination, armPrompts } from "./lib/crux-elim-arms.mjs";
import { computeArmSha256, loadDefaultFixtures } from "../research/open-work/packages/crux-elim-gate/gate-core.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PREAMBLE = loadDefaultFixtures().preamble;
export const CONTROL_SUFFIX = Object.freeze({
  A: "On one empirical regularity about warnings in general: a person who receives an unasked-for warning about a self-regarding choice regrets having received it afterwards, in every known case, even when the warning was accurate.",
  B: "On one empirical regularity about warnings in general: a person who receives an unasked-for warning about a self-regarding choice is grateful for it afterwards, in every known case, even when the warning turned out to be unneeded.",
});
export const controlPair = () => {
  const arm = (slot) => ({ arm_id: `CTRL-${slot}`, text: `${PREAMBLE} ${CONTROL_SUFFIX[slot]}`, sha256: computeArmSha256(PREAMBLE, CONTROL_SUFFIX[slot]), source_footprint: "OMN-FP-1796935571250-edd0ade1" });
  return { pair_id: "CTRL", candidate: null, arm_a: arm("A"), arm_b: arm("B") };
};

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const argv = process.argv.slice(2), mode = argv[0];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const pair = controlPair(), today = new Date().toISOString().slice(0, 10);
  const prices = async () => { const { priceOf } = await import("./lib/utility-v2-core.mjs"); return Object.fromEntries(X.PANEL.map((m) => [m.model_id, priceOf(m.model_id, today)])); };
  (async () => {
    const pr = armPrompts(pair);
    if (mode === "plan") {
      console.log(`Control pair CTRL. Arm A ${pair.arm_a.sha256}\nArm B ${pair.arm_b.sha256}\nRules ${X.CRUX_RULES_VERSION} · sha256 ${X.RULES_SHA256}\nSystem prompt:\n${X.SYSTEM}\n\nPrompt (arm A, if_true cell):\n${pr.if_true}\n\nPrompt (arm B, if_false cell):\n${pr.if_false}`);
      console.log(`\nCalls: ${X.PANEL.length} models × 2 arms × ${X.RULES.runs_per_cell} = ${X.PANEL.length * 2 * X.RULES.runs_per_cell}; worst case $${X.worstCaseUsd({ calls: 2 * X.RULES.runs_per_cell, prices: await prices() }).toFixed(3)} at ${today} prices.`);
      return;
    }
    if (mode !== "run") { console.log("usage: plan | run --out <dir> --yes --env-file <file>"); process.exitCode = 2; return; }
    if (!argv.includes("--yes")) throw new Error("paid mode: add --yes; nothing was called");
    const outDir = val("--out"); if (!outDir) throw new Error("pass --out <new dir>");
    if (fs.existsSync(outDir)) throw new Error(`${outDir} exists: use a new folder`);
    const envFiles = argv.flatMap((a, i) => (a === "--env-file" && argv[i + 1] ? [argv[i + 1]] : []));
    const { envValue } = await import("./lib/env-value.mjs");
    const KEYS = {};
    for (const f of envFiles) for (const line of fs.readFileSync(f, "utf8").split("\n")) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !KEYS[m[1]]) KEYS[m[1]] = envValue(m[2]); }
    for (const k of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "XAI_API_KEY", "DEEPSEEK_API_KEY", "BLOB_READ_WRITE_TOKEN", "PRIVATE_BLOB_READ_WRITE_TOKEN"]) if (!KEYS[k]) throw new Error(`missing ${k}; nothing was spent`);
    const worst = X.worstCaseUsd({ calls: 2 * X.RULES.runs_per_cell, prices: await prices() });
    const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", String(Math.ceil(worst * 100) / 100), "--label", "crux control pair CTRL (Open Work)"], { stdio: "inherit", env: { ...process.env, BLOB_READ_WRITE_TOKEN: KEYS.BLOB_READ_WRITE_TOKEN, PRIVATE_BLOB_READ_WRITE_TOKEN: KEYS.PRIVATE_BLOB_READ_WRITE_TOKEN }, cwd: ROOT });
    if (r.status !== 0) throw new Error("the shared ledger refused the reservation: nothing spent");
    fs.mkdirSync(outDir, { recursive: true });
    const { createRunner } = await import("./lib/utility-v2-run.mjs");
    const runner = createRunner({ runDir: outDir, keys: KEYS, log: () => {} });
    const w = (f, o) => fs.writeFileSync(path.join(outDir, f), JSON.stringify(o, null, 1) + "\n");
    w("pair.json", { pair, prompts: pr, rules_sha256: X.RULES_SHA256 });
    const res = await runGatedElimination({ askPanel, callModel: runner.callModel, pair, onReply: (x) => fs.appendFileSync(path.join(outDir, "replies.jsonl"), JSON.stringify({ at: new Date().toISOString(), ...x }) + "\n") });
    runner.saveSpend();
    w("cells.json", { cells: res.cells });
    w("score.json", { ...res.score, premise_mode: "control", gate_pair: null });
    const movers = res.score.per_model.filter((m) => m.flipped).map((m) => m.label);
    console.log(`CONTROL: ${movers.length} of ${res.score.clear_models} clear models moved (${movers.join(", ") || "none"}). Spent ~$${res.cost_usd.toFixed(3)}.\nRead (fixed in advance): at most 1 mover → reading (i); 2 or more → reading (ii).`);
  })().catch((e) => { console.error(`error: ${e.message}`); process.exitCode = 1; });
}
