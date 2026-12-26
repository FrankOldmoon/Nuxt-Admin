#!/usr/bin/env node
/** Convert inline $$...$$ (mid-line display delimiters, unsupported by markdown-it) to $...$. */
import pg from 'pg'
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nuxt_igclass' })
const { rows } = await pool.query(`
  SELECT i.id, i.payload FROM igclass_items i
    JOIN igclass_subjects s ON s.id = i.subject_id
   WHERE s.slug IN ('igcse-0580','igcse-0606','igcse-0625') AND i.category = 'question'
`)
function fix(text) {
  if (!text || !text.includes('$$')) return text
  return text.split('\n').map(line => {
    if (/^[ \t]*\$\$/.test(line)) return line // keep genuine display-math blocks
    return line.replace(/\$\$([^\n$]+)\$\$/g, (_m, body) => `$${body}$`)
  }).join('\n')
}
let changed = 0
for (const row of rows) {
  const p = row.payload || {}
  const exp = fix(p.explanation)
  const expEn = fix(p.explanationEn)
  if (exp === p.explanation && expEn === p.explanationEn) continue
  const next = { ...p, explanation: exp }
  if (p.explanationEn !== undefined) next.explanationEn = expEn
  await pool.query('UPDATE igclass_items SET payload = CAST($1 AS jsonb), updated_at = now() WHERE id = $2', [JSON.stringify(next), row.id])
  changed++
}
console.log('fixed inline $$', changed)
await pool.end()
