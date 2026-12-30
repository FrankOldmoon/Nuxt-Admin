const fs=require('node:fs')
const path=require('node:path')
const {digest}=require('./checkpoint.cjs')
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
function candidates(p){
  const layout=p.answerSpec.maths
  if(layout?.table) return '表格单元与分档'
  const t=p.text.toLowerCase()
  if(/\b(draw|construct|plot|sketch|reflect|rotate|translate|shade|enlarge|label|mark on|complete the (diagram|graph|chart))\b/.test(t))
    return '图形与区域约束'
  if(/\b(explain|reason|prove|justify|show that|working|without using)\b/.test(t))return '分步评分与理由'
  if(/\b(solve|factorise|simplify|expression|equation|formula|inequality)\b/.test(t))return '代数与解集'
  return '复核答法与精度'
}
function bankAudit(cfg,rows){
  const files=new Map(), issues=[], parts=new Map(), papers=[]
  const db=new Map(rows.map(r=>[r.code,r]))
  const aiFile=cfg.priorEvidence?.ai
  const previous=aiFile && fs.existsSync(aiFile)?read(aiFile).cases:{}
  function add(id,kind,file){
    if(!cfg.years.includes(2000+Number(id.slice(-5,-3))))return
    if(!files.has(id))files.set(id,{})
    if(files.get(id)[kind]) issues.push([id,'duplicate '+kind])
    files.get(id)[kind]=file
  }
  for(const rel of fs.readdirSync(cfg.paperRoot,{recursive:true})){
    const base=path.basename(rel)
    const m=base.match(/^(\d{4}_[msw]\d\d_\d\d)(?:_(QP|MS)\.pdf|\.answers\.json)$/i)
    if(m && m[1].startsWith(cfg.subject+'_'))add(m[1],m[2]?.toUpperCase()||'overlay',path.join(cfg.paperRoot,rel))
    else if(/\.pdf$/i.test(base) && cfg.years.includes(Number(rel.split(path.sep)[0])))issues.push([rel,'unclassified PDF'])
  }
  for(const name of fs.readdirSync(cfg.dataRoot)){
    if(name.startsWith(cfg.subject+'_') && /^\d{4}_[msw]\d\d_\d\d\.json$/.test(name))add(name.slice(0,-5),'json',path.join(cfg.dataRoot,name))
  }
  const seen=new Set()
  for(const [id,f] of [...files].sort()){
    const missing=['QP','MS','overlay','json'].filter(k=>!f[k]||!fs.statSync(f[k]).size)
    for(const k of missing) issues.push([id,'missing '+k])
    const paper={id,files:f,missing,marks:0,parts:0,ai:0,questions:0,
      version:digest(Object.keys(f).sort().map(k=>[k,digest(fs.readFileSync(f[k]))]))}
    papers.push(paper)
    if(!f.json)continue
    const data=read(f.json),overlay=f.overlay?read(f.overlay):{parts:[]}
    if(data.id!==id || !data.questions?.length || overlay.id!==id || Number(data.year)!==2000+Number(id.slice(-5,-3))
      || !data.session || String(data.paper)!==id.slice(-2))issues.push([id,'metadata'])
    const anchors=new Map(overlay.parts.map(a=>[[a.q,a.label||''].join('|'),a]))
    if(anchors.size!==overlay.parts.length)issues.push([id,'duplicate anchor'])
    paper.questions=data.questions.length
    for(const q of data.questions){
      const base=(data.codeBase || id.replaceAll('_','-'))+'-q'+q.number
      const parent=db.get(base)
      seen.add(base)
      if(!q.parts.length || !parent || parent.marks!==q.parts.reduce((v,p)=>v+p.marks,0))issues.push([base,'parent marks'])
      for(const p of q.parts){
        const label=p.label||'',key=q.number+'|'+label
        const code=base+(q.parts.length>1?'@'+label:'')
        const a=anchors.get(key), r=db.get(code), spec=p.answerSpec||{}
        const ai=spec.kind?.includes('ai')||false
        const old=previous[id+'|'+key]
        const tested=!!(old?.done && old.code===code && old.okPos && old.okNeg && old.pos?.rate===1 && old.neg?.rate===0)
        if(parts.has(code))issues.push([code,'duplicate item'])
        if(!a || Number(a.marks)!==p.marks || !a.page)issues.push([code,'overlay'])
        if(cfg.requireProfile && (!a?.explanation?.trim() || a?.fallback))issues.push([code,'overlay explanation or position'])
        anchors.delete(key)
        if(!r || r.marks!==p.marks || r.ai!==ai || r.manual!==!!spec.self || r.type==='composite' ||
          JSON.stringify(r.tags)!==JSON.stringify(p.syllabusCodes))issues.push([code,'DB metadata'])
        if(!p.text?.trim() || !p.officialAnswer?.trim() || !p.markscheme?.trim() || !p.explanation?.trim()
          || !Number.isInteger(p.marks)||p.marks<=0||!p.syllabusCodes?.length||!Object.keys(spec).length||spec.self)issues.push([code,'source fields or scoring'])
        if(p.needsDiagram && !q.stemFigure && !q.stemFigureSpec && !p.figure && !p.figureSpec &&
           !(p.figureFrom && q.parts.some(x=>x.label===p.figureFrom && (x.figure||x.figureSpec))))issues.push([code,'figure'])
        if(cfg.requireProfile && (!r?.assessment || r.assessment.difficulty!==r.difficulty ||
          r.assessment.skills?.length!==p.syllabusCodes?.length ||
          !r.assessment.skills.every((s,i)=>s.startsWith(p.syllabusCodes[i]+'.'))))issues.push([code,'assessment'])
        if(cfg.requireProfile && /\bkey (?:values?|steps?)\b/i.test(p.text??'') && /\b(show that|prove|draw|sketch)\b/i.test(p.text))
          issues.push([code,'method reduced to result'])
        if(spec.grid?.mode==='region' && !spec.grid.drawing && spec.grid.regions?.every(v=>spec.grid.expectedRegions?.includes(v.id)))
          issues.push([code,'all regions correct'])
        seen.add(code)
        parts.set(code,{code,id,question:q.number,label,marks:p.marks,syllabus:p.syllabusCodes,
          assessment:r?.assessment,difficulty:r?.difficulty,mode:spec.self?'manual':ai?'ai':'rule',page:a?.page,fallback:!!a?.fallback,
          version:digest([paper.version,code,r]), ...(ai?{candidate:candidates(p),historicalPair:tested,
            changedMarks:tested && Number(old.marks)!==p.marks,sheets:p.answerSpec.maths?.sheets?.length||0}: {})})
        paper.parts++
        paper.marks+=p.marks
        if(ai)paper.ai++
      }
    }
    if(anchors.size)issues.push([id,'extra anchors '+anchors.size])
  }
  if(!papers.length || !parts.size)issues.push([cfg.subject,'empty inventory'])
  for(const row of rows)if(!seen.has(row.code) && files.has(row.paper))issues.push([row.code,'extra DB item'])
  return {papers,parts,issues,rows:rows.length}
}
module.exports={bankAudit,read}
