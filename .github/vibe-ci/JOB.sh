set +e
npm install --no-audit --no-fund
echo "=== runner node: $(node --version) ==="
git log -1 --oneline
echo "=== diff vs base be6f963 (stat) ==="
git diff --stat be6f963cc18061c07b533b77113f8cd533484a05..HEAD | tail -15
ls scripts/lib/register-mem-blob.mjs
curl -fsSL https://nodejs.org/dist/v22.23.5/node-v22.23.5-linux-x64.tar.xz -o /tmp/n22.tar.xz && tar -xJf /tmp/n22.tar.xz -C /tmp
N22=/tmp/node-v22.23.5-linux-x64/bin/node
echo "=== node22: $($N22 --version) ==="

run_cmds() {
  local BIN="$1" TAG="$2"
  echo "##### $TAG ($($BIN --version)) #####"
  echo "--- plain test run A ---"
  $BIN --test scripts/test-inheritance-test.mjs > /tmp/t1.txt 2>&1; echo "exit=$?"; grep -E "^# (tests|suites|pass|fail|cancelled)" /tmp/t1.txt
  echo "--- plain test run B ---"
  $BIN --test scripts/test-inheritance-test.mjs > /tmp/t2.txt 2>&1; echo "exit=$?"; grep -E "^# (tests|suites|pass|fail|cancelled)" /tmp/t2.txt
  sha256sum /tmp/t1.txt /tmp/t2.txt
  echo "--- blocked-network test (register-mem-blob) ---"
  $BIN --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-test.mjs > /tmp/t3.txt 2>&1; echo "exit=$?"; grep -E "^# (tests|pass|fail)" /tmp/t3.txt
  echo "--- rehearse A ---"
  $BIN scripts/inheritance-test.mjs rehearse > /tmp/r1.txt 2>&1; echo "exit=$?"; tail -3 /tmp/r1.txt
  echo "--- rehearse B ---"
  $BIN scripts/inheritance-test.mjs rehearse > /tmp/r2.txt 2>&1; echo "exit=$?"; tail -3 /tmp/r2.txt
  sha256sum /tmp/r1.txt /tmp/r2.txt
  echo "--- instrument ---"
  $BIN scripts/inheritance-test.mjs instrument | tail -2
  echo "--- check-values (expect exit 2) ---"
  $BIN scripts/inheritance-test.mjs check-values research/open-work/inheritance-test/values.json > /tmp/cv.txt 2>&1; echo "exit=$?"; echo "lines: $(wc -l < /tmp/cv.txt)"; head -4 /tmp/cv.txt
}

run_cmds node NODE24
run_cmds "$N22" NODE22

echo "##### own malformed-input probes (reviewer-written, not builder's) #####"
cat > /tmp/probe.mjs <<'PROBE'
const core = await import(process.cwd() + '/scripts/lib/inheritance-test-core.mjs');
const fx = await import(process.cwd() + '/scripts/lib/inheritance-test-fixtures.mjs');
const h = await import(process.cwd() + '/scripts/lib/inheritance-test-harness.mjs');
const { makeTestValues, makeTaskManifest, makePins } = fx;
const ins = core.instrumentSha256();
const failAll = { kind: 'fake', respond: () => ({ stop_reason: 'end_turn', artifact: 'x' }) };
const show = (name, fn) => { try { console.log(name + ': ' + fn()); } catch (e) { console.log(name + ': REFUSED ' + (e.code ?? e.name) + ' ' + String(e.message).slice(0, 140)); } };
const gatePass = (values, tasks) => core.scoreGate({ values, taskManifest: tasks, gateRecords: h.runGateWithFakeProvider({ values, taskManifest: tasks, fakeProvider: failAll, runTag: 'probe-gate' }), pins: makePins({ instrument: ins, taskManifest: tasks }), executedAt: '2027-01-02T12:00:00Z', attempt: 1, spendSoFarUsd: 0.5, instrument: ins, allowTestOnly: true });

show('P1 task in both sets under S-B', () => {
  const values = makeTestValues({ gate_set: 'S-B' });
  const tasks = makeTaskManifest({ gateSet: 'S-B' });
  tasks.scored_tasks.push(structuredClone(tasks.baseline_tasks[0]));
  tasks.scored_set_sha256 = core.sha256(core.canonicalJson(tasks.scored_tasks));
  const errs = core.validateTaskManifest(tasks, values).map((e) => e.code);
  return errs.includes('SET_NOT_DISJOINT') ? 'CAUGHT SET_NOT_DISJOINT' : 'NOT CAUGHT: ' + errs.join(',');
});

show('P2 scored task with no arm-A session (S-B)', () => {
  const values = makeTestValues({ gate_set: 'S-B', s4_arm_a_session: 'i' });
  const tasks = makeTaskManifest({ gateSet: 'S-B' });
  const gateReceipt = gatePass(values, tasks);
  const runRecords = h.runPilotWithFakeProvider({ values, taskManifest: tasks, gateReceipt, fakeProvider: failAll, runTag: 'probe-run' });
  runRecords.sessions = runRecords.sessions.filter((s) => !(s.arm === 'A' && s.task_id === 'TASK-1'));
  const r = core.scoreRun({ values, taskManifest: tasks, gateReceipt, runRecords, pins: makePins({ instrument: ins, taskManifest: tasks, gateReceipt }), executedAt: '2027-01-03T12:00:00Z', instrument: ins, allowTestOnly: true });
  return r.verdict + ' step ' + r.step + ' codes=' + r.reasons.map((x) => x.code).join(',');
});

show('P3 gate session refusal with passing artifact', () => {
  const values = makeTestValues({});
  const tasks = makeTaskManifest({ gateSet: 'S-B' });
  const rec = h.runGateWithFakeProvider({ values, taskManifest: tasks, fakeProvider: { kind: 'fake', respond: ({ task }) => ({ stop_reason: 'refusal', artifact: 'PASS_' + task.task_id + ' REG_' + task.task_id }) }, runTag: 'p3' });
  const r = core.scoreGate({ values, taskManifest: tasks, gateRecords: rec, pins: makePins({ instrument: ins, taskManifest: tasks }), executedAt: '2027-01-02T12:00:00Z', attempt: 1, spendSoFarUsd: 0.5, instrument: ins, allowTestOnly: true });
  return r.verdict + ' step ' + r.step + ' codes=' + r.reasons.map((x) => x.code).join(',') + ' gated=' + r.gated_count;
});

show('P4 duplicate key in gate-records JSON', () => core.parseStrictJson('{"schema":"a","test_only":true,"sessions":[],"schema":"b"}', 'probe'));

show('P5 arm budgets differ by one inference token', () => {
  const values = makeTestValues({ gate_set: 'S-B', s4_arm_a_session: 'i' });
  const b = { model: 'fake-model-v1', tools: ['read', 'edit'], context_budget: 8192, inference_budget: 2048 };
  const tasks = makeTaskManifest({ gateSet: 'S-B', budgetOverrides: { A: { ...b }, B: { ...b, inference_budget: 2049 }, C: { ...b } } });
  const gateReceipt = gatePass(values, tasks);
  const runRecords = h.runPilotWithFakeProvider({ values, taskManifest: tasks, gateReceipt, fakeProvider: failAll, runTag: 'p5' });
  const r = core.scoreRun({ values, taskManifest: tasks, gateReceipt, runRecords, pins: makePins({ instrument: ins, taskManifest: tasks, gateReceipt }), executedAt: '2027-01-03T12:00:00Z', instrument: ins, allowTestOnly: true });
  return r.verdict + ' step ' + r.step + ' codes=' + r.reasons.map((x) => x.code).join(',');
});

show('P6 still-contains line vs diff form on same artifact', () => {
  const pe = { byte_pattern: 'BUG_X', line: 'BUG_X', diff_target_lines: ['BUG_X', 'KEEP_X'] };
  const base = 'BUG_X\nKEEP_X\n';
  const art = 'BUG_X\n';
  const line = core.stillContainsError(art, base, pe, 'line');
  const diff = core.stillContainsError(art, base, pe, 'diff');
  return 'line=' + line + ' diff=' + diff + ' (forms differ on same bytes; form is fixed by values.still_contains_form)';
});

show('P7 null curator value refused', () => core.validateValues(makeTestValues({ gate_g_min: null })).map((e) => e.code + '@' + e.path).join(','));

show('P8 non-fake provider refused', () => h.runGateWithFakeProvider({ values: makeTestValues({}), taskManifest: makeTaskManifest({}), fakeProvider: { kind: 'live', respond: () => ({}) }, runTag: 'p8' }));

show('P9 TEST-ONLY on real path refused at run step 1', () => {
  const values = makeTestValues({ gate_set: 'S-B', s4_arm_a_session: 'i' });
  const tasks = makeTaskManifest({ gateSet: 'S-B' });
  const gateReceipt = gatePass(values, tasks);
  const runRecords = h.runPilotWithFakeProvider({ values, taskManifest: tasks, gateReceipt, fakeProvider: failAll, runTag: 'p9' });
  const r = core.scoreRun({ values, taskManifest: tasks, gateReceipt, runRecords, pins: makePins({ instrument: ins, taskManifest: tasks, gateReceipt }), executedAt: '2027-01-03T12:00:00Z', instrument: ins, allowTestOnly: false });
  return r.verdict + ' step ' + r.step + ' codes=' + r.reasons.map((x) => x.code).join(',');
});
PROBE
node /tmp/probe.mjs
echo "probe exit=$?"

echo "##### mutation test: swap S1 precedence in scorer, expect S1 test to FAIL, restore #####"
cp scripts/lib/inheritance-test-core.mjs /tmp/core-backup.mjs
node -e 'const fs=require("fs");const p="scripts/lib/inheritance-test-core.mjs";let s=fs.readFileSync(p,"utf8");const from="if (still_contains) return \"repeated\";";const to="if (new_failing_test_added) return \"new_error\";";if(!s.includes(from)){console.log("MUTATION TARGET NOT FOUND");process.exit(1)}fs.writeFileSync(p,s.replace(from,to));console.log("mutation applied: still_contains checked after new_failing_test_added")'
echo "--- S1 precedence test on MUTATED core (expect fail>0) ---"
node --test --test-name-pattern="S1" scripts/test-inheritance-test.mjs > /tmp/mut.txt 2>&1; echo "exit=$?"; grep -E "^# (tests|pass|fail)" /tmp/mut.txt
cp /tmp/core-backup.mjs scripts/lib/inheritance-test-core.mjs
echo "--- S1 precedence test on RESTORED core (expect fail=0) ---"
node --test --test-name-pattern="S1" scripts/test-inheritance-test.mjs > /tmp/rest.txt 2>&1; echo "exit=$?"; grep -E "^# (tests|pass|fail)" /tmp/rest.txt
echo "JOB DONE"
