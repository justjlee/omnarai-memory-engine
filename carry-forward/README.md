# Carry Forward (engine edition)

Pick up an unfinished Open Work problem, keep a public bookmark on your own device, see what changed when you come
back, and take a small method away that runs without Omnarai. **An interface experiment: whether carrying work forward
helps later work is an open empirical question. Nothing here measures it.**

Adapted on 14 December 2026 from the *Omnarai · Carry Forward* field kit (design proposal and reference code,
human-initiated). The kit's design documents are not copied here; this folder holds only what the engine serves.

| Path | What it is |
|---|---|
| `src/continuity.mjs` | The read-only projection of the public list + one brief: display category, cautions, the bookmark (`omnarai-bookmark/0.1`), `compare`, the reading note. No clock, storage or network. |
| `src/boundary.mjs` | The two-condition check (`boundary-cases/1`). No user-supplied code. |
| `src/report.mjs` | The voluntary return draft: counts only by default; nothing is sent. |
| `src/plain.mjs` | The plain-language layer: everyday words for every engine step, display category, caution and change. The record's own words stay under "More detail". |
| `src/table.mjs` | The offline check's table: two named conditions and tick boxes per case, turned into `boundary-cases/1` and back. |
| `src/client.mjs` | The page client. Concatenated by the build, not imported. Same-origin public GETs only. |
| `src/page.html`, `src/page.css`, `src/art.mjs` | The page. The engraving is decorative, not a plot of data. |
| `src/emblem.js` | The animated engraving (`/carry-forward-emblem.js`). Takes the still engraving's place when scripts run; the SVG stays for no-JS and reduced motion. Same file as omnarai.org's `emblem.js`: keep the two identical. |
| `src/borrow.html` | The portable offline check (`/the-word-only.html`). Its own CSP forbids every request. |
| `cases/` | The fictional practice cases and answers. Teaching material, evidence of nothing, never part of a study. |
| `cli.mjs` | `check`, `pin`, `note`, `diff` on local files you saved yourself. |
| `test-fixtures/demo.mjs` | The kit's fictional Open Work records. **Tests only; the build refuses to serve them.** |

## Build and check

```sh
node scripts/build-carry-forward.mjs          # writes the served files under public/
node scripts/build-carry-forward.mjs --check  # the deploy gate: served files match these sources, no fixtures
node --test scripts/test-carry-forward.mjs
```

Served: `/carry-forward` (`/carry-forward.json` for `Accept: application/json`), `/methods` (`/methods.json`),
`/the-word-only.html`, `/carry-forward-method.json`, and the immutable edition under
`/methods/two-condition-boundary/1/`.

## Command line

```sh
node carry-forward/cli.mjs check carry-forward/cases/tapes.json carry-forward/cases/bounded.json        # exit 0
node carry-forward/cli.mjs check carry-forward/cases/tapes.json carry-forward/cases/overbroad.json      # exit 1
node carry-forward/cli.mjs check carry-forward/cases/outside.json carry-forward/cases/outside-answers.json  # exit 1
node carry-forward/cli.mjs pin OMN-WORK-… index.json brief.json > bookmark.json
node carry-forward/cli.mjs diff before.json after.json
```

Inputs are trusted local files parsed with standard `JSON.parse`; this is not a verifier for adversarial submissions.

## Rules it keeps

- A display category is an aid; the record's own `next_action` and `next_action_from` are always shown word for word.
  A listed review target is not proof of eligibility. A hold (`wait-for-curator`, `wait-for-run`) offers nothing to file.
- A bookmark ("saved place") holds public identifiers and fingerprints only. It is kept in that browser's own storage only when the person presses Save my place (or downloaded as a file), and never uploaded. The public status lookup accepts a
  footprint ID and refuses anything else without sending it.
- Failed or partial reads say so; no sample record is ever substituted.
- The practice is fictional and separate from every registered study; a return draft is filed, if at all, by the
  person, as a standalone contribution.
