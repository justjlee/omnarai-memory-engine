#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== target =="; git log -1 --oneline
git show vibe-ci:.github/vibe-ci/replay-va.mjs > /tmp/replay-va.mjs || { echo "REPLAY SCRIPT NOT FOUND ON vibe-ci"; exit 9; }
node /tmp/replay-va.mjs
echo "replay exit=$?"
echo "== JOB DONE =="
