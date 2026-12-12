// register-verifier CLI (PR #203; Grok Bot r14 2B N1/N2, fault case FC-P1). Dry runs only: nothing is written.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { FRESHNESS_VERIFIER } from "./lib/freshness-001-verifier.mjs";
import { RELAY_AUDIT_VERIFIER } from "./lib/relay-audit-verifier.mjs";
const run = (...a) => spawnSync(process.execPath, ["scripts/open-work-curator.mjs", "register-verifier", ...a], { encoding: "utf8" });
test("freshness-001 dry run prints exactly FRESHNESS_VERIFIER", () => {
  const r = run("freshness-001"); assert.equal(r.status, 0);
  const body = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
  assert.deepEqual(body, JSON.parse(JSON.stringify(FRESHNESS_VERIFIER)));
});
test("an unknown id is refused with the list of known verifiers", () => {
  for (const id of ["freshness-002", "FRESHNESS-001"]) { const r = run(id); assert.equal(r.status, 1); assert.match(r.stderr + r.stdout, /known verifiers: crux-reask, freshness-001/); }
});
test("FC-P1: prototype-named ids are refused (failed before the Object.hasOwn fix)", () => {
  for (const id of ["toString", "constructor", "valueOf", "__proto__", "hasOwnProperty"]) { const r = run(id); assert.equal(r.status, 1, id); assert.match(r.stderr + r.stdout, /known verifiers/); }
});
test("crux-reask still dry-runs", () => { const r = run("crux-reask"); assert.equal(r.status, 0); assert.match(r.stdout, /register verifier crux-reask/); });
test("relay-audit-001 dry run prints exactly RELAY_AUDIT_VERIFIER (2026-12-09)", () => {
  const r = run("relay-audit-001"); assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))), JSON.parse(JSON.stringify(RELAY_AUDIT_VERIFIER)));
});
