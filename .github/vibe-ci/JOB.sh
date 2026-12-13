#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/tmp/npm.log 2>&1; echo "npm exit=$?"
echo "== FULL TEST RUN (summary) =="
node --test scripts/test-dnr-001.mjs 2>&1 | grep -E "tests|pass|fail|not ok" | grep -vE "^ok" | head -20
echo "== per-test lines =="
node --test scripts/test-dnr-001.mjs 2>&1 | grep -E "^(ok|not ok)" | head -30
echo "== focused SYN-4 SYN-5 =="
node --test --test-name-pattern='SYN-[45]' scripts/test-dnr-001.mjs 2>&1 | grep -E "^(ok|not ok)|tests [0-9]+|pass [0-9]+|fail [0-9]+" | head -10
echo "== build arms at fd431a3 seed 12345 =="
node scripts/dnr-001-prompts.mjs --tasks research/open-work/do-not-rediscover-001/tasks.draft.json --engine-commit fd431a388b4b9bbecf27766e8ba04f243591c763 --seed 12345 --out ../dnr-prompts >/dev/null && echo PROMPTS_BUILD_OK
echo "== per-claim what_killed_it at fd431a3 =="
cat > /tmp/dnr-inspect.mjs <<'EOF'
import fs from 'node:fs';
const t = fs.readFileSync('../dnr-prompts/treatment-packet.txt', 'utf8');
const marker = '[INHERITANCE — DO_NOT_REDISCOVER]';
const idx = t.indexOf(marker);
const j = JSON.parse(t.slice(idx + marker.length).trim());
console.log('top-level keys:', Object.keys(j).join(','));
for (const c of j.claims) {
  console.log(c.claim_id, '| wording_len=' + (c.wording || '').length, '| wki_len=' + (c.what_killed_it || '').length);
  console.log('   tail=' + JSON.stringify((c.what_killed_it || '').slice(-130)));
  console.log('   full_record=' + c.full_record);
}
console.log('note=' + JSON.stringify(j.note));
EOF
node /tmp/dnr-inspect.mjs
echo "== control packet size vs treatment =="
wc -c ../dnr-prompts/control-packet.txt ../dnr-prompts/treatment-packet.txt
echo "== control leak re-check: any claim id in control packet? =="
for id in divergence-improves-reasoning within-lab-divergence-is-robust holdform-identifies-persistence cross-model-divergence-is-prevalent register-proximity-explains-the-gradient fast-path-retrieval-improves-answers inward-perturbation-measures-load-bearing-memory localization-review-widens-flaw-discrimination; do
  grep -qi "$id" ../dnr-prompts/control-packet.txt && echo "LEAK: $id" || true
done; echo "leak scan done"
echo "== task anti-quote: any claim id in prompts.json task text? =="
grep -oiE "divergence-improves-reasoning|within-lab-divergence-is-robust|holdform-identifies-persistence|cross-model-divergence-is-prevalent|register-proximity-explains-the-gradient|fast-path-retrieval-improves-answers|inward-perturbation-measures-load-bearing-memory|localization-review-widens-flaw-discrimination" ../dnr-prompts/prompts.json | sort | uniq -c || echo "no claim ids in prompts.json"
echo "== JOB DONE =="
