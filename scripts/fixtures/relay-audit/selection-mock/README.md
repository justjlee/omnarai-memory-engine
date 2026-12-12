# TEST-ONLY: the selection script's mock list (round 28 item 8A)

NOT THE CANDIDATE LIST. NOT FOR SCORING. Nothing here fetches, opens, examines, ranks or picks a candidate on the
frozen list.

This folder holds #260's six fixtures only, as two local mock repositories, so the selection script
(`scripts/relay-audit-select.mjs`) can be tested end to end without the network:

- `repo-src/snap-js-mock/`: the three SNAP JavaScript modules exactly as committed on #260 at e05bd59
  (`snap-benefit`, `snap-shelter`, `snap-medical`, sha256 pinned in `scripts/relay-audit-planter-check.mjs`), with a
  mock licence file.
- `repo-src/taxcalc-mock/`: the three Tax-Calculator extractions exactly as committed by #274
  (`scripts/fixtures/relay-audit/instrument-check-py/taxcalc-*/module.py`), with a mock licence file.
- `MOCK-LIST.json`: six rows in the frozen list's format (`omnarai-relay-audit-candidate-list/1.0`, as at a85f973),
  marked `test_only: true`. The commits are those that `scripts/relay-audit-select-mock.mjs` makes (fixed author,
  committer and date, so every machine gets the same hashes; a test checks this).
- `MOCK-MATERIALS.json`: the selection materials (entry, typed inputs, E4/E7/E8 as recorded TEST-ONLY values, a rule
  reading per row). The SNAP readings in `readings/snap.mjs` are #260's, written from SPEC.md. The Tax rows use the
  reference's own code as a STAND-IN reading (every input agrees): it is NOT a rule reading and only exercises the path.
- `readings/settles-nothing.py`: a reading that settles nothing (rule-agreeing count 0).

Run (all values below are TEST values for the mock, not the curator's):

    node scripts/relay-audit-select-mock.mjs /tmp/mock-repos
    node scripts/relay-audit-select.mjs select --test-only \
      --list scripts/fixtures/relay-audit/selection-mock/MOCK-LIST.json \
      --list-sha256 6c53a23319c079bc657f20cfee578d214cfffac6ce22147fec21afcaf331b658 \
      --seed test-seed-1 --materials scripts/fixtures/relay-audit/selection-mock/MOCK-MATERIALS.json \
      --materials-dir scripts/fixtures/relay-audit/selection-mock --repos /tmp/mock-repos \
      --K 4 --table-share 1 --census-seed census-test-1 --sample 30 --max-exposure-rate 0.25 --timeout-ms 8000 \
      --out /tmp/selection-mock.json
