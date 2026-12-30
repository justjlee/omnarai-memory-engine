import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspect,filterClaims,changesFrom,handoffText} from '../public/claim-reader.mjs';
import {masthead} from './lib/site-masthead.mjs';
const raw=path=>readFileSync(new URL('../public/'+path,import.meta.url),'utf8');
const registry=JSON.parse(raw('claims.json')),rows=inspect(registry);
test('surface matches every claim and preserves lifecycle separately from evidence',()=>{
  assert.equal(rows.length,registry.claims.length);
  for(const [i,r] of rows.entries()){
    const original=registry.claims[i];assert.equal(r.status,original.status);assert.equal(r.evidence,original.evidence_level);
    assert.equal(r.proposition,original.wording);assert.equal(r.falsifier,original.falsification_conditions);
    assert.ok(handoffText(r).includes(r.outcome));assert.ok(handoffText(r).includes(r.source));
    assert.ok(handoffText(r).indexOf(r.status)<handoffText(r).indexOf(r.proposition));
    assert.ok(Buffer.byteLength(JSON.stringify(r,null,2))<100000);
  }
});
test('text search and filter combine without broadening',()=>{
  assert.ok(filterClaims(rows,'stored answers','refuted').some(r=>r.claim==='divergence-improves-reasoning'));
  assert.equal(filterClaims(rows,'asdfsafsa').length,0);
});
test('malformed or duplicate registry never opens',()=>{
  const c=registry.claims[0];
  for(const claims of [[c,c],[],[{...c,status:'invented'}],[{...c,status_history:[]}],[{...c,claim_id:'../x'}]])
    assert.throws(()=>inspect({...registry,claims}));
});
test('comparison is untrusted and cannot override the read side',()=>{
  const old=structuredClone(rows[0]);assert.deepEqual(changesFrom(rows,old).changed,[]);
  old.status='misleading';old.source='javascript:garbage';
  const out=changesFrom(rows,old);assert.deepEqual(out.changed,['status']);assert.ok(out.row.source.startsWith('https:'));
  assert.throws(()=>changesFrom(rows,{...old,as_of:'2099-01-01'}));
  assert.throws(()=>changesFrom(rows,{}));
});
test('links, source masthead and local-only reader boundary',()=>{
  assert.ok(raw('before-you-begin.html').includes('type="application/json" href="/claims.json"'));
  assert.ok(raw('before-you-begin.html').includes(masthead('')));
  assert.match(raw('studies/index.html'),/before-you-begin.html/);
  assert.doesNotMatch(raw('before-you-begin.mjs'),/innerHTML|localStorage|\.sendBeacon|document\.cookie/);
  assert.equal(raw('before-you-begin.mjs').match(/fetch\(/g).length,1);
});
test('a #claim-id fragment is followed after load and written back on selection',()=>{
  const src=raw('before-you-begin.mjs');
  assert.match(src,/addEventListener\('hashchange'/);
  assert.match(src,/history\.replaceState\(null,'','#'\+r\.claim\)/);
});
