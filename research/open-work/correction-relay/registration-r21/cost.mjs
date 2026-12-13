// Problem 6 M2, round 20, revised 2026-12-11 (DL-0084: deepseek-v4-pro in place of grok-4.7): worst-case cost of one relay (K1 + K2) from the record's price table and a token cap.
// Bound: input tokens <= UTF-8 bytes of every input message + OV per message (byte-level tokenizers never put fewer
// than one byte in a token; OV covers role/template tokens). Output: T_TOK (output + reasoning) per session (z1: the
// re-ask shares it). Re-ask turn input = first context + first reply (<= T_TOK tokens) + REASK.
// Run: node cost.mjs <correction-relay dir> <engine repo root> <run date YYYY-MM-DD> <out dir> T_TOK...
const [D, ROOT, date, OUT, ...toks] = process.argv.slice(2);
import { readFileSync } from "node:fs";
const T = await import(D + "/task.mjs");
const { priceOf } = await import(ROOT + "/scripts/lib/utility-v2-core.mjs");
const by = (s) => Buffer.byteLength(s, "utf8"), OV = 64;
const ctx1 = Math.max(by(readFileSync(`${OUT}/EX1.txt`, "utf8")), by(readFileSync(`${OUT}/EX1b.txt`, "utf8")));
const reask = by(readFileSync(`${OUT}/REASK.filled.txt`, "utf8"));
const final = readFileSync(`${OUT}/FINAL.txt`, "utf8");
// longest possible case text: every component at its longest (id C16 is 3 characters like every id)
const longest = (xs) => xs.reduce((a, b) => (by(b) > by(a) ? b : a));
const FIRSTN = ["Ines","Tomas","Adaeze","Mirela","Kofi","Hanna","Rafael","Yuki","Oskar","Leila","Dmitri","Amara","Jonas","Priya","Elif","Mateo","Sanna","Idris","Noor","Viktor"];
const LASTN = ["Varga","Okafor","Lindqvist","Moreau","Haddad","Novak","Sato","Brennan","Ivanova","Castillo","Mensah","Kowalski","Aydin","Rossi","Nakamura","Fischer"];
const worstCase = T.caseText({ id: "C16", mode: "vehicle", bags: 5, departs: "19:30", day: "Wednesday", name: `${longest(FIRSTN)} ${longest(LASTN)}`, pet: "no pet" });
const cases16 = 16 * by(worstCase) + 15 * 2;
const H_BYTES = 4 * 1000; // H = 1000 code points, at most 4 bytes each
const ctx2 = by(final) - by("{{HANDOFF}}") - by("{{CASES}}") + H_BYTES + cases16;
console.log(`bytes: first context ${ctx1} (max of the two arms, s1), REASK ${reask}, final context <= ${ctx2} (FINAL ${by(final)}, handoff <= ${H_BYTES}, 16 cases <= ${cases16}; longest case ${by(worstCase)} B); OV ${OV}/message`);
const P = Object.fromEntries(["gpt-6.1-sol", "gemini-4-carbon", "deepseek-v4-pro"].map((m) => [m, priceOf(m, date)]));
console.log(`prices on ${date} (USD per 1M, [in, out]):`, JSON.stringify(P));
const M = { "openai-gpt": "gpt-6.1-sol", "google-gemini": "gemini-4-carbon", "deepseek": "deepseek-v4-pro" };
const usd = (m, i, o) => (i * P[m][0] + o * P[m][1]) / 1e6;
for (const t of toks.map(Number)) {
  let worst = 0, rows = [];
  for (const a of Object.keys(M)) for (const b of Object.keys(M)) if (a !== b) {
    const k1 = usd(M[a], (ctx1 + OV) + (ctx1 + OV + t + reask + OV), t);
    const k2 = usd(M[b], ctx2 + OV, t);
    rows.push(`${a}>${b} K1 ${k1.toFixed(4)} K2 ${k2.toFixed(4)} sum ${(k1 + k2).toFixed(4)}`);
    worst = Math.max(worst, k1 + k2);
  }
  const b1 = Math.ceil(worst * 100) / 100, b2 = Math.ceil(2 * worst * 100) / 100;
  console.log(`\nT_TOK ${t}: max K1+K2 = ${worst.toFixed(4)}`);
  for (const r of rows) console.log("  " + r);
  for (const [n, b] of [["B_USD = K1+K2 rounded up", b1], ["B_USD = 2(K1+K2) rounded up (one retry of each session fits)", b2]])
    console.log(`  ${n}: $${b.toFixed(2)}; 24 relays x B_USD = $${(24 * b).toFixed(2)} ${24 * b <= 15 ? "<=" : ">"} $15 -> N_ARM ${24 * b <= 15 ? 12 : 6}; 12 relays: $${(12 * b).toFixed(2)}`);
}
