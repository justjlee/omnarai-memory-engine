// A transferable, deterministic two-by-two check. No user-supplied code.
// Every case has two boolean conditions independently labelled by the source owner.
export function scoreBoundary(set,answers){
  const fail=()=>{throw new Error('Expected a complete two-condition case set and exactly one boolean per case.')}
  const map=x=>x!==null && typeof x==='object' && !Array.isArray(x)
  const okId=x=>typeof x==='string' && /^[a-z][a-z0-9-]{0,63}$/.test(x) && !['constructor','prototype'].includes(x)
  if(!map(set)||set.schema!=='boundary-cases/1'||!okId(set.id)||!Array.isArray(set.cases)||set.cases.length>5000||
     !map(answers)||Object.keys(answers).length!==set.cases.length) fail()
  const ids=new Set(), cells=new Set()
  let missed=0,tooBroad=0,eligible=0
  const results=set.cases.map(c=>{
    if(!map(c)||!okId(c.id)||ids.has(c.id)||typeof c.a!=='boolean'||typeof c.b!=='boolean'||
      !Object.hasOwn(answers,c.id)||typeof answers[c.id]!=='boolean') fail()
    ids.add(c.id); cells.add(Number(c.a)*2+Number(c.b))
    const expected=c.a&&c.b, actual=answers[c.id]
    if(expected) eligible++
    if(expected&&!actual) missed++
    if(!expected&&actual) tooBroad++
    return {id:c.id,expected,actual,error:actual===expected?null:expected?'missed':'overapplied'}
  })
  if(cells.size!==4) fail()
  return {schema:'boundary-report/1',set:set.id,missed,eligible,tooBroad,ineligible:results.length-eligible,results}
}
