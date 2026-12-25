#!/usr/bin/env node
/** Full format audit of explanations across all IGCSE subjects. */
import pg from 'pg'

const args = process.argv.slice(2)
const idx = args.indexOf('--subject')
const SUBJECTS = idx >= 0
  ? String(args[idx + 1] || '').split(',').map(s => s.trim()).filter(Boolean)
  : null

const CONN = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nuxt_igclass'
const pool = new pg.Pool({ connectionString: CONN })
const { rows } = await pool.query(`
  SELECT i.id, i.code, i.type, i.payload->>'explanation' AS exp, s.slug
    FROM igclass_items i
    JOIN igclass_subjects s ON s.id = i.subject_id
   WHERE ($1::text[] IS NULL OR s.slug = ANY($1::text[]))
     AND s.slug LIKE 'igcse-%' AND i.category = 'question'
   ORDER BY s.slug, i.id
`, [SUBJECTS])

const buckets = {}
const samples = {}
function add(kind, row, detail) {
  buckets[kind] = (buckets[kind] || 0) + 1
  if (!samples[kind]) samples[kind] = []
  if (samples[kind].length < 5) samples[kind].push({ id: row.id, code: row.code, slug: row.slug, detail })
}

for (const row of rows) {
  const exp = row.exp || ''
  const subject = row.slug
  if (!exp.trim()) { add('empty', row); continue }
  if (exp.length < 80) add('short', row, exp.slice(0, 80))
  if (exp.length > 8000) add('very_long', row, exp.length)
  // Bracket math delimiters unsupported by dollar-only renderers (ignore LaTeX row breaks \\[2pt])
  const noRowBreak = exp.replace(/\\\\\[\d+(?:pt)?\]/g, '')
  if (/\\\[|\\\]|\\\(|\\\)/.test(noRowBreak)) {
    add('bracket_math', row, {
      display: (noRowBreak.match(/\\\[/g) || []).length,
      inline: (noRowBreak.match(/\\\(/g) || []).length
    })
  }
  const dollars = (exp.match(/(?<!\\)\$/g) || []).length
  if (dollars % 2 !== 0) add('odd_dollars', row, dollars)
  // Raw TeX outside any $...$ or \[...\] span (skip escaped currency \$)
  const stripped = exp
    .replace(/\\\[[\s\S]*?\\\]/g, '')
    .replace(/\\\([^]*?\\\)/g, '')
    .replace(/\$\$[\s\S]*?\$\$/g, '')
    .replace(/(?<!\\)\$((?:\\.|[^$\\])+?)(?<!\\)\$/g, '')
  if (/\\(?:dfrac|tfrac|frac|text|times|rightarrow|boxed|begin|left|right|mathrm|quad|leqslant)\b/.test(stripped)) {
    add('bare_tex', row, stripped.match(/\\(?:dfrac|tfrac|frac|text|times|rightarrow|boxed|begin|left|right|mathrm|quad|leqslant)\b[^\n]{0,50}/)?.[0])
  }
  // Markdown / LaTeX structure breaks (same-line empty blocks only)
  if (/\\\[[ \t]*\\\]|\$\$[ \t]*\$\$/.test(exp)) add('empty_math_block', row)
  if (/\\begin\{(?:equation|align|cases|matrix)\}/.test(exp) && !/\\end\{(?:equation|align|cases|matrix)\}/.test(exp)) add('unclosed_env', row)
  if (/[\uFFFD\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(exp)) add('control_char', row)
  const htmlTag = exp.match(/<\/?(?:[a-z][a-z0-9-]*)(?:\s[^<>]*?)?>/i)?.[0]
  if (htmlTag && !/^<\s*[=.<>]/i.test(htmlTag)) add('raw_html', row, htmlTag)
  if (/\b(?:M1|A1|B1|D1)\b.*\b(?:for|cao|dep|ft)\b/i.test(exp)) add('mark_scheme_code', row, exp.slice(0, 100))
  // Truncation: ends without sentence-closing punctuation (ignore short label-only lines)
  if (exp.length >= 80 && !/[.!?。！？✓”")$\]}*]$/.test(exp.trim())) add('suspicious_tail', row, exp.trim().slice(-80))
  // Unmatched bracket math delimiters
  if ((noRowBreak.match(/\\\[/g) || []).length !== (noRowBreak.match(/\\\]/g) || []).length) add('unmatched_display_bracket', row)
  if ((noRowBreak.match(/\\\(/g) || []).length !== (noRowBreak.match(/\\\)/g) || []).length) add('unmatched_inline_bracket', row)
}

console.log('TOTAL', rows.length)
const bySubject = {}
for (const r of rows) bySubject[r.slug] = (bySubject[r.slug] || 0) + 1
console.log('BY SUBJECT', bySubject)
console.log('=== BUCKETS ===')
for (const [k, v] of Object.entries(buckets).sort((a, b) => b[1] - a[1])) {
  console.log(k, v)
  console.log('  ', JSON.stringify(samples[k]))
}
