# round 52 item VA
set +e
npm install --no-audit --no-fund
echo "=== node: $(node --version) ==="
echo "HEAD=$(git rev-parse HEAD)"
echo "--- commits 796547f..HEAD ---"
git log --oneline 796547f4c074ff7d2bdf0bb7494ae70f10d135f5..HEAD
echo "--- diff name-status 796547f..HEAD ---"
git diff 796547f4c074ff7d2bdf0bb7494ae70f10d135f5..HEAD --name-status
echo "--- sha256 of key files at HEAD ---"
sha256sum scripts/withdrawn-evidence.mjs research/open-work/withdrawn-evidence/values-m1-2026-12-20.json research/open-work/withdrawn-evidence/m1/rubric.md research/open-work/withdrawn-evidence/m1/cases.json research/open-work/withdrawn-evidence/m1/manifest.json research/open-work/withdrawn-evidence/m1/key.json research/open-work/withdrawn-evidence/m1/sealing.json
echo "--- manifest.json at f64b097 ---"
git show f64b0972d7ac5eb4f8d19c8c289c24a728787c34:research/open-work/withdrawn-evidence/m1/manifest.json | sha256sum
echo "--- key.json at fca4849 ---"
git show fca484914bbdc9b20fd40dbadf0a25d1d8bbc9db:research/open-work/withdrawn-evidence/m1/key.json | sha256sum
echo "--- sha256sum -c SHA256SUMS in m1 ---"
(cd research/open-work/withdrawn-evidence/m1 && sha256sum -c SHA256SUMS 2>&1 | tail -30)
echo "--- script lines 440-460 ---"
sed -n '440,460p' scripts/withdrawn-evidence.mjs
echo "--- script lines 720-796 ---"
sed -n '720,796p' scripts/withdrawn-evidence.mjs
for i in 1 2; do
  echo "=== RUN $i node=$(node --version) ==="
  node --test --test-reporter=tap scripts/test-withdrawn-evidence.mjs > /tmp/t$i.txt 2>&1; echo "suite exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/t$i.txt
  node --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-withdrawn-evidence.mjs > /tmp/tn$i.txt 2>&1; echo "blocked exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/tn$i.txt
  node scripts/withdrawn-evidence.mjs validate-m1 --cases research/open-work/withdrawn-evidence/m1/cases.json --manifest research/open-work/withdrawn-evidence/m1/manifest.json --values research/open-work/withdrawn-evidence/values-m1-2026-12-20.json > /tmp/val$i.txt 2>&1; echo "validate exit=$?"; cat /tmp/val$i.txt; echo "validate stdout sha256:"; sha256sum /tmp/val$i.txt
done
echo "--- fake TEST-ONLY bundles ---"
for name in pass fail inconclusive; do
  D=research/open-work/withdrawn-evidence/fixtures/test-only/$name
  node scripts/withdrawn-evidence.mjs run --cases $D/cases.json --manifest $D/manifest.json --values $D/values.json --test-only > /tmp/run-$name.json 2>/tmp/run-$name.err; echo "run $name exit=$?"
  node scripts/withdrawn-evidence.mjs score --cases $D/cases.json --manifest $D/manifest.json --key $D/key.json --values $D/values.json --sealing $D/sealing.json --tool-output /tmp/run-$name.json --executed-at 2026-12-21T16:00:00Z --test-only > /tmp/score-$name.txt 2>&1; echo "score $name exit=$?"; grep -E 'PASS|FAIL|INCONCLUSIVE' /tmp/score-$name.txt | head -3
  sha256sum /tmp/score-$name.txt
done
echo "--- Node 22 via nvm ---"
export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"; nvm install 22 >/dev/null 2>&1; nvm use 22 >/dev/null 2>&1
echo "=== node: $(node --version) ==="
for i in 1 2; do
  echo "=== RUN22 $i node=$(node --version) ==="
  node --test --test-reporter=tap scripts/test-withdrawn-evidence.mjs > /tmp/t22-$i.txt 2>&1; echo "suite22 exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/t22-$i.txt
  node --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-withdrawn-evidence.mjs > /tmp/tn22-$i.txt 2>&1; echo "blocked22 exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/tn22-$i.txt
  node scripts/withdrawn-evidence.mjs validate-m1 --cases research/open-work/withdrawn-evidence/m1/cases.json --manifest research/open-work/withdrawn-evidence/m1/manifest.json --values research/open-work/withdrawn-evidence/values-m1-2026-12-20.json > /tmp/val22-$i.txt 2>&1; echo "validate22 exit=$?"; sha256sum /tmp/val22-$i.txt
done
echo "JOB DONE"
