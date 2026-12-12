// TEST-ONLY synthetic verifier test-sum-001: pass when the items sum to at least 40.
export const THRESHOLD = 40;
export function score(items) {
  const total = items.reduce((a, b) => a + b, 0);
  return { result: total >= THRESHOLD ? "pass" : "fail", total, count: items.length };
}
