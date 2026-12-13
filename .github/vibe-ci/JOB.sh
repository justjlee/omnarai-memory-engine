#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== VA target =="; git log -1 --oneline
npm install --no-audit --no-fund >/dev/null 2>&1
echo "== VA.1 frozen hashes =="
sha256sum scripts/receipt-replay-check.mjs research/open-work/receipt-replay/sample-2026-12-12.jsonl research/open-work/receipt-replay/comparison-rule.json research/open-work/receipt-replay/freeze-DL-0114.json
echo "== VA.6a saver/run URL + header patterns (public-record check) =="
grep -nE "https?://" scripts/receipt-replay-save.mjs scripts/receipt-replay-run.mjs | head -40
echo "--- x-omnarai-self ---"
grep -n "x-omnarai-self" scripts/receipt-replay-save.mjs scripts/receipt-replay-run.mjs
echo "--- any other fetch hosts ---"
grep -nE "fetch\(|new URL|host" scripts/receipt-replay-save.mjs | head -40
echo "== VA.2 replay run =="
node scripts/receipt-replay-run.mjs --sample research/open-work/receipt-replay/sample-2026-12-12.jsonl --rules research/open-work/receipt-replay/comparison-rule.json --freeze research/open-work/receipt-replay/freeze-DL-0114.json --out ../rr-m3-vibe
echo "run exit=$?"
ls -la ../rr-m3-vibe 2>/dev/null
if [ -f ../rr-m3-vibe/HALTED.json ]; then echo "== HALTED.json =="; cat ../rr-m3-vibe/HALTED.json; fi
echo "== VA.3 rows hash (expect 6ca64b6b2dd29cd37ceb30396423ae61cab84017add71dacf52bfdecfaa569b9) =="
sha256sum ../rr-m3-vibe/rows.jsonl 2>/dev/null || echo "NO rows.jsonl"
echo "== VA.4 rows content =="
cat ../rr-m3-vibe/rows.jsonl 2>/dev/null
echo "== VA.4b run.json =="
cat ../rr-m3-vibe/run.json 2>/dev/null
echo "== VA.5 bundles vs Claude Code 38acc95 =="
git fetch --depth 1 origin 38acc95469ed9a6bf4524ce54f26ecb23e2d1941 2>&1 | tail -1
rm -rf /tmp/cc && mkdir -p /tmp/cc
git archive 38acc95469ed9a6bf4524ce54f26ecb23e2d1941 research/open-work/receipt-replay/run-2026-12-13/bundles | tar -x -C /tmp/cc --strip-components=5
(cd /tmp/cc && find . -type f | sort | xargs sha256sum) > /tmp/cc-hashes.txt
(cd ../rr-m3-vibe/bundles && find . -type f | sort | xargs sha256sum) > /tmp/vibe-hashes.txt
echo "cc bundle files: $(wc -l < /tmp/cc-hashes.txt)  vibe bundle files: $(wc -l < /tmp/vibe-hashes.txt)"
if diff /tmp/cc-hashes.txt /tmp/vibe-hashes.txt > /tmp/bundle-diff.txt; then echo "BUNDLES IDENTICAL"; else echo "BUNDLES DIFFER:"; head -40 /tmp/bundle-diff.txt; fi
echo "== JOB DONE =="
