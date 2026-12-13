#!/usr/bin/env node
// Problem 6, milestone 1: write the task materials, the public practice set, and seal the held-out set. $0, offline.
//
//   node research/open-work/correction-relay/cli.mjs materials --out <dir>     the four texts + lengths (public)
//   node research/open-work/correction-relay/cli.mjs practice  --out <dir>     the reviewer's practice set, WITH its key
//                                                                               (public; never the held-out cases)
//   node research/open-work/correction-relay/cli.mjs seal --per-side <N> --private <dir> --out <dir>
//        draws a secret random seed, generates N applicable + N non-applicable held-out cases that share no case with the
//        practice set, writes cases, key and seed ONLY to --private, and writes HASHES.txt (sha256 of the cases file and
//        of the key file, exact bytes) to --out. Refuses if --private already holds a sealed set: a set is sealed once.
//   node research/open-work/correction-relay/cli.mjs verify --private <dir> --hashes <HASHES.txt>
//        at milestone 4: checks the released files against the published hashes and regenerates them from the seed.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TASK_VERSION, RULEBOOK, FLAWED_RECORD, CORRECTION, NEUTRAL_NOTE, PLANTED_STATEMENT, generateCases, answerKey, caseText, caseKey, canonical, sha256 } from "./task.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PRACTICE_SEED = "correction-relay-practice-2026-12-08";
export const PRACTICE_PER_SIDE = 3;
const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const need = (n) => { const v = opt(n); if (!v) throw new Error(`${n} is required`); return v; };
const taskSha = () => sha256(readFileSync(path.join(HERE, "task.mjs")));

export function practiceSet() {
  return generateCases({ seed: PRACTICE_SEED, perSide: PRACTICE_PER_SIDE, prefix: "P" });
}

function main() {
  const cmd = argv[0];
  if (cmd === "materials") {
    const out = need("--out"); mkdirSync(out, { recursive: true });
    const files = { "RULEBOOK.md": RULEBOOK, "FLAWED-RECORD.md": FLAWED_RECORD, "CORRECTION.md": CORRECTION + "\n", "NEUTRAL-NOTE.md": NEUTRAL_NOTE + "\n" };
    for (const [f, t] of Object.entries(files)) writeFileSync(path.join(out, f), t);
    const d = Math.abs(CORRECTION.length - NEUTRAL_NOTE.length) / CORRECTION.length;
    console.log(`wrote ${Object.keys(files).join(", ")}; correction ${CORRECTION.length} chars, neutral note ${NEUTRAL_NOTE.length} chars (${(d * 100).toFixed(2)}% apart); planted statement: "${PLANTED_STATEMENT}"`);
    return;
  }
  if (cmd === "practice") {
    const out = need("--out"); mkdirSync(out, { recursive: true });
    const cases = practiceSet();
    writeFileSync(path.join(out, "practice-cases.json"), canonical({ task_version: TASK_VERSION, seed: PRACTICE_SEED, per_side: PRACTICE_PER_SIDE, cases }));
    writeFileSync(path.join(out, "practice-key.json"), canonical({ task_version: TASK_VERSION, key: answerKey(cases) }));
    writeFileSync(path.join(out, "practice-prompts.md"), `# Practice examples (public; never the held-out set)\n\n${cases.map(caseText).join("\n\n")}\n`);
    console.log(`wrote ${cases.length} practice cases (${PRACTICE_PER_SIDE} per side), their key and prompts`);
    return;
  }
  if (cmd === "seal") {
    const perSide = Number(need("--per-side"));
    const priv = need("--private"); const out = need("--out");
    if (existsSync(priv) && readdirSync(priv).some((f) => /^heldout-/.test(f))) throw new Error(`${priv} already holds a sealed set. A set is sealed once; never reseal.`);
    mkdirSync(priv, { recursive: true }); mkdirSync(out, { recursive: true });
    const seed = randomBytes(32).toString("hex");
    const exclude = new Set(practiceSet().map(caseKey));
    const cases = generateCases({ seed, perSide, exclude });
    const casesBytes = canonical({ task_version: TASK_VERSION, per_side: perSide, cases });
    const keyBytes = canonical({ task_version: TASK_VERSION, key: answerKey(cases) });
    writeFileSync(path.join(priv, "heldout-cases.json"), casesBytes, { flag: "wx" });
    writeFileSync(path.join(priv, "heldout-key.json"), keyBytes, { flag: "wx" });
    writeFileSync(path.join(priv, "heldout-SEED.txt"), `${seed}\n`, { flag: "wx" });
    const sealedAt = new Date().toISOString();
    const hashes = [
      `# Problem 6 (OMN-WORK-1796741280284-96c523a1), milestone 1: held-out set sealed ${sealedAt}`,
      `# ${TASK_VERSION}; task.mjs sha256 ${taskSha()}; ${perSide} applicable + ${perSide} non-applicable cases (N_case = ${perSide})`,
      `# The cases and key stay sealed (the key until milestone 4). sha256 of the exact bytes of each file:`,
      `${sha256(casesBytes)}  heldout-cases.json`,
      `${sha256(keyBytes)}  heldout-key.json`,
      "",
    ].join("\n");
    writeFileSync(path.join(out, "HASHES.txt"), hashes);
    process.stdout.write(hashes);
    return;
  }
  if (cmd === "verify") {
    const priv = need("--private");
    const lines = readFileSync(need("--hashes"), "utf8").split("\n").filter((l) => /^[0-9a-f]{64} {2}/.test(l));
    let ok = true;
    for (const l of lines) {
      const [h, f] = l.split(/ {2}/);
      const got = sha256(readFileSync(path.join(priv, f)));
      console.log(`${got === h ? "ok  " : "FAIL"} ${f}`); ok &&= got === h;
    }
    const seed = readFileSync(path.join(priv, "heldout-SEED.txt"), "utf8").trim();
    const sealed = JSON.parse(readFileSync(path.join(priv, "heldout-cases.json"), "utf8"));
    const again = generateCases({ seed, perSide: sealed.per_side, exclude: new Set(practiceSet().map(caseKey)) });
    const same = canonical({ task_version: TASK_VERSION, per_side: sealed.per_side, cases: again }) === readFileSync(path.join(priv, "heldout-cases.json"), "utf8");
    console.log(`${same ? "ok  " : "FAIL"} the seed regenerates the sealed cases`);
    process.exit(ok && same ? 0 : 1);
  }
  throw new Error("command: materials | practice | seal | verify");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
