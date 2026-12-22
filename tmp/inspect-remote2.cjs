const fs = require('fs')
const BASE = 'https://study.oldmoon.cn'
const cookie = fs.readFileSync('/tmp/remote-ref-cookie.txt', 'utf8').match(/session\t([^\t\n]+)/)?.[1]
async function get(path) {
  const res = await fetch(BASE + path, { headers: { Cookie: 'session=' + cookie } })
  if (!res.ok) throw new Error(path + ' ' + res.status)
  return res.json()
}
function textOf(node) {
  if (!node || typeof node !== 'object') return ''
  if (node.type === 'text') return node.text || ''
  return (node.content || []).map(textOf).join('')
}
;(async () => {
  const ids = [3879, 3883, 3888, 3900, 3904, 3939, 3952, 3961, 3346]
  for (const id of ids) {
    const { item } = await get(`/api/dashboard/data/docSections/${id}`)
    const nodes = item?.content?.content || []
    console.log(`\n=== ${id} "${item?.title}" nodes=${nodes.length} ref=${item?.refSectionId} ===`)
    for (let i = 0; i < Math.min(6, nodes.length); i++) {
      const t = textOf(nodes[i]).replace(/\s+/g, ' ').slice(0, 160)
      console.log(` [${i}] ${nodes[i].type}${t ? ' :: ' + t : ''}`)
    }
    console.log('  hasVideo:', JSON.stringify(item?.content || {}).includes('math-g1-5-numbers'))
  }
})().catch(e => { console.error(e); process.exit(1) })
