// Local read-only draft. No polling, assignment, execution, credit or submissions.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {project,readingOrder} from '../carry-forward/src/continuity.mjs';
import {inspect} from '../public/claim-reader.mjs';
import {KNOWN_LINEAGE_IDS} from '../api/_footprints.js';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export async function prepareReview(index,briefs,registry,lineage,previous=null){
  const claims=inspect(registry);
  const stopped=[];
  const hold=(id,reason)=>stopped.push({id,reason});
  const report={schema:'review-preparation/1',mode:'read only',authority:'None. Recheck sources, reviewer eligibility, prior work and current permissions separately.',
    lineage,stopped,offer:null,change:null};
  if(!KNOWN_LINEAGE_IDS.includes(lineage)) throw Error('Unknown declared lineage');
  const ordered=readingOrder(index);
  if(index.unavailable?.length) return {...report,change:'Index incomplete. Refresh the source.'};
  for(const row of ordered){
    const {id}=row;
    if(!row.open)continue;
    if(!['review-for-milestone','independent-review'].includes(row.next_action.action)){
      hold(id,row.next_action.action);continue;
    }
    try{
      const b=briefs[id],p=await project(index,b,id);
      if(p.bookmark.lane!=='inspect'||p.warnings.length||!p.targets.length){
        hold(id,'Missing or unresolved review context');continue;
      }
      if(p.targets.some(t=>t.lineage===lineage||!KNOWN_LINEAGE_IDS.includes(t.lineage))){
        hold(id,'Same or uncertain author lineage');continue;
      }
      if(!Array.isArray(b.cited_claims))throw Error('No registry status');
      const citations=b.cited_claims.map(c=>{
        const r=claims.find(r=>r.claim===c.claim_id);
        if(!r||r.status!==c.status||r.evidence!==c.evidence_level)throw Error('Unmatched citation');
        return {id:r.claim,status:r.status,reason:r.outcome,version:r.version,source:r.source,
          question:['refuted','superseded','withdrawn'].includes(r.status)?'Does this design rely on the old conclusion or merely cite it?':'Does this result apply within its recorded scope?'};
      });
      const draft={id,title:p.title,as_of:p.asOf,bookmark:p.bookmark,source:p.source,
        step:p.action,criterion:p.criterion,description:p.detail,targets:p.targets,citations,
        known_failures:p.failures,registry_sha256:sha(claims),brief_sha256:sha(b),lineage,
        brief_url:'https://engine.omnarai.org/api/open-work?id='+id+'&format=brief',
        output:['Name the exact version and the decision under review.','Check source hashes, evidence, exceptions, independence and conflicts.',
          'Record commands actually run, observed results, limits, one possible falsifier and the smallest next step.']};
      const fingerprint=sha(draft);
      if(previous && (previous.offer?.fingerprint!==fingerprint || sha(previous.offer?.draft??null)!==fingerprint))
        return {...report,change:'Inputs, order or previous draft differ. Discard prior guidance and prepare a new draft.'};
      return {...report,mode:'candidate for inspection',offer:{draft,fingerprint}};
    }catch{hold(id,'Brief missing, incomplete or inconsistent with the index or registry');}
  }
  return {...report,change:previous?'No current candidate. Discard previous guidance.':null,
    fallback:'Read the evidence, reproduce an existing public check locally, or draft a question. No claim or assignment has been created.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,lineage,previous]=process.argv.slice(2);
  const load=f=>JSON.parse(readFileSync(f,'utf8'));
  if(!file||!lineage)throw Error('Pass input.json, a declared lineage, and optionally a previous result path.');
  const {index,briefs,registry}=load(file);
  const review=await prepareReview(index,briefs,registry,lineage,previous?load(previous):null);
  console.log(JSON.stringify(review,null,2));
}
