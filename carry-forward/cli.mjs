import {readFileSync,statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {project,compare,readingNote,readBookmark} from './src/continuity.mjs'
import {scoreBoundary} from './src/boundary.mjs'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const read=(file,max=5000000)=>{
  const st=statSync(file)
  if(!st.isFile()||st.size>max) throw Error('Input must be a bounded regular file')
  return readFileSync(file)
}
try{
  const [command,...args]=process.argv.slice(2)
  let out
  if(command==='check'&&args.length===2){
    const [set,answers]=args.map(f=>read(f,1000000))
    const result=scoreBoundary(JSON.parse(set),JSON.parse(answers))
    out={...result,cases_sha256:hash(set),answers_sha256:hash(answers),scorer_sha256:hash(readFileSync(new URL('./src/boundary.mjs',import.meta.url)))}
    if(result.missed||result.tooBroad) process.exitCode=1
  }else if(command==='diff'&&args.length===2){
    const [before,after]=args.map(f=>readBookmark(read(f,65536).toString()))
    out={changes:compare(before,after),basis:'Two untrusted saved files. Check against the public source.'}
    if(out.changes.length) process.exitCode=1
  }else if(['pin','note'].includes(command)&&args.length===3){
    const [id,list,brief]=args, v=await project(JSON.parse(read(list)),JSON.parse(read(brief)),id)
    out=command==='pin'?v.bookmark:readingNote(v)
    if(command==='pin')readBookmark(JSON.stringify(out,null,2)+'\n')
  }else throw Error('node cli.mjs check cases.json answers.json | diff prior.json now.json | pin|note OMN-WORK-… index.json brief.json')
  console.log(typeof out==='string'?out:JSON.stringify(out,null,2))
}catch(error){console.error(error instanceof SyntaxError?'Malformed JSON':error.message);process.exitCode=2}
