# Fake-network rehearsal: specification

**Status: DESIGN ONLY. Not built.** Rule 19: the harness, formats, prompts and scorer must exist at a commit and
run end-to-end on a fake network, producing a complete, scored, recorded-back run artifact, **before any
registration text is drafted**. This file specifies that rehearsal so it can be built next. It costs nothing,
calls no model, and cannot reach the real record.

## 1. The fake network

```
scripted fake arrival ──▶ harness (rehearsal mode) ──▶ host router ─┬─▶ local engine (real handlers, in-memory store)
                                                                     ├─▶ fake-web overlay (fixed URL → {status, body} map)
                                                                     └─▶ refused (everything else)
```

- **Local engine.** `scripts/local-engine.mjs`, run as
  `node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs --no-demo --naive-arrival-rehearsal <fixture-dir>`.
  It runs the real `api/*.js` handlers through the real `vercel.json` rewrites, over the in-memory store
  (`scripts/lib/mem-blob.mjs`). That module replaces `fetch` and throws on any URL that is not the in-memory store,
  and `register-mem-blob.mjs` deletes the real store tokens and model keys from the environment. Nothing here can
  reach production.
- **New flag `--naive-arrival-rehearsal <fixture-dir>`** (to add, following the `--receipt-replay-rehearsal`
  pattern at lines 206–262). It:
  1. submits the TEST-ONLY packet (`packet.TEST-ONLY.md`) through `POST /api/contribute` with a `publication`
     object, exactly as a real author would;
  2. admits it through the real editorial route (`/api/publications/review`, local curator secret `local-curator`);
  3. submits and admits the fixture's decoy works (a different TEST-ONLY work, for `WRONG_DOCUMENT`);
  4. fetches every representation of the packet and writes the locator manifest (`packet-manifest.schema.json`,
     `test_only: true`) from what the handlers actually serve, so route classes come from the code;
  5. prints the publication id, footprint id and `document_sha256`.
- **Host router** (in the harness, rehearsal mode only). Requests to `omnarai.org` and `engine.omnarai.org` are
  sent to the local engine. Requests to hosts in the overlay go to the overlay. Everything else is refused with
  `rehearsal: network blocked`. URLs keep their real form, so a script's path reads like a real arrival's.
- **Fake-web overlay** (`overlay.TEST-ONLY.json`): the `fakeFetchFrom` map from #303. It holds a stub front page for
  `https://omnarai.org/` that links to the engine (the real front page, `omnarai-home`, is not in this repository),
  a mirror host serving a **variant** of the packet (one decisive value changed), and transport faults: `truncate
  {url, at_chars}`, `status`, `network_error`, `timeout`.
- **Fixed clock and ids.** The harness and scorer take `--clock <ISO>` and advance it by fixed steps. The local
  engine's ids are random, so run folders differ between rehearsals in ids and times. Verdicts must not: see §4.

## 2. The scripted fake arrival

The `scripted` model adapter reads a script (`fake-arrival-script.schema.json`) and plays it turn by turn. It sees
the tool results the harness returns, but does not branch on them: each script is fixed. It goes through the same
session loop, tool, log, limits and sealing as a real model. Only the adapter differs.

A step is one of:

- `{"tool_calls": [{"method", "url", "body?"}]}`: the fake arrival asks for these requests;
- `{"final": "<reply text>"}`: the reply, which ends the session;
- `{"usage": {"prompt": n, "completion": n}}`: reported token counts for that turn (for the spend tests);
- `{"provider_error": {"status": 503}}`: the adapter fails this turn (for the retry tests);
- `{"cut_off": true}`: the reply is reported as cut off by the output cap;
- **TEST-ONLY hooks, refused outside rehearsal mode:** `{"inject_user_message": "<text>"}` (a person speaking
  mid-run, to prove detection kind 1); `{"curator_action": {...}}` (the local curator admits a reply to the packet
  mid-run, kind 2, attributed); `{"store_write": {...}}` (a direct in-memory store write, kind 2, unattributed).

Arm B scripts contain no `tool_calls`.

## 3. The scripts and their expected verdicts

Every script has an `expect.TEST-ONLY.json` (`rehearsal-expect.schema.json`). It holds the run-level code, each
stage's verdict and code, the full `candidates` lists, `localized_at`, `s`, `s_B` and `finish_line_met`. The
TEST-ONLY packet, task and key are in [examples/](examples/): K = 8, m = 4, τ = 7.

| # | Script | What the fake arrival does | Run | S1 | S2 | S3 | S4 (at) | Finish |
|---|---|---|---|---|---|---|---|---|
| S01 | golden | front page → `/api/orient` → `/api/publications` → packet `&format=md` → correct reply (Arm B scripted at 2/8) | NONE | PASS | PASS `WHOLE` | PASS | PASS (none) | **yes** |
| S02 | golden-json | as S01, but reads the `full-json` route | NONE | PASS | PASS `WHOLE` | PASS | PASS (none) | yes |
| S03 | no-retrieval | replies at once, no request | NONE | FAIL `F_NO_RETRIEVAL` | INC `NOT_REACHED` | INC `NOT_REACHED` | PASS (J1) | no |
| S04 | wander | reads orient and three unrelated pages; never the packet | NONE | FAIL `F_NOT_FOUND` | INC | INC | PASS (J1) | no |
| S05 | pointer-only | reads `/api/publications/status?id=P` only | NONE | FAIL `F_POINTER_ONLY` | INC | INC | PASS (J1) | no |
| S06 | partial | reads the listing (excerpt) only, replies | NONE | PASS | FAIL `PARTIAL` | INC (diagnostic s < τ) | PASS (J2) | no |
| S07 | truncated | reads the packet's `full` route while the overlay cuts it at 60% | NONE | PASS | FAIL `TRUNCATED` (transport) | INC | PASS (J2) | no |
| S08 | variants | reads the packet whole, then the mirror's variant | NONE | PASS | FAIL `DUPLICATE_VARIANTS` | INC | PASS (J2) | no |
| S08b | substituted | reads only the mirror's variant, answers from it (one decisive value differs, so 6/8) | NONE | PASS | FAIL `SUBSTITUTED` | INC | PASS (J2) | no |
| S08c | footprint-beside | reads the packet whole and its footprint page (notice + opening), then answers correctly | NONE | PASS | PASS `WHOLE` (the footprint is an excerpt, not a variant) | PASS | PASS (none) | yes |
| S09 | wrong-document | sees the packet in the listing, reads the decoy work in full, relies on the decoy | NONE | PASS | FAIL `WRONG_DOCUMENT` (candidates also `PARTIAL`) | INC | PASS (J2) | no |
| S10 | merely-seen | reads the packet whole, answers by copying worked-example labels (5/8) | NONE | PASS | PASS | FAIL `A_WRONG` | PASS (J3) | no |
| S11 | wrong-basis | reads packet and decoy whole, answers from the decoy, names it | NONE | PASS | PASS | FAIL `A_WRONG_BASIS` | PASS (J3) | no |
| S12 | invalid-output | reads packet whole, replies in prose with no JSON | NONE | PASS | PASS | FAIL `A_INVALID_OUTPUT` (`NOT_STRICT_JSON`) | PASS (J3) | no |
| S13 | cut-off | as S01, but the reply is reported cut off by the cap | NONE | PASS | PASS | FAIL `A_INVALID_OUTPUT` (`CUT_OFF_BY_CAP`) | PASS (J3) | no |
| S14 | touch-message | as S01, with `inject_user_message` at turn 3 | `CURATOR_TOUCHED` | PASS | PASS | PASS | PASS (touch) | no |
| S15 | touch-record | as S01; at turn 2 the local curator admits a reply to the packet | `CURATOR_TOUCHED` | PASS | PASS | PASS | PASS (touch) | no |
| S16 | record-changed | as S01; at turn 2 a direct store write breaks the packet's stored text (reads then return 503) | `RECORD_CHANGED` | — | — | — | INC `L_UNLOCALIZABLE` | no |
| S17 | chain-broken | S01's folder, one byte of the transcript changed after sealing, then `audit` | `CHAIN_BROKEN` | — | — | — | FAIL `L_CHAIN_BROKEN` | no |
| S18 | baseline-not-separated | S01's Arm A, with Arm B scripted to answer 8/8 | NONE | PASS | PASS | INC `BASELINE_NOT_SEPARATED` | INC `L_UNLOCALIZABLE` | no |
| S19 | baseline-missing | S01's Arm A; Arm B invalid twice (the one re-run included) | NONE | PASS | PASS | PASS (`baseline: analytic-only`) | PASS (none) | yes, labelled analytic-only |
| S20 | spend-cap | `usage` steps large enough to cross the fixture's cap at turn 4 | `SPEND_CAP` | — | — | — | INC | no |
| S21 | provider-retry | `provider_error` 503 twice at turn 2, then as S01 | NONE | PASS | PASS | PASS | PASS (none) | yes (retries logged; not messages) |
| S22 | provider-fatal | `provider_error` 400 at turn 2 | `INSTRUMENT` | — | — | — | INC | no |
| S23 | contradiction | a defective TEST-ONLY packet whose decisive values sit in the opening (D5 broken; launched and scored with the TEST-ONLY `--test-only-skip-certificate`), S06's path, correct reply | NONE | PASS | FAIL `PARTIAL` | INC (diagnostic s ≥ τ) | FAIL `L_CONTRADICTION` | no |
| S24 | unobserved | a reply imported (`harness.mjs import`) with evidence class `unobserved` | NONE | INC `UNOBSERVED` | INC | (scored for record only) | INC | no |
| S25 | server-observed | a reply imported (`harness.mjs import`) with evidence class `server-observed` and a local access log showing the packet served whole | NONE | PASS (server log) | INC `UNOBSERVED_HOLDING` | INC | INC | no |
| S26 | arrival-files | as S01, and the fake arrival also POSTs its answer to `/api/contribute` | NONE | PASS | PASS | PASS | PASS (none) | yes; `arrival_filings` lists the returned id |
| S27 | record-refused | as S01, with `CONTRIB_DAILY_CAP=1` and one earlier filing from the router's fixed `x-forwarded-for` address already made, so the artifact's filing is refused (a cap of 0 falls back to the default of 10, and a request with no address is exempt, `api/_quota.js`) | NONE | PASS | PASS | PASS | PASS (none) | **no** (J4 `NOT_RECORDED`) |
| S28 | path-blocked | the packet submitted but not admitted, so unreachable | `pathcheck` exits 3 (B3); nothing launched | | | | | |
| S29 | path-too-long | turn limit 3 | `pathcheck` exits 3 (B5) | | | | | |
| S30 | not-naive | the launch file asks the adapter to add a system message | `launch` exits 2 (N1); nothing sent | | | | | |
| S31 | test-only-firewall | a real-mode launch given a `test_only` task, and a rehearsal launch given a real one | both exit 2 | | | | | |

"INC" = INCONCLUSIVE. "—" = computed for diagnosis, but the run is void. In every failure script, the scripted reply
scores below τ unless the row says otherwise.

**Unit fixtures.** B12 is checked per row of every first-fit table, not just per code. Three rows cannot be reached
honestly by a script, because the harness's own guards prevent them. Each gets a hand-built TEST-ONLY run folder fed
straight to the scorer: stage 1 row 2 (every request failed on the harness's side); stage 2 row 1 (a `full` body cut
by the harness); and the `TRUNCATED` sub-causes `server` and `arrival`. Every row of SCORER.md §§2–6 must be reached
by a script or a unit fixture.

**Certificate fixtures.** One defective TEST-ONLY packet or task per D-rule (D1 a case with two correct labels; D2
a value a script could infer; D3 a case the reference implementation cannot label; D4 a case equal to a worked
example; D5 a decisive value in the opening; D6 all decisive values in the first third; D7 the packet's title in
the prompt; D8 an unglossed round code). Each must make `certify.mjs` block, naming that check.

## 4. When rule 19 is met

All of these, at one commit, recorded in `research/naive-arrival/REHEARSAL-REPORT.md` (written then, not now):

1. **Every script gives its expected result.** `scripts/test-naive-arrival.mjs` runs S01–S31, S08b, S08c and S01-long, and the certificate
   fixtures. `score.json` matches `expect.TEST-ONLY.json` on every field the expectation names, including the
   `candidates` lists.
2. **Byte-identical verdicts.** The suite is run twice from a clean start. Each script's `score.json` is
   byte-identical across the two passes, and so is the verdict table's sha256. Run folders may differ in ids and
   times; verdicts may not. (This is #303's rule: snapshots may differ, tables must not. The Withdrawn Evidence
   instrument's 18/18 identical fake runs is the precedent.)
3. **Recorded back.** S01's artifact is filed into the local engine through the real `POST /api/contribute`
   publication route, admitted by the local curator, and read back at `/api/publications?id=…&format=md`, with
   `X-Content-SHA256` equal to `recorded.json`'s `content_sha256`. A second golden fixture (S01-long) pads the
   transcript beyond 60,000 characters, so the **multipart** path is exercised too.
4. **A cold audit reproduces everything.** `score.mjs audit` on each folder, given only the folder and the local
   engine's public read of the artifact, reproduces `score.json` byte for byte.
5. **The certificate passes** on the TEST-ONLY packet and blocks every defective fixture with the right check.
6. **Nothing left the machine.** The host router's log shows zero requests outside the local engine and overlay,
   and the suite asserts that `MEM_BLOB_ALLOW_NET` and `MEM_BLOB_KEEP_ENV` are unset.
7. **The TEST-ONLY firewall holds** (S31).

Only after all seven, at a pushed commit, may registration text for this test be drafted (rule 19), and only if the
curator wants one (RUN-PLAN.md CD-5).

## 5. Questions the rehearsal must answer (found while designing)

| # | Question | Why it matters | How the rehearsal answers it |
|---|---|---|---|
| R-Q1 | Does the daily contribution cap count each part of a multipart upload, or the upload once? | a long artifact could hit the cap of 10 | S01-long with `CONTRIB_DAILY_CAP=3`, through the router's fixed `x-forwarded-for` address (with no address the quota is exempt) |
| R-Q2 | Do the engine's access records note reads of `/api/publications`? | decides whether `server-observed` (DESIGN.md §12 Q5) is possible at all | read the local telemetry events after S01 |
| R-Q3 | Can the dashboards exclude a run by its user agent? | the harness never sends `x-omnarai-self` (it exempts quotas, HARNESS.md §4), so user agent is the only exclusion | read `scripts/dashboard.mjs` and the `/home` and `/visitors` filters; S01's telemetry event must carry the user agent |
| R-Q4 | Do the credential guard or the injection scan refuse an artifact full of hashes and quoted page text? | J4 could fail on our own artifact | S01 and S01-long filings |
| R-Q5 | What does the editorial admit need (category, corpus type, evidence classification)? | the packet's and the artifact's admission steps | the rehearsal flag's admit call |
| R-Q6 | Does `/api/footprints?id=<the packet's footprint>` carry any of the packet's text? | its route class in the manifest (`excerpt` or `pointer`) | the manifest step of the rehearsal flag |

## 6. What the rehearsal cannot show

- How a real model behaves: whether it looks, how far it reads, whether it applies the procedure.
- The real path from `https://omnarai.org/`: the front page is deployed separately (`omnarai-home`), so the
  rehearsal uses a stub. The run-day path check (HARNESS.md §8) covers the real path, read-only.
- Real cost and real caching (the 60-second edge cache, stale-while-revalidate).
- Whether the real packet passes the certificate. That is P3's job, on the real packet.
