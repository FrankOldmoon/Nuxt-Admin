// Sync grid-drawing required labels (options.requiredLabels + answer.labels)
// from paper JSON into igclass_items payloads.
//
// Run from repo root (needs DATABASE_URL in .env or environment):
//   node --env-file=.env --import tsx .agents/skills/igclass-paper-conversion/scripts/sync_drawing_labels_db.ts [--apply] <pid> [<pid> ...]
//
// Only `payload.options.requiredLabels` and `payload.answer.labels` are touched.
// Without dpid arguments every paper is scanned (dry-run shows drift).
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
const pids = args.filter(a => !a.startsWith('--'))
const files = fs.readdirSync(paperDir).filter(f => f.endsWith('.json') && (!pids.length || pids.some(pid => f === `${pid}.json`))).sort()

// code -> source leaf payload (composite child or standalone grid drawing)
const source = new Map<string, any>()
for (const file of files) {
  const paper = JSON.parse(fs.readFileSync(path.join(paperDir, file), 'utf8'))
  const items = paperToSeedItems(paper, 0) as any[]
  for (const item of items) {
    if (item.type === 'composite') {
      for (const sub of item.payload?.options?.questions ?? []) {
        if (sub.type === 'drawing' && sub.payload?.options?.kind === 'grid') {
          source.set(`${item.code}@${sub.label}`, sub.payload)
        }
      }
    } else if (item.type === 'drawing' && item.payload?.options?.kind === 'grid') {
      source.set(item.code, item.payload)
    }
  }
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const codes = [...source.keys()]
const { rows } = codes.length
  ? await pool.query(`SELECT id, code, payload FROM igclass_items WHERE type='drawing' AND code = ANY($1::text[])`, [codes])
  : { rows: [] as any[] }
console.log({ apply, papers: files.length, sourceDrawings: codes.length, dbMatched: rows.length })

const patches: Array<{ id: number, code: string, payload: any, requiredLabels: unknown, answerLabels: unknown }> = []
for (const row of rows) {
  const src = source.get(row.code)
  const p = structuredClone(row.payload || {})
  const wantLabels = src?.options?.requiredLabels ?? null
  const haveLabels = p?.options?.requiredLabels ?? null
  const wantAnswerLabels = src?.answer?.labels ?? null
  const haveAnswerLabels = p?.answer?.labels ?? null
  if (same(wantLabels, haveLabels) && same(wantAnswerLabels, haveAnswerLabels)) continue
  p.options = p.options || {}
  if (wantLabels === null) delete p.options.requiredLabels
  else p.options.requiredLabels = wantLabels
  p.answer = p.answer || {}
  if (wantAnswerLabels === null) delete p.answer.labels
  else p.answer.labels = wantAnswerLabels
  patches.push({ id: row.id, code: row.code, payload: p, requiredLabels: wantLabels, answerLabels: wantAnswerLabels })
}
console.log('to update', patches.length)
for (const pt of patches) console.log(' ', pt.code, 'requiredLabels=', JSON.stringify(pt.requiredLabels), 'answer.labels=', JSON.stringify(pt.answerLabels))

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
