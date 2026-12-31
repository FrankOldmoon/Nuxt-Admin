// Browser audit for the admin paper-check page (read-only; never writes DB).
//
// Usage (run from the repo root, dev server already listening):
//   QA_COOKIE=/tmp/qa0580.cookie node .agents/skills/igclass-conversion-audit/scripts/paper_check_audit.mjs 0580_s26_11
// Env:
//   QA_BASE          default http://127.0.0.1:3000
//   QA_SUBJECT_SLUG  default igcse-<first 4 digits> (A-Level: alevel-<code>)
//   QA_COOKIE        Netscape cookie jar with an admin `session` cookie (required)
//
// What it checks:
//   1. page loads, section count = JSON questions, no console/page errors
//   2. no raw item.title above the cards (single-part titles are the full stem)
//   3. no stray <hr> inside a question section (e.g. trailing `___` in venn text)
//   4. narrow-width (900px) rich-text blocks that overflow must be scrollable,
//      not clipped by overflow-hidden
//   6. practice mode: a real Submit on a single-part and a composite part must
//      POST /api/igclass/answer with `practice: true` (request is intercepted,
//      so nothing is sent to the DB even on a broken page)
//   7. right-pane SVG overlay viewer: answers.json loads, page count and chip
//      count match, every SVG page image renders (naturalWidth > 0), and
//      clicking a chip opens the explanation dialog (Escape closes it)
//   8. grid `mode: 'curve'`: click the expected table points with real pointer
//      events and assert the drawn SVG path is a smooth curve (cubic `C`
//      segments), not straight `L` chords
//   5. explanation: for EVERY part with an explanation, the initial page text
//      must not leak it, /api/igclass/scheme on Show answer (or Show all
//      answers on composites) must return the same text as the JSON, and the
//      result card must render it (one Explanation label per part)
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const PID = process.argv[2]
if (!PID) { console.error('usage: node paper_check_audit.mjs <paperId> [base]'); process.exit(2) }
const BASE = process.argv[3] || process.env.QA_BASE || 'http://127.0.0.1:3000'
const SLUG = process.env.QA_SUBJECT_SLUG || (PID.startsWith('0') ? `igcse-${PID.slice(0, 4)}` : `alevel-${PID.slice(0, 4)}`)
const COOKIE_FILE = process.env.QA_COOKIE
if (!COOKIE_FILE || !fs.existsSync(COOKIE_FILE)) { console.error('QA_COOKIE (Netscape cookie jar) is required'); process.exit(2) }
const DATA = process.env.QA_DATA || path.join(process.cwd(), 'modules/igclass/server/data/papers')
const paper = JSON.parse(fs.readFileSync(path.join(DATA, `${PID}.json`), 'utf8'))
const OUT = path.join(process.cwd(), 'tmp', `qa-${PID.slice(0, 4)}`, 'paper-check')
fs.mkdirSync(OUT, { recursive: true })
const session = fs.readFileSync(COOKIE_FILE, 'utf8').split('\n').find(l => l.includes('\tsession\t'))?.split('\t').pop()
if (!session) { console.error('no session cookie in cookie jar'); process.exit(2) }

const flags = []
const report = { pid: PID, url: `${BASE}/paper-check/${SLUG}/${PID}`, flags, checks: {} }

// Same mapping as igclassGridFrame() in modules/igclass/composables/useIgclassFigure.ts.
function gridFrame(spec) {
  const M = { top: 18, right: 28, bottom: 36, left: 38 }
  if (spec.overlay) {
    const width = spec.width ?? 400
    const height = width * (spec.y.max - spec.y.min) / (spec.x.max - spec.x.min)
    return { width, height, xOf: v => width * (v - spec.x.min) / (spec.x.max - spec.x.min), yOf: v => height * (spec.y.max - v) / (spec.y.max - spec.y.min) }
  }
  let plotW = (spec.width ?? 640) - M.left - M.right
  let plotH = spec.height ?? plotW * ((spec.y.max - spec.y.min) / (spec.x.max - spec.x.min))
  if (!spec.height && plotH > 420) {
    plotH = 420
    plotW = plotH * ((spec.x.max - spec.x.min) / (spec.y.max - spec.y.min))
  }
  const width = plotW + M.left + M.right
  const left = M.left
  const top = M.top
  const bottom = top + plotH
  const height = bottom + M.bottom
  return { width, height, xOf: v => left + ((v - spec.x.min) / (spec.x.max - spec.x.min)) * plotW, yOf: v => bottom - ((v - spec.y.min) / (spec.y.max - spec.y.min)) * plotH }
}

async function waitHydrated(page) {
  await page.waitForFunction(() => {
    const app = document.querySelector('#__nuxt')?.__vue_app__
    return app && !app.config.globalProperties.$nuxt?.isHydrating
  }, null, { timeout: 90000 })
  await page.waitForTimeout(600)
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 } })
await ctx.addCookies([{ name: 'session', value: session, url: BASE }])
const page = await ctx.newPage()
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 180)) })
page.on('pageerror', e => errors.push('pageerror:' + e.message.slice(0, 180)))
// Intercept answer submissions so the audit never writes attempts/progress.
const posted = []
await page.route('**/api/igclass/answer', async (route) => {
  try { posted.push(JSON.parse(route.request().postData() || '{}')) } catch {}
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ correct: false, rate: 0, recorded: false, scheme: {} }) })
})

const resp = await page.goto(report.url, { waitUntil: 'domcontentloaded', timeout: 120000 })
report.checks.status = resp?.status() ?? 0
if (report.checks.status !== 200) flags.push(`http-${report.checks.status}`)
await waitHydrated(page)

// 2026-12-31：paper-check 单题视图（[data-active-question] + #N hash）。旧滚动视图有 section#q-N。
const HAS_SINGLE = (await page.locator('[data-active-question]').count()) > 0
const HAS_SECTIONS = (await page.locator('section[id^="q-"]').count()) > 0
async function switchQ(qn) {
  if (!HAS_SINGLE || HAS_SECTIONS) return
  const cur = await page.evaluate(() => document.querySelector('[data-active-question]')?.getAttribute('data-active-question') ?? '')
  if (String(cur) === String(qn)) return
  await page.evaluate(n => { if (location.hash !== '#' + n) location.hash = '#' + n }, qn).catch(() => {})
  await page.waitForFunction(n => document.querySelector('[data-active-question]')?.getAttribute('data-active-question') === String(n), qn, { timeout: 8000 }).catch(async () => {
    await page.goto(`${report.url}#${qn}`, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {})
    await page.waitForFunction(n => document.querySelector('[data-active-question]')?.getAttribute('data-active-question') === String(n), qn, { timeout: 30000 }).catch(() => {})
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-active-question]')
    if (!el || (el.innerText || '').trim().length < 5) return false
    if ([...el.querySelectorAll('img')].some(i => !i.complete || i.naturalWidth === 0)) return false
    return true
  }, null, { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(250)
}
const qRoot = qn => (HAS_SINGLE && !HAS_SECTIONS) ? page.locator('[data-active-question]') : page.locator(`section#q-${qn}`)

const expSections = paper.questions.length
const secCount = HAS_SECTIONS ? await page.locator('section[id^="q-"]').count() : (await page.locator('[data-qtotal]').first().innerText().catch(() => '')).replace(/\D/g, '') || '0'
report.checks.sections = { got: HAS_SECTIONS ? secCount : Number(secCount) || 0, expected: expSections }
if (HAS_SECTIONS ? secCount !== expSections : Number(secCount) !== expSections) flags.push(`sections ${secCount} != ${expSections}`)

// 2) raw title above cards
const rawTitles = await page.evaluate(() => [...document.querySelectorAll('section[id^="q-"]')].map(sec => {
  const header = sec.querySelector(':scope > div.mb-2')
  const spans = header ? [...header.querySelectorAll('span')].filter(e => e.className.includes('text-sm')) : []
  const text = spans.map(e => e.textContent.trim()).filter(Boolean).join(' ')
  return { id: sec.id, text }
}).filter(r => r.text && (r.text.length > 12 || /[$\\*_]{2}|___|\$/.test(r.text))))
report.checks.rawTitles = rawTitles
if (rawTitles.length) flags.push(`raw-title x${rawTitles.length} (${rawTitles.slice(0, 4).map(r => r.id).join(',')})`)

// 3) stray <hr>
const hrs = await page.evaluate(() => [...document.querySelectorAll('section[id^="q-"]')]
  .map(sec => ({ id: sec.id, n: sec.querySelectorAll('hr').length })).filter(r => r.n))
report.checks.hrs = hrs
if (hrs.length) flags.push(`stray-hr (${hrs.map(h => `${h.id}:${h.n}`).join(',')})`)

// 4) narrow-width clipping: overflowing rich blocks must be scrollable
await page.setViewportSize({ width: 900, height: 900 })
await page.waitForTimeout(500)
const clipped = await page.evaluate(() => {
  const out = []
  for (const el of document.querySelectorAll('section[id^="q-"] .igclass-rich')) {
    if (el.scrollWidth <= el.clientWidth + 2) continue
    const cs = getComputedStyle(el)
    const scrollable = (cs.overflowX === 'auto' || cs.overflowX === 'scroll')
    const before = el.scrollLeft
    el.scrollLeft = 9999
    const moved = el.scrollLeft > 0
    el.scrollLeft = before
    if (!scrollable || !moved) out.push({ text: (el.innerText || '').slice(0, 40), sw: el.scrollWidth, cw: el.clientWidth, overflowX: cs.overflowX })
  }
  return out.slice(0, 8)
})
report.checks.narrowClipped = clipped
if (clipped.length) flags.push(`clipped-at-900 x${clipped.length}`)
await page.setViewportSize({ width: 1440, height: 1200 })
await page.waitForTimeout(300)

// 5) explanation: every part with an explanation is revealed via its question's
// "Show answer" (composites reveal all sub-parts at once). The initial page
// text must not leak it; /api/igclass/scheme must return the same text as the
// JSON; and one rendered Explanation block must appear inside the section.
const normTxt = v => String(v || '').toLowerCase().replace(/[\u2019']/g, '').replace(/\s+/g, ' ')
// Match-normalisation for explanation snippets: escaped dollars (\$46.25) are
// literal money signs, not math delimiters; KaTeX splits rendered text around
// them, and typographic minus/en-dashes must compare equal to ASCII `-`, so
// both sides drop `$`, fold dashes and turn every non-ASCII symbol into space.
const matchNorm = v => normTxt(v)
  .replace(/[\u2010-\u2015\u2212]/g, '-')
  .replace(/[^\x00-\x7f]/g, ' ')
  .replace(/\$/g, ' ')
  .replace(/\s+/g, ' ')
// Alphanumeric-only compact form used for snippet matching: immune to KaTeX
// splitting a text run into visual + MathML tokens (`kg/m$^3$` renders as
// "kg/\nm\n3\nm\n3"), LaTeX spacing escapes (`\,`), straight quotes and
// punctuation differences between the JSON and the rendered page.
const compact = v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '')
function plainChunks(exp) {
  const segs = String(exp || '')
    .split(/(?<!\\)\$[^$]*\$/g)
    .map(s => s.replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}\\]/g, ' '))
    .map(s => matchNorm(s).replace(/[^a-z0-9 ,.;:()+=/\-|%]/g, ' ').replace(/\s+/g, ' ').trim())
  const out = []
  for (const seg of segs) {
    const s = seg.replace(/^[ ,.;:()\-]+|[ ,.;:()\-]+$/g, '')
    if (s.replace(/[^a-z0-9]/g, '').length < 12) continue
    // The whole segment plus a short leading window: later symbols such as
    // `|` in a stem-and-leaf answer or `−` may normalise differently, while
    // the opening words are still verbatim on the page.
    out.push(s)
    const words = s.split(' ')
    let win = ''
    for (const w of words) {
      if ((win + ' ' + w).trim().length > 44) break
      win = (win ? win + ' ' : '') + w
    }
    win = win.replace(/[ ,.;:()\-]+$/, '')
    if (win.length >= 12 && win !== s) out.push(win)
  }
  return [...new Set(out)]
}
function plainTokens(exp) {
  const t = String(exp || '')
    .replace(/\\begin\{[^}]*\}|\\end\{[^}]*\}/g, ' ')
    .replace(/\\text\{([^{}]*)\}/g, ' $1 ')
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, ' $1 $2 ')
    .replace(/\$([^$]*)\$/g, ' $1 ')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}\\^_$]/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  const stop = new Set(['pmatrix', 'bmatrix', 'vmatrix', 'matrix', 'array', 'cases', 'aligned', 'mathrm', 'overrightarrow', 'overline', 'underline', 'therefore', 'because', 'approx', 'times', 'cdot', 'dfrac', 'begin', 'right', 'left', 'quad', 'qquad'])
  return [...new Set(t.split(/\s+/).filter(x => x.length >= 6 && !stop.has(x)))].sort((a, b) => b.length - a.length).slice(0, 8)
}
const expl = { parts: 0, questions: 0, skipped: 0, leaked: 0, schemeNonEmpty: 0, matchesJson: 0, rendered: 0, failures: [] }
report.checks.explanation = expl
const revealedSecs = []
// Item codes default to `<pid with underscores as dashes>`; hand-written papers
// (e.g. 0580_s24_41 -> `s24-41-q1@(a)(i)`) declare `codeBase` in the JSON.
const codeBase = process.env.QA_CODE_BASE || paper.codeBase || PID.replace(/_/g, '-')
const partCode = (q, part) => (q.parts.length > 1 ? `${codeBase}-q${q.number}@${part.label}` : `${codeBase}-q${q.number}`)
const schemeWait = code => page.waitForResponse(r => {
  if (!r.url().includes('/api/igclass/scheme')) return false
  try { return new URL(r.url()).searchParams.get('code') === code } catch { return false }
}, { timeout: 25000 }).catch(() => null)
for (const [qi, q] of paper.questions.entries()) {
  await switchQ(q.number)
  const sec = qRoot(q.number)
  if (!(await sec.count())) continue
  const parts = q.parts.filter(p => String(p.explanation || '').trim())
  if (!parts.length) continue
  const composite = q.parts.length > 1
  const btns = sec.getByRole('button', { name: /show answer|显示答案|顯示答案/i })
  const btn = composite ? btns.last() : btns.first()
  if (!(await btn.count()) || !(await btn.isVisible().catch(() => false))) { expl.skipped += parts.length; continue }
  const codes = parts.map(p => partCode(q, p))
  const waits = codes.map(c => schemeWait(c))
  // Snapshot this question's visible text BEFORE revealing, so the leak
  // check is scoped to the section that would wrongly expose the explanation
  // (the whole page contains other questions with similar generic phrases).
  const secBeforeCompact = compact(await sec.innerText().catch(() => ''))
  // DOM click: no scroll/stability wait, so revealing 40+ parts stays fast.
  await btn.evaluate(el => el.click()).catch(() => {})
  revealedSecs.push(HAS_SINGLE && !HAS_SECTIONS ? q.number : qi)
  const resps = await Promise.all(waits)
  expl.questions += 1
  // Wait until Vue has rendered one Explanation block per part: the scheme
  // responses can arrive before the composite grid re-renders its sub-cards.
  const countLabels = () => sec.evaluate(el => [...el.querySelectorAll('div')]
    .filter(d => !d.children.length && /^(explanation|解析)$/i.test((d.textContent || '').trim()) && /text-xs/.test(d.className || '')).length)
  let labelCount = 0
  for (let t = 0; t < 50; t++) {
    labelCount = await countLabels().catch(() => 0)
    if (labelCount >= parts.length) break
    await page.waitForTimeout(100)
  }
  const secCompact = compact(await sec.innerText().catch(() => ''))
  // Everything the student can already read for this question (all sub-parts,
  // stem and official answers): a snippet found here is quoted from the
  // question itself, so it proves neither leakage nor rendering.
  const qTextCompact = compact([q.stem, ...q.parts.flatMap(p => [p.text, p.officialAnswer])].filter(Boolean).join(' '))
  if (labelCount < parts.length) expl.failures.push(`explanation-label-count q${q.number}: ${labelCount} < ${parts.length}`)
  for (const [k, part] of parts.entries()) {
    expl.parts += 1
    const code = codes[k]
    const exp = String(part.explanation || '')
    const body = resps[k] ? await resps[k].json().catch(() => null) : null
    const schemeExp = String(body?.scheme?.explanation || '').trim()
    if (!schemeExp) expl.failures.push(`explanation-missing-in-scheme ${code}`)
    else {
      expl.schemeNonEmpty += 1
      if (normTxt(schemeExp) === normTxt(exp)) expl.matchesJson += 1
      else expl.failures.push(`explanation-mismatch ${code}`)
    }
    const chunks = plainChunks(exp)
    // A chunk that merely repeats the question stem (e.g. "to 4 significant
    // figures.") proves nothing about the explanation rendering or leakage.
    const ownChunks = chunks.filter(c => !qTextCompact.includes(compact(c)))
    const leakCands = ownChunks.filter(c => compact(c).length >= 20)
    if (leakCands.some(c => secBeforeCompact.includes(compact(c)))) { expl.leaked += 1; expl.failures.push(`explanation-leak ${code}`) }
    let renderedOk
    if (ownChunks.length) renderedOk = ownChunks.some(c => secCompact.includes(compact(c)))
    else if (chunks.length) renderedOk = (chunks.some(c => secCompact.includes(compact(c))) && labelCount >= parts.length) || labelCount >= parts.length
    else {
      const toks = plainTokens(exp)
      renderedOk = (toks.length ? toks.some(t => secCompact.includes(t)) : false) || labelCount >= parts.length
    }
    if (!renderedOk) expl.failures.push(`explanation-not-rendered ${code}`)
    else expl.rendered += 1
  }
}
for (const f of expl.failures) flags.push(f)
if (!expl.parts) flags.push('explanation-not-tested')

// Restore pristine local state via each question's Reset button (the
// composite footer Reset resets every sub-part). A page reload would re-run
// the SSR page and, under concurrent audits, can exceed the hydration timeout.
for (const rq of revealedSecs) {
  if (HAS_SINGLE && !HAS_SECTIONS) await switchQ(rq)
  const sec = qRoot(HAS_SINGLE && !HAS_SECTIONS ? rq : rq + 1)
  const rbs = sec.getByRole('button', { name: /^(reset|重做|重置)$/i })
  if (await rbs.count()) await rbs.last().evaluate(el => el.click()).catch(() => {})
}
if (revealedSecs.length) await page.waitForTimeout(200)

// 6) practice mode: submit one single-part and one composite part (intercepted)
async function trySubmit(composite) {
  const info = paper.questions.map((q, i) => ({ i, parts: q.parts.length })).filter(x => composite ? x.parts > 1 : x.parts === 1)
  for (const item of info) {
    const qnum = paper.questions[item.i]?.number ?? item.i + 1
    if (HAS_SINGLE && !HAS_SECTIONS) await switchQ(qnum)
    const sec = qRoot(HAS_SINGLE && !HAS_SECTIONS ? qnum : item.i + 1)
    if (!(await sec.count())) continue
    await sec.scrollIntoViewIfNeeded().catch(() => {})
    const input = sec.locator('math-field:visible, input[type=text]:visible, input:not([type]):visible, textarea:visible').first()
    if (!(await input.count())) continue
    const card = composite ? input.locator('xpath=ancestor::div[contains(@class,"rounded-xl") and .//button[normalize-space(.)="Submit"]][1]') : sec
    const btn = card.getByRole('button', { name: /^Submit$/ }).first()
    if (!(await btn.count())) continue
    try {
      if (await input.evaluate(el => el.localName === 'math-field')) {
        await input.click()
        await page.keyboard.type('0')
      } else await input.fill('0')
      const before = posted.length
      await btn.click({ timeout: 5000 })
      await page.waitForTimeout(900)
      if (posted.length > before) return { section: `q-${item.i + 1}`, practice: posted[posted.length - 1].practice === true, itemId: posted[posted.length - 1].itemId }
    } catch {}
  }
  return null
}
report.checks.practiceSingle = await trySubmit(false)
report.checks.practiceComposite = await trySubmit(true)
for (const [k, v] of Object.entries({ single: report.checks.practiceSingle, composite: report.checks.practiceComposite })) {
  if (v && !v.practice) flags.push(`practice-missing-${k} (${v.section})`)
}
if (!report.checks.practiceSingle && !report.checks.practiceComposite) flags.push('practice-not-tested')

// 7) right-pane SVG overlay viewer
const viewer = { pages: 0, pageCount: 0, chips: 0, parts: 0, brokenImgs: 0, modal: false, answersHttp: 0 }
report.checks.viewer = viewer
try {
  const ar = await ctx.request.get(`${BASE}/api/igclass/admin/paper-answers/${PID}`)
  viewer.answersHttp = ar.status()
  if (ar.ok()) {
    const ad = await ar.json()
    viewer.pageCount = ad.pageCount || (ad.pages || []).length
    viewer.parts = (ad.parts || []).length
  }
  // 单题视图（!HAS_SECTIONS）里右栏是 QP/MS 裁图布局（useCropLayout），不是 .pcv-page SVG viewer。
  if (!HAS_SECTIONS) {
    viewer.layout = 'crop'
    await page.locator('[data-qp-crop], [data-ms-crop]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    viewer.pages = await page.locator('[data-qp-crop]').count()
    viewer.chips = 0 // crop 布局无 chip，用 [data-qp-crop]/[data-ms-crop] 存在性验证
    viewer.chipOverlaps = 0
    viewer.chipClipped = 0
    const crops = await page.locator('[data-qp-crop], [data-ms-crop]').count()
    if (!crops) flags.push('viewer-no-crop')
  } else {
  await page.locator('.pcv-page').first().waitFor({ state: 'visible', timeout: 30000 })
  viewer.pages = await page.locator('.pcv-page').count()
  viewer.chips = await page.locator('.pcv-chip').count()
  // Scroll every page into view so lazy images load (only legacy section view has .pcv-page). Under concurrent audits
  // the SVG pages can take >1s each, so retry until every image completes.
  for (let attempt = 0; attempt < 4; attempt++) {
    for (let i = 0; i < viewer.pages; i++) {
      await page.locator('.pcv-page').nth(i).scrollIntoViewIfNeeded().catch(() => {})
      await page.waitForTimeout(40)
    }
    const allLoaded = await page.waitForFunction(
      () => [...document.querySelectorAll('.pcv-page-img')].every(img => img.complete && img.naturalWidth > 0),
      null, { timeout: 8000 }
    ).then(() => true).catch(() => false)
    if (allLoaded) break
  }
  await page.waitForTimeout(200)
  viewer.brokenImgs = await page.evaluate(() => [...document.querySelectorAll('.pcv-page-img')].filter(img => !img.complete || img.naturalWidth === 0).length)
  // Any two chips on the same page must not overlap (answer text is often much
  // taller than its anchor, so the viewer stacks chips), and no chip may be
  // clipped by its page box.
  viewer.chipOverlaps = await page.evaluate(() => {
    let n = 0
    for (const pg of document.querySelectorAll('.pcv-page')) {
      const rs = [...pg.querySelectorAll('.pcv-chip')].map(el => el.getBoundingClientRect())
      for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i], b = rs[j]
        const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
        const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
        if (ix > 2 && iy > 2) n++
      }
    }
    return n
  })
  viewer.chipClipped = await page.evaluate(() => {
    let n = 0
    for (const pg of document.querySelectorAll('.pcv-page')) {
      const p = pg.getBoundingClientRect()
      for (const c of pg.querySelectorAll('.pcv-chip')) {
        const r = c.getBoundingClientRect()
        if (r.top < p.top - 2 || r.bottom > p.bottom + 2) n++
      }
    }
    return n
  })
  if (viewer.answersHttp !== 200) flags.push(`viewer-answers-${viewer.answersHttp}`)
  if (viewer.layout !== 'crop') {
    if (!viewer.pages) flags.push('viewer-no-pages')
    if (viewer.pageCount && viewer.pages !== viewer.pageCount) flags.push(`viewer-pages ${viewer.pages} != ${viewer.pageCount}`)
    if (viewer.parts && viewer.chips !== viewer.parts) flags.push(`viewer-chips ${viewer.chips} != ${viewer.parts}`)
    if (viewer.brokenImgs) flags.push(`viewer-broken-img x${viewer.brokenImgs}`)
    if (viewer.chipOverlaps) flags.push(`viewer-chip-overlap x${viewer.chipOverlaps}`)
    if (viewer.chipClipped) flags.push(`viewer-chip-clipped x${viewer.chipClipped}`)
  }
  const chipBtn = page.locator('.pcv-chip .pcv-explain-btn').first()
  if (viewer.layout === 'crop') {
    // crop 布局无 chip 解释弹窗，跳过
  } else if (await chipBtn.count()) {
    // Center the chip first: Playwright's scrollIntoView puts it under the sticky header.
    await chipBtn.evaluate(el => el.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(250)
    await chipBtn.click({ timeout: 5000 })
    await page.waitForTimeout(300)
    viewer.modal = await page.locator('[role="dialog"]').isVisible().catch(() => false)
    if (!viewer.modal) flags.push('viewer-explain-fail')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
  } else {
    flags.push('viewer-no-chips')
  }
  } // end else (legacy .pcv-page view)
} catch (e) {
  flags.push(`viewer-error:${String(e?.message || e).slice(0, 80)}`)
}
// 8) grid curve click drill
report.checks.curves = []
for (const [qi, q] of paper.questions.entries()) {
  const gridParts = q.parts.filter(p => (p.answerSpec?.grid ?? (p.answerSpec?.drawing?.mode === 'grid' ? p.answerSpec.drawing.grid : undefined))?.mode === 'curve' && Array.isArray((p.answerSpec?.grid ?? p.answerSpec?.drawing?.grid)?.expected))
  if (!gridParts.length) continue
  if (HAS_SINGLE && !HAS_SECTIONS) await switchQ(q.number)
  const sec = qRoot(HAS_SINGLE && !HAS_SECTIONS ? q.number : qi + 1)
  const grids = sec.locator('.igclass-grid')
  // DOM grids follow the order of ALL grid parts in the question, not just the
  // curve ones — indexing by the curve-only list clicks an earlier grid.
  const allGridParts = q.parts.filter(p => p.answerSpec?.grid || p.answerSpec?.drawing?.mode === 'grid')
  for (const part of gridParts) {
    const gi = allGridParts.indexOf(part)
    const grid = grids.nth(gi)
    if (!(await grid.count())) { flags.push(`curve-grid-missing q${q.number}${part.label}`); continue }
    await grid.scrollIntoViewIfNeeded()
    await page.waitForTimeout(250)
    const svg = grid.locator('svg.igclass-grid__layer')
    const box = await svg.boundingBox()
    if (!box) { flags.push(`curve-no-bbox q${q.number}${part.label}`); continue }
    const g = part.answerSpec.grid ?? part.answerSpec.drawing?.grid
    const spec = { x: part.figureSpec.x, y: part.figureSpec.y, width: part.figureSpec.width, height: part.figureSpec.height, overlay: part.figureSpec.overlay }
    const frame = gridFrame(spec)
    const pts = g.expected.slice(0, 40)
    // reset any existing marks first? (page is fresh per run; clicked points start empty)
    for (const [x, y] of pts) {
      await page.mouse.click(box.x + frame.xOf(x) * box.width / frame.width, box.y + frame.yOf(y) * box.height / frame.height)
      await page.waitForTimeout(70)
    }
    await page.waitForTimeout(250)
    const d = await grid.locator('path').first().getAttribute('d').catch(() => '') || ''
    const circles = await grid.locator('circle').count()
    const cCount = (d.match(/C/g) || []).length
    const lCount = (d.match(/L/g) || []).length
    const smooth = pts.length < 3 || cCount > 0
    const rec = { q: `q${q.number}${part.label}`, points: pts.length, circles, cubic: cCount, lines: lCount, smooth }
    report.checks.curves.push(rec)
    if (!smooth) flags.push(`curve-straight ${rec.q} (${lCount} L segments)`)
    await grid.screenshot({ path: path.join(OUT, `${PID}-q${q.number}${String(part.label).replace(/[^a-z0-9]/gi, '')}-curve.png`) }).catch(() => {})
  }
}

report.checks.errors = errors.slice(0, 8)
if (errors.length) flags.push(`console-errors x${errors.length}`)
report.pass = flags.length === 0
fs.writeFileSync(path.join(OUT, `${PID}-audit.json`), JSON.stringify(report, null, 1))
console.log(JSON.stringify(report, null, 1))
await browser.close()
process.exit(report.pass ? 0 : 1)
