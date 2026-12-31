// Load with tsx. Local component checks only, no learner writes or simulated AI.
import { computeIgclassRate, isIgclassAnswerComplete } from '../../../../modules/igclass/types/content.ts'
import { isIgclassFormulaEquivalent } from '../../../../modules/igclass/composables/useIgclassFormula.ts'
import { collectIgclassScheme } from '../../../../modules/igclass/server/utils/hideAnswers.ts'
import { followThroughAnswer } from '../../../../modules/igclass/server/utils/followThrough.ts'

export function localGrade(items, { itemId, answer, label, practice, previous }) {
  if (!practice) throw new Error('Expected practice submission')
  let row = items.find(x => Number(x.id) === Number(itemId))
  if (row?.type === 'composite') {
    const child = row.code + '@' + label
    row = items.find(x => x.code === child)
  }
  if (!row) throw new Error('Missing snapshot row for ' + itemId)
  const { type, payload } = row
  const opts = payload.options
  if (opts?.aiRubric || opts?.selfAssess || opts?.requiresPart || type === 'composite')
    throw new Error('Needs isolated service check for ' + row.code)
  const complete = isIgclassAnswerComplete(type, answer, opts)
  let expected = payload.answer
  const ftValue = followThroughAnswer(opts?.followThrough, previous)
  if (ftValue !== null) {
    expected = Array.isArray(expected) ? expected.map((v, i) => i === 0 ? ftValue : v) : ftValue
  }
  const rate = complete ? computeIgclassRate(type, expected, answer, opts, isIgclassFormulaEquivalent) : 0
  return {
    ok: true, recorded: false, correct: complete && rate >= 1, rate,
    score: complete ? Math.round(rate * 100) : null, scheme: collectIgclassScheme(payload),
    parts: [], ai: null, favorited: false, exp: 0, level: 1,
  }
}
