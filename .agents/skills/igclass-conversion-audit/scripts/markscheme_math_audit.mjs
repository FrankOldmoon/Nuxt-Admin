// markscheme 的 KaTeX 渲染体检：用与前端 useIgclassMarkdown 相同的 markdown-it + @mdit/plugin-katex 配置
// （breaks:true, delimiters:'all', allowInlineWithSpace:true）逐条渲染，检出：
//   markscheme-katex-error  渲染出 .katex-error（公式写错/转义错/裸 $ 把正文当公式）
//   markscheme-raw-latex    $...$ 之外出现 \frac 等裸 LaTeX 命令（页面会显示原始反斜杠）
//   markscheme-odd-dollar   某行/全文未转义 $ 数量为奇数（货币未写 \$ 或公式缺闭合）
//   markscheme-plain-math   数学表达式写成纯文本（未用 $...$ KaTeX）：−/₂/≠/≤/≥/×/÷/√/π/°、a/b 分数、^ 幂等
// 用法（仓库根）：node .agents/skills/igclass-conversion-audit/scripts/markscheme_math_audit.mjs [--subject 0580] [--out reports/0580-markscheme-math.json]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const MarkdownIt = require('markdown-it')
const { katex } = require('@mdit/plugin-katex')
const { Client } = require('pg')

const args = process.argv.slice(2)
const argOf = (k, d = '') => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const SUBJECT = argOf('--subject', '0580')
const OUT = argOf('--out', '')
function dbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  if (process.env.IGCLASS_LOCAL_DB) return process.env.IGCLASS_LOCAL_DB
  const envPath = path.join(process.cwd(), '.env')
  if (fs.existsSync(envPath)) for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = /^\s*DATABASE_URL\s*=\s*["']?([^"'\n]+)/.exec(line)
    if (m) return m[1].trim()
  }
  return 'postgres://postgres:postgres@localhost:5432/nuxt_igclass'
}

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

const db = new Client({ connectionString: dbUrl() })
const issues = []
async function main() {
  await db.connect()
  const { rows } = await db.query(
    `select i.code, i.payload->>'markscheme' as ms from igclass_items i join igclass_subjects s on s.id = i.subject_id
     where i.category='question' and s.slug=$1 and i.payload ? 'markscheme'`, [`igcse-${SUBJECT}`])
  let withMath = 0
  for (const r of rows) {
    const ms = r.ms || ''; if (!ms) continue
    const stripped = stripMath(ms).replace(/\\\([\s\S]*?\\\)/g, '').replace(/\\\[[\s\S]*?\\\]/g, '')
    const hasMath = /\$|\\\(|\\\[/.test(ms)
    if (hasMath) withMath++
    const html = md.render(ms)
    if (html.includes('katex-error')) {
      const m = /katex-error[^>]*>([^<]*)/.exec(html)
      issues.push({ kind: 'markscheme-katex-error', code: r.code, detail: (m ? m[1] : '').slice(0, 140) })
    }
    const raw = /\\[a-zA-Z]+/.exec(stripped)
    if (raw) issues.push({ kind: 'markscheme-raw-latex', code: r.code, detail: stripped.slice(Math.max(0, raw.index - 20), raw.index + 40).replace(/\n/g, ' ') })
    // odd unescaped $ count per line (currency must be \$)
    for (const line of ms.split('\n')) {
      const odd = (line.replace(/\\\$/g, '').match(/\$/g) || []).length % 2 === 1
      if (odd) { issues.push({ kind: 'markscheme-odd-dollar', code: r.code, detail: line.slice(0, 120) }); break }
    }
    // plain-text math outside $...$ (should be KaTeX)
    const plainHit = /[−₂₁₀ⁿ²³≠≤≥×÷√πθ°⁰¹⁴⁵⁶⁷⁸⁹]/.test(stripped) || /(?<![$\w])\d+(?:\.\d+)?\s*\/\s*[-−]?\d+/.test(stripped) || /\^/.test(stripped)
    if (plainHit) issues.push({ kind: 'markscheme-plain-math', code: r.code, detail: (stripped.match(/[^\n]{0,40}[−₂₁₀ⁿ²³≠≤≥×÷√πθ°⁰¹⁴⁵⁶⁷⁸⁹^][^\n]{0,40}/) || [''])[0] })
  }
  const by = {}; for (const x of issues) by[x.kind] = (by[x.kind] || 0) + 1
  console.log('markscheme rows', rows.length, 'withMath', withMath, 'issues', issues.length, by)
  console.log('samples', issues.slice(0, 8))
  if (OUT) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ subject: SUBJECT, rows: rows.length, withMath, summary: by, issues }, null, 1)); console.log('wrote', OUT) }
  await db.end()
}
main().catch(e => { console.error(e); process.exit(1) })
