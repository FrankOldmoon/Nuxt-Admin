#!/usr/bin/env node
/** Audit explanation quality across IGCSE subjects (default: 0580 + 0606). */
import pg from 'pg'

const args = process.argv.slice(2)
const idx = args.indexOf('--subject')
const SUBJECTS = idx >= 0
  ? String(args[idx + 1] || '').split(',').map(s => s.trim()).filter(Boolean)
  : ['igcse-0580', 'igcse-0606']

const CONN = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nuxt_igclass'
const pool = new pg.Pool({ connectionString: CONN })
const { rows } = await pool.query(`
  SELECT i.id, i.code, i.type, i.parent_id, i.payload->>'explanation' AS exp,
         i.payload->'meta'->>'topic' AS topic, s.slug
    FROM igclass_items i
    JOIN igclass_subjects s ON s.id = i.subject_id
   WHERE s.slug = ANY($1::text[]) AND i.category = 'question'
   ORDER BY i.id
`, [SUBJECTS])

const stats = {}
const issues = { empty: [], short: [], unbalanced: [], truncated: [], ocr: [], cn: [] }
for (const r of rows) {
  const k = r.slug
  stats[k] ??= { total: 0, leaf: 0, composite: 0, short492: 0, detailed: 0, sumLen: 0, minLen: Infinity, maxLen: 0, hasKeyIdea: 0, hasFinal: 0 }
  const s = stats[k]
  const exp = r.exp || ''
  const len = exp.length
  const isLeaf = r.type !== 'composite'
  s.total++
  s[isLeaf ? 'leaf' : 'composite']++
  s.sumLen += len
  s.minLen = Math.min(s.minLen, len)
  s.maxLen = Math.max(s.maxLen, len)
  if (len < 80) s.short492++
  else s.detailed++
  if (/\*\*Key idea/i.test(exp)) s.hasKeyIdea++
  if (/\*\*Final answer/i.test(exp)) s.hasFinal++
  if (!exp.trim()) issues.empty.push(r.id)
  else if (isLeaf && len < 80) issues.short.push({ id: r.id, code: r.code, len, exp: exp.slice(0, 100) })
  if ((exp.match(/(?<!\\)\$/g) || []).length % 2 !== 0) issues.unbalanced.push(r.id)
  if (isLeaf && len > 300 && !/[.!?。]$|\$\$$|\)$/.test(exp.trim().slice(-5))) issues.truncated.push({ id: r.id, code: r.code, tail: exp.slice(-90) })
  if (/\bM1 for\b|\bB1 for\b|\bA1 for\b|0 G x G|\bcao\b/i.test(exp)) issues.ocr.push({ id: r.id, code: r.code, exp: exp.slice(0, 120) })
  if (/[\u4e00-\u9fa5]/.test(exp)) issues.cn.push(r.id)
}

for (const [k, s] of Object.entries(stats)) {
  s.avgLen = Math.round(s.sumLen / s.total)
  delete s.sumLen
}
console.log('=== STATS ===')
console.table(stats)
console.log('=== ISSUES ===')
for (const [k, v] of Object.entries(issues)) {
  console.log(k, Array.isArray(v) ? v.length : 0)
  if (v.length && k !== 'cn') console.log(JSON.stringify(v.slice(0, 10), null, 2))
}
await pool.end()
