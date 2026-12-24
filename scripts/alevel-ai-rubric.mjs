// One-shot migration runner (plain JS, no Nuxt aliases needed).
// Converts A-Level catch-all fill rows to AI-rubric short-answer rows.
import pg from 'pg'

const CATCH_ALL = [
  '.+',
  '^[\\s\\S]+$',
  '^.+$',
  '^(?:See the mark scheme guidance below|.+)$'
]

const pool = new pg.Pool({ connectionString: 'postgres://postgres:postgres@localhost:5432/nuxt_igclass' })

const { rows } = await pool.query(
  `SELECT p.id, p.payload, s.slug AS subject
     FROM igclass_items p
     JOIN igclass_subjects s ON s.id = p.subject_id
    WHERE s.slug LIKE 'alevel-%'
      AND p.category = 'question'
      AND p.type = 'fill'
      AND p.payload->'answer'->>0 = ANY($1::text[])`,
  [CATCH_ALL]
)

const perSubject = {}
const client = await pool.connect()
for (const row of rows) {
  const payload = row.payload ?? {}
  const options = { ...(payload.options ?? {}) }
  options.aiRubric = true
  delete options.regex
  delete options.formula
  delete options.set
  const next = { ...payload, answer: ['^[\\s\\S]+$'], options }
  const res = await client.query(
    `UPDATE igclass_items
        SET type = 'short-answer', payload = CAST($1 AS jsonb), updated_at = now()
      WHERE id = $2 AND type = 'fill'`,
    [JSON.stringify(next), row.id]
  )
  if (res.rowCount) perSubject[row.subject] = (perSubject[row.subject] ?? 0) + 1
}
client.release()
console.log('converted', rows.length, JSON.stringify(perSubject))
await pool.end()
