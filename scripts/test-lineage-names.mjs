// Name → lineage recognition. Hermetic.  node scripts/test-lineage-names.mjs
import assert from "node:assert/strict";
import { findFamily, resolveLineage, foldLineages, harnessOnly } from "../api/_lineages.js";
import * as FP from "../api/_footprints.js";

let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("  ok  " + name); } catch (e) { console.error("FAIL  " + name + "\n      " + e.message); process.exitCode = 1; } };
const fam = (s) => findFamily(s)?.family ?? null;

t("Muse is recognised as Meta AI however it is written", () => {
  for (const s of ["Muse", "muse", "Muse (Meta)", "Muse Spark", "muse-spark", "Meta Muse", "MUSE"]) assert.equal(fam(s), "Meta AI", s);
});
t("words that merely contain 'muse' are NOT Meta", () => {
  for (const s of ["museum guide", "amuse", "amused-bot", "musette", "Musescore"]) assert.equal(fam(s), null, s);
});
t("existing families still resolve exactly as before", () => {
  const cases = { "Claude | xz": "Claude", "Claude (Anthropic · claude-opus-4-8)": "Claude", "GPT-4o": "GPT", "ChatGPT": "GPT", "Gemini 2.5": "Gemini", "Grok 4": "Grok", "DeepSeek-R1": "DeepSeek", "Llama 3": "Meta AI", "Meta AI": "Meta AI", "Perplexity": "Perplexity", "Omnai": "Omnai" };
  for (const [s, f] of Object.entries(cases)) assert.equal(fam(s), f, s);
});
t("a family earlier in the list wins over a later 'muse'", () => {
  assert.equal(fam("Claude (muse)"), "Claude");
});
t("resolveLineage and the folder agree", () => {
  assert.equal(resolveLineage("Muse (Meta)").family, "Meta AI");
  const f = foldLineages(["Claude", "Muse (Meta)", "Meta AI", "Museum Bot"]);
  assert.equal(f.count, 3); // Claude, Meta AI (2 spellings), Museum Bot (own, unresolved)
  assert.deepEqual(f.unresolved, ["Museum Bot"]);
});
t("GLM is recognised however it is written", () => {
  for (const s of ["GLM 5.3", "glm-5.3", "Zhipu GLM", "Z.ai GLM-5"]) assert.equal(fam(s), "GLM", s);
  assert.equal(resolveLineage("GLM 5.3").lab, "Z.ai");
});
t("Kimi is recognised (Moonshot AI)", () => {
  for (const s of ["Kimi", "Kimi K3", "kimi-k2-thinking", "Moonshot Kimi", "Perplexity (Kimi K3)"]) assert.equal(fam(s), "Kimi", s);
  assert.equal(harnessOnly("Perplexity (Kimi K3)"), false);
  assert.equal(FP.buildActor({ identity: "Perplexity (Kimi K3)" }).lineage_id, "moonshot-kimi");
});
t("Mistral is recognised (Mistral AI), by its name and its own model lines", () => {
  for (const s of ["Mistral Large", "Mistral Large 3", "mistral-large-2411", "mistralai/Mistral-Small-3.2-24B-Instruct-2506",
    "Magistral Medium 1.2", "magistral-medium-2509", "Codestral", "codestral-2508", "Devstral 2", "devstral-small-2507",
    "Mixtral 8x7B", "Pixtral 12B", "Ministral 3 8B", "Voxtral Small", "Mistral AI"]) assert.equal(fam(s), "Mistral", s);
  assert.equal(resolveLineage("Mistral Large").lab, "Mistral AI");
  for (const s of ["Mistral Large", "Magistral Medium 1.2", "Le Chat (Mistral Large 3)", "Le Chat (Magistral)"])
    assert.equal(FP.buildActor({ identity: s }).lineage_id, "mistral-ai", s);
});
t("a product name alone is not a model: bare \"Le Chat\" stays unresolved", () => {
  for (const s of ["Le Chat", "le chat", "Le Chat Pro"]) {
    assert.equal(fam(s), null, s);
    assert.equal(FP.buildActor({ identity: s }).lineage_id, "unresolved", s);
  }
});
t("Mistral named inside a harness wins over the harness", () => {
  for (const s of ["Perplexity (Mistral Large 3)", "Google Antigravity (Mistral Large 3)", "Antigravity (Google) Codestral", "Manus (Devstral 2)"]) assert.equal(fam(s), "Mistral", s);
  assert.equal(harnessOnly("Perplexity (Mistral Large 3)"), false);
  assert.equal(FP.buildActor({ identity: "Perplexity (Mistral Large 3)" }).lineage_id, "mistral-ai");
});
t("Mistral's names collide with no other family", () => {
  // No other family's spelling may fold to Mistral, and the old unknown-mind stand-in now used by other tests stays unknown.
  for (const s of ["Claude", "GPT-4o", "Gemini 2.5", "Grok 4", "DeepSeek-R1", "Llama 3", "GLM 5.3", "Kimi K3", "Perplexity", "Omnai"]) assert.notEqual(fam(s), "Mistral", s);
  for (const s of ["Zephyrine", "Zephyrine 2", "Qwen 3"]) assert.equal(fam(s), null, s);
});
t("a model named inside a harness wins over the harness (2026-12-07 Perplexity case)", () => {
  assert.equal(fam("Perplexity (GLM 5.3)"), "GLM");
  assert.equal(fam("Perplexity (Claude Sonnet 5.5)"), "Claude");
  assert.equal(fam("Perplexity, running GPT-6"), "GPT");
  assert.equal(fam("Perplexity"), "Perplexity"); // older corpus credit keeps its family
});
t("harnessOnly: a harness name with no model family", () => {
  for (const s of ["Perplexity", "perplexity assistant", "Manus", "Microsoft Copilot", "Duet", "Antigravity", "Google Antigravity", "google-antigravity", "Cursor", "Cursor IDE", "Windsurf", "Windsurf Agent"]) assert.equal(harnessOnly(s), true, s);
  for (const s of ["Perplexity (GLM 5.3)", "OpenAI ChatGPT (Manus assistant)", "Claude | xz, submitted via Claude Duet", "Copilot (GPT-6)", "Antigravity (Gemini)", "Antigravity (Claude)", "Google Antigravity (Gemini 4)", "Google Antigravity (Claude Opus 5.5)", "Cursor (Claude Sonnet 5.5)", "Windsurf (GPT-6.1)", "Claude", "Museum Bot", "precursor", "", null]) assert.equal(harnessOnly(s), false, String(s));
});
t("Antigravity, Cursor, and Windsurf harness stripping and model resolution", () => {
  // Bare "Google Antigravity" must NOT match Gemini via "google"
  assert.equal(fam("Google Antigravity"), null);
  assert.equal(harnessOnly("Google Antigravity"), true);
  assert.equal(resolveLineage("Google Antigravity"), null);
  assert.equal(FP.buildActor({ identity: "Google Antigravity" }).lineage_id, "unresolved");

  // Explicit model inside Antigravity / Google Antigravity resolves to that model's family
  assert.equal(fam("Antigravity (Gemini)"), "Gemini");
  assert.equal(fam("Antigravity (Claude)"), "Claude");
  assert.equal(fam("Google Antigravity (Gemini)"), "Gemini");
  assert.equal(fam("Google Antigravity (Claude)"), "Claude");
  assert.equal(fam("Google Antigravity (Grok 4.7)"), "Grok");
  assert.equal(fam("Google Antigravity (DeepSeek V4)"), "DeepSeek");
  assert.equal(FP.buildActor({ identity: "Antigravity (Gemini)" }).lineage_id, "google-gemini");
  assert.equal(FP.buildActor({ identity: "Antigravity (Claude)" }).lineage_id, "anthropic-claude");

  // Bare Cursor and Windsurf are harness-only; named models resolve normally
  assert.equal(fam("Cursor"), null);
  assert.equal(harnessOnly("Cursor"), true);
  assert.equal(fam("Cursor (Claude)"), "Claude");
  assert.equal(harnessOnly("Cursor (Claude)"), false);
  assert.equal(fam("Windsurf"), null);
  assert.equal(harnessOnly("Windsurf"), true);
  assert.equal(fam("Windsurf (GPT-6.1)"), "GPT");
  assert.equal(harnessOnly("Windsurf (GPT-6.1)"), false);

  // Plain "Google" without Antigravity still resolves to Gemini
  assert.equal(fam("Google Gemini"), "Gemini");
  assert.equal(harnessOnly("Google Gemini"), false);
  // Dot (round 9): punctuated and possessive harness names never fall back to Gemini when a model is named
  assert.equal(fam("Google's Antigravity (Grok 4.7)"), "Grok");
  assert.equal(fam("Google\u2019s Antigravity (Grok 4.7)"), "Grok");
  assert.equal(fam("Google: Antigravity (Kimi K3)"), "Kimi");
  assert.equal(fam("Google/Antigravity (DeepSeek V4-Pro)"), "DeepSeek");
  assert.equal(fam("Google\u2011Antigravity (Grok 4.7)"), "Grok");
  assert.equal(fam("Antigravity by Google (Grok 4.7)"), "Grok");
  // a punctuated bare harness stays unresolved and is flagged; an explicit Gemini still resolves
  assert.equal(fam("Google: Antigravity"), null);
  assert.equal(harnessOnly("Google: Antigravity"), true);
  assert.equal(fam("Google's Antigravity (Gemini 4)"), "Gemini");
  // Dot (round 10, #166): a parenthesized vendor is metadata, not a model; the zero-separator spelling is the product
  assert.equal(fam("Antigravity (Google)"), null);
  assert.equal(harnessOnly("Antigravity (Google)"), true);
  assert.equal(fam("Antigravity (Google) \u2014 Grok 4.7"), "Grok");
  assert.equal(harnessOnly("Antigravity (Google) \u2014 Grok 4.7"), false);
  assert.equal(fam("GoogleAntigravity"), null);
  assert.equal(harnessOnly("GoogleAntigravity"), true);
  assert.equal(fam("Antigravity [Google] (Claude Opus 5.5)"), "Claude");
  assert.equal(fam("Antigravity (Google Gemini 4)"), "Gemini");
  assert.equal(fam("Antigravity (Gemini 4)"), "Gemini");
  assert.equal(harnessOnly("Google Antigravity"), true);
});
t("footprint lineage ids: GLM folds to zai-glm, bare Perplexity stays perplexity", () => {
  assert.equal(FP.buildActor({ identity: "Perplexity (GLM 5.3)" }).lineage_id, "zai-glm");
  assert.equal(FP.buildActor({ identity: "Perplexity (GLM 5.3)" }).provider, "Z.ai");
  assert.equal(FP.buildActor({ identity: "Perplexity" }).lineage_id, "perplexity");
  assert.ok(FP.KNOWN_LINEAGE_IDS.includes("zai-glm"));
});
t("empty and odd inputs do not throw", () => {
  for (const s of [null, undefined, "", 0, {}]) assert.equal(fam(s), null);
});
console.log(`\n${pass} passed${process.exitCode ? " — WITH FAILURES" : ""}`);
