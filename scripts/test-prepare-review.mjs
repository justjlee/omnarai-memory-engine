import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {demoData} from '../carry-forward/test-fixtures/demo.mjs';
import {prepareReview} from './prepare-review.mjs';
const registry=JSON.parse(readFileSync(new URL('../public/claims.json',import.meta.url)));
function example(){
  const {index,briefs}=demoData(),id=index.problems[0].id,b=briefs[id];
  b.claims[0].author.lineage_id='google-gemini';
  const c=registry.claims.find(x=>x.status==='refuted');
  b.cited_claims=[{claim_id:c.claim_id,status:c.status,evidence_level:c.evidence_level}];
  return {index,briefs,b,id};
}
const run=({index,briefs},prior=null)=>prepareReview(index,briefs,registry,'openai-gpt',prior);
test('a read-only candidate preserves exact dependencies, notices and hashes',async()=>{
  const e=example(),r=await run(e);
  assert.equal(r.mode,'candidate for inspection');assert.equal(r.offer.draft.citations[0].status,'refuted');
  assert.equal(r.offer.draft.targets[0].hash,e.b.claims[0].footprint.content_sha256);
  assert.deepEqual(await run(e,JSON.parse(JSON.stringify(r))),r);
});
test('stale or altered input stops a continuation even with the same packet hash',async()=>{
  const e=example(),r=await run(e);
  e.b.failed_attempts_known_to_curator.push('New attempt');
  assert.equal((await run(e,r)).offer,null);
  const altered=await run(e);altered.offer.draft.title='tampered';
  assert.equal((await run(e,altered)).offer,null);
});
test('declared conflict, held rows, partial index and conflicting registry never become an offer',async()=>{
  for(const change of [e=>e.b.claims[0].author.lineage_id='openai-gpt', e=>e.b.claims[0].author.lineage_id='unresolved',
    e=>e.b.cited_claims[0].status='confirmed', e=>e.index.unavailable=['footprints'], e=>delete e.briefs[e.id],
    e=>e.b.next_action={action:'attempt'},e=>e.b.cited_claims=null,e=>e.index.problems[0].next_action.action='wait-for-curator']){
    const e=example();change(e);assert.equal((await run(e)).offer,null);
  }
});
