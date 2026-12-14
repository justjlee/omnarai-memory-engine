#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
npm install --no-audit --no-fund >/tmp/npm.log 2>&1; echo "npm exit=$?"
echo "== TEST-PROTOCOL at fd431a3 =="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-protocol.mjs 2>&1 | grep -E "^ℹ (tests|pass|fail)" 
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-protocol.mjs 2>&1 | grep -E "^not ok" | head -5
echo "== LIVE CLAIMS FETCH =="
curl -s -H "x-omnarai-self: 1" https://engine.omnarai.org/claims.json -o ../claims-live.json; echo "curl exit=$?"
wc -c ../claims-live.json public/claims.json
shasum -a 256 ../claims-live.json public/claims.json
echo "== BLOCK INSPECTION =="
cat > /tmp/inspect.mjs <<'EOF'
import fs from 'node:fs';
import * as mem from './scripts/lib/mem-blob.mjs';
import { call } from './scripts/lib/invoke.mjs';
import { GROWN } from './scripts/lib/fixtures.mjs';
import { refutationText } from './api/_protocol.js';
process.env.INGEST_SECRET = 'test-curator-secret';
mem.__reset(); mem.__seed('memory/grown.json', GROWN);
const r = await call('/api/inheritance');
const block = r.body.do_not_rediscover.claims;
const live = JSON.parse(fs.readFileSync('../claims-live.json', 'utf8'));
const refuted = live.claims.filter(c => c.evidence_level === 'refuted');
const nonRefuted = live.claims.filter(c => c.evidence_level !== 'refuted');
console.log('block_claims=' + block.length + ' live_refuted=' + refuted.length + ' live_non_refuted=' + nonRefuted.length);
const refIds = new Set(refuted.map(c => c.claim_id));
const nonRefIds = new Set(nonRefuted.map(c => c.claim_id));
console.log('non_refuted_in_block=' + JSON.stringify(block.filter(c => nonRefIds.has(c.claim_id)).map(c => c.claim_id)));
console.log('refuted_missing_from_block=' + JSON.stringify(refuted.map(c => c.claim_id).filter(id => !block.some(c => c.claim_id === id))));
for (const c of block) {
  console.log('BLOCK', c.claim_id, 'wki_len=' + c.what_killed_it.length, 'clipped=' + c.what_killed_it.includes('\u2026'), 'full_record=' + c.full_record);
}
const expect = {
  'divergence-improves-reasoning': ['Nov 2026', 'retest'],
  'within-lab-divergence-is-robust': ['0 of 3 certify'],
  'holdform-identifies-persistence': ['primary falsifier fired'],
  'cross-model-divergence-is-prevalent': ['is refuted']
};
const byId = new Map(block.map(c => [c.claim_id, c]));
for (const [id, ws] of Object.entries(expect)) {
  const w = byId.get(id) ? byId.get(id).what_killed_it : '';
  console.log('CHECK', id, ws.map(x => x + '=' + w.includes(x)).join(' '));
}
console.log('== refutationText applied to each LIVE refuted claim ==');
for (const c of refuted) {
  const t = refutationText(c);
  const closed = (c.closed_reason || '').replace(/\s+/g, ' ').trim();
  const boiler = /decisive evidence is in evidence_note/i.test(closed);
  console.log('LIVE', c.claim_id, 'src=' + (boiler ? 'evidence_note' : 'closed_reason'), 'len=' + t.length, 'clipped=' + t.includes('\u2026'));
}
EOF
node --import ./scripts/lib/register-mem-blob.mjs /tmp/inspect.mjs
echo "== JOB DONE =="
