#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== node/python =="; node --version; python3 --version
echo "== target =="; git log -1 --oneline
git fetch -q origin refs/pull/209/head:refs/remotes/pr209 2>/dev/null || echo "fetch pr209 failed"
npm ci --no-audit --no-fund >/dev/null 2>&1 || { echo "npm ci failed; npm install"; npm install --no-audit --no-fund >/dev/null 2>&1 || { echo "NPM INSTALL FAILED"; exit 9; }; }
echo "== select suite (full tail) =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-relay-audit-select.mjs > /tmp/select-suite.txt 2>&1
echo "select exit=$?"
grep -E "^# (tests|pass|fail|cancelled|skipped|todo)" /tmp/select-suite.txt || tail -20 /tmp/select-suite.txt
echo "== six relay-audit suites (full tail) =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-relay-audit.mjs scripts/test-relay-audit-run.mjs scripts/test-relay-audit-harness.mjs scripts/test-relay-audit-planter.mjs scripts/test-relay-audit-pair.mjs scripts/test-relay-audit-py.mjs > /tmp/suites.txt 2>&1
echo "suites exit=$?"
grep -E "^# (tests|pass|fail|cancelled|skipped|todo)" /tmp/suites.txt || tail -20 /tmp/suites.txt
echo "== python suite =="
python3 -I scripts/test_relay_audit_py.py 2>&1 | tail -4
echo "== mock run twice =="
rm -rf /tmp/mockrepos /tmp/mockmat
node scripts/relay-audit-select-mock.mjs /tmp/mockrepos
mkdir -p /tmp/mockmat
cp -r scripts/fixtures/relay-audit/selection-mock/. /tmp/mockmat/
MOCK_LIST_SHA=$(node --input-type=module -e 'import {readFileSync} from "node:fs"; import {sha256} from "./scripts/lib/relay-audit-core.mjs"; process.stdout.write(sha256(readFileSync("scripts/fixtures/relay-audit/selection-mock/MOCK-LIST.json","utf8")))')
echo "mock list sha: $MOCK_LIST_SHA"
node scripts/relay-audit-select.mjs select --list /tmp/mockmat/MOCK-LIST.json --list-sha256 "$MOCK_LIST_SHA" --seed "fault-seed" --materials /tmp/mockmat/MOCK-MATERIALS.json --materials-dir /tmp/mockmat --repos /tmp/mockrepos --K 4 --table-share 1 --census-seed "census-test-1" --sample 30 --max-exposure-rate 0.25 --timeout-ms 8000 --out /tmp/mock-out-1.json --test-only 2>/tmp/mock-err-1.txt
echo "mock1 exit=$?"; tail -4 /tmp/mock-err-1.txt; sha256sum /tmp/mock-out-1.json 2>/dev/null
node scripts/relay-audit-select.mjs select --list /tmp/mockmat/MOCK-LIST.json --list-sha256 "$MOCK_LIST_SHA" --seed "fault-seed" --materials /tmp/mockmat/MOCK-MATERIALS.json --materials-dir /tmp/mockmat --repos /tmp/mockrepos --K 4 --table-share 1 --census-seed "census-test-1" --sample 30 --max-exposure-rate 0.25 --timeout-ms 8000 --out /tmp/mock-out-2.json --test-only 2>/tmp/mock-err-2.txt
echo "mock2 exit=$?"; sha256sum /tmp/mock-out-2.json 2>/dev/null
if cmp -s /tmp/mock-out-1.json /tmp/mock-out-2.json; then echo "MOCK RUNS BYTE-IDENTICAL"; else echo "MOCK RUNS DIFFER"; diff /tmp/mock-out-1.json /tmp/mock-out-2.json | head -20; fi
echo "mock status/chosen:"; grep -o '"status": "[^"]*"' /tmp/mock-out-1.json | head -1; grep -o '"chosen": \[[^]]*\]' /tmp/mock-out-1.json | head -1
echo "== order: script vs my shuffle vs round 29 printed =="
git show refs/remotes/pr209:research/open-work/relay-audit/CANDIDATE-LIST-2026-12-12.json > /tmp/REAL-LIST.json 2>/dev/null || git show a85f973:research/open-work/relay-audit/CANDIDATE-LIST-2026-12-12.json > /tmp/REAL-LIST.json
sha256sum /tmp/REAL-LIST.json
node scripts/relay-audit-select.mjs order --list /tmp/REAL-LIST.json --list-sha256 f34a43996574d7737f800017a4d3e8457f21cb7d366513329b830a77cdb3c8c9 --seed 4c253dc70687011b09f6eba9bc76cd75cdd1ee87a818d86f3af29a2b76149f1b > /tmp/order-script.txt 2>&1
echo "order exit=$?"
cat > /tmp/my-order.mjs <<MYEOF
import { readFileSync } from "node:fs";
import { seededRandom } from "$PWD/scripts/lib/relay-audit-core.mjs";
const list = JSON.parse(readFileSync("/tmp/REAL-LIST.json", "utf8"));
const seed = "4c253dc70687011b09f6eba9bc76cd75cdd1ee87a818d86f3af29a2b76149f1b";
const ids = list.candidates.map((c) => c.id);
const sorted = [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const order = seededRandom(seed + "|pool").shuffle(sorted);
order.forEach((id, j) => console.log((j + 1) + "\t" + id));
MYEOF
node /tmp/my-order.mjs > /tmp/order-mine.txt 2>&1
echo "mine exit=$?"
if cmp -s /tmp/order-script.txt /tmp/order-mine.txt; then echo "ORDER MATCHES MY SHUFFLE"; else echo "ORDER DIFFERS FROM MY SHUFFLE"; diff /tmp/order-script.txt /tmp/order-mine.txt | head; fi
printf '1\tC21\n2\tC03\n3\tC08\n4\tC17\n5\tC22\n6\tC14\n7\tC26\n8\tC25\n9\tC13\n10\tC10\n11\tC01\n12\tC20\n13\tC12\n14\tC07\n15\tC15\n16\tC19\n17\tC06\n18\tC02\n19\tC09\n20\tC16\n21\tC23\n22\tC18\n23\tC24\n24\tC11\n25\tC05\n26\tC04\n' > /tmp/order-expected.txt
if cmp -s /tmp/order-script.txt /tmp/order-expected.txt; then echo "ORDER MATCHES ROUND 29 PRINTED ORDER"; else echo "ORDER DIFFERS FROM ROUND 29 PRINTED"; diff /tmp/order-script.txt /tmp/order-expected.txt; fi
echo "== JOB DONE =="
