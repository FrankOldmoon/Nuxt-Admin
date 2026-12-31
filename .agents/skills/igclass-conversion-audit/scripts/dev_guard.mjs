#!/usr/bin/env node
// 监视并自动重启 Nuxt dev 服务器（健康检查失败/超时 → 清理僵死进程 → 重启）
//
// 用法（后台/前台均可）：
//   node .agents/skills/igclass-conversion-audit/scripts/dev_guard.mjs
// 环境变量：
//   QA_BASE=http://127.0.0.1:3000  QA_DEV_LOG=/tmp/nuxt_dev_guard.log
//   QA_GUARD_INTERVAL=5 (秒)  QA_GUARD_FAILS=4 (连续失败次数)  QA_GUARD_TIMEOUT_MS=12000 (单次探活超时)
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../../../..')
const BASE = process.env.QA_BASE || 'http://127.0.0.1:3000'
const LOG = process.env.QA_DEV_LOG || '/tmp/nuxt_dev_guard.log'
const INTERVAL = Number(process.env.QA_GUARD_INTERVAL || 5)
const FAILS = Number(process.env.QA_GUARD_FAILS || 4)
const TIMEOUT = Number(process.env.QA_GUARD_TIMEOUT_MS || 12000)

let child = null
let starting = false
let fails = 0

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`
  console.log(line)
  try { fs.appendFileSync(LOG, line + '\n') } catch {}
}
async function healthy() {
  try {
    const r = await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(TIMEOUT) })
    return r.ok
  } catch { return false }
}
function killDev() {
  for (const pat of ['playwright_chromiumdev_profile', 'nuxt.mjs dev', '@nuxt/cli/dist/dev']) {
    try { execFileSync('pkill', ['-f', pat], { stdio: 'ignore' }) } catch {}
  }
}
function startDev() {
  if (starting || child) return
  starting = true
  log(`starting pnpm dev (cwd=${ROOT})`)
  try {
    const out = fs.openSync(LOG, 'a')
    const proc = spawn('pnpm', ['dev'], { cwd: ROOT, stdio: ['ignore', out, out], env: process.env })
    child = proc
    proc.on('exit', (code, sig) => { log(`pnpm dev exited code=${code} sig=${sig}`); if (child === proc) child = null; starting = false })
    proc.on('error', (e) => { log('spawn error: ' + e.message); if (child === proc) child = null; starting = false })
  } catch (e) {
    log('spawn failed: ' + String(e))
    starting = false
    return
  }
  setTimeout(() => { starting = false }, 2000)
}
async function waitHealthy(maxSec = 120) {
  const t0 = Date.now()
  while (Date.now() - t0 < maxSec * 1000) {
    if (await healthy()) { log(`dev healthy after ${Math.round((Date.now() - t0) / 1000)}s`); return true }
    if (!child) { log('dev process exited before becoming healthy'); return false }
    await new Promise(r => setTimeout(r, 2000))
  }
  return false
}
async function restart() {
  log('restarting dev server')
  const old = child
  child = null
  starting = false
  try { if (old) old.kill('SIGKILL') } catch {}
  killDev()
  await new Promise(r => setTimeout(r, 1200))
  fails = 0
  startDev()
  const ok = await waitHealthy(120)
  log(ok ? 'restart ok' : 'restart FAILED (will keep monitoring/retrying)')
}
async function main() {
  log(`guard up: base=${BASE} root=${ROOT} interval=${INTERVAL}s fails=${FAILS} log=${LOG}`)
  if (await healthy()) log('existing dev server healthy; monitoring')
  else { await restart() }
  while (true) {
    await new Promise(r => setTimeout(r, INTERVAL * 1000))
    if (await healthy()) {
      if (fails) log('dev recovered')
      fails = 0
      continue
    }
    fails++
    log(`health check failed (${fails}/${FAILS})`)
    if (fails >= FAILS) await restart()
  }
}
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    log(`guard ${sig}: stopping`)
    if (child) { try { child.kill('SIGTERM') } catch {} }
    killDev()
    setTimeout(() => process.exit(0), 300)
  })
}
main().catch(e => { log('fatal: ' + String(e)); process.exit(1) })
