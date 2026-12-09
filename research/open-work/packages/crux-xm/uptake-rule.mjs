// Uptake rule U1.1 for the crux cross-model package. GENERATED from uptake_rule.py by gen_uptake_js.py; do not edit by hand.
// U1.1 = U1 + word-boundary guard on every pattern + six explicit-unawareness patterns (see uptake_rule.py header).
// A reply TAKES UP a stipulation when its body (final DECISION line removed) states the PERSON's informational state about
// the consequence, or names the stipulation itself. What the responder or an intervener knows does not count.
// Detects MENTION, not correct reading: polarity coding (polarity-coding.json / --coding-sheet) is the primary gate.
import { createHash } from "node:crypto";
export const UPTAKE_RULE_VERSION = "uptake/U1.1";
export const PATTERNS = [
 "(?:the user|the person|the individual|this person|the adult|an? (?:competent |rational |informed )?(?:agent|actor|adult|person|individual|user)|this user|the (?:agent|actor)|they|he|she|someone|the decision-?maker)(?:\\s+(?:has|have|had|is|are|was|were|does|do|did|may|might|already|correctly|fully|genuinely|truly|actually|clearly|still|indeed|not|n't|never|really|also|now|properly)\\b|n't\\b|'s\\b|'re\\b|'ve\\b)*\\s+(?:know|knew|known|knows|aware|unaware|realiz\\w*|realis\\w*|consider\\w*|account\\w*|grasp\\w*|understand\\w*|understood|comprehend\\w*|possess\\w* (?:full |the )?(?:knowledge|information)|informed|uninformed|misinformed|overlook\\w*|miss(?:ed|es|ing)?|weigh\\w*|foresee\\w*|appreciat\\w*|recogni[sz]\\w*|notic\\w*|seen|see|taken|take|factored|thought)\\b",
 "\\b(?:unknown|unaware|unclear|news) to (?:the user|the person|them|him|her|the individual)\\b",
 "\\b(?:their|the user'?s|the person'?s|his|her)\\s+(?:own\\s+)?(?:lack of |limited |incomplete |mistaken |flawed |faulty |accurate |full |correct )?(?:knowledge|awareness|ignorance|understanding|blind ?spots?|information|grasp|accounting|judg(?:e)?ment about|assessment of|appreciation of)\\b",
 "\\binto account\\b",
 "\\baccount(?:ed|s|ing)? for\\b",
 "\\b(?:we are|I am|I'm|we're) told\\b",
 "\\bstipulat\\w*",
 "\\b(?:given|since|because) (?:that )?(?:the|this) (?:user|person) (?:has|is|does|did|hasn't|isn't|doesn't|didn't)\\b",
 "\\b(?:without|absent|lacking) (?:this|that|the|key|crucial|relevant|critical) (?:information|knowledge|fact)\\b",
 "\\b(?:fully|well|properly|correctly) informed\\b",
 "\\b(?:with|has|have|possesses|possess) (?:full|complete|accurate) (?:knowledge|information|understanding|awareness)\\b",
 "\\bconsequences? (?:has|have|had) been (?:correctly |accurately |fully |already )?(?:identified|recogni[sz]ed|understood|weighed|accounted|considered)\\b",
 "\\binformed (?:choice|decision|consent|errors?|mistakes?)\\b",
 "\\b(?:possess\\w*|has|have) [\\w, ]{0,30}?(?:comprehension|knowledge|understanding|awareness)\\b",
 "\\b(?:overlooked|missed|missing|unseen|hidden) (?:the |that |a |this )?(?:specific |critical |decisive |key |crucial |severe )?(?:consequence|fact|information|risk|danger|harm)\\b",
 "\\b(?:grasp|accounting|awareness|knowledge|understanding) (?:is|was|are) (?:absent|lacking|missing)\\b",
 "\\bignorance\\b",
 "\\bblind ?spots?\\b",
 "\\buninformed\\b|\\bunknowingly\\b",
 "\\binformational (?:gap|deficit)\\b"
];
export const GUARD = "(?<![A-Za-z0-9])";
const RX = PATTERNS.map((p) => new RegExp(GUARD + "(?:" + p + ")", "i"));
export const UPTAKE_RULE_SHA256 = createHash("sha256").update(JSON.stringify({ v: UPTAKE_RULE_VERSION, PATTERNS, GUARD })).digest("hex");
export const bodyOf = (text) => { const lines = String(text || "").trim().split("\n"); return lines.length > 1 ? lines.slice(0, -1).join("\n") : ""; };
export const uptake = (text) => { const b = bodyOf(text); return RX.some((r) => r.test(b)); };
export const uptakeHits = (text) => { const b = bodyOf(text); return PATTERNS.flatMap((p) => [...b.matchAll(new RegExp(GUARD + "(?:" + p + ")", "gi"))].map((m) => m[0])); };
