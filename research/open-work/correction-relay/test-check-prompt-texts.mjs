// Tests for check-prompt-texts.mjs (Problem 6, M2). $0: reads the drafted texts in prompts/, calls nothing.
// Run: node --test research/open-work/correction-relay/test-check-prompt-texts.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkPromptTexts, BLANK } from "./check-prompt-texts.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(HERE, "prompts", f), "utf8");
const sha = (s) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
const firstDraft = read("FIRST_TEMPLATE.draft.txt"), final = read("FINAL_TEMPLATE.draft.txt"), reaskDraft = read("REASK.draft.txt");
const fill = (d, h) => d.split(BLANK).join(h);
const good = (h = "400") => ({ firstDraft, first: fill(firstDraft, h), reaskDraft, reask: fill(reaskDraft, h), final });

test("P1 the drafted texts in prompts/: FINAL and REASK are Claude chat's round 17 9A texts byte for byte; FIRST carries Kimi's K-A R1+R2 (round 19)", () => {
  assert.equal(sha(firstDraft), "5dfcbccc4d08058f7ad6449fd3fba4d209671122a83f444111ecd0cec72d380f", "was 29f6129f before Kimi K-A R1+R2");
  assert.equal(sha(final), "4df65512d1c818a6b652d113b1dd6e6acd0ecc614ed917d919954afe3090f7bc");
  assert.equal(sha(reaskDraft), "59efb72e8440ca41eca9bfa06edce82599f1034de1cbaac110f65ecc2f482644");
  assert.equal(sha(fill(firstDraft, "400")), "add60a69c90525cbc12451ae1aa4846b22dd403bc50de227848c364c7c7fdda2", "FIRST filled with 400 (was 6667dc8a before R1+R2)");
  assert.equal(sha(fill(reaskDraft, "400")), "b0c60d48885e08687c7a58e892d4103f5a951699f3747ba1318c355529e04458", "REASK filled with 400, as 9A part 2 reports");
});

test("P2 correctly filled texts pass, and the registered hashes are checked", () => {
  const r = checkPromptTexts({ texts: good(), h: "400", reg: { first_template_sha256: sha(fill(firstDraft, "400")), final_template_sha256: sha(final), reask_sha256: sha(fill(reaskDraft, "400")) } });
  assert.deepEqual(r.problems, []); assert.equal(r.ok, true);
  const wrongReg = checkPromptTexts({ texts: good(), h: "400", reg: { first_template_sha256: "0".repeat(64) } });
  assert.ok(wrongReg.problems.some((p) => /not the registered first_template_sha256/.test(p)));
});

test("P6-TM1 (Claude chat) a FIRST filled with 400 while h_chars is 600 is refused; so is a REASK filled with another value", () => {
  const r = checkPromptTexts({ texts: good("400"), h: "600" });  // (no registered hashes: refused for those too)
  assert.equal(r.ok, false); assert.ok(r.problems.some((p) => /filled FIRST .*h_chars 600 \(P6-TM1\)/.test(p)), JSON.stringify(r.problems));
  const mixed = checkPromptTexts({ texts: { ...good("600"), reask: fill(reaskDraft, "400") }, h: "600" });
  assert.ok(mixed.problems.some((p) => /filled REASK/.test(p)));
  const once = checkPromptTexts({ texts: { ...good("600"), reask: reaskDraft.replace(BLANK, "600") }, h: "600" });
  assert.ok(once.problems.some((p) => /filled REASK/.test(p)), "every blank, not just the first");
});

test("P6-TM2 (Claude chat) a FIRST whose blank was never filled is refused", () => {
  const r = checkPromptTexts({ texts: { ...good(), first: firstDraft }, h: "400" });
  assert.ok(r.problems.some((p) => /P6-TM2/.test(p)));
  assert.ok(r.problems.some((p) => /P6-TM1/.test(p)));
});

test("P3 placeholders: a FIRST missing {{SOURCE}}, a FINAL with an extra {{NAME}}, a REASK with a placeholder are refused; FINAL must hold no blank", () => {
  const noSource = fill(firstDraft, "400").replace("{{SOURCE}}", "");
  assert.ok(checkPromptTexts({ texts: { ...good(), firstDraft: firstDraft.replace("{{SOURCE}}", ""), first: noSource }, h: "400" }).problems.some((p) => /\{\{SOURCE\}\} exactly once/.test(p)));
  assert.ok(checkPromptTexts({ texts: { ...good(), final: final + "{{RECORD}}\n" }, h: "400" }).problems.some((p) => /unknown placeholder \{\{RECORD\}\}/.test(p)));
  assert.ok(checkPromptTexts({ texts: { ...good(), reaskDraft: reaskDraft + "{{NOTE}}", reask: fill(reaskDraft, "400") + "{{NOTE}}" }, h: "400" }).problems.some((p) => /unknown placeholder \{\{NOTE\}\}/.test(p)));
  assert.ok(checkPromptTexts({ texts: { ...good(), final: final + BLANK }, h: "400" }).problems.some((p) => /FINAL holds the/.test(p)));
  assert.ok(checkPromptTexts({ texts: good(), h: "0400" }).problems.some((p) => /not a positive integer string/.test(p)));
});

test("P4 the command line: exit 0 on good texts, exit 1 with REFUSED on P6-TM1", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "p6pt-"));
  const w = (n, s) => { const f = path.join(dir, n); writeFileSync(f, s); return f; };
  const inputs = (h) => w(`in-${h}.json`, JSON.stringify({ h_chars: h, first_template_sha256: sha(fill(firstDraft, "400")), final_template_sha256: sha(final) }));
  const args = (h) => ["--reask-sha256", sha(fill(reaskDraft, "400")), "--inputs", inputs(h), "--first-draft", path.join(HERE, "prompts/FIRST_TEMPLATE.draft.txt"), "--first", w("first.txt", fill(firstDraft, "400")), "--reask-draft", path.join(HERE, "prompts/REASK.draft.txt"), "--reask", w("reask.txt", fill(reaskDraft, "400")), "--final", path.join(HERE, "prompts/FINAL_TEMPLATE.draft.txt")];
  const cli = path.join(HERE, "check-prompt-texts.mjs");
  assert.match(execFileSync(process.execPath, [cli, ...args("400")], { encoding: "utf8" }), /OK: FIRST and REASK state h_chars 400/);
  assert.throws(() => execFileSync(process.execPath, [cli, ...args("600")], { encoding: "utf8", stdio: "pipe" }), (e) => e.status === 1 && /REFUSED/.test(e.stderr));
});

test("P6-CK1/CK2 (Claude chat, round 18; Antigravity NOTE-1/2) missing registered hashes and loose flags are refused", () => {
  const all = { first_template_sha256: sha(fill(firstDraft, "400")), final_template_sha256: sha(final), reask_sha256: sha(fill(reaskDraft, "400")) };
  assert.equal(checkPromptTexts({ texts: good(), h: "400", reg: all }).ok, true);
  for (const k of Object.keys(all)) {
    const r = checkPromptTexts({ texts: good(), h: "400", reg: { ...all, [k]: undefined } });
    assert.equal(r.ok, false, k); assert.ok(r.problems.some((p) => /required .*P6-CK1\/CK2/.test(p)), k);
  }
  const dir = mkdtempSync(path.join(tmpdir(), "p6ck-"));
  const w = (n, s) => { const f = path.join(dir, n); writeFileSync(f, s); return f; };
  const base = ["--inputs", w("in.json", JSON.stringify({ h_chars: "400", first_template_sha256: all.first_template_sha256, final_template_sha256: all.final_template_sha256 })), "--first-draft", path.join(HERE, "prompts/FIRST_TEMPLATE.draft.txt"), "--first", w("first.txt", fill(firstDraft, "400")), "--reask-draft", path.join(HERE, "prompts/REASK.draft.txt"), "--reask", w("reask.txt", fill(reaskDraft, "400")), "--final", path.join(HERE, "prompts/FINAL_TEMPLATE.draft.txt")];
  const cli = path.join(HERE, "check-prompt-texts.mjs");
  const fails = (args, re) => assert.throws(() => execFileSync(process.execPath, [cli, ...args], { encoding: "utf8", stdio: "pipe" }), (e) => e.status === 1 && re.test(e.stderr), args.slice(-2).join(" "));
  fails(base, /--reask-sha256 is required/);                                   // CK2: no --reask-sha256
  fails([...base, "--reask-sha256"], /has no value/);                          // trailing flag with no value
  fails([...base, "--reask-sha256", all.reask_sha256, "--bogus", "x"], /unknown argument/);
  fails([...base, "--reask-sha256", all.reask_sha256, "--first", "x"], /given twice/);
  const ck1 = base.slice(); ck1[1] = w("in-h-only.json", JSON.stringify({ h_chars: "400" }));
  fails([...ck1, "--reask-sha256", all.reask_sha256], /first_template_sha256 is required/);   // CK1: inputs with h_chars only
  assert.match(execFileSync(process.execPath, [cli, ...base, "--reask-sha256", all.reask_sha256], { encoding: "utf8" }), /OK:/);
});
