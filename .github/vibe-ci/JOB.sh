set +e
echo "=== node $(node --version) | commit $(git rev-parse HEAD) ==="
npm install --no-audit --no-fund > /tmp/npm-install.log 2>&1; echo "npm-install exit=$?"
npm ci > /tmp/npm-ci.log 2>&1; echo "npm-ci exit=$?"
for i in 1 2; do
  echo "##### ITER $i #####"
  node --import ./scripts/lib/register-mem-blob.mjs --test --test-reporter=tap scripts/test-we-crediting.mjs > /tmp/t1-$i.txt 2>&1; echo "we-crediting suite exit=$?"
  grep -E '^# (tests|pass|fail|cancelled|skipped|todo)' /tmp/t1-$i.txt
  node --test --test-reporter=tap scripts/test-withdrawn-evidence.mjs > /tmp/t2-$i.txt 2>&1; echo "withdrawn-evidence suite exit=$?"
  grep -E '^# (tests|pass|fail|cancelled|skipped|todo)' /tmp/t2-$i.txt
  node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs --no-demo --withdrawn-evidence-rehearsal --exit-after-rehearsal > /tmp/reh-$i.txt 2>&1; echo "rehearsal exit=$?"
  grep -E 'we-rehearsal' /tmp/reh-$i.txt | tail -20
  node research/open-work/withdrawn-evidence/crediting/mutations.mjs > /tmp/mut-$i.txt 2>&1; echo "mutations exit=$?"
  tail -2 /tmp/mut-$i.txt
done
echo "##### HASHES #####"
sha256sum scripts/lib/we-crediting.mjs scripts/withdrawn-evidence.mjs
echo "##### FROZEN DIFF instrument only #####"
git diff --stat b3aa6720d2e2c2391835ecc80908dcb876a33ae9 HEAD -- scripts/withdrawn-evidence.mjs; echo "instrument-diff-exit=$? (empty above = unchanged)"
echo "##### PROBE #####"
cat > probe-we-va.mjs <<'WE_PROBE_EOF'
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { WE_FREEZE, WITHDRAWN_EVIDENCE_VERIFIER, WE_INSTRUMENT_EXPECTED, checkWeRun, weReceipt } from './scripts/lib/we-crediting.mjs';
import { loadWeInstrument } from './scripts/lib/we-instrument.mjs';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const out = (o) => Buffer.from(JSON.stringify(o, null, 2) + '\n');
const J = (b) => JSON.parse(b);
const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
const FIX = 'research/open-work/withdrawn-evidence/fixtures/test-only';
const instrument = await loadWeInstrument('.', WE_INSTRUMENT_EXPECTED);
console.log('instrument sha256=' + instrument.sha256 + ' expected=' + WE_INSTRUMENT_EXPECTED);
const ACT = { event_id: 'OMN-WE-1797330600000-0a0a0a0a', at: '2026-12-15T10:30:00.000Z' };
const RAN = '2026-12-15T11:00:00.000Z', MADE = '2026-12-15T13:00:00.000Z';
function score(five, o2) {
  o2 = o2 || {};
  const executedAt = o2.executedAt || RAN, testOnly = o2.testOnly !== false;
  const toolOutputBytes = out(instrument.runTool({ casesBytes: five.casesBytes, manifestBytes: five.manifestBytes, valuesBytes: five.valuesBytes, testOnly: testOnly }));
  return Object.assign({}, five, { toolOutputBytes: toolOutputBytes, resultBytes: out(instrument.scoreRun({ casesBytes: five.casesBytes, manifestBytes: five.manifestBytes, keyBytes: five.keyBytes, valuesBytes: five.valuesBytes, sealingBytes: five.sealingBytes, toolOutputBytes: toolOutputBytes, executedAt: executedAt, testOnly: testOnly })) });
}
const five = (name) => Object.fromEntries(['cases','manifest','key','values','sealing'].map((k) => [k + 'Bytes', readFileSync(path.join(FIX, name, k + '.json'))]));
const pinsFor = (f, edit, testOnly) => out(Object.assign({ schema: 'we-crediting-pins/1', test_only: testOnly !== false, freeze_commit: WE_FREEZE.freeze_commit, instrument_sha256: instrument.sha256 }, Object.fromEntries(['cases','manifest','key','values','sealing'].map((k) => [k + '_sha256', sha(f[k + 'Bytes'])])), { rubric_sha256: J(f.casesBytes).rubric_sha256, m1_act_event_id: ACT.event_id, m1_act_at: ACT.at }, edit || {}));
const input = (f, extra) => Object.assign({}, f, { pinsBytes: pinsFor(f), instrument: instrument, attempt: 1, allowTestOnly: true }, extra || {});
const record = () => ({ act: { event_id: ACT.event_id, milestone: 0, occurred_at: ACT.at, evidence: WE_FREEZE.freeze_commit }, verifier: { id: WITHDRAWN_EVIDENCE_VERIFIER.id, method: Object.assign({}, WITHDRAWN_EVIDENCE_VERIFIER.method), registered_at: '2026-12-15T10:40:00.000Z' }, claim: { claim_event_id: 'OMN-WE-1797336000000-0b0b0b0b', footprint_id: 'OMN-FP-1797335000000-0c0c0c0c', content_sha256: sha('run claim'), claimed_at: '2026-12-15T12:00:00.000Z' } });
const mk = (i, over) => weReceipt(Object.assign({}, i, { record: record(), id: 'OMN-VR-1797339600000-0d0d0d0d', executedAt: MADE }, over || {}));
const tamper = (f, edit) => { const r = J(f.resultBytes); edit(r); r.table_sha256 = sha(canon(r.per_pair_table)); const rest = Object.assign({}, r); delete rest.result_sha256; r.result_sha256 = sha(canon(rest)); return Object.assign({}, f, { resultBytes: out(r) }); };
const PASS = score(five('pass')), FAIL = score(five('fail')), INC = score(five('inconclusive'));
for (const pair of [['pass', PASS], ['fail', FAIL], ['inconclusive', INC]]) {
  try { const r = mk(input(pair[1])); console.log('ROW2 ' + pair[0] + ' -> receipt result=' + r.result); }
  catch (e) { console.log('ROW2 ' + pair[0] + ' -> refused ' + e.code + ': ' + String(e.message).slice(0, 90)); }
}
const rp = mk(input(PASS));
console.log('ROW6 subject=' + JSON.stringify(rp.subject));
console.log('ROW6 verifier_id=' + rp.verifier_id + ' result=' + rp.result + ' sealed-intact=' + (typeof rp === 'object'));
const tbl = J(PASS.resultBytes).per_pair_table;
const cases = J(PASS.casesBytes);
console.log('ROW6 per_pair_table rows=' + tbl.length + ' cases=' + cases.cases.length);
console.log('ROW6 receipt limitations entries=' + rp.limitations.length + ' scope_note=' + JSON.stringify(rp.scope_note).slice(0, 260));
try { checkWeRun(input(tamper(PASS, (r) => { r.per_pair_table[0].outcome = 'exact_match'; }))); console.log('ROW4 edit1 ACCEPTED (BAD)'); } catch (e) { console.log('ROW4 edit1 row-outcome edited, hashes recomputed -> refused ' + e.code); }
try { checkWeRun(input(tamper(PASS, (r) => { r.verdict = 'FAIL'; }))); console.log('ROW4 edit2 ACCEPTED (BAD)'); } catch (e) { console.log('ROW4 edit2 verdict edited, hashes recomputed -> refused ' + e.code); }
try { checkWeRun(input(PASS, { allowTestOnly: false })); console.log('ROW5 ACCEPTED (BAD)'); } catch (e) { console.log('ROW5 TEST-ONLY bundle on the real path -> refused ' + e.code); }
const p = J(pinsFor(PASS)); delete p.sealing_sha256;
try { checkWeRun(input(PASS, { pinsBytes: out(p) })); console.log('ROW5 missing-pin ACCEPTED (BAD)'); } catch (e) { console.log('ROW5 pins missing sealing_sha256 -> refused ' + e.code); }
console.log('PROBE DONE');
WE_PROBE_EOF
node --import ./scripts/lib/register-mem-blob.mjs probe-we-va.mjs 2>&1 | head -60
rm -f probe-we-va.mjs
echo "JOB DONE"
