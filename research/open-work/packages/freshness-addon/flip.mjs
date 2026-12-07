// Exact one-sided sign-flip (randomisation) test on per-question net scores. $0, deterministic.
// H0: each question's net score is symmetric about 0. p = P(sum of randomly signed |d| >= observed sum), all 2^n sign
// patterns counted exactly (meet in the middle), so no Monte Carlo seed enters the verdict.
export function flipTestExact(d, eps = 1e-9) {
  const x = d.map((v) => Math.abs(v)); const n = x.length; const obs = d.reduce((a, b) => a + b, 0);
  if (n === 0) return { p: 1, obs, n };
  if (n > 34) throw new Error("exact flip test supports at most 34 questions; use flipTestMC");
  const h = Math.floor(n / 2), A = x.slice(0, h), B = x.slice(h);
  const sums = (arr) => { let s = [0]; for (const v of arr) { const t = new Array(s.length * 2); for (let i = 0; i < s.length; i++) { t[2 * i] = s[i] + v; t[2 * i + 1] = s[i] - v; } s = t; } return s; };
  const SA = sums(A), SB = sums(B).sort((a, b) => a - b);
  let count = 0; const NB = SB.length;
  for (const a of SA) { // count b with a + b >= obs - eps
    let lo = 0, hi = NB; const need = obs - eps - a;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (SB[mid] >= need) hi = mid; else lo = mid + 1; }
    count += NB - lo;
  }
  return { p: count / (SA.length * NB), obs, n };
}
export function flipTestMC(d, iters = 200000, seed = 12345) {
  let s = seed >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const obs = d.reduce((a, b) => a + b, 0); let c = 0;
  for (let i = 0; i < iters; i++) { let t = 0; for (const v of d) t += rnd() < 0.5 ? v : -v; if (t >= obs - 1e-9) c++; }
  return { p: (c + 1) / (iters + 1), obs, n: d.length };
}
export function signTest(first, second) { // exact one-sided P(X >= first), X ~ Bin(first+second, 1/2)
  const n = first + second; if (!n) return 1; let p = 0, c = 1; // c = C(n,0)
  const lg = []; let logc = 0; const terms = [];
  for (let i = 0; i <= n; i++) { if (i > 0) logc += Math.log(n - i + 1) - Math.log(i); terms.push(logc - n * Math.log(2)); }
  for (let i = first; i <= n; i++) p += Math.exp(terms[i]);
  return Math.min(1, p);
}
