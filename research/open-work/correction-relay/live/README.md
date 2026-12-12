# Problem 6, milestone 3: the live run of correction-relay-001 (DRAFT)

Built by Claude Code (Anthropic), 2026-12-11, on xz's "Yes, build it". Closes the three caller gaps the registration
(registration-r21, C2) names:

- **G1** `scripts/lib/live-caller-effort.mjs`: gpt-6.1-sol at `reasoning_effort: "low"` under OpenAI's documented bound
  (max_completion_tokens includes reasoning tokens; re-read 2026-12-11). caps.mjs is unchanged.
- **G2** `scripts/lib/live-caller.mjs`: a second Gemini turn (the REASK) is sent as a Step array that resends the first
  reply's steps verbatim, as Google's docs require in stateless mode; the caller keeps each Gemini reply's steps.
- **G3** `scripts/lib/correction-relay-runner.mjs` (the relay rules: T_TOK, h1/h2/h3, y1/c1 retries, tr1, x3/z1, DELIVERY,
  end labels) and `scripts/correction-relay-live.mjs` (plan, dry-run, approve, run).

`RUN-SHEET-001.json` holds every value the run uses, each from the registration. It is a DRAFT: its hashes are
registration-r21's. After the curator's registration act it is re-pinned to the registered files, `price_date` is set
to the run day, and `status` loses "DRAFT" (run mode refuses a DRAFT sheet).

    node scripts/correction-relay-live.mjs plan
    node scripts/correction-relay-live.mjs dry-run --out <new folder>     # $0, fake network, TEST-ONLY set, then score.mjs
    node --test scripts/test-correction-relay-runner.mjs                  # 15 fault cases, P6-RUN-1 … 15

Run day (PAID, the curator's yes that day): the curator's words go to `approve`; then `run` with the approval, the
registered commit, the sealed `heldout-cases.json`, the env file, `--live --yes --experiment correction-relay-001
--max-usd 15 --max-calls 144` and `OMNARAI_LAB_LIVE=1`. It reserves $15 on the budget ledger before the first call.

Chosen here because the registration does not say (for the reviewer to accept or change):
1. A provider error that is not a transport failure (wrong model, bound broken, a tool used, inconsistent usage, an
   HTTP 4xx other than 429) ends the relay "halted", with no retry, and does not count toward R_HALT.
2. A 2xx reply with no usage, or not JSON, counts as a transport failure (retried once).
3. An empty handoff ends the relay "halted" (score.mjs: no_handoff).
4. Relays run one at a time in position order (the registration's open F5).
5. h2 uses the larger of the caller's worst case and the registration's (UTF-8 bytes + 64 per message, counting the
   resent assistant turn too, so K1 here is $0.0002 above C4's table; max K1+K2 $0.2425, still under B_USD/2).
6. If a REASK would get no tokens (the first turn used all of T_TOK), it is not sent; the relay is over_h.
