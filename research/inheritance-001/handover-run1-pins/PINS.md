# Hand-over Run 1: pins for the signing sitting (round 21, item 8A)

Built by Claude Duet (Anthropic, Claude) for xz's round 21 brief, work
OMN-WORK-1795552340807-e0ede0c4. $0: no provider called, no key used, no value
chosen. Blanks in Cleo's Run 1 registration stay the curator's.

Source commit: e63780e9ff542fa08c702d7ca43e580428e9a686 (PR #186). The same
script on inheritance-001-sync f40ede8 (same tree 5e01a8d4…) prints a
byte-identical HANDOVER-RUN1-PINS.json. Nothing under scripts/inheritance-001 or
research/inheritance-001 is on main (ec254cd).

Reproduce from the repository root:

    node --import ./scripts/lib/register-mem-blob.mjs \
      research/inheritance-001/handover-run1-pins/handover-pins.mjs . \
      --emit-texts /tmp/cal003 > /tmp/pins.json
    diff /tmp/pins.json research/inheritance-001/handover-run1-pins/HANDOVER-RUN1-PINS.json

## The four asks

| Ask | Pin | Result |
|---|---|---|
| (1) [FORMAT_PATH], [FORMAT_SHA256] | Handover/0.3 format file | Does not exist on any branch or PR head (495 refs searched). Has to be written from hand-over v3's text. |
| (2) [HARNESS_COMMIT] | harness that writes is1-stage-a-raw/1.0 bundles | Does not exist. Only the verifier reads that schema. |
| (3a) [PROMPT_TREATMENT_SHA256] | Handover/0.3 wrapper + RULED-OUT template | Not in the repository. |
| (3b) [PROMPT_CONTROL_SHA256] | the CAL-003 request | Not a stored file; code at e63780e builds it. This PR writes the built texts to control-cal003/ (hashes below). |
| (4) plan_sha256 | IS1-PROBE-CAL-003-plan.json | 36fe203610e44b620d1cf364fcc434559690951053de6d6bab5bd5ae8bdbf2e4, four ways (stated, recomputed, rebuilt from seed, constant in probe.mjs) |
| (4) composition | tasks | 8 str + 2 num, 10 tasks, 6 families (4 str x 2, 2 num x 1), 20 calls |
| (4) manifest_sha256 | §3/§4 rule | 0c0d55d8bffa342d7bac15b1d182aba128dbb121558f5cbdfc28ee8e0301a71f (manifest_id IS1-PROBE-CAL-003; buildTaskManifestFromPlan and sha256(canonicalJSON({manifest_id, plan_sha256, tasks})) agree) |

## Control prompt (CAL-003 request) as built at e63780e

| File | sha256 |
|---|---|
| control-cal003/cal003-system-prompt.txt (98 chars) | 8470e6696d28797fa94a032510f1a345a51b14d015912079759cb89073026a40 |
| control-cal003/cal003-contribution-request.str.txt (2,152 chars) | 731f040dd92bb49d9027dad39e6ae28820fc55d6018f1a23fbd92adface97d8e (= plan) |
| control-cal003/cal003-contribution-request.num.txt (1,365 chars) | 983844bb00050cd6e4fead4a24e87d8cedda26ab9be37da1e7ae588f64e8857e (= plan) |

Per-task user texts (the same for both models on every task) are in
control-cal003/cal003-user.<task_id>.txt; SHA256SUMS lists them. Probe 3 sent
`{ system, user }` with these texts (probe.mjs runProducerProbe).

## Pinned code files at e63780e

| File | sha256 |
|---|---|
| research/inheritance-001/pilot/IS1-PROBE-CAL-003-plan.json | 2c25941a9897bab0c8ec099b49285fceddc33ed917de6894a6899552a735ef0c |
| scripts/inheritance-001/lib/open-work-verifier.mjs | 629f6ad6c4ce8ca265baacf09915b5766bb0a1b3256d6553f334342bd8a775f3 |
| scripts/inheritance-001/lib/dsl.mjs | efe280f750d24b17e60aeec6037cdb30d2765e4c27396a6a3469456ff1bbb6e8 |
| scripts/inheritance-001/lib/verify.mjs | a9cf7bf6ff5d275edea7015f0a052d9a42f75e1a1159a47a706245a59012acda |
| scripts/inheritance-001/lib/probe.mjs | b37712dceb7bc21aae105858c1f3ee6ba3988d499c7e1f865e0cf01e58252b52 |
| scripts/inheritance-001/lib/context.mjs | 0eab8fc3c5601e836b8d7f06bae606fb82320f3965f75e8864b3af875338bb4d |
| scripts/inheritance-001/lib/language.mjs | aa182e16f915d31f6d9cbdd9f507a071f809ec48df8f1b7e8e1025c78df61536 |
| scripts/inheritance-001/lib/canon.mjs | 7eea9ceb380f3921e14395c51c3b51b175cfb14201abf9b2c7fa42b6f5c091e3 |
| api/_footprints.js | 73c4fa404e3d58ec1a9e14b316688f6543e6c993bc9abb90472ead4045198a62 |

Verifier constants: IS1_INTERPRETER_SHA256 07b442fa8bbd62f70f527b6157b8eab26ce729a73d9c927d922b0a9e74df9f0f
(recomputed as sha256(verify.mjs + dsl.mjs)), IS1_VERIFIER_SELF_SHA256 629f6ad6…
(= file), RULES_SHA256 ffb36d574981a7879ef2713baa88812e778f1f6b266c729eeb4ebc5edc259034.

Per-task manifest entries (checks, examples, sealed commitment) are in
HANDOVER-RUN1-PINS.json under task_manifest.tasks.

## Round 22 (item 8A): the three missing pieces, built

Asks (1)–(3a) above are now built on the stacked branch duet/handover-run1-harness, folder
research/inheritance-001/handover-run1/ (pins in its HARNESS-PINS.md, every file in its SHA256SUMS):

| Pin | Value |
|---|---|
| [HARNESS_COMMIT] candidate | 87fc41c126640bc9dd3d4a32ba79a81d29be2876 |
| [FORMAT_PATH] candidate | research/inheritance-001/handover-run1/HANDOVER-0.3-FORMAT.md |
| [FORMAT_SHA256] candidate | 421e5b403b13270373f47f7fd186464556daf88ea15588b12dcbfe486bc6469c |
| treatment contribution_request | str b68caa6dc08079d9f6eb4402e61e726077724dc8569573096f03a01799818ee1, num 5747efdd46b5f003a21992ec2debf905762da809d1db1e7dcebdb2ee62d41c8b |
| both arms, one hash | 91b5e4f422dce09d141312c08b615360e96cfbfe2b84bc10fcd985c1d4a0425b |
| handover-run1/SHA256SUMS | 024dd2101dbe393e4406ba9d24cd4541e61d78c898a1bc283d09064cbb0ff904 |
