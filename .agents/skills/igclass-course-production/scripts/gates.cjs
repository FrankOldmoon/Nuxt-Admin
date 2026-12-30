// Evidence is supplied by reviewers. Neither time spent nor a successful CLI run
// proves correctness. Match exact scope, source revision, and a real artefact.
const fs=require('node:fs')
const path=require('node:path')
const {digest}=require('./checkpoint.cjs')
const standards={
  source:['sourcePages','textFigures','markScheme','syllabus','skills','difficulty','interaction','scoring'],
  grading:['desktop','touch','correct','equivalent','wrong','partial','boundary','blank','privacy','feedback'],
  author:['sequence','independentEvidence','demonstrations','handover','posters','quizSelection'],
  student:['scroll','present','play','viewports','progress','noLeak','independentQuiz','transfer'],
  release:['humanTrial','reviewedRisks','signOff']
}
function evidence(dir){
  const index=new Map(), files=new Map()
  if(fs.existsSync(dir)){
    for(const filename of fs.readdirSync(dir).filter(f=>f.endsWith('.json'))){
      const records=JSON.parse(fs.readFileSync(path.join(dir,filename)))
      for(const r of records){
        const key=[r.kind,r.id,r.version].join('|')
        if(index.has(key))throw Error('Duplicate evidence '+key)
        index.set(key,r)
      }
    }
  }
  return function check(kind,id,version,ai=false){
    const r=index.get([kind,id,version].join('|'))
    if(!r)return 'Pending'
    if(['Blocked','Failed','Review'].includes(r.state))return r.state
    if(r.state!=='Passed'||!r.reviewer?.trim()||!r.artifact || !r.sha256 || !r.checks)return 'Review'
    const file=path.resolve(r.artifact)
    if(!file.startsWith(process.cwd()+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())return 'Review'
    if(!files.has(file))files.set(file,digest(fs.readFileSync(file)))
    if(files.get(file)!==r.sha256)return 'Review'
    const required=[...standards[kind]]
    if(ai && kind==='grading')required.push('modelPair','modelVersion','latency','retry')
    for(const field of required){
      if(r.checks[field]==='Passed')continue
      if(['partial','boundary','equivalent'].includes(field) && r.checks[field]==='Not applicable' && r.reason?.[field]?.trim())continue
      return 'Review'
    }
    return 'Passed'
  }
}
function gate(title,statuses,note){
  const priority=['Failed','Blocked','Review','Pending']
  const counts={}
  for(const s of statuses)counts[s]=(counts[s]||0)+1
  const state=priority.find(s=>counts[s]) || (statuses.length && counts.Passed===statuses.length?'Passed':'Pending')
  return {title,state,counts,note:note+'（'+(counts.Passed||0)+'/'+statuses.length+'）'}
}
module.exports={gate,evidence,standards}
