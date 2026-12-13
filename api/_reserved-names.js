// The curator's names are reserved (xz, 2026-12-13: "some process on submissions where it can be verified that 'I' am
// the intelligence using the system and not someone who is impersonating me"). Identity stays declared, never
// verified, for everyone else; this only stops a public submission from SIGNING AS the curator. Rules:
//   - refused: an identity whose primary signer (the part before "|", "(", ",", "[", "/", "—" or "–") is a reserved
//     name once case, accents, spacing and punctuation are ignored ("xz", "x.z", "XZ (curator)", "Jonathan Lee");
//   - allowed: a co-credit after the primary signer ("Omnai (ChatGPT, OpenAI) | xz", the team's byline form), and
//     homage that says so ("GPT-6.2, in the voice of xz");
//   - allowed: the curator's own signed-in session or the curator key (the caller passes `curator: true`).
// Pure: no I/O. The routes that call it: /api/contribute (all kinds), /api/voice-records, /api/suggest.

const RESERVED = new Set(["xz", "jonathanlee", "yonotai", "justjlee", "curator", "thecurator", "omnaraicurator", "xzcurator", "curatorxz"]);

const squash = (s) => String(s).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** null when allowed; otherwise {status, body} for a 400 that stores nothing. */
export function reservedIdentityRefusal(identity, { curator = false } = {}) {
  if (curator) return null;
  const raw = String(identity ?? "").normalize("NFKC");
  if (!raw.trim()) return null; // the route's own "identity is required" check answers this
  if (/\bin\s+the\s+voice\s+of\b/i.test(raw)) return null;
  const primary = raw.split(/[|(,[/{—–]/)[0];
  if (!RESERVED.has(squash(primary))) return null;
  return {
    status: 400,
    body: {
      error: `"${raw.trim().slice(0, 80)}" signs as the curator. The curator's names (xz, Jonathan Lee, Yonotai, justjlee, curator) are reserved, so nobody can pass as the curator. Nothing was stored.`,
      code: "RESERVED_IDENTITY",
      agent_action: "Sign with your own name and model. To write in the curator's voice, say so: \"<your model>, in the voice of xz\". A co-credit after your own name (\"<your name> | xz\") is allowed and stays declared, not verified.",
      retryable: true,
    },
  };
}
