/**
 * Render raw LaTeX delimiters (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`)
 * inside `htmlBlock` bodies to KaTeX HTML.
 *
 * Rich HTML blocks are authored by hand and sometimes keep Markdown-style math
 * source inline (e.g. `$304\,070 = 300\,000 + 4\,000 + 70$`). Unlike Tiptap
 * math nodes, the sandboxed htmlBlock iframe has no math runtime, so those
 * delimiters were shown verbatim. Converting at read time fixes existing
 * blocks and any future ones without touching stored authoring source.
 */
import katex from 'katex'

const RAW_TEXT_TAGS = new Set(['script', 'style', 'code', 'pre', 'textarea', 'noscript', 'svg'])

function findTagEnd(html: string, start: number): number {
  let i = start + 1
  let quote = ''
  while (i < html.length) {
    const ch = html[i]
    if (quote) {
      if (ch === quote) quote = ''
    } else if (ch === '"' || ch === '\'') {
      quote = ch
    } else if (ch === '>') {
      return i + 1
    }
    i++
  }
  return html.length
}

function looksLikeMath(latex: string): boolean {
  const s = latex.trim()
  if (!s || s.length > 400 || /[\r\n]/.test(s)) return false
  if (s.includes('<')) return false
  if (/\\[a-zA-Z]+|\\[,;:! ]/.test(s)) return true
  if (/^[=<>≤≥≠≈+\-*/]$/.test(s)) return true
  if (/[\^_{}=+\-*/|]/.test(s) && /[0-9A-Za-z]/.test(s)) return true
  if (/[A-Za-z]\s*\([^)]*\)/.test(s)) return true
  if (/^[A-Za-z][A-Za-z0-9'’]*$/.test(s) && s.length <= 6) return true
  return false
}

function renderKatex(latex: string, display: boolean): string | null {
  try {
    const html = katex.renderToString(latex.trim(), {
      displayMode: display,
      throwOnError: true,
      strict: 'ignore',
      trust: false
    })
    return display ? html : `<span class="math-inline">${html}</span>`
  } catch {
    return null
  }
}

function findInlineDollarClose(text: string, start: number): number {
  let j = start
  while (j < text.length) {
    const ch = text[j]
    if (ch === '\\') {
      j += 2
      continue
    }
    if (ch === '\n') return -1
    if (ch === '$') {
      if (j === start) {
        j++
        continue
      }
      const before = text[j - 1]
      const after = text[j + 1]
      if (before && /\s/.test(before)) {
        j++
        continue
      }
      if (after && /[0-9]/.test(after)) {
        j++
        continue
      }
      return j
    }
    j++
  }
  return -1
}

function renderMathInText(text: string): string {
  if (!text || (!text.includes('$') && !text.includes('\\(') && !text.includes('\\['))) return text
  let out = ''
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\\' && (text[i + 1] === '(' || text[i + 1] === '[')) {
      const close = text[i + 1] === '(' ? '\\)' : '\\]'
      const end = text.indexOf(close, i + 2)
      if (end > i + 2) {
        const latex = text.slice(i + 2, end)
        const rendered = looksLikeMath(latex) ? renderKatex(latex, text[i + 1] === '[') : null
        if (rendered) {
          out += rendered
          i = end + close.length
          continue
        }
      }
      out += ch
      i++
      continue
    }
    if (ch === '\\' && text[i + 1] === '$') {
      out += '$'
      i += 2
      continue
    }
    if (ch === '$') {
      if (text[i + 1] === '$') {
        const end = text.indexOf('$$', i + 2)
        if (end > i + 2) {
          const latex = text.slice(i + 2, end)
          const rendered = looksLikeMath(latex) ? renderKatex(latex, true) : null
          if (rendered) {
            out += rendered
            i = end + 2
            continue
          }
        }
        out += '$$'
        i += 2
        continue
      }
      if (i + 1 < text.length && !/\s/.test(text[i + 1] ?? '')) {
        const end = findInlineDollarClose(text, i + 1)
        if (end > i + 1) {
          const latex = text.slice(i + 1, end)
          const rendered = looksLikeMath(latex) ? renderKatex(latex, false) : null
          if (rendered) {
            out += rendered
            i = end + 1
            continue
          }
        }
      }
    }
    out += ch
    i++
  }
  return out
}

export function renderHtmlBlockMath(html: string): string {
  if (!html || (!html.includes('$') && !html.includes('\\(') && !html.includes('\\['))) return html
  let out = ''
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt === -1) {
      out += renderMathInText(html.slice(i))
      break
    }
    if (lt > i) out += renderMathInText(html.slice(i, lt))
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      const to = end === -1 ? html.length : end + 3
      out += html.slice(lt, to)
      i = to
      continue
    }
    const tagEnd = findTagEnd(html, lt)
    const tag = html.slice(lt, tagEnd)
    const match = /^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9:-]*)/.exec(tag)
    const name = match ? (match[2] ?? '').toLowerCase() : ''
    const closing = match ? match[1] === '/' : false
    const selfClosing = /\/\s*>$/.test(tag)
    out += tag
    i = tagEnd
    if (name && RAW_TEXT_TAGS.has(name) && !closing && !selfClosing) {
      const closeRe = new RegExp(`</\\s*${name}\\s*>`, 'i')
      const rest = html.slice(i)
      const closeMatch = closeRe.exec(rest)
      const contentEnd = closeMatch ? i + closeMatch.index : html.length
      out += html.slice(i, contentEnd)
      i = contentEnd
      if (closeMatch) {
        out += closeMatch[0]
        i += closeMatch[0].length
      }
    }
  }
  return out
}

/** Walk a Tiptap document and render raw math delimiters in every htmlBlock. */
export function renderHtmlBlockMathInContent<T>(content: T): T {
  if (!content || typeof content !== 'object') return content
  if (Array.isArray(content)) return content.map(item => renderHtmlBlockMathInContent(item)) as T
  const node = content as {
    type?: string
    attrs?: Record<string, unknown>
    content?: unknown[]
  }
  if (node.type === 'htmlBlock' && typeof node.attrs?.html === 'string') {
    const html = renderHtmlBlockMath(node.attrs.html)
    if (html === node.attrs.html) return content
    return { ...node, attrs: { ...node.attrs, html } } as T
  }
  if (Array.isArray(node.content)) {
    return { ...node, content: node.content.map((child: unknown) => renderHtmlBlockMathInContent(child)) } as T
  }
  return content
}
