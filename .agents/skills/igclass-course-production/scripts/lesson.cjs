const {quizError, size}=require('./quiz.cjs')

function inspect(cfg,section,blocks,bank){
  const {unit,doc}=cfg
  const meta=section.meta, plan=meta.lesson, goals=meta.learningGoals
  const failures=[],review=[]
  const pages=section.content.content.map(n=>blocks.get(n.attrs?.id))
  if(!pages.length || pages.some(p=>!p))throw Error('Missing block in '+unit)
  if(plan.unit!==unit || section.doc_id!==doc) failures.push('章节标识不符')
  if(goals.length!==cfg.skills.length)failures.push('目标数与能力配置不一致')
  const direct=[],quiz=[],labs=[],learn=[],groups=[]
  const map=meta.quizGoalMap || {}
  for(const [i,page] of pages.entries()){
    const pageNo=i+2
    const actions=plan.pages[page.id] || {}
    for(const n of page.content.content){
      if(n.type==='igcseQuiz'){
        groups.push(pageNo)
        quiz.push(...n.attrs.questions.map(q=>q.code))
      }
      if(n.type==='igcseQuestion')direct.push({page:pageNo,code:n.attrs.code})
      if(n.type==='igclassSlide')learn.push({page:pageNo,goals:actions.goals||[]})
      if(n.type==='igclassWidget')labs.push({page:pageNo,id:page.id,kind:n.attrs.kind,
        actionConfigured:!!actions.cues?.some(c=>c.action),goals:actions.goals||[]})
    }
  }
  const [h,n,...more]=pages.at(-1).content.content
  if(groups.length!==1 || n?.type!=='igcseQuiz' || more.length || h?.attrs?.level!==3 ||
     h.content?.map(x=>x.text).join('')!=='Quiz' || n.attrs.title!=='Quiz') failures.push('章末必须是唯一一组 H3 Quiz + igcseQuiz')
  const summary=pages.findIndex(p=>p.content.content.some(n=>n.type==='heading' && n.attrs.level===2 &&
    /Summary/i.test(n.content?.map(x=>x.text).join('')||'')))
  if(summary<0 || summary>=pages.length-1)failures.push('Quiz 前缺少 Summary')
  const issue=quizError(quiz)
  if(issue)failures.push(issue)
  const codes=[...direct.map(x=>x.code),...quiz]
  if(new Set(codes).size!==codes.length)failures.push('题码重复或与随堂题重叠')
  for(const code of codes){
    if(!bank.has(code))failures.push('找不到叶子题 '+code)
    if(!map[code]?.length || map[code].some(i=>!Number.isInteger(i)||i<1||i>goals.length))failures.push('目标映射无效 '+code)
  }
  const matrix=goals.map((goal,i)=>{
    const goalId=i+1
    const taught=learn.filter(x=>x.goals.includes(goalId)).map(x=>x.page)
    const practice=direct.filter(x=>map[x.code]?.includes(goalId))
    const held=quiz.filter(code=>map[code]?.includes(goalId))
    const early=practice.filter(x=>x.page<taught[0])
    if(!taught.length) failures.push('目标 '+goalId+' 无映射概念页')
    if(practice.length+held.length<2)review.push('目标 '+goalId+' 不足两次独立验证机会')
    if(!held.length)review.push('目标 '+goalId+' 无章末题，核实独立随堂证据')
    if(!practice.length)review.push('目标 '+goalId+' 无随堂题')
    for(const x of early)review.push('目标 '+goalId+' 第 '+x.page+' 页早于首个教学页 '+taught[0]+'，核实前置知识')
    const [name,...actions]=cfg.skills[i]||[]
    return {goalId,goal,skills:actions.map(a=>unit+'.'+name+'.'+a),taught,
      labs:labs.filter(x=>x.goals.includes(goalId)).map(x=>x.page),practice,quiz:held}
  })
  for(const r of cfg.review||[])if(r.codes.every(code=>codes.includes(code)))review.push('目标 '+r.goal+' '+r.issue)
  return {unit,section:section.id,pages:pages.length+1,direct:direct.length,quiz:quiz.length,
    excess:Math.max(0,quiz.length-size),labs,matrix,failures,review}
}
module.exports={inspect}
