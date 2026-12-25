/**
 * POST /api/whiteboard/generate
 *
 * Digital-human whiteboard generator:
 *   1. searches course knowledge through module-registered providers (the host
 *      never touches module tables directly; providers enforce permissions),
 *      using hybrid retrieval (lexical + glossary + trigram rerank + context);
 *   2. when a matching course interactive HTML widget exists, reuses the
 *      ORIGINAL widget and prefers an authored step script (teacher assets or
 *      `data-wb-say` attributes) before falling back to the chat LLM;
 *   3. otherwise shows original course text (narrated by the LLM) or asks the
 *      LLM to generate a new whiteboard as a last resort;
 *   4. always returns a short check question (`quiz`) to close the learning loop.
 */
import { createError, readBody } from 'h3'
import type { PublicUser } from '~/types/auth'
import type {
  WhiteboardBlock,
  WhiteboardBlockType,
  WhiteboardData,
  WhiteboardQuiz,
  WhiteboardStep
} from '~/types/whiteboard'
import {
  enforceRateLimit,
  extractSearchTerms,
  requireUser,
  searchWhiteboardMaterials,
  type WhiteboardMaterialHit,
  type WhiteboardWidget
} from '~~/server/sdk'
import { runLlmChatSync } from '~~/server/utils/llm'
import { enforceCourseAiAccess } from '~~/server/utils/courseGate'

interface PreviousWhiteboardAction {
  type?: string
  block?: number
  label?: string
  selector?: string
  detail?: string
  region?: { x?: number, y?: number, w?: number, h?: number }
  state?: string
}

interface PreviousWhiteboardContext {
  title?: string
  subtitle?: string
  question?: string
  mode?: string
  blocks?: Array<{ index?: number, type?: string, caption?: string, text?: string }>
  actions?: PreviousWhiteboardAction[]
}

interface GenerateRequest {
  question?: string
  pagePath?: string
  locale?: string
  history?: Array<{ role?: string, text?: string }>
  whiteboard?: PreviousWhiteboardContext
}

const ALLOWED_TYPES = new Set<WhiteboardBlockType>(['markdown', 'katex', 'svg', 'html'])
const MAX_BLOCKS = 5
const MAX_BLOCK_CHARS = 60_000

const GENERATED_SYSTEM_PROMPT = `你是一位擅长设计课堂白板的学科老师，你的白板讲解会由一位数字人老师用语音讲给学生听。
请只输出一个合法的 JSON 对象，不要输出 Markdown 代码围栏，也不要输出任何额外说明文字。

JSON 结构必须严格符合：
{
  "title": "白板标题（简短）",
  "subtitle": "一句话副标题（可选，可为空字符串）",
  "blocks": [
    { "type": "markdown", "content": "Markdown 文本", "caption": "可选小标题" },
    { "type": "katex", "content": "纯 LaTeX 公式（不要加 $ 符号）", "caption": "可选小标题" },
    { "type": "svg", "content": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 520 300\\">...</svg>", "caption": "可选小标题" },
    { "type": "html", "content": "自包含的 HTML 片段（可含 style 和 script）", "caption": "可选小标题" }
  ],
  "steps": [
    { "block": 0, "say": "讲解 block 0 的口语讲解" }
  ],
  "quiz": {
    "question": "一道考查本节核心概念的选择题",
    "options": ["选项A", "选项B", "选项C", "选项D"],
    "answerIndex": 0,
    "explanation": "为什么选这个答案"
  },
  "narration": "把 steps 合并起来的完整讲解词（纯文本）",
  "usedCourseMaterial": false
}

严格要求：
1. 使用用户提问的语言（中文提问用中文，英文提问用英文），白板可见文字、subtitle、steps、quiz 都使用同一语言。
2. 若提供了【课程资料检索结果】，当它们与问题相关时必须优先采用其中的知识、术语、符号和例题；资料不足或无关时，再结合你自己准确掌握的标准学科知识补充生成。
3. 白板内容要少而精：2-4 个 blocks，适合一屏白板展示。
   - markdown：核心定义、要点、步骤或小例子，可用行内公式 $...$，避免长篇大论。
   - katex：只放最核心的一条公式（纯 LaTeX，不要 $ 包裹）。
   - svg：当示意图能帮助理解时使用，必须是完整独立的 <svg viewBox="0 0 520 300">，无脚本、无外链，线条有手绘感（stroke-linecap="round" stroke-linejoin="round"），标注清晰。
   - html：当互动演示能显著帮助理解时使用；完全自包含，不引用外部脚本/样式/图片/字体/网络请求，在约 560x320 的 iframe 里自适应。
4. steps：3-5 步，按白板 blocks 从上到下的顺序讲解；每一步只讲白板上实际显示的内容。
   - 每个 step 必须带 block 字段，值为它正在讲解的 blocks 数组下标（从 0 开始），数字人会高亮圈住对应 block；下标必须有效且按顺序推进。
   - steps 中说到的定义、例子、公式、数字必须与 blocks 中出现的完全一致。
   - 严禁在语音讲解中另外举白板上没有的例子，也不要补充白板之外的额外知识点。
   - steps 的 say 是纯口语文本，不要出现 Markdown 符号、LaTeX 命令或 HTML 标签，公式读成自然语言。
5. quiz：1 道 4 选项单选题，只考查白板上讲到的内容，答案必须唯一且正确；提供简短解析。
6. JSON 字符串中的换行、引号必须正确转义；只输出 JSON。`

const WIDGET_NARRATION_SYSTEM_PROMPT = `你是一位课堂讲解设计老师。白板上会直接嵌入课程里的原始英文互动组件（HTML），数字人老师需要边操作边用指定语言讲解它。
请只输出一个合法的 JSON 对象，不要输出 Markdown 代码围栏或额外说明：
{
  "subtitle": "一句简短副标题，说明这个互动展示什么",
  "steps": [
    {
      "click": "互动控件选择器（必须逐字来自给定列表，可为空字符串）",
      "focus": "高亮圈住区域的选择器（必须逐字来自可用控件或可高亮区域列表，可为空字符串）",
      "say": "数字人在这步点击之后要说的口语讲解"
    }
  ],
  "quiz": {
    "question": "一道考查这个互动组件的单选题",
    "options": ["选项A", "选项B", "选项C", "选项D"],
    "answerIndex": 0,
    "explanation": "为什么选这个答案"
  }
}

严格要求：
1. 白板显示的是课程原始英文互动组件，不要重写、翻译、重新生成白板内容或 HTML；你只编排“点击 + 引导光标 + 高亮 + 讲解”步骤和一道检查题。
2. 讲解语言必须使用指定的【讲解语言】；控件英文标签和学科术语可以保留英文辅助，但句子要自然口语化；公式符号读成口语（如 A 交 B、A union B）。
3. 必须围绕该组件实际显示的内容讲解，禁止编造组件或课程资料里没有的例子、数据或结论。只有资料里出现的例子才可以引用。
4. 每个 step 的执行顺序是：先点击 click 选择器（如果有），再让数字人说 say。因此 say 必须解释点击之后画面中高亮/显示的结果。
5. 如果学生问的是某个具体运算（例如交集 intersection、并集 union、补集 complement），第一步就必须点击对应控件并解释；随后至少再点击一个相关控件做对比或补充。
6. 3-5 个 steps；每个 say 1-2 句短句（中文不超过 80 字 / 英文不超过 45 词），像老师对着一对一学生说话；不要出现 Markdown、LaTeX 命令、HTML 标签，也不要说“点击了按钮”这类机械描述。
7. click 只能从【可用控件】列表中逐字选择 selector，绝不能编造；不需要点击的总结步骤把 click 设为空字符串。
8. 每个 step 都必须填写 focus，用于在白板上用高亮框圈住正在讲解的区域：优先从【可高亮区域】中选取，也可选择当前控件；不要编造列表之外的 selector。
9. quiz：1 道 4 选项单选题，答案必须根据组件真实行为确定；提供简短解析。
10. subtitle、steps 的 say、quiz 都用【讲解语言】输出。`

const COURSE_TEXT_NARRATION_SYSTEM_PROMPT = `你是一位课堂讲解设计老师。白板上已经直接展示了课程里的原始资料（可能是英文原文）。请为学生设计数字人老师的口头讲解步骤和一道检查题。
请只输出一个合法的 JSON 对象，不要输出 Markdown 代码围栏或额外说明：
{
  "subtitle": "一句简短副标题，说明讲解主题",
  "steps": [
    { "block": 0, "say": "数字人的一句口语讲解" }
  ],
  "quiz": {
    "question": "一道考查白板资料的单选题",
    "options": ["选项A", "选项B", "选项C", "选项D"],
    "answerIndex": 0,
    "explanation": "为什么选这个答案"
  }
}
严格要求：
1. 只能讲解白板上已经出现的资料内容，按白板从上到下的顺序讲解；严禁补充资料中没有的例子、数据或结论。
   每个 step 必须带 block 字段（正在讲解的资料 block 下标，从 0 开始），数字人会高亮圈住对应资料区域。
2. 讲解语言使用指定的【讲解语言】；白板上的英文术语、符号可以保留并辅助解释。
3. 3-5 个 steps，每个 say 1-2 句短句（中文不超过 80 字 / 英文不超过 45 词）。
4. say 是纯口语文本，不要出现 Markdown 符号、LaTeX 命令或 HTML 标签；公式符号读成自然口语。
5. quiz：1 道 4 选项单选题，只考查白板资料中的内容，答案必须唯一且正确。
6. subtitle、steps 的 say、quiz 都用【讲解语言】输出。`

function buildPreviousBoardContext(raw: PreviousWhiteboardContext | undefined): string {
  if (!raw || typeof raw !== 'object') return ''
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 100) : ''
  const question = typeof raw.question === 'string' ? raw.question.trim().slice(0, 300) : ''
  const blocks = Array.isArray(raw.blocks) ? raw.blocks.slice(0, 5) : []
  if (!title && !blocks.length) return ''
  const lines = ['【上一轮白板与学生操作（供理解学生追问）】']
  if (title) lines.push(`上一轮白板标题：${title}`)
  if (question) lines.push(`上一轮学生问题：${question}`)
  if (raw.mode) {
    const modeLabel = raw.mode === 'course-widget'
      ? '课程原始互动组件'
      : raw.mode === 'course-text'
        ? '课程原文资料'
        : 'AI 生成白板'
    lines.push(`白板类型：${modeLabel}`)
  }
  if (blocks.length) {
    lines.push('白板内容摘要：')
    blocks.forEach((block, index) => {
      const idx = Number.isInteger(Number(block.index)) ? Number(block.index) : index
      const caption = typeof block.caption === 'string' ? block.caption.trim().slice(0, 80) : ''
      const text = typeof block.text === 'string' ? block.text.trim().replace(/\s+/g, ' ').slice(0, 180) : ''
      lines.push(`- block ${idx}（${block.type || 'unknown'}${caption ? `，${caption}` : ''}）${text ? `：${text}` : ''}`)
    })
  }
  const actions = Array.isArray(raw.actions) ? raw.actions.slice(-12) : []
  if (actions.length) {
    lines.push('学生刚在白板上的操作（按时间顺序）：')
    actions.forEach((action) => {
      const label = typeof action.label === 'string' ? action.label.slice(0, 80) : ''
      const detail = typeof action.detail === 'string' ? action.detail.slice(0, 260) : ''
      const state = typeof action.state === 'string' ? action.state.slice(0, 180) : ''
      const suffix = state ? `；操作后组件状态：${state}` : ''
      if (action.type === 'block-click') {
        lines.push(`- 点击：${detail || `点击了白板第 ${(Number(action.block) || 0) + 1} 块《${label}》`}`)
      } else if (action.type === 'widget-click' || action.type === 'widget-change') {
        lines.push(`- 操作互动组件：${detail || `操作了「${label}」`}${action.selector ? `（${action.selector}）` : ''}${suffix}`)
      } else if (action.type === 'draw') {
        const r = action.region
        const regionText = r && typeof r.w === 'number' && typeof r.h === 'number'
          ? `，标记范围约为白板的 x ${Math.round((r.x ?? 0) * 100)}%、y ${Math.round((r.y ?? 0) * 100)}%、宽 ${Math.round(r.w * 100)}%、高 ${Math.round(r.h * 100)}%`
          : ''
        lines.push(`- 手绘标记：${detail || `在《${label}》上画了标记`}${regionText}`)
      } else if (action.type === 'draw-clear') {
        lines.push('- 清除了手绘标记')
      }
    })
    lines.push('要求：学生的追问很可能在指白板上的内容或他刚才点击/圈画的地方；讲解时必须先明确回应该操作（例如“你刚才圈出的/点击的是……”），再结合白板继续讲解；不要忽略学生的操作，也不要编造看不见的操作。')
  } else {
    lines.push('（学生还没有在白板上点击或绘制，可能是在追问当前白板内容，请结合以上白板摘要回答。）')
  }
  return lines.join('\n').slice(0, 2600)
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  let text = raw.trim()
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  const candidate = text.slice(start, end + 1)
  try {
    return JSON.parse(candidate) as Record<string, unknown>
  } catch {
    try {
      return JSON.parse(candidate.replace(/,\s*([}\]])/g, '$1')) as Record<string, unknown>
    } catch {
      return null
    }
  }
}

async function callLlmJson(
  systemPrompt: string,
  userPrompt: string,
  options: { maxTokens: number, timeoutMs: number }
): Promise<{ parsed: Record<string, unknown> | null, raw: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs)
  try {
    const raw = await runLlmChatSync({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.35,
      maxTokens: options.maxTokens,
      // Keep latency low when the provider supports disabling chain-of-thought.
      extraBody: { thinking: { type: 'disabled' } },
      signal: controller.signal
    })
    return { parsed: extractJsonObject(raw), raw }
  } catch (error) {
    console.warn('[whiteboard] LLM call failed:', error instanceof Error ? error.message : error)
    return { parsed: null, raw: '' }
  } finally {
    clearTimeout(timer)
  }
}

function sanitizeSvg(input: string): string {
  const match = /<svg[\s\S]*?<\/svg>/i.exec(input)
  if (!match) return ''
  return match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*["']\s*(?:https?:)?\/\//gi, 'href="#disabled"')
    .slice(0, MAX_BLOCK_CHARS)
}

function sanitizeHtml(input: string): string {
  let html = input.trim()
  const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html)
  if (bodyMatch) html = bodyMatch[1] ?? ''
  html = html
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*>/gi, '')
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/<(iframe|object|embed|form)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|base)\b[^>]*\/?>/gi, '')
    .replace(/<script\b[^>]*\bsrc\s*=\s*["'][^"']*["'][^>]*>\s*<\/script>/gi, '')
    .replace(/@import\s+(?:url\()?["']?[^;]+/gi, '')
    .replace(/url\(\s*["']?(?:https?:)?\/\/[^)]+\)/gi, 'none')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .slice(0, MAX_BLOCK_CHARS)
  return html
}

function toBlock(raw: unknown): WhiteboardBlock | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Record<string, unknown>
  const type = String(item.type ?? '').trim().toLowerCase() as WhiteboardBlockType
  if (!ALLOWED_TYPES.has(type)) return null
  let content = typeof item.content === 'string' ? item.content.trim() : ''
  if (!content) return null
  if (type === 'svg') content = sanitizeSvg(content)
  else if (type === 'html') content = sanitizeHtml(content)
  else content = content.slice(0, 8000)
  if (!content) return null
  const caption = typeof item.caption === 'string' && item.caption.trim()
    ? item.caption.trim().slice(0, 120)
    : undefined
  return { type, content, ...(caption ? { caption } : {}) }
}

function plainText(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>]+/g, '')
    .replace(/\$+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function splitNarration(text: string): string[] {
  const clean = plainText(text)
  if (!clean) return []
  const parts = clean
    .split(/(?<=[。！？!?])|(?<=[.])\s+/)
    .map(part => part.trim())
    .filter(Boolean)
  return parts.length ? parts : [clean]
}

function normalizeQuiz(raw: unknown, itemId?: number): WhiteboardQuiz | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const question = typeof obj.question === 'string' ? plainText(obj.question).slice(0, 300) : ''
  const options = (Array.isArray(obj.options) ? obj.options : [])
    .filter((o): o is string => typeof o === 'string')
    .map(o => plainText(o).slice(0, 160))
    .filter(Boolean)
    .slice(0, 4)
  const answerIndex = Number(obj.answerIndex)
  if (!question || options.length < 2 || !Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) {
    return undefined
  }
  const explanation = typeof obj.explanation === 'string' ? plainText(obj.explanation).slice(0, 300) : ''
  return {
    question,
    options,
    answerIndex,
    ...(explanation ? { explanation } : {}),
    ...(itemId ? { itemId } : {})
  }
}

interface NormalizeStepOptions {
  clickSelectors?: Set<string>
  focusSelectors?: Set<string>
  blockCount?: number
  /** Authored scripts are trusted even when selectors are outside discovered lists. */
  trustSelectors?: boolean
}

function normalizeSteps(raw: unknown, options: NormalizeStepOptions = {}): WhiteboardStep[] {
  const list = Array.isArray(raw) ? raw : []
  const steps: WhiteboardStep[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Record<string, unknown>
    const say = typeof obj.say === 'string' ? plainText(obj.say).slice(0, 600) : ''
    if (!say) continue
    let click = typeof obj.click === 'string' ? obj.click.trim() : ''
    if (click && !options.trustSelectors && (!options.clickSelectors || !options.clickSelectors.has(click))) click = ''
    let focus = typeof obj.focus === 'string' ? obj.focus.trim() : ''
    if (focus && !options.trustSelectors && (!options.focusSelectors || !options.focusSelectors.has(focus))) focus = ''
    const rawBlock = Number(obj.block)
    const block = options.blockCount && Number.isInteger(rawBlock) && rawBlock >= 0 && rawBlock < options.blockCount
      ? rawBlock
      : undefined
    steps.push({
      ...(click ? { click } : {}),
      ...(focus ? { focus } : {}),
      ...(typeof block === 'number' ? { block } : {}),
      say
    })
  }
  const trimmed = steps.slice(0, 8)
  if (options.blockCount && options.blockCount > 0) {
    trimmed.forEach((step, index) => {
      if (typeof step.block === 'number') return
      step.block = Math.min(options.blockCount! - 1, Math.floor((index * options.blockCount!) / Math.max(1, trimmed.length)))
    })
  }
  return trimmed
}

interface FocusRegion {
  selector: string
  label: string
}

/** Discover visible regions inside a course widget that can be outlined while explaining. */
function extractFocusRegions(html: string): FocusRegion[] {
  const regions: FocusRegion[] = []
  const seen = new Set<string>()
  const add = (selector: string, label: string) => {
    if (!selector || seen.has(selector)) return
    seen.add(selector)
    regions.push({ selector, label })
  }
  const widgetId = /data-gx-widget=["']([^"']+)["']/i.exec(html)
  if (widgetId?.[1]) add(`[data-gx-widget="${widgetId[1]}"]`, '整个互动区域')
  const tagRe = /<(svg|div|section|article|canvas|table|p|output)\b[^>]*\bid=["']([^"']+)["'][^>]*>/gi
  let match: RegExpExecArray | null
  while ((match = tagRe.exec(html))) {
    const tag = (match[1] ?? '').toLowerCase()
    const id = match[2] ?? ''
    if (!id || /^(katex|hf-)/i.test(id)) continue
    if (/^(rOnly|rOutside|rClip)/.test(id)) continue
    const lower = id.toLowerCase()
    let label = id
    if (tag === 'svg' || /svg|diagram|chart|graph|venn|canvas|figure/i.test(lower)) label = '图示/图表区域'
    else if (/out|result|output|feedback|answer|msg/i.test(lower)) label = '结果显示区域'
    else if (/btns|control|toolbar/i.test(lower)) label = '按钮控件区'
    add(`#${id}`, label)
  }
  return regions.slice(0, 8)
}

function pickDefaultFocus(regions: FocusRegion[]): string | undefined {
  return regions.find(region => region.label.includes('图示'))?.selector
    ?? regions.find(region => region.selector.toLowerCase().includes('svg'))?.selector
    ?? regions.find(region => region.label.includes('互动'))?.selector
    ?? regions[0]?.selector
}

function cleanWidgetTitle(title: string): string {
  const cleaned = title.replace(/^[^\p{L}\p{N}]+/u, '').trim()
  return (cleaned || title).slice(0, 90)
}

function trimChars(text: string, max: number): string {
  const clean = text.trim()
  if (clean.length <= max) return clean
  return `${clean.slice(0, max).trimEnd()}\n…`
}

function fallbackWidgetSteps(widget: WhiteboardWidget, language: string, question: string, defaultFocus?: string): WhiteboardStep[] {
  const zh = language !== 'English'
  const pickOrder = /union|并集/i.test(question) && !/intersection|交集/i.test(question)
    ? ['union', 'inter', 'compA', 'compB']
    : ['inter', 'union', 'compA', 'compB']
  const ordered = [...widget.interactions].sort((a, b) => {
    const ai = pickOrder.findIndex(key => a.selector.includes(key))
    const bi = pickOrder.findIndex(key => b.selector.includes(key))
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi)
  }).slice(0, 4)
  if (ordered.length) {
    return ordered.map(interaction => ({
      click: interaction.selector,
      ...(defaultFocus ? { focus: defaultFocus } : {}),
      say: zh
        ? `请看 ${interaction.label}${interaction.description ? `：${interaction.description}` : ''}。画面中蓝色高亮的部分就是它的结果。`
        : `Look at ${interaction.label}${interaction.description ? `: ${interaction.description}` : ''}. The blue highlighted region shows the result.`
    }))
  }
  const snippets = splitNarration(widget.text || widget.title).slice(0, 3)
  return (snippets.length ? snippets : [widget.title]).map(say => ({
    ...(defaultFocus ? { focus: defaultFocus } : {}),
    say
  }))
}

function resolveLanguage(question: string, locale: string): { narration: string, generated: string } {
  const cjk = /[\u4e00-\u9fff]/.test(question) || /^zh/i.test(locale)
  if (!cjk) return { narration: 'English', generated: 'English' }
  const traditional = /zh-tw|zh-hant/i.test(locale) && !/简体/.test(locale)
  const label = traditional ? '繁體中文' : '简体中文'
  return { narration: label, generated: label }
}

export default defineEventHandler(async (event): Promise<WhiteboardData> => {
  const ctx = await requireUser(event)
  const user = ctx.user as unknown as PublicUser
  if (!user.isActive || (user as { deletedAt?: Date | null }).deletedAt) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Account is disabled or deleted' })
  }
  await enforceRateLimit(event, { keyPrefix: 'whiteboard-generate', max: 30, windowMs: 60_000 })

  let body: GenerateRequest
  try {
    body = await readBody(event) as GenerateRequest
  } catch {
    throw createError({ statusCode: 400, message: 'Invalid JSON body' })
  }
  const pagePath = typeof body.pagePath === 'string' ? body.pagePath.slice(0, 300) : undefined
  const locale = typeof body.locale === 'string' ? body.locale.slice(0, 20) : ''

  // Paywall: the AI teacher may only be used on chapters the learner may read.
  // Checked before anything else in the body is validated or sent to the LLM.
  await enforceCourseAiAccess({ userId: Number(user.id), pagePath })

  const question = typeof body.question === 'string' ? body.question.trim().slice(0, 600) : ''
  if (!question) {
    throw createError({ statusCode: 400, message: 'question is required' })
  }

  const recentHistory = Array.isArray(body.history)
    ? body.history
        .filter(item => item && typeof item.text === 'string' && item.text.trim())
        .slice(-6)
        .map(item => `${item.role === 'assistant' ? '老师' : '学生'}：${item.text!.trim().slice(0, 300)}`)
        .join('\n')
    : ''

  const language = resolveLanguage(question, locale)
  const previousBoardContext = buildPreviousBoardContext(body.whiteboard)
  // Follow-up questions ("what does this circled part mean?") carry little
  // subject matter on their own, so anchor retrieval to the previous board's
  // title/question and real material captions (not the generic narration subtitle).
  const previousTopics = body.whiteboard
    ? extractSearchTerms([
        body.whiteboard.title ?? '',
        body.whiteboard.question ?? '',
        ...(Array.isArray(body.whiteboard.blocks)
          ? body.whiteboard.blocks.slice(0, 3).map(b => (b.caption && b.caption !== body.whiteboard?.title ? b.caption : '') ?? '')
          : [])
      ].filter(Boolean).join(' '))
    : []
  const retrievalQuery = previousTopics.length ? `${question} ${previousTopics.join(' ')}` : question
  const terms = extractSearchTerms(retrievalQuery)
  const { hits } = await searchWhiteboardMaterials({
    question,
    terms,
    pagePath,
    locale,
    actor: { userId: user.id, permissions: ctx.permissions ?? [] },
    previousTopics
  })

  // ---- Mode 1: directly embed a matching original course interactive widget ----
  const widgetCandidates: Array<{ widget: WhiteboardWidget, hit: WhiteboardMaterialHit, authoredMatch: boolean }> = []
  for (const hit of hits) {
    const authored = hit.authoredSteps ?? []
    for (const widget of hit.widgets ?? []) {
      const authoredMatch = authored.length > 0 && authored.some(step =>
        !!step.click && (widget.interactions.some(item => item.selector === step.click) || widget.html.includes(step.click))
      )
      widgetCandidates.push({ widget, hit, authoredMatch })
    }
  }
  const chosenWidget = widgetCandidates.find(item => item.authoredMatch)
    ?? widgetCandidates.find(item => item.widget.interactions.length > 0)
    ?? widgetCandidates[0]
  if (chosenWidget) {
    const { widget, hit } = chosenWidget
    const allowed = new Set(widget.interactions.map(item => item.selector))
    const regions = extractFocusRegions(widget.html)
    const focusAllowed = new Set([...allowed, ...regions.map(region => region.selector)])
    const defaultFocus = pickDefaultFocus(regions) ?? widget.interactions[0]?.selector

    // Authored script assets win over LLM narration (teacher meta or data-wb-say).
    const authoredSteps = chosenWidget.authoredMatch && hit.authoredSteps?.length
      ? normalizeSteps(hit.authoredSteps, { trustSelectors: true })
      : []
    const authoredQuiz = hit.authoredQuiz
    let steps: WhiteboardStep[]
    let quiz: WhiteboardQuiz | undefined
    let scriptSource: 'authored' | 'generated' = 'authored'
    let subtitle: string

    if (authoredSteps.length) {
      steps = authoredSteps.map(step => step.focus ? step : { ...step, focus: defaultFocus })
      if (defaultFocus) steps = steps.map(step => step.focus ? step : { ...step, focus: defaultFocus })
      quiz = authoredQuiz
      subtitle = language.narration === 'English'
        ? 'Authored walkthrough of the course interactive widget.'
        : '按课程预设脚本操作并讲解互动组件'
    } else {
      scriptSource = 'generated'
      const interactionLines = widget.interactions.length
        ? widget.interactions.map((item, index) =>
            `${index + 1}. selector=\`${item.selector}\` | 标签=${item.label}${item.description ? ` | 说明=${item.description}` : ''}`
          ).join('\n')
        : '（该组件没有可点击控件，steps 的 click 全部留空）'
      const regionLines = regions.length
        ? regions.map((region, index) => `${index + 1}. selector=\`${region.selector}\` | 标签=${region.label}`).join('\n')
        : '（无额外可高亮区域，可把 focus 设为当前点击控件）'
      const userPrompt = [
        `【讲解语言】${language.narration}`,
        `学生问题：${question}`,
        previousBoardContext,
        recentHistory ? `最近对话：\n${recentHistory}` : '',
        `白板展示的课程原始互动组件标题：${cleanWidgetTitle(widget.title)}`,
        `组件所属课程：${[hit.source.subtitle, hit.source.title].filter(Boolean).join(' / ')}`,
        `【可用控件】\n${interactionLines}`,
        `【可高亮区域】\n${regionLines}`,
        `【组件可见内容（英文原文摘录）】\n${trimChars(widget.text, 2200)}`,
        hit.excerpt ? `【同章节课程原文摘录】\n${trimChars(hit.excerpt, 1200)}` : '',
        '请为这个原始互动组件生成【点击 + 引导光标 + 高亮 + 讲解】步骤和检查题 JSON。记住：白板已经是这个英文互动组件，只编排点击、focus 高亮对象和口语讲解，不要生成新的白板内容或额外例子。'
      ].filter(Boolean).join('\n\n')
      const { parsed } = await callLlmJson(WIDGET_NARRATION_SYSTEM_PROMPT, userPrompt, {
        maxTokens: 2000,
        timeoutMs: 35_000
      })
      steps = normalizeSteps(parsed?.steps, { clickSelectors: allowed, focusSelectors: focusAllowed })
      if (defaultFocus) steps = steps.map(step => step.focus ? step : { ...step, focus: defaultFocus })
      if (!steps.length) {
        steps = fallbackWidgetSteps(widget, language.narration, question, defaultFocus)
      }
      quiz = normalizeQuiz(parsed?.quiz, hit.source.itemId) ?? authoredQuiz
      subtitle = typeof parsed?.subtitle === 'string' && parsed.subtitle.trim()
        ? plainText(parsed.subtitle).slice(0, 180)
        : (language.narration === 'English'
            ? 'Explore the original course interactive widget step by step.'
            : '直接操作并讲解课程原始互动组件')
    }

    return {
      title: cleanWidgetTitle(widget.title),
      subtitle,
      blocks: [{ type: 'course-html', content: widget.html }],
      steps,
      ...(quiz ? { quiz } : {}),
      scriptSource,
      narration: steps.map(step => step.say).join(' '),
      usedCourseMaterial: true,
      sources: [hit.source],
      mode: 'course-widget'
    }
  }

  // ---- Mode 2: original course text material (English-primary), narrated by LLM ----
  const textHits = hits.filter(hit => hit.excerpt.trim().length > 20).slice(0, 2)
  if (textHits.length) {
    const blocks: WhiteboardBlock[] = textHits.map(hit => ({
      type: 'markdown',
      caption: [hit.source.subtitle, hit.source.title].filter(Boolean).join(' · '),
      content: trimChars(hit.excerpt, 1700)
    }))
    const materialText = blocks.map((block, index) => `【白板 block ${index}：${block.caption ?? '课程资料'}】\n${block.content}`).join('\n\n')
    const userPrompt = [
      `【讲解语言】${language.narration}`,
      `学生问题：${question}`,
      previousBoardContext,
      recentHistory ? `最近对话：\n${recentHistory}` : '',
      `【白板上显示的课程原始资料】\n${materialText}`,
      '请只针对白板上这些资料生成讲解步骤和检查题 JSON，不要增加资料之外的例子或知识。每个 step 的 block 填它所讲解的资料下标。'
    ].filter(Boolean).join('\n\n')
    const { parsed } = await callLlmJson(COURSE_TEXT_NARRATION_SYSTEM_PROMPT, userPrompt, {
      maxTokens: 1800,
      timeoutMs: 30_000
    })
    let steps = normalizeSteps(parsed?.steps, { blockCount: blocks.length })
    if (!steps.length) {
      const fallbackSentences = splitNarration(textHits[0]!.excerpt).slice(0, 4)
      const sentences = fallbackSentences.length ? fallbackSentences : [textHits[0]!.excerpt]
      steps = sentences.map((say, index) => ({
        block: Math.min(blocks.length - 1, Math.floor((index * blocks.length) / Math.max(1, sentences.length))),
        say
      }))
    }
    const title = textHits[0]!.source.title
    const subtitle = typeof parsed?.subtitle === 'string' && parsed.subtitle.trim()
      ? plainText(parsed.subtitle).slice(0, 180)
      : title
    const quiz = normalizeQuiz(parsed?.quiz, textHits[0]!.source.itemId)
    return {
      title,
      subtitle,
      blocks,
      steps,
      ...(quiz ? { quiz } : {}),
      scriptSource: parsed?.steps ? 'generated' : 'none',
      narration: steps.map(step => step.say).join(' '),
      usedCourseMaterial: true,
      sources: textHits.map(hit => hit.source),
      mode: 'course-text'
    }
  }

  // ---- Mode 3: no course material matched; generate a fresh whiteboard ----
  const materialBlock = '（未检索到直接相关的课程资料，请基于准确的学科知识自行生成讲解，usedCourseMaterial 设为 false。）'
  const userPrompt = [
    `学生问题：${question}`,
    previousBoardContext,
    recentHistory ? `最近对话：\n${recentHistory}` : '',
    pagePath ? `当前页面路径：${pagePath}` : '',
    `检索关键词：${terms.join('、') || '（无）'}`,
    `【课程资料检索结果】\n${materialBlock}`,
    `输出语言要求：所有面向学生的文字（title、subtitle、caption、blocks 中可见文本、steps、quiz、narration）必须使用${language.generated}，不要混用英文（专有名词和数学符号除外）。`,
    '请根据以上信息生成白板 JSON。'
  ].filter(Boolean).join('\n\n')

  const { parsed, raw } = await callLlmJson(GENERATED_SYSTEM_PROMPT, userPrompt, {
    maxTokens: 4200,
    timeoutMs: 45_000
  })
  if (!raw) {
    throw createError({ statusCode: 502, message: 'Whiteboard generation failed or timed out' })
  }
  if (!parsed) {
    const boardText = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
    const text = boardText && boardText.length < 4000 && !boardText.startsWith('{')
      ? boardText
      : `关于「${question}」：`
    return {
      title: question.slice(0, 32),
      blocks: [{ type: 'markdown', content: text }],
      steps: [{ block: 0, say: plainText(text).slice(0, 500) || `让我来为你讲解${question}。` }],
      narration: plainText(text).slice(0, 500) || `让我来为你讲解${question}。`,
      scriptSource: 'none',
      usedCourseMaterial: false,
      sources: [],
      mode: 'generated'
    }
  }

  const blocks = (Array.isArray(parsed.blocks) ? parsed.blocks : [])
    .map(toBlock)
    .filter((block): block is WhiteboardBlock => !!block)
    .slice(0, MAX_BLOCKS)
  const title = typeof parsed.title === 'string' && parsed.title.trim()
    ? parsed.title.trim().slice(0, 80)
    : question.slice(0, 32)
  const subtitle = typeof parsed.subtitle === 'string' ? plainText(parsed.subtitle).slice(0, 160) : ''
  let narration = typeof parsed.narration === 'string' ? plainText(parsed.narration).slice(0, 1400) : ''

  if (!blocks.length) {
    const fallbackText = typeof parsed.explanation === 'string'
      ? parsed.explanation
      : (typeof parsed.content === 'string' ? parsed.content : '')
    if (fallbackText.trim()) {
      blocks.push({ type: 'markdown', content: fallbackText.trim().slice(0, 8000) })
    } else {
      blocks.push({ type: 'markdown', content: `关于「${question}」` })
    }
  }

  let steps = normalizeSteps(parsed.steps, { blockCount: blocks.length })
  if (!steps.length) {
    const chunks = splitNarration(narration || blocks.map(block => block.content).join(' '))
    const sentences = chunks.length ? chunks : [narration || title]
    steps = sentences.slice(0, 5).map((say, index) => ({
      block: Math.min(blocks.length - 1, Math.floor((index * blocks.length) / Math.max(1, Math.min(5, sentences.length)))),
      say
    }))
  }
  if (!narration) narration = steps.map(step => step.say).join(' ')
  const quiz = normalizeQuiz(parsed.quiz)

  return {
    title,
    ...(subtitle ? { subtitle } : {}),
    blocks,
    steps,
    ...(quiz ? { quiz } : {}),
    scriptSource: 'generated',
    narration,
    usedCourseMaterial: false,
    sources: [],
    mode: 'generated'
  }
})
