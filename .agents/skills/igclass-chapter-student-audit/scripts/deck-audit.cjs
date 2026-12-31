const { quizError } = require('../../igclass-course-production/scripts/quiz.cjs')
// Run from repository root. Read-only guest walk. Does not start or submit a quiz.
const {chromium}=require('@playwright/test')
const fs=require('node:fs'),assert=require('node:assert/strict')
const {stripTypeScriptTypes}=require('node:module')
const [doc,id,width='1440']=process.argv.slice(2)
const base=process.env.BASE_URL||'http://127.0.0.1:3000'
const lib='modules/igclass/'
const ts=(f,expr,params={})=>new Function(...Object.keys(params),stripTypeScriptTypes(fs.readFileSync(lib+f+'.ts','utf8').replace(/^import .*$/gm,'')).replaceAll('export function','function')+';return '+expr)(...Object.values(params))
const cues=ts('components/tutorial/lessonSpeech','lessonCues')
const {buildLearningGoals,computeGoalProgress}=ts('utils/learningGoals','({buildLearningGoals,computeGoalProgress})',{evidenceKey:id=>'lesson:v2:'+id})
const bugs=[]
function check(ok,msg){if(!ok){bugs.push(msg); console.log('BUG',msg)}}
async function audit(){
 const {section:s}=await (await fetch(base+'/api/doc/doc/'+doc+'/'+id)).json()
 const m=s.meta,plan=m.lesson,blocks=s.content.content
 const pages=[{attrs:{title:'Learning goals',id:0},content:[null,{type:'goals'}]},...blocks]
 const end=blocks.at(-1).content
 assert.equal(blocks.flatMap(b=>b.content).filter(n=>n.type==='igcseQuiz').length,1)
 assert.equal(end.length,2)
 assert.equal(end[0].attrs.level,3)
 assert.equal(end[0].content.map(t=>t.text).join(''),'Quiz')
 assert.equal(end[1].type,'igcseQuiz')
 assert.equal(end[1].attrs.title,'Quiz')
 const issue = quizError(end[1].attrs.questions.map(q=>q.code))
 if (issue) check(false,issue)
 const goals=buildLearningGoals(s.content,s.title,m)
 const direct=[],quiz=[],focuses=[]
 const ids=new Set(pages.map(p=>p.attrs.id))
 check(ids.size===pages.length,'Duplicate block IDs')
 check(Object.keys(plan.pages).every(k=>ids.has(+k)),'Stale plan')
 for(const [i,b] of pages.entries()){
  const [h,n]=b.content, a=n.attrs||{},page=plan.pages[b.attrs.id]
  check(i===0||b.type==='igcseBlock'&&h.type==='heading'&&b.content.filter(x=>x.type==='heading').length===1,'structure '+(i+1))
  if(n.type==='igcseQuestion')direct.push(a.code)
  if(n.type==='igcseQuiz')quiz.push(...a.questions.map(x=>x.code))
  if(n.type==='image'){
    check(a.src.endsWith('.svg')&&a.alt&&a.title&&page.cues.every(c=>c.style),'poster '+i)
    const xml=fs.readFileSync(lib+'public/'+a.src.split('/igclass-assets/')[1],'utf8')
    check(!/<image|<script|foreignObject|data:|href="https?:/i.test(xml),'SVG '+i)
  }
  const lines=cues(b.attrs.title,n,page?.cues)
  check((page?.cues?.length||a.steps?.length)&&lines.every(c=>c.speech?.trim()&&c.focus),'missing narration '+(i+1))
  focuses.push(lines)
 }
 const codes=direct.concat(quiz)
 assert.deepEqual([...new Set(codes)].sort(),Object.keys(m.quizGoalMap).sort())
 check(codes.length===new Set(codes).size,'duplicate codes')
 check(Object.values(m.quizGoalMap).every(v=>v.length&&v.every(i=>goals[i-1])),'invalid goal IDs')
 console.log(s.title,pages.length,'pages',focuses.flat().length,'cues',direct.length,'direct',quiz.length,'quiz')
 console.log('Goal learn/lab/questions:',goals.map(g=>[g.blockKeys.length,g.interactiveKeys.length,g.codes.length].join('/')).join(' '))
 for(const g of goals){
  check(g.blockKeys.length>0,'no lesson for goal '+g.index)
  if(g.codes.length<2)console.log('NOTE insufficient evidence for mastery',g.index)
  const seen=Object.fromEntries(g.blockKeys.map(k=>[k,true]))
  const answers=Object.fromEntries(g.codes.map(k=>[k,{status:'done'}]))
  check(computeGoalProgress(g,seen,answers).stars===(g.codes.length>=2?3:g.codes.length?2:1),'mastery '+g.index)
 }
 if(process.argv.includes('--static'))return
 const browser=await chromium.launch({args:['--disable-dev-shm-usage']})
 try{
 const p=await browser.newPage({viewport:{width:+width,height:+width<500?844:900}})
 p.setDefaultTimeout(10000)
 p.on('pageerror',e=>check(false,e.message))
 await p.goto(base+'/doc/'+doc+'/'+id,{timeout:90000,waitUntil:'domcontentloaded'})
 const entry=p.locator('article .deck-entry')
 await entry.getByRole('button',{name:'Present',exact:true}).waitFor({timeout:60000})
 await p.locator("article button[aria-label]").first().waitFor({state:"attached"})
 await p.waitForFunction(()=>!!document.getElementById("__nuxt")?.__vue_app__,null,{timeout:60000})
 await p.locator('article button[aria-label="Switch reading mode"]:enabled').first().waitFor({timeout:60000})
 await entry.getByRole('button',{name:'Present',exact:true}).click()
 const d=p.locator('dialog.lesson-deck[open]'),j=d.getByLabel('Jump to page'),stage=d.locator('.lesson-stage')
 await j.waitFor()
 assert.equal(await j.locator('option').count(),pages.length)
 for(const [i,b] of pages.entries()){
  await j.selectOption(String(i))
  const node=b.content[1]
  if(node.type==='igcseQuestion')await stage.locator('.igclass-question').first().waitFor({timeout:6000}).catch(()=>{})
  if(node.attrs?.kind==='power-compare'){
    await stage.locator('select').first().selectOption('0')
    assert.equal(await stage.locator('.powers tbody tr:nth-child(3) strong').first().innerText(),'0')
    await stage.locator('.gx-btn').first().click()
    assert.equal(await stage.locator('.powers thead th').nth(1).innerText(),'a')
  }
  if(node.type==='image'){
    await stage.locator('.sheet img').evaluate(n=>n.decode())
    await stage.locator('.sheet').click()
    await d.locator('dialog[open] .dismiss').click()
    check(await j.inputValue()===String(i),'zoom jumped '+(i+1))
  }
  if(node.type==='igclassSlide')await d.getByLabel('Step '+node.attrs.steps.length,{exact:true}).click()
  await p.waitForTimeout(100)
  const report=await stage.evaluate((s,lines)=>{
    const missing=lines.filter(c=>!s.querySelector(c.focus)?.getBoundingClientRect().width)
    return {vertical:s.scrollHeight-s.clientHeight,missing:missing.map(c=>c.focus),over:s.scrollWidth-s.clientWidth,err:s.querySelectorAll('.katex-error').length,unknown:s.innerText.includes('Unknown widget')}
  },focuses[i])
  check((node.type!=="igclassSlide" || +width<1024 || report.vertical<=2) && !report.missing.length&&report.over<=2&&!report.err&&!report.unknown,'page '+(i+1)+' '+JSON.stringify(report))
 }
 if (+width>=800) for(const scheme of ['plum','forest','ocean']){
  await d.getByLabel('Presentation colours').selectOption(scheme,{force:true})
  await p.waitForFunction(v=>document.documentElement.dataset.lessonTheme===v,scheme)
 }
 await d.getByLabel('Close presentation').click()
 const toggleBtn=()=>p.locator('article button[aria-label="Switch reading mode"]').first()
 if(await toggleBtn().isEnabled().catch(()=>false) && await toggleBtn().isVisible().catch(()=>false)){
   // Click via DOM (the button detaches while switching modes, so a normal click hangs);
   // hydration/close animation may swallow the first click, so retry until blocks render.
   let count=0
   for(let attempt=0;attempt<3&&count===0;attempt++){
     if(attempt)await p.waitForTimeout(700)
     await toggleBtn().evaluate(el=>el.click()).catch(()=>{})
     await p.waitForFunction(()=>document.querySelectorAll('article .igclass-block-embed').length>0,null,{timeout:3000}).catch(()=>{})
     count=await p.locator('article .igclass-block-embed').count()
   }
   if(count>0)check(count===blocks.length,'scroll blocks '+count)
   else check(false,'scroll view did not open')
   check(await p.locator('article .katex-error').count()===0,'scroll math')
 }else console.log('NOTE Scroll unavailable for this viewport/account')
 }finally{await browser.close()}
}
audit().then(()=>{console.log('Findings',bugs.length);if(bugs.length)process.exitCode=1}).catch(e=>{console.error(e);process.exitCode=1})
