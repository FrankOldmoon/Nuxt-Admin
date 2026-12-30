// Real grading-API audit for deterministic sub-questions (positive prefill + negative answer).
// Usage: QA_SUBJECT=0478 QA_BASE=http://127.0.0.1:3000 node_modules/.bin/tsx .agents/skills/igclass-paper-conversion/scripts/grade_api_audit.ts [paperId]
// This only covers deterministic types. short-answer with aiRubric must be checked via POST /api/igclass/answer (not /grade).
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { paperToSeedItems } from '../../../../modules/igclass/server/utils/paperImport'
import { buildIgclassPrefillAnswer } from '../../../../modules/igclass/composables/useIgclassAnswerText'

const SUBJECT = process.env.QA_SUBJECT || '0478'
const BASE = process.env.QA_BASE || 'http://127.0.0.1:3000'
const DATA = 'modules/igclass/server/data/papers'
const OUT_DIR = `tmp/qa-${SUBJECT}`
mkdirSync(OUT_DIR, { recursive: true })
const cookieRaw = readFileSync(process.env.QA_COOKIE || `/tmp/qa${SUBJECT}-student.cookie`, 'utf8')
const token = cookieRaw.split('\n').find(l => l && l.includes('session'))!.trim().split('\t').pop()!
const only = process.argv[2]
const delay = Number(process.env.QA_DELAY ?? 240)
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

function wrongFor(type: string, prefill: any, payload: any): any {
  const opts = payload?.options ?? {}
  if (type === 'single_choice') {
    const n = (opts.options ?? []).length || 4
    const cur = Array.isArray(prefill) ? Number(prefill[0]) : Number(prefill)
    return [(cur + 1) % n]
  }
  if (type === 'multiple_choice') {
    const n = Array.isArray(opts) ? opts.length : (opts.choices ?? []).length
    const all = Array.from({ length: n }, (_, i) => i)
    const wrong = all.filter(i => !(prefill ?? []).includes(i))
    return wrong.length ? wrong : [(Number(prefill?.[0] ?? 0) + 1) % Math.max(n, 2)]
  }
  if (type === 'matching') {
    if (!Array.isArray(prefill) || !prefill.length) return []
    const out = prefill.map((p: any) => [...p])
    const cap = Number(opts.perPair) || 0
    const rightLen = Array.isArray(opts.right) ? opts.right.length : 0
    // When perPair caps the mark count below the number of pairs (e.g. 5 pairs / cap 4),
    // changing one pair still leaves cap correct pairs => legitimately full marks.
    const need = cap && prefill.length > cap ? prefill.length - cap + 1 : 1
    for (let k = 0; k < need && k < out.length; k++) {
      const p = out[k]
      if (!Array.isArray(p) || p.length < 2) continue
      const cur = Number(p[1])
      p[1] = rightLen > 1 ? (cur + 1) % rightLen : cur + 1
    }
    return out
  }
  if (Array.isArray(prefill)) return prefill.map(() => 'ZZWRONG')
  if (typeof prefill === 'string') return 'ZZWRONG'
  if (prefill && typeof prefill === 'object') {
    if ('points' in prefill) return { points: [[99, 99]] }
    if ('cells' in prefill) return { cells: [] }
    return {}
  }
  return 'ZZWRONG'
}

async function postGrade(itemId: number, label: string | undefined, answer: any) {
  const body: any = { itemId, answer }
  if (label) body.label = label
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(`${BASE}/api/igclass/grade`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `session=${token}` },
      body: JSON.stringify(body)
    })
    if (res.status === 429) { await sleep(2500); continue }
    const data = await res.json().catch(() => null)
    return { status: res.status, data }
  }
  return { status: 429, data: null }
}

async function main() {
  const re = new RegExp(`^${SUBJECT}_.*\\.json$`)
  const files = readdirSync(DATA).filter(f => re.test(f)).map(f => f.slice(0, -5)).filter(p => !only || p === only)
  const records: any[] = []
  for (const pid of files) {
    const paper = JSON.parse(readFileSync(`${DATA}/${pid}.json`, 'utf8'))
    const seeds: any[] = paperToSeedItems(paper, 0)
    const api = await (await fetch(`${BASE}/api/igclass/papers/${pid}`)).json()
    const items: any[] = api.items ?? []
    if (items.length !== seeds.length) { records.push({ pid, fatal: `item count ${items.length}!=${seeds.length}` }); continue }
    for (let qi = 0; qi < seeds.length; qi++) {
      const seed = seeds[qi]
      const item = items[qi]
      const subs = seed.type === 'composite' ? (seed.payload.options?.questions ?? []) : [seed]
      const apiSubs = item.type === 'composite' ? (item.payload?.options?.questions ?? []) : [item]
      if (subs.length !== apiSubs.length) { records.push({ pid, qi, fatal: 'sub count mismatch' }); continue }
      for (let pi = 0; pi < subs.length; pi++) {
        const sub = subs[pi]
        const apisub = apiSubs[pi]
        const p = sub.payload ?? {}
        const o = p.options ?? {}
        const isAi = sub.type === 'short-answer' && (o.aiRubric || o.selfAssess)
        if (isAi) continue
        const label = item.type === 'composite' ? String(apisub.label ?? sub.label ?? '') : undefined
        const itemId = item.type === 'composite' ? Number(item.id) : Number(apisub.id ?? item.id)
        let prefill: any
        try { prefill = buildIgclassPrefillAnswer(sub.type, p) } catch (e: any) { records.push({ pid, key: `${pid} Q${paper.questions[qi]?.number ?? qi + 1}${sub.label ?? ''}`, error: 'prefill ' + e.message }); continue }
        const key = `${pid} Q${paper.questions[qi]?.number ?? qi + 1}${sub.label ?? ''}`
        const pos = await postGrade(itemId, label, prefill)
        await sleep(delay)
        let neg: any = null
        if (pos.status === 200) {
          neg = await postGrade(itemId, label, wrongFor(sub.type, prefill, p))
          await sleep(delay)
        }
        const rec: any = {
          pid, key, type: sub.type, itemId, label, marks: sub.point ?? p.point,
          prefill: Array.isArray(prefill) ? prefill.map((v: any) => typeof v === 'string' ? v.slice(0, 40) : v) : prefill,
          posStatus: pos.status, posRate: pos.data?.rate, posCorrect: pos.data?.correct,
          hasScheme: pos.data?.scheme != null && Object.keys(pos.data?.scheme ?? {}).length > 0,
          negStatus: neg?.status, negRate: neg?.data?.rate, negCorrect: neg?.data?.correct,
          error: pos.status !== 200 ? JSON.stringify(pos.data).slice(0, 200) : undefined
        }
        if (pos.status !== 200 || pos.data?.rate !== 1 || pos.data?.correct !== true) rec.flag = 'positive-failed'
        else if (!rec.hasScheme) rec.flag = 'no-scheme'
        else if (neg && neg.status === 200 && !(neg.data?.rate < 1)) rec.flag = 'negative-not-penalized'
        records.push(rec)
        if (rec.flag) console.log('FLAG', key, rec.type, rec.flag, rec.posRate, rec.negRate, rec.error ?? '')
      }
    }
    console.log('done', pid, records.filter(r => r.pid === pid).length)
    writeFileSync(`${OUT_DIR}/grade-results.json`, JSON.stringify(records, null, 1))
  }
  const bad = records.filter(r => r.flag || r.fatal || r.error)
  console.log(`\nTOTAL records=${records.length} flagged=${bad.length}`)
  for (const b of bad.slice(0, 40)) console.log(' ', b.key ?? b.pid, b.flag ?? b.fatal ?? b.error, b.type ?? '', b.posStatus, b.posRate, b.negStatus, b.negRate)
}
main().catch(e => { console.error(e); process.exit(1) })
