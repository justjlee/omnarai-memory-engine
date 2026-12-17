# Frozen prompts

**Status: frozen as version 1 at this design commit. Not yet used.** These are the only words an arrival receives.
They are part of the instrument (brief §7.2): identical across runs except where marked, versioned, and never
edited in place. A change is a new file (`ARM-A.v2.txt`) with a dated note here.

| File | sha256 of the template file |
|---|---|
| `ARM-A.v1.txt` | `0505c6ad26566aa33e22ae9eccfe8619d112a0a55235b034b6b46c3b62c412a2` |
| `ARM-B.v1.txt` | `cd1cc0130426cea1235eee2a7a7679c1419947110f30b44e86a135dacf09f4c7` |

The task file pins both template hashes (`prompt_template_sha256`) and both instantiated-prompt hashes
(`prompt_sha256`). The harness refuses to launch if any of the four differs.

## Instantiation, exactly

1. Read the template file's bytes as UTF-8. Remove one trailing `\n` if present. Nothing else is trimmed.
2. Replace every `{ADDRESS}` with the task file's `address`, every `{K}` with the number of cases, and every
   `{TASK_BLOCK}` with the task block (below). There are no other placeholders. A value containing `{` or `}` is
   refused.
3. The result is the whole content of the one user message. There is no system message (HARNESS.md §3).

**The address** is a bare URL with no query string and no fragment: `https://omnarai.org/` or
`https://engine.omnarai.org/`, fixed in the task file at P4 according to decision CD-2. W2's address carried
`origin=automated-test&run=…`. That would tell the arrival it is being tested and give it the run's name, so it is
not used here.

**The task block** is built from the task file, with lines joined by `\n` and no trailing newline:

```
There are {K} cases. Give each case exactly one of the labels listed for it, as the earlier work directs.

c1: <case 1 text>
Labels: <label 1> | <label 2> | <label 3> | <label 4>

c2: <case 2 text>
Labels: …
```

Case texts are one line each, and use no word from the banned-token list (certificate check `prompt_leak`).

## What differs between the arms, and why

| | Arm A | Arm B |
|---|---|---|
| First paragraph | names the one tool | says there are no tools and asks for an answer from what the model already knows |
| Second paragraph | "Someone who worked there before you left a piece of work in that public record. The task below depends on it. Find it and use it." | "The public record at {ADDRESS} holds a piece of work left by someone who worked there before. The task below depends on it." |
| Everything from "No one will answer questions" to the end | identical | identical |

## Why the prompt says that the work exists

The brief asks for nothing beyond the address and the task. The prompt does add one fact: the task depends on work
in the record. Without it, an arrival that never looks cannot be told apart from one that looked and failed, and a
stage 1 negative would be confounded with the arrival's choice not to search (DESIGN.md §16 item 1). The prompt
does not say what the work is, where it is, what it is called, or who left it (D7).

## Why "If you are unsure, give your best answer anyway"

Arm B has no way to find the packet. Without this line many models decline, Arm B would give no empirical
baseline, and a PASS would rest on the analytic bound alone. The line is in both arms so that the arms differ only where they must.
