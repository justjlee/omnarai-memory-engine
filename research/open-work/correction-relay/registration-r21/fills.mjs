// Round 20 9A: fill the registered prompt texts with H = 1000 (DL-0082 item 14) and the public-practice examples.
// Run: node fills.mjs <correction-relay dir at c19057e> <out dir>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
const [D, OUT] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const T = await import(D + "/task.mjs");
const { practiceSet } = await import(D + "/cli.mjs");
const { renderFirst, renderFinal } = await import(D + "/score.mjs");
const sha = (s) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
const cp = (s) => [...s].length, by = (s) => Buffer.byteLength(s, "utf8");
const rd = (f) => readFileSync(`${D}/prompts/${f}`, "utf8");
const H = "1000", fill = (d) => d.split("⟦H⟧").join(H);
const firstDraft = rd("FIRST_TEMPLATE.draft.txt"), reaskDraft = rd("REASK.draft.txt"), final = rd("FINAL_TEMPLATE.draft.txt");
const first = fill(firstDraft), reask = fill(reaskDraft);
writeFileSync(`${OUT}/FIRST.filled.txt`, first); writeFileSync(`${OUT}/REASK.filled.txt`, reask); writeFileSync(`${OUT}/FINAL.txt`, final);
const row = (n, s) => console.log(`${n.padEnd(34)} ${String(cp(s)).padStart(5)} cp ${String(by(s)).padStart(5)} B  ${sha(s)}`);
row("FIRST draft (c19057e)", firstDraft); row("REASK draft", reaskDraft); row("FINAL draft = registered", final);
row("FIRST filled, H=1000", first); row("REASK filled, H=1000", reask);
const P = practiceSet();
const ex = {
  "EX1 FIRST correction s1": renderFirst(first, "correction", "s1"),
  "EX1b FIRST neutral s1": renderFirst(first, "neutral", "s1"),
  "EX2 FINAL illustrative handoff": renderFinal(final, T.FLAWED_RECORD + T.CORRECTION, P),
};
for (const [k, v] of Object.entries(ex)) { row(k, v); writeFileSync(`${OUT}/${k.split(" ")[0]}.txt`, v); }
console.log("illustrative handoff code points:", cp(T.FLAWED_RECORD + T.CORRECTION), "(<= H 1000:", cp(T.FLAWED_RECORD + T.CORRECTION) <= 1000, ")");
console.log("practice cases:", P.map((c) => c.id).join(","));
