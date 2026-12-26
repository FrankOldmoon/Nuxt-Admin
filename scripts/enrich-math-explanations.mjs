#!/usr/bin/env node
/**
 * Enrich IGCSE subject question explanations with detailed, step-by-step teaching
 * solutions grounded in the official mark-scheme answers.
 *
 * Usage:
 *   node scripts/enrich-math-explanations.mjs --sample 20                  # dry-run preview, no DB write
 *   node scripts/enrich-math-explanations.mjs --limit 100                  # write first 100 pending
 *   node scripts/enrich-math-explanations.mjs                              # full run (0580 + 0606, resumable)
 *   node scripts/enrich-math-explanations.mjs --subject igcse-0625         # IGCSE Physics 0625
 *   node scripts/enrich-math-explanations.mjs --subject igcse-0625 --aggregate-only
 *
 * State: tmp/explanation-enrich/done*.json (processed leaf IDs + generated text cache)
 * Only `payload.explanation` / `payload.explanationEn` are modified; answers and
 * grading rules stay untouched.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STATE_DIR = path.join(ROOT, 'tmp', 'explanation-enrich')
const PAPER_DIR = path.join(ROOT, 'modules', 'igclass', 'server', 'data', 'papers')
const CONN = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nuxt_igclass'
const MODEL = process.env.LLM_MODEL || 'deepseek/deepseek-flash'
const BASE_URL = (process.env.LLM_BASE_URL || 'https://tokenhub.tencentmaas.com/plan/v3').replace(/\/$/, '')
const API_KEY = process.env.LLM_API_KEY || 'sk-tp-dR0UjBIhm0TV1QGHvJfezuIJ8vsLd7lb28eBuoQ2W0uvMsw2'
const CONCURRENCY = Number(process.env.EXPLAIN_CONCURRENCY || 24)
const MAX_TOKENS = Number(process.env.EXPLAIN_MAX_TOKENS || 1200)

const args = process.argv.slice(2)
const sampleIdx = args.indexOf('--sample')
const SAMPLE = sampleIdx >= 0 ? Number(args[sampleIdx + 1] || 20) : 0
const limitIdx = args.indexOf('--limit')
const LIMIT = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Infinity
const AGGREGATE_ONLY = args.includes('--aggregate-only')
const FORCE = args.includes('--force')
const VERBOSE = args.includes('--verbose')
const idsIdx = args.indexOf('--ids')
const ONLY_IDS = idsIdx >= 0 ? new Set(String(args[idsIdx + 1] || '').split(',').map(Number)) : null
const subjectIdx = args.indexOf('--subject')
const SUBJECTS = subjectIdx >= 0
  ? String(args[subjectIdx + 1] || '').split(',').map(s => s.trim()).filter(Boolean)
  : ['igcse-0580', 'igcse-0606']
const PREFIXES = SUBJECTS.map(s => (s.match(/(\d{4})$/) || [])[1]).filter(Boolean)
const STATE_FILE = path.join(STATE_DIR, SUBJECTS.length === 2 && SUBJECTS.includes('igcse-0580') && SUBJECTS.includes('igcse-0606')
  ? 'done.json'
  : `done-${SUBJECTS.join('_')}.json`)
const SUBJECT_NAMES = {
  'igcse-0580': 'Mathematics 0580',
  'igcse-0606': 'Additional Mathematics 0606',
  'igcse-0625': 'Physics 0625'
}
const IS_PHYSICS = SUBJECTS.includes('igcse-0625')

fs.mkdirSync(STATE_DIR, { recursive: true })
let state = { done: {}, failed: {}, startedAt: new Date().toISOString() }
if (fs.existsSync(STATE_FILE)) {
  try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) } } catch { /* reset */ }
}
let stateDirty = false
function saveState() {
  if (!stateDirty) return
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 0))
  stateDirty = false
}
setInterval(saveState, 5000).unref()

const pool = new pg.Pool({ connectionString: CONN, max: 4 })

/** Load official mark-scheme answers from extracted paper specs, keyed by item code. */
function loadOfficialAnswers() {
  const map = new Map()
  for (const file of fs.readdirSync(PAPER_DIR)) {
    if (!PREFIXES.some(p => file.startsWith(`${p}_`)) || !file.endsWith('.json')) continue
    let spec
    try { spec = JSON.parse(fs.readFileSync(path.join(PAPER_DIR, file), 'utf8')) } catch { continue }
    const paperKey = String(spec.id || file.replace(/\.json$/, '')).replace(/_/g, '-')
    for (const q of spec.questions || []) {
      for (const p of q.parts || []) {
        const key = `${paperKey}-q${q.number}@${p.label || ''}`
        map.set(key, {
          officialAnswer: p.officialAnswer || '',
          text: p.text || '',
          marks: p.marks,
          topic: q.topic || '',
          syllabusCodes: p.syllabusCodes || []
        })
      }
    }
  }
  return map
}

function cleanQuestionText(text) {
  return String(text || '')
    .replace(/\n?_{3,}\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildContext(item, parent, spec) {
  const payload = item.payload || {}
  const meta = payload.meta || {}
  const stem = cleanQuestionText(parent?.payload?.stem || parent?.payload?.stemEn || '')
  const title = cleanQuestionText(item.title || '')
  const stemPart = stem && !title.toLowerCase().startsWith(stem.toLowerCase().slice(0, 40)) ? stem : ''
  const partText = stemPart ? `${stemPart}\n\n${title}` : title
  const existing = String(payload.explanation || '').trim()
  const official = spec?.officialAnswer || ''
  const markNotes = /^(?:M1|A1|B1|D1|FT|cao|dep|for |award )/im.test(existing) || /\b(?:M1|A1|B1)\b/.test(existing)
  let optionsBlock = ''
  if (Array.isArray(payload.options) && payload.options.length) {
    const letters = 'ABCDEFGH'
    const correctIdx = Array.isArray(payload.answer) ? Number(payload.answer[0]) : -1
    optionsBlock = payload.options.map((opt, idx) =>
      `${letters[idx] || idx + 1}. ${cleanQuestionText(opt)}${idx === correctIdx ? '  [correct option]' : ''}`
    ).join('\n')
  }
  return {
    id: item.id,
    code: item.code,
    subject: item.slug,
    stemAndQuestion: optionsBlock ? `${partText}\n\nOptions:\n${optionsBlock}` : partText,
    officialAnswer: official,
    existingExplanation: existing,
    markNotes,
    marks: spec?.marks ?? payload.point ?? null,
    topic: meta.topic || spec?.topic || '',
    syllabusCodes: (meta.syllabusCodes || spec?.syllabusCodes || []).join(', '),
    type: item.type,
    figureHint: payload.figureSpec || payload.answerFigureSpec || payload.figure
      ? 'The question includes a diagram/chart/graph; describe any required drawing or reading from the diagram in words and exact values.'
      : ''
  }
}

const MATH_SYSTEM_PROMPT = `You are an experienced Cambridge IGCSE Mathematics examiner and teacher (0580 Mathematics & 0606 Additional Mathematics).
Write a thorough, self-contained, student-friendly worked solution for the given exam question.

Rules:
- Use Markdown with LaTeX inline $...$ and display $$...$$ for all mathematics.
- Start with a short **Key idea** line naming the concept/method and the formula used.
- Then give **Step-by-step solution**: numbered steps, each stating the formula/rule, the substitution, and the simplification. Show intermediate arithmetic so a student can follow every step.
- State the **Final answer** exactly matching the official answer (same value, units, rounding, form). If the official answer describes a drawing/graph, explain precisely how to construct it (coordinates, heights, angles, regions) and give any key numerical values.
- If the official mark scheme notes are supplied, turn them into coherent teaching explanation; mention the essential reasoning/marks needed without copying raw examiner codes like "M1" or "A1".
- End with a brief **Common pitfall** (or **Exam tip**) line when there is a genuine trap (rounding too early, wrong units, sign error, missing second solution, exclusive/inclusive inequality, etc.). Omit it if trivial.
- Never contradict the official answer. Never invent data that is not in the question. If the question text is incomplete (diagram not available), state the method and use the official answer to anchor the result.
- MATH FORMATTING (strict): use $...$ for inline maths. For display maths, either write a single-line $$...$$ or a bracket block with \\[ and \\] each on its own line; NEVER put $$ alone on a line with the formula on the next line, and NEVER mix \\[ with $$ in the same block. Never put ^, _, | or < inside \\text{...}; use \\mathrm{...} for units with powers.
- Write in clear British English, concise but genuinely detailed (typically 120–320 words). No preamble, no meta commentary.`

const PHYSICS_SYSTEM_PROMPT = `You are an experienced Cambridge IGCSE Physics examiner and teacher (0625 Physics).
Write a thorough, self-contained, student-friendly worked solution for the given exam question.

Rules:
- Use Markdown with LaTeX inline $...$ and display $$...$$ for all equations, numbers and units.
- Start with a short **Key idea** line naming the physics principle and the equation or relationship used.
- Then give **Step-by-step solution**: numbered steps that state the physics concept, write the formula, substitute values WITH UNITS, and show the rearrangement/calculation. For conceptual or experimental-design questions, explain the physical mechanism and the reasoning behind each mark point (e.g. independent/dependent/control variables, how to measure, how to improve accuracy, what observation shows what).
- State the **Final answer** exactly matching the official answer (same wording, direction, units, significant figures, or choice of option). If a diagram/arrow/graph is required, describe precisely what to draw (direction, label, shape, gradient/intercept/area) and give key values.
- For multiple-choice questions, explain why the correct option is right and briefly why the main distractors are wrong.
- If official mark-scheme notes are supplied, convert them into coherent teaching explanation without copying raw examiner codes like "[B1]" or "[M1]".
- End with a brief **Common pitfall** (or **Exam tip**) line when there is a genuine trap (confusing mass/weight, °C/K, speed/velocity, series/parallel, gradient/area, forgetting units or direction, etc.). Omit it if trivial.
- Never contradict the official answer. Never invent data that is not in the question. If the question text is incomplete (diagram not available), state the method and use the official answer to anchor the result.
- MATH FORMATTING (strict): use $...$ for inline maths. For display maths, either write a single-line $$...$$ or a bracket block with \\[ and \\] each on its own line; NEVER put $$ alone on a line with the formula on the next line, and NEVER mix \\[ with $$ in the same block. Never put ^, _, | or < inside \\text{...}; use \\mathrm{...} for units with powers.
- Write in clear British English, concise but genuinely detailed (typically 120–320 words). No preamble, no meta commentary.`

const SYSTEM_PROMPT = IS_PHYSICS ? PHYSICS_SYSTEM_PROMPT : MATH_SYSTEM_PROMPT

function buildUserPrompt(ctx) {
  const lines = [
    `Subject: Cambridge IGCSE ${SUBJECT_NAMES[ctx.subject] || ctx.subject}`,
    `Topic: ${ctx.topic || 'not specified'}${ctx.syllabusCodes ? ` (${ctx.syllabusCodes})` : ''}`,
    `Question type: ${ctx.type}${ctx.marks ? `, marks: ${ctx.marks}` : ''}`,
    '',
    '### Question',
    ctx.stemAndQuestion
  ]
  if (ctx.officialAnswer) lines.push('', '### Official answer (must be matched)', ctx.officialAnswer)
  if (ctx.existingExplanation) {
    lines.push('', ctx.markNotes ? '### Examiner mark-scheme notes (convert into a clear solution)' : '### Existing explanation (expand with full working)', ctx.existingExplanation)
  }
  if (ctx.figureHint) lines.push('', `### Note\n${ctx.figureHint}`)
  lines.push('', 'Write the detailed worked solution now.')
  return lines.join('\n')
}

async function callLlm(prompt, attempt = 0) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90_000)
  const maxTokens = MAX_TOKENS + attempt * 600
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt }
        ],
        temperature: 0.2,
        max_tokens: maxTokens,
        thinking: { type: 'disabled' },
        stream: false
      }),
      signal: controller.signal
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const json = await res.json()
    const choice = json?.choices?.[0] || {}
    const msg = choice.message || {}
    const content = typeof msg.content === 'string' ? msg.content.trim() : ''
    const reason = choice.finish_reason || 'unknown'
    if (reason === 'length') throw new Error(`truncated output (finish=length, max_tokens=${maxTokens}, reasoning=${(msg.reasoning_content || '').length})`)
    if (!content) {
      throw new Error(`empty content (finish=${reason}, reasoning=${(msg.reasoning_content || '').length})`)
    }
    return content
  } catch (err) {
    if (attempt < 4) {
      await new Promise(r => setTimeout(r, 600 * (attempt + 1)))
      return callLlm(prompt, attempt + 1)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

function validate(text, ctx) {
  if (!text || text.length < 80) return 'too short'
  // Count only unescaped '$' so escaped currency (\$350) does not break the check.
  const dollars = (text.match(/(?<!\\)\$/g) || []).length
  if (dollars % 2 !== 0 && !/\*\*Key idea/i.test(text)) return 'unbalanced LaTeX'
  if (/^(?:sorry|i cannot|unable to)/i.test(text)) return 'refusal'
  // Sanity: official numeric answer should appear somewhere when it is a plain number.
  const plainNum = /^\s*(-?\d+(?:\.\d+)?)\s*(?:%|cm|m|kg|s|°)?\s*$/.exec(ctx.officialAnswer || '')
  if (plainNum) {
    const num = plainNum[1]
    if (num && !text.includes(num)) return `missing official number ${num}`
  }
  return null
}

async function main() {
  const official = loadOfficialAnswers()
  console.log(`Loaded ${official.size} official mark-scheme answers from paper specs`)

  const { rows } = await pool.query(`
    SELECT i.id, i.code, i.parent_id, i.type, i.title, i.payload, i.part_label, s.slug
      FROM igclass_items i
      JOIN igclass_subjects s ON s.id = i.subject_id
     WHERE s.slug = ANY($1::text[])
       AND i.category = 'question'
     ORDER BY i.id
  `, [SUBJECTS])
  const byId = new Map(rows.map(r => [r.id, r]))
  const leaves = rows.filter(r => r.type !== 'composite')
  const composites = rows.filter(r => r.type === 'composite')

  if (AGGREGATE_ONLY) {
    await aggregateComposites(composites, byId, true)
    await pool.end()
    return
  }

  let pending = leaves.filter(r => ONLY_IDS ? ONLY_IDS.has(r.id) : (FORCE || !state.done[r.id]))
  if (SAMPLE) {
    // Pick a spread of short, long and 0606 items for quality inspection.
    const short = pending.filter(r => (r.payload?.explanation || '').length < 40)
    const long = pending.filter(r => (r.payload?.explanation || '').length >= 40)
    pending = [...short.slice(0, Math.ceil(SAMPLE / 2)), ...long.slice(0, Math.floor(SAMPLE / 2))]
  }
  if (LIMIT < Infinity) pending = pending.slice(0, LIMIT)
  console.log(`Leaf questions: ${leaves.length}, pending this run: ${pending.length}, composites: ${composites.length}`)

  let ok = 0
  let failed = 0
  let cursor = 0
  const started = Date.now()

  async function worker() {
    while (cursor < pending.length) {
      const item = pending[cursor++]
      const parent = item.parent_id ? byId.get(item.parent_id) : null
      const ctx = buildContext(item, parent, official.get(item.code) || official.get(`${item.code}@`))
      let text = null
      let err = null
      try {
        text = await callLlm(buildUserPrompt(ctx))
        const problem = validate(text, ctx)
        if (problem) throw new Error(problem)
      } catch (e) {
        err = e
        failed++
        state.failed[item.id] = String(e.message || e)
      }
      if (text && !err) {
        ok++
        if (!SAMPLE) {
          state.done[item.id] = text
          delete state.failed[item.id]
          const next = { ...(item.payload || {}), explanation: text }
          if (next.explanationEn) next.explanationEn = text
          await pool.query(
            'UPDATE igclass_items SET payload = CAST($1 AS jsonb), updated_at = now() WHERE id = $2',
            [JSON.stringify(next), item.id]
          )
        }
        stateDirty = true
      }
      if (VERBOSE || SAMPLE || ok % 100 === 0) {
        const rate = ok / Math.max(0.001, (Date.now() - started) / 1000)
        console.log(`[${ok + failed}/${pending.length}] id=${item.id} ${ctx.subject} ${item.code} ok=${!!text} ${rate.toFixed(1)}/s${err ? ' ERR=' + err.message : ''}`)
      }
      if (SAMPLE && (ok + failed) <= 8) {
        console.log(`\n--- SAMPLE ${item.code} (official: ${ctx.officialAnswer.slice(0, 120)}) ---\n${text || err?.message}\n`)
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, worker))
  saveState()
  console.log(`Leaf pass done: ok=${ok}, failed=${failed}, elapsed=${((Date.now() - started) / 1000).toFixed(1)}s`)

  if (!SAMPLE) {
    await aggregateComposites(composites, byId, FORCE || LIMIT < Infinity)
    await pool.end()
  }
}

/** Rebuild each composite parent's explanation from its newly enriched sub-questions. */
async function aggregateComposites(composites, byId, force = false) {
  let updated = 0
  for (const comp of composites) {
    const subs = comp.payload?.options?.questions || []
    const parts = []
    for (const sub of subs) {
      const subId = Number(sub.id)
      const label = sub.label || ''
      const text = byId.get(subId)?.payload?.explanation || state.done[subId]
      if (text) parts.push(label ? `**${label}** ${text}` : text)
    }
    if (parts.length < 2) continue
    const merged = parts.join('\n\n')
    const current = comp.payload?.explanation || ''
    if (!force && current === merged) continue
    const next = { ...comp.payload, explanation: merged }
    if (next.explanationEn) next.explanationEn = merged
    await pool.query(
      'UPDATE igclass_items SET payload = CAST($1 AS jsonb), updated_at = now() WHERE id = $2',
      [JSON.stringify(next), comp.id]
    )
    updated++
  }
  console.log(`Composite summaries rebuilt: ${updated}`)
}

main().catch(err => {
  console.error('FATAL', err)
  saveState()
  process.exitCode = 1
})
