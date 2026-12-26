#!/usr/bin/env node
/** Render every explanation through the igclass Markdown/KaTeX pipeline and flag broken maths. */
import pg from 'pg'
import MarkdownIt from 'markdown-it'
import { katex } from '@mdit/plugin-katex'

const args = process.argv.slice(2)
const idx = args.indexOf('--subject')
const SUBJECTS = idx >= 0
  ? String(args[idx + 1] || '').split(',').map(s => s.trim()).filter(Boolean)
  : ['igcse-0580', 'igcse-0606', 'igcse-0625']

const md = new MarkdownIt({ html: true, linkify: true, breaks: true, typographer: false })
md.use(katex, { delimiters: 'all', allowInlineWithSpace: true })
// Silence expected KaTeX strict-mode warnings during bulk audit.
const origError = console.error
console.error = () => {}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nuxt_igclass' })
const { rows } = await pool.query(`
  SELECT i.id, i.code, i.payload->>'explanation' AS exp, s.slug
    FROM igclass_items i
    JOIN igclass_subjects s ON s.id = i.subject_id
   WHERE s.slug = ANY($1::text[]) AND i.category = 'question'
   ORDER BY i.id
`, [SUBJECTS])

const issues = { katexError: [], leakedDelim: [], leakedTex: [], empty: [] }
for (const r of rows) {
  const exp = r.exp || ''
  if (!exp.trim()) { issues.empty.push(r.id); continue }
  // Mirror renderIgclassMarkdown's inline-TeX vertical-bar protection.
  const blocks = exp.replace(/(?<!\$)(?<!\\)\$([^$\n]+)\$(?!\$)/g, span => span.replace(/(?<!\\)\|/g, '\\vert '))
  const html = md.render(blocks)
  // KaTeX embeds the original TeX inside <annotation> for MathML; strip it before checking leaks.
  const visible = html.replace(/<annotation[^>]*>[\s\S]*?<\/annotation>/g, '')
  if (html.includes('katex-error')) {
    const i = html.indexOf('katex-error')
    issues.katexError.push({ id: r.id, code: r.code, slug: r.slug, hint: html.slice(i, i + 180) })
  }
  if (/\\[\[\]]|\\\(\\\)|\$\$/.test(visible)) issues.leakedDelim.push({ id: r.id, code: r.code, slug: r.slug })
  if (/\\(?:dfrac|tfrac|frac|text|times|rightarrow|boxed|begin|end)\b/.test(visible)) issues.leakedTex.push({ id: r.id, code: r.code, slug: r.slug })
}
console.error = origError
console.log('RENDERED', rows.length)
for (const [k, v] of Object.entries(issues)) {
  console.log(k, v.length, JSON.stringify(v.slice(0, 10)))
}
await pool.end()
