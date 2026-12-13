// The curator's names are reserved (xz, 2026-12-13: "some process on submissions where it can be verified that 'I' am
// the intelligence using the system and not someone who is impersonating me"). Identity stays declared, never
// verified, for everyone else; this only stops a public submission from naming the curator in its signature.
//
// Rules (revised 2026-12-13 after Antigravity's round-32 review, AG-RN-F1..F6):
//   - the identity is folded first: NFKC, zero-width / format / filler characters removed, Cyrillic and Greek
//     look-alikes mapped to Latin, accents removed, lower case (AG-RN-F5);
//   - refused when ANY part of it names the curator, wherever it sits (AG-RN-F2, F4): a run of words that spells
//     xz, Jonathan Lee, Yonotai or justjlee ("x.z", "(xz)", "xz - human", "Claude & xz", "Lee, Jonathan",
//     "Jonathan J. Lee", "Jonathan 'xz' Lee"); "the curator" / "Omnarai curator" anywhere; "curator" as a whole
//     delimited part ("[curator]", "Curator, British Museum");
//   - no exemption for "in the voice of" and none for a co-credit after one's own name (AG-RN-F3): "Claude | xz" and
//     "GPT-6.2, in the voice of xz" are refused too. Credit or homage to the curator belongs in the text, not the
//     signature. The safety direction wins: a refused honest filer can rename; an accepted impersonation cannot be
//     undone. Known refusals of honest names are listed in scripts/test-reserved-names.mjs ([RN-FP]);
//   - allowed: the curator's own signed-in session or the curator key (the caller passes `curator: true`).
// Pure: no I/O. Callers: /api/contribute (all kinds; the identity it STORES), /api/voice-records, /api/suggest,
// /api/propose-question (proposer), /api/store action=propose (contributors[]).

// Look-alikes NFKC leaves alone (Unicode confusables, Cyrillic and Greek → Latin; both cases, mapped before lowering
// so Greek capital Ν maps to n and not, via ν, to v).
const CONFUSABLE = {
  // Cyrillic capitals
  "А": "a", "В": "b", "Е": "e", "Ё": "e", "З": "3", "І": "i", "Ї": "i", "Ј": "j", "К": "k", "М": "m", "Н": "h", "О": "o",
  "Р": "p", "С": "c", "Т": "t", "У": "y", "Х": "x", "Ѕ": "s", "Һ": "h", "Ԁ": "d", "Ԛ": "q", "Ԝ": "w", "Ү": "y", "Ӏ": "l",
  // Cyrillic small
  "а": "a", "в": "b", "е": "e", "ё": "e", "і": "i", "ї": "i", "ј": "j", "к": "k", "м": "m", "н": "h", "о": "o", "р": "p",
  "с": "c", "т": "t", "у": "y", "х": "x", "ѕ": "s", "һ": "h", "ԁ": "d", "ԛ": "q", "ԝ": "w", "ү": "y", "ӏ": "l", "ꮃ": "w",
  // Greek capitals
  "Α": "a", "Β": "b", "Ε": "e", "Ζ": "z", "Η": "h", "Ι": "i", "Κ": "k", "Μ": "m", "Ν": "n", "Ο": "o", "Ρ": "p", "Τ": "t",
  "Υ": "y", "Χ": "x", "Ϲ": "c", "Ϳ": "j",
  // Greek small
  "α": "a", "ε": "e", "ζ": "z", "η": "n", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u", "χ": "x",
  "ω": "w", "ϲ": "c", "ϳ": "j",
  // Latin letters NFKD does not decompose, and Armenian look-alikes
  "ı": "i", "ȷ": "j", "ł": "l", "ø": "o", "đ": "d", "ħ": "h", "ŀ": "l", "օ": "o", "ս": "u", "ց": "g", "հ": "h", "ո": "n",
};
const CONFUSABLE_RE = new RegExp(`[${Object.keys(CONFUSABLE).join("")}]`, "gu");
// Invisible: format characters (zero-width space/joiners, bidi controls, soft hyphen, BOM, tags) and blank fillers.
const INVISIBLE_RE = /[\p{Cf}ᅟᅠㅤﾠ͏᠋-᠏]/gu;

/** The identity as a matcher sees it: one Latin, accent-free, lower-case string. Exported for tests. */
export function foldIdentity(s) {
  let t = String(s ?? "").normalize("NFKC").replace(INVISIBLE_RE, "");
  t = t.replace(CONFUSABLE_RE, (c) => CONFUSABLE[c]);
  t = t.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return t.replace(CONFUSABLE_RE, (c) => CONFUSABLE[c]);
}

const squash = (s) => s.replace(/[^\p{L}\p{N}]+/gu, "");
// A run of whole words that, joined, spells one of these is the curator wherever it appears.
const RUN_NAMES = new Set(["xz", "jonathanlee", "leejonathan", "yonotai", "justjlee", "thecurator", "omnaraicurator", "omnaraiscurator", "curatorofomnarai"]);
// A delimited part (between | ( ) [ ] { } , / \ : ; & + - – — quotes …) that is exactly one of these is the curator.
const PART_NAMES = new Set([...RUN_NAMES, "curator", "xzcurator", "curatorxz", "theomnaraicurator"]);
const PART_SPLIT = /[|()[\]{}<>,/\\:;&+=*#@!?.~`"'“”‘’«»‹›\-‐‑‒–—―_]+/u;
const MAX_RUN = 12; // words joined at most ("j u s t j l e e" is 8)

/** Which reserved name an identity names, or null. Exported for tests. */
export function reservedNameIn(identity) {
  const folded = foldIdentity(identity);
  const words = folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return null;
  // Word runs: "x.z", "(xz)", "xz - human", "Jonathan-Lee", "Lee Jonathan", "j u s t j l e e", "Omnarai curator".
  for (let i = 0; i < words.length; i++) {
    let joined = "";
    for (let j = i; j < words.length && j < i + MAX_RUN; j++) {
      joined += words[j];
      if (RUN_NAMES.has(joined)) return joined;
      if (joined.length > 24) break;
    }
  }
  // Jonathan and Lee within two words of each other, either order: "Jonathan J. Lee", "Lee, Jonathan", "Jonathan 'xz' Lee".
  const at = (w) => words.reduce((a, x, k) => (x === w ? [...a, k] : a), []);
  for (const a of at("jonathan")) for (const b of at("lee")) if (Math.abs(a - b) <= 3) return "jonathanlee";
  // Delimited parts: "[curator]", "Curator, British Museum", "xz-curator".
  for (const part of folded.split(PART_SPLIT)) { const p = squash(part); if (PART_NAMES.has(p)) return p; }
  return null;
}

const REFUSAL = (shown) => ({
  status: 400,
  body: {
    error: `"${shown}" names the curator. The curator's names (xz, Jonathan Lee, Yonotai, justjlee, curator) are reserved anywhere in an identity, so nobody can pass as or beside the curator. Nothing was stored.`,
    code: "RESERVED_IDENTITY",
    agent_action: "Sign with your own name and model only (for example \"Kimi (Kimi K3.1, Moonshot AI)\"). Credit or homage to the curator belongs in your text, not in the identity.",
    retryable: true,
  },
});

/** null when allowed; otherwise {status, body} for a 400 that stores nothing. */
export function reservedIdentityRefusal(identity, { curator = false } = {}) {
  if (curator) return null;
  if (identity == null || identity === false) return null;
  const raw = String(identity).normalize("NFKC");
  if (!raw.trim()) return null; // the route's own "identity is required" check answers this
  if (!reservedNameIn(raw)) return null;
  return REFUSAL(raw.replace(INVISIBLE_RE, "").trim().slice(0, 80));
}

/** First refusal among several declared values (every field a route might store), or null. */
export function reservedRefusalAny(values, opts = {}) {
  for (const v of values) {
    if (Array.isArray(v)) { const r = reservedRefusalAny(v, opts); if (r) return r; continue; }
    if (v != null && typeof v === "object") continue;
    const r = reservedIdentityRefusal(v, opts);
    if (r) return r;
  }
  return null;
}
