// Sync fill answer specs (payload.answer + grading option flags/rubric) from
// paper JSON into igclass_items rows — used after regex → numeric/formula
// migrations. Only the listed codes are touched.
//
//   node --env-file=.env --import tsx .agents/skills/igclass-paper-conversion/scripts/sync_fill_answers_db.ts \
//     --codes tmp/codes.json [--apply]
//
// `codes.json` is a JSON array of DB item codes (`0580-w25-11-q28`,
// `0580-w25-11-q7@(a)`, ...). Without --codes every fill row of every paper is
// scanned as a dry run.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual as same } from 'node:util'
import pg from 'pg'
import { paperToSeedItems } from '../../../../modules/igclass/server/utils/paperImport'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const paperDir = path.join(repoRoot, 'modules/igclass/server/data/papers')
const args = process.argv.slice(2)
const apply = args.includes('--apply')
const codesIdx = args.indexOf('--codes')
const wantedCodes = codesIdx >= 0 ? new Set<string>(JSON.parse(fs.readFileSync(args[codesIdx + 1]!, 'utf8'))) : null

// Derive DB codes from each paper's own codeBase (some sample papers use e.g. `s24-41`).
const source = new Map<string, any>()
const includePaper = wantedCodes === null || [...wantedCodes].some(c => c.includes('-q'))
for (const file of fs.readdirSync(paperDir).filter(f => f.endsWith('.json')).sort()) {
  const paper = JSON.parse(fs.readFileSync(path.join(paperDir, file), 'utf8'))
  const codeBase = paper.codeBase ?? String(paper.id ?? file.replace(/\.json$/, '')).replace(/_/g, '-')
  const prefix = codeBase + '-q'
  if (wantedCodes !== null && ![...wantedCodes].some(c => c.startsWith(prefix))) continue
  const items = paperToSeedItems({ ...paper, codeBase }, 0) as any[]
  for (const item of items) {
    const leaves: Array<[string, any]> = []
    if (item.type === 'composite') {
      for (const sub of item.payload?.options?.questions ?? []) leaves.push([`${item.code}@${sub.label}`, sub])
    } else leaves.push([item.code, item])
    for (const [code, leaf] of leaves) {
      if (leaf.type !== 'fill') continue
      if (wantedCodes !== null && !wantedCodes.has(code)) continue
      source.set(code, JSON.parse(JSON.stringify(leaf.payload)))
    }
  }
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const codes = [...source.keys()]
const { rows } = codes.length
  ? await pool.query(`SELECT id, code, payload FROM igclass_items WHERE code = ANY($1::text[])`, [codes])
  : { rows: [] as any[] }
console.log({ apply, sourceFill: codes.length, dbMatched: rows.length })
const matched = new Set(rows.map(r => r.code))
const missing = codes.filter(c => !matched.has(c))
if (missing.length) console.log('missing in DB:', missing.length, missing.slice(0, 10))

const patches: Array<{ id: number, code: string, payload: any }> = []
for (const row of rows) {
  const src = source.get(row.code)
  const p = structuredClone(row.payload || {})
  let changed = false
  if (!same(p.answer ?? null, src?.answer ?? null)) { p.answer = src?.answer; changed = true }
  p.options = p.options || {}
  for (const k of ['regex', 'formula', 'numeric', 'numericRules', 'rubric', 'example']) {
    const want = src?.options?.[k]
    const have = p.options[k]
    if (want === undefined) {
      if (have !== undefined) { delete p.options[k]; changed = true }
    } else if (!same(have ?? null, want)) { p.options[k] = want; changed = true }
  }
  if (changed) patches.push({ id: row.id, code: row.code, payload: p })
}
console.log('to update', patches.length)
for (const pt of patches.slice(0, 20)) console.log(' ', pt.code)

if (apply && patches.length) {
  for (let i = 0; i < patches.length; i += 50) {
    const batch = patches.slice(i, i + 50)
    const res = await pool.query(
      `UPDATE igclass_items i SET payload=x.payload, updated_at=now()
         FROM jsonb_to_recordset($1::jsonb) AS x(id int, payload jsonb) WHERE i.id=x.id`,
      [JSON.stringify(batch.map(b => ({ id: b.id, payload: b.payload })))]
    )
    console.log('updated', res.rowCount)
  }
}
await pool.end()
