// Expected answers and marking conditions are transcribed from the printed QP/MS.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { computeIgclassRate, isIgclassAnswerComplete } from '../../../../modules/igclass/types/content'
const [input, output] = process.argv.slice(2)
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'))
const source = read(import.meta.dirname + '/select_0580.json')
const rows = read(input)
assert.deepEqual(rows.map(r => r.code).sort(), Object.keys(source).sort())
const normalize = (v:string) => v.replace(/\$|\s/g,'').replace(/\\times/g,'×').replace(/\\neq/g,'≠')
  .replace(/\\sqrt\{([^}]+)\}/g,'√$1').replace(/\\sqrt/g,'√')
  .replace(/\\d?frac\{([^}]+)\}\{([^}]+)\}/g,'$1/$2').replace(/\\d?frac(\d)(\d)/g,'$1/$2').replace(/[{}]/g,'')
const report = {}
for (const {code,payload:p} of rows) {
  const {options,slots,marks,rule,correct,syllabus} = source[code]
  const n = slots.length, choices = p.options.groups[0]
  assert.equal(p.point,marks,code)
  assert.equal(p.meta.syllabusCodes[0],syllabus,code)
  assert.ok(p.meta.assessment.skills.some(s => s.startsWith(syllabus+'.')),code)
  assert.equal(p.options.groups.length,n,code)
  for (const group of p.options.groups) assert.deepEqual(group.map(normalize), options.map(normalize),code)
  const cases = []
  function add(indices:number[], expected:number, kind:string) {
    const answer = indices.map(i => i === -1 ? '' : i === -2 ? null : choices[i] ?? 'not listed')
    const actual = isIgclassAnswerComplete('select',answer,p.options)
      ? computeIgclassRate('select',p.answer,answer,p.options)*marks : 0
    cases.push({id:cases.length,kind,answer,expected,actual})
  }
  function visit(ids:number[]) {
    if(ids.length < n) {
      for(let i=-1;i<options.length;i++) visit([...ids,i])
      return
    }
    const hits = ids.map((v,i)=>v===correct[i])
    const count = hits.filter(Boolean).length
    const expected = n===1 ? Number(correct.includes(ids[0]))
      : rule==='tree' ? count===5 ? 2 : Number(hits[0] || (hits[1] && hits[3]))
      : rule==='twoOfThree' ? Math.max(0,count-1) : count
    add(ids,expected,ids.includes(-1)?'blank':'full')
  }
  visit([])
  if(rule==='anySubset') {
    for(let mask=1;mask<2**options.length;mask++) {
      const ids=options.map((_,i)=>i).filter(i=>mask & (1<<i))
      const expected=Number(ids.every(i=>correct.includes(i)))
      add(ids,expected,'subset')
      if(ids.length>1)add(ids.reverse(),expected,'reversed')
    }
  }
  const key=correct.slice(0,n)
  add([],0,'empty')
  for(let i=1;i<n;i++) add(key.slice(0,i),0,'short')
  add([...key,key[0]],0,'extra')
  add([...key,options.length],0,'unknown')
  add([-2,...key.slice(1)],0,'null')
  report[code]={slots,marks,rule,cases}
}
fs.writeFileSync(output,JSON.stringify(report))
const cases=Object.values(report).flatMap((r:any)=>r.cases)
const bad=cases.filter(c=>c.expected!==c.actual)
console.log(rows.length,'items',cases.length,'cases',bad.length,'failed',bad.slice(0,3))
if(bad.length)process.exitCode=1
