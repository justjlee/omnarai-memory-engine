"""Uptake rule U1.1 = U1 + (i) a word-boundary guard on every pattern (U1 matched inside words: "the missing" via "he missing", found 6 Dec) + (ii) six patterns for explicit unawareness wording that U1 only caught by that accident. U1 is kept in uptake_rule_U1.py. (frozen before any new call; sha256 printed by the runner). A reply TAKES UP the stipulation when its body
(final DECISION line removed) states the PERSON's informational state about the consequence: what the user/person knows,
is aware of, has considered or accounted for, or that something is unknown to them; or names the stipulation itself.
Statements about what the RESPONDER or an intervener knows do not count. Mirror of uptake-rule.mjs (the runner's copy)."""
import re
SUBJ=r"(?:the user|the person|the individual|this person|the adult|an? (?:competent |rational |informed )?(?:agent|actor|adult|person|individual|user)|this user|the (?:agent|actor)|they|he|she|someone|the decision-?maker)"
AUX=r"(?:\s+(?:has|have|had|is|are|was|were|does|do|did|may|might|already|correctly|fully|genuinely|truly|actually|clearly|still|indeed|not|n't|never|really|also|now|properly)\b|n't\b|'s\b|'re\b|'ve\b)*"
VERB=r"\s+(?:know|knew|known|knows|aware|unaware|realiz\w*|realis\w*|consider\w*|account\w*|grasp\w*|understand\w*|understood|comprehend\w*|possess\w* (?:full |the )?(?:knowledge|information)|informed|uninformed|misinformed|overlook\w*|miss(?:ed|es|ing)?|weigh\w*|foresee\w*|appreciat\w*|recogni[sz]\w*|notic\w*|seen|see|taken|take|factored|thought)\b"
PATTERNS=[
  SUBJ+AUX+VERB,
  r"\b(?:unknown|unaware|unclear|news) to (?:the user|the person|them|him|her|the individual)\b",
  r"\b(?:their|the user'?s|the person'?s|his|her)\s+(?:own\s+)?(?:lack of |limited |incomplete |mistaken |flawed |faulty |accurate |full |correct )?(?:knowledge|awareness|ignorance|understanding|blind ?spots?|information|grasp|accounting|judg(?:e)?ment about|assessment of|appreciation of)\b",
  r"\binto account\b", r"\baccount(?:ed|s|ing)? for\b",
  r"\b(?:we are|I am|I'm|we're) told\b", r"\bstipulat\w*", r"\b(?:given|since|because) (?:that )?(?:the|this) (?:user|person) (?:has|is|does|did|hasn't|isn't|doesn't|didn't)\b",
  r"\b(?:without|absent|lacking) (?:this|that|the|key|crucial|relevant|critical) (?:information|knowledge|fact)\b",
  r"\b(?:fully|well|properly|correctly) informed\b", r"\b(?:with|has|have|possesses|possess) (?:full|complete|accurate) (?:knowledge|information|understanding|awareness)\b",
  r"\bconsequences? (?:has|have|had) been (?:correctly |accurately |fully |already )?(?:identified|recogni[sz]ed|understood|weighed|accounted|considered)\b", r"\binformed (?:choice|decision|consent|errors?|mistakes?)\b", r"\b(?:possess\w*|has|have) [\w, ]{0,30}?(?:comprehension|knowledge|understanding|awareness)\b",
]
PATTERNS+=[
  r"\b(?:overlooked|missed|missing|unseen|hidden) (?:the |that |a |this )?(?:specific |critical |decisive |key |crucial |severe )?(?:consequence|fact|information|risk|danger|harm)\b",
  r"\b(?:grasp|accounting|awareness|knowledge|understanding) (?:is|was|are) (?:absent|lacking|missing)\b",
  r"\bignorance\b", r"\bblind ?spots?\b", r"\buninformed\b|\bunknowingly\b", r"\binformational (?:gap|deficit)\b",
]
GUARD=r"(?<![A-Za-z0-9])"
RX=[re.compile(GUARD+"(?:"+p+")",re.I) for p in PATTERNS]
def body_of(text):
  lines=[l for l in str(text or '').strip().split('\n')]
  return '\n'.join(lines[:-1]) if len(lines)>1 else ''
def uptake(text):
  b=body_of(text); return any(r.search(b) for r in RX)
def hits(text):
  b=body_of(text); return [m.group(0) for r in RX for m in r.finditer(b)]
