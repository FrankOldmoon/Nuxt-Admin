// 把审核 ledger 同步到数据库表 igclass_item_audits（每题一行，item_id 唯一）：verdict（pending/pass/fail）、
// 16 列 checks 证据、visual 复核 flags、item_hash（题目/规则变更后判过期）、ledger 来源与日期。
//
// 支持两种 ledger：
//   按题型  tmp/qa-<SUBJ>/type-audit/v1/<group>.json   （mk_type_report.py 生成）
//   按卷    tmp/qa-<SUBJ>/v8/<pid>/review.json          （mk_review_report.py 生成，--paper <pid>）
//
// 用法（仓库根，DATABASE_URL 读 .env）：
//   node .agents/skills/igclass-type-audit/scripts/sync_audit_db.mjs 0580 --type fill --subtype numeric --dry-run
//   node .agents/skills/igclass-type-audit/scripts/sync_audit_db.mjs 0580 --type fill --subtype numeric
//   node .agents/skills/igclass-type-audit/scripts/sync_audit_db.mjs 0580 --paper 0580_w25_11 [--dry-run]
//   node .agents/skills/igclass-type-audit/scripts/sync_audit_db.mjs 0580 --stats
//
// 规则：先跑 mk_type_report.py / mk_review_report.py（校验依赖+itemHash/收据版本后出报告），再跑本脚本写库；
// 依赖代码/题源/任一题目 itemHash 与当前 worklist.json 不一致时拒绝写库（先复审，不覆盖旧结论）。
// flags 取 pairs.json（visual_pair_check.mjs）同题的 flags；没有则保持 []。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { Client } = require('pg')
const ROOT = path.resolve(import.meta.dirname, '../../../..')
const CHECKS = ['source', 'marks', 'metadata', 'structure', 'positive', 'negative', 'blank', 'variants', 'rubric', 'explanation', 'answerDisplay', 'desktop', 'touch', 'preview', 'api', 'human']
const TAGS = new Set(['proof', 'free_response', 'free_drawing'])

const args = process.argv.slice(2)
const argOf = (k, d = '') => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const SUBJECT = args[0] && /^\d{4}$/.test(args[0]) ? args[0] : argOf('--subject', '0580')
const TYPE = argOf('--type', '')
const SUBTYPE = argOf('--subtype', '')
const PAPER = argOf('--paper', '')
const LEDGER_ARG = argOf('--ledger', '')
const DRY = args.includes('--dry-run')
const STATS = args.includes('--stats')
const STRICT_DEPS = args.includes('--strict-deps')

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
const shaFile = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')

function statusOf(cell) {
  if (!cell || typeof cell !== 'object' || typeof cell.evidence !== 'string' || !cell.evidence.trim()) return 'pending'
  return ['pass', 'fail', 'review', 'pending', 'na'].includes(cell.status) ? cell.status : 'pending'
}
function rollup(checks) {
  const states = CHECKS.map(k => statusOf(checks?.[k]))
  if (states.includes('fail')) return 'fail'
  if (!states.includes('pass') || states.includes('pending') || states.includes('review')) return 'pending'
  return 'pass'
}

async function write(client, subject, rows) {
  const counts = { pass: 0, pending: 0, fail: 0 }
  for (const r of rows) counts[r.verdict]++
  if (DRY) {
    console.log(`[dry-run] ${subject}: ${rows.length} rows`, counts, `flags>0: ${rows.filter(r => r.flags.length).length}`)
    return
  }
  let written = 0
  await client.query('begin')
  try {
    for (const r of rows) {
      const res = await client.query(
        `insert into igclass_item_audits
           (item_id, subject, paper_id, question_no, part_label, audit_type, subtype, verdict,
            checks, flags, item_hash, ledger, ledger_date, audited_at, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13,$14,now())
         on conflict (item_id) do update set
           subject = excluded.subject, paper_id = excluded.paper_id, question_no = excluded.question_no,
           part_label = excluded.part_label, audit_type = excluded.audit_type, subtype = excluded.subtype,
           verdict = excluded.verdict, checks = excluded.checks, flags = excluded.flags,
           item_hash = excluded.item_hash, ledger = excluded.ledger, ledger_date = excluded.ledger_date,
           audited_at = coalesce(excluded.audited_at, igclass_item_audits.audited_at),
           updated_at = now()`,
        [r.itemId, subject, r.paperId, r.questionNo, r.partLabel, r.auditType, r.subtype, r.verdict,
          JSON.stringify(r.checks), JSON.stringify(r.flags), r.itemHash, r.ledger, r.ledgerDate, r.auditedAt])
      written += res.rowCount || 0
    }
    await client.query('commit')
  } catch (e) {
    await client.query('rollback')
    throw e
  }
  console.log(`synced ${subject}: ${rows.length} rows (${written} upserts)`, counts, `flags>0: ${rows.filter(r => r.flags.length).length}`)
}

function rowOf(cur, it, checklist, ledgerRel, ledgerDate, flags) {
  return {
    itemId: cur.id, paperId: it.paperId || cur.paperId, questionNo: String(it.question ?? cur.question ?? ''),
    partLabel: it.label || '', auditType: it.auditType || cur.type || '', subtype: it.subtype || cur.subtype || '',
    verdict: rollup(checklist), checks: checklist || {}, flags, itemHash: it.itemHash || cur.itemHash,
    ledger: ledgerRel, ledgerDate, auditedAt: Object.keys(checklist || {}).length ? new Date().toISOString() : null,
  }
}

async function main() {
  const client = new Client({ connectionString: dbUrl() })
  await client.connect()
  try {
    if (STATS) {
      const r = await client.query(
        `select subject, audit_type, subtype, verdict, count(*)::int as n
         from igclass_item_audits group by 1,2,3,4 order by 1,2,3,4`)
      console.log('subject | type | subtype | verdict | n')
      for (const row of r.rows) console.log(`${row.subject} | ${row.audit_type} | ${row.subtype} | ${row.verdict} | ${row.n}`)
      const t = await client.query(`select count(*)::int as n from igclass_item_audits`)
      console.log('total rows', t.rows[0].n)
      return
    }
    if (!TYPE && !PAPER) { console.error('usage: sync_audit_db.mjs <subject> --type <group> [--subtype ...] [--dry-run] | --paper <pid> [--dry-run] | --stats'); process.exitCode = 2; return }
    const dir = path.join(ROOT, 'tmp', `qa-${SUBJECT}`, 'type-audit', 'v1')
    const worklistFile = path.join(dir, 'worklist.json')
    if (!fs.existsSync(worklistFile)) { console.error(`缺少 ${path.relative(ROOT, worklistFile)}；先 type_worklist.mjs`); process.exitCode = 2; return }
    const worklist = JSON.parse(fs.readFileSync(worklistFile, 'utf8'))
    const byCode = new Map(worklist.items.map(it => [it.code, it]))

    let flagsByCode = new Map()
    const pairsFile = path.join(dir, 'pairs.json')
    if (fs.existsSync(pairsFile)) {
      try {
        const pairs = JSON.parse(fs.readFileSync(pairsFile, 'utf8'))
        flagsByCode = new Map((pairs.items || []).map(x => [x.code, Array.isArray(x.flags) ? x.flags : []]))
      } catch {}
    }

    if (PAPER) {
      // ---- 按卷 ledger：tmp/qa-<SUBJ>/v8/<pid>/review.json ----
      const subj = PAPER.slice(0, 4)
      const ledgerFile = path.join(ROOT, 'tmp', `qa-${subj}`, 'v8', PAPER, 'review.json')
      const srcFile = path.join(ROOT, 'modules/igclass/server/data/papers', `${PAPER}.json`)
      if (!fs.existsSync(ledgerFile)) { console.error(`缺少 ${path.relative(ROOT, ledgerFile)}`); process.exitCode = 2; return }
      const ledger = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'))
      if (ledger.version !== 8 || ledger.paper !== PAPER) { console.error('ledger 不是 v8 或卷号不匹配'); process.exitCode = 2; return }
      if (!fs.existsSync(srcFile) || shaFile(srcFile) !== ledger.source) {
        console.error('拒绝写库：题源 paper JSON 已变更。先重跑 mk_review_report.py。'); process.exitCode = 1; return
      }
      const changedDep = Object.entries(ledger.dependencies || {}).filter(([f, h]) => !fs.existsSync(path.join(ROOT, f)) || shaFile(path.join(ROOT, f)) !== h).map(([f]) => f)
      if (changedDep.length) {
        const msg = `依赖文件已变化/缺失 ${changedDep.length}（${changedDep.slice(0, 5).join(', ')}）`
        if (STRICT_DEPS) { console.error('拒绝写库：' + msg + '。先重跑 mk_review_report.py。'); process.exitCode = 1; return }
        console.warn('WARN ' + msg + '；mk_review_report.py 已校验过版本，继续写库（加 --strict-deps 可拒绝）')
      }
      const ledgerRel = path.relative(ROOT, ledgerFile)
      const rows = [], missing = []
      for (const [key, part] of Object.entries(ledger.parts || {})) {
        const m = /^(\d+)(.*)$/.exec(key)
        if (!m) { missing.push(key); continue }
        const label = m[2] || ''
        // 单小问题在 paper JSON 里仍带 label '(a)'，DB 叶子题 code 不带 label（label=''）。
        const cur = worklist.items.find(it => it.paperId === PAPER && it.question === m[1] && (it.label || '') === label)
          || (label === '(a)' ? worklist.items.find(it => it.paperId === PAPER && it.question === m[1] && (it.label || '') === '') : undefined)
        if (!cur) { missing.push(key); continue }
        rows.push(rowOf(cur, { paperId: PAPER, question: m[1], label, subtype: cur.subtype, itemHash: cur.itemHash }, part.checks || {}, ledgerRel, ledger.date || '', flagsByCode.get(cur.code) || []))
      }
      if (missing.length) { console.error(`拒绝写库：ledger 小问无法对应 worklist 题目 ${missing.slice(0, 10).join(', ')}`); process.exitCode = 1; return }
      await write(client, subj, rows)
      console.log(`paper ${PAPER}: ledger=${ledgerRel}`)
      return
    }

    // ---- 按题型 ledger：tmp/qa-<SUBJ>/type-audit/v1/<group>.json ----
    const group = TAGS.has(TYPE) ? TYPE : (SUBTYPE ? `${TYPE}-${SUBTYPE}` : TYPE)
    const ledgerFile = LEDGER_ARG ? path.resolve(ROOT, LEDGER_ARG) : path.join(dir, `${group}.json`)
    if (!fs.existsSync(ledgerFile)) { console.error(`缺少 ledger ${path.relative(ROOT, ledgerFile)}；先 mk_type_report.py --init`); process.exitCode = 2; return }
    const ledger = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'))
    if (ledger.version !== 1 || ledger.subject !== SUBJECT || ledger.group !== group) { console.error('ledger schema/subject/group 不匹配'); process.exitCode = 2; return }
    const changedDep = Object.entries(ledger.dependencies || {}).filter(([f, h]) => !fs.existsSync(path.join(ROOT, f)) || shaFile(path.join(ROOT, f)) !== h).map(([f]) => f)
    const stale = []
    for (const [code, it] of Object.entries(ledger.items || {})) {
      const cur = byCode.get(code)
      if (!cur) stale.push(code + '(missing)')
      else if (cur.itemHash !== it.itemHash) stale.push(code + '(hash)')
    }
    if (changedDep.length || stale.length) {
      console.error(`拒绝写库：依赖变更 ${changedDep.join(',') || '无'}；题目变化 ${stale.length}（${stale.slice(0, 10).join(', ')}）。先复审并重新生成 ledger。`)
      process.exitCode = 1
      return
    }
    execFileSync('python3', [path.join(import.meta.dirname,'mk_type_report.py'), SUBJECT, '--type', TYPE,
      ...(SUBTYPE ? ['--subtype',SUBTYPE] : []), '--ledger',ledgerFile,'--check-only'], {cwd: ROOT})
    const live = await client.query('SELECT id,code,type,content,summary,payload FROM igclass_items WHERE id=ANY($1::int[])',
      [Object.values(ledger.items).map(it=>it.id)])
    if(live.rows.length!==Object.keys(ledger.items).length) throw new Error('题目集合变化')
    for(const {id,code,type,content,summary,payload} of live.rows) {
      const hash=crypto.createHash('sha256').update(JSON.stringify({code,type,content:content??'',summary:summary??'',payload:payload??{}})).digest('hex')
      if(ledger.items[code]?.id!==id || ledger.items[code].itemHash!==hash) throw new Error('数据库题目变化 '+code)
    }
    const ledgerRel = path.relative(ROOT, ledgerFile)
    const rows = []
    for (const [code, it] of Object.entries(ledger.items || {})) {
      const cur = byCode.get(code)
      rows.push(rowOf(cur, it, it.checks || {}, ledgerRel, ledger.date || '', flagsByCode.get(code) || []))
    }
    await write(client, SUBJECT, rows)
    console.log(`group ${group}: ledger=${ledgerRel}`)
  } finally {
    await client.end()
  }
}

main().catch(e => { console.error(e); process.exit(1) })
