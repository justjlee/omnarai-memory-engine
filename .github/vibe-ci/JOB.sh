npm install --no-audit --no-fund
node --test scripts/test-design-uptake-001-scorer.mjs 2>&1 | tail -30
echo "EXIT: $?"
node scripts/fixtures/design-uptake-001/two-run.mjs 2>&1
echo "TWO-RUN EXIT: $?"
