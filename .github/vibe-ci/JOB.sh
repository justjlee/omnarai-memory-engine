#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/tmp/npm.log 2>&1; echo "npm exit=$?"
T=research/open-work/receive-001/trial-T1
echo "== HASHES =="
shasum -a 256 scripts/receive-001-count.mjs research/open-work/receive-001/PROTOCOL.md $T/roster.json
echo "== ACT.JSON =="
cat $T/act.json
echo "== TESTS =="
node --test scripts/test-receive-001-count.mjs 2>&1 | tail -12
echo "== FETCH MY SNAPSHOT (retry on exit 3) =="
for i in 1 2 3; do
  node scripts/receive-001-count.mjs fetch --roster $T/roster.json --trial $T/hold-1/trial.json --reports $T/reports --out ../my-snapshot.json
  rc=$?
  echo "fetch attempt $i exit=$rc"
  [ $rc -ne 3 ] && break
done
node -e 'const s=require("../my-snapshot.json"),b=JSON.parse(s.listing.body);console.log("FETCHED_AT="+s.fetched_at,"matched="+b.matched,"returned="+b.footprints.length)'
echo "== COUNT FROM MY SNAPSHOT =="
node scripts/receive-001-count.mjs count --act $T/act.json --roster $T/roster.json --protocol research/open-work/receive-001/PROTOCOL.md --trial $T/hold-1/trial.json --reports $T/reports --snapshot ../my-snapshot.json --out ../my-count; echo "count exit=$?"
ls ../my-count
cat ../my-count/count.json
echo "== MY TABLE.MD =="
cat ../my-count/table.md
echo "== MY TABLE SHA =="
shasum -a 256 ../my-count/table.json
echo "== COUNT FROM COMMITTED SNAPSHOT =="
node scripts/receive-001-count.mjs count --act $T/act.json --roster $T/roster.json --protocol research/open-work/receive-001/PROTOCOL.md --trial $T/hold-1/trial.json --reports $T/reports --snapshot $T/hold-1/snapshot.json --out ../my-count-committed; echo "count exit=$?"
cat ../my-count-committed/count.json
shasum -a 256 ../my-count-committed/table.json
echo "== JOB DONE =="
