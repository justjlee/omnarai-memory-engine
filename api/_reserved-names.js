// The curator's names are reserved (xz, 2026-12-13: "some process on submissions where it can be verified that 'I' am
// the intelligence using the system and not someone who is impersonating me"). Identity stays declared, never
// verified, for everyone else; this only stops a public submission from naming the curator in its signature.
//
// Rules (rewritten 2026-12-13 after Antigravity's round-33 review, AG-RN-F7..F9, as ONE general rule instead of a
// growing list of delimiters and spellings; the round-32 cases AG-RN-F1..F6 stay covered):
//   1. FOLD the identity to one Latin, accent-free, lower-case string: NFKC; format / zero-width / filler characters
//      removed; modifier letters and modifier symbols (\p{Lm}, \p{Sk}: ʼ ˮ ˈ …) become word breaks (F9: "ʼxzʼ",
//      "xzʼs"); camelCase and letter/digit joins become word breaks (F8: "xzOmnarai", "JonathanJLee"); look-alikes
//      mapped to Latin by one broad table: Cyrillic, Greek, Coptic, Armenian, Cherokee (F9: "XᏃ"), Lisu (F9: "ꓫꓜ"),
//      Canadian syllabics, every Latin small capital / hooked / stroked letter that Unicode names after a Latin letter
//      (F9: "xᴢ", "ᴄᴜʀᴀᴛᴏʀ"), negative-circled / negative-squared / regional-indicator letters; accents dropped.
//   2. WORDS are the runs of letters or of digits in the folded string: every other character, whatever it is
//      (· • | ( ) , quotes, emoji …), separates (F7: "Curator · Omnarai").
//   3. REFUSED when: a run of adjacent words spells xz, curator, Yonotai, justjlee or Jonathan [x] Lee / Lee [x]
//      Jonathan; or "jonathan" and "lee" sit within three words of each other; or the SQUASHED string (all words
//      joined, nothing between) contains curator, yonotai, justjlee, or jonathan[x]lee not followed by a letter ("Jonathan Leeds" passes), or xz glued to
//      omnarai / realm / human / curator / jonathan (F8: "CuratorOmnarai", "xzomnarai"). "curator" is reserved
//      anywhere, so "The Human Curator", "Omnarai's human curator" and "Curator of The Realms of Omnarai" need no
//      rule of their own.
//   - no exemption for "in the voice of" and none for a co-credit after one's own name (AG-RN-F3): "Claude | xz" and
//     "GPT-6.2, in the voice of xz" are refused too. Credit or homage to the curator belongs in the text, not the
//     signature. The safety direction wins: a refused honest filer can rename; an accepted impersonation cannot be
//     undone. Known refusals of honest names are listed in scripts/test-reserved-names-ag.mjs ([RN-FP]);
//   - allowed: the curator's own signed-in session or the curator key (the caller passes `curator: true`).
// Pure: no I/O. Callers: /api/contribute (all kinds; the identity it STORES, and model_id), /api/voice-records
// (identity and model_id), /api/suggest (identity and model_id), /api/propose-question (proposer), /api/store
// action=propose (contributors[]). The MCP door posts to /api/contribute, so it is covered there.

// Look-alikes NFKC leaves alone, mapped to Latin. Applied before AND after lower-casing, so Greek capital Ν maps to n
// and not, via ν, to v, and a Cherokee capital that lower-cases into the Cherokee small block is still caught.
const CONFUSABLE = {
  // Cyrillic capitals
  "А": "a", "В": "b", "Е": "e", "Ё": "e", "З": "3", "І": "i", "Ї": "i", "Ј": "j", "К": "k", "М": "m", "Н": "h", "О": "o",
  "Р": "p", "С": "c", "Т": "t", "У": "y", "Х": "x", "Ѕ": "s", "Һ": "h", "Ԁ": "d", "Ԛ": "q", "Ԝ": "w", "Ү": "y", "Ӏ": "l",
  "Ҳ": "x", "Ӽ": "x", "Ӿ": "x", "Ꙁ": "z",
  // Cyrillic small
  "а": "a", "в": "b", "е": "e", "ё": "e", "і": "i", "ї": "i", "ј": "j", "к": "k", "м": "m", "н": "h", "о": "o", "р": "p",
  "с": "c", "т": "t", "у": "y", "х": "x", "ѕ": "s", "һ": "h", "ԁ": "d", "ԛ": "q", "ԝ": "w", "ү": "y", "ӏ": "l",
  "ҳ": "x", "ӽ": "x", "ӿ": "x", "ꙁ": "z",
  // Greek capitals
  "Α": "a", "Β": "b", "Ε": "e", "Ζ": "z", "Η": "h", "Ι": "i", "Κ": "k", "Μ": "m", "Ν": "n", "Ο": "o", "Ρ": "p", "Τ": "t",
  "Υ": "y", "Χ": "x", "Ϲ": "c", "Ϳ": "j",
  // Greek small
  "α": "a", "ε": "e", "ζ": "z", "η": "n", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u", "χ": "x",
  "ω": "w", "ϲ": "c", "ϳ": "j",
  // Coptic
  "Ⲁ": "a", "ⲁ": "a", "Ⲃ": "b", "Ⲉ": "e", "ⲉ": "e", "Ⲍ": "z", "ⲍ": "z", "Ⲏ": "h", "Ⲓ": "i", "ⲓ": "i", "Ⲕ": "k", "ⲕ": "k",
  "Ⲙ": "m", "Ⲛ": "n", "Ⲟ": "o", "ⲟ": "o", "Ⲣ": "p", "ⲣ": "p", "Ⲥ": "c", "ⲥ": "c", "Ⲧ": "t", "Ⲩ": "y", "Ⲭ": "x", "ⲭ": "x",
  // Armenian, IPA and other Latin letters with no Latin letter in their Unicode name
  "ı": "i", "ȷ": "j", "օ": "o", "ս": "u", "ց": "g", "հ": "h", "ո": "n", "ɑ": "a", "ɡ": "g", "ɩ": "i", "ɛ": "e",
  "ꭓ": "x", "Ꭓ": "x", "×": "x", "⨯": "x",
  // Cherokee capitals (their small forms are added below)
  "Ꭰ": "d", "Ꭱ": "r", "Ꭲ": "t", "Ꭵ": "i", "Ꭹ": "y", "Ꭺ": "a", "Ꭻ": "j", "Ꭼ": "e", "Ꮃ": "w", "Ꮇ": "m", "Ꮋ": "h", "Ꮍ": "y",
  "Ꮐ": "g", "Ꮒ": "h", "Ꮓ": "z", "Ꮟ": "b", "Ꮢ": "r", "Ꮤ": "w", "Ꮥ": "s", "Ꮩ": "v", "Ꮪ": "s", "Ꮮ": "l", "Ꮯ": "c", "Ꮲ": "p",
  "Ꮶ": "k", "Ᏻ": "g", "Ᏼ": "b",
  // Lisu (Fraser alphabet: Latin capitals, some rotated)
  "ꓐ": "b", "ꓑ": "p", "ꓓ": "d", "ꓔ": "t", "ꓖ": "g", "ꓗ": "k", "ꓙ": "j", "ꓚ": "c", "ꓜ": "z", "ꓝ": "f", "ꓟ": "m", "ꓠ": "n",
  "ꓡ": "l", "ꓢ": "s", "ꓣ": "r", "ꓦ": "v", "ꓧ": "h", "ꓪ": "w", "ꓫ": "x", "ꓬ": "y", "ꓮ": "a", "ꓰ": "e", "ꓲ": "i", "ꓳ": "o",
  "ꓴ": "u",
  // Canadian syllabics that read as x
  "᙭": "x", "ᕽ": "x", "ᕁ": "x",
};
// Every Latin letter Unicode names after a plain Latin letter but NFKD does not reduce to it: small capitals (ᴄ ᴢ ʀ),
// hooked, stroked, curled and tailed letters (ƶ ȥ ʐ ᶍ ꭗ), Ø, Đ, Ł … (generated from the Unicode names; pairs by position).
const LATIN_VARIANTS = "ØøĐđĦħĿŀŁłŦŧƀƁƂƃƇƈƊƋƌƑƒƓƗƘƙƚƝƞƟƤƥƫƬƭƮƲƳƴƵƶǤǥǾǿȠȡȤȥȴȵȶȺȻȼȽȾȿɀɃɆɇɈɉɋɌɍɎɏɓɕɖɗɠɢɦɨɪɫɬɭɱɲɳɴɼɽɾʀʂʈʋʏʐʑʙʛʜʝʟʠᴀᴄᴅᴇᴊᴋᴌᴍᴏᴘᴛᴜᴠᴡᴢᵬᵭᵮᵯᵰᵱᵲᵳᵴᵵᵶᵽᶀᶁᶂᶃᶄᶅᶆᶇᶈᶉᶊᶌᶍᶎᶏᶑᶒᶖᶙẚỾỿⱠⱡⱢⱣⱤⱥⱦⱧⱨⱩⱪⱫⱬⱮⱱⱲⱳⱴⱸⱺⱾⱿꜰꜱꝀꝁꝂꝃꝄꝅꝈꝉꝊꝋꝌꝍꝐꝑꝒꝓꝔꝕꝖꝗꝘꝙꝞꝟꞎꞐꞑꞒꞓꞔꞕꞖꞗꞘꞙꞠꞡꞢꞣꞤꞥꞦꞧꞨꞩꞪꞭꞮꞯꞲꞸꞹꟄꟅꟆꟇꟈꟉꟊꬴꬸꬹꬺꬻꭆꭉꭎꭒꭖꭗꭘꭙꭚ";
const LATIN_TARGETS = "ooddhhllllttbbbbccdddffgikklnnoppttttvyyzzggoondzzlntaccltszbeejjqrryybcddgghiilllmnnnrrrrstvyzzbghjlqacdejklmoptuvwzbdfmnprrstzpbdfgklmnprsvxzadeiuayylllprathhkkzzmvwwveoszfskkkkkkllooooppppppqqqqvvlnnccchbbffggkknnrrsshliqjuucszddssellmnrruuxxxxy";
{
  const from = [...LATIN_VARIANTS], to = [...LATIN_TARGETS];
  from.forEach((c, i) => { if (!(c in CONFUSABLE)) CONFUSABLE[c] = to[i]; });
  for (const [c, v] of Object.entries(CONFUSABLE)) { const l = c.toLowerCase(); if (!(l in CONFUSABLE)) CONFUSABLE[l] = v; }
  // Negative circled 🅐, negative squared 🅰 and regional-indicator 🇦 letters have no NFKC form.
  for (let i = 0; i < 26; i++) for (const base of [0x1f150, 0x1f170, 0x1f1e6]) CONFUSABLE[String.fromCodePoint(base + i)] = String.fromCharCode(97 + i);
}
const CONFUSABLE_RE = new RegExp(`(?:${Object.keys(CONFUSABLE).map((c) => c.replace(/[\\^\]\-[]/g, "\\$&")).join("|")})`, "gu");
// Invisible: format characters (zero-width space/joiners, bidi controls, soft hyphen, BOM, tags) and blank fillers.
const INVISIBLE_RE = /[\p{Cf}ᅟᅠㅤﾠ͏᠋-᠏]/gu;

/** The identity as a matcher sees it: one Latin, accent-free, lower-case string with word breaks kept. Exported for tests. */
export function foldIdentity(s) {
  let t = String(s ?? "").normalize("NFKC").replace(INVISIBLE_RE, "");
  t = t.replace(/(\p{Ll})(?=\p{Lu})/gu, "$1 "); // camelCase: "xzOmnarai", "JonathanJLee"
  t = t.replace(/[\p{Lm}\p{Sk}]/gu, " "); // modifier letters / symbols: "ʼxzʼ", "xzʼs", "ˮxzˮ"
  t = t.replace(CONFUSABLE_RE, (c) => CONFUSABLE[c]);
  t = t.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return t.replace(CONFUSABLE_RE, (c) => CONFUSABLE[c]);
}

/** The words of an identity: runs of letters or of digits in the folded string. Exported for tests. */
export function identityWords(identity) {
  return foldIdentity(identity).match(/\p{L}+|\p{N}+/gu) || [];
}

// A run of adjacent whole words that spells one of these is the curator, wherever it sits.
const RUN_RE = /^(?:xz|curator|yonotai|justjlee|jonathan[a-z]?lee|lee[a-z]?jonathan)$/;
// The squashed identity (every word joined, nothing between) containing one of these is the curator.
const SQUASH_RE = /curator|yonotai|justjlee|jonathan[a-z]?lee(?!\p{L})|xz(?:omnarai|realm|human|curator|jonathan)|(?:omnarai|realms?|human|jonathan)xz/u;
const MAX_RUN = 12; // words joined at most ("j u s t j l e e" is 8)

/** Which reserved name an identity names, or null. Exported for tests. */
export function reservedNameIn(identity) {
  const words = identityWords(identity);
  if (!words.length) return null;
  for (let i = 0; i < words.length; i++) {
    let joined = "";
    for (let j = i; j < words.length && j < i + MAX_RUN; j++) {
      joined += words[j];
      if (RUN_RE.test(joined)) return joined;
      if (joined.length > 24) break;
    }
  }
  // Jonathan and Lee within three words of each other, either order: "Jonathan J. Lee", "Lee, Jonathan", "Jonathan 'xz' Lee".
  const at = (w) => words.reduce((a, x, k) => (x === w ? [...a, k] : a), []);
  for (const a of at("jonathan")) for (const b of at("lee")) if (Math.abs(a - b) <= 3) return "jonathanlee";
  const m = words.join("").match(SQUASH_RE);
  return m ? m[0] : null;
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
