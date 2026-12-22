const fs = require('fs')
const crypto = require('crypto')
const BASE = 'https://study.oldmoon.cn'
const cookie = fs.readFileSync('/tmp/remote-ref-cookie.txt', 'utf8').match(/session\t([^\t\n]+)/)?.[1]
const headers = { Cookie: 'session=' + cookie }

function hash(c) {
  return crypto.createHash('sha256').update(JSON.stringify(c ?? null)).digest('hex').slice(0, 12)
}
async function get(path) {
  const res = await fetch(BASE + path, { headers })
  if (!res.ok) throw new Error(path + ' -> ' + res.status + ' ' + (await res.text()).slice(0, 120))
  return res.json()
}
async function sectionsOf(docId) {
  const res = await get(`/api/dashboard/data/docSections?docId=${docId}&pageSize=500`)
  return res.items
}

;(async () => {
  const docs = { 59: null, 60: null, 61: null, 71: null, 72: null, 73: null, 74: null }
  for (const id of Object.keys(docs)) {
    docs[id] = await sectionsOf(Number(id))
    console.log('fetched doc', id, 'sections', docs[id].length)
  }
  // Save compact snapshot for inspection
  const compact = {}
  for (const [id, items] of Object.entries(docs)) {
    compact[id] = items.map(s => ({ id: s.id, parentId: s.parentId, title: s.title, sortOrder: s.sortOrder, refSectionId: s.refSectionId, len: s.content ? JSON.stringify(s.content).length : 0, hash: hash(s.content) }))
  }
  fs.writeFileSync('tmp/remote-compact.json', JSON.stringify(compact, null, 2))

  // Build source index by title and hash (docs 59-61)
  const sourceByTitle = new Map()
  const sourceByHash = new Map()
  for (const docId of [59, 60, 61]) {
    for (const s of docs[docId]) {
      if (!sourceByHash.has(hash(s.content))) sourceByHash.set(hash(s.content), [])
      sourceByHash.get(hash(s.content)).push({ id: s.id, docId, title: s.title, parentId: s.parentId })
      const key = `${docId}|${s.parentId ?? 'root'}|${s.title}`
      sourceByTitle.set(key, s)
      // also global title list
    }
  }

  for (const targetDoc of [71, 72, 73, 74]) {
    const items = docs[targetDoc]
    console.log(`\n=== TARGET DOC ${targetDoc} (${items.length}) ===`)
    let exactHashMatches = 0, noMatch = 0
    for (const s of items) {
      const h = hash(s.content)
      const matches = sourceByHash.get(h) || []
      const byTitle = matches.filter(m => m.title === s.title)
      if (matches.length) exactHashMatches++
      else noMatch++
      const tag = matches.length
        ? 'HASH->' + matches.slice(0, 3).map(m => `${m.docId}/${m.id}`).join(',') + (byTitle.length ? ' (sameTitle)' : ' (DIFF TITLE)')
        : 'NO-HASH-MATCH'
      if (noMatch <= 100) console.log(`${s.id} p=${s.parentId} "${s.title}" ref=${s.refSectionId || '-'} len=${s.content ? JSON.stringify(s.content).length : 0} ${tag}`)
    }
    console.log(`hash-matches=${exactHashMatches}, no-match=${noMatch}`)
  }
})().catch(e => { console.error(e); process.exit(1) })
