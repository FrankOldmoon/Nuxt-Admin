// Dump igclass DB explanations to a JSON map:
//   { "<paperId>": { "<q>@<label>": "<markdown>", "<q>": "<markdown for single-part>" } }
// Supports all IGCSE subjects (0455/0460/0478/0509/0510/0580/0606/0610/0620/0625) and the legacy
// 0580 `s24-41-q1@(b)` code form. Old 0478 `igcse-0478-cs-q-1001` codes are skipped (paper JSON carries explanation).
// Usage (repo root): node .agents/skills/igclass-paper-overlay/scripts/dump_db_explanations.mjs [outFile]
import fs from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { Pool } = require('pg')

const outFile = process.argv[2] || '/tmp/db_expl.json'
const env = fs.readFileSync('.env', 'utf8')
const url = (env.match(/^DATABASE_URL=(.*)$/m) || [])[1]?.trim()
if (!url) throw new Error('DATABASE_URL missing in .env')

const pool = new Pool({ connectionString: url })
const { rows } = await pool.query(
  `SELECT s.slug, i.code, i.payload->>'explanation' AS ex
     FROM igclass_items i
     JOIN igclass_subjects s ON s.id = i.subject_id
    WHERE i.category = 'question'
      AND (s.slug LIKE 'igcse-%' OR s.slug LIKE 'alevel-%')
      AND i.payload->>'explanation' IS NOT NULL
      AND i.payload->>'explanation' <> ''`
)
const out = {}
const counts = {}
let hit = 0
let skip = 0
for (const r of rows) {
  const stats = counts[r.slug] ||= { hit: 0, skipped: 0 }
  let pid, key
  let m = /^(\d{4})-([smw])(\d{2})-(\d{2})-q(\d+)@?(.*)$/.exec(r.code)
  if (m) {
    pid = `${m[1]}_${m[2]}${m[3]}_${m[4]}`
    key = m[6] ? `${m[5]}@${m[6]}` : `${m[5]}`
  } else {
    // legacy 0580: s24-41-q1@(b)
    m = /^([smw])(\d{2})-(\d{2})-q(\d+)@?(.*)$/.exec(r.code)
    if (!m || r.slug !== "igcse-0580") { stats.skipped++; skip++; continue }
    pid = `0580_${m[1]}${m[2]}_${m[3]}`
    key = m[5] ? `${m[4]}@${m[5]}` : `${m[4]}`
  }
  ;(out[pid] ||= {})[key] = r.ex
  hit++
  stats.hit++
}
fs.writeFileSync(outFile, JSON.stringify(out))
console.log(`[dump_db_explanations] papers=${Object.keys(out).length} hit=${hit} skipped=${skip} -> ${outFile}`)
console.table(counts)
await pool.end()
