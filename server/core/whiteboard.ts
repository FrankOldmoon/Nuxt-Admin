/**
 * Whiteboard material host contract.
 *
 * The host owns term extraction, scoring/reranking and the provider registry;
 * business modules (doc, igclass, …) own their tables and register providers
 * through the server SDK. This keeps module database access inside modules and
 * lets every provider enforce its own visibility/permission rules.
 */

/** Business modules own their source kinds; the host only passes them through. */
export type WhiteboardSourceKind = string

export interface WhiteboardSource {
  kind: WhiteboardSourceKind
  title: string
  subtitle?: string
  /** Owning item id inside the source module, if any. */
  itemId?: number
}

export interface WhiteboardWidgetInteraction {
  selector: string
  label: string
  description?: string
  /** Authored narration for this control (from data-wb-say), if any. */
  authoredSay?: string
  /** Authored focus selector for this step (from data-wb-focus), if any. */
  authoredFocus?: string
}

export interface WhiteboardWidget {
  title: string
  html: string
  text: string
  interactions: WhiteboardWidgetInteraction[]
  /** Optional authored focus selector for the widget (data-wb-focus). */
  focusSelector?: string
}

export interface WhiteboardStepScript {
  click?: string
  focus?: string
  block?: number
  say: string
}

export interface WhiteboardQuiz {
  question: string
  options: string[]
  answerIndex: number
  explanation?: string
  itemId?: number
}

export interface WhiteboardMaterialHit {
  source: WhiteboardSource
  score: number
  excerpt: string
  widgets?: WhiteboardWidget[]
  authoredSteps?: WhiteboardStepScript[]
  authoredQuiz?: WhiteboardQuiz
  /** Document/section the hit came from (used for current-page boosts). */
  context?: { docId?: number, sectionId?: number }
  /** Which retrieval strategy produced the hit (diagnostics). */
  matchedBy?: string[]
}

export interface WhiteboardSearchActor {
  userId: number
  permissions?: readonly string[] | null
}

export interface WhiteboardSearchQuery {
  question: string
  terms: string[]
  pagePath?: string
  locale?: string
  actor: WhiteboardSearchActor
  /** Topic keywords from the previous whiteboard (helps follow-up questions). */
  previousTopics?: string[]
}

export interface WhiteboardProvider {
  id: string
  search: (query: WhiteboardSearchQuery) => Promise<WhiteboardMaterialHit[]>
}

const providers = new Map<string, WhiteboardProvider>()

/** Register (or replace) a whiteboard material provider. Modules call this at boot. */
export function registerWhiteboardProvider(provider: WhiteboardProvider): void {
  providers.set(provider.id, provider)
}

export function getWhiteboardProviders(): WhiteboardProvider[] {
  return [...providers.values()]
}

/* -------------------------------------------------------------------------- */
/* Query expansion & term helpers                                             */
/* -------------------------------------------------------------------------- */

/** Chinese study terms → English terms used by imported (English) course materials. */
export const ZH_EN_GLOSSARY: Record<string, string[]> = {
  集合: ['set', 'sets'],
  交集: ['intersection'],
  并集: ['union'],
  补集: ['complement'],
  子集: ['subset'],
  真子集: ['proper subset'],
  元素: ['element'],
  韦恩图: ['venn'],
  文氏图: ['venn'],
  空集: ['empty set'],
  全集: ['universal set'],
  函数: ['function'],
  定义域: ['domain'],
  值域: ['range'],
  反函数: ['inverse function'],
  复合函数: ['composite function'],
  图像: ['graph'],
  斜率: ['gradient'],
  导数: ['differentiation', 'derivative'],
  微分: ['differentiation'],
  积分: ['integration'],
  向量: ['vector'],
  矩阵: ['matrix'],
  概率: ['probability'],
  排列: ['permutation'],
  组合: ['combination'],
  统计: ['statistics'],
  平均数: ['mean'],
  中位数: ['median'],
  众数: ['mode'],
  方差: ['variance'],
  三角形: ['triangle'],
  四边形: ['quadrilateral'],
  圆: ['circle'],
  角: ['angle'],
  面积: ['area'],
  体积: ['volume'],
  周长: ['perimeter'],
  勾股定理: ['pythagoras'],
  三角函数: ['trigonometry'],
  正弦: ['sine'],
  余弦: ['cosine'],
  正切: ['tangent'],
  指数: ['indices', 'exponential'],
  对数: ['logarithm'],
  方程: ['equation'],
  不等式: ['inequality'],
  因式分解: ['factorise', 'factorisation'],
  二次方程: ['quadratic'],
  数列: ['sequence'],
  等差数列: ['arithmetic sequence'],
  等比数列: ['geometric sequence'],
  力学: ['mechanics'],
  速度: ['speed', 'velocity'],
  加速度: ['acceleration'],
  电路: ['circuit'],
  电流: ['current'],
  电压: ['voltage'],
  电阻: ['resistance'],
  细胞: ['cell'],
  光合作用: ['photosynthesis'],
  生态: ['ecosystem'],
  化学反应: ['chemical reaction'],
  化学键: ['chemical bond'],
  元素周期表: ['periodic table'],
  算法: ['algorithm'],
  递归: ['recursion'],
  排序: ['sorting'],
  链表: ['linked list'],
  栈: ['stack'],
  队列: ['queue'],
  树: ['tree']
}

const ZH_STOP_PHRASES = [
  '请问', '请帮我', '帮我', '给我', '我想知道', '想知道', '能不能', '可不可以', '可以', '请',
  '什么是', '是什么意思', '什么意思', '啥意思', '的意思', '意思', '是什么', '为什么', '怎么样', '怎么', '如何', '怎样',
  '解释一下', '解释', '讲解一下', '讲解', '讲一下', '讲讲', '说一下', '说说', '介绍一下', '介绍',
  '的区别', '区别', '关系和区别', '关系', '有哪些', '有什么', '举例说明', '举个例子', '举例',
  '这个', '那个', '这些', '那些', '一下', '关于', '有关', '对于',
  '我', '你', '他', '她', '它', '的', '了', '吗', '呢', '啊', '吧', '和', '与', '跟', '在', '中', '里', '是', '有', '用', '做', '能', '会', '要', '把'
]

const EN_STOP_WORDS = new Set([
  'what', 'is', 'are', 'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'and', 'or', 'with', 'about',
  'explain', 'explanation', 'meaning', 'mean', 'means', 'define', 'definition', 'please', 'tell', 'me', 'my',
  'how', 'does', 'do', 'can', 'could', 'would', 'should', 'you', 'i', 'we', 'they', 'it', 'this', 'that',
  'between', 'difference', 'why', 'when', 'where', 'which', 'show', 'give', 'example', 'examples', 'help',
  'teach', 'understand', 'learn', 'course', 'lesson', 'chapter', 'topic', 'question'
])

/** Extract searchable keywords from a natural-language question. */
export function extractSearchTerms(question: string): string[] {
  const raw = question.trim()
  if (!raw) return []
  const terms: string[] = []
  const push = (value: string) => {
    const term = value.trim()
    if (term.length < 2 || term.length > 48) return
    if (!terms.includes(term)) terms.push(term)
  }

  const english = raw.match(/[A-Za-z][A-Za-z0-9+#-]{1,}/g) ?? []
  for (const word of english) {
    if (!EN_STOP_WORDS.has(word.toLowerCase())) push(word)
  }
  const firstEnglish = english[0]?.toLowerCase()
  const secondEnglish = english[1]?.toLowerCase()
  if (firstEnglish && secondEnglish) push(`${firstEnglish} ${secondEnglish}`)

  let zh = raw.replace(/[A-Za-z0-9]+/g, ' ')
  for (const stop of ZH_STOP_PHRASES) zh = zh.replaceAll(stop, ' ')
  zh = zh.replace(/[，。！？、；：,.!?;:()[\]{}《》「」“”"'‘’\s]+/g, ' ')
  const pieces = zh.split(/\s+/).filter(piece => /[\u4e00-\u9fff]{2,}/.test(piece))
  for (const piece of pieces) {
    push(piece)
    const chunks = piece.split(/[的和与及或]/).filter(chunk => chunk.length >= 2)
    if (chunks.length > 1) chunks.forEach(push)
  }
  // Cross-language expansion: Chinese questions should still find English course content.
  for (const [zhKey, enTerms] of Object.entries(ZH_EN_GLOSSARY)) {
    if (raw.includes(zhKey)) enTerms.forEach(push)
  }
  if (!terms.length) push(raw.replace(/[？?！!。.，,]+$/g, '').slice(0, 24))
  return terms.slice(0, 16)
}

export function isAsciiOnly(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) > 0x7F) return false
  }
  return true
}

export interface TermSpec {
  kind: 'regex' | 'ilike'
  value: string
}

/** SQL parameter specs: full-word regex for English, substring ILIKE for CJK. */
export function termSpecs(terms: string[]): TermSpec[] {
  return terms.map((term) => {
    if (isAsciiOnly(term)) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return { kind: 'regex' as const, value: `\\m${escaped}(s|es|d|ed|ing)?\\M` }
    }
    const escapedLike = term.replace(/[\\%_]/g, m => `\\${m}`)
    return { kind: 'ilike' as const, value: `%${escapedLike}%` }
  })
}

/** Build `col ~* $1 OR col ILIKE $2 ...` conditions against a parameter list. */
export function buildOrConds(columns: string[], specs: TermSpec[]): string {
  const parts: string[] = []
  for (const column of columns) {
    specs.forEach((spec, index) => {
      parts.push(spec.kind === 'regex'
        ? `${column} ~* $${index + 1}`
        : `${column} ILIKE $${index + 1} ESCAPE '\\'`)
    })
  }
  return parts.join(' OR ')
}

export function termMatches(haystackLower: string, term: string): boolean {
  const t = term.toLowerCase()
  if (isAsciiOnly(t)) {
    const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`\\b${escaped}(s|es|d|ed|ing)?\\b`).test(haystackLower)
  }
  return haystackLower.includes(t)
}

export function scoreText(text: string, terms: string[], title = ''): number {
  const lower = text.toLowerCase()
  const lowerTitle = title.toLowerCase()
  let score = 0
  for (const term of terms) {
    const t = term.toLowerCase()
    if (termMatches(lowerTitle, term)) score += 8 + t.length
    if (termMatches(lower, term)) score += 2 + Math.min(4, t.length / 2)
  }
  return score
}

/** Character trigram Dice similarity (language-agnostic semantic-ish rerank signal). */
export function trigramSimilarity(a: string, b: string): number {
  const grams = (text: string): Map<string, number> => {
    const out = new Map<string, number>()
    const clean = text.toLowerCase().replace(/\s+/g, ' ').trim()
    if (clean.length < 2) return out
    if (clean.length === 2) {
      out.set(clean, 1)
      return out
    }
    for (let i = 0; i < clean.length - 2; i++) {
      const gram = clean.slice(i, i + 3)
      out.set(gram, (out.get(gram) ?? 0) + 1)
    }
    return out
  }
  const ga = grams(a)
  const gb = grams(b)
  if (!ga.size || !gb.size) return 0
  let overlap = 0
  let total = 0
  for (const count of ga.values()) total += count
  for (const count of gb.values()) total += count
  for (const [gram, count] of ga) {
    const other = gb.get(gram)
    if (other) overlap += Math.min(count, other)
  }
  return (2 * overlap) / total
}

/* -------------------------------------------------------------------------- */
/* Tiptap / HTML extraction helpers (shared by module providers)              */
/* -------------------------------------------------------------------------- */

export type TipNode = {
  type?: string
  attrs?: Record<string, unknown>
  content?: TipNode[]
  text?: string
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|section|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, '\'')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

export function nodeText(node: TipNode | null | undefined): string {
  if (!node) return ''
  if (node.type === 'text') return typeof node.text === 'string' ? node.text : ''
  if (node.type === 'mathInline') {
    const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : ''
    return latex ? `$${latex}$` : ''
  }
  if (node.type === 'mathBlock') {
    const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : ''
    return latex ? `$$${latex}$$` : ''
  }
  if (node.type === 'hardBreak') return '\n'
  if (Array.isArray(node.content)) return node.content.map(nodeText).join('')
  return ''
}

export function cleanInline(text: string): string {
  return text.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim()
}

/** Extract readable teaching content from a Tiptap document. */
export function extractTiptapText(content: Record<string, unknown> | null | undefined): string {
  if (!content) return ''
  const lines: string[] = []
  const visit = (node: TipNode | null | undefined) => {
    if (!node || typeof node !== 'object') return
    switch (node.type) {
      case 'heading': {
        const text = cleanInline(nodeText(node))
        if (text) lines.push(`## ${text}`)
        return
      }
      case 'paragraph': {
        const text = cleanInline(nodeText(node))
        if (text) lines.push(text)
        return
      }
      case 'blockquote': {
        const text = cleanInline(nodeText(node))
        if (text) lines.push(`> ${text}`)
        return
      }
      case 'bulletList':
      case 'orderedList': {
        const items = Array.isArray(node.content) ? node.content : []
        items.forEach((item, index) => {
          const text = cleanInline(nodeText(item))
          if (!text) return
          lines.push(node.type === 'orderedList' ? `${index + 1}. ${text}` : `- ${text}`)
        })
        return
      }
      case 'table': {
        const rows = Array.isArray(node.content) ? node.content : []
        for (const row of rows) {
          const cells = (Array.isArray(row.content) ? row.content : []).map(cell => cleanInline(nodeText(cell)))
          if (cells.some(Boolean)) lines.push(cells.join(' | '))
        }
        return
      }
      case 'mathBlock': {
        const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex.trim() : ''
        if (latex) lines.push(`$$\n${latex}\n$$`)
        return
      }
      case 'codeBlock': {
        const code = nodeText(node).trim()
        if (code) lines.push(`\`\`\`\n${code.slice(0, 600)}\n\`\`\``)
        return
      }
      case 'htmlBlock': {
        const html = typeof node.attrs?.html === 'string' ? node.attrs.html : ''
        const text = stripHtmlToText(html)
        if (text) lines.push(text)
        return
      }
      case 'igcseQuestion': {
        const note = typeof node.attrs?.note === 'string' ? node.attrs.note.trim() : ''
        if (note) lines.push(`练习：${note}`)
        return
      }
      case 'video':
      case 'image':
        return
      default: {
        if (Array.isArray(node.content)) node.content.forEach(visit)
      }
    }
  }
  const root = (content.content as TipNode[] | undefined) ?? []
  root.forEach(visit)
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

const EXPR_META: Record<string, { label: string, description: string }> = {
  union: { label: 'A ∪ B', description: 'union: every element in A or B or both' },
  inter: { label: 'A ∩ B', description: 'intersection: only the overlap in both A and B' },
  compA: { label: 'A′', description: 'complement of A: everything in ξ not in A' },
  compB: { label: 'B′', description: 'complement of B: everything in ξ not in B' },
  onlyA: { label: 'A ∩ B′', description: 'in A but not in B' },
  onlyB: { label: 'A′ ∩ B', description: 'in B but not in A' },
  outside: { label: '(A ∪ B)′', description: 'outside both A and B' },
  subset: { label: 'A ⊆ B', description: 'subset: every element of A is in B' },
  superset: { label: 'A ⊇ B', description: 'superset' }
}

export function extractWidgetTitle(html: string): string {
  const gxHeading = /<div[^>]*class=["'][^"']*\bgx-h\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(html)
  if (gxHeading?.[1]) {
    const text = stripHtmlToText(gxHeading[1])
    if (text) return text.slice(0, 140)
  }
  const heading = /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(html)
  if (heading?.[1]) {
    const text = stripHtmlToText(heading[1])
    if (text) return text.slice(0, 140)
  }
  const firstLine = stripHtmlToText(html).split('\n').find(line => line.trim())
  return (firstLine ?? 'Interactive widget').trim().slice(0, 140)
}

function attrValue(attrs: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(attrs)
  return match?.[2] ?? match?.[3]
}

export function extractWidgetInteractions(html: string): WhiteboardWidgetInteraction[] {
  const out: WhiteboardWidgetInteraction[] = []
  const seen = new Set<string>()
  const buttonRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi
  let match: RegExpExecArray | null
  while ((match = buttonRe.exec(html))) {
    const attrs = match[1] ?? ''
    const inner = match[2] ?? ''
    const dataAttrs = [...attrs.matchAll(/\b(data-[a-z0-9-]+)\s*=\s*["']([^"']+)["']/gi)]
    const preferred = dataAttrs.find(attr => /^data-(expr|pair|scenario|digit|step|mode|choice|option|case|item|index|target)$/i.test(attr[1] ?? ''))
    const attr = preferred ?? dataAttrs.find(a => !/^data-wb-/.test(a[1] ?? ''))
    if (!attr) continue
    const attrName = (attr[1] ?? '').toLowerCase()
    const attrVal = attr[2] ?? ''
    if (!attrVal) continue
    const escaped = attrVal.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    const selector = `button[${attrName}="${escaped}"]`
    if (seen.has(selector)) continue
    seen.add(selector)
    let label = ''
    let description = ''
    if (attrName === 'data-expr' && EXPR_META[attrVal]) {
      label = EXPR_META[attrVal]!.label
      description = EXPR_META[attrVal]!.description
    }
    if (!label) {
      const aria = attrValue(attrs, 'aria-label')
      label = aria?.trim() || stripHtmlToText(inner).replace(/\s+/g, ' ').trim() || attrVal
    }
    if (label.length > 80) label = label.slice(0, 80)
    const authoredSay = attrValue(attrs, 'data-wb-say')?.trim()
    const authoredFocusValue = attrValue(attrs, 'data-wb-focus')?.trim()
    out.push({
      selector,
      label,
      ...(description ? { description } : {}),
      ...(authoredSay ? { authoredSay } : {}),
      ...(authoredFocusValue ? { authoredFocus: authoredFocusValue } : {})
    })
  }
  return out
}

/** Extract embedded interactive HTML widgets from a Tiptap doc/block. */
export function extractHtmlWidgets(content: Record<string, unknown> | null | undefined): WhiteboardWidget[] {
  if (!content) return []
  const widgets: WhiteboardWidget[] = []
  const seen = new Set<string>()
  const visit = (node: TipNode | null | undefined) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'htmlBlock' && typeof node.attrs?.html === 'string') {
      const html = node.attrs.html.trim()
      if (html.length > 80 && !seen.has(html)) {
        seen.add(html)
        const title = extractWidgetTitle(html)
        const focusTag = /<[a-z0-9]+\b[^>]*\bdata-wb-focus\s*=\s*["'][^"']+["'][^>]*>/i.exec(html)
        const focusSelector = focusTag ? attrValue(focusTag[0], 'data-wb-focus') : undefined
        widgets.push({
          title,
          html,
          text: stripHtmlToText(html).slice(0, 4000),
          interactions: extractWidgetInteractions(html),
          ...(focusSelector ? { focusSelector } : {})
        })
      }
    }
    if (Array.isArray(node.content)) node.content.forEach(visit)
  }
  visit(content as TipNode)
  return widgets
}

/**
 * Pick an authored whiteboard script for a widget from section metadata.
 * Shape: `meta.narration.whiteboard.widgets[<data-gx-widget id | widget title | "*">]`.
 */
export function pickAuthoredWidgetPlan(
  narration: Record<string, unknown> | null | undefined,
  widget: WhiteboardWidget,
  sectionTitle?: string
): { steps?: WhiteboardStepScript[], quiz?: WhiteboardQuiz } | null {
  const wb = narration && typeof narration.whiteboard === 'object' && narration.whiteboard
    ? narration.whiteboard as Record<string, unknown>
    : null
  if (!wb) return null
  const widgets = wb.widgets && typeof wb.widgets === 'object' && wb.widgets
    ? wb.widgets as Record<string, unknown>
    : null
  if (!widgets) return null
  const html = widget.html
  const widgetId = /data-gx-widget=["']([^"']+)["']/i.exec(html)?.[1]
  const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const candidates = [widgetId, widgetId?.replace(/^w-/, ''), widget.title, sectionTitle, '*', 'default']
    .filter((v): v is string => !!v)
  let plan: Record<string, unknown> | undefined
  for (const key of candidates) {
    if (widgets[key] && typeof widgets[key] === 'object') {
      plan = widgets[key] as Record<string, unknown>
      break
    }
  }
  if (!plan) {
    const widgetTitle = normalize(widget.title)
    for (const [key, value] of Object.entries(widgets)) {
      if (!value || typeof value !== 'object') continue
      const nk = normalize(key)
      if (nk && widgetTitle && (widgetTitle.includes(nk) || nk.includes(widgetTitle))) {
        plan = value as Record<string, unknown>
        break
      }
    }
  }
  if (!plan) return null
  const rawSteps = Array.isArray(plan.steps) ? plan.steps : []
  const steps: WhiteboardStepScript[] = []
  for (const item of rawSteps) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Record<string, unknown>
    const say = typeof obj.say === 'string' ? obj.say.trim() : ''
    if (!say) continue
    steps.push({
      ...(typeof obj.click === 'string' && obj.click.trim() ? { click: obj.click.trim() } : {}),
      ...(typeof obj.focus === 'string' && obj.focus.trim() ? { focus: obj.focus.trim() } : {}),
      say
    })
  }
  const rawQuiz = plan.quiz && typeof plan.quiz === 'object' ? plan.quiz as Record<string, unknown> : null
  let quiz: WhiteboardQuiz | undefined
  if (rawQuiz && typeof rawQuiz.question === 'string' && Array.isArray(rawQuiz.options)) {
    const options = rawQuiz.options.filter((o): o is string => typeof o === 'string').slice(0, 4)
    const answerIndex = Number(rawQuiz.answerIndex)
    if (options.length >= 2 && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < options.length) {
      quiz = {
        question: rawQuiz.question,
        options,
        answerIndex,
        ...(typeof rawQuiz.explanation === 'string' ? { explanation: rawQuiz.explanation } : {})
      }
    }
  }
  return { ...(steps.length ? { steps } : {}), ...(quiz ? { quiz } : {}) }
}

/** Build authored steps from explicit `data-wb-say` attributes on widget buttons. */
export function widgetAuthoredSteps(widget: WhiteboardWidget): WhiteboardStepScript[] {
  const steps: WhiteboardStepScript[] = []
  for (const interaction of widget.interactions) {
    if (!interaction.authoredSay) continue
    steps.push({
      click: interaction.selector,
      ...(interaction.authoredFocus || widget.focusSelector
        ? { focus: interaction.authoredFocus || widget.focusSelector }
        : {}),
      say: interaction.authoredSay
    })
  }
  return steps
}

/* -------------------------------------------------------------------------- */
/* Cross-provider search & hybrid rerank                                      */
/* -------------------------------------------------------------------------- */

function sourceKey(hit: WhiteboardMaterialHit): string {
  return `${hit.source.kind}:${hit.source.title}:${hit.source.subtitle ?? ''}`
}

/** Blend lexical score + trigram similarity + context boosts; mutate `score`. */
export function rerankHits(
  hits: WhiteboardMaterialHit[],
  query: WhiteboardSearchQuery
): WhiteboardMaterialHit[] {
  const question = query.question.trim()
  const contextTerms = [...query.terms, ...(query.previousTopics ?? [])].filter(Boolean)
  const pageDocId = query.pagePath ? /\/doc\/(\d+)/.exec(query.pagePath)?.[1] : undefined
  const pageSectionId = query.pagePath ? /\/doc\/\d+\/(\d+)/.exec(query.pagePath)?.[1] : undefined

  const reranked = hits.map((hit) => {
    const matchedBy = new Set(hit.matchedBy ?? [])
    const corpus = `${hit.source.title}\n${hit.source.subtitle ?? ''}\n${hit.excerpt}`
    const trigramTitle = trigramSimilarity(question, `${hit.source.title} ${hit.source.subtitle ?? ''}`)
    const trigramBody = trigramSimilarity(question, hit.excerpt.slice(0, 800))
    let score = hit.score
    const trigramBoost = trigramTitle * 14 + trigramBody * 8
    if (trigramBoost > 1) {
      score += trigramBoost
      matchedBy.add('trigram')
    }
    // Current-page boosts: when reading a doc/chapter, prefer that chapter.
    if (pageDocId && hit.context?.docId != null && String(hit.context.docId) === pageDocId) {
      score += 6
      matchedBy.add('context')
    }
    if (pageSectionId && hit.context?.sectionId != null && String(hit.context.sectionId) === pageSectionId) {
      score += 8
      matchedBy.add('context')
    }
    // Widget richness is a signal that the material can be demonstrated directly.
    if (hit.widgets?.length) {
      score += 3
      matchedBy.add('widget')
    }
    if (hit.authoredSteps?.length) {
      score += 10
      matchedBy.add('authored')
    }
    // Every previous-board topic term that appears gives follow-up questions a boost.
    for (const topic of query.previousTopics ?? []) {
      if (topic && corpus.toLowerCase().includes(topic.toLowerCase())) {
        score += 2.5
        matchedBy.add('follow-up')
      }
    }
    void contextTerms
    return { ...hit, score, matchedBy: [...matchedBy] }
  })

  reranked.sort((a, b) => b.score - a.score)
  const best = reranked[0]?.score ?? 0
  const minScore = Math.max(4, best * 0.45)
  const seen = new Set<string>()
  const out: WhiteboardMaterialHit[] = []
  for (const hit of reranked) {
    if (hit.score < minScore) continue
    const key = sourceKey(hit)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(hit)
  }
  return out
}

/** Run all registered module providers, merge and rerank hits. */
export async function searchWhiteboardMaterials(
  query: WhiteboardSearchQuery,
  limit = 3
): Promise<{ hits: WhiteboardMaterialHit[], providerErrors: string[] }> {
  const list = getWhiteboardProviders()
  const providerErrors: string[] = []
  if (!list.length || !query.terms.length) return { hits: [], providerErrors }
  const settled = await Promise.allSettled(list.map(async provider => provider.search(query)))
  const collected: WhiteboardMaterialHit[] = []
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      collected.push(...result.value)
    } else {
      const id = list[index]?.id ?? 'unknown'
      providerErrors.push(id)
      console.warn(`[whiteboard] provider ${id} failed:`, result.reason instanceof Error ? result.reason.message : result.reason)
    }
  })
  return { hits: rerankHits(collected, query).slice(0, limit), providerErrors }
}
