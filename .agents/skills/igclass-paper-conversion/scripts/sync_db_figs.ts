// Sync figure fields (figure/figureSpec/stemFigure/stemFigureSpec) from paper JSON into DB payloads.
// Run in modules/igclass (bank() reads 'server/data/papers' relative to cwd):
//   ORIGINAL_DIR=../../tmp/qa-0580/backup-papers-2025figs ../../node_modules/.bin/tsx ../../.agents/skills/igclass-paper-conversion/scripts/sync_db_figs.ts [--apply] [paperIdFilter]
// ORIGINAL_DIR: pre-change paper JSON dir used only to log drift warnings for hoisted fields.
import { isDeepStrictEqual as same } from 'node:util'
import { Client } from 'pg'
import { bank } from '../../../../modules/igclass/scripts/igcse0580/bank.ts'

const apply = process.argv.includes('--apply')
const filter = process.argv.find(a => /^0580_[msw]\d\d_\d\d$/.test(a))
const FIELDS = ['figure', 'figureSpec', 'stemFigure', 'stemFigureSpec', 'needsDiagram']
const source = bank(process.env.PAPER_DIR || 'server/data/papers')
const old = process.env.ORIGINAL_DIR ? bank(process.env.ORIGINAL_DIR) : undefined
const db = new Client({ connectionString: process.env.IGCLASS_LOCAL_DB || 'postgres://postgres:postgres@localhost:5432/nuxt_igclass' })
async function run() {
  await db.connect()
  try {
    const codes = [...source.keys()].filter(c => !filter || c.startsWith(filter.replace(/_/g, '-')))
    const { rows } = await db.query(
      `select i.id, i.code, i.payload from igclass_items i join igclass_subjects s on s.id=i.subject_id where s.slug='igcse-0580' and i.code = ANY($1)`,
      [codes])
    const patches: any[] = []
    for (const row of rows) {
      const it = source.get(row.code)
      if (!it) continue
      const p = structuredClone(row.payload)
      let changed = false
      const oldIt = old?.get(row.code)
      for (const f of ['figure', 'figureSpec', 'stemFigure', 'stemFigureSpec']) {
        // conflict guard: DB field must still equal the backed-up source value
        if (oldIt && !same((p[f] ?? null), (oldIt.payload?.[f] ?? null))) {
          console.log('WARN drift', row.code, f, '(db hoisted field; overriding)')
        }
        const want = it.payload?.[f] === undefined ? undefined : it.payload[f]
        const have = p[f]
        if (same(want ?? null, have ?? null)) continue
        if (want === undefined || want === null) delete p[f]
        else p[f] = want
        changed = true
      }
      // needsDiagram lives on the part meta, not stored for most types; skip
      if (changed) patches.push({ id: row.id, code: row.code, payload: p })
    }
    console.log({ apply, rows: rows.length, updates: patches.length })
    for (const pt of patches.slice(0, 40)) console.log(' ', pt.code)
    if (apply) {
      for (let i = 0; i < patches.length; i += 50) {
        const batch = patches.slice(i, i + 50)
        const res = await db.query(
          `update igclass_items i set payload=x.payload, updated_at=now()
           from jsonb_to_recordset($1::jsonb) as x(id int, payload jsonb) where i.id=x.id`,
          [JSON.stringify(batch.map(b => ({ id: b.id, payload: b.payload })))])
        console.log('updated', res.rowCount)
      }
    }
  } finally { await db.end() }
}
run().catch(e => { console.error(String(e).slice(0, 400)); process.exitCode = 1 })
