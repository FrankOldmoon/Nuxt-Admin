/**
 * Key-term glossary extraction + inline matching.
 *
 * Courses present their vocabulary in a "Key terms" / "Key definitions" /
 * "术语表" / "核心术语" block right after the heading. The reader decorates
 * occurrences of those terms in the chapter body and shows the definition on
 * hover. This module is renderer-agnostic: it extracts terms from Tiptap JSON
 * (doc sections / reusable blocks) and from Markdown (knowledge cards), keeps
 * rich definitions (math nodes / Markdown rendered later as HTML), derives
 * independent keywords from compound labels (e.g. "Denary → Binary" also gives
 * "Denary" and "Binary") and builds a matcher that splits plain text into
 * highlighted segments.
 */

interface TiptapMark {
  type?: string
}

interface TiptapNode {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: TiptapMark[]
  content?: TiptapNode[]
}

/** Unwrap Vue reactive proxies without depending on the vue runtime. */
function toRaw<T>(value: T): T {
  let current: unknown = value
  let guard = 0
  while (current && typeof current === 'object' && '__v_raw' in current && guard++ < 8) {
    current = (current as { __v_raw: unknown }).__v_raw
  }
  return current as T
}

export interface KeyTerm {
  term: string
  /** Plain-text definition (fallback + accessible representation). */
  definition: string
  /** Rendered HTML for Markdown definitions (rich tooltip). */
  definitionHtml?: string
  /** Tiptap document JSON for rich definitions (keeps math nodes). */
  definitionJson?: unknown
  /** Raw Markdown definition; rendered to `definitionHtml` by the Markdown pipeline. */
  definitionMarkdown?: string
  /** Stable id assigned by {@link buildKeyTermMatcher} for tooltip lookup. */
  id?: string
}

export interface KeyTermSegment {
  text: string
  term?: KeyTerm
}

export interface KeyTermMatcher {
  /** Split text into plain and matched-term segments (original casing preserved). */
  split(text: string): KeyTermSegment[]
}

export interface TiptapKeyTerms {
  terms: KeyTerm[]
  /** Glossary container nodes whose text must stay un-decorated. */
  skipNodes: WeakSet<object>
}

export interface MarkdownKeyTerms {
  terms: KeyTerm[]
  /** 0-based [startLine, endLine) ranges of glossary blocks to leave un-decorated. */
  skipLines: Array<[number, number]>
}

// ---- Tooltip registry -------------------------------------------------------

const keyTermRegistry = new Map<string, KeyTerm>()

export function getKeyTermById(id: string | null | undefined): KeyTerm | undefined {
  if (!id) return undefined
  return keyTermRegistry.get(id)
}

function hashString(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function makeKeyTermId(entry: KeyTerm): string {
  let rich = 'p'
  if (entry.definitionJson) {
    try {
      rich = `j:${hashString(JSON.stringify(entry.definitionJson))}`
    } catch {
      rich = 'j'
    }
  } else if (entry.definitionHtml) {
    rich = `h:${hashString(entry.definitionHtml)}`
  } else if (entry.definitionMarkdown) {
    rich = `m:${hashString(entry.definitionMarkdown)}`
  }
  return `kt-${hashString(`${entry.term.toLowerCase()}\u0000${entry.definition}\u0000${rich}`)}`
}

// ---- Common helpers ---------------------------------------------------------

const GLOSSARY_HEADING_RE = /\bkey\s+(?:terms?|definitions?)\b|核心术语|关键术语|术语表|(?:^|\s)glossary(?:\s|$)/i
const NON_GLOSSARY_HEADING_RE = /\binteractive\b|\bmatch\b/i

const HEADER_TERM_RE = /^(?:term|terms|keyword|keywords|术语|关键词|概念|单词|词汇)$/i
const HEADER_DEF_RE = /^(?:meaning|definition|definitions|explanation|解释|释义|含义|说明)$/i
const IGNORED_TERM_RE = /^(?:note|tip|hint|example|remember|important|注意|提示|例如|比如)$/i

const CJK_RE = /[\u3400-\u9FFF\uF900-\uFAFF]/

// Components too generic/wrong to stand alone when splitting "A and B".
const STOP_COMPONENTS = new Set([
  'hard', 'soft', 'primary', 'secondary', 'static', 'dynamic',
  'new', 'old', 'same', 'other', 'why', 'how', 'what', 'when', 'where', 'who'
])

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function cleanText(value: string): string {
  return String(value ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
}

function cleanTerm(value: string): string {
  return cleanText(value).replace(/^[•·]\s*/, '').replace(/[:：]\s*$/, '').trim()
}

function stripLeadingSymbols(value: string): string {
  return cleanText(value).replace(/^[^\p{L}\p{N}]+/u, '')
}

function normalizeHeader(value: string): string {
  return cleanText(value).replace(/[*_`:：]/g, '').toLowerCase()
}

function looksLikeHeaderRow(cells: string[]): boolean {
  const first = normalizeHeader(cells[0] ?? '')
  const second = normalizeHeader(cells[1] ?? '')
  return HEADER_TERM_RE.test(first) || HEADER_DEF_RE.test(second)
}

function isHeaderLabel(text: string): boolean {
  const normalized = normalizeHeader(text)
  return HEADER_TERM_RE.test(normalized) || HEADER_DEF_RE.test(normalized)
}

export function isGlossaryHeading(text: string): boolean {
  const value = cleanText(text)
  if (!value) return false
  return GLOSSARY_HEADING_RE.test(value) && !NON_GLOSSARY_HEADING_RE.test(value)
}

function isUsableTerm(term: string): boolean {
  if (term.length < 2 || term.length > 120) return false
  if (IGNORED_TERM_RE.test(term)) return false
  // Needs at least one letter (CJK counts as a letter); skips pure numbers,
  // one-character terms and punctuation-only entries that would be noisy.
  return /\p{L}/u.test(term)
}

/** Reject prose/math fragments accidentally parsed as a term in Markdown. */
function isSaneMarkdownTerm(term: string): boolean {
  if (!term || term.length > 80) return false
  if (/[$\\|]/.test(term)) return false
  if (IGNORED_TERM_RE.test(term)) return false
  return true
}

interface TermSink {
  terms: KeyTerm[]
  seen: Set<string>
}

function createSink(): TermSink {
  return { terms: [], seen: new Set() }
}

interface TermRichInput {
  definitionJson?: unknown
  definitionHtml?: string
  definitionMarkdown?: string
}

function addTerm(
  sink: TermSink,
  rawTerm: unknown,
  rawDefinition: unknown,
  rich: TermRichInput = {}
): boolean {
  const term = cleanTerm(String(rawTerm ?? ''))
  const definition = cleanText(String(rawDefinition ?? ''))
  if (!term || !definition) return false
  if (isHeaderLabel(term) || isHeaderLabel(definition)) return false
  const key = term.toLowerCase()
  if (sink.seen.has(key)) return true
  sink.seen.add(key)
  const entry: KeyTerm = { term, definition }
  if (rich.definitionJson) entry.definitionJson = rich.definitionJson
  if (rich.definitionHtml) entry.definitionHtml = rich.definitionHtml
  if (rich.definitionMarkdown) entry.definitionMarkdown = rich.definitionMarkdown
  sink.terms.push(entry)
  return true
}

// ---- Tiptap extraction ------------------------------------------------------

/** Plain text of a Tiptap node (math nodes contribute their LaTeX source). */
export function tiptapNodeText(node: unknown): string {
  if (!node) return ''
  if (typeof node === 'string') return node
  const raw = toRaw(node) as TiptapNode
  if (raw.type === 'text') return String(raw.text ?? '')
  if (raw.type === 'mathInline' || raw.type === 'mathBlock') {
    return String(raw.attrs?.latex ?? raw.attrs?.text ?? '')
  }
  if (raw.type === 'hardBreak') return ' '
  if (Array.isArray(raw.content)) {
    let out = ''
    for (const child of raw.content) out += tiptapNodeText(child)
    return out
  }
  return ''
}

function isBoldTextNode(node: unknown): boolean {
  const marks = (toRaw(node) as TiptapNode | undefined)?.marks
  return Array.isArray(marks) && marks.some(mark => (toRaw(mark) as TiptapMark | undefined)?.type === 'bold')
}

/** Drop a leading `:` / `—` separator from a definition's first text node. */
function stripLeadingSeparatorNodes(nodes: TiptapNode[]): TiptapNode[] {
  const out: TiptapNode[] = []
  let stripping = true
  for (const node of nodes) {
    if (!stripping) {
      out.push(node)
      continue
    }
    if (node.type === 'text') {
      const raw = String(node.text ?? '')
      const cleaned = raw.replace(/^\s*[:：—–-]\s*/, '')
      if (!cleaned.trim()) {
        if (cleaned.length < raw.length) continue
        continue
      }
      out.push({ ...node, text: cleaned })
      stripping = false
      continue
    }
    out.push(node)
    stripping = false
  }
  return out
}

interface ParsedTiptapTerm {
  term: string
  definition: string
  definitionJson?: unknown
}

/** Parse one glossary bullet/paragraph into `{ term, definition }`. */
function parseTiptapTermParagraph(paragraph: unknown): ParsedTiptapTerm | null {
  const raw = toRaw(paragraph) as TiptapNode | undefined
  if (!raw) return null
  const children: TiptapNode[] = Array.isArray(raw.content)
    ? raw.content.map(child => toRaw(child) as TiptapNode)
    : []

  // Preferred form: **Term**: definition (the bold run is the term).
  let bold = ''
  const restNodes: TiptapNode[] = []
  let seenNonBold = false
  for (const child of children) {
    const text = tiptapNodeText(child)
    if (!seenNonBold && (isBoldTextNode(child) || !text.trim())) {
      bold += text
      continue
    }
    seenNonBold = true
    restNodes.push(child)
  }
  if (bold.trim()) {
    const term = cleanTerm(bold)
    const cleanedNodes = stripLeadingSeparatorNodes(restNodes)
    const definitionNode: TiptapNode = { type: 'paragraph', content: cleanedNodes }
    const definition = cleanText(tiptapNodeText(definitionNode))
    if (term && definition) {
      return {
        term,
        definition,
        definitionJson: cleanedNodes.length
          ? { type: 'doc', content: [definitionNode] }
          : undefined
      }
    }
  }

  // Fallback: `Term: definition` / `Term — definition` in a plain paragraph.
  const full = cleanText(children.map(tiptapNodeText).join(''))
  if (!full) return null
  const colon = /^(.{1,120}?)\s*[:：]\s*(.+)$/.exec(full)
  if (colon) return { term: cleanTerm(colon[1] ?? ''), definition: cleanText(colon[2] ?? '') }
  const dash = /^(.{1,120}?)\s+[—–-]\s+(.+)$/.exec(full)
  if (dash) return { term: cleanTerm(dash[1] ?? ''), definition: cleanText(dash[2] ?? '') }
  return null
}

function extractFromTiptapTable(table: unknown, sink: TermSink): boolean {
  const raw = toRaw(table) as TiptapNode | undefined
  const rows = Array.isArray(raw?.content) ? raw.content.map(row => toRaw(row) as TiptapNode) : []
  if (!rows.length) return false
  const firstCells = Array.isArray(rows[0]?.content)
    ? rows[0].content.map(cell => toRaw(cell) as TiptapNode)
    : []
  const header = firstCells.some(cell => cell?.type === 'tableHeader')
    || looksLikeHeaderRow(firstCells.map(cell => tiptapNodeText(cell)))
  let added = false
  for (let i = header ? 1 : 0; i < rows.length; i++) {
    const row = rows[i]
    const cells = Array.isArray(row?.content)
      ? row.content.map(cell => toRaw(cell) as TiptapNode)
      : []
    if (cells.length < 2) continue
    const term = cells[0] ? tiptapNodeText(cells[0]) : ''
    const definitionCells = cells.slice(1)
    const definition = definitionCells.map(tiptapNodeText).join(' ')
    const definitionNodes = definitionCells.flatMap(cell =>
      Array.isArray(cell?.content) ? cell.content.map(child => toRaw(child) as TiptapNode) : []
    )
    if (addTerm(sink, term, definition, {
      definitionJson: definitionNodes.length ? { type: 'doc', content: definitionNodes } : undefined
    })) {
      added = true
    }
  }
  return added
}

function extractFromTiptapList(list: unknown, sink: TermSink): boolean {
  const raw = toRaw(list) as TiptapNode | undefined
  const items = Array.isArray(raw?.content) ? raw.content.map(item => toRaw(item) as TiptapNode) : []
  let added = false
  for (const item of items) {
    const children = Array.isArray(item?.content)
      ? item.content.map(child => toRaw(child) as TiptapNode)
      : []
    const paragraph = children.find(child => child?.type === 'paragraph') ?? item
    const parsed = parseTiptapTermParagraph(paragraph)
    if (parsed && addTerm(sink, parsed.term, parsed.definition, {
      definitionJson: parsed.definitionJson
    })) {
      added = true
    }
  }
  return added
}

/**
 * Keep the glossary table's left "Term" column interactive (hover tips) and
 * only skip the right-hand definition cells so their prose stays plain.
 */
function markTableDefinitionCells(table: unknown, skipNodes: WeakSet<object>): void {
  const raw = toRaw(table) as TiptapNode | undefined
  const rows = Array.isArray(raw?.content) ? raw.content : []
  for (const row of rows) {
    const rawRow = toRaw(row) as TiptapNode | undefined
    const cells = Array.isArray(rawRow?.content) ? rawRow.content : []
    for (const cell of cells.slice(1)) {
      const rawCell = toRaw(cell)
      if (rawCell && typeof rawCell === 'object') skipNodes.add(rawCell)
    }
  }
}

function extractFromTiptapSiblings(siblings: unknown[], sink: TermSink, skipNodes: WeakSet<object>): void {
  let extractedStructured = false
  for (const rawSibling of siblings) {
    const sibling = toRaw(rawSibling) as TiptapNode | undefined
    if (!sibling || typeof sibling !== 'object') continue
    if (sibling.type === 'table') {
      if (extractFromTiptapTable(sibling, sink)) {
        markTableDefinitionCells(sibling, skipNodes)
        extractedStructured = true
      }
    } else if (sibling.type === 'bulletList' || sibling.type === 'orderedList' || sibling.type === 'taskList') {
      if (extractFromTiptapList(sibling, sink)) {
        skipNodes.add(sibling)
        extractedStructured = true
      }
    }
  }
  if (extractedStructured) return

  // Fallback: alternating term/definition paragraphs (some blocks flattened a
  // table into paragraphs: "Host machine", "The physical computer...").
  const paragraphs = siblings
    .map(node => toRaw(node) as TiptapNode | undefined)
    .filter((node): node is TiptapNode => !!node && node.type === 'paragraph' && !isHeaderLabel(tiptapNodeText(node)))
  for (let i = 0; i + 1 < paragraphs.length; i += 2) {
    const termNode = paragraphs[i]
    const defNode = paragraphs[i + 1]
    if (!termNode || !defNode) continue
    const term = cleanTerm(tiptapNodeText(termNode))
    const definition = cleanText(tiptapNodeText(defNode))
    if (term && definition && addTerm(sink, term, definition, {
      definitionJson: { type: 'doc', content: [defNode] }
    })) {
      skipNodes.add(termNode)
      skipNodes.add(defNode)
    }
  }
}

/** Collect prose blocks (outside the glossary) to look up derived definitions. */
function collectTiptapContextBlocks(root: unknown, skipNodes: WeakSet<object>): string[] {
  const blocks: string[] = []
  const walk = (nodes: unknown[]): void => {
    for (const raw of nodes) {
      const node = toRaw(raw) as TiptapNode | undefined
      if (!node || typeof node !== 'object') continue
      if (skipNodes.has(node)) continue
      if (node.type === 'paragraph') {
        const text = cleanText(tiptapNodeText(node))
        if (text) blocks.push(text)
      }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }
  const rawRoot = toRaw(root) as TiptapNode | undefined
  if (Array.isArray(rawRoot?.content)) walk(rawRoot.content)
  return blocks
}

// ---- Markdown extraction ----------------------------------------------------

function stripMarkdownInline(value: string): string {
  return String(value ?? '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1')
    .replace(/\$\$?([^$\n]+)\$\$?/g, '$1')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

interface ParsedMarkdownTerm {
  term: string
  definition: string
  definitionMarkdown?: string
}

function parseMarkdownTermLine(
  rawLine: string,
  options: { standalone?: boolean } = {}
): ParsedMarkdownTerm | null {
  const line = rawLine.trim()
  if (!line) return null

  const bold = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(line)
  if (bold) {
    const term = cleanTerm(stripMarkdownInline(bold[1] ?? ''))
    const rawDefinition = (bold[2] ?? '').replace(/^\s*[:：—–-]\s*/, '').trim()
    const definition = cleanText(stripMarkdownInline(rawDefinition))
    if (isSaneMarkdownTerm(term) && definition) {
      return { term, definition, definitionMarkdown: rawDefinition }
    }
  }

  const colon = /^(.{1,120}?)\s*[:：]\s*(.+)$/.exec(line)
  if (colon) {
    const term = cleanTerm(stripMarkdownInline(colon[1] ?? ''))
    const rawDefinition = cleanText(colon[2] ?? '')
    const definition = cleanText(stripMarkdownInline(rawDefinition))
    if (isSaneMarkdownTerm(term) && definition) {
      return { term, definition, definitionMarkdown: rawDefinition }
    }
  }
  if (options.standalone) return null

  const dash = /^(.{1,120}?)\s+[—–-]\s+(.+)$/.exec(line)
  if (dash) {
    const term = cleanTerm(stripMarkdownInline(dash[1] ?? ''))
    const rawDefinition = cleanText(dash[2] ?? '')
    const definition = cleanText(stripMarkdownInline(rawDefinition))
    if (isSaneMarkdownTerm(term) && definition) {
      return { term, definition, definitionMarkdown: rawDefinition }
    }
  }
  return null
}

function isMarkdownTableLine(line: string): boolean {
  return /^\s*\|/.test(line)
}

function isMarkdownTableSeparator(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes('-')) return false
  return /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$|^\|(?:\s*:?-{2,}:?\s*\|)+\s*$/.test(trimmed)
}

function parseMarkdownTableRow(line: string): string[] {
  let value = line.trim()
  if (value.startsWith('|')) value = value.slice(1)
  if (value.endsWith('|')) value = value.slice(0, -1)
  // Keep escaped pipes and pipes inside inline code spans intact.
  const cells: string[] = []
  let current = ''
  let inCode = false
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!
    if (ch === '\\' && value[i + 1] === '|') {
      current += '|'
      i++
      continue
    }
    if (ch === '`') {
      inCode = !inCode
      current += ch
      continue
    }
    if (ch === '|' && !inCode) {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  cells.push(current.trim())
  return cells
}

function collectMarkdownGlossaryLines(
  lines: string[],
  start: number,
  end: number,
  sink: TermSink
): void {
  let i = start
  while (i < end) {
    const line = lines[i] ?? ''
    if (isMarkdownTableLine(line)) {
      const tableStart = i
      const rawLines: string[] = []
      while (i < end && isMarkdownTableLine(lines[i] ?? '')) {
        rawLines.push(lines[i] ?? '')
        i++
      }
      const parsedRows: Array<{ cells: string[], hasSeparatorAfter: boolean }> = []
      for (let k = 0; k < rawLines.length; k++) {
        const rowLine = rawLines[k]!
        if (isMarkdownTableSeparator(rowLine)) continue
        const nextLine = rawLines[k + 1] ?? ''
        parsedRows.push({
          cells: parseMarkdownTableRow(rowLine),
          hasSeparatorAfter: isMarkdownTableSeparator(nextLine)
        })
      }
      for (let k = 0; k < parsedRows.length; k++) {
        const row = parsedRows[k]!
        if (row.cells.length < 2) continue
        const isHeaderRow = k === 0 && (
          row.hasSeparatorAfter
          || looksLikeHeaderRow(row.cells.map(cell => stripMarkdownInline(cell)))
        )
        if (isHeaderRow) continue
        const term = stripMarkdownInline(row.cells[0] ?? '')
        const definitionMarkdown = row.cells.slice(1).join(' ').trim()
        const definition = stripMarkdownInline(definitionMarkdown)
        addTerm(sink, term, definition, { definitionMarkdown })
      }
      // Guard against pathological non-table loop (should already be advanced).
      if (i === tableStart) i++
      continue
    }

    const bullet = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line)
    if (bullet) {
      const parsed = parseMarkdownTermLine(bullet[1] ?? '')
      if (parsed) {
        addTerm(sink, parsed.term, parsed.definition, { definitionMarkdown: parsed.definitionMarkdown })
      }
      i++
      continue
    }

    // Plain line form: `**Term**: definition` or `Term: definition` (keep it
    // strict — continuation lines of prose/math must not become terms).
    if (!line.trim()) {
      i++
      continue
    }
    if (/^\s*\*\*/.test(line) || /^[^:$\\|]{1,40}[:：]\s+\S/.test(line.trim())) {
      const parsedLine = parseMarkdownTermLine(line, { standalone: true })
      if (parsedLine) {
        addTerm(sink, parsedLine.term, parsedLine.definition, { definitionMarkdown: parsedLine.definitionMarkdown })
      }
    }
    i++
  }
}

function collectMarkdownContextBlocks(source: string, skipLines: Array<[number, number]>): string[] {
  const lines = source.split('\n')
  const blocks: string[] = []
  let fence: string | null = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fence) {
      if (fenceMatch && fenceMatch[1]![0] === fence[0]) fence = null
      continue
    }
    if (fenceMatch) {
      fence = fenceMatch[1]!
      continue
    }
    if (skipLines.some(([start, end]) => i >= start && i < end)) continue
    if (!line.trim()) continue
    if (/^\s{0,3}#{1,6}\s+/.test(line)) continue
    if (isMarkdownTableLine(line) || isMarkdownTableSeparator(line)) continue
    const cleaned = line
      .replace(/^\s*(?:>\s*)*/, '')
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
      .trim()
    const text = stripMarkdownInline(cleaned)
    if (text) blocks.push(text)
  }
  return blocks
}

// ---- Compound key-term expansion -------------------------------------------

interface CompoundSplit {
  components: string[]
  allowSharedFallback: boolean
}

const DERIVED_STOP_PREFIX_RE = /^(?:identifying|detecting|finding|explaining|describing|comparing|converting|opening|choosing|closing|writing|reading|correcting|testing|advantages?|disadvantages?|causes?|effects?|factors?|features?|reasons?|methods?|types?|examples?|importance|definition|definitions|introduction|overview|structure|components?|process(?:es)?|patterns?|trends?|issues?|impacts?|responses?|strateg(?:y|ies)|approaches?|techniques?|stages?|steps?|changes?)\b/i
const DESCRIPTIVE_ALIAS_RE = /^(?:plural|singular|also|or|see|e\.g\.|i\.e\.|formerly|previously|lit\.|abbrev\.)\b/i

/** Split on separators that are outside (), [] and {} (protects P(n,m), 1/(ax+b), …). */
function splitTopLevel(value: string, separators: string[]): string[] {
  const parts: string[] = []
  let current = ''
  let depth = 0
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!
    if (ch === '(' || ch === '[' || ch === '{') depth++
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1)
    if (depth === 0) {
      const separator = separators.find(sep => value.startsWith(sep, i))
      if (separator) {
        parts.push(current)
        current = ''
        i += separator.length - 1
        continue
      }
    }
    current += ch
  }
  parts.push(current)
  return parts
}

function isBadComponent(component: string): boolean {
  if (!component || component.length < 2) return true
  if (STOP_COMPONENTS.has(component.toLowerCase())) return true
  if (DERIVED_STOP_PREFIX_RE.test(component)) return true
  if (!/\p{L}/u.test(component)) return true
  if (/^[,，/→↔:：([{]/.test(component) || /[,，/→↔:：)\]]$/.test(component)) return true
  if (/[:：]/.test(component)) return true
  if (/[=^*<>{}]/.test(component)) return true
  return false
}

function uniqueComponents(components: string[]): boolean {
  return new Set(components.map(component => component.toLowerCase())).size === components.length
}

/** Split "Denary → Binary", "RAM / ROM / Cache", "Proton number (atomic number, Z)" … */
function splitCompoundTerm(rawTerm: string): CompoundSplit | null {
  const value = cleanTerm(rawTerm)
  if (value.length < 3 || value.length > 100) return null
  if (/\b(?:between|worked example|interactive|common mistake|exam tip|overview|introduction|how to)\b/i.test(value)) {
    return null
  }
  if (/^(?:why|how|what|when|where|who)\b/i.test(value)) return null

  // Arrows: Denary → Binary, Denary ↔ Binary, X -> Y
  const arrowParts = splitTopLevel(value, ['→', '↔', '⇄', '⇌', '->', '=>'])
    .map(cleanTerm)
    .filter(Boolean)
  if (arrowParts.length >= 2 && uniqueComponents(arrowParts) && arrowParts.every(part => !isBadComponent(part))) {
    return { components: arrowParts, allowSharedFallback: true }
  }

  // Slash lists / aliases: RAM / ROM / Cache, forward() / fd(), toupper/tolower
  if (value.includes('/') && !value.includes('//')) {
    const parts = splitTopLevel(value, ['/']).map(cleanTerm)
    const hasMixedScript = parts.some(part => CJK_RE.test(part) && /[A-Za-z]/.test(part))
    if (parts.length >= 2 && parts.every(Boolean) && !hasMixedScript
      && uniqueComponents(parts) && parts.every(part => !isBadComponent(part))) {
      return { components: parts, allowSharedFallback: true }
    }
  }

  // Parenthetical aliases: Proton number (atomic number, Z), Alveolus (plural alveoli), Binary units (KiB, MiB, GiB)
  const paren = /^(.*?\S)\s+\(([^()]+)\)\s*$/.exec(value)
  if (paren) {
    const base = cleanTerm(paren[1] ?? '')
    const inside = cleanTerm(paren[2] ?? '')
    if (base && base.length >= 2 && !/\s[A-Z]$/.test(base) && !/[$\\=^{}]/.test(inside)) {
      const aliases = splitTopLevel(inside, [',', '，', '/', '、', ';', '；'])
        .map(cleanTerm)
        .filter(Boolean)
        .filter(alias => !DESCRIPTIVE_ALIAS_RE.test(alias))
        .filter(alias => !isBadComponent(alias))
      const components = [base, ...aliases].filter(component => !isBadComponent(component))
      if (components[0] === base && uniqueComponents(components)) {
        return { components, allowSharedFallback: true }
      }
    }
  }

  // Comma aliases: Relative molecular mass, Mr / Mole, mol / Silicon(IV) oxide, SiO2
  if (/[,，]/.test(value) && !/\s+and\s+/i.test(value)) {
    const parts = splitTopLevel(value, [',', '，']).map(cleanTerm).filter(Boolean)
    if (parts.length >= 2) {
      const first = parts[0] ?? ''
      const tails = parts.slice(1)
      const tailsLookLikeAliases = tails.every(part =>
        part.length <= 20
        && !/\s/.test(part)
        && /[A-Za-zΔ]/.test(part)
        && /^[A-Za-z0-9Δ.\-+()²³]+$/.test(part)
        && !isBadComponent(part)
      )
      if (tailsLookLikeAliases && tails.length >= 1 && !/\bof\b/i.test(first) && !isBadComponent(first)) {
        return { components: [first, ...tails], allowSharedFallback: true }
      }
    }
  }

  // Pairs / small lists joined by "and": Melting and boiling, Public key and private key
  if (/\s+and\s+/i.test(value) && !/[,，]/.test(value)) {
    const components = value.split(/\s+and\s+/i).map(cleanTerm).filter(Boolean)
    if (components.length >= 2 && components.every(component => component.split(/\s+/).length <= 4)
      && uniqueComponents(components) && components.every(component => !isBadComponent(component))) {
      return { components, allowSharedFallback: true }
    }
  }

  return null
}

interface DefinitionClause {
  definition: string
  definitionJson?: unknown
  definitionMarkdown?: string
}

/** Split plain text definition on `;` / `；`. */
function splitPlainClauses(text: string): string[] {
  return cleanText(text)
    .split(/[;；]/)
    .map(part => part.trim())
    .filter(Boolean)
}

/** Split Markdown definition on top-level `;` / `；` (ignore math & inline code). */
function splitMarkdownClauses(markdown: string): string[] {
  const clauses: string[] = []
  let current = ''
  let inCode = false
  let inMath = false
  let escape = false
  for (let i = 0; i < markdown.length; i++) {
    const ch = markdown[i]!
    if (escape) {
      current += ch
      escape = false
      continue
    }
    if (ch === '\\') {
      current += ch
      escape = true
      continue
    }
    if (ch === '`' && !inMath) {
      inCode = !inCode
      current += ch
      continue
    }
    if (ch === '$' && !inCode) {
      inMath = !inMath
      current += ch
      continue
    }
    if ((ch === ';' || ch === '；') && !inCode && !inMath) {
      if (current.trim()) clauses.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim()) clauses.push(current.trim())
  return clauses.filter(Boolean)
}

/** Split a rich Tiptap definition document into clauses, preserving math nodes. */
function splitTiptapClauses(definitionJson: unknown, expectedCount: number): DefinitionClause[] | null {
  const doc = definitionJson as TiptapNode | undefined
  if (!doc || !Array.isArray(doc.content)) return null
  const clauses: TiptapNode[][] = []
  let currentBlocks: TiptapNode[] = []
  let currentInline: TiptapNode[] = []

  const flushParagraph = () => {
    if (currentInline.length) {
      currentBlocks.push({ type: 'paragraph', content: currentInline })
      currentInline = []
    }
  }
  const flushClause = () => {
    flushParagraph()
    if (currentBlocks.length) {
      clauses.push(currentBlocks)
      currentBlocks = []
    }
  }

  for (const block of doc.content) {
    if (block?.type === 'paragraph' && Array.isArray(block.content)) {
      for (const child of block.content) {
        if (child?.type === 'text' && /[;；]/.test(String(child.text ?? ''))) {
          const parts = String(child.text ?? '').split(/([;；])/)
          for (const part of parts) {
            if (!part) continue
            if (/^[;；]$/.test(part)) {
              flushClause()
              continue
            }
            currentInline.push({ ...child, text: part })
          }
        } else {
          currentInline.push(child)
        }
      }
      flushParagraph()
    } else {
      flushParagraph()
      currentBlocks.push(block)
    }
  }
  flushClause()
  if (clauses.length !== expectedCount) return null

  const result: DefinitionClause[] = []
  for (const blocks of clauses) {
    const clauseDoc = { type: 'doc', content: blocks }
    const definition = cleanText(tiptapNodeText(clauseDoc))
    if (!definition) return null
    result.push({ definition, definitionJson: clauseDoc })
  }
  return result
}

function matchDefinitionStart(text: string, component: string): boolean {
  const cleaned = stripLeadingSymbols(text)
  if (!cleaned) return false
  const escaped = escapeRegExp(component)
  if (CJK_RE.test(component)) {
    const regex = new RegExp(`^${escaped}(?:\\s*[（(][^）)]{0,30}[）)])?\\s*(?:是|指|表示|称为|叫做|即|：|:|—|–|-)`)
    return regex.test(cleaned)
  }
  const regex = new RegExp(
    `^${escaped}(?:\\s*\\([^)]{0,40}\\))?\\s*(?:[:：—–-]|\\b(?:is|are|means|refers to|describes|uses|denotes|represents|stands for|consists of|is called|is known as|is defined as)\\b)`,
    'iu'
  )
  return regex.test(cleaned)
}

/** Find a dedicated definition sentence for a derived component in chapter prose. */
function findDefinitionInBlocks(component: string, blocks: string[]): string | null {
  for (const block of blocks) {
    const cleanedBlock = cleanText(block)
    if (!cleanedBlock) continue
    const sentences = cleanedBlock.split(/(?<=[.!?。！？;；])\s+/).map(part => part.trim()).filter(Boolean)
    const candidates = sentences.length > 1 ? sentences : [cleanedBlock]
    for (const candidate of candidates) {
      if (!matchDefinitionStart(candidate, component)) continue
      const definition = stripLeadingSymbols(candidate).replace(/[;；]\s*$/, '').trim()
      if (definition && definition.length >= 4) return definition
    }
  }
  return null
}

function buildClauses(entry: KeyTerm, expectedCount: number, source: 'tiptap' | 'markdown'): DefinitionClause[] | null {
  if (expectedCount <= 1) return null
  if (source === 'markdown') {
    const markdown = entry.definitionMarkdown ?? entry.definition
    const parts = splitMarkdownClauses(markdown)
    if (parts.length !== expectedCount) return null
    const clauses: DefinitionClause[] = []
    for (const part of parts) {
      const definition = cleanText(stripMarkdownInline(part))
      if (!definition) return null
      clauses.push({ definition, definitionMarkdown: part })
    }
    return clauses
  }
  if (entry.definitionJson) {
    const richClauses = splitTiptapClauses(entry.definitionJson, expectedCount)
    if (richClauses) return richClauses
  }
  const parts = splitPlainClauses(entry.definition)
  if (parts.length !== expectedCount) return null
  return parts.map(part => ({ definition: part }))
}

function copyRichDefinition(entry: KeyTerm): TermRichInput {
  return {
    definitionJson: entry.definitionJson,
    definitionHtml: entry.definitionHtml,
    definitionMarkdown: entry.definitionMarkdown
  }
}

function expandCompoundTerms(
  entries: KeyTerm[],
  contextBlocks: string[],
  source: 'tiptap' | 'markdown'
): KeyTerm[] {
  const result: KeyTerm[] = []
  const seen = new Set<string>()
  const pushEntry = (entry: KeyTerm): void => {
    const term = cleanTerm(entry.term)
    const definition = cleanText(entry.definition)
    if (!term || !definition) return
    const key = term.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    result.push({ ...entry, term, definition })
  }

  for (const entry of entries) pushEntry(entry)

  const existingByTerm = new Map<string, KeyTerm>()
  for (const entry of entries) {
    existingByTerm.set(entry.term.toLowerCase(), entry)
  }

  for (const entry of entries) {
    const split = splitCompoundTerm(entry.term)
    if (!split) continue
    const components = split.components
      .map(cleanTerm)
      .filter(component => component.length >= 2 && component.toLowerCase() !== entry.term.toLowerCase())
    if (!components.length) continue
    const clauses = buildClauses(entry, components.length, source)

    components.forEach((component, index) => {
      const key = component.toLowerCase()
      if (seen.has(key)) return
      const existing = existingByTerm.get(key)
      if (existing) {
        pushEntry(existing)
        return
      }

      const foundDefinition = findDefinitionInBlocks(component, contextBlocks)
      if (foundDefinition) {
        pushEntry({ term: component, definition: foundDefinition })
        return
      }

      const clause = clauses?.[index]
      if (clause) {
        pushEntry({
          term: component,
          definition: clause.definition,
          definitionJson: clause.definitionJson,
          definitionMarkdown: clause.definitionMarkdown
        })
        return
      }

      if (split.allowSharedFallback) {
        pushEntry({
          term: component,
          definition: entry.definition,
          ...copyRichDefinition(entry)
        })
      }
    })
  }
  return result
}

// ---- Public extractors ------------------------------------------------------

/**
 * Extract glossary terms from a Tiptap document (already-hydrated section
 * content, including expanded `igcseBlock` children).
 */
export function extractKeyTermsFromTiptap(
  root: unknown,
  options: { expandCompound?: boolean } = {}
): TiptapKeyTerms {
  const sink = createSink()
  const skipNodes = new WeakSet<object>()
  if (!root) return { terms: sink.terms, skipNodes }

  const walk = (nodes: unknown[]): void => {
    for (let i = 0; i < nodes.length; i++) {
      const node = toRaw(nodes[i]) as TiptapNode | undefined
      if (!node || typeof node !== 'object') continue
      if (node.type === 'heading' && isGlossaryHeading(tiptapNodeText(node))) {
        const siblings: unknown[] = []
        let j = i + 1
        while (j < nodes.length && (toRaw(nodes[j]) as TiptapNode | undefined)?.type !== 'heading') {
          siblings.push(nodes[j])
          j++
        }
        extractFromTiptapSiblings(siblings, sink, skipNodes)
      }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }

  const rawRoot = toRaw(root) as TiptapNode | undefined
  if (Array.isArray(rawRoot?.content)) walk(rawRoot.content)
  const contextBlocks = collectTiptapContextBlocks(root, skipNodes)
  return {
    terms: options.expandCompound === false
      ? sink.terms
      : expandCompoundTerms(sink.terms, contextBlocks, 'tiptap'),
    skipNodes
  }
}

export interface TiptapGlossaryAddition {
  /** Glossary container node (table / list) that receives the derived rows. */
  node: object
  /** Derived independent keywords not yet present in that container. */
  terms: KeyTerm[]
}

/**
 * Find derived keywords for every glossary container in a Tiptap document,
 * without mutating the document. Used by the course content maintenance pass
 * to add "Denary" / "Binary" rows next to "Denary → Binary".
 */
export function findTiptapGlossaryAdditions(root: unknown): TiptapGlossaryAddition[] {
  const containers: Array<{ node: TiptapNode, entries: KeyTerm[] }> = []
  const skipNodes = new WeakSet<object>()
  const rawRoot = toRaw(root) as TiptapNode | undefined
  if (!rawRoot || !Array.isArray(rawRoot.content)) return []

  const walk = (nodes: unknown[]): void => {
    for (let i = 0; i < nodes.length; i++) {
      const node = toRaw(nodes[i]) as TiptapNode | undefined
      if (!node || typeof node !== 'object') continue
      if (node.type === 'heading' && isGlossaryHeading(tiptapNodeText(node))) {
        const siblings: TiptapNode[] = []
        let j = i + 1
        while (j < nodes.length && (toRaw(nodes[j]) as TiptapNode | undefined)?.type !== 'heading') {
          const sibling = toRaw(nodes[j]) as TiptapNode | undefined
          if (sibling) siblings.push(sibling)
          j++
        }
        for (const sibling of siblings) {
          if (sibling.type === 'table') {
            const sink = createSink()
            if (extractFromTiptapTable(sibling, sink)) {
              containers.push({ node: sibling, entries: sink.terms })
              markTableDefinitionCells(sibling, skipNodes)
            }
          } else if (sibling.type === 'bulletList' || sibling.type === 'orderedList' || sibling.type === 'taskList') {
            const sink = createSink()
            if (extractFromTiptapList(sibling, sink)) {
              containers.push({ node: sibling, entries: sink.terms })
              skipNodes.add(sibling)
            }
          }
        }
      }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }
  walk(rawRoot.content)

  const contextBlocks = collectTiptapContextBlocks(root, skipNodes)
  const result: TiptapGlossaryAddition[] = []
  for (const container of containers) {
    const expanded = expandCompoundTerms(container.entries, contextBlocks, 'tiptap')
    const rawKeys = new Set(container.entries.map(entry => entry.term.toLowerCase()))
    const additions = expanded.filter(entry => !rawKeys.has(entry.term.toLowerCase()))
    if (additions.length) result.push({ node: container.node as object, terms: additions })
  }
  return result
}

/**
 * Extract glossary terms + their line ranges from a Markdown document.
 * Supports bullet lists, pipe tables and `**Term**: definition` paragraphs.
 */
export function extractMarkdownKeyTerms(text: string): MarkdownKeyTerms {
  const sink = createSink()
  const skipLines: Array<[number, number]> = []
  const source = String(text ?? '').replace(/\r\n?/g, '\n')
  if (!source) return { terms: sink.terms, skipLines }
  const lines = source.split('\n')

  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''
    // Skip fenced code blocks.
    const fenceOpen = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fenceOpen) {
      const fenceChar = fenceOpen[1]![0]!
      const fenceLen = fenceOpen[1]!.length
      i++
      while (i < lines.length) {
        const close = /^\s*(`{3,}|~{3,})\s*$/.exec(lines[i] ?? '')
        if (close && close[1]![0] === fenceChar && close[1]!.length >= fenceLen) {
          i++
          break
        }
        i++
      }
      continue
    }

    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (!heading) {
      i++
      continue
    }
    const headingText = stripMarkdownInline(heading[2] ?? '')
    if (!isGlossaryHeading(headingText)) {
      i++
      continue
    }

    // Glossary block runs until the next heading (any level).
    let end = lines.length
    let inFence: string | null = null
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j] ?? ''
      const fence = /^\s*(`{3,}|~{3,})/.exec(l)
      if (inFence) {
        const close = /^\s*(`{3,}|~{3,})\s*$/.exec(l)
        if (close && close[1]![0] === inFence[0]) inFence = null
        continue
      }
      if (fence) {
        inFence = fence[1]!
        continue
      }
      if (/^\s{0,3}#{1,6}\s+/.test(l)) {
        end = j
        break
      }
    }
    skipLines.push([i, end])
    collectMarkdownGlossaryLines(lines, i + 1, end, sink)
    i = end
  }

  const contextBlocks = collectMarkdownContextBlocks(source, skipLines)
  return {
    terms: expandCompoundTerms(sink.terms, contextBlocks, 'markdown'),
    skipLines
  }
}

/**
 * Append independent derived keywords (e.g. "Denary", "Binary" from
 * "Denary → Binary") to the Markdown glossary blocks of a card. Idempotent.
 */
export function enrichMarkdownGlossary(text: string): { markdown: string, added: number } {
  const source = String(text ?? '').replace(/\r\n?/g, '\n')
  if (!source) return { markdown: source, added: 0 }
  const lines = source.split('\n')
  const blocks: Array<{ start: number, end: number }> = []

  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''
    const fenceOpen = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fenceOpen) {
      const fenceChar = fenceOpen[1]![0]!
      const fenceLen = fenceOpen[1]!.length
      i++
      while (i < lines.length) {
        const close = /^\s*(`{3,}|~{3,})\s*$/.exec(lines[i] ?? '')
        if (close && close[1]![0] === fenceChar && close[1]!.length >= fenceLen) {
          i++
          break
        }
        i++
      }
      continue
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (!heading) {
      i++
      continue
    }
    if (!isGlossaryHeading(stripMarkdownInline(heading[2] ?? ''))) {
      i++
      continue
    }
    let end = lines.length
    let inFence: string | null = null
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j] ?? ''
      const fence = /^\s*(`{3,}|~{3,})/.exec(l)
      if (inFence) {
        const close = /^\s*(`{3,}|~{3,})\s*$/.exec(l)
        if (close && close[1]![0] === inFence[0]) inFence = null
        continue
      }
      if (fence) {
        inFence = fence[1]!
        continue
      }
      if (/^\s{0,3}#{1,6}\s+/.test(l)) {
        end = j
        break
      }
    }
    blocks.push({ start: i + 1, end })
    i = end
  }
  if (!blocks.length) return { markdown: source, added: 0 }

  const skipLines = blocks.map(block => [block.start - 1, block.end] as [number, number])
  const contextBlocks = collectMarkdownContextBlocks(source, skipLines)
  const insertions: Array<{ index: number, lines: string[] }> = []
  let added = 0
  for (const block of blocks) {
    const sink = createSink()
    collectMarkdownGlossaryLines(lines, block.start, block.end, sink)
    if (!sink.terms.length) continue
    const expanded = expandCompoundTerms(sink.terms, contextBlocks, 'markdown')
    const rawKeys = new Set(sink.terms.map(entry => entry.term.toLowerCase()))
    const additions = expanded.filter(entry => !rawKeys.has(entry.term.toLowerCase()))
    if (!additions.length) continue
    const bullets = additions.map(entry =>
      `- **${entry.term}**: ${cleanText(entry.definitionMarkdown ?? entry.definition)}`
    )
    const before = block.end > 0 ? (lines[block.end - 1] ?? '') : ''
    const after = block.end < lines.length ? (lines[block.end] ?? '') : ''
    const insertLines = [
      ...(before.trim() ? [''] : []),
      ...bullets,
      ...(after.trim() ? [''] : [])
    ]
    insertions.push({ index: block.end, lines: insertLines })
    added += additions.length
  }
  if (!insertions.length) return { markdown: source, added: 0 }
  for (const insertion of insertions.sort((a, b) => b.index - a.index)) {
    lines.splice(insertion.index, 0, ...insertion.lines)
  }
  return { markdown: lines.join('\n'), added }
}

/** Tags / containers whose text must never be wrapped with key-term spans. */
const KEY_TERM_SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION',
  'BUTTON', 'CODE', 'PRE', 'KBD', 'SAMP', 'SVG', 'CANVAS', 'IFRAME'
])

function shouldSkipKeyTermElement(el: Element): boolean {
  if (KEY_TERM_SKIP_TAGS.has(el.tagName)) return true
  if (el.classList.contains('key-term')) return true
  if (el.hasAttribute('data-keyterm-skip')) return true
  if (el.closest('.katex, .katex-mathml, .tiptap-math-inline, .tiptap-math-block, code, pre, button, input, textarea, select, option, svg, canvas, script, style')) return true
  return false
}

/**
 * Decorate glossary terms inside a rendered DOM subtree (e.g. v-html surfaces
 * such as the Learning goals panel). Idempotent: already-wrapped `.key-term`
 * spans are skipped, so calling it after a re-render is safe.
 */
export function decorateKeyTermElement(root: Element | null | undefined, matcher: KeyTermMatcher | null | undefined): number {
  if (!root || !matcher || typeof document === 'undefined') return 0
  let count = 0

  const decorateText = (node: Text) => {
    const parent = node.parentNode
    if (!parent || parent.nodeType !== 1) return
    if (shouldSkipKeyTermElement(parent as Element)) return
    const text = node.nodeValue ?? ''
    if (!text || text.length < 2) return
    const segments = matcher.split(text)
    if (!segments.some(segment => segment.term)) return
    const fragment = document.createDocumentFragment()
    for (const segment of segments) {
      if (!segment.text) continue
      if (!segment.term) {
        fragment.appendChild(document.createTextNode(segment.text))
        continue
      }
      const span = document.createElement('span')
      span.className = 'key-term'
      if (segment.term.id) span.setAttribute('data-keyterm-id', segment.term.id)
      span.setAttribute('data-keyterm-term', segment.term.term)
      span.textContent = segment.text
      fragment.appendChild(span)
      count++
    }
    parent.replaceChild(fragment, node)
  }

  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      decorateText(node as Text)
      return
    }
    if (node.nodeType !== 1) return
    const el = node as Element
    if (shouldSkipKeyTermElement(el)) return
    const children = Array.from(el.childNodes)
    for (const child of children) walk(child)
  }

  walk(root)
  return count
}

/**
 * Merge term lists, keeping the first definition for duplicate terms.
 */
export function mergeKeyTerms(...lists: Array<KeyTerm[] | undefined>): KeyTerm[] {
  const seen = new Set<string>()
  const out: KeyTerm[] = []
  for (const list of lists) {
    for (const raw of list ?? []) {
      const term = cleanTerm(raw?.term ?? '')
      const definition = cleanText(raw?.definition ?? '')
      if (!term || !definition) continue
      const key = term.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ ...raw, term, definition })
    }
  }
  return out
}

/**
 * Build a case-insensitive matcher for the given glossary terms. Longest terms
 * win, Latin terms match whole words (with an optional plural `s`), CJK terms
 * match as substrings. Each matched term is registered by a stable id so the
 * tooltip can render its rich definition.
 */
export function buildKeyTermMatcher(terms: KeyTerm[]): KeyTermMatcher | null {
  const usable: KeyTerm[] = []
  const byKey = new Map<string, KeyTerm>()
  for (const raw of terms ?? []) {
    const term = cleanTerm(raw?.term ?? '')
    const definition = cleanText(raw?.definition ?? '')
    if (!isUsableTerm(term) || !definition) continue
    const key = term.toLowerCase()
    if (byKey.has(key)) continue
    const entry: KeyTerm = { ...raw, term, definition }
    entry.id = makeKeyTermId(entry)
    raw.id = entry.id
    keyTermRegistry.set(entry.id, entry)
    byKey.set(key, entry)
    usable.push(entry)
  }
  if (!usable.length) return null

  const sorted = [...usable].sort((a, b) => b.term.length - a.term.length)
  const alternatives = sorted.map((entry) => {
    const term = entry.term
    const hasCjk = CJK_RE.test(term)
    const escaped = escapeRegExp(term)
    const prefix = !hasCjk && /^[\p{L}\p{N}]/u.test(term) ? '(?<![\\p{L}\\p{N}])' : ''
    const canPlural = !hasCjk && /[A-Za-z]$/.test(term) && !/[sxz]$/i.test(term)
    const plural = canPlural ? 's?' : ''
    const tail = !hasCjk ? '(?![\\p{L}\\p{N}])' : ''
    return `${prefix}${escaped}${plural}${tail}`
  })
  const regex = new RegExp(alternatives.join('|'), 'giu')

  const lookup = (matched: string): KeyTerm | undefined => {
    const lower = matched.toLowerCase()
    const direct = byKey.get(lower)
    if (direct) return direct
    if (lower.endsWith('s')) return byKey.get(lower.slice(0, -1))
    return undefined
  }

  return {
    split(text: string): KeyTermSegment[] {
      if (!text) return [{ text: '' }]
      const segments: KeyTermSegment[] = []
      let last = 0
      regex.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = regex.exec(text)) !== null) {
        if (!match[0].length) {
          regex.lastIndex++
          continue
        }
        if (match.index > last) segments.push({ text: text.slice(last, match.index) })
        const term = lookup(match[0])
        segments.push(term ? { text: match[0], term } : { text: match[0] })
        last = match.index + match[0].length
      }
      if (last < text.length) segments.push({ text: text.slice(last) })
      return segments.length ? segments : [{ text }]
    }
  }
}
