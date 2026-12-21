set +e
npm install --no-audit --no-fund
OLD=e8ef5bb0914f1fffc8ee8f8083b931203531bef9
NEW=32596a6d53f17c8bfca3ece442da32868c0c7456
echo "=== node: $(node --version) ==="
echo "--- parent of NEW ---"
git log -1 --format='%H parents %P' $NEW
echo "--- diff three-dot --stat ---"
git diff $OLD...$NEW --stat
echo "--- diff two-dot --name-status ---"
git diff $OLD..$NEW --name-status
echo "--- core hunks ---"
git diff $OLD..$NEW -- scripts/lib/inheritance-test-core.mjs | grep -E '^@@'
for i in 1 2; do
  echo "=== RUN $i (node $(node --version)) ==="
  node --test --test-reporter=tap scripts/test-inheritance-test.mjs > /tmp/t$i.txt 2>&1; echo "suite exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/t$i.txt
  node --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-inheritance-test.mjs > /tmp/tn$i.txt 2>&1; echo "blocked exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/tn$i.txt
  node scripts/inheritance-test.mjs rehearse > /tmp/reh$i.txt 2>&1; echo "rehearse exit=$?"; grep -E 'rehearsal_sha256|instrument_sha256|scenarios' /tmp/reh$i.txt | head -6
  node scripts/inheritance-test.mjs instrument > /tmp/ins$i.txt 2>&1; echo "instrument exit=$?"; grep -E 'instrument_sha256' /tmp/ins$i.txt
  node scripts/inheritance-test.mjs check-values research/open-work/inheritance-test/values.json > /tmp/cv$i.txt 2>&1; echo "check-values exit=$?"; grep -c 'NULL_VALUE' /tmp/cv$i.txt
done
echo "--- Q4 probe: bad attempt / bound / spend refused with reasons, never defaulted ---"
cat > /tmp/probe.mjs <<'EOF'
import { scoreGate, instrumentSha256 } from "./scripts/lib/inheritance-test-core.mjs";
import { runGateWithFakeProvider } from "./scripts/lib/inheritance-test-harness.mjs";
import { makePins, makeTaskManifest, makeTestValues } from "./scripts/lib/inheritance-test-fixtures.mjs";
const INS = instrumentSha256();
const values = makeTestValues({ gate_set: "S-B" });
const tasks = makeTaskManifest({ gateSet: "S-B", baselineCount: values.gate_size });
const gateRecords = runGateWithFakeProvider({ values, taskManifest: tasks, fakeProvider: { kind: "fake", respond: () => ({ stop_reason: "refusal", artifact: "x" }) } });
const pins = makePins({ instrument: INS, taskManifest: tasks });
const cases = [
  ["attempt null", null, 1.0, values],
  ["attempt 0", 0, 1.0, values],
  ["attempt string", "3", 1.0, values],
  ["bound null", 1, 1.0, { ...values, gate_attempt_bound: null }],
  ["bound 0", 1, 1.0, { ...values, gate_attempt_bound: 0 }],
  ["spend null", 1, null, values],
  ["spend negative", 1, -1, values],
];
for (const [label, attempt, spend, vv] of cases) {
  const r = scoreGate({ values: vv, taskManifest: tasks, gateRecords, pins, executedAt: "2027-01-02T12:00:00Z", attempt, spendSoFarUsd: spend, instrument: INS, allowTestOnly: true });
  console.log(label, "=> verdict", r.verdict, "step", r.step, "close", r.close_not_answered_within_bound, "codes", JSON.stringify([...new Set(r.reasons.map(x => x.code))]));
}
EOF
cp /tmp/probe.mjs ./probe-va.mjs
node probe-va.mjs
rm -f probe-va.mjs
echo "--- three new tests vs OLD core at e8ef5bb (expect 3 fail) ---"
cp scripts/lib/inheritance-test-core.mjs /tmp/core-new.mjs
git show $OLD:scripts/lib/inheritance-test-core.mjs > scripts/lib/inheritance-test-core.mjs
node --test --test-reporter=tap --test-name-pattern='G1 follow-up' scripts/test-inheritance-test.mjs > /tmp/old.txt 2>&1; echo "old-core exit=$?"; grep -E '^(not ok|# (tests|pass|fail))' /tmp/old.txt
cp /tmp/core-new.mjs scripts/lib/inheritance-test-core.mjs
echo "--- three new tests vs NEW core (expect 3 pass) ---"
node --test --test-reporter=tap --test-name-pattern='G1 follow-up' scripts/test-inheritance-test.mjs > /tmp/new.txt 2>&1; echo "new-core exit=$?"; grep -E '^(not ok|# (tests|pass|fail))' /tmp/new.txt
echo "--- mutation: g1Fail attempt >= -> > (expect the at-bound test to fail) ---"
node -e 'const fs=require("fs");const p="scripts/lib/inheritance-test-core.mjs";let s=fs.readFileSync(p,"utf8");const from="isPosInt(attempt) && isPosInt(values?.gate_attempt_bound) && attempt >= values.gate_attempt_bound";const to="isPosInt(attempt) && isPosInt(values?.gate_attempt_bound) && attempt > values.gate_attempt_bound";if(!s.includes(from)){console.log("TARGET NOT FOUND");process.exit(1)}fs.writeFileSync(p,s.replace(from,to));console.log("mutation applied")'
node --test --test-reporter=tap --test-name-pattern='G1 follow-up' scripts/test-inheritance-test.mjs > /tmp/mut.txt 2>&1; echo "mutated exit=$?"; grep -E '^(not ok|# (tests|pass|fail))' /tmp/mut.txt
cp /tmp/core-new.mjs scripts/lib/inheritance-test-core.mjs
node --test --test-reporter=tap scripts/test-inheritance-test.mjs > /tmp/rest.txt 2>&1; echo "restored suite exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/rest.txt
echo "--- Node 22 pass ---"
export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"; nvm install 22 > /dev/null 2>&1; nvm use 22 > /dev/null 2>&1
echo "=== node: $(node --version) ==="
for i in 1 2; do
  echo "=== RUN22 $i (node $(node --version)) ==="
  node --test --test-reporter=tap scripts/test-inheritance-test.mjs > /tmp/t22-$i.txt 2>&1; echo "suite exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/t22-$i.txt
  node --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-inheritance-test.mjs > /tmp/tn22-$i.txt 2>&1; echo "blocked exit=$?"; grep -E '^# (tests|pass|fail)' /tmp/tn22-$i.txt
  node scripts/inheritance-test.mjs rehearse > /tmp/reh22-$i.txt 2>&1; echo "rehearse exit=$?"; grep -E 'rehearsal_sha256' /tmp/reh22-$i.txt | head -2
  node scripts/inheritance-test.mjs instrument > /tmp/ins22-$i.txt 2>&1; echo "instrument exit=$?"; grep -E 'instrument_sha256' /tmp/ins22-$i.txt
done
echo "JOB DONE (rerun 2)"
