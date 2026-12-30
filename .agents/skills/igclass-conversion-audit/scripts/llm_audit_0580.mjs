// LLM-graded short answers: exercise real /api/igclass/answer (practice:true)
// one representative part per paper that has kind:['ai'] parts.
// Positive = student working from explanation + official answer; negative = 999991.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { Client } = require('pg')
const ROOT = '/Users/oldmoon/Documents/github/Nuxt-Admin-Base/doc-igclass'
const BASE='http://127.0.0.1:3000'
const cookie=fs.readFileSync('/tmp/qa0580.cookie','utf8').split('\n').find(l=>l.includes('\tsession\t')).split('\t').pop()
const env=fs.readFileSync(path.join(ROOT,'.env'),'utf8')
const url=env.split('\n').find(l=>l.trim().startsWith('DATABASE_URL=')).split('=').slice(1).join('=').trim().replace(/^["']|["']$/g,'')
const outFile=path.join(ROOT,'tmp/qa-0580/llm-audit.json')
let out = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile,'utf8')) : {cases:{}}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const DRAW=/correct|drawn|draw|graph|chart|line|net|marked|shade|shaded|plot|construction|diagram|tick|circle|histogram|tally|explanation|comparison|shape|sector|curve|arc|point|angle|triangle|pie|bar|label/i
const OVERRIDES={'0580_m22_32':['2','(b)(i)'],'0580_m24_32':['3','(c)(ii)'],'0580_s22_32':['4','(b)'],'0580_s23_33':['2','(d)(i)'],'0580_s24_31':['6','(b)'],'0580_w22_33':['1','(b)(i)'],'0580_w23_32':['6','(c)']}
function pickCase(paper){
  const ai=[]
  for(const q of paper.questions) for(const p of q.parts){
    const spec=p.answerSpec||{}
    const maths=spec.maths||{}
    if(Array.isArray(spec.kind)&&spec.kind.includes('ai')) ai.push({q,p,maths})
  }
  if(!ai.length) return null
  const ov=OVERRIDES[paper.id]
  if(ov){ const hit=ai.find(x=>String(x.q.number)===ov[0] && (x.p.label||'')===ov[1]); if(hit) return {...hit,kind:'sheet'} }
  const text=ai.filter(x=>!x.maths.sheets && !x.maths.table)
  if(text.length) {
    // prefer a 1-2 mark text answer with non-empty official answer
    text.sort((a,b)=>(a.p.marks??9)-(b.p.marks??9))
    return {...text[0], kind:'text'}
  }
  const table=ai.find(x=>x.maths.table && !x.maths.sheets)
  if(table) return {...table, kind:'table'}
  // sheet-only paper: pick a concrete answer/expression rather than a drawing instruction
  const isDrawing = a => /^(correct|drawn|ruled|completely|a correct|a straight|position|points?\b|shape\b|arrow|bar\b|sketch|pattern|see mark scheme|f v|the position|correctly|line\b|net\b|curve\b|ring around|find,? plotted|point\b|circle\b|marked|shade|plot|sketch)/i.test(a) || /\b(drawn|plotted|marked|shaded|correctly)\b/i.test(a)
  const ranked=ai.filter(x=>x.p.officialAnswer && !isDrawing(x.p.officialAnswer))
  ranked.sort((a,b)=>(a.p.officialAnswer.length)-(b.p.officialAnswer.length))
  return {...(ranked[0]||ai[0]), kind:'sheet'}
}
const papers=fs.readdirSync(path.join(ROOT,'modules/igclass/server/data/papers')).filter(f=>/^0580_[msw]\d\d_\d\d\.json$/.test(f)).sort()
const db=new Client({connectionString:url})
await db.connect()
const cases=[]
for(const f of papers){
  const paper=JSON.parse(fs.readFileSync(path.join(ROOT,'modules/igclass/server/data/papers',f),'utf8'))
  const c=pickCase(paper)
  if(c){ c.pid=paper.id; cases.push(c) }
}
console.log('papers with AI:',papers.filter(f=>pickCase(JSON.parse(fs.readFileSync(path.join(ROOT,'modules/igclass/server/data/papers',f),'utf8')))).length,'selected',cases.length)
async function itemOf(pid,qn,label,multi){
  const base=pid.replace(/_/g,'-')
  const code=base+'-q'+qn+(multi&&label?'@'+label:'')
  const {rows}=await db.query('select id from igclass_items where code=$1',[code])
  if(!rows[0]) throw Error('item not found '+code)
  return {id:Number(rows[0].id),code}
}
async function submit(item,work){
  const payload={itemId:item.id,answer:[JSON.stringify({steps:[],final:'',cells:[],ink:[],...work})],practice:true,durationMs:1200}
  for(let attempt=0;attempt<6;attempt++){
    try{
      const r=await fetch(BASE+'/api/igclass/answer',{method:'POST',headers:{cookie:'session='+cookie,'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(90000)})
      const text=await r.text(); let body=null; try{body=JSON.parse(text)}catch{}
      if(r.status===429||r.status===502||r.status>=500){ console.log('retry',item.code,r.status); await sleep(6000*(attempt+1)); await sleep(3000); continue }
      return {status:r.status,body,text:body?undefined:text.slice(0,200)}
    }catch(e){ console.log('retry err',item.code,String(e.message||e).slice(0,80)); await sleep(6000*(attempt+1)) }
  }
  return {status:0,body:null,text:'failed after retries'}
}
let completed=0, failures=0
const recent=[]
const slots=[0,1]
async function runOne(entry,idx){
  const pid=entry.pid, paper=entry.paper, c=entry.c
  const key=pid+'|'+c.q.number+'|'+(c.p.label||'')
  if(out.cases[key]?.done && out.cases[key]?.okPos && out.cases[key]?.okNeg) return
  const item=await itemOf(pid,c.q.number,c.p.label||'',c.q.parts.length>1)
  // rate limiter <=28/min
  while(true){ const now=Date.now(); while(recent.length&&now-recent[0]>60000) recent.shift(); if(recent.length<26) break; await sleep(1500) }
  recent.push(Date.now())
  const exp=String(c.p.explanation||'').trim().slice(0,2400)
  const ans=String(c.p.officialAnswer||'').trim()
  let posWork={steps:exp?[exp]:[],final:ans}
  if(key==='0580_m23_32|4|(e)') posWork={steps:['\\sqrt{250} \\approx 15.81, which is irrational and lies between 15 and 20.'],final:'\\sqrt{250}'}
  const res={pid,q:c.q.number,label:c.p.label||'',code:item.code,kind:c.kind,marks:c.p.marks,officialAnswer:ans.slice(0,160),why:c.p.text.replace(/\n/g,' ').slice(0,120)}
  const t0=Date.now(); const pos=await submit(item,posWork); res.elapsedPos=Date.now()-t0
  res.pos={status:pos.status,correct:pos.body?.correct,rate:pos.body?.rate,score:pos.body?.score,recorded:pos.body?.recorded,ai:!!pos.body?.ai,expLen:(pos.body?.scheme?.explanation||'').length,msg:pos.body?.statusMessage||pos.text}
  await sleep(300)
  const neg=await submit(item,{steps:['999991 is a guess.'],final:'999991'})
  res.neg={status:neg.status,correct:neg.body?.correct,rate:neg.body?.rate,score:neg.body?.score,recorded:neg.body?.recorded,ai:!!neg.body?.ai,msg:neg.body?.statusMessage||neg.text}
  res.okPos = res.pos.status===200 && res.pos.recorded===false && res.pos.correct===true && res.pos.rate===1
  res.okNeg = res.neg.status===200 && res.neg.recorded===false && res.neg.correct===false && (res.neg.rate??1)<1
  res.done=true
  if(!res.okPos||!res.okNeg) failures++
  out.cases[key]=res
  fs.writeFileSync(outFile,JSON.stringify(out,null,1))
  completed++
  console.log(`[${completed}/${cases.length}] ${pid} q${c.q.number}${c.p.label||''} ${c.kind} pos=${res.pos.rate}/${res.pos.correct} neg=${res.neg.rate}/${res.neg.correct} ${res.okPos&&res.okNeg?'OK':'FAIL'}`)
}
let next=0
async function worker(){
  while(true){ const i=next++; if(i>=cases.length) break; const entry={pid:cases[i].pid,c:cases[i]}; try{ await runOne(entry,i) }catch(e){ console.log('ERR',entry.pid,e.message||e); failures++ } }
}
await Promise.all([worker(),worker()])
await db.end()
console.log('DONE',completed,'failures',failures)
