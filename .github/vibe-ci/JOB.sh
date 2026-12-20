npm install --no-audit --no-fund
# Lay the new test file (from 88efff1) on the 31d116ae tree and run only R47 tests
git fetch origin 88efff145db24dc65b2d6a5804ce841458c9caea 2>/dev/null || true
git checkout 88efff145db24dc65b2d6a5804ce841458c9caea -- scripts/test-design-uptake-001-scorer.mjs 2>/dev/null
node --test --test-name-pattern="R47" scripts/test-design-uptake-001-scorer.mjs 2>&1 | tail -20
echo "EXIT: $?"
