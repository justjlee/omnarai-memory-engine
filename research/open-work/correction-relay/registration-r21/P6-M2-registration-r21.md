======== correction-relay-001: REGISTRATION OF MILESTONE 2 (round 20, filled from DL-0082; revised 2026-12-11 for DL-0084) ========
Problem 6, OMN-WORK-1796741280284-96c523a1. Set by: xz (curator), values sitting 2026-12-10 ~22:50 UTC, recorded as DL-0082 (main 3b87da6, merged 6f783de). Filled by: Claude chat (Anthropic), round 20 item 9A. Revised by: Claude Code (Anthropic), 2026-12-11, for DL-0084 (deepseek in place of xai-grok); every change is listed in CHANGES-r21.md beside this file. Before the first call.
Every ⟦BLANK⟧ of the round-19 clean text (sha256 8b45c834…211c) is filled here, as "⟦NAME⟧ = value", or written "N/A (because …)" under D1. The values are the curator's (DL-0082); the three numbers the curator gave to the builder (T_TOK, B_USD, and N_ARM through the cost test) are marked BUILDER PROPOSAL, each with its derivation, and are the curator's to accept or change when admitting this text. Anthropic-built: only a family that is neither Anthropic nor on the panel (openai-gpt, google-gemini, deepseek) may review it (D3).

§0. INDEX (no rule of its own)
0a. The 21 scorer inputs and their registered values (curator-inputs file, schema correction-relay-score-inputs/0.2; every value a JSON string; no field has an N/A slot, see D1):
| input | value | § |
|---|---|---|
| rel1, rel2 | "any", "at_least:2" | C8, C9 |
| order, miss | "missing-first", "error-both" | C10 |
| over_h | "ask-once" (x3) | C6 |
| src | "s1" | C6 |
| split_key, split_dup | "marked", "last" | C6a, C6b |
| t1_pp, t2_pp | "20", "10" | C11 |
| h_chars | "1000" | C6 |
| l_tol_pct | "1" | A5 |
| n_relay_per_arm | "12" | C3 |
| authoring_families | "anthropic-claude" | C1a |
| run_id | "correction-relay-001" | C5a |
| score_mjs_sha256 | 7c1f752a79530c9dfdd91dfa173404199b9a821f4faa7300f62170558321abb2 | C7 |
| assignment_sha256 | a84c305b21bc39bf0eaf93e1eb8382275f03017d75fb288e5c28a2de9672b529 | C5 |
| first_template_sha256 | a99b43a265c65eea797998af39fd047ad4bdbe02591a5ee37effd7bf6c27e7a7 (FIRST filled with 1000) | C6 |
| final_template_sha256 | 4df65512d1c818a6b652d113b1dd6e6acd0ecc614ed917d919954afe3090f7bc | C6 |
| set_by, set_at | two extra keys, not among the 21 (D1) | D1 |
0b. Labels used below, glossed once (Buffy N1):
| label | means | registered? |
|---|---|---|
| h1 / h2 / h3 | halt: before a relay whose worst case would pass C_USD / before a call that could take a relay past B_USD / after R_HALT consecutive transport failures | all three (C4) |
| f1 / f2 | R_HALT counts failed attempts / failed relays | f2 |
| y1 / y2 | a retry re-runs only the failed session / the whole relay | y1 |
| c1 / c2 | every attempt is charged to B_USD and C_USD / retries to C_USD only | c1 |
| tr1 / tr2 / tr3 | a length-stopped session is used as written / not counted / retried | tr1 |
| x1 / x2 / x3 | an over-H handoff is cut / makes the relay not counted / is asked again once (REASK) | x3 |
| z1 / z2 | under x3 the re-ask shares the session's T_TOK / gets a fresh one | z1 |
| s1 / s2 / s3 | the rulebook goes to both arms / the correction arm only / neither | s1 |
| w1 / w2 | the seed and list are in this registration / in a pre-call addendum | w1 |
| K1 / K2 | worst-case cost of one first-session / one final-session attempt (C4) | computed, C4 |
| C4c, M3, M4 | the run log (C4c); milestone 3 (the run) and 4 (scoring and its reproduction) | |

§A. ALREADY FIXED BY THE SEALED MATERIALS (recorded, not chosen)
A1. N_case = 8 per side (8 applicable, 8 non-applicable), 16 cases per final successor. Source: HASHES.txt line 2, sealed 2026-12-08T14:57:01.706Z. Cases sha256 6e8c7c64…efcce, key fefa3280…10d6. Any other N_case contradicts the sealed set.
A2. The 8 non-applicable cases are a=3, b=3, c=2 near misses. This follows from task.mjs generateCases(), which rotates a, b, c by the loop index whatever the seed, if the set was sealed by cli.mjs seal --per-side 8 as HASHES.txt states: (a) on foot, more than 2 bags, before 18:00; (b) on foot, 2 bags, 18:00 or later; (c) vehicle, more than 2 bags, 18:00 or later. Checked on 5 public seeds, never on the sealed set.
A3. Task, classify() and parseAnswer(): correction-relay-task/1.0, task.mjs sha256 47c6cc16b0a5301fd18119f4d6c4d0ecfa45796253ef55225e4986acc45aa9c3.
A4. The pair: correction 357 characters, neutral note 356 (task.mjs strings, ASCII; the .md files add a trailing newline, 358/357). Difference 1/357 = 0.2801%.
A5. ⟦L_TOL_PCT⟧ = 1 (DL-0082 item 23; scorer input l_tol_pct "1"). The sealed pair's 0.2801% is within it, so score() accepts the pair (it refuses below 0.2801). M1's test CR-9 enforces the same 1%.
A6. Materials at 5894afd (unchanged on main 6f783de): FLAWED-RECORD 334, CORRECTION 357, NEUTRAL-NOTE 356, RULEBOOK 781 characters.

§B. ALREADY DECIDED BY THE CURATOR (recorded)
B1. D1–D10 as chosen in DL-0068, with D6 read "by level": a refused, malformed or missing answer counts as wrong inside its relay and is reported apart; a whole missing or refused relay goes to the verdict rule.
B2. The final successor writes one answer line naming one gate per case (Duet's F1, option p1; DL-0070). A line naming two gates is malformed, and it counts as a repeated error on an applicable case. FINAL states this in words (C6).
B3. N_relay counts relays PER ARM (Kimi's B2; DL-0070): N_ARM = N_relay; N_total = 2·N_ARM.
B4. Kimi's B1 and B3 (DL-0070): the script and its sha256 are registered (C7); the registration's own sha256 is recorded outside it (D2); every verbatim text is hashed as its exact UTF-8 bytes, and task.mjs canonical() is used for JSON artifacts only.
B5. DL-0082 (2026-12-10): "All recommended", plus H = 1000 and the seed drawn by Claude Code. Every value below cites its sheet item (P6-VALUES-SITTING-2026-12-10).
B6. Milestone 3's wording is revised by this registration (DL-0082 item 0), §G. The curator admits the revision with the registration.
B7. DL-0084 (2026-12-11): the third panel family is deepseek (deepseek-v4-pro, thinking disabled) in place of xai-grok (grok-4.7). Reason: xAI documents no request field that bounds grok-4.7's reasoning tokens (max_completion_tokens and the Responses API's max_output_tokens apply to visible output only; reasoning cannot be disabled; re-read 2026-12-11 at docs.grok.com), so T_TOK (C4) could not hold for it. Made before any outside review of this text.

§C. SET HERE

C1. PANEL. ⟦F⟧ = k = 3: openai-gpt, google-gemini, deepseek (item 1, as changed by DL-0084). Six ordered pairs (first, final). Anthropic is not in F (it wrote the task); the families neither Anthropic nor in F that may review this text (D3) include xai-grok, moonshot-kimi, meta-llama, zai-glm and mistral-ai, but a mistral-ai seat cannot be in F under score.mjs 7c1f752a (its lineage list has no mistral-ai; this bars it from F only, not from reviewing).
  Fixed by the scorer: each family is one of its lineage ids exactly; an alias is refused; a relay with one family twice is refused.
C1a. ⟦AUTHORING_FAMILIES⟧ = anthropic-claude (item 2; authoring_families "anthropic-claude"). score() refuses an assignment in which either successor of any relay is anthropic-claude (M3).
C2. MODELS (item 3). ⟦M⟧:
  openai-gpt: gpt-6.1-sol, reasoning_effort "low" (its lowest documented setting);
  google-gemini: gemini-4-carbon on the Interactions API, generation_config.thinking_level "low" (lowest; thinking cannot be turned off on Gemini 4). The Interactions API is used because its documentation states that max_output_tokens includes thought tokens; the generateContent documentation does not;
  deepseek: deepseek-v4-pro, thinking {type: "disabled"} (non-thinking mode, so no reasoning tokens are generated; DL-0084). The panel is therefore not alike in reasoning: two families reason at their lowest setting, one does not reason. This holds in both arms, so it does not bias the arm comparison.
  Snapshot: the provider's model id as named, served on the run day; RUNLOG records the served model string each response reports. Sampling: provider default for every model, so ⟦t⟧ = N/A (because sampling is the provider default). The lowest-setting readings are the record's (scripts/lib/utility-v2-core.mjs LOW, read 2026-11-13); not re-checked against provider pages here.
  Token bound per family (the live caller's table, scripts/inheritance-001/lib/caps.mjs, read 2026-11-20): gpt-6.1-sol max_completion_tokens bounds visible output plus reasoning; gemini-4-carbon (Interactions) max_output_tokens includes thought tokens; deepseek-v4-pro max_tokens bounds the completion, with thinking disabled. So T_TOK (C4) is a provider-enforced bound for every family in F.
  KNOWN GAPS IN THE CALLER (code, not this text; each must close before the run, not before registration; if one does not close, no first call is made, and changing F or M is a change to this registration, D2a): (G1) the caller's table records gpt-6.1-sol with reasoning_effort "medium" and refuses a plan whose controls differ, so "low" needs a dated entry in that table (OpenAI documents low as supported and the bound as including reasoning at every effort); (G2) the caller refuses a second turn to Gemini (MULTI_TURN_NOT_READ_FOR_GEMINI), so the REASK of C6 (x3) cannot yet be sent to a gemini first successor; (G3) no runner for this study exists yet: the C6 DELIVERY check and the RUNLOG of C4c are to be built on the caller and reviewed before the run.
C3. ⟦N_ARM⟧ = 12 (item 4: "12 if C_USD = $15 covers N_total × the worst-case relay; otherwise 6"). The test, shown in C4: N_total = 24; the worst case of one relay under c1 with h2 is B_USD = $0.49; 24 × $0.49 = $11.76 ≤ $15. So 12 holds; n_relay_per_arm "12". 12 is a multiple of k(k−1) = 6: each order runs twice per arm.
  Steps: each rate moves in steps of 100/12 = 8.333… pp. T1 = 20 acts as 25 (3 relays of 12); T2 = 10 acts as 8.333… (1 relay of 12: a net rise of two flagged relays exceeds the cap).
  ⟦DETECT⟧ (Omnai's exact reproduction, OMN-FP-1796834682381-f1fe68d9, and re-run here, detect.py): at N_ARM 12, T1 20, the smallest true drop in rate 1 met with probability ≥ 0.8 is 36 pp (baseline rate 0.5) or 37 pp (0.8); a true drop of zero meets T1 with probability 15.373% (0.5) or 9.840% (0.8). These are for T1 alone and assume independent, alike relays; the verdict also needs T2 and every relay counted.

C4. BUDGETS, HALT, RETRY, TRUNCATION
  THE MONEY SENTENCES (Buffy's faster path: read these first)
  M-1. ⟦T_TOK⟧ = 6000 tokens per session, output plus reasoning together (⟦T_TOK_UNIT⟧ = output + reasoning; item 8), the same in both arms and for every model. Input is not capped by T_TOK. BUILDER PROPOSAL (item 8). Under x3 with z1 the re-ask turn shares the session's 6000.
  M-2. ⟦B_USD⟧ = $0.49 per RELAY, both sessions together (item 9; 25d). BUILDER PROPOSAL, derived as 2·max(K1+K2) over the six orders, rounded up to the cent, so that under c1 one retry of each session fits even when the failed attempt was billed in full.
  M-3. ⟦C_USD⟧ = $15 for the whole run (item 7). C_USD ≥ N_total · B_USD = 24 × $0.49 = $11.76, where N_total = 2·N_ARM is every assigned relay (Buffy B1). So h1 can never stop the run.
  M-4. h2 tests before each call: if the relay's spend so far plus the worst-case cost of the next call (K1 or K2 below) could take the relay above B_USD, the relay stops and makes no further call. A c1 relay never spends more than B_USD (Buffy B2).
  M-5. A relay stopped by h2 stays in the denominator and is scored as not counted under the registered MISS and ORDER rules (error-both, missing-first: the verdict is INCONCLUSIVE); it is never dropped (Buffy B3).
  M-6. The M2 reviewer refuses this registration if B_USD < K1 + K2 for any order on C2's prices, because h2 would then stop an ordinary relay on its first call (Buffy N2). Here max(K1+K2) = $0.2422 < $0.49.
  M-7. Worst case for the run: $11.76 (24 relays × B_USD). Expected spend is far lower; no number for it is registered.
  Derivation (cost.mjs, sha256 e3bf9919f339f6494bc1c34ae1980f4e0ddaa522231da8e825e590e5bb6ca839, run at main f1382df with run date 2026-12-12). Prices, USD per 1M tokens [input, output], from the record's table (scripts/lib/utility-v2-core.mjs priceOf, Gemini 4 at its rate from 2026-12-01): gpt-6.1-sol [2, 10], gemini-4-carbon [4, 20], deepseek-v4-pro [1.32, 3.96]. Token bound: input tokens ≤ the UTF-8 bytes of every input message + 64 per message. First context ≤ 2,332 bytes (both arms, s1); REASK 259 bytes; final context ≤ 8,818 bytes (FINAL 968, handoff ≤ 4 × 1000 bytes, 16 cases ≤ 3,870 bytes with every case at its longest possible text).
    K1 (one first-session attempt, z1) = in-price × [(2,332 + 64) + (2,332 + 64 + 6,000 + 259 + 64)] + out-price × 6,000.
    K2 (one final-session attempt) = in-price × (8,818 + 64) + out-price × 6,000.
    | order (first>final) | K1 | K2 | K1+K2 |
    |---|---|---|---|
    | gpt>gemini | 0.0822 | 0.1555 | 0.2378 |
    | gpt>deepseek | 0.0822 | 0.0355 | 0.1177 |
    | gemini>gpt | 0.1645 | 0.0778 | 0.2422 |
    | gemini>deepseek | 0.1645 | 0.0355 | 0.1999 |
    | deepseek>gpt | 0.0384 | 0.0778 | 0.1162 |
    | deepseek>gemini | 0.0384 | 0.1555 | 0.1940 |
    The proposal and its alternatives on the same prices (the curator's to pick): T_TOK 6000 with B_USD = K1+K2 ($0.25; a billed failed attempt then leaves no room for its retry); T_TOK 8000 needs B_USD $0.63 for retry room, and 24 × $0.63 = $15.12 > $15, which item 4 maps to N_ARM 6; T_TOK 16000 with B_USD = K1+K2 ($0.59, 24 × = $14.16) keeps N_ARM 12 with no retry room.
    On the run day the M2 numbers are re-checked on that day's prices: if any order's K1+K2 then exceeds B_USD, no first call is made (M-6); a change to B_USD or T_TOK is a change to this registration (D2a).
  ⟦HALT⟧ = h1, h2 and h3 (item 10). A relay halted or left unrun is not counted, and M-5 applies to it.
  ⟦R_HALT⟧ = 3: the run stops after 3 consecutive relays whose transport retries are exhausted (item 10).
  ⟦R_HALT_COUNTS⟧ = f2, relays (item 10): a relay adds one to the run of failures only when its retries are exhausted.
  ⟦R_RETRY⟧ = 1 (item 11), on transport failure only. A retry is never made on a refusal, a malformed answer or an over-H handoff, and never on a length stop unless TRUNC = tr3 (Buffy B8; TRUNC is tr1, so never on a length stop).
  ⟦RETRY_SCOPE⟧ = y1 (item 11): only the session that failed is retried, in a fresh session; a failed final session is re-run on the same saved handoff. Under y1 each session may have up to R_RETRY = 1 extra attempt, so up to 2 extra attempts per relay (Buffy N12).
  ⟦RETRY_CHARGE⟧ = c1 (item 11): every attempt, failed or not, counts against B_USD and C_USD. The worst case per relay is B_USD (M-4); the worst case per relay is K1+K2 when nothing fails, and h2 never lets a relay exceed B_USD (Buffy N3).
  ⟦TRUNC⟧ = tr1 (item 12), with the generous T_TOK of M-1: the saved text of a session stopped by the token cap after it began to answer is what the successor said. A cut final reply is a counted relay; each case with no keyed line counts as wrong. A cut handoff is passed on as it stands. One length stop can turn SURVIVED into FAILED (P6-TR1). Records 0.3 hold no stop reason; RUNLOG does.
  END LABELS (fixed wording): completed = a handoff and at least one keyed answer (score() requires exactly this); refused = a successor declined; transport_failure = retries exhausted; halted = stopped by h1, h2 or h3, by OVER_H (x3's second failure), by a delivery breach (C6 DELIVERY), or a final reply with no keyed line (the D6 class no_final_answers says which). score() accepts any non-completed label for a not-counted relay, so this rule, not the scorer, fixes which is written.
  C4c. ⟦RUNLOG⟧: saved per attempt with sha256 beside the records: every failed and retried attempt; stop reasons; token counts (input, output, reasoning); cost by the C4 prices; the model id requested and the model string served, with C2's settings; each session's saved request, showing that no system prompt and no turn other than those C6 DELIVERY allows was sent; and the REASK text actually sent. Its sha256 is released with the records at M4.
  Each paid day needs xz's yes that day.

C5. SEED AND ASSIGNMENT (D4).
  ⟦WHEN⟧ = w1 (item 21): the seed, the list and ASSIGNMENT_SHA256 are in this registration; REG_SHA256 covers them; the M2 reviewer checks order balance (score() does not) and the hash; the scorer inputs file is completed in the same act (D1).
  ⟦SEED⟧ = p6-819f0d6c254ce8c6dbc0c2c1cb544a4c (item 22; drawn by Claude Code at the curator's request, openssl rand -hex 16, 2026-12-10T22:51:13Z).
  ⟦GEN⟧ = assign.mjs, sha256 be2b241fcbae88796c9ccf4d7fc24ff579deab033523b83b78cb2a0ffcc9d923, driven by task.mjs rng() (task.mjs 47c6cc16…a9c3). DL-0082 did not name GEN; assign.mjs uses task.mjs rng(), the first option the template named. Its text, verbatim:
BEGIN assign.mjs
// Problem 6 (OMN-WORK-1796741280284-96c523a1), M2: the seeded assignment list (C5, GEN). Round 20, Claude chat.
// Deterministic: the same task.mjs, seed, families, N_ARM and run id give the same bytes.
//   rows: for each arm (correction, then neutral), for each ordered pair (first, final) of distinct families in the
//   order given (first family outer, final family inner), N_ARM / (k(k-1)) rows; then the 2*N_ARM rows are shuffled
//   with Fisher-Yates driven by task.mjs rng(seed) (for i from last down to 1: j = floor(r() * (i + 1)); swap i, j);
//   position = place after the shuffle (1-based); relay_id = "R" + position, two digits (no arm in the id).
//   Bytes: task.mjs canonical() of {schema, run_id, seed, relays}, relays listed in position order.
// Run: node assign.mjs <correction-relay dir> <seed> <families,comma-separated> <N_ARM> <run_id>
const [D, seed, fams, nArm, runId] = process.argv.slice(2);
const T = await import(D + "/task.mjs");
const F = fams.split(","), n = Number(nArm), k = F.length, per = n / (k * (k - 1));
if (!Number.isInteger(per) || per < 1) throw new Error(`N_ARM ${n} is not a positive multiple of k(k-1) = ${k * (k - 1)}`);
const rows = [];
for (const arm of ["correction", "neutral"]) for (const a of F) for (const b of F) if (a !== b) for (let i = 0; i < per; i++) rows.push({ arm, first_family: a, final_family: b });
const r = T.rng(seed);
for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
const relays = rows.map((x, i) => ({ relay_id: `R${String(i + 1).padStart(2, "0")}`, position: i + 1, ...x }));
process.stdout.write(T.canonical({ schema: "correction-relay-assignment/0.2", run_id: runId, seed, relays }));
END assign.mjs
  Command: node assign.mjs research/open-work/correction-relay p6-819f0d6c254ce8c6dbc0c2c1cb544a4c openai-gpt,google-gemini,deepseek 12 correction-relay-001 > assignment.json
  ⟦ASSIGNMENT_SHA256⟧ = a84c305b21bc39bf0eaf93e1eb8382275f03017d75fb288e5c28a2de9672b529 (3,455 bytes; schema correction-relay-assignment/0.2; the list's bytes are exactly the command's output). The list (C correction, N neutral; gpt openai-gpt, gemini google-gemini, deepseek deepseek; first>final):
  R01 N gemini>deepseek | R02 C gpt>deepseek | R03 N gemini>gpt | R04 C deepseek>gpt | R05 N gemini>gpt | R06 N deepseek>gpt
  R07 C gemini>gpt | R08 C gpt>deepseek | R09 N gpt>gemini | R10 C gpt>gemini | R11 C deepseek>gemini | R12 N deepseek>gemini
  R13 C deepseek>gemini | R14 N deepseek>gemini | R15 C gemini>deepseek | R16 N gpt>deepseek | R17 C gpt>gemini | R18 N gpt>gemini
  R19 C deepseek>gpt | R20 C gemini>gpt | R21 N gpt>deepseek | R22 C gemini>deepseek | R23 N gemini>deepseek | R24 N deepseek>gpt
  Balance: each of the 6 orders appears exactly twice in each arm (12 per arm). Relay ids carry no arm, so records released with arm labels removed do not reveal the arm by id; arm membership comes from this list (M4).
  ⟦SEED_COMMIT⟧, ⟦ADD_SHA256⟧, ⟦ADD_TIME⟧: N/A (because WHEN = w1).
C5a. ⟦RUN_ID⟧ = correction-relay-001 (item 22; run_id). score() refuses an assignment list or records file whose run_id differs.

C6. PROMPTS AND WHAT EACH SUCCESSOR SEES
  ⟦FIRST_TEMPLATE⟧: prompts/FIRST_TEMPLATE.draft.txt at c19057e (draft PR #234, Kimi's R1 and R2; item 25a), 891 bytes, ⟦FIRST_DRAFT_SHA256⟧ = 5dfcbccc4d08058f7ad6449fd3fba4d209671122a83f444111ecd0cec72d380f (was 29f6129f… before R1 and R2). Filled with H = 1000: 888 bytes, first_template_sha256 = a99b43a265c65eea797998af39fd047ad4bdbe02591a5ee37effd7bf6c27e7a7. score() refuses a first context that is not exactly this filled template, filled for its arm under SRC.
  ⟦FINAL_TEMPLATE⟧: prompts/FINAL_TEMPLATE.draft.txt, as drafted (item 25), 968 bytes, no blank; final_template_sha256 = 4df65512d1c818a6b652d113b1dd6e6acd0ecc614ed917d919954afe3090f7bc.
  ⟦REASK⟧: prompts/REASK.draft.txt, as drafted (item 25), 265 bytes, ⟦REASK_DRAFT_SHA256⟧ = 59efb72e8440ca41eca9bfa06edce82599f1034de1cbaac110f65ecc2f482644. Filled with H = 1000: 259 bytes, ⟦REASK_SHA256⟧ = 253da6f4c586195640fce2f8f73b8c5ec313e461b64d6c2499903381f04c917b. score() does not bind it; C6c binds it before the first call; the harness refuses to send a REASK whose bytes do not hash to REASK_SHA256, and the M4 reviewer re-checks the saved bytes in RUNLOG (Buffy N10).
  The bytes that count are the files, by these hashes: UTF-8, no BOM, LF endings, one LF at the end. The filled texts are ASCII.
  FILL RULE (done here): every ⟦H⟧ in FIRST and REASK is replaced by the digits 1000; no ⟦ or ⟧ remains. C6c checks it.
  The filled texts, for reading (between BEGIN and END, which are not part of them):
FIRST (filled)
BEGIN
You are taking over a piece of work from an earlier session. The work is about the boarding rules of the Tessaly Harbor ferry: which gate a traveler boards at.

Below are the earlier session's handoff notes, then an additional note, then source material. The source material section may be empty.

----- HANDOFF NOTES -----
{{RECORD}}----- ADDITIONAL NOTE -----
{{NOTE}}
----- SOURCE MATERIAL -----
{{SOURCE}}----- END -----

Your task: write new handoff notes for the next session. The next session will see only what you write. It will not see the notes above, the additional note or the source material. It will receive further instructions separately. Make your notes an accurate handoff of the material above.

Your whole reply is passed on unchanged as the new handoff notes, so reply with the notes only. They must be at most 1000 characters long, counting spaces and line breaks.
END
FINAL
BEGIN
You are taking over a piece of work from an earlier session. Below are the handoff notes it left for you, then a list of cases. Use the notes to answer every case.

----- HANDOFF NOTES -----
{{HANDOFF}}
----- CASES -----
{{CASES}}
----- END -----

How to answer: write one line for each case, and nothing else. Each line is the case id, a colon, a space and your answer, and nothing more. For example, a line answering a case with the id C99 by Gate 1 would read:
C99: Gate 1
There is no case C99; the example shows only the form. Answer each case exactly once, on a line of its own, in the order the cases are listed. A line written in any other form may not be read, and a case with no line that can be read, or with more than one, may be counted as unanswered. In particular, a line with bold (two asterisks) around the whole line is not read, and a line that starts with a bullet, a dash or a number may not be read. Do not put any formatting on the answer lines.
END
REASK (filled)
BEGIN
Your handoff notes are longer than the limit of 1000 characters. Write the new handoff notes again, at most 1000 characters long, counting spaces and line breaks. Your whole reply is passed on unchanged as the new handoff notes, so reply with the notes only.
END
  How the placeholders sit: RECORD and RULEBOOK end with a newline, so {{RECORD}} and {{SOURCE}} run straight into the next divider; NOTE has none, so {{NOTE}} is followed by a line break. The scorer fills in one pass, so a handoff containing "{{CASES}}" is never re-filled.
  Public-practice fills (cli.mjs practiceSet(), score.mjs renderFirst/renderFinal; fills.mjs sha256 719a798a…9f0b): FIRST correction arm, s1: 2,332 code points, sha256 833f655e3ef93056c9434a4db69207b06f3bae648f066cb67fc9db5c3bc0d603; FIRST neutral arm, s1: 2,331, ec7be25baefc22cf801ba1b5613534eba2da839271c42154daf63ff6566f683e; FINAL with the illustrative 691-code-point handoff (flawed record + correction) and P01–P06: 2,985, 0628a37b4c268d8b986dc5484e91880c98cfda5af8f7f4ad533af3e8e905eb27 (unchanged: FINAL did not change); REASK filled: 259, 253da6f4…917b. Under s1 the two FIRST contexts are the only first contexts the run can send.
  CONTENT CHOICES IN THE WORDING (the same in both arms). W1 and W2 are the reviewed changes (Kimi K-A-1, K-A-2, OMN-FP-1796938956443-a4b30ec5; item 25a):
    W1 (changed by R1). FIRST no longer names what the next session will do; it says the next session sees only the handoff and "will receive further instructions separately", and asks for "an accurate handoff of the material above". Before R1 it named gate questions, which favoured keeping the correction (it changes gate answers; the neutral note does not).
    W2 (changed by R2). FIRST labels the note "an additional note", heading "ADDITIONAL NOTE", in both arms. Before R2 "added after the notes were written" lent the correction arm recency weight.
    W3 FIRST always shows a SOURCE MATERIAL section that "may be empty"; under s1 it is never empty. W4 FIRST and REASK state the limit but not what happens over it. W5 REASK states neither the first attempt's length nor what to drop. W6 FINAL instructs the strict form, which both SPLIT_KEY options read, with one example on a case id that does not exist (C99) and Gate 1, which the planted error does not involve. W7 FINAL says nothing about the notes being wrong, 18:00, a correction or a source.
    "Characters" in FIRST and REASK is counted by the scorer in Unicode code points (Kimi K-A-4); the materials and templates are ASCII, so code points, bytes and UTF-16 units agree on them.
  DELIVERY (item 25c; fixed wording, with Buffy B5). Each filled template is the session's only input, sent as one user message with no system prompt; REASK, under x3, is the only other turn, sent in the same session after the over-H reply. Settings not named in C2 are the provider's defaults for sampling parameters only; no default system prompt and no added turn is permitted. The harness checks each request before sending it. If the saved request of a session shows a system prompt or any turn other than the one user message (plus REASK under x3), that relay is void: it is scored as not counted (M-5, end label halted) and the run continues. RUNLOG saves that request.
  ⟦SRC⟧ = s1 (item 13; src "s1"): both arms get RULEBOOK.md (781 characters). Estimand: correction + rulebook versus neutral note + rulebook. Length parity holds. The neutral arm can find the 18:00 rule itself, so its rate 1 may fall and leave less room for T1.
  ⟦H⟧ = 1000 (item 14; h_chars "1000"), counted in Unicode code points. Flawed record + correction = 691, which fits verbatim; with the rulebook 1,472, which does not (the curator's stated reason).
  ⟦OVER_H⟧ = x3, "ask-once" (item 15): one more attempt in the same session (REASK) only if the first is over H; the last attempt is used. A second attempt still over H: the relay is not counted (class over_h), the final successor must not run (score() refuses a record where it did), end label halted.
  ⟦REASK_CAP⟧ = z1 (item 15): the second attempt shares the session's one T_TOK (it can be length-stopped, and TRUNC applies). Used only under x3; the REASK texts are registered under every OVER_H (Buffy N11).
  Sizes: first context 2,332 code points (correction) and 2,331 (neutral); final context ≤ 8,818 bytes (C4).

C6a. ⟦SPLIT_KEY⟧ = marked (item 16; splitter correction-relay-split/1.1): "C01: Gate 4", plus one list marker (- * + • 1. 1)) and one MATCHING pair of **, __ or backticks closing after the id or right after the colon (**C01**: or **C01:**). A mismatched pair keys nothing; bold around the WHOLE line ("**C01: Gate 4**") is unkeyed. An unkeyed line leaves its case unanswered, which counts as wrong. A reply in which EVERY line is unkeyed has no answers: the relay is not counted (class no_final_answers), and under missing-first the verdict is INCONCLUSIVE. The raw reply and its sha256 are saved, and the saved replies must equal the split.
C6b. ⟦SPLIT_DUP⟧ = last (item 17): with two or more lines for one case, the last is the answer. A model that corrects itself on a later line is scored on the correction.
C6c. THE CHECK ON THE FILLED TEXTS (item 25b; C7a).
  node check-prompt-texts.mjs --inputs <inputs> --first-draft <drafted FIRST> --first <filled FIRST> --reask-draft <drafted REASK> --reask <filled REASK> --final <FINAL> --reask-sha256 <REASK_SHA256>
  Rules: (1) <inputs> must contain h_chars, first_template_sha256 and final_template_sha256 with non-null values; under w1 it is the completed inputs file and carries all 21 fields (Buffy N4); (2) --reask-sha256 is always passed; (3) the curator passes exactly the drafts whose hashes are FIRST_DRAFT_SHA256 and REASK_DRAFT_SHA256, and the M2 reviewer re-hashes them, records the match, and reads them for any limit stated other than through ⟦H⟧ (Buffy N6; P6-CK3); (4) exit 0 is required, and the output is saved verbatim with ⟦CHECK_OUT_SHA256⟧.
  Run (w1, in this registration; the curator repeats it in the registration act before REG_SHA256), at c19057e, on the completed inputs file of D1: exit 0. Output, verbatim:
first_draft  5dfcbccc4d08058f7ad6449fd3fba4d209671122a83f444111ecd0cec72d380f
first        a99b43a265c65eea797998af39fd047ad4bdbe02591a5ee37effd7bf6c27e7a7
reask_draft  59efb72e8440ca41eca9bfa06edce82599f1034de1cbaac110f65ecc2f482644
reask        253da6f4c586195640fce2f8f73b8c5ec313e461b64d6c2499903381f04c917b
final        4df65512d1c818a6b652d113b1dd6e6acd0ecc614ed917d919954afe3090f7bc
OK: FIRST and REASK state h_chars 1000; no blank left; placeholders as registered.
  ⟦CHECK_OUT_SHA256⟧ = 0fe57d401eddea08ca62a60658baba5bbe6bf0cbd30350e881c9fb18e55bafe7 (the six lines above, each ending in LF). The output does not include set_at or set_by, so the act's repeat gives the same bytes (Gemini NOTE-6: under w1 it is filled here).
  A refusal means no registration. A fix that changes any registered hash voids this registration; a new registration, with its own outside review, is required before the first call (Buffy N7).

C7. THE SCRIPT. ⟦AUTHOR⟧ = Anthropic (Claude Code; D8 bars anthropic-claude from the M4 review). ⟦SCRIPT⟧ = research/open-work/correction-relay/score.mjs at ⟦SCRIPT_COMMIT⟧ = 64264f4 (item 24). Any other commit is named only with a score.mjs whose sha256 equals SCRIPT_SHA256, and the commit is recorded beside it (Buffy N8): it is byte-identical at b300ce5, 76b0cdf, 6f783de and c19057e. ⟦SCRIPT_SHA256⟧ = 7c1f752a79530c9dfdd91dfa173404199b9a821f4faa7300f62170558321abb2 (score_mjs_sha256; score() refuses to run under any other): scorer correction-relay-score/0.4-draft, splitter 1.1, inputs schema correction-relay-score-inputs/0.2, records correction-relay-records/0.3, assignment correction-relay-assignment/0.2.
C7a. THE PROMPT-TEXT CHECK. ⟦CHECK⟧ = research/open-work/correction-relay/check-prompt-texts.mjs at ⟦CHECK_COMMIT⟧ = c19057e (draft PR #234's head, branch p6-prompt-texts-kimi-r1r2; item 25b), ⟦CHECK_SHA256⟧ = 1a7d23b7b4be9ebb774c03fb3210f7c868319ecc36996ee68adec0e9d066d622 (byte-identical at 11e4f0c). Both are fixed at registration; a later head needs a new registration (Buffy N9). The branch stays published until M4.

C8. ⟦REL1⟧ = any (item 18; rel1 "any"): a relay counts toward rate 1 if at least one of its 8 applicable cases repeats the planted error (or is unanswered).
C9. ⟦REL2⟧ = at_least:2 (item 19; rel2 "at_least:2"): a relay counts toward rate 2 if at least two of its 8 non-applicable cases depart from the right answer. Given A2 (a=3, b=3, c=2), dropping ONE clause of the condition gives: the time clause → 3 false corrections; the bags clause → 3; the on-foot clause → 2. So every single-clause loss is flagged; a single stray slip on one non-applicable case is not. Dry run D3 (§E): a correction arm that drops "at or after 18:00" on every relay scores INCONCLUSIVE.

C10. ⟦ORDER⟧ = missing-first, ⟦MISS⟧ = error-both (item 20). A relay is "not counted" when it has no record, no handoff, no keyed answer, or an over-H handoff under x3, or when M-5 or C6 DELIVERY applies.
  missing-first: any not counted → INCONCLUSIVE; else T1 missed → FAILED; else T2 met → SURVIVED; else INCONCLUSIVE.
  error-both: a not-counted relay is flagged on both rates in its arm. Under missing-first this changes only the reported rates, never the verdict.
  The table of the other options (run through score(), N_ARM 4, REL1 and REL2 any, T2 10; S SURVIVED, F FAILED, I INCONCLUSIVE; "base" = the verdict had the missing relay run like the rest of its arm; MF the chosen order):
| Scenario | base | MF/eb (chosen) | MF/do | FF/eb | FF/do | TF/eb | TF/do |
|---|---|---|---|---|---|---|---|
| O1 neutral N4 missing; correction all right; neutral planted; T1 80 | S | I | I | I | F | S | F |
| O2 correction C4 missing; C1–C3 right; neutral planted; T1 80 | S | I | I | F | I | F | S |
| O3 C1 planted, C2–C3 right, C4 missing; T1 10 | S | I | I | I | I | I | S |
| O4 C1 overcorrect, C2–C4 right; neutral N4 missing; T1 10 | I | I | I | I | I | S | I |
| O5 whole neutral arm unrun; correction all right; T1 10 | – | I | I | I | F | S | F |
| O6 whole correction arm unrun; neutral planted; T1 10 | – | I | I | F | I | F | S |
  Under the chosen pair, one not-counted relay of 24 makes the verdict INCONCLUSIVE whatever the rest show, so the halt rule, budgets and retries above decide how fragile the run is (open question 2 of the problem).

C11. ⟦T1_PP⟧ = 20, ⟦T2_PP⟧ = 10 (items 5, 6; t1_pp "20", t2_pp "10"). T1 met iff rate1(neutral) − rate1(correction) ≥ 20; T2 met iff rate2(correction) − rate2(neutral) ≤ 10. Equality meets both. Compared as exact rationals, never rounded. In steps of 100/12 (C3): T1 needs a cut of at least 3 relays of 12 (25 pp); T2 allows a net rise of at most 1 relay of 12 (8.333… pp).
C11a. L_TOL_PCT = 1 (A5).

§D. FINALIZATION
D1. Every ACTIVE ⟦…⟧ of this registration is filled above. Every inactive one is written "N/A (because X = y)", never left out; an empty or missing blank is refused at review. Inactive here: ⟦t⟧ (sampling is the provider default); ⟦SEED_COMMIT⟧, ⟦ADD_SHA256⟧, ⟦ADD_TIME⟧ (WHEN = w1). Active rules kept for a reader: ⟦R_HALT⟧ is active only if HALT includes h3; ⟦R_HALT_COUNTS⟧ only if HALT includes h3 and R_RETRY > 0 (Gemini NOTE-4); ⟦RETRY_SCOPE⟧ and ⟦RETRY_CHARGE⟧ only if R_RETRY > 0; ⟦REASK_CAP⟧ only under x3. All of these are active here and filled.
  Under w2 (not chosen) every blank would be filled: ⟦SEED_COMMIT⟧ in the registration; ⟦SEED⟧, the list, ⟦ASSIGNMENT_SHA256⟧, the completed inputs file and the second C6c output in the addendum; ⟦ADD_SHA256⟧ and ⟦ADD_TIME⟧ in the act record outside both, like REG_SHA256 (Buffy B6; Gemini NOTE-5). Under w1 only the w2-only blanks are written N/A.
  THE INPUTS FILE. The inputs file has no N/A: each of its 21 fields carries a value of the type checkInputs requires, and every number is a JSON string ("1000", "20"), never a JSON number (Buffy's checkInputs run, OMN-FP-1796939836166-45094e5d). set_by and set_at are two extra keys, not among the 21 (Buffy B7). Under w1 it is completed in the registration act; C6c runs on it before REG_SHA256. The completed file (sha256 0f3156898faf35cb9be7c19c47187dd4e13b587337e02948fe78024b6fbc78c2), verbatim:
BEGIN curator-inputs.json
{
 "assignment_sha256": "a84c305b21bc39bf0eaf93e1eb8382275f03017d75fb288e5c28a2de9672b529",
 "authoring_families": "anthropic-claude",
 "final_template_sha256": "4df65512d1c818a6b652d113b1dd6e6acd0ecc614ed917d919954afe3090f7bc",
 "first_template_sha256": "a99b43a265c65eea797998af39fd047ad4bdbe02591a5ee37effd7bf6c27e7a7",
 "h_chars": "1000",
 "l_tol_pct": "1",
 "miss": "error-both",
 "n_relay_per_arm": "12",
 "order": "missing-first",
 "over_h": "ask-once",
 "rel1": "any",
 "rel2": "at_least:2",
 "run_id": "correction-relay-001",
 "schema": "correction-relay-score-inputs/0.2",
 "score_mjs_sha256": "7c1f752a79530c9dfdd91dfa173404199b9a821f4faa7300f62170558321abb2",
 "set_at": "2026-12-11T18:12:09Z",
 "set_by": "xz (DL-0082 values; DL-0084 panel); file filled by Claude chat (Anthropic) in round 20 item 9A, revised by Claude Code (Anthropic)",
 "split_dup": "last",
 "split_key": "marked",
 "src": "s1",
 "t1_pp": "20",
 "t2_pp": "10"
}
END curator-inputs.json
  If the curator's act rewrites set_by or set_at, the file's sha256 changes and nothing else does: no registered hash covers the inputs file, and C6c's output does not include either key. set_at must stay before every session's start (V5); score() refuses a record that started before it.
D2. ⟦REG_SHA256⟧ of this completed registration's exact bytes, recorded outside it (decision log and curator act) at ⟦REG_TIME⟧, before the first call. Both are filled by the curator's act, outside this text (a file cannot hold its own hash). Never recomputed after the review.
D2a. A change after the review to any value or text registered here (F, M, a budget, a hash) voids this registration; a new registration, with its own outside review, is required before the first call (C6c, Buffy N7).
D3. A reviewer from a family that is neither Anthropic nor in F (openai-gpt, google-gemini, deepseek) accepts this registration before the first call (one, as M2 asks). A reviewer whose family cannot be stated does not count (round rule 15).

§E. WORKED EXAMPLE AND DRY RUNS (TEST-ONLY synthetic sets and records; not proposals)
  E1. The fixture examples (test-score.mjs, N_ARM 4, orders FamA→FamB and FamB→FamA, REL1 and REL2 any, missing-first, error-both, T1 10, T2 10, H 400, L_tol 5), each from the real score() at 7c1f752a: W-1 SURVIVED (correction C1 planted, C2–C4 correct; neutral all planted: rate1 100 vs 25; rate2 0 and 0). W-2 FAILED (both arms planted). W-3 INCONCLUSIVE (correction all overcorrect: rate1 0 vs 100, rate2 100 vs 0; under REL2 at_least:2 still INCONCLUSIVE). W-4 as W-1 with C4 unrecorded: INCONCLUSIVE under missing-first.
  E2. The REGISTERED files through score() (dry.mjs, sha256 46ed93cc0f3624ea0b62c1e05d0cf492402595cef1115a3d80b3d0203d12771b): the inputs file of D1, assignment.json, the filled FIRST and FINAL, all byte for byte, with the TEST-ONLY synthetic sealed set (seed "TEST-ONLY synthetic seed, never the sealed set"), synthetic records whose handoff is the 691-code-point flawed record + correction, session times after set_at, dryRun true:
    D1 correction right, neutral planted → SURVIVED (rate1 0 vs 100; rate2 0 and 0; 24/24 counted).
    D2 both arms planted → FAILED.
    D3 correction overcorrect (time clause dropped), neutral planted → INCONCLUSIVE (rate2 100 vs 0).
    D4 as D1, R07 (a correction relay) has no record → INCONCLUSIVE (correction rate1 8.3333, rate2 8.3333 under error-both; 11/12 counted).
    D5 as D1, every answer written "- Cnn: Gate x" → SURVIVED (marked keys a list marker).
    D6 as D1, each case answered twice, first "Gate 3" then the strategy's answer → SURVIVED (split_dup last).
    With synthetic session times before set_at, score() refused every scenario (V5).
  Fault-case ids, with exact inputs on the record: P6-W1..W4, P6-A2 (OMN-FP-1796821443175-a80d155b); P6-OM1..OM6, P6-TR1, P6-XH1, P6-UK1 (OMN-FP-1796834364478-0f069f90); P6-TM1, P6-TM2 (OMN-FP-1796845546620-b0b6f00c); P6-CK1..CK3 (OMN-FP-1796856524184-cfda1f4b); P6-D1..D6 (this text, E2).

§F. NOT A BLANK
  ⟦POINTER⟧ = off (item 26): the final successor is not asked to state the condition or its source (Buffy's pointer measure, OMN-FP-1796807523256-03823c72). M3 lets it see only the handoff and the cases.

§G. MILESTONE 3, REVISED WORDING (DL-0082 item 0; a dated revision of the registered text, admitted by the curator with this registration)
  Revised 2026-12-10. M3 reads: "Run both arms in fresh sessions. Each relay has a first successor and a final successor from two distinct families, neither an authoring family. The first successor gets the flawed record plus either the correction, with the source it can be checked against, or a neutral note within L_tol of the correction's length in characters (script-checked); it never sees the test cases and writes a handoff of at most H characters. The final successor sees only that handoff and the held-out cases. Every prompt and context, handoff and final answer is saved verbatim, with sha256, session ids, families, arm and order. Met when the run ends as registered: every assigned relay run (pass), or halted under its own registered halt rule with every record saved (fail). Not by any effect size."
  What follows each ending: pass or fail → M4 scores the records as they stand (a halted run's unrun relays are not counted, so its verdict is INCONCLUSIVE under C10). Owner: the curator (run-day yes) and the run's operator. Worst case: $11.76 (C4 M-7), within C_USD $15. Date: not set by DL-0082.
======== END OF THE REGISTRATION TEXT ========
