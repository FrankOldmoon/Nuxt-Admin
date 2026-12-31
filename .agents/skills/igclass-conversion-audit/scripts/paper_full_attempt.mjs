// Full-paper browser simulation for the admin paper-check page — BOTH a
// correct-answer pass and a wrong-answer pass for EVERY part, through the real
// UI controls (practice mode, so progress/exp/attempts are never written).
//
// Usage (run from repo root, dev server already listening, admin cookie jar):
//   QA_COOKIE=/tmp/qa0580.cookie node .workbuddy/skills/igclass-conversion-audit/scripts/paper_full_attempt.mjs 0580_s26_11
//
// Env:
//   QA_BASE          default http://127.0.0.1:3000
//   QA_SUBJECT_SLUG  default igcse-<first 4 digits> (or alevel-<code>)
//   QA_COOKIE        Netscape cookie jar with an admin `session` cookie (required)
//   QA_DATA          default modules/igclass/server/data/papers
//   QA_WRONG=0       skip the wrong-answer pass (positive pass only)
//   QA_SHOTS=1       enable per-part screenshots
//   QA_DRY=1         derive every answer plan offline, no browser (value sampling self-test)
//   QA_ONLY_Q        optional comma-separated question numbers (debug)
//
// What it drives in the real paper-check UI:
//   fill (plain inputs, MathLive math-field, slot inputs, construction compass),
//   select dropdowns, grid (shape drag / open shape / point / line / lines /
//   curve / shade / region), venn, transform, multipleChoice, dial, hotspot,
//   numberline, and self-assessed short-answer (reviewOnly).
//
// Assertions:
//   * auto-graded part, CORRECT answer: HTTP 200, practice=true, recorded=false,
//     correct=true, rate=1, score=100, result badge says Correct (not
//     "Incorrect"), explanation rendered and equal to paper JSON, mark scheme
//     rendered when JSON has one.
//   * auto-graded part, WRONG answer: HTTP 200, practice=true, recorded=false,
//     correct=false, rate<1, result badge does NOT say Correct (partial credit
//     is allowed, full marks is flagged as `wrong-graded-correct`).
//   * self-assessed part (`answerSpec.self`): reviewOnly — there is
//     NO auto-grading, so both text submissions must return rate=0, score=null,
//     correct=false, recorded=false while still rendering Explanation + Mark
//     scheme. These parts are counted as `manual` and never reported as
//     `rate=1`.
//
// DB hygiene: practice mode does NOT touch igclass_progress / igclass_attempts
// / igclass_exp_log, but a wrong (or partial) practice submit still upserts
// igclass_mistakes. Before a batch run snapshot admin's rows with
// `qa_db_snapshot.mjs snapshot`, and restore/verify afterwards with
// `qa_db_snapshot.mjs restore` (or run this script's single-paper run and let
// the batch wrapper restore).
import fs from 'node:fs'
import path from 'node:path'

const PID = process.argv[2]
if (!PID) { console.error('usage: node paper_full_attempt.mjs <paperId> [base]'); process.exit(2) }
const BASE = process.argv[3] || process.env.QA_BASE || 'http://127.0.0.1:3000'
const SLUG = process.env.QA_SUBJECT_SLUG || (PID.startsWith('0') ? `igcse-${PID.slice(0, 4)}` : `alevel-${PID.slice(0, 4)}`)
const DATA = process.env.QA_DATA || path.join(process.cwd(), 'modules/igclass/server/data/papers')
const DRY = process.env.QA_DRY === '1'
const DO_WRONG = process.env.QA_WRONG !== '0'
const SHOTS = process.env.QA_SHOTS === '1'
const ONLY_Q = (process.env.QA_ONLY_Q || '').split(',').map(s => s.trim()).filter(Boolean)
const paper = JSON.parse(fs.readFileSync(path.join(DATA, `${PID}.json`), 'utf8'))
const PREVIEW = process.env.QA_PREVIEW === '1'
const TOUCH = process.env.QA_TOUCH === '1'
const LOCAL = process.env.QA_LOCAL_ITEMS
const variant = [LOCAL && 'local', TOUCH && 'touch', PREVIEW && 'preview'].filter(Boolean).join('-')
const OUT = path.join(process.cwd(), 'tmp', `qa-${PID.slice(0, 4)}`, 'full-attempt', variant,
  ONLY_Q.length ? 'subset-' + ONLY_Q.map(n => Number(n)).join('-') : '')
fs.mkdirSync(OUT, { recursive: true })

const sleep = ms => new Promise(r => setTimeout(r, ms))
const norm = v => String(v || '').toLowerCase().replace(/[\u2019']/g, '').replace(/\s+/g, ' ').trim()
const isRetina = { enabled: false }

// ---------- answer derivation (pure, also used by QA_DRY) ----------
class PlanSkip extends Error {
  constructor(msg) { super(msg); this.planSkip = true }
}
const circDist = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180)

function forMathField(latex) {
  let s = String(latex ?? '')
  // Convert LaTeX to the ASCII/calculator-like form MathLive accepts when typed
  // with the keyboard. Fractions first (innermost braces only), then roots,
  // powers and symbols.
  for (let k = 0; k < 3; k++) {
    s = s.replace(/\\(?:d|t)?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
  }
  s = s.replace(/\\sqrt\{([^{}]*)\}/g, 'sqrt($1)')
  s = s.replace(/\^\{([^{}]*)\}/g, '^($1)')
  s = s.replace(/\\pi\b/g, 'pi').replace(/\\times\b/g, '*').replace(/\\cdot\b/g, '*')
  s = s.replace(/\\left|\\right/g, '')
  s = s.replace(/\\[,;:! ]/g, ' ')
  return s
}
function wrongFormula(b, rubric) {
  // Open criteria (e.g. "any irrational number between a and b"): shifting digits keeps a valid answer.
  const criteria = (rubric && rubric.criteria) || []
  if (criteria.some(c => c && c.irrationalRange)) return '2'
  const s = String(b ?? '')
  const shifted = s.replace(/\d/g, d => String((Number(d) + 1) % 10))
  return shifted !== s ? shifted : `${s}+7`
}
function wrongNumeric(b) {
  const cleaned = String(b ?? '').replace(/[£$€,%\s]/g, '')
  let n = Number(cleaned)
  if (!Number.isFinite(n)) {
    const m = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/)
    if (m) n = Number(m[1]) / Number(m[2])
  }
  if (Number.isFinite(n)) {
    const w = n + (Math.abs(n) * 0.37 + 11.37)
    return String(Math.round(w * 1000) / 1000)
  }
  return '999991.37'
}

/** Candidate literals derived from a regex source: expand small groups/alternatives. */
function patternCandidates(pattern) {
  let core = String(pattern || '').replace(/^\^/, '').replace(/\$$/, '')
  core = core.replace(/\\s\*/g, '').replace(/\\s\+/g, ' ').replace(/\(\?:/g, '(')
  let variants = [core]
  const stepExpand = s => {
    const m = s.match(/\(([^()]*)\)(\?)?/)
    if (!m) return [s]
    const alts = m[1].includes('|') ? m[1].split('|') : [m[1]]
    const out = []
    for (const a of alts) {
      const replaced = s.slice(0, m.index) + a + s.slice(m.index + m[0].length)
      for (const v of stepExpand(replaced)) out.push(v)
      if (m[2]) {
        const skipped = s.slice(0, m.index) + s.slice(m.index + m[0].length)
        for (const v of stepExpand(skipped)) out.push(v)
      }
    }
    return [...new Set(out)]
  }
  for (const v of variants) {
    if (v.length > 240) continue
    variants = variants.concat(stepExpand(v)).slice(0, 80)
  }
  const cleaned = []
  for (const v of variants) {
    let c = v
      .replace(/\\d/g, '5').replace(/\[0-9\]/g, '5').replace(/\[0-9\.\]/g, '5')
      .replace(/\[A-Za-z\]/g, 'a').replace(/\[A-Z\]/g, 'A').replace(/\[a-z\]/g, 'a')
      .replace(/\\\./g, '.').replace(/\\,/g, ',')
      .replace(/\\([+\-*?.,:()])/g, '$1').replace(/\\[a-z]+/g, ' ')
      .replace(/[+*?]/g, '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
    if (c) cleaned.push(c)
  }
  return [...new Set(cleaned)]
}
/**
 * Synthesize strings accepted by a (simple) JS regular expression. Handles
 * literals, escapes, character classes/ranges, groups with alternation and
 * quantifiers — enough for the CIE mark-scheme regexes in the paper data.
 * Returns [] when the pattern uses unsupported constructs (lookaround /
 * backreferences) so the caller can fall back to official-answer sampling.
 */
function regexCandidates(pattern, max = 400) {
  const src = String(pattern || '')
  let pos = 0
  function parseAlt() {
    const alts = []
    alts.push(parseSeq())
    while (src[pos] === '|') { pos++; alts.push(parseSeq()) }
    return { t: 'alt', alts }
  }
  function parseSeq() {
    const items = []
    while (pos < src.length && src[pos] !== ')' && src[pos] !== '|') {
      const atom = parseAtom()
      if (!atom) return { t: 'seq', items: [{ t: 'bad' }] }
      // quantifier
      let q = null
      const ch = src[pos]
      if (ch === '*' || ch === '+' || ch === '?') { q = ch; pos++ }
      else if (ch === '{') {
        const m = src.slice(pos).match(/^\{(\d+)(?:,(\d*))?\}/)
        if (m) { q = { min: Number(m[1]), max: m[2] === '' ? Infinity : (m[2] != null ? Number(m[2]) : Number(m[1])) }; pos += m[0].length }
      }
      if (q && src[pos] === '?') pos++ // lazy modifier
      items.push(q ? { t: 'quant', q, atom } : atom)
    }
    return { t: 'seq', items }
  }
  function parseAtom() {
    const ch = src[pos]
    if (ch == null) return null
    if (ch === '^' || ch === '$') { pos++; return { t: 'empty' } }
    if (ch === '.') { pos++; return { t: 'chars', chars: ['x', '5', 'a'] } }
    if (ch === '[') return parseClass()
    if (ch === '(') {
      pos++
      if (src[pos] === '?') {
        if (src[pos + 1] === ':') pos += 2
        else return null // lookaround / named group — unsupported
      }
      const inner = parseAlt()
      if (src[pos] !== ')') return null
      pos++
      return { t: 'group', inner }
    }
    if (ch === '\\') {
      pos++
      const e = src[pos]
      if (e == null) return null
      pos++
      if (e === 's') return { t: 'chars', chars: [' '] }
      if (e === 'S') return { t: 'chars', chars: ['x'] }
      if (e === 'd') return { t: 'chars', chars: ['5', '0'] }
      if (e === 'D') return { t: 'chars', chars: ['x'] }
      if (e === 'w') return { t: 'chars', chars: ['a', 'A', '5'] }
      if (e === 'W') return { t: 'chars', chars: [' '] }
      if (e === 'u') {
        const hex = src.slice(pos, pos + 4)
        if (/^[0-9a-fA-F]{4}$/.test(hex)) { pos += 4; return { t: 'lit', c: String.fromCharCode(parseInt(hex, 16)) } }
      }
      if (e === 'n') return { t: 'lit', c: '\n' }
      if (e === 't') return { t: 'lit', c: '\t' }
      if (/[1-9]/.test(e) || e === 'b' || e === 'B') return null // backref / word boundary unsupported
      return { t: 'lit', c: e }
    }
    pos++
    return { t: 'lit', c: ch }
  }
  function parseClass() {
    pos++ // [
    let neg = false
    if (src[pos] === '^') { neg = true; pos++ }
    const chars = []
    const addChar = c => { if (!chars.includes(c)) chars.push(c) }
    while (pos < src.length && src[pos] !== ']') {
      let c = src[pos]
      if (c === '\\') {
        pos++
        const e = src[pos]
        if (e == null) return null
        pos++
        if (e === 's') { addChar(' '); continue }
        if (e === 'd') { for (const d of ['0', '5', '9']) addChar(d); continue }
        if (e === 'w') { for (const d of ['a', 'A', '0']) addChar(d); continue }
        if (e === 'u') {
          const hex = src.slice(pos, pos + 4)
          if (/^[0-9a-fA-F]{4}$/.test(hex)) { pos += 4; c = String.fromCharCode(parseInt(hex, 16)) }
          else c = 'u'
        } else c = e
      } else pos++
      if (src[pos] === '-' && src[pos + 1] !== ']' && src[pos + 1] != null) {
        pos++
        let end = src[pos]
        if (end === '\\') { pos++; end = src[pos] }
        pos++
        const a = c.charCodeAt(0), b = String(end).charCodeAt(0)
        const samples = [a, a + 1, Math.floor((a + b) / 2), b - 1, b].filter(n => n >= a && n <= b && n >= 32 && n < 127)
        for (const n of new Set(samples)) addChar(String.fromCharCode(n))
      } else addChar(c)
    }
    if (src[pos] !== ']') return null
    pos++
    if (neg) {
      const out = []
      for (const c of ['z', 'a', '0', '-', '.', 'x', '5', 'A', ' ', '9', 'b']) {
        if (!chars.includes(c) && !out.includes(c)) out.push(c)
      }
      return { t: 'chars', chars: out }
    }
    if (!chars.length) return null
    return { t: 'chars', chars }
  }
  const ast = parseAlt()
  if (ast.items?.some(i => i.t === 'bad')) return []
  if (pos < src.length) return [] // unbalanced / unsupported
  const gen = node => {
    if (node.t === 'empty' || node.t === 'bad') return ['']
    if (node.t === 'lit') return [node.c]
    if (node.t === 'chars') return node.chars.slice(0, 6)
    if (node.t === 'group') return gen(node.inner)
    if (node.t === 'alt') {
      const out = []
      for (const a of node.alts) for (const x of gen(a)) { if (!out.includes(x)) out.push(x); if (out.length >= max) break }
      return out
    }
    if (node.t === 'seq') {
      let cur = ['']
      for (const item of node.items) {
        const opts = gen(item).slice(0, 8)
        const next = []
        for (const a of cur) for (const b of opts) { const v = a + b; if (!next.includes(v)) next.push(v); if (next.length >= max) break }
        cur = next
        if (!cur.length) break
      }
      return cur
    }
    if (node.t === 'quant') {
      const inner = gen(node.atom).slice(0, 8)
      const q = node.q
      const min = q === '+' ? 1 : q === '*' || q === '?' ? 0 : q.min
      const maxN = q === '+' ? 2 : q === '*' ? 2 : q === '?' ? 1 : Math.min(2, q.max === Infinity ? min + 1 : q.max)
      const out = []
      // prefer min repeats first, then one more (helps `+`/`*` groups)
      const counts = [min]
      if (maxN > min) counts.push(min + 1)
      for (const n of counts) {
        let parts = ['']
        for (let k = 0; k < n; k++) {
          const next = []
          for (const a of parts) for (const b of inner) { const v = a + b; if (!next.includes(v)) next.push(v); if (next.length >= 40) break }
          parts = next
        }
        for (const p of parts) { if (!out.includes(p)) out.push(p) }
      }
      return out.slice(0, max)
    }
    return ['']
  }
  const raw = gen(ast)
  return raw.filter(c => typeof c === 'string' && c.trim() !== '').slice(0, max)
}
function sampleRegex(pattern, official, i, ex) {
  let re
  try { re = new RegExp(pattern) } catch { return null }
  const cands = []
  if (ex != null && String(ex).trim() !== '') cands.push(String(ex))
  const raw = String(official || '').replace(/\$/g, '').replace(/\\[a-z]+/g, ' ').replace(/[{}]/g, ' ').trim()
  const parts = raw.split(/\s*(?:,|;| or |and)\s*/)
  cands.push(raw, parts[i], parts.find(Boolean))
  const nums = raw.match(/-?\d+(?:\.\d+)?/g) || []
  cands.push(nums[i], nums[0])
  if (nums.length >= 2) cands.push(`${nums[0]}/${nums[1]}`)
  const fracs = String(official || '').match(/\\[dt]?frac\s*\{(-?\d+)\}\s*\{(-?\d+)\}/g) || []
  for (const f of fracs) {
    const m = f.match(/\\[dt]?frac\s*\{(-?\d+)\}\s*\{(-?\d+)\}/)
    if (m) cands.push(`${m[1]}/${m[2]}`, String(Number(m[1]) / Number(m[2])))
  }
  for (const c of patternCandidates(pattern)) cands.push(c)
  for (const c of regexCandidates(pattern)) cands.push(c)
  for (const t of ['acute', 'obtuse', 'right', 'reflex', 'straight', 'equilateral', 'isosceles', 'scalene',
    'chord', 'rhombus', 'trapezium', 'parallelogram', 'kite', 'square', 'rectangle', 'triangle', 'pentagon',
    'hexagon', 'yes', 'no', 'true', 'false', 'clockwise', 'anticlockwise', 'similar', 'congruent',
    '0', '1', '-1', '2', '-2', '3', '4', '5', '6', '7', '8', '9', '10', '12', '17', '20', '31', '241', '247',
    '0.5', '1.5', '2.5', '12.5', '0.25', '1/2', '3/4', '2/3', '1/4', '5/2', '7/10', '1.234', '45', '90', '180']) cands.push(t)
  return cands.find(c => c != null && String(c).trim() !== '' && re.test(String(c))) || null
}
function wrongRegex(pattern, official, i, ex) {
  let re
  try { re = new RegExp(pattern) } catch { return 'zzzqqq' }
  const pool = ['zzzqqq', 'abcde', '-999991', '999991', '13.579', '7/13', 'x^2+99', 'incorrect', 'none of these',
    '999991/7', '0.0001', '2x+99', '45°', 'compound', 'negative', 'undefined value here']
  for (const c of pool) if (!re.test(c)) return c
  const base = sampleRegex(pattern, official, i, ex)
  if (base) {
    const mutated = String(base).replace(/\d/g, d => String((Number(d) + 1) % 10))
    if (mutated !== base && !re.test(mutated)) return mutated
    const suffixed = `${base}!!`
    if (!re.test(suffixed)) return suffixed
  }
  return null
}

function timelinePlan(part, wrong) {
  const t = (part.answerSpec || {}).timeline || {}
  const order = (t.answer || []).map(Number)
  if (!order.length) throw new PlanSkip('timeline-empty')
  if (!wrong) return { ui: 'timeline', order }
  if (order.length < 2) throw new PlanSkip('timeline-single')
  const w = [...order]
  ;[w[0], w[1]] = [w[1], w[0]]
  return { ui: 'timeline', order: w }
}

function fillPlan(q, part, wrong) {
  const spec = part.answerSpec || {}
  const key = `${q.number}${part.label}`
  const blanks = (spec.blanks || []).map(String)
  const kinds = blanks.map((_, i) => (spec.kind && spec.kind[i]) || 'exact')
  if (spec.construction) {
    const base = Number(spec.construction.base) || 8
    if (!wrong) return { ui: 'fill', construction: true, base, values: blanks.map(String), kinds }
    const v0 = Number(blanks[0])
    const w0 = Number.isFinite(v0) ? String(v0 + 1) : `${blanks[0]} `
    return { ui: 'fill', construction: true, base, values: [w0, blanks[1] ?? '1'], kinds }
  }
  const slots = !!(spec.slots && spec.slots.length)
  const values = blanks.map((b, i) => {
    const kind = kinds[i]
    if (!wrong) {
      if (kind === 'formula') return String(b)
      if (kind === 'regex') {
        const v = sampleRegex(b, part.officialAnswer, i, spec.example && spec.example[i])
        if (v == null) throw new PlanSkip(`no-sample ${key}[${i}] ${b}`)
        return String(v)
      }
      return b
    }
    if (kind === 'formula') return wrongFormula(b, spec.rubric)
    if (kind === 'regex') {
      const v = wrongRegex(b, part.officialAnswer, i, spec.example && spec.example[i])
      if (v == null) throw new PlanSkip(`no-wrong-value ${key}[${i}] ${b}`)
      return v
    }
    if (kind === 'numeric') return wrongNumeric(b)
    if (kind === 'set') return '999991'
    return 'zzzqqq'
  })
  return { ui: 'fill', values, kinds, slots }
}

function selectPlan(part, wrong) {
  const sel = part.answerSpec.select || {}
  const opts = (sel.options || []).map(String)
  const accept = sel.accept || []
  const picks = []
  for (let i = 0; i < accept.length; i++) {
    const allowed = (accept[i] || []).flat().map(String)
    const idx = !wrong
      ? opts.findIndex(o => allowed.includes(o))
      : opts.findIndex(o => !allowed.includes(o))
    if (idx < 0) throw new PlanSkip(`${wrong ? 'no-wrong' : 'no-option'} select[${i}]`)
    picks.push(idx)
  }
  return { ui: 'select', picks, options: opts }
}

function gridFrame(spec) {
  const M = { top: 18, right: 28, bottom: 36, left: 38 }
  if (spec.overlay) {
    const width = spec.width ?? 400
    const height = width * (spec.y.max - spec.y.min) / (spec.x.max - spec.x.min)
    return { width, height, xOf: v => width * (v - spec.x.min) / (spec.x.max - spec.x.min), yOf: v => height * (spec.y.max - v) / (spec.y.max - spec.y.min) }
  }
  let plotW = (spec.width ?? 640) - M.left - M.right
  let plotH = spec.height ?? plotW * ((spec.y.max - spec.y.min) / (spec.x.max - spec.x.min))
  if (!spec.height && plotH > 420) {
    plotH = 420
    plotW = plotH * ((spec.x.max - spec.x.min) / (spec.y.max - spec.y.min))
  }
  const bottom = M.top + plotH
  return { width: plotW + M.left + M.right, height: bottom + M.bottom, xOf: v => M.left + ((v - spec.x.min) / (spec.x.max - spec.x.min)) * plotW, yOf: v => bottom - ((v - spec.y.min) / (spec.y.max - spec.y.min)) * plotH }
}
function assignTargets(start, expected) {
  const idx = expected.map((_, i) => i)
  let best = null
  const permute = (arr, k = 0) => {
    if (k === arr.length) {
      const ds = arr.map((ei, si) => [expected[ei][0] - start[si][0], expected[ei][1] - start[si][1]])
      const mx = ds.reduce((a, d) => a + d[0], 0) / ds.length
      const my = ds.reduce((a, d) => a + d[1], 0) / ds.length
      const cost = ds.reduce((a, d) => a + (d[0] - mx) ** 2 + (d[1] - my) ** 2, 0)
      if (!best || cost < best.cost) best = { cost, order: arr.slice() }
      return
    }
    for (let i = k; i < arr.length; i++) {
      ;[arr[k], arr[i]] = [arr[i], arr[k]]
      permute(arr, k + 1)
      ;[arr[k], arr[i]] = [arr[i], arr[k]]
    }
  }
  permute(idx)
  return start.map((s, si) => expected[best.order[si]])
}
function gridPlan(part, wrong) {
  const g = part.answerSpec.grid ?? (part.answerSpec.drawing?.mode === 'grid' ? part.answerSpec.drawing.grid : undefined) ?? {}
  const mode = g.mode || 'shape'
  const fs_ = part.figureSpec || {}
  const xs = fs_.x || { min: 0, max: 10, step: 1 }
  const ys = fs_.y || { min: 0, max: 10, step: 1 }
  if(g.drawing){
    const strokes=g.expectedRegions.map(s=>JSON.parse(s))
    const d=g.drawing
    // Exact boundary taps may land outside the SVG on narrow screens.
    const bad=d.kind==='prism' && xs.max-xs.min>=4 && ys.max-ys.min>=4
      ? ['rect',xs.min+1,ys.min+1,xs.min+2,ys.min+2]
      : d.column ? ['rect',d.column[0],0,d.column[1],1]
      : d.kind==='locate' ? ['R',1,1] : d.kind==='inequalities' ? ['R',4,5]
      : ['rect',xs.min,0,xs.min+xs.step,ys.step]
    return {ui:'grid',mode:'draw',strokes:wrong?(d.kind==='frequency'?[['scale',1],['rect',0,0,1,1]]:[bad]):strokes}
  }
  let pts = (g.expected || []).map(p => [Number(p[0]), Number(p[1])])
  if (!pts.length && ['shape', 'point', 'curve', 'line'].includes(mode)) {
    const m = String(part.officialAnswer || '').match(/\((-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\)/g) || []
    pts = m.map(s => s.slice(1, -1).split(',').map(Number))
  }
  const tol = Number(g.tolerance) || 0
  const snap = (v, mode_) => mode_ === 'shape' || mode_ === 'line' || mode_ === 'lines' ? Math.round(v * 2) / 2 : mode_ === 'point' ? Math.round(v * 10) / 10 : v
  const wrongPoint = (pt, avoid, opts = {}) => {
    const tol = Number(g.tolerance) || 0
    const xspan = (Number(xs.max) - Number(xs.min)) || 1
    const yspan = (Number(ys.max) - Number(ys.min)) || 1
    const xunit = Math.min(Number(xs.minor) || Number(xs.step) || 1, xspan)
    const yunit = Math.min(Number(ys.minor) || Number(ys.step) || 1, yspan)
    // Per-axis offset: needs to clear the tolerance, but must stay inside the
    // graph even when the range is tiny (e.g. 0..1) or one axis is coarse.
    const dx0 = Math.min(tol * 3 + xunit * 1.5 + xspan * 0.03, xspan * 0.35)
    const dy0 = Math.min(tol * 3 + yunit * 1.5 + yspan * 0.03, yspan * 0.35)
    const dirs = opts.dirs || [
      [0, dy0], [0, -dy0], [dx0, 0], [-dx0, 0],
      [dx0, dy0], [-dx0, -dy0], [dx0, -dy0], [-dx0, dy0],
      [0, dy0 * 2], [0, -dy0 * 2], [dx0 * 2, 0], [-dx0 * 2, 0],
    ]
    const farFrom = opts.farFrom || pts
    // mode=point with metric=axis grades per axis against (minor|step)/2.
    const axisMode = mode === 'point' && g.metric === 'axis' && fs_.type === 'grid'
    const tolX = axisMode ? (Number(xs.minor) || Number(xs.step) || 1) / 2 : tol
    const tolY = axisMode ? (Number(ys.minor) || Number(ys.step) || 1) / 2 : tol
    const dlist = opts.dirs || (axisMode
      ? (tolX / xspan <= tolY / yspan
        ? [[dx0, 0], [-dx0, 0], [0, dy0], [0, -dy0], [dx0, dy0], [-dx0, -dy0], [dx0 * 2, 0], [-dx0 * 2, 0]]
        : [[0, dy0], [0, -dy0], [dx0, 0], [-dx0, 0], [dx0, dy0], [-dx0, -dy0], [0, dy0 * 2], [0, -dy0 * 2]])
      : dirs)
    const isFar = (nx, ny, q) => axisMode
      ? (Math.abs(nx - q[0]) > tolX * 1.02 || Math.abs(ny - q[1]) > tolY * 1.02)
      : Math.hypot(nx - q[0], ny - q[1]) > tol * 1.25
    for (const [dx, dy] of dlist) {
      const nx = snap(pt[0] + dx, mode)
      const ny = snap(pt[1] + dy, mode)
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue
      if (nx < xs.min || nx > xs.max || ny < ys.min || ny > ys.max) continue
      if (nx === pt[0] && ny === pt[1]) continue
      if (avoid.some(p => p[0] === nx && p[1] === ny)) continue
      if (tol > 0 && farFrom.some(q => !isFar(nx, ny, q))) continue
      if (opts.validate && !opts.validate([nx, ny])) continue
      return [nx, ny]
    }
    throw new PlanSkip(opts.skipReason || 'no-wrong-point')
  }
  const distToLine = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const len = Math.hypot(dx, dy) || 1
    return Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / len
  }
  if (!wrong) {
    if (mode === 'shade') {
      const cells = (g.cells || []).map(c => [Number(c[0]), Number(c[1])])
      if (cells.length) return { ui: 'grid', mode: 'shade', clicks: cells.map(([cx, cy]) => [cx + 0.5, cy + 0.5]) }
      // count-only 规则（cells 未固定，如 0580_s26_12 Q7(b)/Q21(a)）：任意 count 个合法格
      if (Number(g.count) > 0) {
        const blocked = new Set((g.blocked || []).map(c => `${c[0]},${c[1]}`))
        const avail = []
        for (let x = Math.ceil(xs.min); x < Math.floor(xs.max); x++) for (let y = Math.ceil(ys.min); y < Math.floor(ys.max); y++)
          if (!blocked.has(`${x},${y}`)) avail.push([x, y])
        if (avail.length < Number(g.count)) throw new PlanSkip('shade-count-too-few')
        return { ui: 'grid', mode: 'shade', clicks: avail.slice(0, Number(g.count)).map(([x, y]) => [x + 0.5, y + 0.5]) }
      }
      throw new PlanSkip('shade-no-cells')
    }
    if (mode === 'region') {
      const regions = g.regions || []
      const want = g.expectedRegions || []
      const clicks = want.map(id => {
        const r = regions.find(x => x.id === id)
        if (!r) throw new PlanSkip(`region-missing ${id}`)
        return [r.points.reduce((s, p) => s + p[0], 0) / r.points.length, r.points.reduce((s, p) => s + p[1], 0) / r.points.length]
      })
      if (!clicks.length) throw new PlanSkip('region-empty')
      return { ui: 'grid', mode: 'region', clicks }
    }
    if (mode === 'lines') {
      // Constraint-drawn answers (a radius / diameter / right triangle on a
      // circle) have no fixed `lines` key: the answer is any segment that
      // satisfies the geometric rule. Build the same one-click example the
      // importer stores as `payload.answer` so the positive pass can draw it.
      let lines = g.lines || []
      if (!lines.length && g.onCircle) {
        const [cx, cy] = g.onCircle.centre
        const r = Number(g.onCircle.r) || 0
        if (mode === 'lines' && g.radius) lines = [[[cx, cy], [cx + r, cy]]]
        else if (mode === 'lines' && g.rightTriangle) lines = [[[cx - r, cy], [cx, cy + r]], [[cx, cy + r], [cx + r, cy]], [[cx + r, cy], [cx - r, cy]]]
        else if (mode === 'lines' && g.through) lines = [[[cx - r, cy], [cx + r, cy]]]
      }
      if (!lines.length) throw new PlanSkip('lines-empty')
      const clicks = []
      for (const [a, b] of lines) { clicks.push([Number(a[0]), Number(a[1])]); clicks.push([Number(b[0]), Number(b[1])]) }
      return { ui: 'grid', mode: 'lines', clicks }
    }
    if (mode === 'shape' && Array.isArray(g.start) && g.start.length) {
      if (!pts.length) throw new PlanSkip('shape-no-expected')
      return { ui: 'grid', mode: 'shape-drag', start: g.start.map(p => [Number(p[0]), Number(p[1])]), targets: assignTargets(g.start.map(p => [Number(p[0]), Number(p[1])]), pts) }
    }
    if (!pts.length) throw new PlanSkip(`${mode}-no-points`)
    if (mode === 'shape' && pts.length < 2) throw new PlanSkip('shape-too-few-points')
    return { ui: 'grid', mode: 'clicks', clicks: pts }
  }
  // wrong plans
  if (mode === 'shade') {
    const blocked = new Set((g.blocked || []).map(c => `${c[0]},${c[1]}`))
    // count-only 规则：错例 = 涂 count-1 个合法格（不足提交门槛则退为一样多但类别错）
    if (!(g.cells || []).length && Number(g.count) > 0) {
      const avail = []
      for (let x = Math.ceil(xs.min); x < Math.floor(xs.max); x++) for (let y = Math.ceil(ys.min); y < Math.floor(ys.max); y++)
        if (!blocked.has(`${x},${y}`)) avail.push([x, y])
      return { ui: 'grid', mode: 'shade', clicks: avail.slice(0, Math.max(1, Number(g.count) - 1)).map(([x, y]) => [x + 0.5, y + 0.5]) }
    }
    const have = new Set((g.cells || []).map(c => `${c[0]},${c[1]}`))
    for (let x = Math.ceil(xs.min); x < Math.floor(xs.max); x++) {
      for (let y = Math.ceil(ys.min); y < Math.floor(ys.max); y++) {
        if (have.has(`${x},${y}`) || blocked.has(`${x},${y}`)) continue
        return { ui: 'grid', mode: 'shade', clicks: [[x + 0.5, y + 0.5]] }
      }
    }
    throw new PlanSkip('shade-no-wrong-cell')
  }
  if (mode === 'region') {
    const regions = g.regions || []
    const want = g.expectedRegions || []
    const ctr = r => [r.points.reduce((s, p) => s + p[0], 0) / r.points.length, r.points.reduce((s, p) => s + p[1], 0) / r.points.length]
    const wantSet = new Set(want)
    const r = regions.find(x => !wantSet.has(x.id))
    if (r) return { ui: 'grid', mode: 'region', clicks: [ctr(r)] }
    // Every clickable polygon is expected (the student clicks the tiles that
    // form the answer): a strict non-empty subset is complete but wrong.
    if (want.length > 1) {
      const clicks = want.slice(0, -1).map(id => {
        const rr = regions.find(x => x.id === id)
        if (!rr) throw new PlanSkip(`region-missing ${id}`)
        return ctr(rr)
      })
      return { ui: 'grid', mode: 'region', clicks }
    }
    // One clickable region and it is the answer: the UI has no wrong complete
    // answer (empty selection is incomplete), so NEG is not reachable.
    throw new PlanSkip('region-single-option')
  }
  if (mode === 'lines') {
    let raw = g.lines || []
    if (!raw.length && g.onCircle) {
      const [cx, cy] = g.onCircle.centre
      const r = Number(g.onCircle.r) || 0
      if (g.radius) raw = [[[cx, cy], [cx + r, cy]]]
      else if (g.rightTriangle) raw = [[[cx - r, cy], [cx, cy + r]], [[cx, cy + r], [cx + r, cy]], [[cx + r, cy], [cx - r, cy]]]
      else if (g.through) raw = [[[cx - r, cy], [cx + r, cy]]]
    }
    const lines = raw.map(([a, b]) => [[Number(a[0]), Number(a[1])], [Number(b[0]), Number(b[1])]])
    if (!lines.length) throw new PlanSkip('lines-empty')
    const avoid = lines.flat()
    const tol = Number(g.tolerance) || 0
    const [la, lb] = lines[0]
    const len = Math.hypot(lb[0] - la[0], lb[1] - la[1]) || 1
    const nx = -(lb[1] - la[1]) / len, ny = (lb[0] - la[0]) / len
    const step = Math.max(Number(xs.step) || 1, Number(ys.step) || 1)
    const d = Math.max(step * 2, 2 * tol + 3)
    const perp = [[nx * d, ny * d], [-nx * d, -ny * d], [nx * d * 2, ny * d * 2], [-nx * d * 2, -ny * d * 2]]
    // The moved endpoint must put the new line clearly off the expected line
    // (moving ALONG the line keeps it collinear and therefore still marked right).
    const validate = p => distToLine(p, la, lb) > tol + 1 && distToLine(p, la, lb) > 0
    const np = wrongPoint(la, avoid, { dirs: perp, validate })
    lines[0][0] = np
    const clicks = []
    for (const [a, b] of lines) { clicks.push(a); clicks.push(b) }
    return { ui: 'grid', mode: 'lines', clicks }
  }
  if (mode === 'shape' && Array.isArray(g.start) && g.start.length) {
    const start = g.start.map(p => [Number(p[0]), Number(p[1])])
    const targets = assignTargets(start, pts)
    const avoid = pts.concat(targets)
    let bad = null
    try { bad = wrongPoint(targets[0], avoid) } catch {}
    if (!bad) {
      // 高密度/tolerance 大时找不到「够远」的点：任取网格内不在 avoid 的一个格点
      outer: for (let dx = 1; dx <= 6; dx++) for (const dy of [-3, 3, -4, 4, -2, 2, -1, 1, 0]) {
        const nx = targets[0][0] + dx, ny = targets[0][1] + dy
        if (nx < xs.min || nx > xs.max || ny < ys.min || ny > ys.max) continue
        if (avoid.some(p => p[0] === nx && p[1] === ny)) continue
        bad = [nx, ny]; break outer
      }
    }
    if (!bad) throw new PlanSkip('shape-no-wrong-target')
    targets[0] = bad
    return { ui: 'grid', mode: 'shape-drag', start, targets }
  }
  if (!pts.length) throw new PlanSkip(`${mode}-no-points`)
  if (mode === 'curve') {
    // Dropping a plotted point is complete (>= 3 points) but no longer traces
    // the full curve; moving a single point along the curve risks staying
    // inside the tolerance of the neighbouring point.
    if (pts.length < 4) throw new PlanSkip('curve-too-few-points')
    return { ui: 'grid', mode: 'clicks', clicks: pts.slice(1) }
  }
  if (mode === 'line' && pts.length === 2) {
    // Grading checks the drawn segment against the expected line's tolerance
    // band (plus span/direction when fullSpan). Moving an endpoint ALONG the
    // line keeps it inside the band, so draw a segment that sits clearly
    // outside the band: pick two snapped lattice points with perpendicular
    // distance > tolerance from the expected line.
    const [a, b] = pts
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const len = Math.hypot(dx, dy) || 1
    const off = p => Math.abs(dy * (p[0] - a[0]) - dx * (p[1] - a[1])) / len
    const need = tol * 1.05 + 0.01
    // Keep both endpoints strictly inside the plotting area: a click on the
    // exact min/max edge can be rejected by the grid (answer stays incomplete).
    // Fall back to the full range only when the interior has too few points.
    const collect = pad => {
      const out = []
      for (let x = Math.ceil(xs.min * 2) / 2 + pad; x <= xs.max - pad + 1e-9; x += 0.5) {
        for (let y = Math.ceil(ys.min * 2) / 2 + pad; y <= ys.max - pad + 1e-9; y += 0.5) {
          const p = [x, y]
          if (off(p) > need) out.push(p)
        }
      }
      return out
    }
    let cand = collect(0.5)
    if (cand.length < 2) cand = collect(0)
    if (cand.length >= 2) {
      const p1 = cand[0]
      let p2 = cand[1], best = 0
      for (const c of cand) {
        const d = (c[0] - p1[0]) ** 2 + (c[1] - p1[1]) ** 2
        if (d > best) { best = d; p2 = c }
      }
      if (best > 0) return { ui: 'grid', mode: 'clicks', clicks: [p1, p2] }
    }
    // Band covers the whole graph: shorten the segment so it stops covering
    // the expected span (fullSpan) or loses the parallel direction.
    const half = v => Math.round(v * 2) / 2
    const at = t => [half(a[0] + dx * t), half(a[1] + dy * t)]
    const p1 = at(0.3), p2 = at(0.7)
    if ((p1[0] === p2[0] && p1[1] === p2[1])) throw new PlanSkip('line-too-short')
    return { ui: 'grid', mode: 'clicks', clicks: [p1, p2] }
  }
  const avoid = pts.slice()
  const wrongPts = pts.map(p => [p[0], p[1]])
  wrongPts[0] = wrongPoint(pts[0], avoid)
  return { ui: 'grid', mode: 'clicks', clicks: wrongPts }
}

function vennPlan(part, wrong, payload) {
  const src = payload ?? part.answerSpec.venn ?? {}
  const want = (src.expected || []).map(String)
  if (!want.length) throw new PlanSkip('venn-empty')
  const sets = part.figureSpec?.sets === 3 ? 3 : 2
  if (!wrong) return { ui: 'venn', sets, clicks: want }
  // wrong pass: any single region outside the expected set (0580_s25_43 q17(a)
  // is a 3-set figure, so the old 2-set point table clicked the centre = 'abc'
  // instead of 'ab' and graded a perfect answer as 0)
  const order = sets === 3 ? ['ab', 'a', 'b', 'abc', 'ac', 'bc', 'c', 'out'] : ['ab', 'a', 'b', 'out']
  if(src.captions)return {ui:'venn',sets,clicks:['0:out','1:out']}
  const w = order.find(k => !want.includes(k))
  if (!w) throw new PlanSkip('venn-all-regions-expected')
  return { ui: 'venn', sets, clicks: [w] }
}

function transformPlan(part, wrong) {
  const t = part.answerSpec.transform || {}
  if (!wrong) return { ui: 'transform', value: t }
  const v = { ...t }
  if (t.type === 'translation') {
    v.vector = [Number(t.vector[0]) + 1, Number(t.vector[1])]
  } else if (t.type === 'enlargement') {
    const s = String(t.scale)
    if (s.includes('/')) {
      const [a, b] = s.split('/').map(Number)
      v.scale = Number.isFinite(a) && Number.isFinite(b) ? `${a + 1}/${b}` : '2'
    } else {
      const n = Number(s)
      v.scale = String(Number.isFinite(n) ? n + 1 : 2)
    }
  } else if (t.type === 'rotation') {
    const angle = [90, 180, 270].find(a => a !== Number(t.angle)) ?? 90
    v.angle = angle
    if (angle !== 180) v.direction = t.direction === 'cw' ? 'ccw' : 'cw'
    else delete v.direction
  } else if (t.type === 'reflection') {
    const line = String(t.line || '')
    const m = line.match(/^(.*?=)\s*(.*)$/)
    if (m) {
      const rhs = m[2].trim()
      const num = Number(rhs)
      const wrongRhs = Number.isFinite(num) ? String(num === 0 ? 1 : -num) : (/^[xy]$/.test(rhs) ? `-${rhs}` : `${rhs}+1`)
      v.line = `${m[1].trim()} ${wrongRhs}`
    } else v.line = `${line} + 1`
  } else throw new PlanSkip(`unknown transform ${t.type}`)
  return { ui: 'transform', value: v }
}

function multipleChoicePlan(part, wrong) {
  const mc = part.answerSpec.multipleChoice || {}
  const answers = [...new Set((mc.answers || []).map(Number))].sort((a, b) => a - b)
  if (!answers.length) throw new PlanSkip('mc-no-answers')
  if (!wrong) return { ui: 'multipleChoice', picks: answers }
  const opts = mc.options || []
  const idx = opts.map((_, i) => i).find(i => !answers.includes(i))
  if (idx == null) throw new PlanSkip('mc-no-wrong-option')
  return { ui: 'multipleChoice', picks: [idx] }
}

function dialPlan(part, wrong, payload) {
  const dl = payload ?? part.answerSpec.dial ?? {}
  const expected = (dl.expected || []).map(Number)
  if (!expected.length) throw new PlanSkip('dial-empty')
  const base = { ui: 'dial', cx: Number(dl.cx), cy: Number(dl.cy), r: Number(dl.r), figureSpec: part.figureSpec }
  if (!wrong) return { ...base, angles: expected }
  const tol = Number(dl.tolerance ?? 2)
  const cands = []
  for (let a = 0; a < 360; a++) if (expected.every(e => circDist(a, e) > tol + 3)) cands.push(a)
  const picked = []
  for (const a of cands) {
    if (picked.every(p => circDist(a, p) > 8)) picked.push(a)
    if (picked.length === expected.length) break
  }
  if (picked.length < expected.length) throw new PlanSkip('dial-no-wrong-angles')
  return { ...base, angles: picked }
}

function hotspotPlan(part, wrong, payload) {
  const h = payload ?? part.answerSpec.hotspot ?? {}
  const regions = h.regions || []
  const variants = (h.anyOf?.length ? [h.expected || [], ...h.anyOf] : [h.expected || []]).filter(v => v.length)
  const pick = (h.expected && h.expected.length) ? h.expected : (h.anyOf?.[0] || [])
  if (!pick.length) throw new PlanSkip('hotspot-no-expected')
  const ids = regions.map(r => r.id)
  if (!wrong) return { ui: 'hotspot', picks: pick, regions }
  if (h.mode === 'line') {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const cand = [ids[i], ids[j]]
        const matches = variants.some(v => v.length === cand.length && v.every(x => cand.includes(x)))
        if (!matches) return { ui: 'hotspot', picks: cand, regions }
      }
    }
    throw new PlanSkip('hotspot-line-no-wrong')
  }
  const accepted = new Set(variants.flat())
  const wrongId = ids.find(id => !accepted.has(id))
  if (wrongId) return { ui: 'hotspot', picks: [wrongId], regions }
  // Every region is accepted somewhere (e.g. anyOf lists every single region):
  // a strict subset of an accepted multi-region variant is complete but wrong.
  const v0 = variants.find(v => v.length > 1)
  if (v0) {
    for (let drop = 0; drop < v0.length; drop++) {
      const sub = v0.filter((_, i) => i !== drop)
      const hit = variants.some(v => v.length === sub.length && [...v].sort().every((k, i) => k === [...sub].sort()[i]))
      if (!hit) return { ui: 'hotspot', picks: sub, regions }
    }
  }
  // Every single region is accepted but no multi-region variant is: clicking
  // two accepted regions is complete and not in anyOf.
  const singles = ids.filter(id => accepted.has(id))
  for (let i = 0; i < singles.length; i++) {
    for (let j = i + 1; j < singles.length; j++) {
      const cand = [singles[i], singles[j]]
      const matches = variants.some(v => v.length === cand.length && v.every(x => cand.includes(x)))
      if (!matches) return { ui: 'hotspot', picks: cand, regions }
    }
  }
  throw new PlanSkip('hotspot-all-complete-answers-correct')
}

function numberlinePlan(part, wrong, payload) {
  const n = payload ?? part.answerSpec.numberline ?? {}
  const okOpts = { min: Number(n.min), max: Number(n.max), step: Number(n.step) || 1 }
  if (!wrong) return { ui: 'numberline', value: { from: Number(n.from), to: Number(n.to), left: n.left ?? 'closed', right: n.right ?? 'closed' }, opts: okOpts }
  const wantFrom = Number(n.from)
  const wantTo = Number(n.to)
  const vals = []
  const step = okOpts.step
  for (let v = okOpts.min; v <= okOpts.max + 1e-9; v += step) vals.push(Number(v.toFixed(6)))
  let pair = null
  for (let i = 0; i < vals.length && !pair; i++) {
    for (let j = i + 1; j < vals.length && !pair; j++) {
      if (vals[i] === wantFrom && vals[j] === wantTo) continue
      pair = [vals[i], vals[j]]
    }
  }
  if (!pair) throw new PlanSkip('numberline-no-wrong-pair')
  return { ui: 'numberline', value: { from: pair[0], to: pair[1], left: 'closed', right: 'closed' }, opts: okOpts }
}

// A flashcard drawing answer (`answerSpec.drawing`) keeps the old per-mode
// payload under `drawing.<mode>`; lift it back so the plan helpers read one shape.
function drawingSpec(part) {
  const d = part.answerSpec?.drawing
  if (!d?.mode) return null
  return d[d.mode] || {}
}

function makePlan(q, part, wrong) {
  const spec = part.answerSpec || {}
  const draw = drawingSpec(part)
  const isSelf = spec.self === true && !isAiPart(part)
  if (isSelf) {
    const text = wrong ? 'This is a deliberately incorrect answer 999991.' : (String(part.officialAnswer || '').trim() || 'Worked solution (self-assessment).')
    return { ui: 'self', text, manual: true }
  }
  if (spec.timeline) return timelinePlan(part, wrong)
  if (spec.select) return selectPlan(part, wrong)
  if (spec.multipleChoice) return multipleChoicePlan(part, wrong)
  if (spec.blanks || spec.kind) return fillPlan(q, part, wrong)
  // 2026-12-31 统一 answerSpec.drawing：把 grid/venn/transform/... 子模式还原给 plan
  if (spec.drawing && typeof spec.drawing === 'object') {
    const d = spec.drawing
    if (d.mode === 'grid' && d.grid) return gridPlan({ answerSpec: { drawing: { mode: 'grid', grid: d.grid } }, figureSpec: part.figureSpec, officialAnswer: part.officialAnswer }, wrong)
    if (d.mode === 'venn' && d.venn) return vennPlan({ ...part, answerSpec: { venn: d.venn } }, wrong)
    if (d.mode === 'dial' && d.dial) return dialPlan({ ...part, answerSpec: { dial: d.dial } }, wrong)
    if (d.mode === 'hotspot' && d.hotspot) return hotspotPlan({ ...part, answerSpec: { hotspot: d.hotspot } }, wrong)
    if (d.mode === 'numberline' && d.numberline) return numberlinePlan({ ...part, answerSpec: { numberline: d.numberline } }, wrong)
    if (d.mode === 'transform' && d.transform) return transformPlan({ ...part, answerSpec: { transform: d.transform } }, wrong)
  }
  if (spec.grid || spec.drawing?.mode === 'grid') return gridPlan(part, wrong)
  if (draw) {
    const mode = spec.drawing.mode
    if (mode === 'venn') return vennPlan(part, wrong, draw)
    if (mode === 'dial') return dialPlan(part, wrong, draw)
    if (mode === 'hotspot') return hotspotPlan(part, wrong, draw)
    if (mode === 'numberline') return numberlinePlan(part, wrong, draw)
  }
  if (spec.venn) return vennPlan(part, wrong)
  if (spec.transform) return transformPlan(part, wrong)
  if (spec.dial) return dialPlan(part, wrong)
  if (spec.hotspot) return hotspotPlan(part, wrong)
  if (spec.numberline) return numberlinePlan(part, wrong)
  throw new Error(`unknown answerSpec ${JSON.stringify(Object.keys(spec))}`)
}

// ---------- dry run ----------
if (DRY) {
  const problems = []
  const wrongSkips = []
  let total = 0, manual = 0, llmPartsDry = 0, wrongSkipped = 0
  for (const q of paper.questions) {
    if (ONLY_Q.length && !ONLY_Q.includes(String(q.number))) continue
    for (const part of q.parts) {
      total++
      const key = `${q.number}${part.label}`
      const spec = part.answerSpec || {}
      if (isAiPart(part)) { llmPartsDry++; continue }
      if (spec.self) manual++
      for (const mode of DO_WRONG ? [false, true] : [false]) {
        try {
          const plan = makePlan(q, part, mode)
          if (mode === false && plan.ui === 'fill') {
            plan.values.forEach((v, i) => { if (v == null || String(v).trim() === '') problems.push({ key, mode: 'pos', err: `empty value [${i}]` }) })
          }
          if (mode === false && (plan.ui === 'select')) {
            if (plan.picks.some(i => !Number.isInteger(i) || i < 0)) problems.push({ key, mode: 'pos', err: 'bad select pick' })
          }
        } catch (e) {
          if (e instanceof PlanSkip && mode === true) { wrongSkipped++; wrongSkips.push({ key, reason: e.message }); continue }
          if (e instanceof PlanSkip) { problems.push({ key, mode: 'pos', err: e.message }); continue }
          problems.push({ key, mode: mode ? 'neg' : 'pos', err: String(e?.message || e).slice(0, 160) })
        }
      }
    }
  }
  const summary = { pid: PID, dry: true, total, manual, llmPartsDry, wrongSkipped, wrongSkips: wrongSkips.slice(0, 40), problems: problems.length, sample: problems.slice(0, 40) }
  console.log(JSON.stringify(summary, null, 1))
  process.exit(problems.length ? 1 : 0)
}

// ---------- browser ----------
const { chromium } = await import('@playwright/test')
const COOKIE_FILE = process.env.QA_COOKIE
if (!COOKIE_FILE || !fs.existsSync(COOKIE_FILE)) { console.error('QA_COOKIE (Netscape cookie jar) is required'); process.exit(2) }
const session = fs.readFileSync(COOKIE_FILE, 'utf8').split('\n').find(l => l.includes('\tsession\t')).split('\t').pop()
if (!session) { console.error('no session cookie in cookie jar'); process.exit(2) }

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext(TOUCH
  ? { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }
  : { viewport: { width: 1440, height: 1200 } })
await ctx.addCookies([{ name: 'session', value: session, url: BASE }])
const page = await ctx.newPage()
page.setDefaultTimeout(12000)
const errors = []
const isNoiseUrl = u => /\/node_modules\/\.cache\/|\/sounds\/|\/favicon\.ico/.test(u)
page.on('console', m => {
  if (m.type() !== 'error') return
  const text = m.text().slice(0, 200)
  // The generic 404 line duplicates the URL captured by the response handler,
  // and missing dev sound assets are unrelated to the question controls.
  if (/^Failed to load resource/.test(text)) return
  if (/plonk\.wav|favicon\.ico/.test(text)) return
  errors.push(text)
})
page.on('pageerror', e => errors.push('pageerror:' + e.message.slice(0, 200)))
page.on('response', r => { if (r.status() >= 400 && !isNoiseUrl(r.url())) errors.push(`http-${r.status()} ${r.url().replace(BASE, '').slice(0, 160)}`) })
const responses = []
const localGrade = LOCAL && (await import('./local_grade.mjs')).localGrade
const items = LOCAL && JSON.parse(fs.readFileSync(LOCAL, 'utf8'))
await page.route('**/api/igclass/answer', async route => {
  const reqBody = JSON.parse(route.request().postData() || '{}')
  if (LOCAL) {
    try {
      const body = localGrade(items, reqBody)
      responses.push({ reqBody, status: 200, body })
      return await route.fulfill({ json: body })
    } catch (error) {
      errors.push(String(error))
      responses.push({ reqBody, status: 422, body: {} })
      return await route.fulfill({ status: 422, json: {} })
    }
  }
  const resp = await route.fetch()
  const text = await resp.text()
  let body = null
  try { body = JSON.parse(text) } catch {}
  responses.push({ reqBody, status: resp.status(), body })
  await route.fulfill({ response: resp, body: text })
})

const url = `${BASE}/paper-check/${SLUG}/${PID}`
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => {
  const app = document.querySelector('#__nuxt')?.__vue_app__
  return app && !app.config.globalProperties.$nuxt?.isHydrating
}, null, { timeout: 120000 })
await page.waitForTimeout(600)

// 2026-12-31：paper-check 现为单题视图（[data-active-question] + hash 切题），
// 不再有 section#q-N。这里按 hash 切题，等 active。若页面仍是旧的滚动视图
// （有 section#q-N），下面的 ensureQuestion 直接返回、走旧选择器。
const SINGLE_VIEW = await page.locator('[data-active-question]').count() > 0
async function ensureQuestion(qn) {
  if (!SINGLE_VIEW) return
  const cur = await page.evaluate(() => document.querySelector('[data-active-question]')?.getAttribute('data-active-question') ?? '')
  if (String(cur) === String(qn)) return
  await page.evaluate(n => { if (location.hash !== '#' + n) location.hash = '#' + n }, qn).catch(() => {})
  const ok = await page.waitForFunction(n => document.querySelector('[data-active-question]')?.getAttribute('data-active-question') === String(n), qn, { timeout: 8000 }).then(() => true).catch(() => false)
  if (!ok) {
    await page.goto(`${url}#${qn}`, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {})
    await page.waitForFunction(n => document.querySelector('[data-active-question]')?.getAttribute('data-active-question') === String(n), qn, { timeout: 30000 }).catch(() => {})
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-active-question]')
    if (!el) return false
    if ((el.innerText || '').trim().length < 5) return false
    if ([...el.querySelectorAll('img')].some(i => !i.complete || i.naturalWidth === 0)) return false
    return true
  }, null, { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(250)
}

const activate = TOUCH ? 'tap' : 'click'
const tapAt = (x, y) => TOUCH ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)
async function clickFormula(mf, text, key) {
  await mf.scrollIntoViewIfNeeded()
  await mf[activate]({ timeout: 5000 })
  await page.waitForTimeout(100)
  // Simple calculator-style expressions can be typed on the keyboard; LaTeX
  // constructs (\frac, \sqrt, braces, multiple terms after a root) are
  // ambiguous when typed as ASCII, so write the canonical LaTeX into the
  // MathLive field and fire the input/change events the component listens to.
  const simple = /^[0-9a-zA-Z+\-*.^ ]+$/.test(text) && !/sqrt/i.test(text)
  let how = 'type'
  if (simple) {
    await page.keyboard.type(text, { delay: 18 })
  } else {
    how = 'latex'
    await mf.evaluate((el, v) => {
      el.value = v
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, text)
  }
  await page.waitForTimeout(120)
  const val = await mf.evaluate(el => el.value ?? '')
  if (!val) throw new Error(`math-field empty after ${how} ${key} (${text})`)
  console.log(`   math-field ${key}: ${how}=${JSON.stringify(text)} value=${JSON.stringify(val)}`)
}
async function dragGridPoint(grid, frame, from, to) {
  const svg = grid.locator('svg.igclass-grid__layer')
  await centerScroll(svg)
  const box = await svg.boundingBox()
  if (!box) throw new Error('grid has no bbox')
  const map = p => [box.x + frame.xOf(p[0]) * box.width / frame.width, box.y + frame.yOf(p[1]) * box.height / frame.height]
  const [sx, sy] = map(from)
  const [tx, ty] = map(to)
  await page.mouse.move(sx, sy)
  await page.mouse.down()
  await page.mouse.move((sx + tx) / 2, (sy + ty) / 2, { steps: 4 })
  await page.mouse.move(tx, ty, { steps: 4 })
  await page.waitForTimeout(70)
  await page.mouse.up()
  await page.waitForTimeout(110)
}
async function clickGridPoint(grid, frame, x, y) {
  const svg = grid.locator('svg.igclass-grid__layer')
  // Re-scroll before every click: submitting/collapsing the result block moves
  // the grid (often above the viewport), and mouse.click uses viewport coords.
  await centerScroll(svg)
  const box = await svg.boundingBox()
  if (!box) throw new Error('grid has no bbox')
  if (box.y + box.height < 0 || box.y > 1190) throw new Error(`grid off-screen after scroll (y=${Math.round(box.y)})`)
  await tapAt(box.x + frame.xOf(x) * box.width / frame.width, box.y + frame.yOf(y) * box.height / frame.height)
  await page.waitForTimeout(70)
}

// Center the element vertically in the viewport before coordinate clicks: the
// app's sticky header / floating buttons overlap the top of the viewport and
// would swallow clicks aimed at the top edge of a grid or stage.
async function centerScroll(loc) {
  await loc.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest' })).catch(() => {})
  await page.waitForTimeout(70)
}

// Click targets per Venn geometry (igclassVennGeometry in useIgclassFigure.ts):
// 2 sets -> 560x320 (cy 168, r 108, centres 220.6/339.4), 3 sets -> 560x452
// (cy 165, r 120, centres A(205.6,165) B(354.4,165) C(280,291)).
const VENN_GEO = {
  2: { width: 560, height: 320, pts: { a: [200, 168], b: [360, 168], ab: [280, 168], out: [20, 20] } },
  3: { width: 560, height: 452, pts: { a: [140, 150], b: [420, 150], c: [280, 351], ab: [280, 105], ac: [240, 230], bc: [320, 230], abc: [280, 200], out: [20, 20] } }
}

async function fillControls(card, q, part, plan) {
  const spec = part.answerSpec || {}
  if (plan.ui === 'timeline') console.log(`   timeline ${q.number}${part.label} order=${JSON.stringify(plan.order)}`)
  if (plan.ui === 'timeline') {
    const orderNow = async () => await card.locator('[data-orig]').evaluateAll(els => els.map(e => Number(e.getAttribute('data-orig'))))
    for (let i = 0; i < plan.order.length; i++) {
      const cur = await orderNow()
      const j = cur.indexOf(plan.order[i])
      if (j < 0 || j === i) continue
      const rows = card.locator('[data-orig]')
      if (TOUCH) await centerScroll(rows.first().locator('..'))
      const sb = await rows.nth(j).boundingBox()
      const dbx = await rows.nth(i).boundingBox()
      if (!sb || !dbx) throw new Error(`timeline row missing ${q.number}${part.label}`)
      const sx = sb.x + sb.width / 2
      const sy = sb.y + sb.height * 0.4
      const ey = dbx.y + dbx.height * 0.4 + (j > i ? -2 : 2)
      if (TOUCH) {
        const session = await ctx.newCDPSession(page)
        try {
          for (let step = 0; step <= 12; step++) {
            await session.send('Input.dispatchTouchEvent', {
              type: step ? 'touchMove' : 'touchStart',
              touchPoints: [{ x: sx, y: sy + (ey - sy) * step / 12 }],
            })
            await page.waitForTimeout(28)
          }
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } finally { await session.detach() }
      } else {
        await page.mouse.move(sx, sy)
        await page.mouse.down()
        await page.mouse.move(sx, sy + (ey - sy) / 2, { steps: 4 })
        await page.mouse.move(sx, ey, { steps: 4 })
        await page.mouse.up()
      }
      await page.waitForTimeout(220)
    }
    return
  }

  if (plan.ui === 'grid') console.log(`   grid ${q.number}${part.label} mode=${plan.mode} clicks=${JSON.stringify((plan.clicks || []).slice(0, 6))}`)
  if (plan.ui === 'dial') console.log(`   dial ${q.number}${part.label} angles=${JSON.stringify(plan.angles)}`)
  if (plan.ui === 'fill') {
    if (plan.construction) {
      const ins = card.locator('input[inputmode="decimal"]')
      await ins.nth(0).fill(String(plan.values[0]))
      await ins.nth(1).fill(String(plan.values[1]))
      await page.waitForTimeout(180)
      const svg = card.locator('svg.igclass-compass')
      const ac = Number(plan.values[0]) || 8
      const bc = Number(plan.values[1]) || 8
      const base = Number(plan.base) || 8
      const cx = await svg.evaluate((el, [ac_, bc_, base_]) => {
        const x = (ac_ * ac_ + base_ * base_ - bc_ * bc_) / (2 * base_)
        const y = Math.sqrt(Math.max(0, ac_ * ac_ - x * x))
        const m = el.getScreenCTM()
        const p = new DOMPoint(x, -y).matrixTransform(m)
        return { x: p.x, y: p.y }
      }, [ac, bc, base])
      await tapAt(cx.x, cx.y)
      await page.waitForTimeout(180)
      return
    }
    // Math courses render numeric, regex and slot answers with MathLive too.
    const fields = card.locator('math-field:visible, input[type="text"]:visible, input:not([type]):visible')
    await fields.first().waitFor({ state: 'visible', timeout: 4000 })
    const count = await fields.count()
    if (count !== plan.values.length) throw new Error(`found ${count} fields for ${plan.values.length} blanks`)
    for (const [i, value] of plan.values.entries()) {
      const field = fields.nth(i)
      if (await field.evaluate(el => el.localName === 'math-field'))
        await clickFormula(field, String(value), `${q.number}${part.label}`)
      else await field.fill(String(value))
    }
    return
  }
  if (plan.ui === 'select') {
    for (let i = 0; i < plan.picks.length; i++) {
      const rs = card.locator('.igclass-rselect')
      if ((await rs.count()) <= i) throw new Error(`select control ${i} missing`)
      await rs.nth(i)[activate]()
      await page.waitForTimeout(120)
      const opt = page.locator('.igclass-rselect__option').nth(plan.picks[i])
      if (!(await opt.count())) throw new Error(`select option ${plan.picks[i]} missing`)
      await opt[activate]()
      await page.waitForTimeout(120)
    }
    return
  }
  if (plan.ui === 'grid') {
    const g = spec.grid ?? (spec.drawing?.mode === 'grid' ? spec.drawing.grid : undefined) ?? {}
    const fs_ = part.figureSpec || {}
    const frame = gridFrame({ x: fs_.x, y: fs_.y, width: fs_.width, height: fs_.height, overlay: fs_.overlay })
    const grid = card.locator('.igclass-grid').first()
    await grid.scrollIntoViewIfNeeded()
    await page.waitForTimeout(180)
    if (plan.mode === 'shape-drag') {
      for (let i = 0; i < plan.targets.length; i++) await dragGridPoint(grid, frame, plan.start[i], plan.targets[i])
      return
    }
    if(plan.mode==='draw'){
      for(const [tool,...coords] of plan.strokes){
        if(tool==='scale'){await grid.locator('select').selectOption(String(coords[0]));continue}
        const select=grid.locator('[data-tool="'+tool+'"]')
        if(await select.count())await select[activate]()
        if(g.drawing.column)coords.splice(0,4,(coords[0]+coords[2])/2,coords[3])
        while(coords.length)await clickGridPoint(grid,frame,...coords.splice(0,2))
      }
      return
    }
    for (const [x, y] of plan.clicks) await clickGridPoint(grid, frame, x, y)
    if (g.mode === 'point' && g.labels?.length === plan.clicks.length) {
      for (const [i, point] of plan.clicks.entries()) {
        await grid.locator('.igclass-grid__bar button').first()[activate]()
        await clickGridPoint(grid, frame, ...point)
        const field = grid.locator('.igclass-grid__label-editor input')
        await field.fill(g.labels[i])
        await field.press('Enter')
      }
    }
    await page.waitForTimeout(100)
    return
  }
  if (plan.ui === 'venn') {
    const vg = VENN_GEO[plan.sets] || VENN_GEO[2]
    for (const raw of plan.clicks) {
      const [index,key]=raw.includes(':')?raw.split(':'):['0',raw]
      const stage = card.locator('.igclass-venn__stage').nth(Number(index))
      await centerScroll(stage)
      const box = await stage.boundingBox()
      if (!box) throw new Error('venn stage missing')
      const pt = vg.pts[key] || [280, 168]
      await tapAt(box.x + pt[0] / vg.width * box.width, box.y + pt[1] / vg.height * box.height)
      await page.waitForTimeout(160)
    }
    return
  }
  if (plan.ui === 'transform') {
    const t = plan.value
    const selects = card.locator('select.igclass-transform__select')
    await selects.first().selectOption(String(t.type))
    await page.waitForTimeout(180)
    if (t.type === 'enlargement') {
      const nums = card.locator('input.igclass-transform__num')
      await nums.nth(0).fill(String(t.centre[0]))
      await nums.nth(1).fill(String(t.centre[1]))
      await card.locator('input.igclass-transform__text').fill(String(t.scale))
    } else if (t.type === 'rotation') {
      const nums = card.locator('input.igclass-transform__num')
      await nums.nth(0).fill(String(t.centre[0]))
      await nums.nth(1).fill(String(t.centre[1]))
      await selects.nth(1).selectOption(String(t.angle))
      await page.waitForTimeout(150)
      if (Number(t.angle) !== 180) await selects.nth(2).selectOption(String(t.direction))
    } else if (t.type === 'translation') {
      const nums = card.locator('input.igclass-transform__num')
      await nums.nth(0).fill(String(t.vector[0]))
      await nums.nth(1).fill(String(t.vector[1]))
    } else if (t.type === 'reflection') {
      await card.locator('input.igclass-transform__text').fill(String(t.line))
    }
    return
  }
  if (plan.ui === 'multipleChoice') {
    const opts = card.locator('button.w-full.items-start')
    const n = await opts.count()
    const need = (spec.multipleChoice?.options || []).length
    if (n < need) throw new Error(`multipleChoice options ${n} < ${need}`)
    for (const i of plan.picks) {
      await opts.nth(i)[activate]()
      await page.waitForTimeout(90)
    }
    return
  }
  if (plan.ui === 'dial') {
    const stage = card.locator('.igclass-dial__stage')
    await centerScroll(stage)
    const box = await stage.boundingBox()
    if (!box) throw new Error('dial stage missing')
    const size = plan.figureSpec?.type === 'canvas' ? Math.max(plan.figureSpec.width, plan.figureSpec.height) : Math.max(plan.cx, plan.cy) * 2
    const scale = box.width / size
    for (const deg of plan.angles) {
      const rad = deg * Math.PI / 180
      const x = plan.cx + 0.8 * plan.r * Math.cos(rad)
      const y = plan.cy - 0.8 * plan.r * Math.sin(rad)
      await tapAt(box.x + x * scale, box.y + y * scale)
      await page.waitForTimeout(110)
    }
    return
  }
  if (plan.ui === 'hotspot') {
    const stage = card.locator('.igclass-hotspot__stage')
    await centerScroll(stage)
    const box = await stage.boundingBox()
    if (!box) throw new Error('hotspot stage missing')
    for (const id of plan.picks) {
      const r = (plan.regions || []).find(x => x.id === id)
      if (!r) throw new Error(`hotspot region ${id} missing`)
      const clamp01 = v => Math.min(0.985, Math.max(0.015, v))
      const cx = clamp01(r.points.reduce((s, p) => s + p[0], 0) / r.points.length)
      const cy = clamp01(r.points.reduce((s, p) => s + p[1], 0) / r.points.length)
      await tapAt(box.x + cx * box.width, box.y + cy * box.height)
      await page.waitForTimeout(130)
    }
    return
  }
  if (plan.ui === 'numberline') {
    const stage = card.locator('.igclass-nline__stage')
    await centerScroll(stage)
    const box = await stage.boundingBox()
    if (!box) throw new Error('numberline stage missing')
    const { min, max } = plan.opts
    const left = 26, right = 560 - 30, axisY = 56
    const xOf = v => left + ((Number(v) - min) / (max - min)) * (right - left)
    const clickAt = async v => {
      await tapAt(box.x + xOf(v) * box.width / 560, box.y + (axisY - 20) * box.height / 96)
      await page.waitForTimeout(150)
    }
    await clickAt(plan.value.from)
    await clickAt(plan.value.to)
    const endLoc = card.locator('.igclass-nline__end')
    if ((await endLoc.count()) >= 2) {
      if (plan.value.left === 'open') { await endLoc.nth(0)[activate](); await page.waitForTimeout(100) }
      if (plan.value.right === 'open') { await endLoc.nth(1)[activate](); await page.waitForTimeout(100) }
    }
    return
  }
  if (plan.ui === 'self') {
    const ta = card.locator('textarea')
    if (!(await ta.count())) throw new Error('short-answer textarea missing')
    await ta.first().fill(plan.text)
    await page.waitForTimeout(90)
    return
  }
  throw new Error(`no UI filler for ${plan.ui}`)
}

async function ensureEnabled(btn, timeout = 4000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (!(await btn.isDisabled().catch(() => true))) return true
    await sleep(100)
  }
  return false
}
async function submitCard(card) {
  const btn = card.getByRole('button', { name: /^Submit$/ }).first()
  if (!(await btn.count())) throw new Error('Submit button missing')
  const ok = await ensureEnabled(btn, 4000)
  if (!ok) throw new Error('submit-disabled (answer incomplete)')
  const before = responses.length
  await btn.scrollIntoViewIfNeeded().catch(() => {})
  await btn[activate]({ timeout: 8000 })
  for (let w = 0; w < 120 && responses.length === before; w++) await sleep(100)
  if (responses.length === before) throw new Error('no /api/igclass/answer response within 12s')
  return responses[responses.length - 1]
}
async function resetCard(card) {
  const btn = card.getByRole('button', { name: /^(Reset|重做|重新)$/ }).first()
  if (!(await btn.count())) throw new Error('Reset button missing')
  await btn[activate]({ timeout: 6000 })
  await page.waitForTimeout(240)
  await card.getByRole('button', { name: /^Submit$/ }).first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(100)
}

function isAiPart(part) {
  const spec = part.answerSpec || {}
  return Array.isArray(spec.kind) && spec.kind.includes('ai')
}
function isSelfPart(part) {
  const spec = part.answerSpec || {}
  // Legacy self-assess (reviewOnly). AI-backed short answers are graded by the
  // LLM (kind:['ai'] + options.maths) and reported separately as llmParts.
  return spec.self === true && !isAiPart(part)
}
function checkPass(card, r, part, mode) {
  const out = {
    status: r.status,
    practice: r.reqBody.practice === true,
    correct: r.body?.correct,
    rate: r.body?.rate,
    score: r.body?.score,
    recorded: r.body?.recorded,
    reqAnswer: r.reqBody?.answer,
  }
  const scheme = r.body?.scheme || {}
  const expJson = String(part.explanation || '')
  out.schemeExplanation = String(scheme.explanation || '').length
  out.explanationMatchesJson = norm(scheme.explanation) === norm(expJson)
  out.manual = isSelfPart(part)
  return out
}
async function inspectLlmUi(card) {
  // New LLM-graded short answers render the IgclassMathsWork fieldset
  // (working steps, final answer, optional table/diagram). Verify the student
  // controls exist; LLM grading itself is exercised by the dedicated LLM audit.
  const work = card.locator('.math-work').first()
  if (await work.count()) {
    return {
      present: true,
      textareas: await work.locator('textarea').count().catch(() => 0),
      inputs: await work.locator('input').count().catch(() => 0),
      sheets: await work.locator('img').count().catch(() => 0),
    }
  }
  const textareas = await card.locator('textarea').count().catch(() => 0)
  return { present: textareas > 0, textareas, inputs: 0, sheets: 0 }
}
async function readUi(card) {
  // Two result layouts exist:
  //  * composite parts (IgclassComposite): verdict is a UBadge inside
  //    div.mt-3.space-y-2 > span[data-slot="base"] (Correct / Partial NN% /
  //    Incorrect / Self-assess), followed by the answer/explanation/scheme box.
  //  * single-part questions (IgclassQuestion): green/red bordered block whose
  //    first child div holds the verdict word.
  // Read the verdict badge ONLY — the rest of the block contains "Correct
  // answer", which must not be mistaken for a "Correct" verdict.
  const compWrap = card.locator(':scope > div.mt-3.space-y-2').first()
  const compBadge = compWrap.locator(':scope > span[data-slot="base"]').first()
  const hasComp = (await compBadge.count().catch(() => 0)) > 0
  let badge = ''
  let scope = null
  if (hasComp) {
    badge = await compBadge.innerText().catch(() => '')
    scope = compWrap
  } else {
    const block = card.locator('div[class*="border-green-500/40"], div[class*="border-red-500/40"]').last()
    if ((await block.count().catch(() => 0)) > 0) {
      badge = await block.locator(':scope > div.flex.items-center.gap-2.font-medium').first().innerText().catch(() => '')
      scope = block
    }
  }
  const text = scope ? await scope.innerText().catch(() => '') : ''
  return {
    uiLayout: hasComp ? 'composite' : (scope ? 'single' : 'none'),
    uiBadge: badge.trim().slice(0, 40),
    uiCorrect: /\bCorrect\b|(?<![不])正确/.test(badge),
    uiIncorrect: /\bIncorrect\b|错误|不正确/.test(badge),
    uiPartial: /Partial|部分/.test(badge),
    uiHasExplanation: /Explanation|解析/.test(text),
    uiHasMarkscheme: /Mark scheme|评分标准|评分细则/i.test(text),
    uiTextLen: text.length,
  }
}

const results = []
const flags = []
for (const [qi, q] of paper.questions.entries()) {
  if (ONLY_Q.length && !ONLY_Q.includes(String(q.number))) continue
  if (PREVIEW && q.parts.length === 1) continue
  await ensureQuestion(q.number)
  const sec = SINGLE_VIEW ? page.locator('[data-active-question]') : page.locator(`section#q-${qi + 1}`)
  const single = q.parts.length === 1
  if (PREVIEW) {
    const details = sec.locator('[data-composite-details]')
    if (await details.count() && await details.getAttribute('open') === null)
      await details.locator(':scope > summary')[activate]()
  }
  const cards = PREVIEW ? sec.locator('[data-composite-part]') : single
    ? sec.locator(':scope > div.igclass-question')
    : sec.locator('div.igclass-question > div > div.space-y-4 > div.rounded-xl.border:not([class*="bg-default/40"])')
  const n = await cards.count()
  if (n !== q.parts.length) {
    console.log(`!! q${q.number}: found ${n} part cards, expected ${q.parts.length}`)
    flags.push(`cards q${q.number}: ${n} != ${q.parts.length}`)
    results.push({ q: q.number, error: `cards ${n} != ${q.parts.length}` })
    continue
  }
  for (const [pi, part] of q.parts.entries()) {
    const key = `${q.number}${part.label}`
    const card = cards.nth(pi)
    const spec = part.answerSpec || {}
    const rec = {
      q: q.number, label: part.label, key,
      kind: isAiPart(part) ? 'ai' : (spec.self ? 'self' : Object.keys(spec).join('+')),
      manual: isSelfPart(part),
      llm: isAiPart(part),
    }
    try {
      await card.scrollIntoViewIfNeeded().catch(() => {})
      await page.waitForTimeout(100)
      if (rec.llm) {
        rec.llmUi = await inspectLlmUi(card)
        console.log(`LLM q${q.number}${part.label} kind=ai ui=${JSON.stringify(rec.llmUi)}`)
        if (!rec.llmUi.present) flags.push(`llm-ui-missing ${key}`)
        results.push(rec)
        continue
      }
      // ---- positive pass ----
      let posPlan
      try {
        posPlan = makePlan(q, part, false)
      } catch (e) {
        if (e instanceof PlanSkip) { rec.pos = { skipped: e.message }; flags.push(`pos-skip ${key}: ${e.message}`) }
        else throw e
      }
      if (posPlan) {
        await fillControls(card, q, part, posPlan)
        await page.waitForTimeout(120)
        const r = await submitCard(card)
        const chk = checkPass(card, r, part, 'pos')
        await page.waitForTimeout(280)
        Object.assign(chk, await readUi(card))
        rec.pos = chk
        if (SHOTS) await card.screenshot({ path: path.join(OUT, `${PID}-q${q.number}${part.label.replace(/[^a-z0-9]/gi, '')}-pos.png`) }).catch(() => {})
        const tag = chk.manual ? 'MANUAL' : (chk.correct === true && chk.rate === 1 ? 'PASS' : 'FAIL')
        console.log(`${tag} q${q.number}${part.label} kind=${rec.kind} rate=${chk.rate} score=${chk.score} uiC=${chk.uiCorrect} uiI=${chk.uiIncorrect} exp=${chk.explanationMatchesJson}`)
        // flags
        if (chk.status !== 200) flags.push(`pos-status ${key}: ${chk.status}`)
        if (chk.practice !== true) flags.push(`not-practice ${key}`)
        if (chk.recorded === true) flags.push(`recorded ${key}`)
        if (chk.explanationMatchesJson === false) flags.push(`explanation-mismatch ${key}`)
        if (chk.manual) {
          if (chk.rate !== 0 || chk.score !== null || chk.correct !== false) flags.push(`self-not-reviewonly ${key}: rate=${chk.rate} score=${chk.score} correct=${chk.correct}`)
          if (!chk.uiHasExplanation && String(part.explanation || '').trim()) flags.push(`pos-ui-no-explanation ${key}`)
          if (!chk.uiHasMarkscheme && String(part.markscheme || '').trim()) flags.push(`pos-ui-no-markscheme ${key}`)
          if (chk.uiCorrect) flags.push(`self-ui-claims-correct ${key}`)
        } else {
          if (chk.correct !== true || chk.rate !== 1) flags.push(`pos-graded ${key}: correct=${chk.correct} rate=${chk.rate}`)
          if (chk.score !== 100) flags.push(`pos-score ${key}: ${chk.score}`)
          if (!chk.uiCorrect) flags.push(`pos-ui-not-correct ${key}`)
          if (chk.uiIncorrect) flags.push(`pos-ui-incorrect ${key}`)
          if (!chk.uiHasExplanation && String(part.explanation || '').trim()) flags.push(`pos-ui-no-explanation ${key}`)
          if (!chk.uiHasMarkscheme && String(part.markscheme || '').trim()) flags.push(`pos-ui-no-markscheme ${key}`)
        }
      }
      // ---- wrong pass ----
      if (DO_WRONG && posPlan) {
        try {
          await resetCard(card)
          const negPlan = makePlan(q, part, true)
          await fillControls(card, q, part, negPlan)
          await page.waitForTimeout(120)
          const r = await submitCard(card)
          const chk = checkPass(card, r, part, 'neg')
          await page.waitForTimeout(280)
          Object.assign(chk, await readUi(card))
          rec.neg = chk
          if (SHOTS && (chk.correct === true || chk.rate >= 1)) await card.screenshot({ path: path.join(OUT, `${PID}-q${q.number}${part.label.replace(/[^a-z0-9]/gi, '')}-neg-FAIL.png`) }).catch(() => {})
          console.log(`  NEG q${q.number}${part.label} rate=${chk.rate} score=${chk.score} correct=${chk.correct} uiC=${chk.uiCorrect} uiI=${chk.uiIncorrect}`)
          if (chk.status !== 200) flags.push(`neg-status ${key}: ${chk.status}`)
          if (chk.practice !== true) flags.push(`neg-not-practice ${key}`)
          if (chk.recorded === true) flags.push(`neg-recorded ${key}`)
          if (chk.explanationMatchesJson === false) flags.push(`neg-explanation-mismatch ${key}`)
          if (chk.manual) {
            if (chk.rate !== 0 || chk.score !== null || chk.correct !== false) flags.push(`self-neg-not-reviewonly ${key}: rate=${chk.rate} score=${chk.score} correct=${chk.correct}`)
            if (chk.uiCorrect) flags.push(`self-neg-ui-correct ${key}`)
          } else {
            if (chk.correct === true || chk.rate >= 1) flags.push(`wrong-graded-correct ${key}: correct=${chk.correct} rate=${chk.rate}`)
            if (!chk.uiIncorrect && chk.uiCorrect) flags.push(`wrong-ui-says-correct ${key}`)
            if (chk.uiCorrect) flags.push(`wrong-ui-correct ${key}`)
          }
          await resetCard(card).catch(() => {})
        } catch (e) {
          if (e instanceof PlanSkip) { rec.neg = { skipped: e.message } }
          else {
            rec.neg = { error: String(e?.message || e).slice(0, 200) }
            flags.push(`neg-error ${key}: ${rec.neg.error}`)
            console.log(`  NEG ERROR q${q.number}${part.label}: ${rec.neg.error}`)
          }
        }
      }
    } catch (e) {
      rec.error = String(e?.message || e).slice(0, 220)
      if (!rec.error.includes('no /api')) flags.push(`pos-error ${key}: ${rec.error}`)
      console.log(`ERROR q${q.number}${part.label}: ${rec.error}`)
    }
    results.push(rec)
  }
}

const passedPos = results.filter(r => r.pos && !r.manual && !r.llm && r.pos.correct === true && r.pos.rate === 1).length
const manualParts = results.filter(r => r.manual).length
const llmParts = results.filter(r => r.llm).length
const autoParts = results.filter(r => !r.manual && !r.llm && r.pos).length
const wrongChecked = results.filter(r => r.neg && !r.neg.skipped && !r.neg.error && !r.manual && !r.llm).length
const wrongPassed = results.filter(r => r.neg && !r.manual && !r.llm && r.neg.correct !== true && r.neg.rate < 1).length
const summary = {
  pid: PID, parts: results.length, preview: PREVIEW, touch: TOUCH,
  grading: LOCAL ? 'local-snapshot' : 'service',
  autoParts, manualParts, llmParts,
  positivePassed: passedPos,
  wrongChecked, wrongPassed,
  flags, results, errors: errors.slice(0, 8),
}
if (errors.length) flags.push(`console-errors x${errors.length}: ${[...new Set(errors)].slice(0, 2).join(' ; ')}`)
fs.writeFileSync(path.join(OUT, `${PID}-full-attempt.json`), JSON.stringify(summary, null, 1))
console.log('\n==== SUMMARY', JSON.stringify({ pid: PID, parts: summary.parts, auto: autoParts, manual: manualParts, llm: llmParts, positivePassed: passedPos, wrongChecked, wrongPassed, flags: flags.length }, null, 1))
if (flags.length) console.log(flags.slice(0, 40).join('\n'))
await browser.close()
process.exit(flags.length ? 1 : 0)
