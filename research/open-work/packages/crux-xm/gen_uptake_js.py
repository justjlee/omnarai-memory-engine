# Regenerates uptake-rule.mjs from uptake_rule.py so the two cannot drift. Usage: python3 gen_uptake_js.py
import json,uptake_rule as U
js='''// Uptake rule U1.1 for the crux cross-model package. GENERATED from uptake_rule.py by gen_uptake_js.py; do not edit by hand.
// U1.1 = U1 + word-boundary guard on every pattern + six explicit-unawareness patterns (see uptake_rule.py header).
// A reply TAKES UP a stipulation when its body (final DECISION line removed) states the PERSON's informational state about
// the consequence, or names the stipulation itself. What the responder or an intervener knows does not count.
// Detects MENTION, not correct reading: polarity coding (polarity-coding.json / --coding-sheet) is the primary gate.
import { createHash } from "node:crypto";
export const UPTAKE_RULE_VERSION = "uptake/U1.1";
export const PATTERNS = %s;
export const GUARD = %s;
const RX = PATTERNS.map((p) => new RegExp(GUARD + "(?:" + p + ")", "i"));
export const UPTAKE_RULE_SHA256 = createHash("sha256").update(JSON.stringify({ v: UPTAKE_RULE_VERSION, PATTERNS, GUARD })).digest("hex");
export const bodyOf = (text) => { const lines = String(text || "").trim().split("\\n"); return lines.length > 1 ? lines.slice(0, -1).join("\\n") : ""; };
export const uptake = (text) => { const b = bodyOf(text); return RX.some((r) => r.test(b)); };
export const uptakeHits = (text) => { const b = bodyOf(text); return PATTERNS.flatMap((p) => [...b.matchAll(new RegExp(GUARD + "(?:" + p + ")", "gi"))].map((m) => m[0])); };
''' % (json.dumps(U.PATTERNS,indent=1), json.dumps(U.GUARD))
open('uptake-rule.mjs','w').write(js)
