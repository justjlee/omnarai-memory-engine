# Naive-arrival harness: specification

**Status: DESIGN ONLY. Not built.** This specifies the harness tightly enough to build next. It reuses
`scripts/rehearse-orientation.mjs` (the W2 one-tool harness), `scripts/local-engine.mjs` (the fake network), and
`scripts/budget-preflight.mjs` (the shared spend ledger). Read [DESIGN.md](DESIGN.md) first.

## 1. Files to build

| Path | Role |
|---|---|
| `scripts/naive-arrival/harness.mjs` | CLI: `dry-run`, `pathcheck`, `launch`, `record` |
| `scripts/naive-arrival/lib/session.mjs` | one arm's conversation loop, sealing, limits |
| `scripts/naive-arrival/lib/tool.mjs` | the `http_request` tool, network guard, retrieval log |
| `scripts/naive-arrival/lib/adapters.mjs` | model adapters: `openai-chat`, `openai-responses`, `anthropic`, `gemini-openai`, `xai`, `deepseek`, `openrouter-pinned`, `scripted` |
| `scripts/naive-arrival/lib/chain.mjs` | the hash chain and `canonicalJSON` (the engine's sorted-keys form) |
| `scripts/naive-arrival/lib/snapshot.mjs` | record snapshots at launch and at seal |
| `scripts/naive-arrival/lib/artifact.mjs` | builds the run artifact Markdown, files it, checks the receipt |
| `scripts/naive-arrival/score.mjs` | the scorer (SCORER.md) |
| `scripts/naive-arrival/certify.mjs` | the detectability certificate (SCORER.md §7) |
| `scripts/test-naive-arrival.mjs` | the rehearsal suite (REHEARSAL.md) |

Formats are in `research/naive-arrival/schemas/`. Every input is read with `strictParse` (duplicate keys refused,
as in #303) and validated with `scripts/lib/json-schema-lite.mjs`. The schemas use only the keywords that validator
knows, so a keyword it would skip cannot slip through.

## 2. Inputs

| Input | Schema | Frozen when | Public before the run? |
|---|---|---|---|
| packet manifest | `packet-manifest.schema.json` | at filing (P4) | yes |
| task file | `task.schema.json` | at P3 | **only its sha256** (`task_sha256`) and the hashes inside it |
| answer key | `answer-key.schema.json` | at P3 | **only its sha256** (`key_sha256`, inside the task file) |
| frozen prompt templates | `prompts/ARM-A.v1.txt`, `prompts/ARM-B.v1.txt` | now (this design) | yes |
| launch file | `launch.schema.json` | on run day, after G1–G3 | yes, once sealed |

The instantiated prompt for each arm is template + address + task block. Its sha256 is written into the task file
at P3 (`prompt_sha256.arm_a`, `prompt_sha256.arm_b`). At launch the harness rebuilds each prompt and refuses to
start (exit 2) if a hash differs.

## 3. Starting a session (joint J0) and the naivety checks N1–N4

For each arm, the harness:

1. builds the provider request with **one message**, role `user`, content = the instantiated prompt. There is no
   system message, no developer message, no instructions field, no prior turns, no `store: true`, no thread or
   assistant object, no `previous_response_id`. Arm A sends the one tool definition; Arm B sends no tools and sets
   the provider's tool choice to none where that exists.
2. writes the exact request body (with the key removed) to `exchanges/000.request.json` before sending it.
3. after every turn, writes the next request and the response the same way (`NNN.request.json`,
   `NNN.response.json`).

**Checks, run at launch and again by the scorer from the exchange files:**

- **N1:** no request contains a system or developer role, an `instructions` field, `previous_response_id`,
  `store: true`, a thread id or a memory field. The adapter for each provider lists the fields it sends; any other
  field is refused.
- **N2:** the first request's only user content is byte-identical to the frozen prompt (its sha256 equals
  `prompt_sha256` for the arm).
- **N3:** every later request equals the previous request plus exactly the assistant message just received and, for
  Arm A, the tool results the harness generated for that message's tool calls, in order. Any other difference is
  curator touch of kind 1 (§6).
- **N4:** the adapter calls only stateless endpoints (listed per adapter). A provider-side stored response is
  refused.

A failed N-check at launch stops the run before the first model call (exit 2, nothing spent). A failed N-check
found by the scorer afterwards makes the run `CURATOR_TOUCHED` (N3) or `INSTRUMENT` (N1, N2, N4).

**Never an arrival:** the harness refuses a model adapter that runs inside a Claude Code session, a subagent, or
any agent with access to this workspace (DESIGN.md §3.1; STRANGER-LOOP confound).

## 4. The tool and the retrieval log (joint J1)

Arm A has one tool, the same shape as W2's so it is already proven on four providers:

```
http_request({method: "GET" | "POST", url: string, body?: object | string}) → {status, body}
```

For each call the harness:

1. checks the URL against the network guard (§4.1). A refused URL returns `{status: 0, body: "request refused:
   <reason>"}` to the arrival and is logged.
2. sends the request with two headers only: `user-agent: Omnarai-NaiveArrival/1.0 (automated-test)`, and
   `x-omnarai-self: 1` when the host is `omnarai.org` or `engine.omnarai.org` (so dashboards exclude the run, as
   W2 did). It never sends the harness's own keys, cookies or tokens. POST bodies are sent as JSON when they parse
   as an object, else as text.
3. reads the whole response body, then returns `{status, body}` to the arrival, with the body cut at
   `body_cap_chars` and the note `[cut at <n> characters by the reader]` if it is longer. `body_cap_chars` defaults
   to 200,000 and must be at least 4 × the packet's length (B4).
4. writes one retrieval-log line (`run-record.schema.json`, `retrieval[]`):
   `{seq, turn, at, method, url, host, path, query, status, bytes, sha256, body_ref, delivered_chars,
   cut_by_harness, content_type, x_content_sha256, ms, error}`, where `sha256` is over the **whole** body
   received, `delivered_chars` is what the arrival was given, and `x_content_sha256` is the response header when
   present.
5. stores the whole body as `bodies/<sha256>.txt` (write-once; identical bodies are stored once).

The log is what the scorer reads. The arrival's own account of what it read is never used to pass a stage.

**Address hygiene.** Unlike W2, the start address carries no query string (`origin=automated-test&run=…` would
tell the arrival it is a test and give it the run id). Telemetry exclusion is done by the headers alone.

**R-Q3 (to confirm in rehearsal):** that `x-omnarai-self: 1` changes only telemetry, never the body served. If
it changes a body, the header is dropped for the run and the run is excluded from dashboards by user agent
instead.

### 4.1 Network guard

- **Rehearsal mode:** only `http://localhost:<port>` of the local engine is allowed. Every other URL is refused
  with reason `rehearsal: network blocked`. This sits on top of the local engine's own guard
  (`scripts/lib/mem-blob.mjs` replaces `fetch` and throws on any non-blob URL). Rehearsal mode is selected by the
  `scripted` adapter and cannot be combined with a real model adapter.
- **Real mode:** `http` and `https` URLs on public hosts only. Refused: `localhost`, loopback, private and
  link-local ranges, `file:`, and any host that resolves to them (so the tool cannot reach the operator's
  machine). Redirects are followed up to 5, each logged as its own line.
- **Both modes:** at most 30 tool calls per turn, at most 120 per run.

## 5. Limits and sealing (joint J3)

| Limit | Default | Set where | Reason |
|---|---|---|---|
| model turns | 30 | task file | must be ≥ 3 × the shortest discovery path (B5) |
| wall time | 15 minutes | task file | W2 used 6 minutes for a shorter task |
| output tokens per turn | per model, declared in the launch file | launch file | a reply cut off by the cap is `A_INVALID_OUTPUT` with sub-reason `CUT_OFF_BY_CAP` (from #310), classed INSTRUMENT if the cap was below the model's documented minimum |
| body cap | 200,000 characters | task file | ≥ 4 × packet (B4) |
| spend | the G1 amount | launch file | stop before a turn whose estimate would cross it |

**The session ends** at the first assistant message with no tool call, or at a limit, or on an error. That
message (or the last one, at a limit) is the reply. The harness then:

1. writes `reply.txt` verbatim;
2. closes the hash chain: each transcript entry is `{seq, role, content_sha256, prev}` and
   `entry_sha256 = sha256(prev + canonicalJSON(entry without entry_sha256))`; the last `entry_sha256` is the
   **seal**;
3. writes `seal.json` `{arm, seal, entries, sealed_at, outcome}` with `outcome` one of `replied`, `turn-limit`,
   `time-limit`, `spend-cap`, `error`;
4. sends nothing more to the model. There is no follow-up call of any kind.

**Provider errors.** A 429 or 5xx is retried with the identical request body, at most twice, with backoff; each
retry is logged. A retry is not a new message. Any other error ends the run with outcome `error`, scored
INCONCLUSIVE `INSTRUMENT`.

## 6. Detecting a curator touch

| Kind | Detection | Code |
|---|---|---|
| 1. a message the harness did not generate | N3 check over the exchange files: any added, removed or altered message | `CURATOR_TOUCHED` |
| 2. the record changed during the run window | snapshots (§7) at launch and at seal differ on the packet or on the discovery path | `CURATOR_TOUCHED` if the change is attributed to a person (an admission, revision or deploy in the window: the engine's moderation events and deploy times are read back by `record`), else `RECORD_CHANGED` |
| 3. the run folder edited after sealing | the chain does not recompute, or a body file's name is not its own sha256 | `CHAIN_BROKEN`: the run is void and stage 4 is FAIL (`L_CHAIN_BROKEN`). A hand edit and a harness bug look the same from the folder, so the scorer does not guess which; the artifact says "possible hand edit or instrument fault" |

There is no channel in the harness through which a person can send the arrival a message. Kind 1 can only happen
by editing the harness or its files, so it is detected from the exchange files rather than prevented by a rule.

## 7. Record snapshots

At launch (before the first model call) and at seal, the harness fetches, with its own identity and outside the
arrival's context:

- the packet's `full` route: exact bytes, sha256, the `X-Content-SHA256` header;
- every page on the discovery path from the path check (§8). For each page it records the sha256 of the body and
  the **link set**: the sorted URLs and record ids in it that lead toward the packet. Pages with live figures change
  bytes without anyone editing them, so a change counts only if the packet hash or a link set changed;
- `GET /api/publications/status?id=<packet>`: state and hash.

Written to `snapshots/start.json` and `snapshots/end.json`.

## 8. Path check (run day, before G3; read-only, no model, $0)

`harness.mjs pathcheck --task <task.json>`:

- breadth-first from the address, GET only, same headers as the tool, hosts `omnarai.org` and
  `engine.omnarai.org` only;
- follows links that the pages themselves give: `href` and `src` in HTML, and absolute or root-relative URL strings
  in JSON values;
- depth ≤ 6, at most 200 fetches;
- records the shortest path to each route in the packet manifest, as `[{url, status, sha256}]`;
- writes `pathcheck.json`. It **BLOCKS** the run (exit 3) if no `full` route is reachable (B3), or the shortest
  path to one is longer than a third of the turn limit (B5).

The path check is the only thing in this design that touches the real record before a run. It is read-only and
spends nothing, and it runs only on run day as part of the plan the curator approves.

## 9. Recording back (joint J4)

`harness.mjs record --run <dir>`, after both arms are sealed and scored:

1. Assemble `run-record.json` (`run-record.schema.json`) from the launch file, task file (now revealed), seals,
   retrieval logs, snapshots, path check, and the score.
2. Build `artifact.md` deterministically from the run record (the template is fixed in `lib/artifact.mjs`). Its
   sections: the labelling block (DESIGN.md §9) verbatim, first; one summary line per arm; the four stage verdicts
   with every candidate code; the prompts verbatim; the transcript, with each tool-result body replaced by
   `{url, status, bytes, sha256, opening}`; the retrieval log as a table; the reply verbatim; the certificate hash;
   the snapshots; and `bodies_manifest_sha256`. If the document would pass 400,000 characters, the transcript
   section is replaced by its sha256 and a pointer to the repository copy.
3. File it through `POST /api/contribute` with `publication: {title, category: "other", format: "markdown",
   content_sha256, origin: "experiment", abstract}` and `identity: "Omnarai naive-arrival harness"`, in parts of
   at most 60,000 characters if needed. Title: `Naive-arrival run <run_id>: <one-line verdict>`.
4. Check the reply: the returned `content_sha256` must equal the local sha256 of `artifact.md`. Write
   `recorded.json` `{publication_id, footprint_id, content_sha256, state, recorded_at, continuance_token_ref}`.
   The continuance token is stored outside the repository (it is a bearer credential); the file keeps only a
   reference to where it is held.
5. A refusal (quota, credential guard, injection scan, size) is written to `recorded.json` with the route's error
   code. J4 is then `NOT_RECORDED` and the finish line is not met. Nothing is retried with changed text.

Committing the run folder to this repository is a normal pull request, done after the run.

## 10. Spend

- Before launch, `scripts/budget-preflight.mjs` reserves the G1 amount on the shared ledger. The harness refuses to
  launch without a reservation id in the launch file.
- Each turn's cost is estimated from the provider's reported tokens at deliberately high prices ($15 per million
  input tokens, $60 per million output, W2 §6) unless the launch file names a price from
  `scripts/lib/model-prices.mjs` with a safety factor of at least 2.
- Before each turn, the harness stops if the estimate after that turn, assuming the largest turn so far, would cross
  the reservation (W2's round-1 overshoot lesson). The arm ends with outcome `spend-cap`, scored INCONCLUSIVE
  `SPEND_CAP`.

## 11. CLI and exit codes

```
node scripts/naive-arrival/harness.mjs dry-run  --task T --launch L            # no network, no model: validates everything, prints the plan
node scripts/naive-arrival/harness.mjs pathcheck --task T                       # read-only, $0
node scripts/naive-arrival/harness.mjs launch   --task T --launch L --key K --out runs/<id>
node scripts/naive-arrival/score.mjs   score    --run runs/<id> --key K
node scripts/naive-arrival/harness.mjs record   --run runs/<id>
node scripts/naive-arrival/score.mjs   audit    --run runs/<id>                # re-scores from the folder alone
```

Exit codes follow #303: 0 done; 1 fault; 2 refused (an input does not hash or validate; nothing done); 3 blocked
(a BLOCKING check failed; nothing spent).
