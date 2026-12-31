#!/usr/bin/env node
/**
 * Push paper-JSON `explanation` fields into igclass_items.payload.explanation
 * (leaf rows only; composite parents keep the `**label** officialAnswer` summary)
 * and refresh igclass_seed_state so the next boot does not re-seed the files.
 *
 * Usage (repo root, .env holds DATABASE_URL):
 *   node --env-file=.env .agents/skills/igclass-paper-conversion/scripts/sync_explanations_db.mjs 0606 [--apply]
 *   node --env-file=.env .agents/skills/igclass-paper-conversion/scripts/sync_explanations_db.mjs 0606,0580 --apply
 */
import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'

const args = process.argv.slice(2)
const prefixes = String(args.find(a => !a.startsWith('--')) || '').split(',').map(s => s.trim()).filter(Boolean)
const apply = args.includes('--apply')
if (!prefixes.length) {
  console.error('usage: sync_explanations_db.mjs <0606|0580,0625> [--apply]')
  process.exit(2)
}
const DIR = 'modules/igclass/server/data/papers'
const files = fs.readdirSync(DIR)
  .filter(f => /^\d{4}_[msw]\d\d_\d\d\.json$/.test(f) && prefixes.some(p => f.startsWith(p)))
  .sort()
if (!files.length) {
  console.error('no paper JSON matched', prefixes)
  process.exit(2)
}

/** Map JS code → explanation for every JSON part (single-part question = `pid-qN`, composite child = `pid-qN@label`). */
const wanted = new Map()
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))
  const base = d.id.replace(/_/g, '-')
  for (const q of d.questions || []) {
    const parts = q.parts || []
    for (const p of parts) {
      const code = parts.length === 1 ? `${base}-q${q.number}` : `${base}-q${q.number}@${p.label}`
      wanted.set(code, { pid: d.id, q: q.number, label: p.label, exp: p.explanation || '' })
    }
  }
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 })
const codes = [...wanted.keys()]
const { rows } = await pool.query(`
  SELECT i.id, i.code, i.type, i.payload->>'explanation' AS exp
    FROM igclass_items i
   WHERE i.category = 'question' AND i.type <> 'composite' AND i.code = ANY($1::text[])`, [codes])
console.log('papers', files.length, 'json parts', wanted.size, 'db leaf rows matched', rows.length)
const found = new Set(rows.map(r => r.code))
const absent = codes.filter(c => !found.has(c))
if (absent.length) {
  console.log('json parts with no DB leaf row', absent.length, absent.slice(0, 5))
  process.exit(1)
}
const changes = rows.filter(r => (r.exp || '') !== wanted.get(r.code).exp)
const empty = [...wanted.values()].filter(w => !w.exp).length
console.log('to update', changes.length, 'empty json explanations', empty)
if (apply && changes.length) {
  await pool.query('begin')
  for (const c of changes) {
    await pool.query(
      `UPDATE igclass_items SET payload = jsonb_set(payload, '{explanation}', to_jsonb($2::text)), updated_at = now() WHERE id = $1`,
      [c.id, wanted.get(c.code).exp])
  }
  await pool.query('commit')
  console.log('applied', changes.length)
}
if (apply) {
  let n = 0
  for (const f of files) {
    const id = f.replace(/\.json$/, '')
    const st = fs.statSync(path.join(DIR, f))
    const res = await pool.query(
      `UPDATE igclass_seed_state SET file_size = $2, file_mtime = $3, seeded_at = now() WHERE paper_id = $1`,
      [id, st.size, Math.round(st.mtimeMs)])
    n += res.rowCount ?? 0
  }
  console.log('seed_state rows refreshed', n)
}
await pool.end()
