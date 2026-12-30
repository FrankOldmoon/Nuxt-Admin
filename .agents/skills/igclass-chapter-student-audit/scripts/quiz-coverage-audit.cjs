#!/usr/bin/env node
const { quizError } = require('../../igclass-course-production/scripts/quiz.cjs')
/**
 * igclass-chapter-student-audit / quiz-coverage-audit.cjs
 *
 * DB-level audit of a chapter against the `igcse-tutorial-writing` rules
 * (章节整体结构 + Learning goals/quizGoalMap + 唯一章末 Quiz 精选 10 题，其余候选单列).
 *
 * Usage (run from repo root; reads Postgres directly, no browser needed):
 *   node .agents/skills/igclass-chapter-student-audit/scripts/quiz-coverage-audit.cjs \
 *     --doc 44 --sections 2358
 *
 * Options:
 *   --doc 44                 doc id (required unless --sections alone is fine; used to derive subject)
 *   --sections 2357,2358     section ids (required)
 *   --code C1.5              syllabus code override; default: extracted from section title
 *                            ("C1.5 · Ordering" -> matches C1.5 and E1.5 tags in the bank)
 *   --subject 81             igclass_subjects.id override (default: from doc_docs.slug -> igclass_subjects.slug)
 *   --skips <file.json>      audit record of skipped tag-noise questions;
 *                            default: references/quiz-coverage-skips.json next to this script
 *   --out tmp/quiz-coverage  report output directory
 *   --strict                 treat unreviewed missing questions (NEEDS-REVIEW) as BUG
 *   --db postgres://postgres:postgres@localhost:5432/nuxt_igclass
 *
 * What it checks:
 *   - H2 order: 📜 Syllabus requirements -> 📖 Key terms -> optional legacy Video overview ->
 *     3–6 knowledge H2 -> 📝 Summary and exam practice (last H2)
 *   - no consecutive headings (play mode empty pages)
 *   - decks: narrated slides -> worked examples -> widgets -> questions -> SVG guide
 *   - legacy chapters: video first, interactive widgets, worked examples and practice
 *   - summary H2: mindmap + explore interactive + summary block, no igcseQuestion
 *   - one ten-item final quiz after Summary with H3 and title both equal to Quiz
 *   - all codes unique; base code + sub-question label exist in igclass_items
 *   - meta.learningGoals (>=3) and meta.quizGoalMap covers exactly all question codes
 *   - bank coverage: tagged leaf questions (syllabusCodes includes this code) =
 *     used in chapter (direct + quiz) + documented skips; anything else is NEEDS-REVIEW
 *
 * Exit code 1 when at least one BUG finding is recorded.
 */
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
const SECTIONS = arg('sections', '').split(',').map(s => s.trim()).filter(Boolean)
const CODE_OVERRIDE = arg('code', '')
const SUBJECT_ARG = arg('subject', '')
const SKIPS_FILE = arg('skips', path.join(__dirname, '..', 'references', 'quiz-coverage-skips.json'))
const OUT = path.resolve(arg('out', 'tmp/quiz-coverage'))
const STRICT = flag('strict')
const DB = arg('db', process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nuxt_igclass')
const REPO_ROOT = path.resolve(__dirname, '../../../..')

if (!SECTIONS.length) {
  console.error('missing --sections (e.g. --doc 44 --sections 2358)')
  process.exit(2)
}
fs.mkdirSync(OUT, { recursive: true })

const { Client } = require('pg')

const findings = []
function bug(msg) { console.log('BUG ' + msg); findings.push('BUG ' + msg) }
function note(msg) { console.log('NOTE ' + msg); findings.push('NOTE ' + msg) }
function info(msg) { console.log(msg) }

function nodeText(n) {
  return (n.content || []).map(c => c.text || '').join('')
}
function headingText(n) {
  return nodeText(n).trim()
}
function short(s, n = 150) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, n)
}

function sectionCodes(title, override) {
  if (override) return Array.from(new Set([override, override.startsWith('C') ? 'E' + override.slice(1) : 'C' + override.slice(1)]))
  const m = String(title || '').match(/^\s*([CE]\d+\.\d+)/)
  if (!m) return []
  const code = m[1]
  const alt = code.startsWith('C') ? 'E' + code.slice(1) : 'C' + code.slice(1)
  return [code, alt]
}

function isInteractive(n) {
  if (n.type === 'igclassWidget') return true
  if (n.type === 'htmlBlock') {
    const html = String(n.attrs?.html || '')
    return /data-gx-widget|gx-lab/.test(html)
  }
  return false
}
function isExplore(n) {
  if (n.type === 'igclassWidget') return n.attrs?.gp === 'explore'
  if (n.type === 'htmlBlock') return /data-gp=["']explore["']/.test(String(n.attrs?.html || ''))
  return false
}
function isWorked(n) {
  if (n.type === 'igclassSlide') return /^Worked example\s*·/i.test(n.attrs?.title || '')
  if (n.type === 'igclassWorkedExample') return true
  if (n.type === 'htmlBlock') return /class=["'][^"']*\bwe-q\b/.test(String(n.attrs?.html || ''))
  return false
}

function loadSkips() {
  try {
    const raw = JSON.parse(fs.readFileSync(SKIPS_FILE, 'utf8'))
    info(`skips file: ${path.relative(REPO_ROOT, SKIPS_FILE)} (${Object.keys(raw).length} section(s))`)
    return raw
  } catch {
    info(`skips file: none at ${SKIPS_FILE}`)
    return {}
  }
}

async function auditSection(client, sid, skipsAll, subjectIdOverride) {
  const sres = await client.query(
    'select id, doc_id, title, content, meta, updated_at from doc_sections where id = $1', [sid])
  if (!sres.rows.length) { bug(`[${sid}] section not found`); return }
  const row = sres.rows[0]
  const title = row.title
  const content = row.content?.content || []
  const meta = row.meta || {}
  const codes = CODE_OVERRIDE || !meta.lesson?.syllabusCodes?.length ? sectionCodes(title, CODE_OVERRIDE) : meta.lesson.syllabusCodes
  info(`\n========== [${sid}] ${title} | doc=${row.doc_id} | updated_at=${row.updated_at?.toISOString?.() || row.updated_at} ==========`)
  info(`syllabus code(s) matched against bank: ${codes.join(', ') || '(none extracted from title)'}`)

  // ---- subject id (doc slug -> igclass_subjects.slug)
  let subjectId = subjectIdOverride ? Number(subjectIdOverride) : null
  if (!subjectId) {
    const dres = await client.query('select slug, title from doc_docs where id = $1', [row.doc_id])
    const slug = dres.rows[0]?.slug
    if (slug) {
      const sub = await client.query('select id, slug from igclass_subjects where slug = $1', [slug])
      if (sub.rows.length) subjectId = sub.rows[0].id
    }
  }
  info(`subject id: ${subjectId ?? '(not resolved)'}`)

  // ---- expand blocks in document order
  const blockIds = Array.from(new Set(content.filter(n => n.type === 'igcseBlock').map(n => n.attrs?.id).filter(Boolean)))
  const blockNodes = new Map()
  if (blockIds.length) {
    const bres = await client.query('select id, content, deleted_at from doc_blocks where id = any($1::int[])', [blockIds])
    for (const b of bres.rows) {
      if (b.deleted_at) { bug(`[${sid}] references soft-deleted block ${b.id}`); continue }
      blockNodes.set(b.id, b.content?.content || [])
    }
    for (const id of blockIds) {
      if (!blockNodes.has(id)) bug(`[${sid}] references missing block ${id}`)
    }
  }
  const flat = []
  for (const n of content) {
    if (n.type === 'igcseBlock') {
      const nodes = blockNodes.get(n.attrs?.id) || []
      for (const x of nodes) flat.push({ node: x, block: n.attrs?.id })
    } else if (n.type === 'igcseQuiz') flat.push({ node: n, block: null, top: true })
    else flat.push({ node: n, block: null })
  }
  info(`top-level nodes ${content.length} (${blockIds.length} blocks) -> flat ${flat.length}`)

  // ---- heading structure
  const h2s = flat.map((f, i) => ({ ...f, i })).filter(f => f.node.type === 'heading' && f.node.attrs?.level === 2)
  info(`H2 sequence: ${h2s.map(h => headingText(h.node)).join(' | ')}`)
  const h2Texts = h2s.map(h => headingText(h.node))
  const deck = flat.some(f => f.node.type === 'igclassSlide')
  const EXPECT = ['📜 Syllabus requirements', '📖 Key terms']
  if (!deck) EXPECT.push('🎬 Video overview')
  else {
    if (blockIds.length !== content.length) bug(`[${sid}] expected unique block references`)
    for (const [id,nodes] of blockNodes) {
      if (nodes[0]?.type !== 'heading' || !nodes[1] || nodes.slice(1).some(n => n.type === 'heading'))
        bug(`[${sid}] block ${id} needs one heading and a body`)
      const slide = nodes[1]
      if (slide?.type !== 'igclassSlide') continue
      if (slide.attrs?.figure === 'poster') bug(`[${sid}] use an SVG image for poster ${id}`)
      const steps = slide.attrs?.steps
      if (!Array.isArray(steps) || !steps.length || steps.some(step => !step?.speech?.trim()))
        bug(`[${sid}] missing narration in slide ${id}`)
    }
  }
  EXPECT.forEach((t, idx) => {
    if (h2Texts[idx] !== t) bug(`[${sid}] H2 #${idx + 1} should be "${t}", got "${h2Texts[idx] ?? '(none)'}"`)
  })
  if (!h2Texts.length || h2Texts[h2Texts.length - 1] !== '📝 Summary and exam practice') {
    bug(`[${sid}] last H2 should be "📝 Summary and exam practice", got "${h2Texts[h2Texts.length - 1] ?? '(none)'}"`)
  }
  if (h2Texts.some(t => /Learning objectives/i.test(t))) bug(`[${sid}] Learning objectives H2 must not exist (goals live in meta.learningGoals)`)
  if (flat.some(f => f.node.type === 'htmlBlock' && /data-gp=["']goal["']/.test(String(f.node.attrs?.html || '')))) {
    bug(`[${sid}] data-gp="goal" htmlBlock must not exist`)
  }

  // consecutive headings (empty page in play mode)
  for (let i = 1; i < flat.length; i++) {
    if (flat[i - 1].node.type === 'heading' && flat[i].node.type === 'heading') {
      bug(`[${sid}] consecutive headings: "${short(headingText(flat[i - 1].node), 60)}" -> "${short(headingText(flat[i].node), 60)}"`)
    }
  }

  // extract sections between H2s
  const h2Index = h2s.map(h => h.i)
  const knowledge = []
  const summaryIdx = h2Texts.indexOf('📝 Summary and exam practice')
  for (let k = EXPECT.length; k < h2s.length; k++) {
    const start = h2Index[k]
    const end = k + 1 < h2s.length ? h2Index[k + 1] : flat.length
    const text = h2Texts[k]
    if (text === '📝 Summary and exam practice') continue
    knowledge.push({ title: text, start, end, nodes: flat.slice(start + 1, end) })
  }
  info(`knowledge H2 count: ${knowledge.length} (expected 3–6)`)
  if (knowledge.length < 3 || knowledge.length > 6) bug(`[${sid}] knowledge H2 count ${knowledge.length} outside 3–6`)

  // ---- direct questions & quizzes
  const direct = []
  const quizNodes = []
  const widgetIds = []
  flat.forEach((f, i) => {
    const n = f.node
    if (n.type === 'igcseQuestion') direct.push({ code: n.attrs?.code, i, block: f.block, afterSummary: summaryIdx >= 0 && i > h2Index[summaryIdx] })
    if (n.type === 'igcseQuiz') quizNodes.push({ node: n, i })
    if (n.type === 'igclassWidget') widgetIds.push(n.attrs?.widgetId || '(missing widgetId)')
    if (n.type === 'htmlBlock') {
      const m = String(n.attrs?.html || '').match(/data-gx-widget=["']([^"']+)["']/g) || []
      m.forEach(x => widgetIds.push(x.replace(/.*=["']([^"']+)["']/, '$1')))
    }
  })
  const dupWidgets = widgetIds.filter((w, idx) => widgetIds.indexOf(w) !== idx)
  if (dupWidgets.length) bug(`[${sid}] duplicate widgetId(s): ${Array.from(new Set(dupWidgets)).join(', ')}`)

  // ---- each knowledge H2
  for (const kh of knowledge) {
    const first = kh.nodes[0]?.node
    if (deck) {
      const body = kh.nodes.map(f => f.node).filter(n => n.type !== 'heading')
      const order = body.map(n => isWorked(n) ? 1 : isInteractive(n) ? 2 : n.type === 'igcseQuestion' ? 3 : n.type === 'image' ? 4 : 0)
      if (first?.type !== 'igclassSlide' || isWorked(first) || order.some((rank,i) => i && rank < order[i-1]))
        bug(`[${sid}] ${kh.title} expected introduction → example → activity → practice → poster`)
      const posters = body.filter(n => n.type === 'image')
      if (posters.length !== 1 || !/^\/igclass-assets\/tutorial\/.+\.svg$/.test(posters[0].attrs?.src)
          || !posters[0].attrs?.alt?.trim() || !posters[0].attrs?.title?.trim())
        bug(`[${sid}] ${kh.title} needs a labelled SVG guide`)
    } else if (!first || first.type !== 'video') {
      bug(`[${sid}] H2 "${short(kh.title, 40)}" must start with video node (no H3 wrapper); got ${first?.type || '(nothing)'}`)
    } else {
      const src = first.attrs?.src || ''
      if (!src.startsWith('/videos/')) note(`[${sid}] H2 "${short(kh.title, 40)}" video src not under /videos/: ${src}`)
      else if (!fs.existsSync(path.join(REPO_ROOT, 'public', src.replace(/^\//, '')))) {
        bug(`[${sid}] H2 "${short(kh.title, 40)}" video file missing: public${src}`)
      }
    }
    const inter = kh.nodes.filter(f => isInteractive(f.node)).length
    const worked = kh.nodes.filter(f => isWorked(f.node)).length
    const qs = kh.nodes.filter(f => f.node.type === 'igcseQuestion')
    info(`  - "${short(kh.title, 48)}": video=${first?.type === 'video' ? 1 : 0} interactive=${inter} worked=${worked} questions=${qs.length}`)
    if (!inter) bug(`[${sid}] H2 "${short(kh.title, 40)}" has no interactive widget (igclassWidget or htmlBlock data-gx-widget/gx-lab)`)
    if (!worked) bug(`[${sid}] H2 "${short(kh.title, 40)}" has no worked example (Worked example slide or legacy example)`)
    if (!qs.length) bug(`[${sid}] H2 "${short(kh.title, 40)}" has no direct past-paper question`)
    else if (qs.length === 1) note(`[${sid}] H2 "${short(kh.title, 40)}" has only 1 direct question (2–4 recommended; confirm bank really has no more relevant questions)`)
    else if (qs.length > 4) note(`[${sid}] H2 "${short(kh.title, 40)}" has ${qs.length} direct questions (>4 recommended)`)
    // every igcseQuestion preceded by its own H3
    kh.nodes.forEach((f, idx) => {
      if (f.node.type !== 'igcseQuestion') return
      const prev = kh.nodes[idx - 1]?.node
      // previous flat node may be the H2 itself when idx===0 (already reported as missing video)
      if (kh.start >= 0 && idx === 0) {
        const before = flat[kh.start]
        if (!before || before.type !== 'heading') bug(`[${sid}] question ${f.node.attrs?.code} has no heading before it`)
        return
      }
      if (!prev || prev.type !== 'heading') bug(`[${sid}] question ${f.node.attrs?.code} is not preceded by its own H3 heading`)
    })
  }

  // ---- summary section
  if (summaryIdx >= 0) {
    const sumNodes = flat.slice(h2Index[summaryIdx] + 1)
    const hasMindmap = sumNodes.some(f => f.node.type === 'vue' && f.node.attrs?.type === 'mindmap')
    const hasExplore = sumNodes.some(f => isExplore(f.node))
    const hasSummary = sumNodes.some(f => f.node.type === 'igclassSummary' || f.node.type === 'htmlBlock')
    const strayQ = sumNodes.filter(f => f.node.type === 'igcseQuestion')
    info(`  summary: mindmap=${hasMindmap} explore=${hasExplore} summaryBlock=${hasSummary} strayQuestions=${strayQ.length}`)
    if (!hasMindmap) bug(`[${sid}] summary H2 missing mindmap (vue attrs.type="mindmap")`)
    if (!hasExplore) bug(`[${sid}] summary H2 missing explore interactive (igclassWidget gp="explore" or data-gp="explore")`)
    if (!hasSummary) bug(`[${sid}] summary H2 missing summary block (igclassSummary / htmlBlock)`)
    if (strayQ.length) bug(`[${sid}] ${strayQ.length} igcseQuestion left after summary H2 (should be inside the end quiz group): ${strayQ.map(f => f.node.attrs?.code).join(', ')}`)
  } else if (h2s.length) {
    // already reported missing summary H2
  }

  // ---- end quiz group
  const summaryPos = summaryIdx >= 0 ? h2Index[summaryIdx] : Infinity
  const quizEntries = [] // { title, codes, i }
  if (!quizNodes.length) {
    bug(`[${sid}] no igcseQuiz node found at end of chapter`)
  } else {
    if (quizNodes.length !== 1 || quizNodes[0].i !== flat.length - 1) bug(`[${sid}] expected one final quiz`)
    quizNodes.forEach((qz, qi) => {
      const attrs = qz.node.attrs || {}
      const qtitle = String(attrs.title || '')
      const qs = attrs.questions || []
      const qcodes = qs.map(q => q.code)
      if (quizError(qcodes)) bug(`[${sid}] ${quizError(qcodes)}`)
      quizEntries.push({ title: qtitle, codes: qcodes, i: qz.i })
      if (qz.i < summaryPos) bug(`[${sid}] quiz "${qtitle}" appears before summary H2`)
      const prev = flat[qz.i - 1]?.node
      if (!prev || prev.type !== 'heading') bug(`[${sid}] quiz "${qtitle}" has no standalone heading right before it`)
      else if (headingText(prev) !== qtitle) bug(`[${sid}] quiz heading "${short(headingText(prev), 40)}" != attrs.title "${qtitle}"`)
      if (qtitle !== 'Quiz' || prev?.attrs?.level !== 3 || !qs.length || /part \d+ of \d+/i.test(attrs.note || '')) bug(`[${sid}] expected nonempty Quiz with matching H3 and no group numbering`)
      if (qs.some(q => !q.code)) bug(`[${sid}] quiz "${qtitle}" has questions without code`)
      if (qs.some(q => q.note && /[\u2070-\u209f²³√]/.test(String(q.note)))) {
        note(`[${sid}] quiz "${qtitle}" note contains Unicode superscript/√ — writing rule wants $...$ LaTeX`)
      }
    })
  }

  // ---- code-level checks
  const allCodes = [...direct.map(d => d.code), ...quizEntries.flatMap(q => q.codes)].filter(Boolean)
  const dupCodes = allCodes.filter((c, idx) => allCodes.indexOf(c) !== idx)
  if (dupCodes.length) bug(`[${sid}] duplicate question codes inside section: ${Array.from(new Set(dupCodes)).join(', ')}`)

  const baseCodes = Array.from(new Set(allCodes.map(c => c.split('@')[0])))
  const itemRows = baseCodes.length
    ? (await client.query(
      'select id, code, title, type, payload, parent_id, part_label from igclass_items where subject_id = $1 and category = $2 and code = any($3::text[])',
      [subjectId || 81, 'question', baseCodes])).rows
    : []
  const byCode = new Map(itemRows.map(r => [r.code, r]))
  const fullRows = allCodes.length
    ? (await client.query(
      'select code from igclass_items where subject_id = $1 and category = $2 and code = any($3::text[])',
      [subjectId || 81, 'question', allCodes])).rows
    : []
  const fullSet = new Set(fullRows.map(r => r.code))
  for (const code of allCodes) {
    const base = code.split('@')[0]
    const baseRow = byCode.get(base)
    if (!baseRow) { bug(`[${sid}] question code base not found in bank: ${code}`); continue }
    if (code.includes('@')) {
      const label = code.slice(base.length + 1)
      const labels = (baseRow.payload?.options?.questions || []).map(q => q.label)
      const leafExists = fullSet.has(code)
      if (!leafExists && !labels.includes(label)) bug(`[${sid}] sub-question label missing: ${code} (parent labels: ${labels.join(' ')})`)
    }
  }

  // ---- learning goals & quizGoalMap
  const goals = Array.isArray(meta.learningGoals) ? meta.learningGoals : []
  info(`meta.learningGoals: ${goals.length} item(s)`)
  if (goals.length < 3) bug(`[${sid}] meta.learningGoals has ${goals.length} item(s); expected 3–6 quantifiable goals`)
  if (goals.length > 6) note(`[${sid}] meta.learningGoals has ${goals.length} item(s) (>6 — check each maps to a knowledge H2)`)
  const qmap = meta.quizGoalMap
  if (qmap && typeof qmap === 'object') {
    const keys = Object.keys(qmap)
    const mapSet = new Set(keys); const codeSet = new Set(allCodes)
    const missingKeys = allCodes.filter(c => !mapSet.has(c))
    const extraKeys = keys.filter(k => !codeSet.has(k))
    info(`meta.quizGoalMap: ${keys.length} key(s) for ${allCodes.length} code(s)`)
    if (missingKeys.length) bug(`[${sid}] quizGoalMap missing code(s): ${missingKeys.join(', ')}`)
    if (extraKeys.length) bug(`[${sid}] quizGoalMap has code(s) not in section: ${extraKeys.join(', ')}`)
    for (const [k, v] of Object.entries(qmap)) {
      if (!Array.isArray(v) || !v.length) { bug(`[${sid}] quizGoalMap["${k}"] must be a non-empty array of 1-based goal indexes`); continue }
      for (const g of v) {
        if (!Number.isInteger(g) || g < 1 || g > goals.length) bug(`[${sid}] quizGoalMap["${k}"] goal index ${g} out of range 1..${goals.length}`)
      }
    }
  } else {
    note(`[${sid}] meta.quizGoalMap not set (optional, but recommended when goals share a knowledge H2)`)
  }

  // ---- bank coverage audit
  const secSkips = skipsAll[sid] || {}
  const secSkipReasons = typeof secSkips === 'object' && !Array.isArray(secSkips) ? (secSkips.skips || secSkips) : {}
  if (codes.length && subjectId) {
    const bank = await client.query(
      "select code, title, payload from igclass_items where subject_id = $1 and category = 'question' and type <> 'composite'",
      [subjectId])
    const tagged = bank.rows.filter(r => (r.payload?.meta?.syllabusCodes || []).some(c => codes.includes(c)))
    const taggedSet = new Map(tagged.map(r => [r.code, r]))
    const directSet = new Set(direct.map(d => d.code))
    const quizSet = new Set(quizEntries.flatMap(q => q.codes))
    const usedAll = new Set([...directSet, ...quizSet])
    const extra = new Set((meta.lesson?.morePractice || []).map(q => q.code))
    const missing = tagged.filter(r => !usedAll.has(r.code) && !extra.has(r.code))
    const normalized = new Map()
    for (const r of bank.rows.filter(r=>usedAll.has(r.code))) {
      const key = String(r.title || '').toLowerCase().replace(/[$*_\s,]/g,'')
      if (key.length < 10) continue
      if (normalized.has(key)) note(`[${sid}] Compare stem and shared context: ${normalized.get(key)}, ${r.code}`)
      else normalized.set(key,r.code)
    }
    const skipped = []
    const needsReview = []
    for (const r of missing) {
      const reason = secSkipReasons[r.code]
      if (reason) skipped.push({ ...r, reason })
      else needsReview.push(r)
    }
    const staleSkips = Object.keys(secSkipReasons).filter(c => !missing.some(r => r.code === c))
    const untaggedUsed = Array.from(usedAll).filter(c => !taggedSet.has(c))
    info(`coverage: tagged=${tagged.length} direct=${direct.filter(d => taggedSet.has(d.code)).length} quiz=${Array.from(quizSet).filter(c => taggedSet.has(c)).length} extra=${tagged.filter(t=>extra.has(t.code)).length} skipped=${skipped.length} needsReview=${needsReview.length} (directTotal=${direct.length} quizTotal=${quizSet.size})`)
    for (const r of skipped) info(`  SKIP ${r.code} | ${JSON.stringify(r.payload?.meta?.syllabusCodes)} | ${short(r.title, 90)} | reason: ${r.reason}`)
    for (const r of needsReview) {
      const msg = `[${sid}] tagged but not in chapter and not recorded as skip: ${r.code} | ${JSON.stringify(r.payload?.meta?.syllabusCodes)} | ${short(r.title, 110)}`
      if (STRICT) bug(`NEEDS-REVIEW ${msg}`); else note(`NEEDS-REVIEW ${msg}`)
    }
    if (staleSkips.length) note(`[${sid}] skips file entries no longer missing (now used): ${staleSkips.join(', ')}`)
    if (untaggedUsed.length) note(`[${sid}] used but not tagged with ${codes.join('/')} in bank: ${untaggedUsed.join(', ')}`)
    // Untagged and unreviewed candidates need classification, not automatic inclusion.
    for (const code of meta.lesson?.requiredCodes || []) {
      if (!usedAll.has(code)) bug(`[${sid}] confirmed required question missing: ${code}`)
    }
    for (const code of extra) if (usedAll.has(code)) bug(`[${sid}] repeated in core and extra: ${code}`)
  } else {
    note(`[${sid}] coverage audit skipped (no syllabus code from title, or subject id unresolved; pass --code / --subject)`)
  }

  // ---- report file
  fs.writeFileSync(`${OUT}/${sid}-quiz-audit.txt`, findings.join('\n') + '\n')
}

;(async () => {
  const client = new Client({ connectionString: DB })
  await client.connect()
  const skips = loadSkips()
  try {
    for (const sid of SECTIONS) {
      try {
        await auditSection(client, sid, skips, SUBJECT_ARG)
      } catch (e) {
        bug(`[${sid}] audit aborted: ${e.message}`)
      }
    }
  } finally {
    await client.end()
  }
  console.log('\nFINDINGS:\n' + (findings.join('\n') || '(none)'))
  const bugs = findings.filter(f => f.startsWith('BUG '))
  console.log(`\n${bugs.length} bug(s), ${findings.length - bugs.length} note(s)`)
  process.exit(bugs.length ? 1 : 0)
})()
