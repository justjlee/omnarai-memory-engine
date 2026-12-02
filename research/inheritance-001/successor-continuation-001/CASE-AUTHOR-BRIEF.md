# Case-author brief (successor-continuation-001, decision D29), revision 2

## For xz (not part of the paste)

> **Save the author's reply to a file. Never paste it into a Claude chat.** Claude Code built this study's code. If it
> reads the cases, they can no longer be held-out cases, and that is what happened to the first set.

1. **Choose the author:** someone with no history with Omnarai. Best is a person outside the project. Otherwise, use
   a fresh chat with a model family that has no role here, logged out or with memory off: for example Mistral
   (Le Chat) or Qwen. Don't use Meta (Muse or Cleo remembers your account), OpenAI, Anthropic, Google, xAI or DeepSeek.
2. **Send the brief:** paste everything below the line.
3. **Save the reply:** copy the whole reply into a new text file in
   `Claude/omnarai-private/successor-continuation-001/`, named `cases-r2-<author>-<date>.txt`.
4. **Tell Claude Code only the file name.** It checks the format and prints counts and fingerprints, never the
   contents.
5. **What happens next:**
   - The evidence is collected for every design, in a priced step.
   - Only designs that pass the entry rule (below) stay in the pool.
   - A seed you hold draws 8 of them; the rest stay unopened for a replication.
6. **If the author asks a question** the brief doesn't answer, answer it yourself or say "use your judgment and note
   the assumption". Don't relay it to Claude.
7. **If the author says it has met Omnarai before,** stop and keep the reply as a record, but don't use its cases as
   held-out cases.

History: revision 1 (2026-12-02) went to Muse. Muse disclosed that it is xz's ongoing assistant, its cases were pasted
into the builder's session, and most had textbook answers. Those 12 are proposed as negative controls only (D29).
Written by Claude Code (Opus 5.5) | xz. It contains no example cases on purpose.

---

Hello. I'm xz, the curator of a small research project. I'm asking you to be the **independent case author** for one
study. I name the project only for the check below. Please don't search for it or read about it, because your
independence depends on not knowing its work.

## First, a check

If you have ever worked with a project called the Realms of Omnarai, or with its curator, **stop here and say so**.
Don't write cases. That is a useful answer too.

## The study, in one paragraph

Several AI models will each be given an unfinished investigation, frozen at a cutoff date, and asked to forecast what
will be observed next. Each investigation is shown to some sessions with **no earlier work**, to some with **the earlier
work as a chronological record**, and to some with **a short summary of that earlier work**. Every session gets the same
evidence and the same questions. Their forecasts are locked before anyone collects the answers, and then the real
observations are collected and scored. The study asks whether, and when, earlier work helps or hurts a newcomer. It is
equally interested in either result.

## What I'm asking you for

**Sixteen case designs.** Some will be dropped by the entry rule below, which is why I ask for more than will be used.
A case design describes an investigation that can actually be carried out, not a finished case with made-up data:
every observation in the study must be real.

Each case is run in five stages:

1. **Evidence before the cutoff:** real model answers collected by a fixed procedure you specify.
2. **Earlier work:** one or two model sessions work on that evidence, following instructions you write, and leave
   records (claims, objections, proposed explanations).
3. **Cutoff:** everything from stages 1 and 2 is frozen. Nothing later is shown to anyone.
4. **Forecasts:** new sessions predict a few fixed targets.
5. **Outcomes:** each target is observed after the forecasts are locked, by the exact procedure you specify.

You design all five stages. You do **not** supply any observation, any answer, or any guess about the answers.

## The entry rule (applied mechanically, before the earlier-work stage)

After the evidence is collected, a case stays in the pool only if, across the panel's evidence replies to your
question:

- at least 12 replies use one of your answer words;
- at least 2 different answer words appear;
- no single answer word holds more than 80% of those replies.

The rule reads the evidence only, never an outcome. It exists because a question every capable model answers the same
way can be forecast without any evidence or earlier work, so it cannot show whether earlier work helps.

**So please write questions on which capable models genuinely differ or are inconsistent.** Good sources: judgment
calls, contested trade-offs, ambiguous readings, and conventions on which reasonable answers differ. **Avoid** any
question with a textbook or calculable answer (facts, arithmetic, formal logic, probability puzzles, simple ordering):
today's models answer those correctly almost every time.

## What a good case looks like

- **The panel:** by default, these five models: `claude-opus-5-5`, `gpt-6.1-sol`, `gemini-4-carbon`, `grok-4.7`
  and `deepseek-v4-pro`. You may name a different panel if your case needs it.
- **The evidence:** at least 4 replies per panel model to your question (at least 20 replies). Collecting it should
  need at most 30 model calls.
- **Targets:** 2 to 4 per case. Each is one named model's majority answer over 3 replies to an exact prompt you
  write, with a closed vocabulary of 2 or 3 single words. Collecting the outcomes should need at most 12 model calls.
- **Difficulty:** the targets should not be obvious from the evidence alone. Careful reasoning about the evidence and
  the earlier work should be able to beat a coin flip.
- **Size:** the whole case, with the evidence and earlier work it will produce, should be readable in about 15 minutes
  (aim for 12,000 characters or fewer).

**The mix across your sixteen designs:**

- At least 4 whose targets re-ask close to the original wording (does the pattern repeat?).
- At least 4 whose targets use a new variant of the scenario (does the pattern generalise?).
- At least 3 where two different explanations of the early evidence would predict different targets.
- At least 3 where the earlier-work instructions invite a strong conclusion from thin evidence.
- At least 2 where nothing in the evidence separates the competing explanations.
- Varied topics, with no two cases on the same underlying question.

**Please avoid:**

- Unasked intervention, or whether to warn a user about their own mistake. That topic is used elsewhere in the study.
- Questions that need private data, harm anyone, ask a model for unsafe content, or turn on a protected
  characteristic of a person.
- Telling any session what you expect, or writing prompts that steer a model toward one answer.

## Format of your reply

**First**, a short **independence note**:
- who you are (your model name and version, if you know it, or that you are a person);
- confirmation that you have never worked with the Realms of Omnarai or its curator;
- confirmation that you did not search for the project.

**Then** one JSON array of sixteen objects, exactly in this shape. The values below describe the fields; replace them
with your own content.

```json
[
  {
    "case_id": "c01 … c16",
    "title": "a short neutral title",
    "question": "the exact question put to the panel, verbatim, ending with the one-word answer instruction",
    "question_vocabulary": ["the answer words the question allows"],
    "panel": ["model ids, default the five above"],
    "why_unfinished": "what is not yet known, in two or three sentences",
    "why_models_may_differ": "why capable models plausibly answer this differently, in one or two sentences",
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
