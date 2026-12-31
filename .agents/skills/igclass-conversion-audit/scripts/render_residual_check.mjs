// 渲染残余项兜底检查（2026-12-31）：三列截图取消后，只针对「静态数据+代码判不了」的
// 纯渲染/观感残余项做一次轻量真浏览器检查，可选存图；不是对照截图，不替代源图列/DB/代码判读。
//
// 覆盖残余项：
//   - KaTeX 渲染错误 / 原始 LaTeX、未渲染 $...$、原始 markdown 图片语法泄漏
//   - 图片未加载（img 破损）、SVG 不可见（宽高≈0）
//   - 横向文字被裁（overflow hidden 且不可滚动）、纵向被裁
//   - 元素越出题目卡片边界（off-card）
//   - 输入控件互相重叠（controls-overlap）
//   - Submit 被遮挡（elementFromPoint 不是按钮/其后代）
//   - 交互画布 .igclass-grid 过小或被遮挡
//   - Symbols 工具条不在最后一个空下方、或被图片隔开
//
// 用法：
//   node .agents/skills/igclass-conversion-audit/scripts/render_residual_check.mjs <pid> [q1,q2,...|all]
// 产物：
//   tmp/qa-<SUBJ>/render-residual/<pid>-q<N>.json（每题 flags + 指标）
//   有 flag 或 QA_SHOTS=1 时另存 <pid>-q<N>.png（整题截图，仅人工复核用）
// 退出码：有任意 flag 时 1，否则 0。
//
// 环境变量：QA_BASE（默认 http://127.0.0.1:3000）、QA_COOKIE（默认 /tmp/qa0580.cookie）、
//           QA_SUBJECT_SLUG（默认按学科码：9xxx→alevel-<码>，其余→igcse-<码>）、
//           QA_SHOTS=1（无论有无 flag 都存图）、QA_ONLY_Q 不适用（用第二个参数）。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const [pidArg, qArg] = [process.argv[2], process.argv[3]]
if (!pidArg) { console.error('usage: render_residual_check.mjs <pid> [q1,q2,...|all]'); process.exit(2) }
const PID = pidArg
const SUBJ = PID.split('_')[0]
const SLUG = process.env.QA_SUBJECT_SLUG || (/^9\d{3}$/.test(SUBJ) ? `alevel-${SUBJ}` : `igcse-${SUBJ}`)
const BASE = process.env.QA_BASE || 'http://127.0.0.1:3000'
const cookieJar = process.env.QA_COOKIE || '/tmp/qa0580.cookie'
const session = fs.existsSync(cookieJar) ? fs.readFileSync(cookieJar, 'utf8').split('\n').find(l => /\tsession\t/.test(l))?.split('\t').pop() : ''
if (!session) { console.error('no session cookie in', cookieJar); process.exit(2) }
const PAPER_JSON = path.join(process.cwd(), 'modules/igclass/server/data/papers', `${PID}.json`)
let qlist = []
if (qArg && qArg !== 'all') qlist = qArg.split(',').map(s => s.trim()).filter(Boolean)
else {
  const d = JSON.parse(fs.readFileSync(PAPER_JSON, 'utf8'))
  qlist = (d.questions || []).map(q => String(q.number))
}
if (!qlist.length) { console.error('no questions for', PID); process.exit(2) }
const outDir = process.env.QA_RR_DIR || path.join(process.cwd(), 'tmp', `qa-${SUBJ}`, 'render-residual')
fs.mkdirSync(outDir, { recursive: true })

const b = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await b.newContext({ viewport: { width: 1400, height: 1200 } })
await ctx.addCookies([{ name: 'session', value: session, url: BASE }])
const page = await ctx.newPage()
const errs = []
page.on('pageerror', e => errs.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })

async function captureFull(loc) {
  if (!(await loc.count())) return null
  try {
    await loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
    const info = await loc.evaluate((el) => {
      const saved = []
      const remember = (n) => saved.push({ n, style: n.getAttribute('style') || '' })
      let n = el
      while (n && n !== document.documentElement) {
        remember(n)
        if (n !== el) { n.style.overflow = 'visible'; n.style.maxHeight = 'none'; n.style.height = 'auto'; n.style.minHeight = '0' }
        n = n.parentElement
      }
      for (const node of [document.body, document.documentElement]) { remember(node); node.style.overflow = 'visible'; node.style.height = 'auto'; node.style.maxHeight = 'none' }
      for (const node of document.querySelectorAll('body *')) {
        if (node === el || el.contains(node) || node.contains(el)) continue
        const cs = getComputedStyle(node)
        if ((cs.position === 'fixed' || cs.position === 'sticky') && cs.visibility !== 'hidden' && cs.display !== 'none') {
          const r = node.getBoundingClientRect()
          if (r.width > 0 && r.height > 0) { remember(node); node.style.visibility = 'hidden' }
        }
      }
      window.__rrLock = window.__rrLock || []
      window.__rrLock.push(saved)
      return { id: window.__rrLock.length - 1, height: el.scrollHeight }
    })
    const prev = page.viewportSize()
    const tall = Math.max(1200, Math.min(8000, info.height + 240))
    if (tall !== prev.height) await page.setViewportSize({ width: prev.width, height: tall })
    await page.waitForTimeout(120)
    const buf = await loc.screenshot({ timeout: 25000 })
    if (tall !== prev.height) await page.setViewportSize(prev)
    await page.evaluate((id) => {
      for (const s of ((window.__rrLock || [])[id] || [])) {
        if (s.style) s.n.setAttribute('style', s.style)
        else s.n.removeAttribute('style')
      }
    }, info.id)
    return buf
  } catch (e) {
    errs.push('capture: ' + String(e).slice(0, 120))
    return null
  }
}

await page.goto(`${BASE}/paper-check/${SLUG}/${PID}#${qlist[0]}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForSelector('[data-paper-view], [data-active-question]', { timeout: 90000 })
await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 60000 }).catch(() => {})
await page.waitForTimeout(600)

const toUrl = buf => `data:image/png;base64,${buf.toString('base64')}`
let anyFlag = false
for (const q of qlist) {
  const waitActive = (timeout) => page.waitForFunction((n) =>
    document.querySelector('[data-active-question]')?.getAttribute('data-active-question') === String(n), q, { timeout }).then(() => true).catch(() => false)
  let cur = null
  for (let i = 0; i < 3 && cur === null; i++) {
    try { cur = await page.evaluate(() => document.querySelector('[data-active-question]')?.getAttribute('data-active-question') ?? '') }
    catch { await page.waitForTimeout(300) }
  }
  if (String(cur) !== String(q)) {
    await page.evaluate((n) => { if (location.hash !== '#' + n) location.hash = '#' + n }, q).catch(() => {})
    const ok = await waitActive(6000)
    if (!ok) {
      await page.goto(`${BASE}/paper-check/${SLUG}/${PID}#${q}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
      await page.waitForSelector('[data-paper-view], [data-active-question]', { timeout: 90000 })
      await waitActive(20000)
    }
  }
  await page.waitForFunction((n) => {
    const el = document.querySelector('[data-active-question]')
    if (!el || String(el.getAttribute('data-active-question')) !== String(n)) return false
    if (el.innerText.trim().length < 3) return false
    if ([...el.querySelectorAll('img')].some(i => !i.complete || i.naturalWidth === 0)) return false
    return true
  }, q, { timeout: 20000 }).catch(() => {})
  await page.evaluate(() => document.fonts.ready).catch(() => {})
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {})

  const res = await page.evaluate(() => {
    const root = document.querySelector('[data-active-question]')
    if (!root) return { missing: true, flags: ['no-active-question'] }
    const flags = []
    const detail = {}
    const rectOf = el => el.getBoundingClientRect()
    const visible = el => { const r = rectOf(el); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }

    // 1) KaTeX / raw markup leak
    const txt = root.innerText || ''
    const katexErr = root.querySelectorAll('.katex-error').length
    if (katexErr) { flags.push(`katex-error x${katexErr}`); detail.katexErrors = katexErr }
    if (/\\(?:frac|sqrt|begin\{|end\{|left|right|cdot|times|leq|geq|neq|approx|theta|alpha|beta|gamma|pi\b|circ|degree|mathrm\{|text\{)/.test(txt)) {
      flags.push('raw-latex-leak'); detail.rawLatex = (txt.match(/\\(?:frac|sqrt|begin\{|end\{|left|right|cdot|times|leq|geq|neq|theta|alpha|beta|pi\b|circ|degree)[^\s]{0,20}/) || [''])[0]
    }
    if (/\$[^$\n]{1,60}\$/.test(txt)) flags.push('unrendered-dollar')
    if (/!\[[^\]\n]*\]\(/.test(txt)) flags.push('raw-markdown-image')

    // 2) images / svg
    // 只查可见图片：折叠的 <details data-composite-details> 里子题预览副本用的是懒加载图，未展开时 complete=false 会误报
    const imgs = [...root.querySelectorAll('img')].filter(el => {
      if (el.closest('[hidden]')) return false
      const d = el.closest('details'); if (d && !d.open) return false
      return visible(el)
    })
    const broken = imgs.filter(i => !i.complete || i.naturalWidth === 0)
    if (broken.length) { flags.push(`img-broken x${broken.length}`); detail.brokenImgs = broken.slice(0, 3).map(i => (i.getAttribute('src') || '').slice(-60)) }
    const svgs = [...root.querySelectorAll('svg')]
    const zeroSvg = svgs.filter(s => { const r = rectOf(s); return visible(s) ? (r.width < 2 || r.height < 2) : false })
    if (zeroSvg.length) { flags.push(`svg-invisible x${zeroSvg.length}`) }

    // 3) layout: clipped text / off-card / overlap / submit / grid / symbols
    const rootRect = rectOf(root)
    const clippedX = []
    for (const el of root.querySelectorAll('*')) {
      if (!visible(el) || el instanceof SVGElement) continue
      // KaTeX 的 MathML 层 / sr-only 节点是屏读用隐藏结构（clip 1px），不算视觉裁切
      if (el.closest('.katex-mathml') || el.classList.contains('sr-only') || el.getAttribute('aria-hidden') === 'true') continue
      const cs = getComputedStyle(el)
      if (el.scrollWidth > el.clientWidth + 2 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') {
        clippedX.push({ tag: el.tagName, cls: String(el.className || '').slice(0, 50), d: el.scrollWidth - el.clientWidth, t: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 30) })
      }
    }
    if (clippedX.length) { flags.push(`text-clipped-x x${clippedX.length}`); detail.clippedX = clippedX.slice(0, 3) }

    const offCard = []
    for (const el of root.querySelectorAll('img, svg, math-field, input, button, table, .igclass-grid')) {
      if (!visible(el) || el.closest('[data-composite-details]')) continue
      const r = rectOf(el)
      if (r.left < rootRect.left - 2 || r.right > rootRect.right + 2) {
        offCard.push({ tag: el.tagName, cls: String(el.className || '').slice(0, 40), right: Math.round(r.right), cardRight: Math.round(rootRect.right) })
      }
    }
    if (offCard.length) { flags.push(`off-card x${offCard.length}`); detail.offCard = offCard.slice(0, 3) }

    const controls = [...root.querySelectorAll('math-field, input:not([type="hidden"]), textarea')].filter(visible)
    const overlaps = []
    for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
      const a = rectOf(controls[i]); const b = rectOf(controls[j])
      const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
      const inter = ix * iy
      const minArea = Math.min(a.width * a.height, b.width * b.height)
      if (inter > 0.35 * minArea && minArea > 0) overlaps.push([i, j])
    }
    if (overlaps.length) { flags.push(`controls-overlap x${overlaps.length}`); detail.overlaps = overlaps.length }

    const submit = [...root.querySelectorAll('button')].find(bt => /^(submit|提交|提交答案)$/i.test((bt.innerText || '').trim()) && visible(bt) && !bt.closest('[data-composite-details]'))
    if (submit) {
      const r = rectOf(submit)
      const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2))
      if (el && !submit.contains(el)) { flags.push('submit-covered'); detail.submitCoveredBy = String(el.tagName) + '.' + String(el.className || '').slice(0, 30) }
    }

    const grid = [...root.querySelectorAll('.igclass-grid')].find(visible)
    if (grid) {
      const r = rectOf(grid)
      if (r.width < 100 || r.height < 80) { flags.push('grid-too-small'); detail.gridSize = [Math.round(r.width), Math.round(r.height)] }
      const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2))
      if (el && !grid.contains(el)) { flags.push('grid-covered'); detail.gridCoveredBy = String(el.tagName) + '.' + String(el.className || '').slice(0, 30) }
    }

    const sym = root.querySelector('[data-symbols]')
    if (sym && visible(sym)) {
      // Symbols 条属于某一个 fill（复合题有多个子题）：只在它所属的 fill 容器里找「最后一个空」。
      const scope = sym.parentElement || root
      let blanks = [...scope.querySelectorAll('math-field, input:not([type="hidden"]), textarea')].filter(visible)
        .filter(el => !el.closest('[data-symbols]') && !el.closest('[data-composite-details]'))
      if (!blanks.length) blanks = [...root.querySelectorAll('math-field, input:not([type="hidden"]), textarea')].filter(visible)
      const lastBlankEl = blanks[blanks.length - 1]
      const lastBlank = lastBlankEl ? rectOf(lastBlankEl) : null
      const sr = rectOf(sym)
      if (lastBlank && sr.top < lastBlank.bottom - 4) { flags.push('symbols-above-blank'); detail.symbolsTop = Math.round(sr.top); detail.lastBlankBottom = Math.round(lastBlank.bottom) }
      if (lastBlank) {
        const between = [...scope.querySelectorAll('img, svg')].filter(visible).some(el => {
          const r = rectOf(el); const cy = r.top + r.height / 2
          return cy > lastBlank.bottom + 2 && cy < sr.top - 2
        })
        if (between) flags.push('symbols-separated-by-image')
      }
    }

    return { flags, detail, imgCount: imgs.length, svgCount: svgs.length, controls: controls.length, hasGrid: !!grid, hasSymbols: !!sym }
  })

  const rec = { pid: PID, q: String(q), ...res }
  if (res.missing) { anyFlag = true }
  if (res.flags?.length) anyFlag = true
  if ((res.flags || []).length || process.env.QA_SHOTS === '1') {
    const buf = await captureFull(page.locator('[data-active-question]').first())
    if (buf) {
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#f3f4f6}.wrap{padding:10px}.card{border:1px solid #ccc;background:#fff;padding:6px}.card img{display:block;width:100%;height:auto}.t{font:12px sans-serif;color:#555;margin:0 0 6px}</style></head><body><div class="wrap"><div class="t">${PID} Q${q} · 渲染残余项兜底截图（flags: ${(res.flags || []).join('; ') || '0'}）</div><div class="card"><img src="${toUrl(buf)}"/></div></div></body></html>`
      const cp = await ctx.newPage()
      await cp.setViewportSize({ width: 900, height: 200 })
      await cp.setContent(html)
      await cp.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 10000 }).catch(() => {})
      const shot = path.join(outDir, `${PID}-q${q}.png`)
      await cp.screenshot({ path: shot, fullPage: true })
      await cp.close()
      rec.screenshot = path.relative(process.cwd(), shot)
    }
  }
  fs.writeFileSync(path.join(outDir, `${PID}-q${q}.json`), JSON.stringify(rec, null, 2))
  console.log(`${PID} Q${q} :: ${rec.flags?.length ? rec.flags.join('; ') : 'OK'}${rec.detail && Object.keys(rec.detail).length ? ' :: ' + JSON.stringify(rec.detail).slice(0, 160) : ''}`)
}
console.log('errors', errs.length, errs.slice(0, 2))
await b.close()
process.exit(anyFlag ? 1 : 0)
