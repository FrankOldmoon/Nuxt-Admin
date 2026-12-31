// Run with tsx from the repository root. Expectations come from the QP/MS.
import assert from 'node:assert/strict'
import { bank } from '../../../../modules/igclass/scripts/igcse0580/bank'
import { computeIgclassRate } from '../../../../modules/igclass/types/content'
import { hideIgclassScheme } from '../../../../modules/igclass/server/utils/hideAnswers'

const items = bank('modules/igclass/server/data/papers')
const questions = [...items.values()].filter(item => item.type === 'multiple_choice')
for (const { code, title, payload } of questions) {
  if (/irrational/i.test(title)) {
    assert.ok(payload.meta.syllabusCodes.includes('C1.1'), code)
  }
  if (/\bB1\b/.test(payload.markscheme)) {
    assert.ok(payload.options.halfCredit?.length || payload.options.thresholds?.length, code)
  }
}
const irrational = items.get('0580-s22-12-q16')
assert.deepEqual(irrational.payload.meta.syllabusCodes, ['C1.1'])
assert.ok(irrational.tags.includes('C1.1') && !irrational.tags.includes('C1.9'))
assert.deepEqual(irrational.payload.meta.assessment.skills, ['C1.1.rational.classify'])
const { answer, options } = items.get('0580-s26-32-q15@(b)').payload
const grade = (picks: number[]) => computeIgclassRate('multiple_choice', answer, picks, options)
assert.deepEqual(options.choices, ['325', '326', '327', '328', '329', '330', '331', '332'])
const scores = [0, 0, 0]
for (let mask = 0; mask < 256; mask++) {
  const picks = Array.from({ length: 8 }, (_, i) => i).filter(i => mask & (1 << i))
  const hits = picks.filter(i => (325 + i) % 3 === 2).length
  const marks = hits === 3 && picks.length === 3 ? 2
    : (hits > 0 && hits === picks.length) || (hits === 3 && picks.length === 4) ? 1 : 0
  assert.equal(grade(picks) * 2, marks, JSON.stringify(picks))
  scores[marks]++
}
assert.deepEqual(scores, [244, 11, 1])
for (const invalid of [[1, 1], [1, 4, 7, 8], [-1, 1, 4, 7], [1.5]]) assert.equal(grade(invalid), 0)
assert.equal(grade([7, 4, 1]), 1)
assert.equal(computeIgclassRate('multiple_choice', [1, 4], [1], ['a', 'b', 'c', 'd', 'e']), 0)
assert.equal(computeIgclassRate('multiple_choice', [1, 4], [1], { thresholds: [1, 2] }), 0.5)
const visible = structuredClone({ answer, options })
hideIgclassScheme(visible)
assert.deepEqual(visible.options, { choices: options.choices })
console.log('0580 multiple_choice:', questions.length, 'Q15(b) marks 0/1/2:', scores)
