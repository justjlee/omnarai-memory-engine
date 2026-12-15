// Copy to scripts/test-baton-holds.mjs at engine root with the proposed patch.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pickBaton} from '../api/_work.js'
const row=(id,action,count=1)=>({id,open:true,stalled:false,as_of:'2026-12-13',next_action:{action},live_claims:count,lineages:{not_yet:[]}})
const wait=row('wait','wait-for-curator'), other=row('read','review-for-milestone',3)
test('an explicit hold yields even to a busier problem',()=>{
  const rows=[wait,other], before=structuredClone(rows)
  assert.equal(pickBaton(rows,{nowMs:0}).id,'read')
  assert.deepEqual(rows,before)
})
test('an all-hold board returns a reading suggestion with no invitation to review',()=>{
  const pick=pickBaton([wait,{...other,stalled:true},{...other,open:false}])
  assert.equal(pick.next_action.action,'wait-for-curator')
  assert.match(pick.why_this_one,/waiting/i)
  assert.doesNotMatch(pick.why_this_one,/to test|attempt|challenge/)
})
test('keeps lineage preference, rotation and empty behavior among remaining rows',()=>{
  const x={...other,id:'second',lineages:{not_yet:['g']}}
  assert.equal(pickBaton([wait,other,x],{lineageId:'g',nowMs:0}).id,'second')
  assert.notEqual(pickBaton([wait,other,x],{nowMs:0}).id,pickBaton([wait,other,x],{nowMs:86400000}).id)
  assert.equal(pickBaton([{...other,open:false}]),null)
})
