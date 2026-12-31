// Run with tsx from the repository root. Expectations come from the QP/MS.
import assert from 'node:assert/strict'
import { bank } from '../../../../modules/igclass/scripts/igcse0580/bank'
import { computeIgclassRate } from '../../../../modules/igclass/types/content'
import { hideIgclassScheme } from '../../../../modules/igclass/server/utils/hideAnswers'

import { formatIgclassAnswerText } from '../../../../modules/igclass/composables/useIgclassAnswerText'

const codes = [
  "0580-m25-12-q8",
  "0580-m25-22-q5",
  "0580-s22-11-q6",
  "0580-s23-11-q7",
  "0580-s24-12-q4",
  "0580-s24-13-q6",
  "0580-s25-12-q9",
  "0580-s25-31-q10",
  "0580-s25-33-q21@(a)(i)",
  "0580-s26-31-q6",
  "0580-s26-33-q6",
  "0580-w22-33-q1@(e)",
  "0580-w23-12-q5",
  "0580-w24-33-q2@(b)",
  "0580-w25-12-q16",
  "0580-w25-31-q5@(b)",
  "0580-w25-43-q8"
]
const values=[[.34,Math.PI,1/3,3,.3],[30,29,32,20],[6/17,.34,9/25,.345],[15/213,.071,.7,.07],[6/7,.86,11/13,.865],[.45,.42,4/11,2/5],[15,22,16,18,13],[3/7,.41,17/41,.42],[35800,780,1500000,535,20000],[Math.cbrt(.1),4/9,.45,.443],[.581,Math.cbrt(.2),32/55,Math.PI/5,.58],[Math.sqrt(10),3.142,1.8**2,Math.PI,22/7],[3/16,.187,.19,9/50],[7/18,.39,15/40,.388],[.09857,350,15.4,.065],[11/19,.58,27/47,.574],[1,.33,1/3,.32]]
const examples: Record<string, string[]>[] = [
{decimal:['0.34','3.14','0.333','','0.3']},
{mm:['30','29','32','20'],cm:['3','2.9','3.2','2'],m:['0.03','0.029','0.032','0.02'],km:['0.00003','0.000029','0.000032','0.00002']},
{decimal:['0.353','0.34','0.36','']},
{decimal:['0.0704','','','0.07']},
{decimal:['0.857','0.86','0.846','0.865'],percent:['85.7%','86','84.6','']},
{decimal:['','0.42','0.36','0.4']},
{decimal:['0.625','0.917','0.667','',''],fraction:['15/24','22/24','16/24','','']},
{decimal:['0.429','','0.415','0.42'],percent:['42.8','41','41.4','']},
{decimal:['','780','1 500 000','','20000'],standard:['3.58×10^4','','','5.35e2','']},
{decimal:['0.46','0.444','0.45','']},
{decimal:['','0.585','0.582','0.63','0.58']},
{decimal:['3.16','','3.24','3.1416','3.143']},
{decimal:['0.1875','0.187','','0.18'],percent:['18.75','18.7','','18']},
{decimal:['0.389','0.39','0.375','']},
{decimal:['0.09857','350','15.4','0.065']},
{decimal:['0.579','0.58','0.5745',''],percent:['57.89','','57.45','57.4']},
{}]

const rows = [...bank('modules/igclass/server/data/papers').values()]
  .filter(x => x.type === 'timeline').sort((a,b) => a.code.localeCompare(b.code))
assert.deepEqual(rows.map(x => x.code), codes, 'Review new questions against both PDFs')
function permutations(xs: number[]): number[][] {
  return xs.length ? xs.flatMap(x => permutations(xs.filter(y => y !== x)).map(rest => [x, ...rest])) : [[]]
}
let checked = 0
for (const [i, {code, payload}] of rows.entries()) {
  const {answer, options, explanation, markscheme, meta} = payload
  const grade = (input: unknown) => computeIgclassRate('timeline', answer, input, options)
  const nums = values[i]
  const key = nums.map((_,j) => j).sort((a,b) => nums[a]-nums[b])
  assert.deepEqual(answer, key, code)
  assert.equal(payload.point, 2)
  assert.ok(meta.assessment.skills.includes('C1.5.ordering.convert'), code)
  const visible = structuredClone(payload)
  hideIgclassScheme(visible)
  assert.ok(!visible.answer && !visible.options.conversions && !visible.markscheme, code)
  assert.deepEqual(visible.options.workingModes, Object.keys(examples[i]))
  for (const order of permutations(key)) {
    // Independent expected score from the longest increasing subsequence.
    const lengths: number[] = []
    for (const [j, x] of order.entries()) {
      lengths.push(1 + Math.max(0, ...lengths.filter((_,k) => k < j && nums[order[k]] < nums[x])))
    }
    const missing = key.length - Math.max(...lengths)
    assert.equal(grade(order), missing === 0 ? 1 : missing === 1 ? 0.5 : 0, code)
    checked++
  }
  for (const bad of [[], [key[1], ...key.slice(1)], key.slice(1), [...key, key.length]]) assert.equal(grade(bad), 0)
  for (const [mode, working] of Object.entries(examples[i])) {
    const order = [...key].reverse()
    const wrong = working.slice()
    wrong[wrong.findIndex(Boolean)] = '0'
    assert.equal(grade({mode, working, order}), 0.5, code)
    assert.equal(grade({mode, working: wrong, order}), 0, code)
    assert.equal(grade({mode, working, order: [...key.slice(1), key[0]]}), 0.5)
    assert.equal(grade({mode, working, order: key}), 1)
  }
  if (i === 1) assert.equal(formatIgclassAnswerText('timeline', payload), key.map(j => options.items[j]).join(' → '))
  if (i === 11) assert.ok(explanation.split('**Answer:**').pop().includes('1.8^{2}'))
  if (i === 12) assert.equal(meta.syllabusCodes[0], 'C1.5')
  if (i === 14) assert.ok(markscheme.includes('9.857 \\times 10^{-2}'))
  if (i === 15) assert.ok(explanation.includes('\\approx 0.5745'))
}
console.log(rows.length, 'timeline questions,', checked, 'permutations passed')
