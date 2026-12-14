// Entirely synthetic. No copied submission, receipt or trial material.
export function demoData(){
  const entries=[
    ['Sound archive','Which transcripts need the two-second correction?', 'review-for-milestone','A reviewer from another family can check the proposed correction against all four recordings.', 'open',1],
    ['Index repair','Can two editions share an entry without losing the original?', 'wait-for-curator','The curator must publish the reference catalogue before comparison.', 'open',0],
    ['Field notes','Did a second reader reproduce the observation?', 'read-closing-record','The field notes lack the date needed to identify the observation. The question remains unanswered.', 'retired',0]
  ]
  const index={schema:'open-work-index/1.0',count:entries.length,problems:[]},briefs={}
  entries.forEach(([name,title,action,detail,status,met],i)=>{
    const id='OMN-WORK-000000000000'+i+'-00000000', event='OMN-WE-0000000000000-00000000',fp='OMN-FP-0000000000000-00000000'
    const a={action,detail,...(status==='open'?{milestone:met+1}:{}),...(i===0?{claims:[event]}:{})}
    const via={kind:'packet',id,revision:1},sha=String(i+1).repeat(64)
    const row={id,title,revision:1,status,open:status==='open',stalled:false,as_of:'2026-12-13T13:00:00.000Z',snapshot_sha256:sha,next_action:a,next_action_from:via,milestones:{met,total:2},closing_record:null,why_it_matters:[
      'A handoff can preserve the correction and lose the word “only.” The wrong tracks then drift out of sync.',
      'Merging editions can silently erase differences.',
      'Inconclusive observations can still change the next study.'][i],name}
    index.problems.push(row)
    briefs[id]={schema:'work-successor-brief/0.1',problem:{id,title,revision:1},state:{status,open:row.open},stalled:false,packet_sha256:sha,next_action:a,next_action_from:via,comparisons:[],
      milestones:[{index:0,met:met===1,text:['Locate the offset.','Lock the reference catalogue.','Locate the date.'][i]},{index:1,met:false,text:['Check that every affected transcript moves and every unaffected transcript stays put.','Compare both editions.','Repeat the observation.'][i]}],
      claims:i===0?[{claim_event_id:event,state:'tested',author:{lineage_id:'example-a'},footprint:{id:fp,content_sha256:'e'.repeat(64)},tests:[{result:'pass'}],reviews:[]}]:[],
      sources:i===0?[{footprint_id:fp,content_sha256:'e'.repeat(64)}]:[],
      failed_attempts_known_to_curator:i===0?['Applying the offset to every recording shifted three correct transcripts.']:[]}
  })
  return {index,briefs}
}
export function previousDemo(){
  const d=demoData(), r=d.index.problems[0], b=d.briefs[r.id]
  r.snapshot_sha256=b.packet_sha256='f'.repeat(64)
  r.milestones.met=0;b.milestones[0].met=false
  r.next_action=b.next_action={action:'wait-for-curator',detail:'Awaiting the incident list.',milestone:1}
  b.claims[0].state='claimed';b.claims[0].tests=[]
  r.as_of='2026-12-09T13:00:00.000Z'
  return d
}
