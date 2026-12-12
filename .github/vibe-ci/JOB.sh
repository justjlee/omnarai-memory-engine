#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== target =="; git log -1 --oneline
git show vibe-ci:.github/vibe-ci/replay-va.mjs > replay-va.tmp.mjs || { echo "REPLAY SCRIPT NOT FOUND ON vibe-ci"; exit 9; }
node replay-va.tmp.mjs
rc=$?
rm -f replay-va.tmp.mjs
echo "replay exit=$rc"
echo "== JOB DONE =="
