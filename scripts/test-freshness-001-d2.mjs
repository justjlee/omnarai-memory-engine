// Hermetic tests for Freshness 001 Deviation D2 (scripts/lib/freshness-001-d2.mjs and its wiring). No network, no spend.
//   node --test scripts/test-freshness-001-d2.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkFrozen, sha256 } from "./lib/freshness-001-core.mjs";
import { loadQuestions } from "./lib/freshness-001-run.mjs";
import { D2_PINS, checkPinnedInputs, checkOldKeys, describeSubstudy, runDayCheck, d2Markdown } from "./lib/freshness-001-d2.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OLD_REL = "docs/freshness-001/old-answers.json";
const readOld = () => JSON.parse(fs.readFileSync(path.join(ROOT, OLD_REL), "utf8"));
const Q = loadQuestions(ROOT);
const serialize = (o) => JSON.stringify(o, null, 1) + "\n";

test("[D2-1] the registered checkout matches every pin and holds exactly the registered slots", () => {
  assert.deepEqual(checkPinnedInputs(ROOT), []);
  assert.equal(serialize(readOld()), fs.readFileSync(path.join(ROOT, OLD_REL), "utf8"), "the file is the canonical serialization");
  assert.deepEqual(checkOldKeys(readOld(), Q.B, Q.probe.id), []);
});

test("[D2-2] Dot's three edits pass the registered per-row check but fail D2", () => {
  const someQ = Q.B[0].id, model = "claude-opus-5-5";
  const variants = {
    rehashed: (o) => { const a = o.answers[someQ][model]; a.text = a.text + " (synthetic variant)"; a.sha256 = sha256(a.text); },
    row_deleted: (o) => { delete o.answers[someQ][model]; },
    probe_row_deleted: (o) => { delete o.probe[Q.probe.id][model]; },
  };
  for (const [name, edit] of Object.entries(variants)) {
    const o = readOld(); edit(o);
    assert.deepEqual([...checkFrozen(o.answers), ...checkFrozen(o.probe)], [], `${name}: the registered check alone passes it`);
    const pinFails = sha256(serialize(o)) !== D2_PINS[OLD_REL];
    const slotFails = checkOldKeys(o, Q.B, Q.probe.id).length > 0;
    assert.ok(pinFails, `${name}: the whole-file digest catches it`);
    if (name !== "rehashed") assert.ok(slotFails, `${name}: the slot check catches it too`);
  }
});

test("[D2-3] a paid mode stops before any spend when an input differs, and --freeze will not overwrite the old arm", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fresh-d2-"));
  for (const d of ["scripts", "docs/freshness-001", "docs/utility-v2"]) fs.cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true });
  const o = readOld(); delete o.answers[Q.B[0].id]["grok-4.7"];
  fs.writeFileSync(path.join(tmp, OLD_REL), serialize(o));
  fs.writeFileSync(path.join(tmp, "keys.env"), "");
  const run = (...a) => spawnSync(process.execPath, [path.join(tmp, "scripts/freshness-001.mjs"), ...a], { encoding: "utf8", cwd: tmp });
  const paid = run("--preflight", "--yes", "--env-file", path.join(tmp, "keys.env"));
  assert.equal(paid.status, 1);
  assert.match(paid.stderr, /does not match its registered sha256 \(Deviation D2\): docs\/freshness-001\/old-answers\.json/);
  assert.match(paid.stderr, /Stopped before any spend/);
  assert.ok(!fs.existsSync(path.join(tmp, "analysis/freshness-001/run/ledger.json")), "nothing reserved");
  const freeze = run("--freeze");
  assert.equal(freeze.status, 1);
  assert.match(freeze.stderr, /--freeze will not overwrite it/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("[D2-4] peer sets and lengths are described per arm; different sets are counted", () => {
  const rows = [
    { qid: "q1", lab: "Anthropic", status: "ok", peers_shown: { old: ["GPT", "Gemini", "Grok", "DeepSeek"], new: ["GPT", "Gemini", "Grok"] }, arms: { placebo: "x".repeat(10), old: "x".repeat(30), new: "x".repeat(20) } },
    { qid: "q2", lab: "OpenAI", status: "ok", peers_shown: { old: ["Claude", "Gemini"], new: ["Gemini", "Claude"] }, arms: { placebo: "x".repeat(12), old: "x".repeat(40), new: "x".repeat(22) } },
    { qid: "q3", lab: "Google", status: "failed", failed_arm: "baseline", peers_shown: { old: ["Claude"], new: ["Claude"] } },
  ];
  const peers = { old: () => [{ label: "A", text: "aaaa" }, { label: "B", text: "bb" }], new: () => [{ label: "A", text: "cccccc" }] };
  const d = describeSubstudy(rows, peers, ["old", "new"]);
  assert.equal(d.instances, 3);
  assert.equal(d.different_set_instances, 1);
  assert.equal(d.same_set_instances, 2);
  assert.deepEqual(d.peer_count.old, { mean: 2.333, min: 1, max: 4 });
  assert.equal(d.median_peer_chars.old, 3);
  assert.equal(d.median_peer_chars.new, 6);
  assert.deepEqual(d.median_revision_chars, { placebo: 11, old: 35, new: 21 });
});

test("[D2-5] the run day: 13 Dec is 30 days; any other day is flagged with the real age", () => {
  assert.deepEqual(runDayCheck([{ date: "2026-12-13T09:00:00Z" }, { date: "2026-12-14T01:00:00Z" }]), { run_day: "2026-12-13", old_answers_age_days: 30, off_day: false, consequence: null });
  const late = runDayCheck([{ date: "2026-12-15T09:00:00Z" }]);
  assert.equal(late.old_answers_age_days, 32);
  assert.equal(late.off_day, true);
  assert.match(late.consequence, /32 days old, not 30/);
  assert.match(d2Markdown(null, late).join("\n"), /Run day \(Deviation D2\(3\)\)/);
  assert.equal(runDayCheck([]), null);
});
