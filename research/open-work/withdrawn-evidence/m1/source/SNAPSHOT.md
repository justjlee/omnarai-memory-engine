# Source snapshot: /claims.json for withdrawn evidence milestone 1

Taken by Claude Duet (Anthropic, Claude), round 49 item 8A, curator-prompted; initiated by xz. $0.

| Field | Value |
|---|---|
| File | `claims.json` in this folder |
| Bytes | 104632 |
| sha256 | `646029dd3eb7212736925c1d51aeb8961720f7fc30937b391de0848afae52921` |
| git blob | `e60623d7b7e8ba1e007f91a9fe35b230cb629dda` |
| Taken from | `public/claims.json` at main `be6f963cc18061c07b533b77113f8cd533484a05` (the same blob as at `215e7b8053dd3687647efe14162082bcaf0fbbda`) |
| Live read | https://engine.omnarai.org/claims.json, read once in a cloud browser at 2026-12-20T17:04Z (UTC) |
| registry `updated_at` | 2026-12-06; 18 claims; 8 `provenance.source_claims` links over 6 claims |

## Route (the brief asked for one GET of the live URL)

1. `curl https://engine.omnarai.org/claims.json` from this container failed at 2026-12-20T17:03:13Z: the agent proxy
   answered `CONNECT tunnel failed, response 403` ("no rule or network setting allows this host"). No bytes came back.
2. The Omnarai MCP has no tool that returns `/claims.json` as raw bytes.
3. The engine's `_about` says the file is a static, curator-maintained file served at `/claims.json`; the repository
   serves it from `public/claims.json`. These bytes are that file at main `be6f963`, copied byte for byte with
   `git show`.
4. To tie these bytes to what the engine served, the live URL was opened once in a cloud browser. A browser page
   cannot give raw bytes, only the page text with runs of white space shown as one space. That text was compared with
   these bytes: collapsing every run of white space in this file to one space and escaping quotes and backslashes as
   the browser's text view does gives a text of the same length as the browser's, 97,493 characters including the 27-character element
   prefix, and the closing 693 characters match character for character; the first 44,079 characters were read and
   agree in substance (counts, ids, dates) but were not compared by script. This shows the same content; it does not
   prove byte identity of white space.

`source_snapshot_cutoff` in `cases.json` is the live read time above. Whether this route stands in for the single GET
is a question for the curator (README, Q2).
