// 题目审核问题标记（管理员题卡右上角图标的数据源）。
// 用法（仓库根）：
//   node .agents/skills/igclass-conversion-audit/scripts/item_issue.mjs add <code|itemId> "问题1" ["问题2" ...]
//   node .agents/skills/igclass-conversion-audit/scripts/item_issue.mjs list <code|itemId>
//   node .agents/skills/igclass-conversion-audit/scripts/item_issue.mjs fix <issueId> [<issueId> ...]   # 修复后删记录
//   node .agents/skills/igclass-conversion-audit/scripts/item_issue.mjs clear <code|itemId>            # 删该题全部问题
// 写入后：题卡右上角出现 ⚠ 图标（仅管理员可见），点击查看问题；删除后图标消失。
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { Client } = require('pg')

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

const [cmd, target, ...rest] = process.argv.slice(2)
const db = new Client({ connectionString: dbUrl() })

async function resolveItem(key) {
  if (/^\d+$/.test(String(key ?? ''))) {
    const { rows } = await db.query('SELECT id FROM igclass_items WHERE id = $1', [Number(key)])
    if (rows[0]) return Number(rows[0].id)
  }
  const { rows } = await db.query(
    `SELECT id FROM igclass_items WHERE code = $1 AND category = 'question'`,
    [String(key ?? '').trim()]
  )
  if (!rows[0]) throw new Error(`question not found: ${key}`)
  return Number(rows[0].id)
}

async function main() {
  await db.connect()
  if (cmd === 'add') {
    const itemId = await resolveItem(target)
    const messages = rest.map(m => String(m ?? '').trim()).filter(Boolean)
    if (!messages.length) throw new Error('add needs at least one message')
    for (const message of messages) {
      const { rows } = await db.query(
        `INSERT INTO igclass_item_issues (item_id, message) VALUES ($1, $2) RETURNING id`,
        [itemId, message]
      )
      console.log(`added #${rows[0].id} -> item ${itemId}: ${message}`)
    }
    return
  }
  if (cmd === 'list') {
    const itemId = await resolveItem(target)
    const { rows } = await db.query(
      `SELECT id, message, created_at FROM igclass_item_issues WHERE item_id = $1 ORDER BY id`, [itemId]
    )
    if (!rows.length) { console.log(`item ${itemId}: no issues`); return }
    for (const row of rows) console.log(`#${row.id} [${new Date(row.created_at).toISOString()}] ${row.message}`)
    return
  }
  if (cmd === 'fix') {
    const ids = [target, ...rest].filter(v => /^\d+$/.test(String(v ?? ''))).map(Number)
    if (!ids.length) throw new Error('fix needs issue ids')
    const { rowCount } = await db.query('DELETE FROM igclass_item_issues WHERE id = ANY($1::int[])', [ids])
    console.log(`deleted ${rowCount ?? 0} issue(s): ${ids.join(', ')}`)
    return
  }
  if (cmd === 'clear') {
    const itemId = await resolveItem(target)
    const { rowCount } = await db.query('DELETE FROM igclass_item_issues WHERE item_id = $1', [itemId])
    console.log(`item ${itemId}: deleted ${rowCount ?? 0} issue(s)`)
    return
  }
  console.error('usage: item_issue.mjs <add|list|fix|clear> <code|itemId|issueId> [...]')
  process.exitCode = 1
}

main().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => db.end())
