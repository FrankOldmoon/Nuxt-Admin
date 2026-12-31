// 兜底目视对照：逐题生成「渲染题卡 | 原卷 QP SVG 裁图（+ MS 裁图）」左右配对图并做结构级检查。
//
// 定位：只在文本取证（source_pdf_extract.py）覆盖不到的地方兜底 / 组成人工复核队列（图片型公式框、OCR 漏字、
// 小号轴刻度、图文错位），不替代文本取证，也不做像素级 diff（PDF 字形轮廓 vs KaTeX 排版永远不逐像素相等）。
//
// 用法（仓库根，dev 已在 127.0.0.1:3000 监听，管理员 cookie jar 见 QA_COOKIE）：
//   QA_COOKIE=/tmp/qa0580.cookie node .agents/skills/igclass-type-audit/scripts/visual_pair_check.mjs --subject 0580 --type fill --subtype numeric --limit 5
//   QA_COOKIE=/tmp/qa0580.cookie node .agents/skills/igclass-type-audit/scripts/visual_pair_check.mjs --subject 0580 --type fill --subtype numeric --codes 0580-w25-11-q14@(c)
//   QA_COOKIE=/tmp/qa0580.cookie node .agents/skills/igclass-type-audit/scripts/visual_pair_check.mjs --subject 0580 --type transform --paper 0580_w25_11
//
// 产物：tmp/qa-<SUBJ>/type-audit/v1/pairs/<pid>/q<Q><label>.png（左渲染题卡，右原卷 QP 裁图 + MS 裁图）
//       tmp/qa-<SUBJ>/type-audit/v1/pairs.json（逐题 flags / 结构指标 / token 覆盖率 / png 路径）
//
// flags（都是复核候选，不是判 fail）：
//   no-pdf-source        缺 pdf-source/<pid>-q<N>.json（先跑 prepare_sources.py），图与 token 检查跳过
//   no-qnav              页面没有该题号的题号按钮
//   render-empty         左侧渲染容器为空（innerText < 8 字符且无图）
//   no-qp-crop           右栏没有 QP 裁图容器（overlay 缺 part.qp.rects）
//   qp-svg-broken        QP 裁图 img naturalWidth=0（页 SVG 未加载/损坏）
//   ms-svg-broken        MS 裁图 img naturalWidth=0
//   figure-missing-render  原卷区域有位图（raster_images>0），渲染题卡没有 >=48px 的 svg 或 >=32px 的已加载 img
//   figure-extra-render     原卷区域无图，渲染题卡却有 >=48px 的 svg（含绘图作答区）或 >=32px 的 img
//   token-missing        QP OCR token 在渲染文本中覆盖率 < 0.85，或无图区域的数字 token 缺失（OCR 误识也会命中，需目检）
//   shot-failed          配对图截图失败
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const ROOT = path.resolve(import.meta.dirname, '../../../..')
const args = process.argv.slice(2)
const argOf = (k, d = '') => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const SUBJECT = argOf('--subject', '0580')
const TYPE = argOf('--type', '')
const SUBTYPE = argOf('--subtype', '')
const CODES = argOf('--codes', '').split(',').map(s => s.trim()).filter(Boolean)
const PAPER = argOf('--paper', '')
const LIMIT = Number(argOf('--limit', '0'))
const NO_SHOTS = args.includes('--no-shots')
const BASE = process.env.QA_BASE || 'http://127.0.0.1:3000'
const TAGS = new Set(['proof', 'free_response', 'free_drawing'])

if (!TYPE && !CODES.length) { console.error('需要 --type <fill|drawing|...> 或 --codes a,b'); process.exit(2) }

const dir = path.join(ROOT, 'tmp', `qa-${SUBJECT}`, 'type-audit', 'v1')
const worklistFile = path.join(dir, 'worklist.json')
if (!fs.existsSync(worklistFile)) { console.error(`缺少 ${worklistFile}；先运行 type_worklist.mjs --subject ${SUBJECT}`); process.exit(2) }
const worklist = JSON.parse(fs.readFileSync(worklistFile, 'utf8'))
const slug = worklist.slug || `igcse-${SUBJECT}`

let items
if (CODES.length) {
  const map = new Map(worklist.items.map(it => [it.code, it]))
  items = CODES.map(c => map.get(c)).filter(Boolean)
  if (items.length !== CODES.length) console.error('unknown codes:', CODES.filter(c => !map.has(c)))
} else {
  const group = TAGS.has(TYPE) ? TYPE : (SUBTYPE ? `${TYPE}-${SUBTYPE}` : TYPE)
  const gfile = path.join(dir, 'groups', `${group}.json`)
  if (!fs.existsSync(gfile)) { console.error(`缺少分组清单 ${gfile}；先运行 type_worklist.mjs --subject ${SUBJECT} --type ${TYPE}` + (SUBTYPE ? ` --subtype ${SUBTYPE}` : '')); process.exit(2) }
  items = JSON.parse(fs.readFileSync(gfile, 'utf8')).items
  console.log('group', group, items.length, 'items')
}
if (PAPER) items = items.filter(it => it.paperId === PAPER)
if (LIMIT) items = items.slice(0, LIMIT)
if (!items.length) { console.error('no items selected'); process.exit(2) }

const cookieFile = process.env.QA_COOKIE || [`/tmp/qa${SUBJECT}.cookie`, `/tmp/qa-${SUBJECT}.cookie`].find(f => fs.existsSync(f))
if (!cookieFile || !fs.existsSync(cookieFile)) { console.error(`需要管理员会话 cookie jar（QA_COOKIE=/tmp/qa${SUBJECT}.cookie）`); process.exit(2) }
const session = fs.readFileSync(cookieFile, 'utf8').split('\n').find(l => l.includes('\tsession\t'))?.split('\t').pop()
if (!session) { console.error('cookie jar 中没有 session'); process.exit(2) }

const pdfSourceDir = path.join(ROOT, 'tmp', `qa-${SUBJECT}`, 'pdf-source')
const pairsDir = path.join(dir, 'pairs')
const outFile = path.join(dir, 'pairs.json')

const norm = s => String(s || '')
  .replace(/[\u2212\u2013\u2014]/g, '-').replace(/[×✕]/g, 'x').replace(/÷/g, '/')
  .replace(/[’‘]/g, "'").replace(/\u00a0/g, ' ').toLowerCase()
const compact = s => norm(s).replace(/\s+/g, '')
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function tokenStats(pdfText, renderText) {
  const clean = String(pdfText || '').replace(/\[\s*\d+\s*\]/g, ' ')
  const raw = clean.match(/[a-z]+(?:[-'][a-z]+)*|\d+(?:[.,]\d+)*/g) || []
  const seen = new Set()
  const tokens = []
  for (const t of raw) {
    if (t.length < 3 && !/\d/.test(t)) continue
    if (seen.has(t)) continue
    seen.add(t)
    tokens.push(t)
  }
  const rNorm = norm(renderText)
  const rCompact = compact(renderText)
  const rLetters = rNorm.replace(/[^a-z]/g, '')
  const missing = []
  for (const t of tokens) {
    let ok
    if (/^\d/.test(t)) ok = rCompact.includes(t.replace(/,/g, '')) || rCompact.includes(t)
    else ok = new RegExp(`\\b${escRe(t)}\\b`).test(rNorm) || rLetters.includes(t.replace(/[^a-z]/g, ''))
    if (!ok) missing.push(t)
  }
  return { total: tokens.length, matched: tokens.length - missing.length, coverage: tokens.length ? (tokens.length - missing.length) / tokens.length : 1, missing }
}

const PAIR_CSS = `
  html, body, #__nuxt, #__nuxt > div { height: auto !important; min-height: 0 !important; overflow: visible !important; }
  .paper-check-panes { height: auto !important; min-height: 0 !important; overflow: visible !important; align-items: start !important; }
  .paper-check-panes > section { overflow: visible !important; height: auto !important; max-height: none !important; }
  .paper-check-panes .overflow-y-auto { overflow: visible !important; height: auto !important; max-height: none !important; }
  .paper-check-panes .h-full { height: auto !important; }
`
const COMPOSE_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; background: #fff; font: 12px/1.4 -apple-system, "Helvetica Neue", Arial, sans-serif; color: #333; }
  .wrap { display: flex; align-items: flex-start; gap: 10px; padding: 10px; }
  .col { display: flex; flex-direction: column; gap: 6px; }
  .col.left { width: 560px; flex: none; }
  .col.right { width: 620px; flex: none; }
  .h { font-size: 11px; font-weight: 700; color: #666; letter-spacing: .04em; padding: 4px 2px; }
  .card { border: 1px solid #d4d4d8; border-radius: 8px; padding: 6px; background: #fff; }
  img { display: block; width: 100%; height: auto; }
`
async function compose(compPage, renderBuf, crops) {
  // simple side-by-side PNG via a helper page (borrowed tab in the same context)
  const esc = b => `data:image/png;base64,${b.toString('base64')}`
  const html = `<!doctype html><meta charset="utf-8"><style>${COMPOSE_CSS}</style><div class="wrap">
    <div class="col left"><div class="h">渲染题卡</div><div class="card"><img src="${esc(renderBuf)}"></div></div>
    <div class="col right">${crops.map(c => `<div class="h">${c.label}</div><div class="card"><img src="${esc(c.buf)}"></div>`).join('')}</div>
  </div>`
  await compPage.setContent(html, { waitUntil: 'load', timeout: 30000 })
  await compPage.waitForTimeout(150)
  return compPage.screenshot({ fullPage: true })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 1 })
await ctx.addCookies([{ name: 'session', value: session, url: BASE }])
const page = await ctx.newPage()
let composePage = null

const byPaper = new Map()
for (const it of items) {
  if (!it.paperId) { console.log('skip (no paper):', it.code); continue }
  if (!byPaper.has(it.paperId)) byPaper.set(it.paperId, new Map())
  const m = byPaper.get(it.paperId)
  if (!m.has(it.question)) m.set(it.question, [])
  m.get(it.question).push(it)
}

const results = []
let flagCount = 0

async function waitHydrated(p) {
  await p.waitForFunction(() => {
    const app = document.querySelector('#__nuxt')?.__vue_app__
    return app && !app.config.globalProperties.$nuxt?.isHydrating
  }, null, { timeout: 90000 }).catch(() => {})
}

for (const [pid, qmap] of byPaper) {
  const url = `${BASE}/paper-check/${slug}/${pid}`
  console.log(`\n=== ${pid} (${qmap.size} q) ${url}`)
  let pageOk = true
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await waitHydrated(page)
    await page.waitForSelector('[data-qnav-item]', { timeout: 60000 })
    await page.addStyleTag({ content: PAIR_CSS })
  } catch (e) {
    console.error('page load failed:', String(e.message).slice(0, 160))
    pageOk = false
  }
  for (const [q, qitems] of qmap) {
    // one row per item (label); all labels come from the same rendered question card for a question number
    const first = qitems[0]
    const labelSlug = first.label ? first.label.replace(/[()]/g, '') : ''
    const shotName = `q${q}${labelSlug ? '-' + labelSlug : ''}.png`
    const shotRel = path.relative(ROOT, path.join(pairsDir, pid, shotName))
    const entry = {
      code: first.code, paperId: pid, question: q, label: first.label || '', codes: qitems.map(it => it.code),
      flags: [], pdfSource: null,
    }
    if (!pageOk) {
      entry.flags.push('page-load-failed')
    } else {
      try {
        const nav = page.locator(`[data-qnav-item="${q}"]`).first()
        if (!(await nav.count())) {
          entry.flags.push('no-qnav')
        } else {
          await nav.click({ timeout: 10000 })
          await page.waitForFunction(qn => document.querySelector('[data-active-question]')?.getAttribute('data-active-question') === String(qn), q, { timeout: 15000 })
          await page.waitForFunction(() => {
            const imgs = [...document.querySelectorAll('[data-active-question] img, [data-qp-img], [data-ms-img]')]
            return imgs.every(i => i.complete)
          }, null, { timeout: 15000 }).catch(() => {})
          await page.waitForTimeout(350)
          await page.addStyleTag({ content: PAIR_CSS })

          const metric = await page.evaluate(() => {
            const root = document.querySelector('[data-active-question]')
            if (!root) return null
            const vis = el => {
              const r = el.getBoundingClientRect()
              const cs = getComputedStyle(el)
              return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
            }
            const svgs = [...root.querySelectorAll('svg')].filter(vis).map(s => {
              const r = s.getBoundingClientRect()
              return { w: Math.round(r.width), h: Math.round(r.height) }
            })
            const imgs = [...root.querySelectorAll('img')].filter(vis).map(i => {
              const r = i.getBoundingClientRect()
              return { w: Math.round(r.width), h: Math.round(r.height), ok: i.complete && i.naturalWidth > 0 }
            })
            const qpCrops = [...document.querySelectorAll('[data-qp-crop]')].length
            const qpImgs = [...document.querySelectorAll('[data-qp-img]')].map(i => ({ ok: i.complete && i.naturalWidth > 0, nw: i.naturalWidth }))
            const msCrops = [...document.querySelectorAll('[data-ms-crop]')].length
            const msImgs = [...document.querySelectorAll('[data-ms-img]')].map(i => ({ ok: i.complete && i.naturalWidth > 0, nw: i.naturalWidth }))
            return { text: root.innerText || '', svgs, imgs, qpCrops, qpImgs, msCrops, msImgs }
          })
          if (!metric) {
            entry.flags.push('render-empty')
          } else {
            const svgLarge = metric.svgs.filter(s => s.w >= 48 || s.h >= 48).length
            const imgLargeOk = metric.imgs.filter(i => i.ok && i.w >= 32 && i.h >= 32).length
            entry.figureRender = { svg: metric.svgs.length, svgLarge, img: metric.imgs.length, imgLargeOk }
            entry.qpCrops = metric.qpCrops
            entry.msCrops = metric.msCrops
            entry.qpLoaded = metric.qpImgs.length ? metric.qpImgs.every(i => i.ok) : null
            entry.msLoaded = metric.msImgs.length ? metric.msImgs.every(i => i.ok) : null
            if (!metric.text.trim() && !metric.imgs.length && !metric.svgs.length) entry.flags.push('render-empty')
            if (!metric.qpCrops) entry.flags.push('no-qp-crop')
            if (metric.qpImgs.length && !metric.qpImgs.every(i => i.ok)) entry.flags.push('qp-svg-broken')
            if (metric.msImgs.length && !metric.msImgs.every(i => i.ok)) entry.flags.push('ms-svg-broken')

            // pdf-source: 原卷 OCR 文本 + 矢量/位图统计
            const srcFile = path.join(pdfSourceDir, `${pid}-q${q}.json`)
            if (fs.existsSync(srcFile)) {
              const src = JSON.parse(fs.readFileSync(srcFile, 'utf8'))
              const hasFig = !!src.figures?.has_figure
              const qpText = (src.qp_text || []).map(r => r.t).join(' ')
              const tok = tokenStats(qpText, metric.text)
              entry.pdfSource = { file: path.relative(ROOT, srcFile), hasFigure: hasFig, vectorPaths: src.figures?.vector_paths ?? 0, rasterImages: src.figures?.raster_images ?? 0, ocrLines: (src.qp_text || []).length, srcFlags: src.flags || [] }
              entry.tokenCoverage = Number(tok.coverage.toFixed(3))
              entry.tokenTotal = tok.total
              entry.missingTokens = tok.missing.slice(0, 20)
              // OCR-side vector_paths counts math glyphs (√, fractions) as drawings, so only a
              // bitmap figure (raster_images>0) is a hard 'PDF has a figure' signal here; vector
              // figures are covered by token coverage + the paired PNG for human review.
              const rasterFig = (src.figures?.raster_images ?? 0) > 0
              entry.pdfSource.rasterFigure = rasterFig
              if (rasterFig && !svgLarge && !imgLargeOk) entry.flags.push('figure-missing-render')
              if (!hasFig && (svgLarge || imgLargeOk)) entry.flags.push('figure-extra-render')
              // 含图题的数字常印在图里（SVG text_as_path 不进 DOM innerText，如轴刻度 200/150/100），
              // 所以「数字 token 缺失」只在无图区域作为硬信号。
              const numericMissing = tok.missing.filter(t => /^\d/.test(t))
              entry.numericMissing = numericMissing.slice(0, 10)
              if ((tok.total >= 3 && tok.coverage < 0.85) || (!hasFig && numericMissing.length)) entry.flags.push('token-missing')
            } else {
              entry.flags.push('no-pdf-source')
            }

            if (!NO_SHOTS) {
              try {
                const renderBuf = await page.locator('[data-active-question]').first().screenshot({ timeout: 20000 })
                const crops = []
                const qpLoc = page.locator('[data-qp-crop]')
                for (let i = 0; i < await qpLoc.count(); i++) crops.push({ label: `原卷 QP SVG 裁图 #${i + 1}`, buf: await qpLoc.nth(i).screenshot({ timeout: 20000 }) })
                const msLoc = page.locator('[data-ms-crop]')
                for (let i = 0; i < Math.min(await msLoc.count(), 2); i++) crops.push({ label: `原卷 MS SVG 裁图 #${i + 1}`, buf: await msLoc.nth(i).screenshot({ timeout: 20000 }) })
                const outPath = path.join(pairsDir, pid, shotName)
                fs.mkdirSync(path.dirname(outPath), { recursive: true })
                if (!composePage) {
                  composePage = await ctx.newPage()
                  await composePage.setViewportSize({ width: 1240, height: 800 })
                }
                const png = await compose(composePage, renderBuf, crops)
                fs.writeFileSync(outPath, png)
                entry.png = shotRel
              } catch (e) {
                entry.flags.push('shot-failed')
                entry.shotError = String(e.message).slice(0, 140)
              }
            }
          }
        }
      } catch (e) {
        entry.flags.push('check-error')
        entry.error = String(e.message).slice(0, 160)
      }
    }
    if (entry.flags.length) flagCount++
    for (const it of qitems) {
      results.push({ ...entry, code: it.code, label: it.label || '', subtype: it.subtype, marks: it.marks })
    }
    const flagStr = entry.flags.length ? `FLAGS ${entry.flags.join(',')}` : 'ok'
    console.log(`  Q${q}${first.label || ''} [${qitems.map(x => x.subtype || x.type).join(',')}] ${flagStr}` +
      (entry.pdfSource ? ` fig=${entry.pdfSource.hasFigure ? 'y' : 'n'} render(svgL=${entry.figureRender.svgLarge},imgL=${entry.figureRender.imgLargeOk}) cov=${entry.tokenCoverage}${entry.missingTokens?.length ? ' miss=' + entry.missingTokens.slice(0, 6).join(',') : ''}` : '') +
      (entry.png ? ` -> ${entry.png}` : ''))
  }
}

await browser.close()

let prev = { items: [] }
if (fs.existsSync(outFile)) { try { prev = JSON.parse(fs.readFileSync(outFile, 'utf8')) } catch {} }
const merged = new Map((prev.items || []).map(x => [x.code, x]))
for (const r of results) merged.set(r.code, r)
const out = { subject: SUBJECT, slug, generatedAt: new Date().toISOString(), base: BASE, total: merged.size, flagged: [...merged.values()].filter(x => x.flags?.length).length, items: [...merged.values()].sort((a, b) => a.paperId.localeCompare(b.paperId) || Number(a.question) - Number(b.question) || String(a.label).localeCompare(String(b.label))) }
fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(outFile, JSON.stringify(out, null, 1))
console.log(`\npairs.json: ${out.total} items, flagged ${out.flagged}; this run: ${results.length} rows, flagged ${flagCount} -> ${path.relative(ROOT, outFile)}`)
if (flagCount) process.exitCode = 1
