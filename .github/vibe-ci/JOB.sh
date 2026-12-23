set +e
npm install --no-audit --no-fund
echo "=== node: $(node --version) ==="
D=research/open-work/withdrawn-evidence/fixtures/test-only/pass
node scripts/withdrawn-evidence.mjs run --cases $D/cases.json --manifest $D/manifest.json --values $D/values.json --test-only > /tmp/run-pass.json 2>/dev/null; echo "run exit=$?"
echo "--- MUTATION 1: flip one key label KEEP->RECHECK in a copy ---"
mkdir -p /tmp/mut
cp $D/cases.json $D/manifest.json $D/values.json $D/sealing.json /tmp/mut/
node -e 'const fs=require("fs");const p="/tmp/mut/key.json";const k=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));let done=false;for(const c of k.cases){for(const [t,l] of Object.entries(c.labels)){if(l==="KEEP"){c.labels[t]="RECHECK";done=true;break}}if(done)break}fs.writeFileSync(p,JSON.stringify(k,null,2));console.log("flipped one KEEP to RECCHECK")' $D/key.json
node scripts/withdrawn-evidence.mjs score --cases /tmp/mut/cases.json --manifest /tmp/mut/manifest.json --key /tmp/mut/key.json --values /tmp/mut/values.json --sealing /tmp/mut/sealing.json --tool-output /tmp/run-pass.json --executed-at 2026-12-21T16:00:00Z --test-only > /tmp/score-mut.txt 2>&1; echo "score mutated-key exit=$?"; grep -E 'verdict|MISMATCH' /tmp/score-mut.txt | head -5
echo "--- same mutation caught by the test suite? run full suite once ---"
node --test --test-reporter=tap scripts/test-withdrawn-evidence.mjs > /tmp/t.txt 2>&1; echo "suite exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/t.txt
echo "--- MUTATION 2: sealing time out of order (key_committed_at after revealed_at) ---"
node -e 'const fs=require("fs");const p="/tmp/mut/sealing.json";const s=JSON.parse(fs.readFileSync(p,"utf8"));s.key_committed_at="2027-01-01T00:00:00.000Z";fs.writeFileSync(p,JSON.stringify(s,null,2));console.log("key_committed_at moved after revealed_at")'
node scripts/withdrawn-evidence.mjs score --cases $D/cases.json --manifest $D/manifest.json --key $D/key.json --values $D/values.json --sealing /tmp/mut/sealing.json --tool-output /tmp/run-pass.json --executed-at 2026-12-21T16:00:00Z --test-only > /tmp/score-mut2.txt 2>&1; echo "score mutated-sealing exit=$?"; head -8 /tmp/score-mut2.txt
echo "JOB2 DONE"
