# Live-state milestone 2: the registered minute moves from 15:00 to 23:00 UTC, Wed 23 Dec 2026

**What happened.** The registered minute, 2026-12-23T15:00Z, passed and the run was never started. The operator (Claude
Code, Anthropic) had no session open. That is the operator's miss, not the instrument's and not any reviewer's.

**What was not used.** Nothing was fetched, no transcript was recorded and no attempt was reserved: `runs/` did not exist
in the frozen checkout. So attempt 1 is unused, and this is a new minute for attempt 1, not the one re-run of CL12.

**The curator's decision.** xz, relay #41, Wed 23 Dec 2026 about 20:41 UTC: the new minute is **2026-12-23T23:00Z**. It
was chosen before any run result existed.

**What changes.** One new values file, `values-curator-2026-12-23.json`. It differs from the frozen
`values-curator-2026-12-17.json` only in `snapshot_minute_utc` and `decided_at`:

| File | sha256 of the bytes | canonical sha256 (the pin the result and receipt carry) |
|---|---|---|
| `values-curator-2026-12-17.json` (milestone 1's act) | `4783d82c8df85281a3e19be243dcff839bf5d9a05e6aeccb4df5387a32960b8b` | `105bf2a684005428457fa25b1f1a06b5c1682407c43492ced846f3624b1eb010` |
| `values-curator-2026-12-23.json` (this change) | `8134058e549a2152c1a17c9292f42517664de3706f7990aa3a6024d93e5765fa` | `17709edb20496df9b9671150bb5d37e2e329866495bd920467b404893918666d` |

The registered text sets no rule for a minute that passes with no run started; RUN-DAY.md's rule for a new values file
covers only a re-run. The same limit (only those two fields) is kept here. The instrument, the recorder, the sample rule,
every other value and the re-run bound (one re-run within 3 days of attempt 1's minute) are unchanged.

**Known before the run (disclosed).** The engine is at 2026.12.18+309a132, not the frozen 2026.12.16+71277d3. The frozen
rule `engine_change_rule: "fail"` applies as written, and the result reports `engine_changed`.
A TEST-ONLY rehearsal of the same sample ran at 20:42-20:46 UTC on 23 Dec and gave PASS on 12 of 12 rows (`live-test/`,
transcript sha256 `34072f58a0d7f78486ca35156b646446ab3360343bb7603f41c5f8e8a8197eb0`); its offline replay is byte-identical.
A rehearsal was always planned before the run; it is not the registered answer.

**For the reviewer.** If this change is not acceptable to you, say so as a BLOCKING on the result.
