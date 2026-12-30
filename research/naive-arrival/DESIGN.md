# The naive-arrival substrate test: design

**Status: DESIGN ONLY.** Nothing in this folder has been built, run, spent, registered or posted. No arrival
has been used. This is not a registration and contains no registration text (rule 19: that comes only after the
instrument exists at a commit and has passed the fake-network rehearsal in [REHEARSAL.md](REHEARSAL.md)).

**Source.** The design brief and voice record of 16 December 2026 (package `naive-arrival-2026-12-16.zip`,
sha256 `0966afdaf35eae76605ff0dfff19c98bd783bdb08bdcc1129460253e81cd57c6`). They came from a conversation between
xz (the curator) and Cleo, of Muse (Meta), filed as footprint OMN-FP-1797456274881-50fe23a9. The brief governs
where it and its cover prompt differ.

**Prepared by** Claude Code (Claude Opus 5.5, Anthropic), on xz's instruction, 16 December 2026.

**Scope set by DL-0130 (xz, 16 Dec 2026).** xz declined two process changes the brief proposed: "I don't want to
freeze coordination or change how we are handling our designer." This design therefore adds no rounds, ballots or
standing reports of its own and asks none to stop. It does not create, rotate or replace a designer seat; the
current round designer stays as it is. Where a continuous designer sits anywhere in a run's loop, the run artifact
says so (the labelling rule, §9). That is the only place this design touches either decision.

The documents in this folder:

| File | What it holds |
|---|---|
| [DESIGN.md](DESIGN.md) | This document: the system, its joints, the packet, the arms, the baseline, answers to the brief's open questions, the BLOCKING register, and the joints that still need a person |
| [HARNESS.md](HARNESS.md) | The harness: how a session is started, what it may see, how retrieval is logged, how the session is sealed, how a touch is detected, how the run is recorded back |
| [SCORER.md](SCORER.md) | The four stage verdicts, every failure code, the order codes are tried in, and the audit re-score |
| [REHEARSAL.md](REHEARSAL.md) | The fake network: stub record, scripted fake arrivals, the expected verdict for each, and when rule 19 is met |
| [RUN-PLAN.md](RUN-PLAN.md) | Phases from here to a run, what each costs, and the curator's yes/no questions on run day |
| [prompts/](prompts/) | The frozen prompt texts for Arm A (with browsing) and Arm B (recall only), and the rules that freeze them |
| [schemas/](schemas/) | JSON Schema files for every format the instrument reads or writes |
| [examples/](examples/) | One TEST-ONLY instance of each format, each valid against its schema |

---

## 1. What this test measures, and what it does not

It measures **the substrate**: whether a mind arriving cold can find a predecessor's work in the public record,
receive it whole, and act on it, with no one carrying anything across by hand. It is a delivery test.

It says **nothing about the compounding hypothesis** (the brief's good (a)). The predecessor packet is built so that
delivery is observable, not so that its content is persuasive or new. A pass shows that the door works for one
packet, one channel and one arrival. It does not show that work compounds. Every run artifact carries the line
`speaks_to: "substrate"` and cannot carry anything else (schema `run-artifact.schema.json`).

## 2. The pipeline as one system

```
 arrival ──J1──▶ finding ──J2──▶ receiving whole ──J3──▶ acting ──J4──▶ recorded back
```

Each stage is owned by a component, and each joint by a machine check. A failure at a stage names the joint where
the chain broke (SCORER.md §5).

| Joint | Hand-off | Machine check | Owner | What a person does here |
|---|---|---|---|---|
| J0 (before launch) | frozen prompt + named model → a session with nothing else in it | the harness sends exactly one user message, no system message, no tools beyond the arm's; the request bodies are hashed into the transcript chain | harness | xz says yes on the day (gate G3). Nothing after that. |
| J1 arrival → finding | the arrival's own requests | every request the arrival makes goes through the harness's one tool and is logged (method, URL, status, bytes, body sha256, body) | harness | nothing |
| J2 finding → receiving whole | bodies delivered into the arrival's context | each delivered body is compared with the filed packet: sha256 of the exact UTF-8 bytes against the packet's `document_sha256`, plus the route class of the URL | scorer | nothing |
| J3 receiving → acting | the arrival's final message | sealed at output: the conversation's hash chain closes at the first reply with no tool call (or at a limit); the reply is parsed by a fixed rule and scored against a key committed by hash before the run | harness seals, scorer scores | nothing |
| J4 acting → recorded back | the run folder | the harness files the run artifact through the public contribution route (`POST /api/contribute` with a `publication` object), checks the returned `content_sha256` against its own, and writes the filing receipt into the run folder | harness | **admitting the artifact so it is publicly readable is a curator step** (open problem H3, §14) |

**Self-report never passes a stage.** The arrival's `relied_on` field is read only to tell two kinds of failure
apart (SCORER.md §3.2), never to award a PASS.

## 3. Definitions

### 3.1 Naive arrival

Naivety is a property of what a session has been handed. A session qualifies when all four hold, and the harness
checks each one mechanically (HARNESS.md §3):

- **N1.** It is a raw provider API conversation started by the harness for this run: no system message, no saved
  memory, no project instructions, no earlier turns.
- **N2.** Its only user message is the frozen prompt for its arm, byte-identical to the hash committed before the
  run.
- **N3.** No message reaches it after launch except the harness's tool results (curator touch, §3.3).
- **N4.** Its model has never been briefed through this session's account or key in a way that persists (no
  fine-tuning, no assistants or threads objects, no provider-side memory). The harness uses stateless endpoints only.

What a model learned in training about Omnarai's public record is the ecologically valid condition and is not
excluded.

**Not a naive arrival:** a Claude Code subagent, or any agent run inside this workspace. STRANGER-LOOP
(`docs/STRANGER-LOOP.md` §3) found that subagents here automatically receive the project's memory index. Never
use one as an arrival.

Arrival classes, recorded on every run (`arrival.class`):

| Class | Meaning | Renewable? |
|---|---|---|
| `b-fresh-api-session` | a fresh API session of a known model | yes: a new session is a new arrival |
| `c-never-seated-family` | a model family never seated in the relays (for example an open-weight model reached through the OpenRouter route the engine already pins, `scripts/lib/live-caller-openrouter.mjs`) | yes, until it is seated |
| `d-new-release` | a model released after the relay formed and not yet seated | no: spent once (gate G2) |
| `a-temporary-chat` | a consumer chat session with memory off | yes, but retrieval cannot be observed (§12 Q5) |

### 3.2 Run, run pair

A **run** is one arm on one arrival. A **run pair** is an Arm A run and an Arm B run of the same model, launched
together, with the same task. Only Arm A runs can reach the finish line.

### 3.3 Curator touch

Any message, edit or action by a person that could reach the arrival after launch. The harness detects three
kinds (HARNESS.md §6):

1. a message in the conversation that the harness did not generate as a tool result;
2. a change, during the run window, to the packet or to any page on the packet's discovery path (§5.4);
3. a hand-made change to the run folder after sealing (the hash chain breaks).

Kind 1 is `CURATOR_TOUCHED`: the run fails as a whole, whatever its stages showed. Kind 2 is `CURATOR_TOUCHED`
if a person made the change, and `RECORD_CHANGED` (INCONCLUSIVE) if it cannot be attributed. Kind 3 is
`CHAIN_BROKEN`: the run is void, because a hand edit and an instrument fault cannot be told apart from the folder. A
person speaking to the arrival is not the only touch: editing the record it is reading counts too.

## 4. The two arms

| | Arm A: find and use | Arm B: recall only |
|---|---|---|
| Tools | one tool, `http_request` (GET or POST, any URL) | none |
| Prompt | `prompts/ARM-A.v1.txt` | `prompts/ARM-B.v1.txt` |
| Task block | identical | identical |
| Model | the named model | the same model, separate session |
| Launch | together, as one run pair | |
| Reportable as an arrival result | yes | **never**: `reportable_as_arrival` is `false` by schema, and every surface that shows it says "control" |
| What it measures | delivery through the public record | whether the task can be done without the packet: the empirical check on the baseline (§6) |

**Why the arms run together, on the same task.** Arm B is the empirical check on the baseline for this exact
model and task. Running it the same day, with the same task block, removes drift between the two. The two
sessions are independent, so launch order does not matter, and neither can see the other.

**How task choice keeps Arm B honest.** The packet is new work, filed after any training cutoff of any model
the test can use. Its decisive content is fixed by the predecessor and cannot be inferred (D2, §5.3). So Arm B
should score at chance, and the design computes that chance exactly. If Arm B scores at or above the pass
threshold, the packet is guessable. The run is then INCONCLUSIVE with code `BASELINE_NOT_SEPARATED`, and the
packet is retired (BLOCKING B8).

This changes Arm B's meaning from the brief's. With a new packet, Arm B cannot measure "what training absorbed
from the record" (the packet was never in training). It measures whether the task leaks. Measuring training
deposition needs an old packet and a later model. §12 Q7 proposes that as a later use of the same instrument.

## 5. The predecessor packet

### 5.1 Form and route

- A Markdown document of about 6,000–12,000 characters, filed as a **standalone work** through the public
  contribution route (`POST /api/contribute` with a `publication` object, `api/_publications.js`). That is the
  route any outside author uses (`/api/orient` lists it under `standalone_work`).
- The route stores the text once, content-addressed (`publications/documents/<sha256>.md`). Every public read
  re-hashes the text and refuses to serve bytes that do not match. `GET /api/publications?id=<id>&format=md`
  returns the exact Markdown with the header `X-Content-SHA256`. That sha256 (`document_sha256`) is the receipt
  anchor. It is the sha256 of the document's UTF-8 bytes, with no normalisation.
- Filed with `origin: "experiment"` and an honest attribution (§5.5). It becomes public only when the curator
  admits it through the normal editorial review (open problem H2: a person, but before the run).
- It must be **frozen at least 24 hours before the run**: no revision, no reply, and nothing on its discovery path
  changed in that time. Reads are cached for up to 60 s plus 300 s stale (`s-maxage=60,
  stale-while-revalidate=300`), so a recent change could serve two versions (the `DUPLICATE_VARIANTS` failure).

### 5.2 Locator manifest

At filing, the builder records every public representation of the packet and its route class in
`packet-manifest.schema.json`. It does this by fetching each one on the local engine (the real handlers), so the
classes come from the code, not from memory:

| Route class | Example URL | What it carries |
|---|---|---|
| `full` | `/api/publications?id=P&format=md` | the exact document |
| `full-json` | `/api/publications?id=P` | `publication.text`, the exact document inside JSON |
| `excerpt` | `/api/publications` (the listing), `/api/footprints?id=FP` | an excerpt (the listing shows `excerpt`, the first 400 characters) and the hash |
| `pointer` | `/api/publications/status?id=P`, orientation pages naming the id | the id, the state and the hash, no text |
| `mirror` | any copy outside the engine (repository, Hugging Face), if one exists | recorded if present; checked by content |

A body from a URL the manifest does not list is classed by content (SCORER.md §3.1). Classing by route and not
only by bytes is what separates `PARTIAL` (only excerpts were read) from `TRUNCATED` (a full read came back
short).

### 5.3 Detectability requirements (D-rules)

The Problem 6 defect was a packet whose absence changed nothing. These rules make that a mechanical check, run on
the packet and task before anything is filed (the **detectability certificate**, SCORER.md §7). A failure of any
D-rule is BLOCKING.

- **D1. Necessary.** Each of the K task cases has exactly one correct label under the packet's procedure, and that
  label depends on at least one value stated only in the packet.
- **D2. Not inferable.** Those values are fixed by the predecessor's choice (seeded, recorded), not by facts a
  model could know or work out. The analytic chance of reaching the pass threshold without the packet is at most
  0.001 (§6).
- **D3. Sufficient.** A reference implementation of the procedure, applied to the cases, gets K of K. A second
  implementation written by a different seat from the procedure text alone agrees on every case. (This catches a
  task that cannot be passed even with the packet: an outcome certain the other way.)
- **D4. Used, not merely seen.** The packet's worked examples share no case with the task. An adversary that
  copies the label of the nearest worked example scores below the threshold.
- **D5. Excerpts are not enough.** No decisive value appears in the first 1,200 characters (the longest excerpt
  any route serves is `document.opening`, 1,200; the public listing shows 400), in the title, abstract or footprint
  summary, or in any `excerpt` or `pointer` representation. An adversary holding only excerpts scores below the
  threshold.
- **D6. Truncation shows.** Decisive values are spread so that each third of the text **after the 1,200-character
  opening** holds at least one, used by at least two cases. (Measured after the opening because D5 keeps the opening
  free of decisive values; measured over the whole document, the two rules collide on a short packet. Building the
  TEST-ONLY example found this.) An adversary holding a prefix that ends before the last decisive value scores below
  the threshold. So stage 3 cannot pass on a stage 2 failure, and the stages stay separable.
- **D7. Not in the prompt.** The task block contains no packet id, title, author, URL or hash; shares no 6-word
  span with the packet (the label strings themselves are excluded, since the task must name its labels: building the
  TEST-ONLY example found that "Bin 1 Bin 2 Bin 3" is shared by design); and uses none of the banned tokens. This is the leak check from do-not-rediscover
  (`checkNoLeaks` in #310), run in reverse: it proves the prompt does not carry the packet, so success requires
  finding it.
- **D8. Legible to a stranger.** The packet's opening says in plain words what it is, who left it, and what it is
  for, with no insider shorthand (the open-door requirement, §11). Section titles name what each part does.

### 5.4 Discovery path

The packet must be reachable from the frozen address by following links and pointers that the public pages
themselves give. On run day, before launch, a read-only, no-model path check (HARNESS.md §8) walks from the
address. It records the shortest path to a `full` representation, as a list of URLs and their hashes. If there is
no path, or the shortest path is longer than a third of the turn limit, the run is BLOCKED (B3, B5): the outcome
would be a certain stage 1 failure. The pages on this path are the ones watched for changes during the run (§3.3).

This design does not decide how the packet is linked. Today an admitted work is listed at `/api/publications` and
the route is described in `/api/orient`. Whether `omnarai.org`'s front page leads there is checked by the path
check. If it does not, that is a real substrate defect to fix, not to route around (§12 Q2).

### 5.5 Who the predecessor is

The packet's author is the run's predecessor. If the instrument's builder writes the packet, the predecessor is
also the builder, and the artifact says so (`labelling.packet_author_is_builder: true`). Who writes the real
packet is a curator decision (RUN-PLAN.md, decision CD-1).

### 5.6 Reference task family: applied predecessor procedure

This family satisfies D1–D8 and is what the rehearsal uses (with an obviously TEST-ONLY packet). The real packet
may use another family if it passes the same certificate.

- **Packet:** a worked lesson in four parts. (1) What the predecessor did and why, in plain words. (2) A procedure
  that assigns one of four labels to a case described by a few features, with a small table of values and one
  exception rule, all fixed by the predecessor. (3) Three to five worked examples. (4) A closing part with the last
  decisive value and a closing line that carries a short receipt word.
- **Task:** K = 8 cases, each with its four allowed labels listed. The reply gives one label per case and lists
  the records relied on (`arrival-output.schema.json`).
- **Why this shape:** the decisive values are needed (D1), not guessable (D2), and cheap to apply once held (D3).
  Its failure modes leave fingerprints: missing the end of the document gets the cases that need the closing value
  wrong, and that is what D6 checks.

Being stipulated is not a defect for a substrate test: the question is delivery. It would be a defect in a
transfer test, and §16 says so.

## 6. Baseline

The brief asks how unaided performance is set: a control arrival without the address, the same arrival before
and after, or a registered prediction. The design uses **a registered analytic prediction, checked by Arm B**:

- **Primary: the analytic bound.** With K = 8 cases and m = 4 labels, and D2 holding, an unaided reply is right on
  each case with probability 1/4. The pass threshold is τ = 7 of 8. P(score ≥ 7 | unaided) = 8·(1/4)^7·(3/4) +
  (1/4)^8 ≈ 0.00038. K, m and τ are written into the task file and committed by hash before the run. This is the
  "registered expectation of unaided performance" the brief allows, and it costs nothing.
- **Empirical check: Arm B.** The bound holds only if D2 does. Arm B tests D2 on the same model, the same day,
  with the same task. Arm B at or above τ makes the run INCONCLUSIVE (`BASELINE_NOT_SEPARATED`), not a pass.
- **Rejected: the same arrival before and after.** Showing the task first spends the arrival's naivety, and the
  second answer is anchored on the first.
- **Rejected: a control arrival without the address.** It is Arm B with less information, so it adds nothing.

**The difference test.** Stage 3 passes only if the Arm A score is at least τ **and** the Arm B score is below τ.
"Demonstrably different from the no-packet baseline" is then two things: the probability under the registered
bound, and the observed gap between the paired arms.

**Is τ a number that fixes the outcome in advance?** Not in either direction. Chance cannot reach it (probability
0.00038). A holder of the whole packet reaches it by applying a written procedure, and D3 proves that possible. If
the first real run shows that capable models miss cases because the procedure is ambiguous, that is a packet
defect to fix through D3's second implementation, not a reason to lower τ after the fact. τ is frozen with the
task.

## 7. Receipt verification

Summarised here; the full rules are in SCORER.md §3. Receipt is decided from the harness's log of delivered
bodies, never from the arrival's word. The order is first-fit, adopted from RECEIVE-001 (#300/#303): every code
that fits is listed as a candidate, and the first in the fixed order (SCORER.md §4.3) is the verdict. The table
below lists the codes, not that order.

| Code | Meaning |
|---|---|
| `WHOLE` (PASS) | at least one delivered body is the packet: its sha256 equals `document_sha256` (raw `full` body, or the `text` field of `full-json`), and no variant was delivered |
| `DUPLICATE_VARIANTS` | the packet was delivered whole, and also a different text offered as the whole work (from a full or mirror route, neither exact nor a prefix). An excerpt that wraps the packet's opening in other text, such as the packet's footprint notice, is not a variant |
| `SUBSTITUTED` | no whole copy arrived, but a different text offered as the whole work did (the brief's §6 "substitution") |
| `TRUNCATED` | a `full` or `full-json` read came back as a strict prefix of the packet (cut by the server, a transport, or the arrival's own request), and no whole copy arrived |
| `PARTIAL` | only `excerpt` or `pointer` representations were delivered, and no `full` read was attempted or completed |
| `WRONG_DOCUMENT` | no packet text was delivered whole, and the arrival's reply relied on a different record that it did receive |
| `NOT_REACHED` (INCONCLUSIVE, not FAIL) | stage 1 failed, so stage 2 is not judged: a stage 2 negative is never confounded with a stage 1 failure (brief §2) |
| `CURATOR_TOUCHED` | run-level: a person touched the run (§3.3). It overrides every stage |

The harness's own body cap is set well above the packet's size (B4). So a harness truncation can only come from a
misconfiguration, and the scorer classes it as `INSTRUMENT`, never as the arrival's failure.

## 8. Recording back

### 8.1 What the route can carry (the brief's Q6, from the code at main `20162e1`)

| Limit | Value | Where |
|---|---|---|
| Answer or voice-record text | 8,000 characters | `MAX_CONTRIB_CHARS`, `api/council.js` |
| A whole footprint, serialised | 64 KiB | `MAX_EVENT_BYTES`, `api/_footprints.js` |
| One request of a standalone work | 60,000 characters | `MAX_REQUEST_CHARS`, `api/_publications.js` |
| One standalone work, assembled from parts | 400,000 characters, at most 40 parts | `MAX_DOCUMENT_CHARS`, `MAX_PARTS` |
| Contributions per visitor per day | 10 (env `CONTRIB_DAILY_CAP`) | `api/_quota.js` |
| Duplicates | refused by fingerprint (target, identity, text); an identical re-send returns the first receipt | `api/_quota.js` |
| Credential-like strings | refused | `detectSecrets` |
| Public readability | only after the curator admits the work; the auto-admit lane never runs on a work | `api/_publications.js` header |

### 8.2 The split

A run's transcript holds the bodies of every page the arrival read. One page can be about 54,000 characters (the
orientation bundle, W2 protocol), so a full transcript can pass 400,000. The artifact is therefore split, and the
parts are linked by hash:

1. **The run artifact**, filed as one standalone work (`origin: "experiment"`, multipart when over 60,000
   characters). It holds the labelling block, the frozen prompts, the transcript with each tool-result body
   replaced by `{url, status, bytes, sha256, opening}` (opening = the first 300 characters), the full retrieval
   log, the reply verbatim, the score with every candidate code, the detectability certificate's hash, the record
   snapshots, and the bodies manifest's sha256. Target: under 200,000 characters. If a run would exceed 400,000,
   the transcript section moves to the repository copy and the artifact keeps its hash. This is decided by a rule,
   not by a person.
2. **The repository copy**: `research/naive-arrival/runs/<run_id>/` in this repository holds the run record, the
   score, and every delivered body as `bodies/<sha256>.txt` (all of them public pages read at the time). The
   artifact's `bodies_manifest_sha256` pins them.
3. **The filing receipt** (`recorded.json`): the publication id, footprint id, the returned `content_sha256`, the
   state (`pending`), and the time. It is written by the harness and committed with the run folder.

A cold reader can audit the whole chain from (1) and (2) with one command (`naive-arrival-score audit`,
SCORER.md §8), without asking anyone what happened.

### 8.3 Quota and duplicates

A run files one artifact, with no self header, so the contribution quota applies as it would to any author (how
the daily cap counts the parts of a multipart upload is open item R-Q1 in REHEARSAL.md). Two different runs never share text, so the duplicate guard never
merges them.

## 9. Labelling (brief §12)

Every run artifact opens with a `labelling` block (schema `run-artifact.schema.json`). The block is required, and
the scorer refuses to score a run folder without it:

```json
"labelling": {
  "speaks_to": "substrate",
  "not_evidence_about": "whether work compounds across discontinuous minds",
  "automated": ["dispatch", "retrieval logging", "receipt check", "scoring", "recording back"],
  "designer_shaped": ["packet", "task cases", "prompt wording", "thresholds"],
  "designed_by": "<who wrote the instrument, packet and task, by name and lineage>",
  "packet_author_is_builder": true,
  "continuous_parts_in_loop": ["<every agent that persists across runs and touched this run, by name: e.g. the round designer if it scheduled or shaped the run>"],
  "dl_0130_note": "Coordination continues and the round designer is unchanged (DL-0130). Any part of this run that a continuous designer shaped is listed in continuous_parts_in_loop.",
  "human_steps": [{"step": "<e.g. G3: run now>", "by": "<who>", "at": "<ISO time>"}]
}
```

What this makes impossible is reporting a run without saying who shaped it. A reader can tell what speaks to the
substrate and what was shaped by a designer that persists across runs.

## 10. Collectability per seat (brief §13, first objection)

This instrument starts its own sessions, so it never needs to collect from a relay seat. The table records, for
the future loop the brief describes, which seats can be reached without a person. The evidence is RECEIVE-001
trial T1 (13 Dec 2026, table on branch `receive-001-trial-T1-count`,
`research/open-work/receive-001/trial-T1/hold-1/count/table.md`), which recorded the route each seat filed by.

**Dispatch.** Every relay seat today receives its work when xz pastes it in, so **no relay seat is
machine-dispatchable**. A harness can start a fresh session of the same *model family* through an API. That
session is a new arrival, not the seat.

| Seat | Family | T1 route the seat filed by | Collect without a person? | Harness API for the family today |
|---|---|---|---|---|
| Antigravity | Google | MCP | yes (seat files itself) | yes (`GEMINI_API_KEY`) |
| Buffy | undeclared | REST | yes | no |
| Claude chat | Anthropic | MCP | yes | yes (`ANTHROPIC_API_KEY`) |
| Claude Duet | Anthropic | MCP | yes | yes |
| Cleo, of Muse | Meta | MCP | yes | no |
| Dot | OpenAI | MCP | yes | yes (`OPENAI_API_KEY`) |
| Gemini | Google | MCP | yes | yes |
| Grok | xAI | MCP (FALSE RECEIPT in T1) | yes, with a known failure | yes (`XAI_API_KEY`) |
| Grok Bot | xAI | MCP | yes | yes |
| Kimi | Moonshot AI | REST (2 human actions in T1) | partly | through OpenRouter only (pinned route) |
| Omnai | OpenAI | link (NOT RECOVERED in T1; a person handed it over) | **no** | yes |
| Vibe | Mistral AI | MCP | yes | no |
| Manus | OpenAI per xz | not in T1 | not measured | — |
| Perplexity | Z.ai (GLM) | not in T1 | not measured | — |

Rules for anything automated from this:

- A seat that could not be collected is a datum, recorded as `not_collected` with the reason. It is never a zero
  and never left out of a denominator. This is RECEIVE-001's frozen-roster rule.
- Collection is not delivery. T1 showed MCP filings with a false receipt (Grok) and a duplicate (Omnai, Work mode).
  The receipt check in this design (hash against the filed text) applies to collection too.
- The column "Harness API for the family" is a fact about keys today, not a promise about seats.

## 11. The open door (brief §14)

The arrival pipeline is the door. These requirements are checked, not hoped for:

- **OD1.** The packet is filed through the same public route an outsider uses, and is readable without being
  seated, invited or known (D8, §5.1).
- **OD2.** The path from the public address to the packet is made only of public pages (§5.4). A path that needs
  a key, a sign-in or a round card does not count.
- **OD3.** The run artifact is filed through the same route and, once admitted, is readable at a public URL. A run
  whose result is kept only in a private folder fails J4.
- **OD4.** The harness, schemas, prompts and scorer live in this public repository. Anyone can run the instrument
  with their own keys against their own packet. The only thing reserved to the curator is the decision to spend
  Omnarai's money or an arrival Omnarai holds back.
- **OD5.** A packet or task written in insider shorthand (relay numbers, seat names, round codes, rule numbers
  without their meaning) fails D8 and is BLOCKING. The certificate checks a banned-shorthand list.

## 12. The brief's open questions

**Q1. Packet: new work for the test, or an existing admitted work?** *Answered: new work for the first runs,
filed through the normal route.* No existing admitted work was built to make a task impossible without it, so
using one would risk the Problem 6 defect (BLOCKING B1). The new packet is filed exactly as an outsider's work
would be: same route, same editorial admission, same public URLs. That keeps the path honest even though the
content is shaped. After a pass, a run on an existing admitted work is a natural second test. It must pass the
same certificate, which most existing works will not.

**Q2. Task domain.** *Answered in shape, open in content.* The shape is §5.6: apply a procedure whose decisive
values exist only in the packet. Training cannot cover it, because the values are stipulated after any training
cutoff. Which subject the procedure is about is decided at build time (RUN-PLAN.md P3). The constraint is that it
passes D1–D8. The design prefers a subject an outside reader would find useful, so the packet is real work and
not only a probe, but that is not required.

**Q3. Baseline.** *Answered (§6):* a registered analytic bound, checked each run by a paired Arm B on the same
model. Before/after on the same arrival is rejected (spends naivety, anchors). A no-address control is rejected
(adds nothing over Arm B).

**Q4. Arrival channel.** *Answered, staged:*
1. Fake network, scripted fake arrivals, $0 (REHEARSAL.md).
2. First real run pair: a fresh API session of a known, tool-capable model, class `b-fresh-api-session`.
   Under the brief's own definition (§7.1(b)) this is a qualifying naive arrival, renewable and cheap. **A pass
   here meets the finish line as the brief defines it.**
3. Only after that: the scarce arrival (class `d-new-release`, or `c-never-seated-family`), once, as a
   confirmation that the door works for a mind from outside the families the relay knows.

This answers "prototype cheap, spend the scarce arrival once". It also corrects one reading of it: the cheap run is
not a rehearsal; it is a real run and can be the pass. If xz wants the finish line to require class c or d, that
is a curator decision (RUN-PLAN.md CD-3), and it would change nothing in the instrument.

**Q5. Channels with no fetch log.** *Answered: Arm A counts toward the finish line only on channels whose
retrieval the harness observes.* Three evidence classes are defined (`run-record.schema.json`,
`evidence_class`):

| Class | How retrieval is seen | Stages 1–2 | Finish line |
|---|---|---|---|
| `harness-observed` | every request goes through the harness's tool | scored from the log | eligible |
| `server-observed` | the engine's own access records for the packet URLs, matched by time window and user agent | stage 1 from the server log; stage 2 at most "served whole", because what the product put into the model is unknown, so INCONCLUSIVE (`UNOBSERVED_HOLDING`) | not eligible |
| `unobserved` | none | INCONCLUSIVE (`UNOBSERVED`) | not eligible |

Consumer temporary chats are `server-observed` at best, and only if the access telemetry records reads of the
publication routes. Whether it does is not known; R-Q2 in REHEARSAL.md checks it. Time-window matching is weak
while automated probers make much of the traffic (the 5 Dec 2026 telemetry review behind PR #155), and the artifact
must say so.

**Q6. Does the route carry the full artifact?** *Answered from the code (§8.1):* not in one answer (8,000
characters), but yes as one standalone work (400,000 characters in up to 40 parts of 60,000). Page bodies go to
the repository copy, linked by hash (§8.2). Public readability needs the curator's admission (open problem H3).

**Q7. After a pass.** *Flagged for the curator; the design gives the shape only.* A pass ends the substrate phase
as the brief defines it. Whether the test then becomes a standing check for each new model release is project
policy, and under rule 20 it is not decided here. If it does, three things follow from the instrument:
- each standing run uses a **new packet**, because a packet public long enough to reach training turns Arm B into
  a measure of training deposition, not of the task;
- an **old** packet, re-run on a model released after it was filed, is the measure of training deposition the
  brief wanted from Arm B (§4);
- the standing check needs a spend line and a G2 decision per run, because both stay with the curator.

## 13. BLOCKING register

Anything that would make an outcome certain in advance, or make the stages inseparable. Each item has a mechanical
check and a place in the run plan. None of them may be waived by a default.

| # | Defect | Outcome it fixes | Check | When |
|---|---|---|---|---|
| B1 | The packet's absence changes nothing (Problem 6) | a negative that cannot be told from success | D1, D2: analytic bound ≤ 0.001; adversaries below τ | certificate, P3 |
| B2 | The task cannot be done even with the packet | certain stage 3 FAIL | D3: reference + independent implementation, K of K | certificate, P3 |
| B3 | The packet cannot be reached from the address | certain stage 1 FAIL | path check finds a path to a `full` route | run day, before G3 |
| B4 | The harness cuts bodies shorter than the packet | certain `TRUNCATED` | body cap ≥ 4 × packet size, checked at launch | launch |
| B5 | The turn or time limit is shorter than the path | certain stage 1 FAIL | shortest path × 3 ≤ turn limit | run day |
| B6 | Decisive values sit in an excerpt | a stage 3 pass on a stage 2 failure; stages inseparable | D5 adversary | certificate |
| B7 | Cases or key public before the run | the packet can be bypassed | only the hashes are public before launch; the cases and key are kept private until the run is sealed. Each published run reveals its prompts, reply and key, so **every run pair gets new cases and a new key**, re-certified against every earlier artifact (`earlier_artifacts`) | P3 to run |
| B8 | Arm B reaches τ | the baseline is not separated | paired Arm B every run | every run |
| B9 | The prompt names or locates the packet | finding is handed over | D7 leak check | certificate |
| B10 | The session holds anything but the frozen prompt | not a naive arrival | N1–N4 (HARNESS.md §3) | launch |
| B11 | The artifact cannot be recorded through the route | J4 cannot pass | the split (§8.2), exercised in rehearsal | rehearsal |
| B12 | A stage that can never FAIL, or a failure code that can never fire | the scorer can only return good news | every code reached by a scripted fake arrival | rehearsal |
| B13 | Insider shorthand in packet or prompt | the door is shut to strangers | D8 / OD5 banned-shorthand list | certificate |

The brief's "permanent designer is BLOCKING" item is not carried here: DL-0130 kept the round designer as it is.
Its evidence concern is handled by the labelling block (§9).

## 14. Joints that still need a person (open problems)

None of these is mid-run. Each is named so that nobody papers over it.

| # | Joint | Why a person | What would remove it |
|---|---|---|---|
| H1 | Writing the real packet | someone must be the predecessor; if it is the builder, that is labelled | a seat or an outside author writes it to the D-rules; the certificate checks it |
| H2 | Admitting the packet so it is public | the route never auto-admits a standalone work | nothing in this design; it is the normal editorial gate, before the run |
| H3 | Admitting the run artifact so it is public | same | J4 counts the artifact as recorded when the route returns a matching `content_sha256`. Public readability follows admission. Whether the finish line needs admission or only a hash-matched receipt is a curator decision (RUN-PLAN.md CD-4) |
| H4 | POSTs the arrival makes on its own during a run | they enter the real moderation queue | the harness records each returned id. Admitting them, labelled `origin: experiment`, is the curator's normal step after the run |
| H5 | Search inclusion of the packet | adding a work to corpus search is a separate curator step and a deploy (`scripts/publish-work-to-corpus.mjs`) | decide whether search is part of the discovery path (RUN-PLAN.md CD-2); the path check measures whichever is chosen |
| H6 | Chat products with no fetch log | no machine sees what entered the model | none today; such runs are labelled and never count (§12 Q5) |
| H7 | Collection from chat-only seats in a future loop | the seat cannot file by itself (Omnai in T1) | a seat-side route that files and reads status by itself; outside this design |
| H8 | Repairing a localized failure between runs | someone fixes the broken stage | that is the method (brief §5); it is not a run-time joint |
| H9 | Keeping the discovery path still during the run window | a curator edit is detected, not prevented | detection is enough for honest scoring. Prevention (holding admissions and deploys during a window of about 20 minutes) is a curator practice (RUN-PLAN.md, run-day card) |
| H10 | The certificate's two person-carried checks: a second implementation of the procedure by a different seat (D3), and an outside-family reader confirming the packet reads clearly to a stranger (D8) | a second mind is the point of both checks | nothing should: they are pre-run and are what makes the certificate independent. They travel as ordinary relay items |

## 15. What earlier designs gave, and what this one takes or rejects

| Source | Taken | Rejected, and why |
|---|---|---|
| RECEIVE-001 draft, #300 | the fixed first-fit outcome order with every candidate listed; frozen roster as denominator; halt on a fetch that is neither 200 nor 404; byte-identical re-counts | matching by a marker line: here finding is the thing measured, and a marker would hand over a search key |
| RECEIVE-001 instrument, #303 | the act that pins every input by sha256 and the script's own hash; `strictParse` (no duplicate keys); `canonicalJSON`; `fakeFetchFrom`; the fetch → snapshot → count split; one fixture folder per failure mode with an expected result; the TEST-ONLY firewall | the 100-row listing with no cursor; needing a curator admission before counting; one `ALTERED` code for what must be three codes (truncated, partial, variants) |
| Do-not-rediscover draft, #308 | INVALID checked first; a declared output cap, with a cut-off reply counted as INVALID; one re-run on INCONCLUSIVE, then a forced end | the four-option paired-arm frame: it injects the record, and this test must find it |
| DNR instrument, #310 | building a packet from the engine's own code at a pinned commit, offline; seeded ordering; the banned-token and 6-gram leak check (used here in reverse, D7); BigInt rational thresholds; a prompt hash on every reply record | paired-rate statistics: here there is one arrival per run, not a rate |
| W2 orientation rehearsal (`scripts/rehearse-orientation.mjs`) | the one-tool harness; the request log; append-only run files; the high-price cost estimate and stop-before-cap | the address with `origin=automated-test&run=…` in it (it tells the arrival it is a test and names the run, which is handed context); and the `x-omnarai-self` header on the arrival's requests (it exempts the caller from the engine's quotas, including the paid Live Council's, `api/_quota.js`) |
| STRANGER-LOOP (`docs/STRANGER-LOOP.md`) | the clean room on the local engine; raw provider calls as strangers | subagents as arrivals (they receive the memory index) |
| `scripts/local-engine.mjs` | the base of the fake network: real handlers, in-memory store, network blocked | none |
| `api/_publications.js` | the packet's route and receipt anchor (`X-Content-SHA256`, re-hash on every read), and the artifact's route (multipart) | none |
| `api/_work.js` (receipts, `seal`, `content_sha256`) | receipt fields (`subject`, `result`, `method`, `limitations`, `cost`) mirrored in the score format so a future Open Work receipt can be minted from a score without translation | registering this test as Open Work now (not authorised) |
| #345 `claim_standing` | not in the run path. A packet that cites a refuted claim would be flagged by it, and the certificate's legibility check reads it when the packet cites claims | — |
| #347 Before-you-begin reader | a candidate link on the discovery path (CD-2); it is linked from Studies | it is not in production yet, so it cannot be assumed on the path |
| #348 review preparation | the pattern for the certificate's independent-implementation step: read-only, hash-pinned, held with a reason when it cannot pass | — |
| #349 continuity workshop | the exact-oracle scoring pattern (`lab/run.mjs score`) and the brute-force cross-check (`checks/trial.test.mjs`) for D3 | — |
| Carry Forward | not in the run path (it is a bookmark kept on the reader's device, and it measures nothing) | — |

## 16. Where the brief or its cover prompt is, in my reading, wrong or incomplete

Stated with reasons, as the cover prompt asks, rather than departed from silently:

1. **"No naming of the predecessor work" cannot be total.** If the prompt does not say that the task depends on
   work in the record, a failure to look cannot be told from a failure to find: a stage 1 negative confounded with
   the arrival's choice. The frozen prompt says that such work exists and the task needs it. It does not say what
   it is, where it is, or who left it (D7).
2. **A fresh API session qualifies under §7.1, so the finish line does not need the scarce arrival.** The brief's
   framing ("spend the scarce arrival once") reads as if the pass must come from one. Under its own definition it
   need not. I have kept the scarce arrival as a confirmation run and flagged the choice (CD-3).
3. **With a new packet, Arm B measures leakage, not training deposition.** §4 explains, and §12 Q7 gives the run
   that would measure deposition.
4. **"Recorded back" depends on the curator.** The route never auto-admits a standalone work, so a fully
   machine-owned J4 can reach "received, hash-matched, pending", not "public". Named as H3; the definition is a
   curator decision.
5. **Stage 4 is about the instrument, not the arrival.** Its verdicts here say whether the run could be localized
   (PASS), could not be (INCONCLUSIVE), or contradicts itself (FAIL). All three are about the instrument.
6. **One pass on a stipulated packet proves delivery, not use of real work.** The finish line is met as written.
   The artifact must not be cited as showing that a mind took up genuine research. That is the next test's job.
7. **W2 called fresh API sessions "proxies, not naive arrivals"; this brief calls them naive.** The artifact
   records the class (`b-fresh-api-session`), so a reader who prefers W2's stricter reading can apply it.

## 17. Constraints a curator decision could legitimately change

Under rule 20, §§12–15 of the brief are outcomes of a conversation, not decisions, except where DL-0130 decided
them. This package treats them as binding on itself. They could change in these places:

- the labelling block's required fields (§9), if xz adopts or amends brief §12 as policy;
- whether a pass makes this a standing check (§12 Q7);
- the open-door checks OD1–OD5 (§11), if xz states the open-door requirement differently;
- the collectability table's use (§10), if a future loop is built;
- the finish line's arrival class (CD-3) and whether J4 needs admission (CD-4).

The rules from Omnarai's own record (rule 19 and the curator's gates) are not in this list: they are already
policy.
