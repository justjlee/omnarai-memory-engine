set +e
npm install --no-audit --no-fund
echo "=== node: $(node --version) ==="
echo "--- tap reporter, run A ---"
node --test --test-reporter=tap scripts/test-inheritance-test.mjs > /tmp/a.txt 2>&1; echo "exit=$?"; grep -E "^# (tests|suites|pass|fail|cancelled|skipped)" /tmp/a.txt
echo "--- tap reporter, run B ---"
node --test --test-reporter=tap scripts/test-inheritance-test.mjs > /tmp/b.txt 2>&1; echo "exit=$?"; grep -E "^# (tests|suites|pass|fail|cancelled|skipped)" /tmp/b.txt
echo "--- tap blocked-network ---"
node --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-inheritance-test.mjs > /tmp/c.txt 2>&1; echo "exit=$?"; grep -E "^# (tests|pass|fail)" /tmp/c.txt
echo "--- mutation: swap S1 precedence ---"
cp scripts/lib/inheritance-test-core.mjs /tmp/core-backup.mjs
node -e 'const fs=require("fs");const p="scripts/lib/inheritance-test-core.mjs";let s=fs.readFileSync(p,"utf8");const from="if (still_contains) return \"repeated\";";const to="if (new_failing_test_added) return \"new_error\";";if(!s.includes(from)){console.log("TARGET NOT FOUND");process.exit(1)}fs.writeFileSync(p,s.replace(from,to));console.log("mutation applied")'
node --test --test-reporter=tap --test-name-pattern="S1" scripts/test-inheritance-test.mjs > /tmp/mut.txt 2>&1; echo "mutated exit=$?"; grep -E "^(not ok|# (tests|pass|fail))" /tmp/mut.txt | head -8
cp /tmp/core-backup.mjs scripts/lib/inheritance-test-core.mjs
node --test --test-reporter=tap --test-name-pattern="S1" scripts/test-inheritance-test.mjs > /tmp/rest.txt 2>&1; echo "restored exit=$?"; grep -E "^# (tests|pass|fail)" /tmp/rest.txt
echo "JOB DONE"

# retrigger
