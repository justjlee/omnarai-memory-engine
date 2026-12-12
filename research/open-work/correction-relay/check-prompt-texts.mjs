// Problem 6 (OMN-WORK-1796741280284-96c523a1), milestone 2: a $0 check that the three registered prompt texts are the
// drafted texts with ONE value filled in, and that value is the registered h_chars. DRAFT, round 17 relay.
//
// Why (Claude chat, round 17 9A part 3, OMN-FP-1796845546620-b0b6f00c, findings P6-TM1 and P6-TM2): score.mjs binds
// the FIRST template by its sha256, but not the limit the text states. A FIRST filled with 400 while h_chars says 600
// scores; so does a FIRST whose blank was never filled. REASK is not bound by score.mjs at all. This script closes both
// without changing score.mjs, whose sha256 (7c1f752a...) is pinned for the registration.
//
// It checks, and refuses on any failure (exit 1):
//   - each drafted text (FIRST, REASK) holds the blank ⟦H⟧ at least once, and FINAL holds none;
//   - each filled text equals its drafted text with every ⟦H⟧ replaced by h_chars's exact digits, and nothing else;
//   - no filled text (FIRST, REASK, FINAL) holds ⟦ or ⟧;
//   - FIRST holds {{RECORD}}, {{NOTE}}, {{SOURCE}} once each and no other {{NAME}}; FINAL holds {{HANDOFF}} and {{CASES}}
//     once each and no other; REASK holds no {{NAME}} (score.mjs checkTemplate's rule);
//   - sha256(filled FIRST) = inputs.first_template_sha256, sha256(FINAL) = inputs.final_template_sha256 and
//     sha256(filled REASK) = --reask-sha256. All three are REQUIRED (round 18: Claude chat P6-CK1/CK2, Antigravity
//     NOTE-1): a missing hash is refused, never skipped. The command line refuses an unknown flag, a flag given twice,
//     and a flag with no value (Antigravity NOTE-2).
// A limit stated in a drafted text other than through ⟦H⟧ (P6-CK3) cannot be found by bytes alone: the registration
// binds the drafts by hash and the M2 reviewer reads them for it.
// It prints the sha256 of every text. It reads files only; it calls no model and touches no sealed file.
//
// Usage: node check-prompt-texts.mjs --inputs <curator-inputs.json> --first-draft <f> --first <f> --reask-draft <f>
//          --reask <f> --final <f> --reask-sha256 <hex>
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { checkTemplate, parseStrictJSON, utf8 } from "./score.mjs";

export const BLANK = "⟦H⟧"; // ⟦H⟧
const sha = (b) => createHash("sha256").update(b).digest("hex");

/** texts: { firstDraft, first, reaskDraft, reask, final } as strings; h: the h_chars string; reg: registered hashes. */
export function checkPromptTexts({ texts, h, reg = {} }) {
  const problems = [];
  const t = texts || {};
  if (typeof h !== "string" || !/^[1-9][0-9]{0,6}$/.test(h)) problems.push(`h_chars ${JSON.stringify(h)} is not a positive integer string`);
  for (const k of ["firstDraft", "first", "reaskDraft", "reask", "final"]) if (typeof t[k] !== "string") problems.push(`${k} is missing`);
  if (problems.length) return { ok: false, problems, sha256: {} };
  for (const [k, d] of [["FIRST", t.firstDraft], ["REASK", t.reaskDraft]]) if (!d.includes(BLANK)) problems.push(`the drafted ${k} holds no ${BLANK} blank`);
  if (t.final.includes(BLANK)) problems.push(`FINAL holds the ${BLANK} blank; it must state no limit`);
  for (const [k, d, f] of [["FIRST", t.firstDraft, t.first], ["REASK", t.reaskDraft, t.reask]]) {
    if (f !== d.split(BLANK).join(h)) problems.push(`the filled ${k} is not the drafted ${k} with every ${BLANK} replaced by h_chars ${h} (P6-TM1)`);
  }
  for (const [k, f] of [["FIRST", t.first], ["REASK", t.reask], ["FINAL", t.final]]) if (/[⟦⟧]/.test(f)) problems.push(`the filled ${k} still holds ⟦ or ⟧ (P6-TM2)`);
  const tpl = (f, names, what) => { try { checkTemplate(f, names, what); } catch (e) { problems.push(e.message); } };
  tpl(t.first, ["RECORD", "NOTE", "SOURCE"], "FIRST");
  tpl(t.final, ["HANDOFF", "CASES"], "FINAL");
  tpl(t.reask, [], "REASK");
  const sha256 = { first_draft: sha(t.firstDraft), first: sha(t.first), reask_draft: sha(t.reaskDraft), reask: sha(t.reask), final: sha(t.final) };
  const HEX = /^[0-9a-f]{64}$/;
  for (const [k, what] of [["first_template_sha256", "inputs.first_template_sha256"], ["final_template_sha256", "inputs.final_template_sha256"], ["reask_sha256", "--reask-sha256"]]) {
    if (!HEX.test(reg[k] ?? "")) problems.push(`${what} is required (64 lowercase hex), got ${JSON.stringify(reg[k] ?? null)} (P6-CK1/CK2)`);
  }
  if (reg.first_template_sha256 && reg.first_template_sha256 !== sha256.first) problems.push(`sha256(filled FIRST) ${sha256.first} is not the registered first_template_sha256 ${reg.first_template_sha256}`);
  if (reg.final_template_sha256 && reg.final_template_sha256 !== sha256.final) problems.push(`sha256(FINAL) ${sha256.final} is not the registered final_template_sha256 ${reg.final_template_sha256}`);
  if (reg.reask_sha256 && reg.reask_sha256 !== sha256.reask) problems.push(`sha256(filled REASK) ${sha256.reask} is not the registered REASK sha256 ${reg.reask_sha256}`);
  return { ok: problems.length === 0, problems, sha256 };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const argv = process.argv.slice(2);
  const FLAGS = ["--inputs", "--first-draft", "--first", "--reask-draft", "--reask", "--final", "--reask-sha256"];
  const opts = {};
  try {
    for (let i = 0; i < argv.length; i += 2) {
      const k = argv[i], v = argv[i + 1];
      if (!FLAGS.includes(k)) throw new Error(`unknown argument ${JSON.stringify(k)}`);
      if (Object.hasOwn(opts, k)) throw new Error(`${k} given twice`);
      if (v === undefined || v === "" || v.startsWith("--")) throw new Error(`${k} has no value`);
      opts[k] = v;
    }
    const val = (k) => opts[k] ?? null;
    const need = (k) => { const v = val(k); if (!v) throw new Error(`pass ${k} <file>`); return v; };
    const read = (k) => utf8(readFileSync(need(k)), k);
    const inputs = parseStrictJSON(read("--inputs"), "curator inputs");
    const texts = { firstDraft: read("--first-draft"), first: read("--first"), reaskDraft: read("--reask-draft"), reask: read("--reask"), final: read("--final") };
    const r = checkPromptTexts({ texts, h: inputs.h_chars, reg: { first_template_sha256: inputs.first_template_sha256, final_template_sha256: inputs.final_template_sha256, reask_sha256: val("--reask-sha256") } });
    for (const [k, v] of Object.entries(r.sha256)) console.log(`${k.padEnd(12)} ${v}`);
    if (!r.ok) { for (const p of r.problems) console.error(`REFUSED: ${p}`); process.exitCode = 1; } else console.log(`OK: FIRST and REASK state h_chars ${inputs.h_chars}; no blank left; placeholders as registered.`);
  } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }
}
