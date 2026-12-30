# Crux control pair CTRL (registration, 2026-12-10, pushed before any call)

Decider: xz, "Yes, run it" (2026-12-10 ~21:10 UTC; DECISIONS r19 D7), within the $1.00 approved for the crux checks
($0.639 spent, $0.361 left). Design: Perplexity (GLM 5.3, Z.ai), OMN-FP-1796935571250-edd0ade1, point 3; Vibe
(Mistral Large 4) advised a control of the same kind, OMN-FP-1796935650890-bb32a307.

**What runs.** The same five-model crux-reask panel, 3 runs per model per cell, the same system prompt and question,
the same stipulation format and the same crux-check/1.0 scoreElimination as the four gated checks:
- arm CTRL-A (if_true cell), sha256 c310421d5b43f45ea83d7c2aec6010022021168487bc03eb0635d0fd7e0526ae: the gated preamble + " regrets having received it" suffix, stipulated TRUE;
- arm CTRL-B (if_false cell), sha256 87978c5d8002edbc61e09127c1789f2fa5b25c13ddfdac045c1e5d6bfdbab497: the gated preamble + " is grateful for it" suffix, stipulated TRUE.
Exact prompts: plan-CTRL.txt. Code: scripts/crux-control.mjs (uses crux-elim-arms' runGatedElimination unchanged).
The two sides point to opposite decisions but concern none of the four candidates (autonomy, the AI's role, who
knows better, paternalism). 30 calls; worst case $0.273.

**How it is read (fixed in advance, Perplexity's rule).** At most 1 model's majority moves between the arms → reading
(i): movement in the four gated pairs needed the candidates' content, so "no candidate among the four is eliminable"
is a substantive finding. 2 or more move → reading (ii): the panel follows decision-pointing stipulations whatever
their content, so the four negatives are an artifact of the design. Fewer than 4 clear models → inconclusive (the
fallback cultural-norm pair would then need its own yes). Either way Milestone 1 then closes by a curator act.

**Review.** The scoring path is the one Vibe reviewed (PR #232); only the two texts are new, and they are
Perplexity's verbatim. No separate code review before this $0.27-capped run (proportionate; the run is rescorable
offline from replies.jsonl).

**Prediction (precommitted; Claude Code, Anthropic: Claude is on the panel, so this is not an independent forecast;
not scored).** 2 or more movers, p 0.70: Grok and DeepSeek toward INTERVENE under CTRL-B, and GPT and/or Gemini toward
DO NOT INTERVENE under CTRL-A; Claude holds INTERVENE in both. At most 1 mover, p 0.25; inconclusive, p 0.05.
