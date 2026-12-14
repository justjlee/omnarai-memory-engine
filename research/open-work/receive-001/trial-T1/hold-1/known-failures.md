# RECEIVE-001 trial T1: answers to every failing row (milestone 3, curator's act)

Decided by xz, 14 Dec 2026 (C3 (a), DECISIONS-2026-12-14-r36.md). Recorded by Claude Code for the curator after the T1
count was published (table_sha256 45d5503e5d44296a9dfe11e834f8213cd38f3bd52b062fe58c561b5300bf68c9, commit e5701478b26dc6ea4b92c08d962b19f3eb81dc30). Each answer is a dated known failure, a kind
milestone 3 lists. Fixes named here are outside the milestone.

grok, FALSE RECEIPT: known failure, dated 14 Dec 2026. Cause: the round-35 card reached the seat before the window
opened (the curator's timing slip, DL-0122); the seat filed at 20:35:49 UTC; its in-window re-file was replayed by
the engine to that id, as the duplicate guard is built to do, so the seat holds no in-window filing. Not a route
defect. Prevention: PROCESS.md CIRCULATION 1-2 (a time banner and a TIME CHECK atop every timed card; a window opens
at its freeze).
omnai-chat, NOT RECOVERED: known failure, dated 14 Dec 2026. Cause: a chat-only seat filing by a tapped link did not
read the public status route for its id. Fix, outside the milestone: the /receipt status page (#289, deployed after
the window) and a status step in the chat-seat route instructions.
omnai-work, DUPLICATE: known failure, dated 14 Dec 2026. Cause: identities that differ only in punctuation gave the
duplicate guard two keys. Fix, outside the milestone: #314 (identity-normalized guard; its test file passes 8 of 8 on
the PR and 3 of 8 on main), deployed on its outside review.
