#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== target =="; git log -1 --oneline
npm install --no-audit --no-fund >/dev/null 2>&1
R="node --import ./scripts/lib/register-mem-blob.mjs"
echo "== options-numbers chance table (48 blocks rows) =="
$R research/inheritance-001/handover-run2/options-numbers.mjs > /tmp/q7.json 2>&1
node -e 'const o=JSON.parse(require("fs").readFileSync("/tmp/q7.json","utf8"));for(const c of o.chance) if(c.blocks===48) console.log(JSON.stringify(c))'
node -e 'console.log("max possible diff at 48 blocks, control 34/48:", (48-34)/48, "=", ((48-34)/48).toFixed(4))'
echo "== fault cases, corrected =="
cat > /tmp/fault-vb2.mjs <<'DRIVER'
const W = process.env.GITHUB_WORKSPACE;
const { setUp, testOnlyTasksBytes, run1Side } = await import(W + "/research/inheritance-001/handover-run2/run-fake.mjs");
const { planRun2 } = await import(W + "/research/inheritance-001/handover-run2/harness.mjs");
const { controlsFor } = await import(W + "/scripts/inheritance-001/lib/caps.mjs");
const { PRICES } = await import(W + "/scripts/inheritance-001/lib/prices.mjs");
const { buildTaskManifestFromPlan } = await import(W + "/scripts/inheritance-001/lib/open-work-verifier.mjs");
const { createHash } = await import("node:crypto");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const harnessCommit = "5d1b445c5b6d35c571fde5507bf9a557bc6d75d2";
// FAULT-A v2: consumer gemini-4-carbon with its documented provider "gemini"
try {
  const m = "gemini-4-carbon";
  const dec = PRICES[m].filter((x) => x.from <= "2026-12-12").at(-1);
  const overrides = (c) => {
    c.consumer_families = [{ family: m, model_id: m, provider: "gemini", controls: controlsFor(m) }];
    c.caps = { [m]: 3000 };
    c.price_sheet.prices = { [m]: { in_per_m: dec.in, out_per_m: dec.out } };
    c.input_token_rule = { [m]: { chars_per_token: 4, scale: 1.6 } };
    return c;
  };
  const setup = setUp({ harnessCommit, overrides });
  console.log("FAULT-A v2: config validated OK, now planning...");
  planRun2({ config: setup.config, source: setup.source, heldOut: setup.heldOut });
  console.log("FAULT-A v2 (consumer from producer family): NOT REFUSED (BAD)");
} catch (e) {
  console.log("FAULT-A v2 (consumer from producer family) refused:", e.code || "", "|", String(e.message).slice(0, 400));
}
// FAULT-B v2: clone a test-only task but give it a Run 1 task id
try {
  const run1 = run1Side();
  const run1Ids = [...run1.sealedIndex.keys()];
  console.log("Run 1 task id count:", run1Ids.length, "example:", run1Ids[0]);
  const tb = testOnlyTasksBytes(run1);
  const file = JSON.parse(tb.toString("utf8"));
  const clone = JSON.parse(JSON.stringify(file.tasks[0]));
  clone.public.id = run1Ids[0];
  clone.sealed.task_id = run1Ids[0];
  file.tasks.push(clone);
  const modBytes = Buffer.from(JSON.stringify(file), "utf8");
  const { manifest } = buildTaskManifestFromPlan({ study_id: file.draw_id, plan_sha256: file.draw_sha256 }, file.tasks);
  const overrides = (c) => {
    c.task_source = { kind: "test-only-generated", tasks_sha256: sha(modBytes), manifest_sha256: manifest.manifest_sha256 };
    return c;
  };
  setUp({ harnessCommit, overrides, tasksBytes: modBytes });
  console.log("FAULT-B v2 (Run 1 task id as held-out): NOT REFUSED (BAD)");
} catch (e) {
  console.log("FAULT-B v2 (Run 1 task id as held-out) refused:", e.code || "", "|", String(e.message).slice(0, 400));
}
DRIVER
$R /tmp/fault-vb2.mjs
echo "== JOB DONE =="
