// 元数据体检：tags（冗余/缺失/子题继承）、难度评估（0580 assessment D1–D5 + signals）、分数一致性。
// 用法（仓库根）：node .agents/skills/igclass-conversion-audit/scripts/metadata_audit.mjs [--subject 0580] [--out reports/0580-metadata-audit.json]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { Client } = require('pg')

const args = process.argv.slice(2)
const argOf = (k, d = '') => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const SUBJECT = argOf('--subject', '0580')
const OUT = argOf('--out', '')

function dbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  if (process.env.IGCLASS_LOCAL_DB) return process.env.IGCLASS_LOCAL_DB
  const envPath = path.join(process.cwd(), '.env')
  if (fs.existsSync(envPath)) for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = /^\s*DATABASE_URL\s*=\s*["']?([^"'\n]+)/.exec(line)
    if (m) return m[1].trim()
  }
  return 'postgres://postgres:postgres@localhost:5432/nuxt_igclass'
}

const SESSIONS = new Set(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'May/June', 'October/November', 'February/March'])
const REDUNDANT = (t, meta) => {
  if (meta?.year != null && t === String(meta.year)) return true
  if (meta?.session && t === String(meta.session)) return true
  if (meta?.paper != null && (t === `Paper ${meta.paper}` || /^Paper\s+\d+$/i.test(t) && String(meta.paper) === t.replace(/\D+/g, ''))) return true
  if (/^\d{4}$/.test(t) || /^Paper\s+\d+$/i.test(t)) return true
  if (SESSIONS.has(t)) return true
  return false
}

const db = new Client({ connectionString: dbUrl() })
const issues = []
const add = (kind, code, detail = '') => issues.push({ kind, code, detail: String(detail).slice(0, 160) })

async function main() {
  await db.connect()
  const { rows } = await db.query(
    `select i.id, i.code, i.type, i.parent_id, i.tags, i.difficulty, i.payload->>'point' as point,
            i.payload->'meta' as meta, s.slug
     from igclass_items i join igclass_subjects s on s.id = i.subject_id
     where i.category = 'question' and s.slug = $1`, [`igcse-${SUBJECT}`])
  console.log('items', rows.length)
  const byId = new Map(rows.map(r => [r.id, r]))
  const diffDist = {}; let assessN = 0
  for (const r of rows) {
    const tags = Array.isArray(r.tags) ? r.tags.map(String) : []
    const meta = r.meta || {}
    if (!tags.length) add('tag-empty', r.code)
    if (tags.length && meta.year != null) {
      for (const t of tags.slice(1)) if (REDUNDANT(t, meta)) add('tag-redundant', r.code, t)
    }
  }
  // composite parent <-> child
  for (const r of rows) {
    const kids = rows.filter(k => k.parent_id === r.id)
    if (r.type === 'composite' && !kids.length) continue
    if (r.type === 'composite') {
      if (!Array.isArray(r.tags) || !r.tags.length) add('parent-tags-missing', r.code)
    }
    if (r.parent_id) {
      const parent = byId.get(r.parent_id)
      if (!Array.isArray(r.tags) || !r.tags.length) add('child-tags-missing', r.code)
      const codes = r.meta?.syllabusCodes
      if (!Array.isArray(codes) || !codes.length) {
        const pCodes = parent?.meta?.syllabusCodes
        if (!Array.isArray(pCodes) || !pCodes.length) add('child-syllabus-codes-missing', r.code)
      }
    }
  }
  // difficulty assessment (0580 maths parts)
  let topDiffBad = 0
  if (SUBJECT === '0580') {
    for (const r of rows) {
      if (!r.parent_id) continue
      const a = r.meta?.assessment
      if (!a) { add('difficulty-missing', r.code); continue }
      assessN++
      const d = Number(a.difficulty)
      if (![1, 2, 3, 4, 5].includes(d)) add('difficulty-invalid', r.code, `difficulty=${a.difficulty}`)
      diffDist[d] = (diffDist[d] || 0) + 1
      if (!Array.isArray(a.signals) || !a.signals.length) add('difficulty-signals-missing', r.code)
      if (!Array.isArray(a.skills) || !a.skills.length) add('difficulty-skills-missing', r.code)
    }
    for (const r of rows) {
      if (r.parent_id || r.type !== 'composite') continue
      const kids = rows.filter(k => k.parent_id === r.id).map(k => Number(k.meta?.assessment?.difficulty) || 0)
      if (kids.length && kids.some(Boolean) && Number(r.difficulty) !== Math.max(...kids)) {
        add('parent-difficulty-not-max-child', r.code, `parent=${r.difficulty} maxchild=${Math.max(...kids)}`)
        topDiffBad++
      }
    }
  }
  // marks: child point sum == parent point
  for (const r of rows) {
    if (r.parent_id) continue
    const kids = rows.filter(k => k.parent_id === r.id)
    if (!kids.length) continue
    const sum = kids.reduce((a, k) => a + Number(k.point || 0), 0)
    if (sum !== Number(r.point || 0)) add('marks-sum-mismatch', r.code, `parent=${r.point} sum=${sum}`)
  }
  const by = {}
  for (const x of issues) by[x.kind] = (by[x.kind] || 0) + 1
  console.log('issues', issues.length, by)
  console.log('assessment difficulty distribution', diffDist, 'assessed', assessN)
  for (const k of Object.keys(by)) console.log('  ', k, issues.filter(x => x.kind === k).slice(0, 5).map(x => x.code + (x.detail ? ':' + x.detail : '')).join(' '))
  if (OUT) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ subject: SUBJECT, items: rows.length, summary: by, difficultyDistribution: diffDist, issues }, null, 1)); console.log('wrote', OUT) }
  await db.end()
}
main().catch(e => { console.error(e); process.exit(1) })
