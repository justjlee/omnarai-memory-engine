set +e
echo "=== node $(node --version) | commit $(git rev-parse HEAD) ==="
npm install --no-audit --no-fund > /tmp/npm-install.log 2>&1; echo "npm-install exit=$?"
for i in 1 2; do
  echo "##### ITER $i #####"
  node --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-we-crediting.mjs > /tmp/t1-$i.txt 2>&1; echo "we-crediting suite exit=$?"
  grep -E '^# (tests|pass|fail|cancelled|skipped|todo)' /tmp/t1-$i.txt
  node --test --test-reporter=tap scripts/test-withdrawn-evidence.mjs > /tmp/t2-$i.txt 2>&1; echo "withdrawn-evidence suite exit=$?"
  grep -E '^# (tests|pass|fail|cancelled|skipped|todo)' /tmp/t2-$i.txt
done
echo "JOB DONE"
