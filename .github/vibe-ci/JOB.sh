#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== target =="; git log -1 --oneline
npm install --no-audit --no-fund >/dev/null 2>&1
R="node --import ./scripts/lib/register-mem-blob.mjs"
echo "== Q1 tests =="
$R --test research/inheritance-001/handover-run2/test-handover-run2.mjs > /tmp/q1.txt 2>&1
echo "test-exit=$?"
grep -E "^ℹ (tests|pass|fail|cancelled)" /tmp/q1.txt
echo "== Q2 fake run =="
$R research/inheritance-001/handover-run2/run-fake.mjs --harness-commit 5d1b445c5b6d35c571fde5507bf9a557bc6d75d2 > /tmp/q2.txt 2>&1
echo "fakerun-exit=$?"
grep "REPORT.json sha256" /tmp/q2.txt
echo "git status after fake run:"; git status --short; echo "(end git status)"
sha256sum research/inheritance-001/handover-run2/fake-run/REPORT.json
echo "== Q5/Q6 static checks =="
echo "-- live.mjs network/key scan:"; grep -nE "fetch\(|https?://|api[_-]?key|Authorization|process\.env" research/inheritance-001/handover-run2/live.mjs || echo "none found"
echo "-- endings in scorer.mjs:"; grep -nE "helped|not_helped|inconclusive|halted" research/inheritance-001/handover-run2/scorer.mjs | head -20
echo "== Q7 options-numbers =="
$R research/inheritance-001/handover-run2/options-numbers.mjs > /tmp/q7.txt 2>&1
echo "options-exit=$?"
grep -nE "min_difference|0\.29|nearly impossible|48 blocks" /tmp/q7.txt | head -20
echo "== Q3/Q4 fault cases =="
cat > /tmp/fault-vb.mjs <<'DRIVER'
const W = process.env.GITHUB_WORKSPACE;
const { setUp, testOnlyTasksBytes, run1Side } = await import(W + "/research/inheritance-001/handover-run2/run-fake.mjs");
const { planRun2 } = await import(W + "/research/inheritance-001/handover-run2/harness.mjs");
const { controlsFor } = await import(W + "/scripts/inheritance-001/lib/caps.mjs");
const { PRICES } = await import(W + "/scripts/inheritance-001/lib/prices.mjs");
const { buildTaskManifestFromPlan } = await import(W + "/scripts/inheritance-001/lib/open-work-verifier.mjs");
const { createHash } = await import("node:crypto");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const harnessCommit = "5d1b445c5b6d35c571fde5507bf9a557bc6d75d2";
try {
  const m = "gemini-4-carbon";
  const dec = PRICES[m].filter((x) => x.from <= "2026-12-12").at(-1);
  const overrides = (c) => {
    c.consumer_families = [{ family: m, model_id: m, provider: "google", controls: controlsFor(m) }];
    c.caps = { [m]: 3000 };
    c.price_sheet.prices = { [m]: { in_per_m: dec.in, out_per_m: dec.out } };
    c.input_token_rule = { [m]: { chars_per_token: 4, scale: 1.6 } };
    return c;
  };
  const setup = setUp({ harnessCommit, overrides });
  planRun2({ config: setup.config, source: setup.source, heldOut: setup.heldOut });
  console.log("FAULT-A (consumer from producer family): NOT REFUSED (BAD)");
} catch (e) {
  console.log("FAULT-A (consumer from producer family) refused:", e.code || "", "|", String(e.message).slice(0, 400));
}
try {
  const run1 = run1Side();
  const tb = testOnlyTasksBytes(run1);
  const file = JSON.parse(tb.toString("utf8"));
  const run1Task = [...run1.sealedIndex.values()][0];
  console.log("FAULT-B injecting Run 1 task id:", run1Task.public.id);
  file.tasks.push(run1Task);
  const modBytes = Buffer.from(JSON.stringify(file), "utf8");
  const { manifest } = buildTaskManifestFromPlan({ study_id: file.draw_id, plan_sha256: file.draw_sha256 }, file.tasks);
  const overrides = (c) => {
    c.task_source = { kind: "test-only-generated", tasks_sha256: sha(modBytes), manifest_sha256: manifest.manifest_sha256 };
    return c;
  };
  setUp({ harnessCommit, overrides, tasksBytes: modBytes });
  console.log("FAULT-B (Run 1 task as held-out): NOT REFUSED (BAD)");
} catch (e) {
  console.log("FAULT-B (Run 1 task as held-out) refused:", e.code || "", "|", String(e.message).slice(0, 400));
}
try {
  const overrides = (c) => { delete c.halt; return c; };
  setUp({ harnessCommit, overrides });
  console.log("FAULT-C (config key halt missing): NOT REFUSED (BAD)");
} catch (e) {
  console.log("FAULT-C (missing halt key) refused:", e.code || "", "|", String(e.message).slice(0, 200));
}
DRIVER
$R /tmp/fault-vb.mjs
echo "== JOB DONE =="
