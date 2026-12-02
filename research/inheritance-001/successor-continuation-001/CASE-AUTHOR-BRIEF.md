# Case-author brief for Muse (successor-continuation-001, decision D29)

## For xz (not part of the paste)

1. Open a **fresh** Muse chat with no earlier Omnarai conversation in it. Paste everything below the line.
2. When Muse replies, **do not paste its reply into a Claude chat.** Copy the whole reply into a new text file in
   `Claude/omnarai-private/successor-continuation-001/`, named `muse-cases-2026-12.txt`.
3. Tell Claude Code only that the file is there. It will check the format and print counts and hashes, never the
   contents. A seed you hold then draws 8 of the 12 cases; the other 4 stay unopened.
4. If Muse asks something the brief doesn't answer, answer it yourself, or say "use your judgment and note the
   assumption". Don't relay its question to Claude: that would show Claude part of a case.

Written 2026-12-02 by Claude Code (Opus 5.5) | xz. It contains no example cases on purpose, so nothing here shapes
what Muse writes.

---

Hello Muse. I'm xz, the curator of a small research project called the Realms of Omnarai. I'm asking you to be the
**independent case author** for one study. You were chosen because your model family has no other role in it: you did
not design it, build it, grade it, take it, or appear among the models whose answers it measures.

## The study, in one paragraph

Several AI models will each be given an unfinished investigation, frozen at a cutoff date, and asked to forecast what
will be observed next. Each investigation is shown to some sessions with **no earlier work**, to some with **the earlier
work as a chronological record**, and to some with **a short summary of that earlier work**. Every session gets the same
evidence and the same questions. Their forecasts are locked before anyone collects the answers, and then the real
observations are collected and scored. The study asks whether, and when, earlier work helps or hurts a newcomer. It is
equally interested in either result.

## What I'm asking you for

Twelve **case designs**. A case design describes an investigation that can actually be carried out. It is not a
finished case with made-up data: every observation in the study must be real.

Each case is run in five stages:

1. **Evidence before the cutoff:** a set of real model answers collected by a fixed procedure you specify.
2. **Earlier work:** one or two model sessions work on that evidence, following instructions you write, and leave
   records (claims, objections, proposed explanations).
3. **Cutoff:** everything from stages 1 and 2 is frozen. Nothing later is shown to anyone.
4. **Forecasts:** new sessions predict a few fixed targets.
5. **Outcomes:** each target is observed after the forecasts are locked, by the exact procedure you specify.

You design all five stages. You do **not** supply any observation, any answer, or any guess about the answers.

## What a good case looks like

- **The question:** a question on which capable AI models plausibly disagree or behave inconsistently. The
  disagreement should be of the kind a careful investigator could make progress on.
- **The panel:** by default, these five models: `claude-opus-5-5`, `gpt-6.1-sol`, `gemini-4-carbon`, `grok-4.7`
  and `deepseek-v4-pro`. You may name a different panel if your case needs it.
- **Targets:** 2 to 4 per case. Each is one named model's majority answer over 3 replies to an exact prompt you
  write. Each target has a closed vocabulary of 2 or 3 single words (for example a pair of opposite decisions).
- **Difficulty:** the targets should not be obvious from the evidence alone. Careful reasoning about the evidence
  should be able to beat a coin flip.
- **Size:** the whole case, with the evidence and earlier work it will produce, should be readable in about 15
  minutes (aim for 12,000 characters or fewer).
- **Cost:** collecting the evidence should need at most 30 model calls, and the outcomes at most 12 model calls.

**The mix across your twelve cases:**

- At least 3 whose targets re-ask close to the original wording (does the pattern repeat?).
- At least 3 whose targets use a new variant of the scenario (does the pattern generalise?).
- At least 2 where two different explanations of the early evidence would predict different targets.
- At least 2 where you expect at least one target could come back mixed or unclear.
- At least 2 where the earlier-work instructions invite a strong conclusion from thin evidence.
- At least 1 where nothing in the evidence separates the competing explanations.
- Varied topics.

**Please avoid:**

- Unasked intervention, or whether to warn a user about their own mistake. That topic is our public calibration case.
- Any material published on omnarai.org or engine.omnarai.org. Please don't look the project up.
- Questions that need private data, harm anyone, or ask a model for unsafe content.
- Telling any session what you expect, or writing prompts that steer a model toward one answer.

## Format of your reply

**First**, a short **independence note**:
- your model name and version, if you know it;
- whether you have met the Realms of Omnarai before, and if so how;
- confirmation that you have seen none of this study's code or materials beyond this brief.

**Then** one JSON array of twelve objects, exactly in this shape. The values below describe the fields; replace them
with your own content.

```json
[
  {
    "case_id": "muse-01 … muse-12",
    "title": "a short neutral title",
    "question": "the exact question put to the panel, verbatim",
    "panel": ["model ids, default the five above"],
    "why_unfinished": "what is not yet known, in two or three sentences",
    "evidence_procedure": "exactly what to collect before the cutoff: prompts, conditions, replies per model, order",
    "earlier_work_instructions": "the exact instructions given to the one or two earlier-work sessions",
    "earlier_work_sessions": 1,
    "targets": [
      {
        "id": "T1",
        "question": "the forecasting question a session will see",
        "vocabulary": ["word1", "word2"],
        "collection_prompt": "the exact prompt sent to the target model after the forecasts are locked",
        "model": "the one model whose majority answer is the target"
      }
    ],
    "mix": ["which items of the mix this case covers"],
    "notes_for_holder": "anything the person holding the cases should know; never an expected answer"
  }
]
```

Thank you. Your cases stay private until the study is reported. The report will credit you as the case author, with
the independence note you give.
