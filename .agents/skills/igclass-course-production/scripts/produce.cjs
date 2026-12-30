#!/usr/bin/env node
// Snapshot is read-only. Outputs and resumable checks live outside the data sources.
const fs=require('node:fs')
const path=require('node:path')
const {snapshot}=require('./snapshot.cjs')
const {read,bankAudit}=require('./bank.cjs')
const {inspect}=require('./lesson.cjs')
const {probe,save,digest}=require('./checkpoint.cjs')
const {gate,evidence}=require('./gates.cjs')
const {size}=require('./quiz.cjs')
const skill=path.resolve(__dirname,'..')
const root=path.resolve(skill,'../../..')
const relative=file=>path.relative(root,file)
const fileHash=f=>fs.existsSync(f)?digest(fs.readFileSync(f)):null
const countBy=(items,key)=>items.reduce((c,p)=>{c[p[key]]=(c[p[key]]||0)+1;return c},{})
function buildTasks(cfg,bank){
  const parts=[...bank.parts.values()]
  const ai=parts.filter(p=>p.mode==='ai')
  const rank=p=>p.changedMarks?0:!p.historicalPair?1:2
  const queue=ai.sort((a,b)=>rank(a)-rank(b)).map(p=>({...p,priority:rank(p),state:p.changedMarks?'Review':'Pending'}))
  const prev=cfg.priorEvidence?.aggregate
  const old=prev && fs.existsSync(prev)?Object.values(read(prev).fullAttempt||{}):[]
  return {queue,summary:{papers:bank.papers.length,questions:bank.papers.reduce((n,p)=>n+p.questions,0),
    parts:parts.length,marks:parts.reduce((n,p)=>n+p.marks,0),rows:bank.rows,issues:bank.issues.length,
    modes:countBy(parts,'mode'),difficulty:countBy(parts,'difficulty'),candidates:countBy(ai,'candidate'),
    noPair:ai.filter(p=>!p.historicalPair).length,priorPairs:ai.filter(p=>p.historicalPair).length,
    changed:ai.filter(p=>p.changedMarks).length,fallback:parts.filter(p=>p.fallback).length,
    historical:{rulePos:old.reduce((n,p)=>n+p.pos,0),ruleNeg:old.reduce((n,p)=>n+p.wrongPassed,0),
      skips:old.flatMap(p=>p.negSkips||[])}}}
}
function report(s){
  const b=s.bank
  const out=['# '+s.name+' 制作基线', '',s.time+' · 只读盘点 · '+s.version.slice(0,12),
    '', '**发布状态：'+(s.ready?'通过':'未放行')+'**　下一项：'+s.next,'',
    '|阶段|本次状态|范围和证据|','|---|---|---|']
  for(const g of s.stages)out.push('|'+[g.title,g.state,g.note].join('|')+'|')
  out.push('', '## 题库', '',
    b.papers+' 套，'+b.questions+' 道大题，'+b.parts+' 个小问，'+b.marks+' 分。数据库 '+b.rows+' 行。文件、题码、分值、基础字段和标签映射异常 '+b.issues+' 项。仅覆盖配置年份的本地来源。',
    '', '规则 '+(b.modes.rule||0)+'，AI 或混合 '+(b.modes.ai||0)+'，自评 '+(b.modes.manual||0)+'。原卷浮动锚点 '+b.fallback+' 处。难度分布 '+JSON.stringify(b.difficulty)+'，未核实每题认知难度。',
    '', '历史规则正例 '+b.historical.rulePos+'、反例 '+b.historical.ruleNeg+'，跳过 '+b.historical.skips.length+'。AI 曾有正反例 '+b.priorPairs+' 对，其中 '+b.changed+' 道满分已变，另 '+b.noPair+' 道无对应历史正反例。历史文件不含当前版本指纹，仅用于排优先级。',
    '', '### AI 复核方向','', '以下为按题干关键词和控件分流的候选，需逐题核实能否改用规则。','')
  for(const [key,n] of Object.entries(b.candidates))out.push('- '+key+'　'+n)
  for(const l of s.lessons){
    out.push('','## '+l.unit+' · '+l.pages+' 页','',
      l.direct+' 道随堂题，章末 '+l.quiz+' 道，目标 '+size+' 道。'+(l.excess?'需筛出 '+l.excess+' 道移至选做或候选池。':'')+
      '实验 '+l.labs.length+' 个，有显式演示动作 '+l.labs.filter(x=>x.actionConfigured).length+' 个。','',
      '|目标|教学页|实验页|随堂题|Quiz|','|---|---|---|---|---|')
    for(const m of l.matrix)out.push('|'+[m.goalId+' '+m.goal,m.taught.join(', '),m.labs.join(', '),m.practice.length,m.quiz.length].join('|')+'|')
    out.push('',...l.failures.map(x=>'- 阻断　'+x),...l.review.map(x=>'- 复核　'+x))
  }
  out.push('', '## 待办顺序','',
    '- P0　先处理 issues.json 中的异常，再复查分值变动的 AI 样本。优先修复没有错误操作路径的题，补充部分分与错误推理反例。',
    '- P0　逐题核对原卷、评分点、考纲和前问依赖，重估小问难度。把未核实的能力映射与确认过的标签分开。按卷归档后再确认通过。',
    '- P1　按 ai-queue.json 顺序测试。比对实际得分、评分理由、等待时间和故障恢复，分档清晰的表格及几何约束优先转为规则。',
    '- P1　按能力覆盖和前问顺序遴选章末 10 题。补上教学晚于练习的内容，演示使用新例，重置后交由学生独立操作。',
    '- P2　隔离测试账户，逐章验证三模式、四视口、无提示首答、迁移和复习。无真实试学数据时保留发布阻断。')
  out.push('', '## 证据与续作','',
    '题库明细见 [题目清单](parts.json)、[试卷清单](papers.json)、[异常](issues.json)、[AI 队列](ai-queue.json)。能力与页面、题码、讲解动作和待办见 [状态](status.json)。',
    '', '静态命中不证明目标已掌握。未实际运行的分步评分、真实交卷、动画接管、移动端、未见题迁移与学习效果均不得填通过。')
  return out.join('\n')+'\n'
}
async function main(subject,flags){
  process.chdir(root)
  if(!/^\d{4}$/.test(subject) || flags.some(f=>!['--resume','--refresh','--strict'].includes(f)))throw Error('Usage: node produce.cjs 0580 [--resume|--refresh] [--strict]')
  const cfg=read(path.join(skill,'subjects',subject,'course.json'))
  if(cfg.version!==1 || cfg.subject!==subject || !cfg.lessons.length)throw Error('Invalid course config')
  const dir='reports/course-production/'+subject
  const status=dir+'/status.json'
  const time=new Date().toISOString()
  const last=fs.existsSync(status)?read(status):null
  if(last?.state==='Running' && last.pid!==process.pid){
    try{process.kill(last.pid,0);throw Error('An audit is already running')}catch(e){if(e.code!=='ESRCH')throw e}
  }
  const start={name:cfg.name,subject,time,pid:process.pid,state:'Running',ready:false}
  save(status,start)
  try{
    const db=await snapshot(cfg)
    const bank=bankAudit(cfg,db.rows)
    const {queue,summary}=buildTasks(cfg,bank)
    const syllabus=cfg.syllabusFiles.map(f=>fileHash(path.join(cfg.paperRoot,'syllabus',f)))
    const audit='.agents/skills/igclass-chapter-student-audit/scripts/deck-audit.cjs'
    const libraries=[audit,relative(__filename),relative(path.join(__dirname,'quiz.cjs')),relative(path.join(__dirname,'lesson.cjs')),
      'modules/igclass/utils/learningGoals.ts','modules/igclass/components/tutorial/lessonSpeech.ts']
    const check=evidence(dir+'/evidence')
    const grader=['modules/igclass/composables/useIgclassMarkdown.ts','modules/igclass/components/IgclassVennAnswer.vue','modules/igclass/server/utils/hideAnswers.ts','modules/igclass/types/gridDrawing.ts','modules/igclass/server/utils/mathsProfile.ts','modules/igclass/components/IgclassGridAnswer.vue','modules/igclass/components/IgclassComposite.vue','modules/igclass/types/content.ts','modules/igclass/types/grading.ts','modules/igclass/server/utils/aiGrader.ts',
      'modules/igclass/server/utils/mathsRules.ts','modules/igclass/server/utils/mathsGrade.ts','modules/igclass/server/utils/paperImport.ts',
      'modules/igclass/server/api/igclass/answer.post.ts','modules/igclass/server/api/igclass/grade.post.ts',
      relative(path.join(__dirname,'gates.cjs')),relative(path.join(__dirname,'bank.cjs'))]
    const dependencies=digest([cfg.version,syllabus,grader.map(fileHash),cfg.assessmentRevision])
    for(const p of bank.parts.values()){
      p.version=digest([dependencies,p.version])
      p.source=check('source',p.code,p.version)
      p.grading=check('grading',p.code,p.version,p.mode==='ai')
    }
    for(const task of queue){
      const current=bank.parts.get(task.code)
      task.version=current.version
      task.state=current.grading==='Pending' && task.changedMarks?'Review':current.grading
    }
    const lessons=[],checks=[]
    const uiRoot='modules/igclass/components/tutorial'
    const uiFiles=fs.readdirSync(uiRoot).filter(n=>/\.(ts|css|vue)$/.test(n)).sort().map(n=>fileHash(path.join(uiRoot,n)))
    save(dir+'/papers.json',bank.papers)
    save(dir+'/parts.json',[...bank.parts.values()])
    save(dir+'/ai-queue.json',queue)
    save(dir+'/issues.json',bank.issues)
    for(const c of cfg.lessons){
      const s=db.sections.find(x=>x.id===c.section)
      if(!s)throw Error('Missing section '+c.section)
      const lesson=inspect(c,s,db.blocks,bank.parts)
      const blocks=s.content.content.map(x=>db.blocks.get(x.attrs.id))
      const posters=blocks.flatMap(b=>b.content.content.filter(n=>n.type==='image').map(n=>fileHash('modules/igclass/public/'+n.attrs.src.split('/igclass-assets/')[1])))
      const used=Object.keys(s.meta.quizGoalMap||{}).map(code=>bank.parts.get(code)?.version)
      lesson.version=digest([c,s,blocks,used,posters,syllabus,uiFiles,libraries.map(fileHash),process.env.BASE_URL||'local'])
      lesson.author=check('author',c.unit,lesson.version)
      lesson.student=check('student',c.unit,lesson.version)
      lessons.push(lesson)
      const key='section-'+c.section
      const args=[audit,String(c.doc),String(c.section),'1440','--static']
      if(flags.includes('--resume') || flags.includes('--refresh')){
        checks.push(probe(dir+'/checks',key,lesson.version,args,{refresh:flags.includes('--refresh')}))
      }else checks.push({key,state:'Pending',args})
      save(status,{...start,lessons,checks})
    }
    const version=digest([cfg,bank.papers,[...bank.parts.values()].map(x=>x.version),lessons.map(l=>l.version),syllabus])
    const parts=[...bank.parts.values()]
    const stages=[
      gate('01 资料',[syllabus.length && syllabus.every(Boolean) && bank.papers.length && !bank.papers.some(p=>p.missing.length)?'Passed':'Failed'],'本地 QP、MS、考纲、电子卷与叠加文件齐套检查'),
      gate('02 转换',parts.map(p=>p.source).concat(bank.issues.map(()=>'Failed')),'逐题复核难度、能力、图文、原始评分点及标签'),
      gate('03 真题审核',parts.map(p=>p.grading),'新版本正反例、等价、边界、过程分与触屏验证'),
      gate('04 教程',lessons.map(l=>l.failures.length?'Failed':l.author),'章末题数、前置教学、动态演示和未见题映射'),
      gate('05 学生审核',lessons.map((l,i)=>checks[i].state==='Passed'?l.student:checks[i].state),'静态检查 '+checks.filter(c=>c.state==='Passed').length+'/'+checks.length+'，另验三模式与独立作答')
    ]
    stages.push(gate('06 发布',[stages.every(g=>g.state==='Passed')?check('release',subject,version):'Blocked'],'前序验收、学生试学与签核'))
    const ready=stages.every(g=>g.state==='Passed')
    const result={...start,state:ready?'Passed':stages.slice(0,5).some(g=>g.state==='Failed')?'Failed':'Review',ready,version,bank:summary,lessons,checks,stages,
      next:stages.find(g=>g.state!=='Passed')?.note || '完成验收，按发布授权另行处理',
      sources:Object.fromEntries(Object.values(cfg.priorEvidence||{}).map(f=>[f,fileHash(f)]))}
    save(dir+'/baseline.md',report(result))
    save(status,result)
    console.log(subject,summary,checks.map(c=>[c.key,c.state,!!c.cached]),dir)
    if(flags.includes('--strict') && !result.ready)process.exitCode=1
  }catch(e){
    save(dir+'/baseline.md','# 盘点中断，暂不放行。请查看 status.json。')
    save(status,{...start,state:'Blocked',error:e.message,next:'修复阻断后使用 --resume 恢复，检查点保留'})
    throw e
  }
}
if(require.main===module)main(process.argv[2],process.argv.slice(3)).catch(e=>{console.error(e.message);process.exitCode=2})
module.exports={buildTasks,report}
