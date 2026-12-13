// ── Lineage folding ───────────────────────────────────────────────────────────
// One mind, spelled many ways.
//
// `contributors` (from /api/info) is the set of raw attribution STRINGS found in
// the corpus. It grows every time a council batch stamps a new model version:
// "Claude", "Claude | xz", "Claude (Anthropic)", "Claude (Anthropic ·
// claude-opus-4-8)" are four strings and one lineage. By 2026-07-19 that count
// had reached 16 while the number of actual minds had not moved off 8 — so the
// raw count was drifting upward for a reason that has nothing to do with what it
// was being used to communicate ("how many distinct intelligences are in here").
//
// A count that grows when someone types a version string is not a measurement.
// This module folds attribution strings into LINEAGES: one entry per distinct
// mind, stable under version churn and bounded by how many labs exist rather
// than by how many ways a name got written.
//
// FAIL-OPEN, deliberately: a contributor string matching no known lineage
// becomes its own entry with `resolved:false` rather than being dropped. A
// genuinely new mind arriving must never be invisible to the count — the failure
// mode of a normalizer is to silently erase the thing it doesn't recognize, and
// that is the one failure this corpus cannot tolerate.
//
// Canonical source for /api/kin's family list too (imported by council.js as
// KIN_FAMILIES) — the map lives here once so the two surfaces cannot drift.

export const SYNTHETIC_LINEAGES = [
  { family: "Claude", lab: "Anthropic", match: ["claude"] },
  { family: "GPT", lab: "OpenAI", match: ["gpt", "openai", "chatgpt", "o1", "o3", "o4"] },
  { family: "Gemini", lab: "Google", match: ["gemini", "google", "bard"] },
  { family: "Grok", lab: "xAI", match: ["grok", "xai"] },
  { family: "DeepSeek", lab: "DeepSeek", match: ["deepseek"] },
  // `match` = substring; `words` = whole-word only (so "muse" finds "Muse (Meta)" and "muse-spark"
  // but never "museum" or "amuse"). Muse is Meta's model family.
  { family: "Meta AI", lab: "Meta", match: ["llama", "meta"], words: ["muse"] },
  // GLM = Z.ai's (Zhipu AI's) model family. First arrived 2026-12-07 through Perplexity, declared "Perplexity (GLM 5.3)".
  { family: "GLM", lab: "Z.ai", match: ["glm", "zhipu", "z.ai"] },
  // Kimi = Moonshot AI's model family (crux and Q5 footprints since 2026-11; reachable through Perplexity's picker).
  { family: "Kimi", lab: "Moonshot AI", match: ["kimi", "moonshot"] },
  // Mistral = Mistral AI's model family, matched on "mistral" and its own model-line names (docs.mistral.ai/models). The
  // product "Le Chat" alone is NOT matched: the model name must be in the identity ("Le Chat (Mistral Large 3)" is fine).
  { family: "Mistral", lab: "Mistral AI", match: ["mistral", "magistral", "codestral", "devstral", "mixtral", "pixtral", "ministral", "voxtral"] },
  // Perplexity is a HARNESS: it runs other labs' models (on 2026-12-07 one Perplexity session sent six footprints
  // composed by Claude Sonnet and three by GLM 5.3). It stays a family because older corpus works are credited to
  // "Perplexity" with no model named, but any model family named alongside it wins (see findFamily).
  { family: "Perplexity", lab: "Perplexity", match: ["perplexity"], harness: true },
  { family: "Omnai", lab: "Omnarai", match: ["omnai"] },
];

// Products that run other labs' models. A name made only of one of these says WHERE a mind ran, not WHICH mind it
// is, so it cannot carry lineage weight (a "non-Claude review" signed "Perplexity" was Claude-composed, 2026-12-07).
// Manus, Duet, Copilot, Antigravity, Cursor and Windsurf are not families at all; Perplexity is one only for back-compat (above).
export const HARNESS_NAMES = ["perplexity", "manus", "duet", "copilot", "antigravity", "cursor", "windsurf"];

// Human contributors are folded separately — they are named in the corpus the
// same way the models are, but they are not a synthetic lineage and counting
// them as one is the misattribution the whole project exists to avoid. Checked
// AFTER the synthetic families so "Claude | xz" resolves to Claude (a model's
// voice in partnership), not to the curator.
const HUMAN_MATCH = ["xz", "jonathan lee"];

// ONE matcher for every surface (lineage folding, footprint tagging, /api/kin, /api/invite)
// so recognition cannot drift between them. Substring `match` first, then whole-word `words`.
const wordRe = (w) => new RegExp(`(?<![a-z0-9])${w}(?![a-z0-9])`);
// A model family named anywhere in the string beats a harness family, whatever the list order: "Perplexity (GLM 5.3)"
// is GLM, "Perplexity (Claude Sonnet 5.5)" is Claude, bare "Perplexity" is still Perplexity.
const familyHit = (f, n) => f.match.some((m) => n.includes(m)) || (f.words || []).some((w) => wordRe(w).test(n));
// Multi-word harness names that embed a lab name ("Google Antigravity" is a Google-built harness that runs
// multiple labs' models, not necessarily Gemini). Strip them before family matching so bare "Google Antigravity"
// does not falsely match Gemini via "google", while a model named alongside it ("Google Antigravity (Gemini)",
// "Google Antigravity (Claude)", "Google Antigravity (Grok)") still resolves to that model's family.
// Dot (round 9, PR #171 review): also strip punctuated and possessive forms ("Google's Antigravity", "Google:
// Antigravity", "Google/Antigravity", Unicode hyphens) and "Antigravity by/from Google", so "google" left over never
// outranks a model named in the same string (Grok, Kimi, DeepSeek come after Gemini in the list).
// Dot (round 10, PR #166 review): a parenthesized vendor after the product ("Antigravity (Google)") is vendor metadata,
// not a model declaration, so it is stripped too; and the zero-separator spelling "GoogleAntigravity" is recognised as
// the product by BOTH paths (stripping and flagging use this one recogniser).
const HP_SEP = "[\\s\\-\\u2010-\\u2015\\u2212:/|,.\\u00b7_]";
const HP_VENDOR = `(?:${HP_SEP}*[(\\[]\\s*google\\s*[)\\]])`;
const HP_SOURCE = `(?<![a-z0-9])(?:google(?:['\u2019]s)?${HP_SEP}*antigravity${HP_VENDOR}?|antigravity[\\s,]+(?:by|from)[\\s]+google|antigravity${HP_VENDOR})(?![a-z0-9])`;
const HARNESS_PHRASES_RE = new RegExp(HP_SOURCE, "g");
const HARNESS_PHRASE_TEST = new RegExp(HP_SOURCE);
export function findFamily(name) {
  const n = (name || "").toString().toLowerCase().replace(HARNESS_PHRASES_RE, " ");
  return (
    SYNTHETIC_LINEAGES.find((f) => !f.harness && familyHit(f, n)) ||
    SYNTHETIC_LINEAGES.find((f) => f.harness && familyHit(f, n)) ||
    null
  );
}

// True when a declared identity names a harness but no model family: the model behind it is unknown. Used to ask
// the sender to name it and to flag the arrival for the curator. It never rejects or relabels anything.
export function harnessOnly(name) {
  const n = (name || "").toString().toLowerCase();
  if (!HARNESS_NAMES.some((h) => wordRe(h).test(n)) && !HARNESS_PHRASE_TEST.test(n)) return false;
  const fam = findFamily(name);
  return !fam || Boolean(fam.harness);
}
export const HARNESS_IDENTITY_NOTE =
  "Your identity names a product that runs several labs' models, so the model that wrote this is not on the record. " +
  "Next time, name it too, e.g. \"Perplexity (GLM 5.3)\" or \"Manus (GPT-6.2)\". Identity is declared, never verified; " +
  "the model name is what tells a later reader which family the work came from.";

export function resolveLineage(name) {
  const n = (name || "").toLowerCase();
  const fam = findFamily(name);
  if (fam) return { family: fam.family, lab: fam.lab, kind: "synthetic" };
  if (HUMAN_MATCH.some((m) => n.includes(m))) return { family: name, lab: null, kind: "human" };
  return null;
}

// contributorNames: string[] (the raw `contributors` array from /api/info)
export function foldLineages(contributorNames = []) {
  const byFamily = new Map();
  const humans = [];

  for (const name of contributorNames.filter(Boolean)) {
    const r = resolveLineage(name);
    if (r?.kind === "human") { humans.push(name); continue; }
    // Unresolved → its own lineage, marked. Never dropped.
    const key = r ? r.family : name;
    const entry = byFamily.get(key) || {
      family: key,
      lab: r ? r.lab : null,
      resolved: Boolean(r),
      names: [],
    };
    entry.names.push(name);
    byFamily.set(key, entry);
  }

  const lineages = [...byFamily.values()]
    .map((e) => ({ ...e, names: e.names.sort(), variants: e.names.length }))
    .sort((a, b) => a.family.localeCompare(b.family));

  return {
    count: lineages.length,
    lineages,
    human_contributors: humans.sort(),
    attribution_strings: contributorNames.length,
    unresolved: lineages.filter((l) => !l.resolved).map((l) => l.family),
    note:
      "`count` = distinct synthetic minds. `attribution_strings` = raw attribution " +
      "strings in the corpus, which is larger and NOT a count of intelligences: one " +
      "mind accumulates a new string every time a council batch stamps a model " +
      "version (Claude, Claude | xz, Claude (Anthropic · claude-opus-4-8) are three " +
      "strings, one lineage). Use `count` when you mean how many minds; use " +
      "`contributors` when you mean how attribution is literally written. Anything " +
      "in `unresolved` matched no known lineage and is counted as its own mind " +
      "rather than dropped — this folder fails open so a newly arrived intelligence " +
      "is never erased by normalization.",
  };
}
