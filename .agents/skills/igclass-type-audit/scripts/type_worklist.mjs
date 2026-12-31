// 按题型盘点叶子题：读 DB 的 igclass_items，按 type / 子型 / reviewTags 分组，
// 回绑每题的 paperId / question / label 供原卷 PDF 取证，并给出 itemHash（题目/规则变更检测）。
//
// 用法（仓库根）：
//   node .workbuddy/skills/igclass-type-audit/scripts/type_worklist.mjs --subject 0580
//   node .workbuddy/skills/igclass-type-audit/scripts/type_worklist.mjs --subject 0580 --type fill
//   node .workbuddy/skills/igclass-type-audit/scripts/type_worklist.mjs --subject 0606 --type drawing --subtype curve
//   node .workbuddy/skills/igclass-type-audit/scripts/type_worklist.mjs --subject 0580 --type free_response
//   node .workbuddy/skills/igclass-type-audit/scripts/type_worklist.mjs --subject 0580 --type fill --subtype numeric --out /tmp/x.json
//
// 产物：tmp/qa-<SUBJ>/type-audit/v1/worklist.json（全量叶子 + 统计）
//       tmp/qa-<SUBJ>/type-audit/v1/by-type/<group>.md（分组清单）
//       tmp/qa-<SUBJ>/type-audit/v1/groups/<group>.json（--type 指定时的分组清单，供 mk_type_report.py / prepare_sources.py）
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { Client } = require('pg')

const ROOT = path.resolve(import.meta.dirname, '../../../..')
const args = process.argv.slice(2)
const argOf = (k, d = '') => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const SUBJECT = argOf('--subject', '0580')
const TYPE = argOf('--type', '')
const SUBTYPE = argOf('--subtype', '')
const OUT = argOf('--out', '')

const TAGS = new Set(['proof', 'free_response', 'free_drawing'])
const QUESTION_TYPES = new Set(['fill', 'drawing', 'transform', 'select', 'timeline', 'matching', 'multiple_choice', 'single_choice', 'true_false', 'numberline'])

function dbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  if (process.env.IGCLASS_LOCAL_DB) return process.env.IGCLASS_LOCAL_DB
  const envPath = path.join(ROOT, '.env')
  if (fs.existsSync(envPath)) for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = /^\s*DATABASE_URL\s*=\s*["']?([^"'\n]+)/.exec(line)
    if (m) return m[1].trim()
  }
  return 'postgres://postgres:postgres@localhost:5432/nuxt_igclass'
}

const sha = v => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex')

function fillSubtype(o) {
  if (!o || typeof o !== 'object') return 'other'
  if (o.aiRubric || o.kind === 'ai' || o.mode === 'ai') return 'ai'
  const any = k => Array.isArray(o[k]) && o[k].some(Boolean)
  if (o.set) return 'set'
  const f = any('formula'), n = any('numeric'), r = any('regex'), kw = any('keywords')
  if (f && n) return 'formula+numeric'
  if (f) return 'formula'
  if (n) return 'numeric'
  if (r) return 'regex'
  if (kw) return 'keywords'
  if (o.sketch) return 'sketch'
  if (o.construction) return 'construction'
  return 'exact'
}

function drawingSubtype(o) {
  if (!o || typeof o !== 'object') return 'other'
  const mode = o.mode || (o.grid && o.grid.mode) || ''
  if (mode) return String(mode)
  if (o.hotspot) return 'hotspot'
  if (o.dial) return 'dial'
  if (o.venn) return 'venn'
  return 'other'
}

function subtypeOf(type, payload) {
  const o = payload?.options
  if (type === 'fill') return fillSubtype(o)
  if (type === 'drawing') return drawingSubtype(o)
  if (type === 'transform') return String(payload?.answer?.type || 'other')
  if (type === 'select') return 'select'
  if (type === 'timeline') return 'timeline'
  if (type === 'multiple_choice') return 'multiple_choice'
  return type
}

function paperOf(code, tags) {
  const t = Array.isArray(tags) ? tags.find(x => /^\d{4}_[a-z]\d{2}_\d{2}$/.test(String(x))) : null
  if (t) return String(t)
  const m = /^(\d{4})-([a-z]\d{2})-(\d{2})-q/.exec(code)
  return m ? `${m[1]}_${m[2]}_${m[3]}` : ''
}

function splitCode(code) {
  const m = /-q(\d+)(?:@(.*))?$/.exec(code)
  if (!m) return { question: '', label: '' }
  return { question: m[1], label: m[2] ? `(${m[2].replace(/^\(|\)$/g, '')})` : '' }
}

// 组键：fill 按子型拆分（fill / fill-numeric / ...），其余 type 直接成组；标签审核直接用标签名成组。
function groupKeyOf(type, subtype, reviewTags, wantSubtype) {
  if (TAGS.has(type)) return type
  if (wantSubtype) return `${type}-${subtype}`
  return type
}

async function main() {
  const db = new Client({ connectionString: dbUrl() })
  await db.connect()
  let slug = `igcse-${SUBJECT}`
  const s = await db.query('select id, slug from igclass_subjects where slug = $1 or slug = $2 order by (slug = $1) desc limit 1', [slug, `alevel-${SUBJECT}`])
  if (!s.rows.length) { console.error('subject slug not found', slug); process.exit(1) }
  slug = s.rows[0].slug
  const rows = (await db.query(
    `select i.id, i.code, i.type, i.tags, i.content, i.summary, i.payload, i.parent_id
     from igclass_items i
     where i.subject_id = $1 and i.category = 'question' and i.type <> 'composite'`, [s.rows[0].id])).rows
  await db.end()

  const items = []
  for (const r of rows) {
    const p = r.payload || {}
    const meta = p.meta || {}
    const { question, label } = splitCode(r.code)
    const paperId = paperOf(r.code, r.tags)
    const subtype = subtypeOf(r.type, p)
    const reviewTags = Array.isArray(meta.reviewTags) ? meta.reviewTags.map(String) : []
    items.push({
      id: r.id,
      code: r.code,
      paperId,
      question,
      label,
      type: r.type,
      subtype,
      marks: Number(p.point ?? 0),
      reviewTags,
      title: String(r.content ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140),
      itemHash: sha({ code: r.code, type: r.type, content: r.content ?? '', summary: r.summary ?? '', payload: p }),
    })
  }
  const cmp = (a, b) => a.paperId.localeCompare(b.paperId) || Number(a.question) - Number(b.question) || a.label.localeCompare(b.label) || a.code.localeCompare(b.code)
  items.sort(cmp)

  const counts = { type: {}, subtype: {}, tag: {} }
  for (const it of items) {
    counts.type[it.type] = (counts.type[it.type] || 0) + 1
    const sk = `${it.type}:${it.subtype}`
    counts.subtype[sk] = (counts.subtype[sk] || 0) + 1
    for (const t of it.reviewTags) counts.tag[t] = (counts.tag[t] || 0) + 1
  }

  const dir = path.join(ROOT, 'tmp', `qa-${SUBJECT}`, 'type-audit', 'v1')
  fs.mkdirSync(path.join(dir, 'by-type'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'groups'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'worklist.json'), JSON.stringify({ subject: SUBJECT, slug, generatedAt: new Date().toISOString(), total: items.length, counts, items }, null, 1))

  // 分组映射（全量）
  const groups = new Map()
  const add = (key, it) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(it) }
  for (const it of items) {
    add(groupKeyOf(it.type, it.subtype, it.reviewTags, true), it)
    for (const t of it.reviewTags) add(t, it)
  }
  for (const [key, list] of groups) {
    const lines = [`# ${SUBJECT} · ${key}`, '', `共 ${list.length} 题 / ${list.reduce((a, x) => a + x.marks, 0)} 分`, '',
      '| 题目 | 卷 | 类型 | 子型 | 分值 | 标签 | 题干 |', '|---|---|---|---|---|---|---|']
    for (const it of list) lines.push(`| \`${it.code}\` | ${it.paperId} | ${it.type} | ${it.subtype} | ${it.marks} | ${it.reviewTags.join(',') || '-'} | ${it.title.replace(/\|/g, '/')} |`)
    fs.writeFileSync(path.join(dir, 'by-type', `${key}.md`), lines.join('\n') + '\n')
  }

  console.log(`subject ${slug}: leaves ${items.length}`)
  console.log('by type', JSON.stringify(counts.type))
  console.log('by subtype', JSON.stringify(counts.subtype))
  console.log('by tag', JSON.stringify(counts.tag))

  if (!TYPE) return
  if (!TAGS.has(TYPE) && !QUESTION_TYPES.has(TYPE)) { console.error('unknown --type', TYPE); process.exit(2) }
  let list = items
  if (TAGS.has(TYPE)) list = items.filter(it => it.reviewTags.includes(TYPE))
  else list = items.filter(it => it.type === TYPE)
  if (SUBTYPE) list = list.filter(it => it.subtype === SUBTYPE)
  const group = groupKeyOf(TYPE, SUBTYPE || 'all', [], Boolean(SUBTYPE))
  const outFile = OUT || path.join(dir, 'groups', `${group}.json`)
  fs.mkdirSync(path.dirname(outFile), { recursive: true })
  fs.writeFileSync(outFile, JSON.stringify({ subject: SUBJECT, slug, group, type: TYPE, subtype: SUBTYPE || null, generatedAt: new Date().toISOString(), total: list.length, marks: list.reduce((a, x) => a + x.marks, 0), items: list }, null, 1))
  console.log(`group ${group}: ${list.length} items / ${list.reduce((a, x) => a + x.marks, 0)} marks -> ${path.relative(ROOT, outFile)}`)
}

main().catch(e => { console.error(e); process.exit(1) })
