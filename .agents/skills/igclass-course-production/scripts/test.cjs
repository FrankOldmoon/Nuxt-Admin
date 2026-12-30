const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {quizError}=require('./quiz.cjs')
const {gate,evidence,standards}=require('./gates.cjs')
const {probe,digest,save}=require('./checkpoint.cjs')
const {buildTasks}=require('./produce.cjs')
function scratch(t){
  const dir=fs.mkdtempSync(process.cwd()+'/.course-test-')
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return dir
}
test('exactly ten distinct nonempty codes',()=>{
  const codes=Array.from({length:10},(_,i)=>'q'+i)
  assert.equal(quizError(codes),null)
  for(const a of [[],codes.slice(1),[...codes,'q10'],Array(10).fill('q'),[...codes.slice(1),' ']])assert(quizError(a))
})
test('resume only unchanged successful work, verify logs and recover after interrupt',t=>{
  const dir=scratch(t)
  const run=(v)=>probe(dir,'step',v,['-e','console.log("ok")'])
  run(1)
  assert(run(1).cached)
  fs.writeFileSync(dir+'/step.log','changed')
  assert(!run(1).cached)
  assert(!run(2).cached)
  save(dir+'/step.json',{state:'Running',fingerprint:digest(2)})
  assert(!run(2).cached)
  assert.equal(probe(dir,'bad',1,['-e','process.exit(1)']).state,'Failed')
  const slow=probe(dir,'slow',1,['-e','setTimeout(()=>{},5000)'],{timeout:60})
  assert.equal(slow.attempt,2)
  assert.equal(slow.state,'Blocked')
})
test('manual evidence requires current version, full checklist, material and AI checks',t=>{
  const dir=scratch(t)
  const r={kind:'grading',id:'x',version:'v',state:'Passed',reviewer:'test',artifact:dir+'/proof.txt',
    checks:Object.fromEntries(standards.grading.map(k=>[k,'Passed']))}
  save(r.artifact,'expected 2, observed 2')
  r.sha256=digest(fs.readFileSync(r.artifact))
  save(dir+'/results.json',[r])
  const check=evidence(dir)
  assert.equal(check('grading','x','v'),'Passed')
  assert.equal(check('grading','x','v',true),'Review')
  assert.equal(check('grading','x','changed'),'Pending')
  save(r.artifact,'changed')
  assert.equal(evidence(dir)('grading','x','v'),'Review')
  assert.equal(gate('release',[],'').state,'Pending')
  assert.equal(gate('release',['Passed','Failed'],'').state,'Failed')
})
test('AI queue prioritises changed marks and untested items',()=>{
  const parts=new Map([{historicalPair:true},{},{changedMarks:true,historicalPair:true}].map((p,i)=>[i,{...p,code:i,mode:'ai'}]))
  assert.deepEqual(buildTasks({},{parts,papers:[],issues:[]}).queue.map(p=>p.code),[2,1,0])
})
test('lesson blocks reject overlap, detect premature practice and preserve ten valid items',()=>{
  const {inspect}=require('./lesson.cjs')
  const codes=Array.from({length:10},(_,i)=>'q'+i)
  const quiz={type:'igcseQuiz',attrs:{title:'Quiz',questions:codes.map(code=>({code}))}}
  const heading=(level,text)=>({type:'heading',attrs:{level},content:[{text}]})
  const direct={type:'igcseQuestion',attrs:{code:'a'}}
  const blocks=new Map([[direct],[{type:'igclassSlide'}],[heading(2,'Summary')],[heading(3,'Quiz'),quiz]]
    .map((content,id)=>[id,{id,content:{content}}]))
  const bank=new Map([...codes,'a'].map(c=>[c,{}]))
  const section={doc_id:44,content:{content:[...blocks.keys()].map(id=>({attrs:{id}}))},
    meta:{learningGoals:['a'],lesson:{unit:'X',pages:{1:{goals:[1]}}},
      quizGoalMap:Object.fromEntries([...bank.keys()].map(k=>[k,[1]]))}}
  const check=()=>inspect({unit:'X',doc:44,skills:[['a','identify']]},section,blocks,bank)
  assert.deepEqual(check().failures,[])
  assert(check().review.some(s=>s.includes('早于')))
  direct.attrs.code=codes[0]
  assert(check().failures.some(s=>s.includes('重叠')))
  quiz.attrs.questions.pop()
  assert(check().failures.some(s=>s.includes('found 9')))
})
