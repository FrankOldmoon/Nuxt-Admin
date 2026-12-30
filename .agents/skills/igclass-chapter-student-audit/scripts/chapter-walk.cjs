#!/usr/bin/env node
const { quizError } = require('../../igclass-course-production/scripts/quiz.cjs')
/**
 * igclass-chapter-student-audit / chapter-walk.cjs
 *
 * Simulates a real student reading an IGClass doc chapter and audits what
 * they actually experience: structure, text hygiene, responsive layout,
 * HyperFrames videos (poster metadata, playback, captions, checkpoints),
 * embedded past-paper questions, chapter quizzes, and paged/scroll reading
 * modes.
 *
 * Structure checks follow the `igcse-tutorial-writing` chapter rules:
 *   Learning goals list count == meta.learningGoals, end quiz group renders as
 *   `.doc-embed-quiz` with `data-question-codes` matching the DB igcseQuiz
 *   node (one group, no duplicates, no question after the quiz
 *   group, H3 heading `Quiz` before each quiz, quizGoalMap covers all
 *   codes). For the DB-side 全量真题审计 (tagged = used + documented skips) run
 *   `scripts/quiz-coverage-audit.cjs`.
 *
 * Usage (run from repo root, dev server must be running on :3000):
 *   node .agents/skills/igclass-chapter-student-audit/scripts/chapter-walk.cjs \
 *     --doc 44 --sections 2357,2358 --user test05
 *
 * Options:
 *   --doc 44                doc id (required)
 *   --sections 2357,2358    section ids (required)
 *   --user test05           test account (default test05); use an account with
 *                           no attempts on these chapters for a fresh-student run
 *   --base http://127.0.0.1:3000
 *   --out tmp/student-walk  screenshots + findings.txt
 *   --skip-video | --skip-quiz | --skip-questions | --skip-paged | --skip-responsive
 *
 * Exit code 1 when at least one BUG finding is recorded.
 * Findings are printed and written to <out>/findings.txt. Console debug output
 * is kept on purpose (project convention).
 */
const { chromium } = require('@playwright/test')
const fs = require('fs')
const path = require('path')

function arg(name, def) {
  const i = process.argv.indexOf('--' + name)
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1]
  return def
}
function flag(name) {
  return process.argv.includes('--' + name)
}

const DOC = arg('doc', '44')
const SECTIONS = arg('sections', '2357,2358').split(',').map(s => s.trim()).filter(Boolean)
const USER = arg('user', process.env.TEST_USER || 'test05')
const PASSWORD = arg('password', process.env.TEST_PASSWORD || 'Test@123')
const BASE = arg('base', process.env.BASE_URL || 'http://127.0.0.1:3000')
const OUT = path.resolve(arg('out', 'tmp/student-walk'))
fs.mkdirSync(OUT, { recursive: true })

const findings = []
function bug(msg) { console.log('BUG ' + msg); findings.push('BUG ' + msg) }
function note(msg) { console.log('NOTE ' + msg); findings.push('NOTE ' + msg) }
function info(msg) { console.log(msg) }

async function login(page) {
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded', timeout: 120000 })
  const btn = page.locator('button[type="submit"]')
  await btn.waitFor({ state: 'visible', timeout: 120000 })
  for (let i = 0; i < 120 && await btn.isDisabled(); i++) await page.waitForTimeout(250)
  await page.locator('input[name="identifier"]').fill(USER)
  await page.locator('input[type="password"]').fill(PASSWORD)
  await btn.click()
  await page.waitForURL(u => !u.pathname.includes('/login'), { timeout: 45000 })
  info(`logged in as ${USER}`)
}

async function setMode(ctx, mode) {
  await ctx.addCookies([{ name: 'doc_reader_mode', value: mode, url: BASE }])
}

async function scrollThrough(page) {
  // On lg the chapter body scrolls inside .doc-article (its own overflow box),
  // not the window — scroll whichever element actually scrolls so lazy images load.
  await page.evaluate(async () => {
    const art = document.querySelector('.doc-article')
    const scroller = art && art.scrollHeight > art.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(art).overflowY)
      ? art
      : document.scrollingElement
    const h = scroller.scrollHeight
    for (let y = 0; y <= h; y += 600) {
      scroller.scrollTop = y
      await new Promise(r => setTimeout(r, 160))
    }
    scroller.scrollTop = h
    await new Promise(r => setTimeout(r, 500))
  })
  await page.waitForTimeout(900)
}

// ------------------------------------------------------------------ section
// Fetch the section payload (same API the page uses) so the DOM can be compared
// against doc_sections.content / meta (goals, quiz group, quizGoalMap).
async function fetchSection(page, sid) {
  try {
    const res = await page.request.get(`${BASE}/api/doc/doc/${DOC}/${sid}`)
    if (!res.ok()) { bug(`[${sid}] section API ${res.status()}`); return null }
    const j = await res.json()
    return j.section || null
  } catch (e) {
    bug(`[${sid}] section API failed: ${e.message}`)
    return null
  }
}

function flatContent(section) {
  // API: each block is returned as an `igcseBlock` node whose `content` holds the
  // block's nodes; questions and quizzes stay top-level. Flatten one level so the
  // DOM can be compared to the section's questions/quizzes.
  const out = []
  for (const n of section?.content?.content || []) {
    if (n.type === 'igcseBlock' && Array.isArray(n.content)) out.push(...n.content)
    else out.push(n)
  }
  return out
}

// ---------------------------------------------------------------- structure
async function auditStructure(page, sid, section) {
  const infoBlock = await page.evaluate(() => ({
    goals: document.body.innerText.includes('Learning goals'),
    goalCount: document.querySelectorAll('.igclass-learning-goals li').length,
    qCount: document.querySelectorAll('.doc-embed-question').length,
    quizCount: document.querySelectorAll('.doc-embed-quiz').length,
    videoCount: document.querySelectorAll('.doc-video-hyperframes').length,
    weCount: document.querySelectorAll('.we-q').length,
    labCount: document.querySelectorAll('[data-gx-widget]').length,
    katexErr: document.querySelectorAll('.katex-error').length,
    rawDollar: [...document.querySelectorAll('.doc-article p, .doc-article li, .doc-article td')].filter(e => /\$[^$]+\$/.test(e.textContent || '')).length,
    leakedHtml: /<(div|style|script)[\s>]/i.test((document.querySelector('.doc-article') || document.body).innerText),
    undefinedText: ((document.querySelector('.doc-article') || document.body).innerText.match(/\bundefined\b|\bNaN\b/g) || []).slice(0, 5),
    tocLinks: document.querySelectorAll('.doc-toc a, aside a[href^="#heading"]').length,
    quizEls: [...document.querySelectorAll('.doc-article .doc-embed-quiz')].map(e => ({
      codes: String(e.getAttribute('data-question-codes') || '').split(',').map(s => s.trim()).filter(Boolean),
      title: ((e.innerText || '').match(/Quiz/) || [''])[0],
    })),
    quizHeadings: [...document.querySelectorAll('.doc-article h3')].map(h => (h.textContent || '').trim()).filter(t => /^Quiz$/.test(t)),
    directCodes: [...document.querySelectorAll('.doc-article .doc-embed-question')].map(e => e.getAttribute('data-question-code')).filter(Boolean),
    embedOrder: [...document.querySelectorAll('.doc-article .doc-embed-question, .doc-article .doc-embed-quiz')].map(e => e.classList.contains('doc-embed-quiz') ? 'quiz' : 'q'),
    strayQuestionsAfterQuiz: (() => {
      const list = [...document.querySelectorAll('.doc-article .doc-embed-question, .doc-article .doc-embed-quiz')]
      const firstQuiz = list.findIndex(e => e.classList.contains('doc-embed-quiz'))
      if (firstQuiz < 0) return 0
      return list.slice(firstQuiz).filter(e => e.classList.contains('doc-embed-question')).length
    })(),
  }))
  info(`[${sid}] structure ${JSON.stringify({ ...infoBlock, quizEls: undefined, directCodes: undefined, embedOrder: undefined })}`)
  if (!infoBlock.goals) bug(`[${sid}] Learning goals block missing`)
  if (!infoBlock.qCount) bug(`[${sid}] no embedded questions (.doc-embed-question)`)
  if (!infoBlock.quizCount) bug(`[${sid}] no quiz embed (.doc-embed-quiz)`)
  if (!infoBlock.videoCount && section && !flatContent(section).some(n => n.type === 'igclassSlide')) bug(`[${sid}] no video embed (.doc-video-hyperframes)`)
  if (infoBlock.katexErr) bug(`[${sid}] KaTeX errors: ${infoBlock.katexErr}`)
  if (infoBlock.rawDollar) bug(`[${sid}] raw $...$ text nodes: ${infoBlock.rawDollar}`)
  if (infoBlock.leakedHtml) bug(`[${sid}] raw HTML leaked into article text`)
  if (infoBlock.undefinedText.length) bug(`[${sid}] undefined/NaN text: ${infoBlock.undefinedText}`)

  // ---- writing-rule checks: learning goals, end quiz group, quizGoalMap
  if (section) {
    const meta = section.meta || {}
    const goals = Array.isArray(meta.learningGoals) ? meta.learningGoals : []
    if (goals.length) {
      if (infoBlock.goalCount !== goals.length) bug(`[${sid}] Learning goals panel shows ${infoBlock.goalCount} li, meta.learningGoals has ${goals.length}`)
      else info(`[${sid}] learning goals panel ${infoBlock.goalCount} == meta.learningGoals ${goals.length}`)
    } else {
      note(`[${sid}] meta.learningGoals missing/empty`)
    }
    const top = flatContent(section)
    const dbQuizzes = top.filter(n => n.type === 'igcseQuiz').map(n => ({
      title: String(n.attrs?.title || ''),
      codes: (n.attrs?.questions || []).map(q => q.code),
    }))
    const dbDirect = top.filter(n => n.type === 'igcseQuestion').map(n => n.attrs?.code).filter(Boolean)
    if (dbQuizzes.length !== 1 || top.at(-1)?.type !== 'igcseQuiz') bug(`[${sid}] expected one final Quiz`)
    if (dbQuizzes.length) {
      info(`[${sid}] end quiz group: ${dbQuizzes.map(q => `${q.title}[${q.codes.length}]`).join(' ')} || DOM: ${infoBlock.quizEls.map(q => `[${q.codes.length}] ${q.title}`).join(' ')}`)
      if (dbQuizzes.length !== infoBlock.quizEls.length) bug(`[${sid}] quiz count mismatch: DB ${dbQuizzes.length} vs DOM ${infoBlock.quizEls.length}`)
      dbQuizzes.forEach((q, i) => {
        const dom = infoBlock.quizEls[i]
        if (!dom) return
        if (!/^Quiz$/.test(q.title)) bug(`[${sid}] quiz title "${q.title}" must be plain "Quiz"`)
        if (dom.codes.join(',') !== q.codes.join(',')) bug(`[${sid}] quiz ${i + 1} DOM codes != DB codes (db=${q.codes.length} dom=${dom.codes.length})`)
        if (quizError(q.codes)) bug(`[${sid}] ${quizError(q.codes)}`)
        if (infoBlock.quizHeadings[i] !== q.title) bug(`[${sid}] quiz ${i + 1} H3 heading "${infoBlock.quizHeadings[i] ?? '(missing)'}" != title "${q.title}"`)
      })
      const allQuizCodes = dbQuizzes.flatMap(q => q.codes)
      const dup = allQuizCodes.filter((c, i) => allQuizCodes.indexOf(c) !== i)
      if (dup.length) bug(`[${sid}] duplicate codes inside end quiz group: ${Array.from(new Set(dup)).join(', ')}`)
      const overlap = allQuizCodes.filter(c => dbDirect.includes(c))
      if (overlap.length) bug(`[${sid}] codes used both as direct question and in quiz: ${overlap.join(', ')}`)
      if (infoBlock.strayQuestionsAfterQuiz) bug(`[${sid}] ${infoBlock.strayQuestionsAfterQuiz} .doc-embed-question rendered after the quiz group (should only be knowledge H2 practice before it)`)
      const qmap = meta.quizGoalMap
      if (qmap && typeof qmap === 'object') {
        const allCodes = [...dbDirect, ...allQuizCodes]
        const missing = allCodes.filter(c => !(c in qmap))
        const extra = Object.keys(qmap).filter(k => !allCodes.includes(k))
        if (missing.length) bug(`[${sid}] quizGoalMap missing code(s): ${missing.join(', ')}`)
        if (extra.length) bug(`[${sid}] quizGoalMap extra code(s) not in section: ${extra.join(', ')}`)
        for (const [k, v] of Object.entries(qmap)) {
          if (!Array.isArray(v) || !v.length || v.some(g => !Number.isInteger(g) || g < 1 || g > goals.length)) {
            bug(`[${sid}] quizGoalMap["${k}"] invalid goal index(es): ${JSON.stringify(v)} (goals=${goals.length})`)
          }
        }
      }
    } else {
      note(`[${sid}] no igcseQuiz node in section.content`)
    }
  }

  const imgs = await page.evaluate(() => [...document.querySelectorAll('.doc-article img')].map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth })))
  const broken = imgs.filter(i => !i.ok)
  info(`[${sid}] images ${imgs.length} ok ${imgs.length - broken.length}`)
  if (broken.length) bug(`[${sid}] broken/lazy-stuck images: ${JSON.stringify(broken.slice(0, 4))}`)
}

// -------------------------------------------------------------- responsive
async function auditResponsive(page, sid) {
  for (const w of [1440, 1024, 768, 390]) {
    await page.setViewportSize({ width: w, height: 900 })
    await page.waitForTimeout(550)
    const r = await page.evaluate(() => {
      const art = document.querySelector('.doc-article') || document.body
      const bad = [...art.querySelectorAll('.ig-tutorial,.umo-node-image,.katex-display,.doc-embed-quiz,.doc-embed-question,table,.doc-video-hyperframes,.we-table,.et-tbl')]
        .filter(e => e.scrollWidth > e.clientWidth + 2)
        .map(e => ({
          cls: (e.className || e.tagName).toString().slice(0, 60),
          sw: e.scrollWidth,
          cw: e.clientWidth,
          text: (e.textContent || '').trim().slice(0, 40).replace(/\s+/g, ' '),
        }))
        .slice(0, 8)
      return {
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        artOverflow: art.scrollWidth - art.clientWidth,
        bad,
      }
    })
    const ok = r.docOverflow <= 0 && r.artOverflow <= 0 && r.bad.length === 0
    info(`[${sid}] width ${w} ${ok ? 'OK' : 'OVERFLOW'} ${JSON.stringify(r)}`)
    if (!ok) bug(`[${sid}] width ${w} overflow doc=${r.docOverflow} art=${r.artOverflow} blocks=${JSON.stringify(r.bad)}`)
    if (w === 1024) await page.screenshot({ path: `${OUT}/${sid}-1024.png` })
    if (w === 390) await page.screenshot({ path: `${OUT}/${sid}-390.png` })
  }
  await page.setViewportSize({ width: 1440, height: 940 })
  await page.waitForTimeout(400)
}

// ------------------------------------------------------------------- video
async function auditVideos(page, sid) {
  const videos = page.locator('.doc-video-hyperframes')
  const n = await videos.count()
  info(`[${sid}] videos ${n}`)
  for (let i = 0; i < n; i++) {
    const v = videos.nth(i)
    await v.scrollIntoViewIfNeeded()
    await page.waitForTimeout(1200)
    const iframe = v.locator('iframe')
    const srcAttr = await iframe.getAttribute('src')
    const file = (srcAttr || '').split('/').pop()
    let frame = page.frames().find(f => f.url().includes(file))
    for (let k = 0; k < 12 && !frame; k++) { await page.waitForTimeout(400); frame = page.frames().find(f => f.url().includes(file)) }
    if (!frame) { bug(`[${sid}] video ${i} iframe not loaded: ${srcAttr}`); continue }
    const poster = await frame.evaluate(() => ({
      title: document.querySelector('.hf-poster-title')?.textContent.trim(),
      kicker: document.querySelector('.hf-poster-kicker')?.textContent.trim(),
      sub: document.querySelector('.hf-poster-sub')?.textContent.trim(),
      scenes: [...document.querySelectorAll('section.scene')].map(sc => ({ id: sc.id, start: +sc.dataset.start, dur: +sc.dataset.duration })),
      duration: document.querySelector('#hf-mix')?.duration,
    }))
    info(`[${sid}] video ${i} ${file} title="${poster.title}" kicker="${poster.kicker}" sub="${poster.sub}" scenes=${poster.scenes.length}`)
    for (const [k, val] of Object.entries({ title: poster.title, kicker: poster.kicker, sub: poster.sub })) {
      if (!val || /\bundefined\b|\bnull\b/i.test(val)) bug(`[${sid}] video ${file} poster ${k} bad: "${val}"`)
    }
    if (i > 0) continue
    if (flag('skip-video')) continue

    await frame.click('#hf-poster-play', { timeout: 5000 }).catch(async () => { await frame.click('#hf-poster', { timeout: 5000 }).catch(() => {}) })
    await page.waitForTimeout(1600)
    const st = await frame.evaluate(() => {
      const a = document.querySelector('#hf-mix')
      const caps = [...document.querySelectorAll('#captions .cap')].filter(c => { const s = getComputedStyle(c); return s.display !== 'none' && +s.opacity > 0.15 }).map(c => c.textContent.trim())
      return { t: a?.currentTime, paused: a?.paused, posterShown: getComputedStyle(document.querySelector('#hf-poster')).display !== 'none', caption: caps.slice(-1)[0] || null }
    })
    info(`[${sid}] video ${file} playing ${JSON.stringify(st)}`)
    if (st.posterShown || !(st.t > 0)) bug(`[${sid}] video ${file} did not start playback (posterShown=${st.posterShown}, t=${st.t})`)
    if (!st.caption) bug(`[${sid}] video ${file} no visible caption while playing`)

    await auditScenes(page, sid, file, poster)
  }
}

async function auditScenes(page, sid, file, poster) {
  for (const sc of poster.scenes) {
    let ok = false
    let lastErr = null
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      try {
        await auditOneScene(page, sid, file, sc, poster.duration)
        ok = true
      } catch (e) {
        lastErr = e
        if (attempt === 0 && /detached/i.test(e.message || '')) {
          info(`[${sid}] video ${file} scene ${sc.id} iframe reloaded mid-check — retrying`)
          await page.waitForTimeout(900)
          continue
        }
        throw e
      }
    }
    if (!ok && lastErr) throw lastErr
  }
}

async function auditOneScene(page, sid, file, sc, duration) {
  const frame = () => {
    const f = page.frames().find(fr => fr.url().includes(file))
    if (!f) throw new Error('frame not available')
    return f
  }
  const target = Math.min(0.999, (sc.start + sc.dur - 0.05) / (duration || (sc.start + sc.dur)))
  const scrub = async () => {
    await frame().evaluate((frac) => {
      const p = document.querySelector('#hf-progress')
      p.value = String(Math.round(frac * 1000))
      p.dispatchEvent(new Event('input', { bubbles: true }))
    }, target)
    await page.waitForTimeout(350)
  }
  await scrub()
  let state = await frame().evaluate(() => ({
    cpOpen: document.querySelector('#hf-checkpoint')?.classList.contains('show'),
    gate: document.querySelector('#hf-gate-btn')?.classList.contains('show'),
    label: document.querySelector('#hf-gate-label')?.textContent.trim(),
    q: document.querySelector('#hf-cp-q')?.textContent.trim(),
    opts: [...document.querySelectorAll('#hf-cp-options .hf-cp-opt')].map(b => b.textContent.trim()),
  }))
  if (!state.cpOpen && state.gate) {
    await frame().click('#hf-gate-btn'); await page.waitForTimeout(350)
    state = await frame().evaluate(() => ({
      cpOpen: document.querySelector('#hf-checkpoint')?.classList.contains('show'),
      q: document.querySelector('#hf-cp-q')?.textContent.trim(),
      opts: [...document.querySelectorAll('#hf-cp-options .hf-cp-opt')].map(b => b.textContent.trim()),
    }))
  }
  if (!state.cpOpen) { bug(`[${sid}] video ${file} scene ${sc.id} checkpoint did not open (gate=${state.gate}, label=${state.label})`); return }
  if (!state.q || state.opts.length < 2 || state.opts.some(o => /\bundefined\b/.test(o))) bug(`[${sid}] video ${file} scene ${sc.id} bad checkpoint ${JSON.stringify(state)}`)
  const ans = await frame().evaluate(id => window.__HF_CHECKPOINTS?.[id]?.answer, sc.id)
  await frame().locator('#hf-cp-options .hf-cp-opt').nth(ans === 0 ? 1 : 0).click()
  await page.waitForTimeout(250)
  let fb = await frame().evaluate(() => ({ fb: document.querySelector('#hf-cp-feedback')?.innerText.trim(), acts: [...document.querySelectorAll('#hf-cp-actions button')].map(b => b.innerText.trim()) }))
  if (!/Not quite/i.test(fb.fb || '') || !fb.acts.length) bug(`[${sid}] video ${file} scene ${sc.id} wrong-answer feedback missing ${JSON.stringify(fb)}`)
  await frame().locator('#hf-cp-actions button').first().click()
  await page.waitForTimeout(350)
  const afterWrong = await frame().evaluate(() => ({ cpOpen: document.querySelector('#hf-checkpoint')?.classList.contains('show'), gate: document.querySelector('#hf-gate-btn')?.classList.contains('show'), label: document.querySelector('#hf-gate-label')?.textContent.trim() }))
  if (!afterWrong.gate) { bug(`[${sid}] video ${file} scene ${sc.id} no Replay gate after wrong answer ${JSON.stringify(afterWrong)}`); return }
  await frame().click('#hf-gate-btn'); await page.waitForTimeout(400)
  await scrub()
  if (!await frame().evaluate(() => document.querySelector('#hf-checkpoint')?.classList.contains('show'))) {
    await frame().click('#hf-gate-btn').catch(() => {}); await page.waitForTimeout(350)
  }
  await frame().locator('#hf-cp-options .hf-cp-opt').nth(ans).click()
  await page.waitForTimeout(250)
  fb = await frame().evaluate(() => ({ fb: document.querySelector('#hf-cp-feedback')?.innerText.trim(), acts: [...document.querySelectorAll('#hf-cp-actions button')].map(b => b.innerText.trim()) }))
  if (!/Correct/i.test(fb.fb || '')) bug(`[${sid}] video ${file} scene ${sc.id} correct feedback missing ${JSON.stringify(fb)}`)
  await frame().locator('#hf-cp-actions button').last().click()
  await page.waitForTimeout(350)
  const after = await frame().evaluate(() => ({ cpOpen: document.querySelector('#hf-checkpoint')?.classList.contains('show'), gate: document.querySelector('#hf-gate-btn')?.classList.contains('show'), label: document.querySelector('#hf-gate-label')?.textContent.trim() }))
  if (after.cpOpen) bug(`[${sid}] video ${file} scene ${sc.id} checkpoint did not close after continue`)
  if (after.gate && after.label === 'Next') { await frame().click('#hf-gate-btn'); await page.waitForTimeout(500) }
  info(`[${sid}] video ${file} scene ${sc.id} checkpoint flow OK`)
}

// --------------------------------------------------------------- questions
async function auditQuestionSubmit(page, sid) {
  const qs = page.locator('.doc-embed-question')
  const n = await qs.count()
  let tried = 0
  for (let i = 0; i < n && tried < 1; i++) {
    const q = qs.nth(i)
    await q.scrollIntoViewIfNeeded(); await page.waitForTimeout(350)
    const meta = await q.evaluate(el => ({
      code: el.getAttribute('data-question-code'),
      previewLocked: /previous answer|not resubmitted/i.test(el.innerText),
      submitBtn: [...el.querySelectorAll('button')].filter(b => /submit/i.test(b.innerText) && b.offsetParent).length,
      inputs: el.querySelectorAll('input:not([disabled]):not([type=hidden]), textarea:not([disabled])').length,
    }))
    if (meta.previewLocked) { info(`[${sid}] question ${meta.code} preview-locked (already attempted by ${USER}) — skipped`); continue }
    if (!meta.submitBtn) { info(`[${sid}] question ${meta.code} has no submit button yet — skipped`); continue }
    tried++
    const inputs = q.locator('input:not([disabled]):not([type=hidden]), textarea:not([disabled])')
    const cnt = await inputs.count()
    for (let k = 0; k < cnt; k++) await inputs.nth(k).fill('0').catch(() => {})
    if (!cnt) {
      const opt = q.locator('button:visible').filter({ hasNotText: /report|favorite|submit/i }).first()
      if (await opt.count()) await opt.click().catch(() => {})
    }
    const sub = q.getByRole('button', { name: /submit/i }).first()
    for (let k = 0; k < 20 && await sub.isDisabled(); k++) await page.waitForTimeout(150)
    if (await sub.isDisabled()) { bug(`[${sid}] question ${meta.code} Submit stays disabled after answering (${cnt} inputs)`); continue }
    await sub.click()
    await page.waitForTimeout(1600)
    const txt = await q.innerText()
    const hasResult = txt.includes('Correct answer') && txt.includes('Explanation')
    info(`[${sid}] question ${meta.code} submit => resultCard=${hasResult} verdict=${(txt.match(/\b(Correct|Incorrect)\b/) || [''])[0]}`)
    if (!hasResult) bug(`[${sid}] question ${meta.code} submit produced no result card (tail: ${txt.slice(-140).replace(/\n/g, ' ')})`)
  }
  if (!tried) note(`[${sid}] no fresh embed question to submit with ${USER}; use a fresh account to test answering`)
}

// -------------------------------------------------------------------- quiz
async function auditQuiz(page, sid, section) {
  const quizzes = page.locator('.doc-embed-quiz')
  const n = await quizzes.count()
  if (!n) return
  const dbQuizzes = flatContent(section).filter(x => x.type === 'igcseQuiz')
  info(`[${sid}] quizzes to walk: ${n}`)
  for (let i = 0; i < n; i++) {
    const quiz = quizzes.nth(i)
    const expectedCodes = (dbQuizzes[i]?.attrs?.questions || []).map(q => q.code)
    const expectedCount = expectedCodes.length || (await quiz.getAttribute('data-question-codes') || '').split(',').filter(Boolean).length
    const label = dbQuizzes[i]?.attrs?.title || `quiz ${i + 1}`
    await quiz.scrollIntoViewIfNeeded(); await page.waitForTimeout(800)
    const start = quiz.getByRole('button', { name: /start|resume|retry/i }).first()
    if (!await start.count()) { bug(`[${sid}] ${label} has no Start/Resume button`); continue }
    await start.click()
    await page.waitForTimeout(1600)
    const txt = (await quiz.innerText()).replace(/\s+/g, ' ')
    info(`[${sid}] ${label} after start: ${txt.slice(0, 130)}`)
    if (/undefined|NaN/.test(txt)) bug(`[${sid}] ${label} shows undefined/NaN after start: ${txt.slice(0, 160)}`)
    // question navigator buttons carry aria-label "Question k" (i18n igclass.quiz.questionNumber)
    const nav = await quiz.locator('button[aria-label]').evaluateAll(els =>
      els.map(e => (e.getAttribute('aria-label') || '').trim()).filter(t => /question|题/i.test(t)))
    info(`[${sid}] ${label} navigator buttons ${nav.length} (expected ${expectedCount})`)
    if (expectedCount && nav.length !== expectedCount) bug(`[${sid}] ${label} renders ${nav.length} question buttons, expected ${expectedCount}`)
    if (i > 0) continue // full submit flow only on the first quiz (keeps the walk short)
    const q = quiz.locator('.igclass-question:visible').first()
    if (await q.count()) {
      const inputs = q.locator('input:not([type=hidden]):visible, textarea:visible')
      const ni = await inputs.count()
      if (ni) for (let k = 0; k < ni; k++) await inputs.nth(k).fill('1').catch(() => {})
      else {
        const btns = q.locator('button:visible').filter({ hasNotText: /report/i })
        if (await btns.count()) await btns.first().click().catch(() => {})
      }
      await page.waitForTimeout(500)
    }
    const submit = quiz.getByRole('button', { name: /^Submit$/i }).first()
    if (!await submit.count()) { note(`[${sid}] ${label} Submit button not found after answering first question`); continue }
    await submit.click(); await page.waitForTimeout(400)
    const confirm = page.getByRole('button', { name: /Submit quiz/i }).last()
    if (!await confirm.count()) { bug(`[${sid}] ${label} submit has no confirmation dialog`); continue }
    await confirm.click()
    // submitQuiz grades every entry with its own server call: 10 questions can take >2.5s
    let res = ''
    for (let k = 0; k < 40; k++) {
      await page.waitForTimeout(800)
      res = (await quiz.innerText()).replace(/\s+/g, ' ')
      if (/Quiz result|Try again/i.test(res)) break
    }
    info(`[${sid}] ${label} result: ${res.slice(0, 220)}`)
    if (!/Quiz result|Try again/i.test(res)) bug(`[${sid}] ${label} submission produced no result view: ${res.slice(0, 160)}`)
    if (/undefined|NaN/.test(res)) bug(`[${sid}] ${label} result shows undefined/NaN`)
    await quiz.screenshot({ path: `${OUT}/${sid}-quiz-result.png` }).catch(() => {})
  }
}

// ------------------------------------------------------------------ paged
async function auditPaged(page, ctx, sid) {
  await setMode(ctx, 'paged')
  await page.goto(`${BASE}/doc/${DOC}/${sid}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForTimeout(1800)
  const p1 = await page.evaluate(() => (document.body.innerText.match(/Page \d+ \/ \d+/) || [''])[0])
  info(`[${sid}] paged counter: "${p1}"`)
  if (!p1) { bug(`[${sid}] paged mode page counter ("Page x / y") missing`); return }
  const nextBtn = page.getByRole('button', { name: /next page/i }).first()
  if (!await nextBtn.count()) { bug(`[${sid}] paged mode "Next page" button missing`); return }
  await nextBtn.click(); await page.waitForTimeout(1000)
  const p2 = await page.evaluate(() => (document.body.innerText.match(/Page \d+ \/ \d+/) || [''])[0])
  info(`[${sid}] paged next: ${p1} -> ${p2}`)
  if (p1 === p2) bug(`[${sid}] paged mode Next page did not advance (${p1})`)
  const prev = page.getByRole('button', { name: /previous page/i }).first()
  if (await prev.count()) {
    await prev.click(); await page.waitForTimeout(800)
    const p3 = await page.evaluate(() => (document.body.innerText.match(/Page \d+ \/ \d+/) || [''])[0])
    if (p3 !== p1) bug(`[${sid}] paged mode Previous page did not return to ${p1} (got ${p3})`)
  }
  await page.mouse.move(5, 5)
  const scrollBtn = page.getByText('Scroll view', { exact: true }).first()
  if (!await scrollBtn.count()) { bug(`[${sid}] paged mode has no "Scroll view" toggle`); return }
  if (await scrollBtn.isDisabled()) {
    note(`[${sid}] Scroll view locked for this account. Verify scroll separately with an eligible account.`)
    return
  }
  await scrollBtn.click(); await page.waitForTimeout(1200)
  const stillPaged = await page.evaluate(() => /Page \d+ \/ \d+/.test(document.body.innerText))
  if (stillPaged) bug(`[${sid}] "Scroll view" toggle did not leave paged mode`)
  await setMode(ctx, 'scroll')
}

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 940 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push('PAGEERR ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text().slice(0, 240)) })
  page.on('response', r => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url().split('?')[0]) })

  try {
    await login(page)
  } catch (e) {
    bug(`login failed for ${USER}: ${e.message}`)
    console.log('\nFINDINGS:\n' + findings.join('\n'))
    await browser.close()
    process.exit(1)
  }

  for (const sid of SECTIONS) {
    info(`\n========== section ${sid} ==========`)
    errors.length = 0
    try {
      await setMode(ctx, 'scroll')
      await page.goto(`${BASE}/doc/${DOC}/${sid}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
      await page.waitForTimeout(2200)
      await page.mouse.move(5, 5)
      await scrollThrough(page)
      await page.mouse.move(5, 5)

      const section = await fetchSection(page, sid)
      await auditStructure(page, sid, section)
      if (!flag('skip-responsive')) await auditResponsive(page, sid)
      if (!flag('skip-video')) await auditVideos(page, sid)
      else await auditVideosPostersOnly(page, sid)
      if (!flag('skip-questions')) await auditQuestionSubmit(page, sid)
      if (!flag('skip-quiz')) await auditQuiz(page, sid, section)
      if (!flag('skip-paged')) await auditPaged(page, ctx, sid)
    } catch (e) {
      bug(`[${sid}] walkthrough aborted: ${e.message.split('\n')[0]}`)
    }
    const realErrors = errors.filter(e => !/Allow attribute will take precedence|allow-same-origin for its sandbox|Hydration completed but contains mismatches/.test(e))
    info(`[${sid}] errors ${JSON.stringify(errors.slice(0, 8))}`)
    if (realErrors.length) bug(`[${sid}] console/http errors: ${JSON.stringify(realErrors.slice(0, 5))}`)
  }

  fs.writeFileSync(`${OUT}/findings.txt`, findings.join('\n') + '\n')
  await browser.close()
  console.log('\nFINDINGS:\n' + (findings.join('\n') || '(none)'))
  const bugs = findings.filter(f => f.startsWith('BUG '))
  console.log(`\n${bugs.length} bug(s), ${findings.length - bugs.length} note(s)`)
  process.exit(bugs.length ? 1 : 0)
})()

// Poster-only pass (when --skip-video is used: still verify poster metadata).
async function auditVideosPostersOnly(page, sid) {
  const videos = page.locator('.doc-video-hyperframes')
  const n = await videos.count()
  for (let i = 0; i < n; i++) {
    const v = videos.nth(i)
    await v.scrollIntoViewIfNeeded(); await page.waitForTimeout(900)
    const srcAttr = await v.locator('iframe').getAttribute('src')
    const file = (srcAttr || '').split('/').pop()
    let frame = page.frames().find(f => f.url().includes(file))
    for (let k = 0; k < 10 && !frame; k++) { await page.waitForTimeout(350); frame = page.frames().find(f => f.url().includes(file)) }
    if (!frame) { bug(`[${sid}] video ${i} iframe not loaded: ${srcAttr}`); continue }
    const poster = await frame.evaluate(() => ({
      title: document.querySelector('.hf-poster-title')?.textContent.trim(),
      kicker: document.querySelector('.hf-poster-kicker')?.textContent.trim(),
      sub: document.querySelector('.hf-poster-sub')?.textContent.trim(),
    }))
    info(`[${sid}] video ${i} ${file} poster ${JSON.stringify(poster)}`)
    for (const [k, val] of Object.entries(poster)) {
      if (!val || /\bundefined\b|\bnull\b/i.test(val)) bug(`[${sid}] video ${file} poster ${k} bad: "${val}"`)
    }
  }
}
