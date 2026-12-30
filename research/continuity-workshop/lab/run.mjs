import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {prepare,digest,score,simulate,prior} from './coverage.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const print=x=>JSON.stringify(x,null,2)+'\n';
const [mode,a,b,c]=process.argv.slice(2);
if(mode==='demo'){
  const p=prepare('offline-demo',8);
  process.stdout.write(print({notice:'SIMULATED. No model calls. No research finding.',practice:prior(),score:score(p,digest(p),simulate(p))}));
}else if(mode==='pack'){
  const p=prepare(b,Number(c||8));mkdirSync(a);
  writeFileSync(join(a,'operator.json'),print(p),{flag:'wx'});
  mkdirSync(join(a,'jobs'));
  for(const job of p.queue)writeFileSync(join(a,'jobs',job.id+'.json'),print(job),{flag:'wx'});
  console.log('Plan digest (JSON.stringify of parsed object) '+digest(p));
}else if(mode==='score'){
  console.log(print(score(read(a),b,read(c))));
}else throw Error('Use demo | pack NEW_DIRECTORY SEED [N] | score OPERATOR_JSON PIN RESPONSES_JSON');
