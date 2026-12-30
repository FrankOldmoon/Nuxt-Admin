// Render-check every converted markscheme in tmp/0580-ms-katex/*.json with the same
// markdown-it + @mdit/plugin-katex config as the app (breaks:true, delimiters:'all', allowInlineWithSpace:true).
// Reports: katex-error / odd-dollar / raw-latex / plain-math / no-math-when-orig-had.
// Usage (repo root): node .agents/skills/igclass-paper-conversion/scripts/markscheme_katex_render_check.mjs [--out reports/0580-ms-katex-render.json]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const MarkdownIt = require('markdown-it')
const { katex } = require('@mdit/plugin-katex')

const args = process.argv.slice(2)
const argOf = (k, d = '') => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const OUT = argOf('--out', 'reports/0580-ms-katex-render.json')
const DIR = 'tmp/0580-ms-katex'

// Strip $...$ / $$...$$ spans while respecting escaped \$ (currency). Naive regexes
// pair the '$' of a '\$' with the next opening '$' and corrupt everything after it.
function stripMath(s) {
  let out = '', inMath = false, i = 0
  while (i < s.length) {
    const ch = s[i]
    if (ch === '\\' && i + 1 < s.length) {
      if (inMath) { i += 2; continue }
      out += ch + s[i + 1]; i += 2; continue
    }
    if (ch === '$') {
      if (s[i + 1] === '$') { inMath = !inMath; out += ' '; i += 2; continue }
      inMath = !inMath; out += ' '; i += 1; continue
    }
    if (!inMath) out += ch
    i += 1
  }
  return out
}

const md = new MarkdownIt({ html: true, linkify: true, breaks: true, typographer: false })
md.use(katex, { delimiters: 'all', allowInlineWithSpace: true })
const FLAG = /[−₂₁₀ⁿ²³≠≤≥×÷√πθ°⁰¹⁴⁵⁶⁷⁸⁹^⩽⩾]|(?<![$\w])\d+(?:\.\d+)?\s*\/\s*[-−]?\d+/

const issues = []
let n = 0
for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.json'))) {
  const c = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))
  const ms = c.conv
  if (!ms) continue
  n++
  const tag = `${c.pid} Q${c.q} ${c.label || ''}`.trim()
  const html = md.render(ms)
  const m = /katex-error[^>]*>([^<]*)/.exec(html)
  if (m) issues.push({ kind: 'katex-error', tag, key: f, detail: m[1].slice(0, 160) })
  const stripped = stripMath(ms)
  const raw = /\\[a-zA-Z]+/.exec(stripped)
  if (raw) issues.push({ kind: 'raw-latex', tag, key: f, detail: stripped.slice(Math.max(0, raw.index - 20), raw.index + 40).replace(/\n/g, ' ') })
  for (const line of ms.split('\n')) {
    if ((line.replace(/\\\$/g, '').match(/\$/g) || []).length % 2 === 1) { issues.push({ kind: 'odd-dollar', tag, key: f, detail: line.slice(0, 140) }); break }
  }
  const pm = FLAG.exec(stripped)
  if (pm) issues.push({ kind: 'plain-math', tag, key: f, detail: stripped.slice(Math.max(0, pm.index - 30), pm.index + 40).replace(/\n/g, ' ') })
  // sanity: math actually rendered?
  if (!/<span class="katex">/.test(html)) issues.push({ kind: 'no-rendered-math', tag, key: f, detail: ms.slice(0, 120).replace(/\n/g, ' ') })
}
const by = {}
for (const x of issues) by[x.kind] = (by[x.kind] || 0) + 1
console.log('checked', n, 'issues', issues.length, by)
const seen = {}
for (const x of issues) { seen[x.kind] = (seen[x.kind] || 0) + 1; if (seen[x.kind] <= 10) console.log(' ', x.kind, '|', x.tag, '|', x.detail) }
if (OUT) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ checked: n, summary: by, issues }, null, 1)); console.log('wrote', OUT) }
