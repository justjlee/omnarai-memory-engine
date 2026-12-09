import { test } from "node:test"; import assert from "node:assert/strict";
import { flipTestExact, flipTestMC, signTest } from "./flip.mjs";
test("exact flip matches brute force on small n", () => {
  const d = [0.2, -0.4, 0.6, 0.6, 1, -0.2, 0.4, 0, 0.2];
  let c = 0, N = 1 << d.length; const obs = d.reduce((a, b) => a + b, 0);
  for (let m = 0; m < N; m++) { let t = 0; d.forEach((v, i) => (t += (m >> i) & 1 ? -Math.abs(v) : Math.abs(v))); if (t >= obs - 1e-9) c++; }
  assert.equal(flipTestExact(d).p, c / N);
});
test("exact flip agrees with Monte Carlo at n=24", () => {
  const d = Array.from({ length: 24 }, (_, i) => ((i * 7) % 11) / 10 - 0.3);
  const e = flipTestExact(d).p, m = flipTestMC(d, 400000).p; assert.ok(Math.abs(e - m) < 0.004, `${e} vs ${m}`);
});
test("sign test matches the registered thresholds (19 of 24 needed at alpha/8)", () => {
  assert.ok(signTest(19, 5) < 0.05 / 8); assert.ok(!(signTest(18, 6) < 0.05 / 8)); assert.ok(Math.abs(signTest(19, 5) - 0.0033) < 0.0001);
});
