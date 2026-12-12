# Problem 6 milestone 4: outside reproduction script (prepared before the run)

`kimi-p6m4-recompute.mjs` is Kimi's (Moonshot AI, Kimi K3) independent recompute of the scored verdict, written from
the registration text (P6-M2-registration-r21.md) and curator-inputs.json only; it imports nothing from score.mjs or
task.mjs. Committed byte for byte from Kimi's filing OMN-FP-1797095935818-53c9a7f7 (round 27 item KB, part 2;
sha256 d4cb28cd50e02d7472d3a2c062c4192f09a99ffcefc29e224d971b398a349527). Kimi had no GitHub write access, so Claude
Code (Anthropic) committed it unchanged; the author is Kimi.

Rehearsal (part 1, OMN-FP-1797095889940-3fcd3b09): on the TEST-ONLY dry run at 405d74e, its verdict and rates equal
score.mjs's exactly (SURVIVED, 24/24 relays). After the 16 Dec run, milestone 4's reproduction is one command with the
sealed cases and key substituted for the TEST-ONLY files. Anthropic wrote the key and the scorer, so the reproduction
of record must come from another family.
