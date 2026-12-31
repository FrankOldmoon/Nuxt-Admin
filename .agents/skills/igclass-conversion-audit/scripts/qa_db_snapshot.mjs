// Snapshot / restore the QA account's igclass rows around browser simulation
// runs (paper_full_attempt.mjs). practice=true never writes progress / attempts
// / exp_log / user_stats, but a wrong submit still upserts igclass_mistakes, so
// the batch wrapper snapshots before and restores after.
//
// Usage (repo root, reads DATABASE_URL from .env):
//   node .workbuddy/skills/igclass-conversion-audit/scripts/qa_db_snapshot.mjs snapshot
//   node .workbuddy/skills/igclass-conversion-audit/scripts/qa_db_snapshot.mjs restore
//   node .workbuddy/skills/igclass-conversion-audit/scripts/qa_db_snapshot.mjs verify
//   node .workbuddy/skills/igclass-conversion-audit/scripts/qa_db_snapshot.mjs clean
//
// Env:
//   QA_USER_ID     admin user id used by the QA session cookie (default 1)
//   QA_DB_SNAPSHOT default tmp/qa-db-snapshot.json
//   DATABASE_URL   falls back to parsing .env in cwd
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { Client } = require('pg')

const cmd = process.argv[2] || 'snapshot'
const USER_ID = Number(process.env.QA_USER_ID || 1)
if (cmd === 'clean' && !process.env.QA_USER_ID) {
  console.error('clean 必须显式设置 QA_USER_ID（隔离账号 id），禁止使用默认账号')
  process.exit(2)
}
const SNAP = process.env.QA_DB_SNAPSHOT || path.join(process.cwd(), 'tmp', 'qa-db-snapshot.json')

function readEnv() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const envPath = path.join(process.cwd(), '.env')
  if (!fs.existsSync(envPath)) throw new Error('no DATABASE_URL and no .env')
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#') || !t.includes('=')) continue
    if (t.startsWith('DATABASE_URL=')) return t.slice('DATABASE_URL='.length).trim().replace(/^["']|["']$/g, '')
  }
  throw new Error('DATABASE_URL not found in .env')
}

const TABLES = ['igclass_mistakes', 'igclass_progress', 'igclass_attempts', 'igclass_exp_log', 'igclass_user_stats']

async function counts(c) {
  const out = {}
  for (const t of TABLES) {
    const r = await c.query(`select count(*)::int as n from ${t}`)
    const ra = await c.query(`select count(*)::int as n from ${t} where user_id = $1`, [USER_ID]).catch(() => ({ rows: [{ n: -1 }] }))
    out[t] = { total: r.rows[0].n, user: ra.rows[0].n }
  }
  return out
}

const iso = d => (d instanceof Date ? d.toISOString() : d)

async function snapshot(c) {
  const mistakes = (await c.query(
    `select id, user_id, item_id, answer, wrong_count, resolved, last_wrong_at, created_at, updated_at
     from igclass_mistakes where user_id = $1 order by item_id, id`, [USER_ID])).rows
  const stats = (await c.query(`select user_id, exp, updated_at from igclass_user_stats where user_id = $1`, [USER_ID])).rows
  const cnt = await counts(c)
  const snap = {
    takenAt: new Date().toISOString(),
    userId: USER_ID,
    counts: cnt,
    mistakes: mistakes.map(r => ({ ...r, last_wrong_at: iso(r.last_wrong_at), created_at: iso(r.created_at), updated_at: iso(r.updated_at) })),
    userStats: stats.map(r => ({ ...r, updated_at: iso(r.updated_at) })),
  }
  fs.mkdirSync(path.dirname(SNAP), { recursive: true })
  fs.writeFileSync(SNAP, JSON.stringify(snap, null, 1))
  console.log(`snapshot -> ${SNAP}`)
  console.log(`user ${USER_ID}: mistakes=${snap.mistakes.length} stats=${snap.userStats.length}`)
  console.log('counts', JSON.stringify(cnt))
}

function loadSnap() {
  if (!fs.existsSync(SNAP)) throw new Error(`snapshot not found: ${SNAP}`)
  return JSON.parse(fs.readFileSync(SNAP, 'utf8'))
}

async function restore(c) {
  const snap = loadSnap()
  if (snap.userId !== USER_ID) throw new Error(`snapshot userId ${snap.userId} != QA_USER_ID ${USER_ID}`)
  const keep = new Set(snap.mistakes.map(m => m.id))
  await c.query('begin')
  try {
    // 1) rows created/extended by the run: delete anything not in the snapshot
    const cur = (await c.query(
      `select id, user_id, item_id, answer, wrong_count, resolved, last_wrong_at, created_at, updated_at
       from igclass_mistakes where user_id = $1`, [USER_ID])).rows
    let deleted = 0
    for (const r of cur) {
      if (!keep.has(r.id)) {
        await c.query('delete from igclass_mistakes where id = $1', [r.id])
        deleted++
      }
    }
    // 2) rows present before but mutated by the run: put original values back
    let fixed = 0
    for (const m of snap.mistakes) {
      const now = cur.find(r => r.id === m.id)
      if (!now) {
        await c.query(
          `insert into igclass_mistakes (id, user_id, item_id, answer, wrong_count, resolved, last_wrong_at, created_at, updated_at)
           values ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9)`,
          [m.id, m.user_id, m.item_id, JSON.stringify(m.answer), m.wrong_count, m.resolved, m.last_wrong_at, m.created_at, m.updated_at])
        fixed++
        continue
      }
      const same = now.item_id === m.item_id
        && JSON.stringify(now.answer) === JSON.stringify(m.answer)
        && now.wrong_count === m.wrong_count
        && now.resolved === m.resolved
        && iso(now.last_wrong_at) === m.last_wrong_at
        && iso(now.updated_at) === m.updated_at
      if (!same) {
        await c.query(
          `update igclass_mistakes set item_id=$2, answer=$3::jsonb, wrong_count=$4, resolved=$5,
             last_wrong_at=$6, created_at=$7, updated_at=$8 where id=$1`,
          [m.id, m.item_id, JSON.stringify(m.answer), m.wrong_count, m.resolved, m.last_wrong_at, m.created_at, m.updated_at])
        fixed++
      }
    }
    await c.query('commit')
    console.log(`restore: deleted ${deleted} new row(s), reverted ${fixed} row(s)`)
  } catch (e) {
    await c.query('rollback')
    throw e
  }
  await verify(c)
}

/** Remove every submission record of the QA account (mistakes / progress / attempts / exp / stats / mastery / quiz). */
async function clean(c) {
  const tables = ['igclass_mistakes', 'igclass_progress', 'igclass_attempts', 'igclass_exp_log',
    'igclass_user_stats', 'igclass_mastery', 'igclass_quiz_records']
  for (const t of tables) {
    try {
      const r = await c.query(`delete from ${t} where user_id = $1`, [USER_ID])
      console.log(`clean ${t}: ${r.rowCount}`)
    } catch (e) {
      console.log(`clean ${t}: skipped (${String(e.message).slice(0, 50)})`)
    }
  }
  for (const t of tables) {
    try {
      const r = await c.query(`select count(*)::int as n from ${t} where user_id = $1`, [USER_ID])
      console.log(`after ${t}: ${r.rows[0].n}`)
    } catch {}
  }
}

async function verify(c) {
  const snap = fs.existsSync(SNAP) ? loadSnap() : null
  const cnt = await counts(c)
  console.log('counts now', JSON.stringify(cnt))
  if (!snap) { console.log('no snapshot -> nothing to compare'); return true }
  let ok = true
  for (const t of TABLES) {
    if (cnt[t].total !== snap.counts[t].total || cnt[t].user !== snap.counts[t].user) {
      console.log(`MISMATCH ${t}: total ${snap.counts[t].total} -> ${cnt[t].total}, user ${snap.counts[t].user} -> ${cnt[t].user}`)
      ok = false
    }
  }
  if (ok) console.log('verify: counts match snapshot')
  else process.exitCode = 1
  return ok
}

const c = new Client({ connectionString: readEnv() })
await c.connect()
try {
  if (cmd === 'snapshot') await snapshot(c)
  else if (cmd === 'restore') await restore(c)
  else if (cmd === 'verify') await verify(c)
  else if (cmd === 'clean') await clean(c)
  else { console.error('usage: qa_db_snapshot.mjs snapshot|restore|verify|clean'); process.exitCode = 2 }
} finally {
  await c.end()
}
