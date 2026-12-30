// Full render audit for one paper on the admin paper-check page:
//   original PDF (right pane, SVG pages + MS overlay) <-> answers.json <-> paper JSON
//   <-> rendered question cards (left pane) <-> OCR text of the original QP PDF.
//
// Usage (run from the repo root, dev server listening):
//   QA_COOKIE=/tmp/qa0580.cookie node .workbuddy/skills/igclass-conversion-audit/scripts/paper_render_check.mjs 0580_s26_11
// Env:
//   QA_BASE           default http://127.0.0.1:3000
//   QA_SUBJECT_SLUG   default igcse-<first 4 digits> (A-Level: alevel-<code>)
//   QA_COOKIE         Netscape cookie jar with an admin `session` cookie (required)
//   QA_DATA           paper JSON dir (default modules/igclass/server/data/papers)
//   QA_CODE_BASE      item code prefix override (defaults to JSON `codeBase` or pid with '_' -> '-')
//   QA_OCR            path to the OCR json for the QP PDF (default tmp/qa-0580/ocr/<pid>.json,
//                     generated on demand with pdf_ocr.py; QA_OCR=off skips the OCR comparison)
//   QA_OCR_MIN        hard-fail threshold for per-question OCR word coverage (default 0.45)
//   QA_OCR_REVIEW     review-list threshold (default 0.8)
//   QA_SHOTS          directory to save one screenshot per question section (optional)
//   QA_PDF            override QP PDF path for the OCR step
//
// Hard flags (exit 1):
//   - page / console errors, missing sections, part count / label / marks mismatches
//   - missing answer control for a part, raw LaTeX/markdown leaked in rendered text
//   - broken figure images, rendered text no longer covers the JSON question text
//   - viewer: answers HTTP, page count vs OCR PDF pages, broken SVG pages, chip count,
//     chip answer text != answers.json, chip clipped/overlap
//   - overlay: answer parts / labels / non-null marks != paper JSON
//   - OCR: a question whose words are almost absent from the original PDF page
// Warnings (review):
//   - overlay marks null (overlay generated before marks were filled in)
//   - overlay fallback anchors, OCR review list (low word coverage / numbers the OCR
//     did not find on the page)
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PID = process.argv[2]
if (!PID) { console.error('usage: node paper_render_check.mjs <paperId>'); process.exit(2) }
const BASE = process.env.QA_BASE || 'http://127.0.0.1:3000'
const SLUG = process.env.QA_SUBJECT_SLUG || (PID.startsWith('0') ? `igcse-${PID.slice(0, 4)}` : `alevel-${PID.slice(0, 4)}`)
const COOKIE_FILE = process.env.QA_COOKIE
if (!COOKIE_FILE || !fs.existsSync(COOKIE_FILE)) { console.error('QA_COOKIE (Netscape cookie jar) is required'); process.exit(2) }
const DATA = process.env.QA_DATA || path.join(process.cwd(), 'modules/igclass/server/data/papers')
const paper = JSON.parse(fs.readFileSync(path.join(DATA, `${PID}.json`), 'utf8'))
const codeBase = process.env.QA_CODE_BASE || paper.codeBase || PID.replace(/_/g, '-')
const OUT = path.join(process.cwd(), 'tmp', `qa-${PID.slice(0, 4)}`, 'render-check')
fs.mkdirSync(OUT, { recursive: true })
const session = fs.readFileSync(COOKIE_FILE, 'utf8').split('\n').find(l => l.includes('\tsession\t'))?.split('\t').pop()
if (!session) { console.error('no session cookie in cookie jar'); process.exit(2) }
const OCR_MIN = Number(process.env.QA_OCR_MIN || 0.45)
const OCR_REVIEW = Number(process.env.QA_OCR_REVIEW || 0.8)
const SHOTS = process.env.QA_SHOTS || ''
const NOISE_URL = /\/node_modules\/\.cache\/|\/sounds\/|\/favicon\.ico/

const flags = []
const warnings = []
const report = { pid: PID, url: `${BASE}/paper-check/${SLUG}/${PID}`, flags, warnings, checks: {} }

// ---------------------------------------------------------------- helpers
const compact = v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '')
const normLabel = v => String(v || '').replace(/[()\s.]/g, '').toLowerCase()

// Clean a JSON question text into comparable plain text.
//   - drops `\frac{a}{b}` (stacked fractions are frequently mis-read by OCR)
//   - keeps content of \sqrt{..}, \text{..}, \mathrm{..}
//   - drops remaining LaTeX commands / math delimiters / markdown
function cleanQText(t, { dropTables = false } = {}) {
  let s = String(t || '')
  s = s.replace(/_{2,}/g, ' ').replace(/\*\*/g, ' ')
  if (dropTables) s = s.split('\n').filter(l => !/^\s*\|/.test(l)).join('\n')
  s = s.replace(/\\(?:d|t)?frac\s*\{[^{}]*\}\s*\{[^{}]*\}/g, ' ')
  s = s.replace(/\\sqrt\s*(\[[^\]]*\])?\s*\{([^{}]*)\}/g, ' $2 ')
  s = s.replace(/\\(?:text|mathrm|mathbf|textbf|operatorname)\s*\{([^{}]*)\}/g, ' $1 ')
  s = s.replace(/\\begin\s*\{[^}]*\}|\\end\s*\{[^}]*\}/g, ' ')
  s = s.replace(/\\[a-zA-Z]+\s*/g, ' ')
  s = s.replace(/[${}^_\\]/g, ' ')
  return s
}
const wordToks = s => new Set([...String(s).toLowerCase().matchAll(/[a-z]+/g)].map(m => m[0]).filter(w => w.length >= 2))
function numToks(s) {
  const out = new Set()
  for (const m of String(s).matchAll(/[0-9]+(?:\.[0-9]+)?/g)) {
    const n = m[0].replace(/,/g, '').replace(/^0+(?=\d)/, '').replace(/\.0+$/, '')
    if (n && n !== '0') out.add(n)
  }
  return out
}
function lev1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0, diff = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++diff > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else { i++; j++ }
  }
  return diff + (a.length - i) + (b.length - j) <= 1
}
function matchWord(w, toks) {
  if (toks.has(w)) return true
  if (w.length < 4) return false
  for (const o of toks) {
    if (o.length >= 4 && (o.includes(w) || w.includes(o))) return true
    if (lev1(w, o)) return true
  }
  return false
}
function matchNum(n, toks) {
  if (toks.has(n)) return true
  for (const o of toks) {
    if (o === n) return true
    // OCR often glues a symbol/letter to a number: "V18", "5cm", "225"
    if (o.includes(n) && o.length <= n.length + 2) return true
  }
  return false
}
// anchored band on the QP page for a question, based on answers.json anchors
function bandLines(ocrLines, partsByQ, qnums, qi) {
  const qn = qnums[qi]
  const aps = partsByQ.get(qn) || []
  const pages = [...new Set(aps.map(p => p.page))].sort((a, b) => a - b)
  const out = []
  for (const pg of pages) {
    const onP = aps.filter(p => p.page === pg).map(p => Number(p.anchor?.y) || 0)
    const minY = Math.min(...onP), maxY = Math.max(...onP)
    let top = 32
    const prev = partsByQ.get(qnums[qi - 1]) || []
    const prevBelow = prev.filter(p => p.page === pg && (Number(p.anchor?.y) || 0) < minY).map(p => Number(p.anchor?.y) || 0)
    if (prevBelow.length) top = Math.max(32, Math.max(...prevBelow) + 18)
    if (top > minY - 10) top = Math.max(28, minY - 10)
    const bottom = Math.min(760, maxY + 60)
    for (const l of ocrLines) {
      const cy = l.y + l.h / 2
      if (l.page === pg && cy >= top && cy <= bottom) out.push(l)
    }
  }
  return out
}

// Per-question region on the QP taken from the OCR text itself: a question
// starts at the left-margin line that opens with its number ("19 Solve.",
// "16 Expand and simplify ...") and runs until the next JSON question starts.
// Required because the answers.json anchors are NOT reliable: in 0580_s26_21
// 17 of 43 parts are `fallback` stacks at the page top (y 68/80/92), q16 is
// anchored on the page after its printed position, which made the anchor band
// cut above/below the real text and raise false `ocr-text-missing` flags.
function questionRegions(ocrLines, qnums) {
  const lines = [...ocrLines].sort((a, b) => a.page - b.page || a.y - b.y)
  const starts = new Map()
  let cursor = 0
  for (const qn of qnums) {
    const re = new RegExp(`^\\s*0*${qn}(?!\\d)(?:\\s*[.)]|\\s+)[A-Za-z(]`)
    for (let i = cursor; i < lines.length; i++) {
      const l = lines[i]
      if (l.x > 150 || l.y < 40 || l.y > 725) continue
      if (re.test(l.t)) { starts.set(qn, i); cursor = i + 1; break }
    }
  }
  const found = qnums.filter(q => starts.has(q))
  // OCR drops plenty of printed question numbers (0580_s26_21: only 12 of 26
  // lines open with the number), but a missing start is harmless: the region of
  // a missed question simply spans its detected neighbours (lenient, never
  // cuts the text off). Only fall back to anchor bands when nothing is found.
  if (found.length < 2) return null
  const regions = new Map()
  for (let k = 0; k < qnums.length; k++) {
    const qn = qnums[k]
    let e = lines.length
    for (let j = k + 1; j < qnums.length; j++) {
      if (starts.has(qnums[j])) { e = starts.get(qnums[j]); break }
    }
    let startIdx = starts.get(qn)
    if (startIdx == null) {
      startIdx = 0
      for (let j = k - 1; j >= 0; j--) {
        if (starts.has(qnums[j])) { startIdx = starts.get(qnums[j]) + 1; break }
      }
    }
    regions.set(qn, lines.slice(startIdx, e))
  }
  return regions
}

// ---------------------------------------------------------------- load data
const ocrPath = process.env.QA_OCR || path.join(process.cwd(), 'tmp', 'qa-0580', 'ocr', `${PID}.json`)
let ocr = null
if (ocrPath !== 'off') {
  if (!fs.existsSync(ocrPath)) {
    try {
      const args = [path.join(HERE, 'pdf_ocr.py'), PID, '--out-dir', path.dirname(ocrPath)]
      if (process.env.QA_PDF) args.push('--pdf', process.env.QA_PDF)
      execFileSync('python3', args, { stdio: 'pipe', timeout: 600000 })
    } catch (e) {
      warnings.push(`ocr-failed: ${String(e?.message || e).slice(0, 100)}`)
    }
  }
  if (fs.existsSync(ocrPath)) {
    try { ocr = JSON.parse(fs.readFileSync(ocrPath, 'utf8')) } catch (e) { warnings.push(`ocr-bad-json: ${String(e?.message || e).slice(0, 80)}`) }
  }
}

// ---------------------------------------------------------------- browser
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 } })
await ctx.addCookies([{ name: 'session', value: session, url: BASE }])
const page = await ctx.newPage()
const errors = []
page.on('console', m => {
  if (m.type() !== 'error') return
  const t = m.text()
  if (/Failed to load resource/.test(t)) return
  errors.push(t.slice(0, 160))
})
page.on('pageerror', e => errors.push('pageerror:' + e.message.slice(0, 160)))
page.on('response', r => { if (r.status() >= 400 && !NOISE_URL.test(r.url())) errors.push(`http-${r.status()} ${r.url().slice(0, 100)}`) })

const resp = await page.goto(report.url, { waitUntil: 'domcontentloaded', timeout: 120000 })
report.checks.status = resp?.status() ?? 0
if (report.checks.status !== 200) flags.push(`http-${report.checks.status}`)
await page.waitForFunction(() => {
  const app = document.querySelector('#__nuxt')?.__vue_app__
  return app && !app.config.globalProperties.$nuxt?.isHydrating
}, null, { timeout: 150000 })
await page.waitForTimeout(600)

// answers.json through the API the page uses
let answers = null
{
  const ar = await ctx.request.get(`${BASE}/api/igclass/admin/paper-answers/${PID}`)
  report.checks.viewer = { answersHttp: ar.status() }
  if (ar.ok()) answers = await ar.json().catch(() => null)
}

// ---------------------------------------------------------------- left pane DOM
const sections = await page.evaluate(() => {
  const res = []
  for (const sec of document.querySelectorAll('section[id^="q-"]')) {
    const card = sec.querySelector('.igclass-question')
    const info = {
      id: sec.id,
      code: sec.querySelector('span.font-mono')?.textContent?.trim() || '',
      hasCard: !!card,
      headerText: '', headerMarks: null, composite: false,
      partCards: [], text: sec.innerText || '', textAll: sec.textContent || '',
      lmLeaks: [],
      imgs: [...sec.querySelectorAll('img')].map(i => ({ src: (i.getAttribute('src') || '').slice(0, 90), ok: i.complete && i.naturalWidth > 0 })),
      controls: {
        grid: sec.querySelectorAll('.igclass-grid svg').length,
        rselect: sec.querySelectorAll('.igclass-rselect').length,
        mathfield: sec.querySelectorAll('math-field').length,
        venn: sec.querySelectorAll('.igclass-venn').length,
        dial: sec.querySelectorAll('.igclass-dial').length,
        hotspot: sec.querySelectorAll('.igclass-hotspot').length,
        nline: sec.querySelectorAll('.igclass-nline').length,
        compass: sec.querySelectorAll('.igclass-compass').length,
        transform: sec.querySelectorAll('.igclass-transform__select, .igclass-transform__num').length,
        mc: sec.querySelectorAll('.space-y-2 > button.w-full').length,
        input: sec.querySelectorAll('input:not([type=hidden]), textarea').length
      }
    }
    if (card) {
      const header = card.querySelector(':scope > div')
      info.headerText = header ? (header.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160) : ''
      const hm = info.headerText.match(/(\d+)\s*pt\b/)
      info.headerMarks = hm ? Number(hm[1]) : null
      info.composite = /(^|\s)Composite(\s|$)/.test(info.headerText)
      const body = card.querySelector(':scope > div.space-y-4')
      const wrapper = body?.querySelector(':scope > div.space-y-4')
      if (wrapper) {
        for (const pc of wrapper.querySelectorAll(':scope > div.rounded-xl')) {
          const isStem = /bg-default\/40/.test(pc.className || '')
          const meta = (pc.querySelector(':scope > div.mb-2')?.innerText || '').replace(/\s+/g, ' ').trim()
          const mm = meta.match(/(\d+)\s*pt\b/)
          // the part label "(a)" / "(a)(i)" is the first line of the part text, not the meta row
          let labelLine = ''
          for (const ln of String(pc.innerText || '').split('\n')) {
            const t = ln.trim()
            const lm = t.match(/^((?:\([^)]{1,8}\))+)/)
            if (lm && !/\d+\s*pt/.test(t)) { labelLine = lm[1]; break }
          }
          const ctl = {
            grid: pc.querySelectorAll('.igclass-grid svg').length,
            rselect: pc.querySelectorAll('.igclass-rselect').length,
            mathfield: pc.querySelectorAll('math-field').length,
            venn: pc.querySelectorAll('.igclass-venn').length,
            dial: pc.querySelectorAll('.igclass-dial').length,
            hotspot: pc.querySelectorAll('.igclass-hotspot').length,
            nline: pc.querySelectorAll('.igclass-nline').length,
            compass: pc.querySelectorAll('.igclass-compass').length,
            transform: pc.querySelectorAll('.igclass-transform__select, .igclass-transform__num').length,
            mc: pc.querySelectorAll('.space-y-2 > button.w-full').length,
            input: pc.querySelectorAll('input:not([type=hidden]), textarea').length
          }
          info.partCards.push({ stem: isStem, label: labelLine, meta: meta.slice(0, 120), marks: mm ? Number(mm[1]) : null, controls: ctl })
        }
      }
    }
    // raw LaTeX / markdown leaks in visible text.
    // 表格单元格里的空位占位符 ___（上提进 stem 的表格，与子题 blanks 输入框对应）不算泄漏；行内/句中的 ___ 仍算。
    const leakText = String(info.text || '').split('\n').map(ln => ln.includes('\t') ? ln.split('\t').map(c => /^\s*_{2,}\s*$/.test(c) ? '' : c).join('\t') : ln.replace(/^\s*_{2,}\s*$/, '')).join('\n')
    const pats = [[/\\(?:frac|dfrac|sqrt|times|div|cdot|text|mathrm|begin|end|left|right|quad|neq)\b/, 'latex'], [/\*\*/, 'bold'], [/_{3,}/, 'blanks']]
    for (const [re, kind] of pats) if (re.test(leakText)) info.lmLeaks.push(kind)
    res.push(info)
  }
  return res
})
report.checks.dom = { sections: sections.length, expected: paper.questions.length }
if (sections.length !== paper.questions.length) flags.push(`sections ${sections.length} != ${paper.questions.length}`)

const domFlags = { code: [], card: [], parts: [], labels: [], marks: [], headerMarks: [], controls: [], leaks: [], imgs: [], textLow: [] }
const ocrReview = { low: [], nums: [] }
let domChecks = 0, ocrChecked = 0
const jsonPartsFlat = []
for (const q of paper.questions) for (const p of q.parts) jsonPartsFlat.push({ q: String(q.number), p })

// OCR page lines (once)
let ocrLines = []
if (ocr) {
  for (const pg of ocr.pages) for (const l of pg.lines) {
    if (/^DO NOT WRITE/i.test(l.t)) continue
    // last-page copyright / permission paragraphs are not question text and
    // would otherwise dilute the coverage of the final question
    if (/Cambridge|UCLES|Permission to repro|copyright|publisher|examination series/i.test(l.t)) continue
    const cx = l.x + l.w / 2
    if (cx < 62 || cx > 560) continue
    ocrLines.push({ page: pg.page, ...l })
  }
}
const qnums = paper.questions.map(q => String(parseInt(q.number, 10)))
const paperOcrText = ocrLines.map(l => l.t).join(' \n ')
const qRegions = ocrLines.length ? questionRegions(ocrLines, qnums) : null
const partsByQ = new Map()
for (const pt of (answers?.parts || [])) {
  const k = String(pt.q)
  if (!partsByQ.has(k)) partsByQ.set(k, [])
  partsByQ.get(k).push(pt)
}

for (const [qi, q] of paper.questions.entries()) {
  const sec = sections[qi]
  const qn = String(parseInt(q.number, 10))
  if (!sec) continue
  domChecks++
  if (!sec.hasCard) { domFlags.card.push(sec.id); continue }
  const expectedCode = q.parts.length > 1 ? `${codeBase}-q${q.number}` : `${codeBase}-q${q.number}`
  if (sec.code && sec.code !== expectedCode) domFlags.code.push(`${sec.id}:${sec.code}!=-${expectedCode}`)
  const sumMarks = q.parts.reduce((a, p) => a + (Number(p.marks) || 0), 0)
  if (sumMarks > 0 && sec.headerMarks != null && sec.headerMarks !== sumMarks) {
    domFlags.headerMarks.push(`q${q.number} header=${sec.headerMarks} json=${sumMarks}`)
  }
  if (q.parts.length > 1 && !sec.composite) domFlags.card.push(`q${q.number} not-composite`)
  if (q.parts.length === 1 && sec.composite) domFlags.card.push(`q${q.number} unexpectedly-composite`)

  // part cards (composite) vs JSON parts
  let partCards = []
  if (q.parts.length > 1) {
    partCards = sec.partCards.filter(c => !c.stem)
    if (partCards.length !== q.parts.length) domFlags.parts.push(`q${q.number}: ${partCards.length}!=${q.parts.length}`)
    else {
      for (const [k, jp] of q.parts.entries()) {
        const pc = partCards[k]
        if (normLabel(pc.label) && jp.label && normLabel(pc.label) !== normLabel(jp.label)) {
          domFlags.labels.push(`q${q.number}: ${pc.label}!=${jp.label}`)
        }
        if (jp.marks != null && pc.marks != null && pc.marks !== jp.marks) {
          domFlags.marks.push(`q${q.number}${jp.label}: ${pc.marks}!=${jp.marks}`)
        }
      }
    }
  } else {
    // single-part: header marks must equal part marks
    const jp = q.parts[0]
    if (jp.marks != null && sec.headerMarks != null && sec.headerMarks !== jp.marks) {
      domFlags.marks.push(`q${q.number}: ${sec.headerMarks}!=${jp.marks}`)
    }
  }
  // answer controls per part
  for (const [k, jp] of q.parts.entries()) {
    const spec = jp.answerSpec || {}
    let need = []
    if (spec.grid) need = ['grid']
    else if (spec.venn) need = ['venn']
    else if (spec.dial) need = ['dial']
    else if (spec.hotspot) need = ['hotspot']
    else if (spec.numberline) need = ['nline']
    else if (spec.construction) need = ['compass']
    else if (spec.select) need = ['rselect']
    else if (spec.transform) need = ['transform']
    else if (spec.multipleChoice) need = ['mc']
    // slots (figure-anchored blanks) always render plain <input> even when kind=formula
    else if (Array.isArray(spec.kind) && spec.kind.includes('formula') && !(spec.slots && spec.slots.length)) need = ['mathfield']
    else if (spec.slots || spec.blanks || spec.exact || spec.set || spec.rubric || spec.self) need = ['input']
    const scope = q.parts.length > 1 ? partCards[k]?.controls : sec.controls
    if (need.length && scope) {
      const miss = need.filter(n => !(scope[n] > 0))
      if (miss.length) domFlags.controls.push(`q${q.number}${jp.label}: missing ${miss.join(',')}`)
    }
  }
  // figure images
  for (const img of sec.imgs) if (!img.ok) domFlags.imgs.push(`q${q.number} ${img.src}`)
  // raw latex leaks
  for (const l of sec.lmLeaks) domFlags.leaks.push(`q${q.number}:${l}`)
  // rendered text must still cover the JSON question text (stem + parts)
  {
    const jtext = cleanQText([q.stem, ...q.parts.map(p => p.text)].filter(Boolean).join(' \n '))
    const jw = wordToks(jtext)
    const ow = new Set([...String(sec.text + ' ' + sec.textAll).toLowerCase().matchAll(/[a-z]+/g)].map(m => m[0]))
    const missW = [...jw].filter(w => !matchWord(w, ow))
    const wcov = jw.size ? 1 - missW.length / jw.size : 1
    if (wcov < 0.9) domFlags.textLow.push(`q${q.number} ${(wcov * 100).toFixed(0)}% miss[${missW.slice(0, 10).join(',')}]`)
  }
  // OCR comparison (original PDF text)
  if (ocr) {
    ocrChecked++
    const bl = qRegions ? (qRegions.get(qn) || []) : bandLines(ocrLines, partsByQ, qnums, qi)
    const bandText = bl.map(l => l.t).join(' \n ')
    const otext = cleanQText([q.stem, ...q.parts.map(p => p.text)].filter(Boolean).join(' \n '), { dropTables: true })
      // answer-format hints the digitisation adds (the paper prints a bracket or
      // dotted answer box instead): "Give your answer as a column vector.",
      // "Give your answer in its simplest form." (0580_s22_12 q10, w24_13 q14)
      .replace(/(?:^|[.\n]\s*)(?:give|write)\s+(?:your|down)[^.\n]*\./gi, ' ')
    // skip construction UI instructions that are not printed on the paper
    // plus words shorter than 4 letters ("for"/"or"/"and"): Vision OCR
    // truncates math-dense lines ("26 Solve tanx -" on 0580_w25_21 p16 drops
    // "for 0° <= x <= 360°"), so tiny function words only add noise.
    const jwO = new Set([...wordToks(otext)].filter(w => w.length >= 4))
    for (const t of wordToks('Set the two compass radii in cm click the intersection above the base to mark and join the sides click again to move the vertex')) jwO.delete(t)
    const jnO = numToks(otext)
    const covers = (text) => {
      const lc = text.toLowerCase()
      const ws = new Set([...lc.matchAll(/[a-z]+/g)].map(m => m[0]))
      const ns = numToks(text.replace(/[Oo]/g, '0').replace(/[lI]/g, '1').replace(/[Ss]/g, '5').replace(/[B]/g, '8'))
      const missW = [...jwO].filter(w => !matchWord(w, ws))
      const missN = [...jnO].filter(n => !matchNum(n, ns))
      return { wcov: jwO.size ? 1 - missW.length / jwO.size : 1, missW, missN }
    }
    const reg = covers(bandText)
    // Vision drops whole printed lines and the margin question numbers (0580_s22_13
    // p3 keeps q6–q8 stems but no numbers, and a body line "7 students are
    // left-handed." looks like a start), so a single per-question region is not a
    // reliable corpus. Flags use the better of region vs whole-paper coverage, the
    // region numbers still feed the ocrReview list for manual follow-up.
    const whole = covers(paperOcrText)
    const best = whole.wcov > reg.wcov ? whole : reg
    const wcov = best.wcov
    const missW = best.missW
    const missN = best.missN
    const descLike = /diagram|figure|graph|grid|venn|axes|axis|number line|shaded|labell?ed|circle|rectangle|triangle|curve|shown|arc|polygon|sector|line L/i.test(otext)
    if (wcov < OCR_MIN && !descLike) flags.push(`ocr-text-missing q${q.number} ${(wcov * 100).toFixed(0)}% [${missW.slice(0, 8).join(',')}]`)
    else if (reg.wcov < OCR_REVIEW || reg.missN.length || wcov < OCR_REVIEW) {
      ocrReview.low.push({ q: q.number, desc: descLike, wcov: Number((wcov * 100).toFixed(0)), region: Number((reg.wcov * 100).toFixed(0)), words: missW.slice(0, 12), nums: (reg.missN.length ? reg.missN : missN).slice(0, 10) })
    }
  }
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true })
    await page.locator(`section#${sec.id}`).screenshot({ path: path.join(SHOTS, `${PID}-${sec.id}.png`) }).catch(() => {})
  }
}
report.checks.domDetail = {
  dflags: domFlags, checked: domChecks,
  ocrChecked, ocrReviewCount: ocrReview.low.length
}
for (const [k, arr] of Object.entries(domFlags)) for (const v of arr.slice(0, 12)) flags.push(`dom-${k}: ${v}`)
if (domFlags.imgs.length > 12) flags.push(`dom-imgs +${domFlags.imgs.length - 12}`)
report.checks.ocrReview = ocrReview

// ---------------------------------------------------------------- right pane viewer
try {
  await page.locator('.pcv-page').first().waitFor({ state: 'visible', timeout: 30000 })
  const viewer = report.checks.viewer
  viewer.pages = await page.locator('.pcv-page').count()
  viewer.chips = await page.locator('.pcv-chip').count()
  for (let attempt = 0; attempt < 4; attempt++) {
    for (let i = 0; i < viewer.pages; i++) {
      await page.locator('.pcv-page').nth(i).scrollIntoViewIfNeeded().catch(() => {})
      await page.waitForTimeout(40)
    }
    const ok = await page.waitForFunction(() => [...document.querySelectorAll('.pcv-page-img')].every(img => img.complete && img.naturalWidth > 0), null, { timeout: 8000 }).then(() => true).catch(() => false)
    if (ok) break
  }
  await page.waitForTimeout(200)
  const vdom = await page.evaluate(() => {
    const broken = [...document.querySelectorAll('.pcv-page-img')].filter(img => !img.complete || img.naturalWidth === 0).length
    const errPages = document.querySelectorAll('.pcv-page--error').length
    const pageOf = {}
    let clipped = 0
    const chips = []
    for (const pg of document.querySelectorAll('.pcv-page')) {
      const pno = Number(pg.dataset.page)
      pageOf[pno] = 0
      const pr = pg.getBoundingClientRect()
      for (const c of pg.querySelectorAll('.pcv-chip')) {
        pageOf[pno]++
        const r = c.getBoundingClientRect()
        if (r.top < pr.top - 2 || r.bottom > pr.bottom + 2) clipped++
        // KaTeX renders visual HTML + a hidden MathML tree carrying the same
        // characters; textContent then reads "ABEABEABE" and single-letter
        // math words no longer match the answer text (false viewer-chip-answer).
        // Drop the MathML copy before reading the chip text.
        const ansEl = c.querySelector('.pcv-answer')
        let chipText = ''
        if (ansEl) {
          const cl = ansEl.cloneNode(true)
          cl.querySelectorAll('.katex-mathml').forEach(n => n.remove())
          chipText = (cl.textContent || '').trim()
        }
        chips.push({ page: pno, q: c.dataset.q, answer: chipText })
      }
    }
    return { broken, errPages, clipped, pageOf, chips }
  })
  viewer.brokenImgs = vdom.broken
  viewer.errorPages = vdom.errPages
  viewer.chipClipped = vdom.clipped
  if (vdom.broken) flags.push(`viewer-broken-img x${vdom.broken}`)
  if (vdom.errPages) flags.push(`viewer-error-pages x${vdom.errPages}`)
  if (vdom.clipped) flags.push(`viewer-chip-clipped x${vdom.clipped}`)
  if (answers) {
    const ap = answers.parts || []
    viewer.partsAnswers = ap.length
    if (viewer.chips !== ap.length) flags.push(`viewer-chips ${viewer.chips} != ${ap.length}`)
    const expByPage = {}
    for (const a of ap) expByPage[a.page] = (expByPage[a.page] || 0) + 1
    for (const [pg, n] of Object.entries(expByPage)) {
      if ((vdom.pageOf[pg] || 0) !== n) flags.push(`viewer-page-chips p${pg}: ${vdom.pageOf[pg] || 0} != ${n}`)
    }
    // chip answer text must still show the answer stored in answers.json
    // (the DOM text carries KaTeX visual + MathML copies, so compare tokens)
    const mismatch = []
    for (const c of vdom.chips) {
      const cands = ap.filter(a => String(a.q) === String(c.q))
      const ok = cands.some(a => {
        const t = cleanQText(a.answer)
        const toks = String(c.answer).toLowerCase()
        const toksSet = new Set([...toks.matchAll(/[a-z]+/g)].map(m => m[0]))
        // Digits are compared as a multiset, not an ordered substring: KaTeX
        // stacks the numerator/denominator in its own DOM order, so
        // `-\frac12` reads as "21" and `\frac23x` as "32x" in textContent
        // (0580_s23_41 q7(b)/q8(a)/q8(b) were false viewer-chip-answer flags).
        const pool = new Map()
        for (const ch of toks.replace(/[^0-9]/g, '')) pool.set(ch, (pool.get(ch) || 0) + 1)
        const hasDigits = n => {
          const need = new Map()
          for (const ch of String(n).replace(/[^0-9]/g, '')) need.set(ch, (need.get(ch) || 0) + 1)
          for (const [ch, k] of need) if ((pool.get(ch) || 0) < k) return false
          return true
        }
        const wOk = [...wordToks(t)].every(w => matchWord(w, toksSet))
        const nOk = [...numToks(t)].every(n => hasDigits(n))
        return wOk && nOk
      })
      if (!ok) mismatch.push(`q${c.q} "${String(c.answer).slice(0, 40)}" <-> "${String(cands[0]?.answer || '').slice(0, 40)}"`)
    }
    viewer.chipAnswerMismatch = mismatch.length
    if (mismatch.length) flags.push(`viewer-chip-answer x${mismatch.length}: ${mismatch.slice(0, 2).join(' ; ')}`)
    // overlay vs paper JSON
    const ov = { partsJson: jsonPartsFlat.length, partsAnswers: ap.length, labelMismatch: [], marksNull: [], marksMismatch: [], fallback: ap.filter(a => a.fallback).length }
    report.checks.overlay = ov
    if (ov.partsJson !== ap.length) flags.push(`overlay-parts ${ap.length} != ${ov.partsJson}`)
    const keyOf = (q, l) => `${String(parseInt(q, 10))}|${normLabel(l)}`
    const jMap = new Map(jsonPartsFlat.map(x => [keyOf(x.q, x.p.label), x.p]))
    const aMap = new Map(ap.map(a => [keyOf(a.q, a.label), a]))
    for (const [k, a] of aMap) {
      const jp = jMap.get(k)
      if (!jp) { ov.labelMismatch.push('extra ' + k); continue }
      if (jp.marks != null && a.marks == null) ov.marksNull.push(k)
      else if (jp.marks != null && a.marks != null && jp.marks !== a.marks) ov.marksMismatch.push(`${k}:${a.marks}!=${jp.marks}`)
    }
    for (const [k] of jMap) if (!aMap.has(k)) ov.labelMismatch.push('missing ' + k)
    if (ov.labelMismatch.length) flags.push(`overlay-labels x${ov.labelMismatch.length}: ${ov.labelMismatch.slice(0, 3).join(' ')}`)
    if (ov.marksMismatch.length) flags.push(`overlay-marks x${ov.marksMismatch.length}: ${ov.marksMismatch.slice(0, 3).join(' ')}`)
    if (ov.marksNull.length) warnings.push(`overlay-marks-null x${ov.marksNull.length}`)
    if (ov.fallback) warnings.push(`overlay-fallback x${ov.fallback}`)
  }
  if (ocr) {
    viewer.pdfPages = ocr.pageCount
    if (viewer.pages !== ocr.pageCount) flags.push(`viewer-pages ${viewer.pages} != pdf ${ocr.pageCount}`)
    if (answers && answers.pageCount && answers.pageCount !== ocr.pageCount) flags.push(`answers-pageCount ${answers.pageCount} != pdf ${ocr.pageCount}`)
  }
} catch (e) {
  flags.push(`viewer-error:${String(e?.message || e).slice(0, 90)}`)
}

// ---------------------------------------------------------------- console noise
report.checks.errors = errors.slice(0, 8)
if (errors.length) flags.push(`console-errors x${errors.length}: ${[...new Set(errors)].slice(0, 2).join(' ; ')}`)

report.pass = flags.length === 0
fs.writeFileSync(path.join(OUT, `${PID}-render-check.json`), JSON.stringify(report, null, 1))
console.log(JSON.stringify({ pid: PID, pass: report.pass, flags, warnings, dom: report.checks.dom, ocrReview: ocrReview.low.length, overlay: report.checks.overlay }, null, 1))
await browser.close()
process.exit(report.pass ? 0 : 1)
