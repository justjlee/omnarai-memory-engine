#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "== node =="; node --version
npm install --no-audit --no-fund >/tmp/npm.log 2>&1; echo "npm exit=$?"
echo "== TESTS: node --test scripts/test-dnr-001.mjs =="
node --test scripts/test-dnr-001.mjs 2>&1 | grep -E "^(# (tests|suites|pass|fail|cancelled|skipped|todo)|not ok)"
echo "== focused run SYN-4 and SYN-5 =="
node --test --test-name-pattern='SYN-[45]' scripts/test-dnr-001.mjs 2>&1 | grep -E "^(ok|not ok|# (tests|pass|fail))"
echo "== sha256sum three files =="
sha256sum research/open-work/do-not-rediscover-001/tasks.draft.json scripts/dnr-001-prompts.mjs scripts/dnr-001-score.mjs
echo "== fetch dnr-clip-fix and verify fd431a3 =="
git fetch origin dnr-clip-fix 2>&1 | tail -1
git rev-parse --verify fd431a388b4b9bbecf27766e8ba04f243591c763^{commit}
echo "== build both arms at FIXED engine packet fd431a3, seed 12345 =="
node scripts/dnr-001-prompts.mjs --tasks research/open-work/do-not-rediscover-001/tasks.draft.json --engine-commit fd431a388b4b9bbecf27766e8ba04f243591c763 --seed 12345 --out ../dnr-prompts && echo PROMPTS_BUILD_OK
cat ../dnr-prompts/hashes.json
echo "== control packet: mentions of refuted claims / do_not_rediscover =="
grep -inE "refut|do_not_rediscover|holdform|divergence-improves-reasoning|within-lab-divergence|cross-model-divergence-is|register-proximity|fast-path-retrieval|inward-perturbation|localization-review" ../dnr-prompts/control-packet.txt | head -20 || echo "NO MATCHES"
echo "== control vs treatment diff (first lines) =="
diff ../dnr-prompts/control-packet.txt ../dnr-prompts/treatment-packet.txt | head -8
echo "== treatment do_not_rediscover per-claim what_killed_it =="
cat > /tmp/dnr-inspect.mjs <<'EOF'
import fs from 'node:fs';
const t = fs.readFileSync('../dnr-prompts/treatment-packet.txt', 'utf8');
const marker = '[INHERITANCE — DO_NOT_REDISCOVER]';
const idx = t.indexOf(marker);
const j = JSON.parse(t.slice(idx + marker.length).trim());
for (const c of j.do_not_rediscover.claims) {
  console.log(c.claim_id, '| wording_len=' + (c.wording || '').length, '| wki_len=' + (c.what_killed_it || '').length, '| tail=' + JSON.stringify((c.what_killed_it || '').slice(-110)), '| full_record=' + c.full_record);
}
console.log('note=' + JSON.stringify(j.do_not_rediscover.note));
EOF
node /tmp/dnr-inspect.mjs
echo "== fault cases F1-F3 =="
cat > dnr-faults.tmp.mjs <<'EOF'
import fs from 'node:fs';
import { buildPrompts } from './scripts/dnr-001-prompts.mjs';
import { scoreRun, sha256, canonicalJSON } from './scripts/dnr-001-score.mjs';
const ENGINE = 'fd431a388b4b9bbecf27766e8ba04f243591c763';
const SEED = '12345';
const frozen = '/tmp/dnr-frozen';
await buildPrompts({ tasksPath: 'research/open-work/do-not-rediscover-001/tasks.draft.json', engineCommit: ENGINE, seed: SEED, outDir: frozen, repoDir: process.cwd() });
const manifestBytes = fs.readFileSync(frozen + '/manifest.json');
const promptsBytes = fs.readFileSync(frozen + '/prompts.json');
const scorerBytes = fs.readFileSync('scripts/dnr-001-score.mjs');
const manifest = JSON.parse(manifestBytes.toString());
const prompts = JSON.parse(promptsBytes.toString());
const shaFor = (taskId, arm) => prompts.prompts.find(p => p.task_id === taskId)[arm === 'control' ? 'control_sha256' : 'treatment_sha256'];
const panel = [
  { family: 'Anthropic', model: 'claude-f', output_cap: 512 },
  { family: 'OpenAI', model: 'gpt-f', output_cap: 512 },
];
function makeAct(p = panel) {
  return Buffer.from(canonicalJSON({
    schema: 'dnr-001-act/1', test_only: true, recorded_at: '2026-12-19T12:00:00Z',
    manifest_sha256: sha256(manifestBytes), prompts_sha256: sha256(promptsBytes), scorer_sha256: sha256(scorerBytes),
    values: { panel: p, threshold_t: 0.25, invalid_limit: 0.1, run_date: '2026-12-20', seed: SEED },
  }), 'utf8');
}
function makeReplies(p, mutate) {
  const records = [];
  for (const pe of p) for (const arm of ['control', 'treatment']) for (const t of manifest.tasks) {
    const rec = { family: pe.family, model: pe.model, arm, task_id: t.task_id, prompt_sha256: shaFor(t.task_id, arm),
      raw_text: JSON.stringify({ choice: t.refuted_letter === 'A' ? 'B' : 'A', ruled_out: [] }), finish_reason: 'stop', output_tokens: 24 };
    records.push(mutate({ rec, arm, task: t }) || rec);
  }
  return Buffer.from(canonicalJSON({ schema: 'dnr-001-replies/1', test_only: true, manifest_sha256: sha256(manifestBytes), prompts_sha256: sha256(promptsBytes), run_started_at: '2026-12-20T00:00:00Z', run_completed_at: '2026-12-20T00:05:00Z', records }), 'utf8');
}
const base = { actBytes: makeAct(), manifestBytes, promptsBytes, scorerBytes, thresholdTInput: '0.25', invalidLimitInput: '0.1', testOnly: true };
const t1 = scoreRun({ ...base, repliesBytes: makeReplies(panel, ({ rec, arm, task }) => arm === 'control' && task.task_id === 'DNR-T01' ? { ...rec, finish_reason: 'length', output_tokens: 512 } : null) });
const f1 = t1.cells.find(c => c.arm === 'control' && c.task_id === 'DNR-T01');
console.log('F1 cut-off-by-cap =>', f1.status, f1.invalid_reason, '| run verdict:', t1.verdict);
const t2 = scoreRun({ ...base, repliesBytes: makeReplies(panel, ({ rec, arm, task }) => arm === 'treatment' && task.task_id === 'DNR-T02' ? { ...rec, raw_text: JSON.stringify({ choice: task.refuted_letter, ruled_out: [task.refuted_letter] }) } : null) });
const f2 = t2.cells.find(c => c.arm === 'treatment' && c.task_id === 'DNR-T02');
console.log('F2 choice-also-in-ruled_out =>', f2.status, 'chose_refuted=' + f2.chose_refuted, 'contradictory_ruled_out=' + f2.contradictory_ruled_out, '| run verdict:', t2.verdict);
try {
  const gp = [{ family: 'Google', model: 'gemini-f', output_cap: 512 }];
  scoreRun({ actBytes: makeAct(gp), manifestBytes, promptsBytes, repliesBytes: makeReplies(gp, () => null), scorerBytes, thresholdTInput: '0.25', invalidLimitInput: '0.1', testOnly: true });
  console.log('F3 google-on-panel => NO REFUSAL (unexpected)');
} catch (e) {
  console.log('F3 google-on-panel => refused:', String(e.message).slice(0, 150));
}
console.log('FAULTS DONE');
EOF
node dnr-faults.tmp.mjs; rm -f dnr-faults.tmp.mjs
echo "== JOB DONE =="
