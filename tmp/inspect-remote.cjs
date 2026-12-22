const BASE = 'https://study.oldmoon.cn'
const cookie = require('fs').readFileSync('/tmp/remote-ref-cookie.txt', 'utf8').match(/session\t([^\t\n]+)/)?.[1]

async function get(path, auth) {
  const res = await fetch(BASE + path, { headers: auth && cookie ? { Cookie: 'session=' + cookie } : {} })
  const text = await res.text()
  try { return JSON.parse(text) } catch { return text }
}

function outlineText(tree, depth = 0, lines = []) {
  for (const n of tree || []) {
    lines.push('  '.repeat(depth) + `${n.id} ${n.title}${n.ref ? ' [REF ' + n.ref.docId + '/' + n.ref.sectionId + ']' : ''}`)
    if (n.children) outlineText(n.children, depth + 1, lines)
  }
  return lines
}

;(async () => {
  const groups = await get('/api/doc/groups')
  const math = groups.find(g => g.slug === 'math')
  console.log('MATH DOCS:', math.docs.map(d => `${d.id}:${d.title}(${d.sectionCount})`).join(' | '))

  const meta = await get('/api/dashboard/meta/docSections', true)
  console.log('META has refSectionId:', JSON.stringify(meta).includes('refSectionId'))
  if (typeof meta === 'object' && meta.fields) console.log('meta fields:', meta.fields.map(f => f.key).join(','))

  for (const id of [71, 72, 73, 74]) {
    const o = await get(`/api/doc/doc/${id}`)
    const lines = outlineText(o.sections)
    console.log(`\n=== DOC ${id} ${o.doc?.title} (${lines.length} nodes) ===`)
    console.log(lines.slice(0, 40).join('\n'))
    if (lines.length > 40) console.log('... +' + (lines.length - 40))
  }

  for (const id of [59, 60, 61]) {
    const o = await get(`/api/doc/doc/${id}`)
    const lines = outlineText(o.sections)
    console.log(`\n=== DOC ${id} ${o.doc?.title} (${lines.length}) ===`)
    console.log(lines.join('\n'))
  }

  const s = await get('/api/doc/doc/71/3879')
  console.log('\nremote 71/3879 section keys:', Object.keys(s.section || {}), 'ref:', JSON.stringify(s.section?.ref))
  const s2 = await get('/api/doc/doc/59/3346')
  console.log('remote 59/3346 keys:', Object.keys(s2.section || {}), 'ref:', JSON.stringify(s2.section?.ref), 'hasVideo:', JSON.stringify(s2.section?.content).includes('math-g1-5-numbers'), 'title:', s2.section?.title)
})().catch(e => { console.error(e); process.exit(1) })
