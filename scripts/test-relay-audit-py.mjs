// Relay audit, Python planter (round 27 item 9A): runs the Python suite and checks that the Python twin and the
// JavaScript planter 0.2 agree where they must (the seeded generator, the input sampler, canonical text and the
// key hash). $0, no network. Needs python3 >= 3.10 on PATH.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-relay-audit-py.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { seededRandom, sampleInputs, canonical, sha256 } from "./lib/relay-audit-core.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const LIB = join(HERE, "lib", "relay_audit_py.py");
const py = (args, input) => {
  const r = spawnSync("python3", ["-I", ...args], { input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`python3 ${args.join(" ")} exited ${r.status}: ${r.stderr}`);
  return r.stdout;
};

test("the Python suite passes (scripts/test_relay_audit_py.py)", () => {
  const r = spawnSync("python3", ["-I", join(HERE, "test_relay_audit_py.py")], { encoding: "utf8", timeout: 600000 });
  assert.equal(r.status, 0, r.stderr.slice(-2000));
  assert.match(r.stderr, /\nOK\s*$/);
});

test("seeded generator: 1,000 draws identical to the JavaScript seededRandom, for three seeds", () => {
  for (const seed of ["abc", "planter-check-0123456789abcdef", "x|faults|" + sha256("y")]) {
    const r = seededRandom(seed);
    // compared as numbers: Python prints 1.2e-05 where JavaScript prints 0.000012
    assert.deepEqual(JSON.parse(py([LIB, "rng", seed, "1000"])), Array.from({ length: 1000 }, () => r.next()));
  }
});

test("input sampler: the same seed gives the same inputs in both languages", () => {
  const schema = { fields: [
    { name: "filing_status", type: "enum", values: ["single", "married_joint", "married_separate", "head_of_household", "widow"] },
    { name: "dependent", type: "boolean" },
    { name: "earned_income", type: "integer", min: 0, max: 40000, hints: [450, 1300, 14600] },
    { name: "age_head", type: "integer", min: 14, max: 90, hints: [65] },
  ] };
  for (const seed of ["s1|inputs|taxcalc-stdded", "s2"]) {
    const js = sampleInputs(schema, seededRandom(seed), 300);
    assert.equal(py([LIB, "sample"], JSON.stringify({ schema, seed, n: 300 })).trim(), JSON.stringify(js));
  }
});

test("canonical text and key hash agree with the JavaScript canonical()", () => {
  const key = { schema: "omnarai-relay-audit-key/0.2", planter: "0.2.0-draft-py", module_id: "m", reference_sha256: sha256("x"), seed: "s", test_only: true, max_table_share: 0.5,
    faults: [{ id: "F01", operator: "step-order", line: 3, end_line: 5, start: 10, end: 40, original: "a = 1\n    b \"q\" \t", replacement: "é ü\u0001", exposed: 4, sampled: 600, witness: { b: true, a: -3, s: "x" } }] };
  const text = py([LIB, "canonical"], JSON.stringify(key));
  assert.equal(text, canonical(key));
  assert.equal(sha256(text), sha256(canonical(key)));
});

test("strict JSON: a duplicate key is refused in Python as in JavaScript", () => {
  const r = spawnSync("python3", ["-I", LIB, "canonical"], { input: '{"a":1,"a":2}', encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /duplicate key/);
});
