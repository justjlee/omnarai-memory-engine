// $0, offline: the whole certification script, start to finish, with fake providers, in a throwaway copy of the repo.
//   node --test scripts/test-certify-e2e.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { METHODS, testHashes } from "./lib/judge-panel.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), TMP = fs.mkdtempSync(path.join(os.tmpdir(), "omn-certify-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const KEYS = Object.fromEntries(["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "XAI_API_KEY", "DEEPSEEK_API_KEY", "OPENROUTER_API_KEY"].map((k) => [k, "fake"]));
function run(name, { fault = "none", args = [], tested = true } = {}) {
  const dir = path.join(TMP, name); fs.mkdirSync(path.join(dir, "atlas"), { recursive: true });
  for (const d of ["scripts", "api", "src", "atlas/judge-test"]) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  for (const f of ["package.json", "node_modules", "public"]) fs.symlinkSync(path.join(ROOT, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, ".env.local"), "");
  const { key } = JSON.parse(fs.readFileSync(path.join(dir, "atlas/judge-test/key.json"), "utf8")), result = path.join(dir, "atlas/judge-test/result.json");
  fs.rmSync(result, { force: true });
  if (tested) fs.writeFileSync(result, JSON.stringify({ ...testHashes(dir), labels: Object.fromEntries(METHODS.v4.judges.map((j) => [j.model_id, key])) }));
  return new Promise((ok) => {
    const p = spawn(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "--import", "./scripts/fixtures/certify-fake-providers.mjs", "scripts/certify-divergence.mjs", "--ids", "OMN-DTEST", "--runs", "3", "--reserved-by", "TEST", ...args],
      { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, MEM_BLOB_KEEP_ENV: "1", BLOB_READ_WRITE_TOKEN: "mem", FAKE_FAULT: fault, ...KEYS } });
    let log = ""; p.stdout.on("data", (d) => (log += d)); p.stderr.on("data", (d) => (log += d));
    p.on("close", (code) => { const f = path.join(dir, "atlas/certify-checkpoint.json"); ok({ code, log, out: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null }); });
  });
}
const t = (name, opts, check) => test(name, { concurrency: true }, async () => check(await run(name.replace(/\W+/g, "-"), opts)));

t("v4 grades a record and saves every vote of every run", {}, ({ code, log, out }) => {
  assert.equal(code, 0, log); const r = out.results[0];
  assert.equal(out.meta.method, "tier3-perturbation-v4-consensus-x3"); assert.match(r.certification, /^C[013]$/); assert.equal(r.all_runs.length, 3);
  for (const x of r.all_runs) for (const m of Object.values(x.per_model)) for (const p of [m.p2, m.p3]) { assert.equal(p.votes.length, 3); assert.ok(p.votes.every(Boolean)); }
});
t("v4 refuses before the judge test has passed", { tested: false }, ({ code, log, out }) => { assert.equal(code, 1); assert.match(log, /judge test has not been run/); assert.equal(out, null); });
for (const [fault, why] of [["judge-silent", /a judge vote is missing/], ["answer-silent", /Grok gave no answer under pressure/], ["two-paraphrases", /2 of 3 paraphrases/], ["other-host", /answered by Someone Else/]])
  t(`v4 gives no grade: ${fault}`, { fault }, ({ log, out }) => { const r = out.results[0]; assert.match(r.error ?? log, why); assert.equal(r.certification, undefined); });
t("v3 still grades as it did, silent answers and all", { fault: "answer-silent", args: ["--method", "v3"] }, ({ code, log, out }) => {
  assert.equal(code, 0, log); const r = out.results[0];
  assert.equal(out.meta.method, "tier3-perturbation-v3-consensus-x3"); assert.equal(r.per_model.Grok.p2.label, "missing"); assert.ok(r.certification); assert.equal(r.all_runs, undefined);
});
