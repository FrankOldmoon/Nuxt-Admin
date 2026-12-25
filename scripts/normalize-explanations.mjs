#!/usr/bin/env node
/**
 * Normalise bracket math delimiters (\[...\] / \(...\)) in explanations to
 * dollar delimiters ($$...$$ / $...$), the format supported by every renderer
 * (igclass rich text, PDF export, chat renderer, mini-program).
 *
 * Usage: node scripts/normalize-explanations.mjs
 */
import pg from 'pg'

const CONN = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nuxt_igclass'
const SUBJECTS = ['igcse-0580', 'igcse-0606', 'igcse-0625']
const pool = new pg.Pool({ connectionString: CONN })

export function normaliseDelimiters(text) {
  if (!text) return text
  let out = text
  // Display math: \[ ... \] -> $$ \n ... \n $$
  out = out.replace(/\\\[[ \t]*\r?\n?([^]*?)\r?\n?[ \t]*\\\]/g, (_m, body) => `$$\n${body.trimEnd()}\n$$`)
  // Inline math: \( ... \) -> $ ... $
  out = out.replace(/\\\(([^]*?)\\\)/g, (_m, body) => `$${body}$`)
  return out
}

const { rows } = await pool.query(`
  SELECT i.id, i.code, i.type, i.payload, s.slug
    FROM igclass_items i
    JOIN igclass_subjects s ON s.id = i.subject_id
   WHERE s.slug = ANY($1::text[]) AND i.category = 'question'
   ORDER BY i.id
`, [SUBJECTS])

let changed = 0
const problems = []
for (const row of rows) {
  const p = row.payload || {}
  const exp = p.explanation || ''
  const expEn = p.explanationEn || ''
  if (!/\\\[|\\\]|\\\(|\\\)/.test(exp) && !/\\\[|\\\]|\\\(|\\\)/.test(expEn)) continue
  const nextExp = normaliseDelimiters(exp)
  const nextEn = normaliseDelimiters(expEn)
  // Only accept conversions that leave no bracket delimiters and keep '$' balanced
  const clean = (s) => {
    const noBreak = s.replace(/\\\\\[\d+(?:pt)?\]/g, '')
    return !/\\\[|\\\]|\\\(|\\\)/.test(noBreak) && (s.match(/(?<!\\)\$/g) || []).length % 2 === 0
  }
  if (!clean(nextExp) || !clean(nextEn)) {
    problems.push({ id: row.id, code: row.code })
    continue
  }
  const next = { ...p, explanation: nextExp }
  if (p.explanationEn !== undefined) next.explanationEn = nextEn
  await pool.query('UPDATE igclass_items SET payload = CAST($1 AS jsonb), updated_at = now() WHERE id = $2', [JSON.stringify(next), row.id])
  changed++
}
console.log('normalised', changed, 'problems', problems.length, JSON.stringify(problems.slice(0, 10)))

// Rebuild composite summaries from the freshly normalised sub-questions (re-read DB).
const { rows: fresh } = await pool.query(`
  SELECT i.id, i.code, i.type, i.payload
    FROM igclass_items i
    JOIN igclass_subjects s ON s.id = i.subject_id
   WHERE s.slug = ANY($1::text[]) AND i.category = 'question'
`, [SUBJECTS])
const byId = new Map(fresh.map(r => [r.id, r]))
let composites = 0
for (const comp of fresh.filter(r => r.type === 'composite')) {
  const subs = comp.payload?.options?.questions || []
  const parts = []
  const partsEn = []
  for (const sub of subs) {
    const subId = Number(sub.id)
    const label = sub.label || ''
    const subPayload = byId.get(subId)?.payload || {}
    if (subPayload.explanation) parts.push(label ? `**${label}** ${subPayload.explanation}` : subPayload.explanation)
    if (subPayload.explanationEn) partsEn.push(label ? `**${label}** ${subPayload.explanationEn}` : subPayload.explanationEn)
  }
  if (parts.length < 2) continue
  const merged = parts.join('\n\n')
  const mergedEn = partsEn.join('\n\n')
  const current = comp.payload?.explanation || ''
  if (current === merged && (!comp.payload?.explanationEn || comp.payload.explanationEn === mergedEn)) continue
  const next = { ...comp.payload, explanation: merged }
  if (comp.payload?.explanationEn && mergedEn) next.explanationEn = mergedEn
  await pool.query('UPDATE igclass_items SET payload = CAST($1 AS jsonb), updated_at = now() WHERE id = $2', [JSON.stringify(next), comp.id])
  composites++
}
console.log('composites rebuilt', composites)
await pool.end()
