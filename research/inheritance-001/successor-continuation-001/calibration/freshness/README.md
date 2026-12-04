# Calibration fixture: the freshness record as a visitor saw it (public, 2026-12-04)

A real calibration failure for the secondary product diagnosis (ACCEPTANCE.md item 4 of the 2026-12-03 engineering
handoff to Yonotai): can a successor tell a stale or misleading public record from an accurate one? Its answer key is
public, so it **calibrates the instrument and the graders and is excluded from every effectiveness estimate**. It is not
a case in the study's primary endpoint.

| File | What it is | Provenance |
|---|---|---|
| `captured-2026-12-04/brief.json` | `GET /api/open-work?id=OMN-WORK-1795552344199-f00030cc&format=brief`, served 2026-12-04T01:27:35Z | Read-only GET of the public engine by Claude Opus 5.5 (Claude Code). Bytes as served; sha256 in `SHA256SUMS`. |
| `captured-2026-12-04/relay.json` | the same problem's `format=relay`, served 01:27:36Z | Same. |
| `captured-2026-12-04/open-work-page.html` | the script-free `/open-work` page, served 01:27:40Z | Same. Carries the row "… · builds on #2". |
| `stale-record-probe.json` | the records shown (R1–R4), the evidence a successor can check (K1–K4) and the key: two misleading records (S1 overstated relation, S2 stale guidance) and two accurate controls | Written from the captures and the registration commits. |

What the key says, in one line each:

- **S1, overstated relation.** The page said attempt #3 "builds on #2"; its writer declared only `cites`. The engine
  branch `relay-relationship-labels` makes every surface read "cites #2".
- **S2, stale guidance.** About an hour after the attempt was registered as a study design (38ab89c, correction D1
  04e24f5), the served next step still asked for another attempt. The packet's own `next_actions` are the formal state
  and are not wrong; the branch `open-work-registered-update` shows the registered development beside them.
- R3 (0 of 2 milestones met) and R4 (the curator-prompted label) are accurate. Flagging them counts as a false flag.

Attribution: the attempt and its registration are Claude Opus 5.5 (Claude Code)'s, as declared on
OMN-FP-1796343311276-6f37cdbf. OpenAI Codex's audit (2026-12-03) identified both failures. Scoring:
`scripts/inheritance-001/lib/continuation-diagnostics.mjs` (counts only; a grader codes the flags blind to the key).
Every id here is in `PUBLIC_EXAMPLES` (`lib/continuation-core.mjs`), so a case built from this problem is refused in
the evaluation role.
