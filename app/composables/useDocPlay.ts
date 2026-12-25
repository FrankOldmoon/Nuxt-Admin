import { nextTick } from 'vue'
import type { Ref } from 'vue'

/**
 * 文档阅读页「教师讲解」播放模式。
 *
 * - 全屏展示正文 + 右侧 TOC，隐藏左侧目录和站点页头/页脚
 * - 按标题把正文拆成一页一页，字号放大、标题超大间距
 * - 每个标题页依次用 Microsoft Edge TTS 讲解，配合模拟鼠标和文字块高亮
 * - 讲解语言由整篇正文的语言决定，整节只使用一种语言和一个音色，避免混用
 * - 讲解是「教师讲解稿」而不是逐字朗读页面：跳过 UI、表格明细、题目选项与原始 TeX
 * - 讲解与滚动、鼠标联动：长内容跟随讲解进度平滑滚动，鼠标随目标连续移动
 * - TOC 提供上一步/下一步、暂停/继续、重播本页等控制
 *
 * 状态用 useState 共享（TOC、布局、HUD 都要读取）；播放引擎是客户端单例。
 */

export type DocPlayStatus = 'idle' | 'loading' | 'speaking' | 'paused' | 'waiting' | 'done' | 'error'

/** Current page path, sent with every AI request so the server can enforce the
 *  course paywall (sign-in + purchased chapter) for the AI teacher. */
function currentPagePath(): string | undefined {
  if (typeof window === 'undefined') return undefined
  return window.location.pathname || undefined
}

type DocLang = 'zh' | 'en'

type PlayKind = 'heading' | 'prose' | 'table' | 'question' | 'html' | 'video' | 'image' | 'mindmap' | 'math'

/** Shared narration settings (GET /api/doc-play/settings, stored in configs). */
export interface DocPlayGlobalSettings {
  language: 'auto' | 'en' | 'zh'
  voiceEn: string
  voiceZh: string
  rate: number
  pitch: number
  volume: number
  style: string
  autoScroll: boolean
  showCursor: boolean
}

/** Per-section narration personalization (doc_sections.meta.narration). */
export type DocPlayActionType
  = | 'speak'
    | 'spotlight'
    | 'laser'
    | 'annotate'
    | 'click'
    | 'wait_for_user'
    | 'play_video'
    | 'wait'

/** Declarative teacher-play script action stored in `meta.narration.script`. */
export interface DocPlayScriptAction {
  type: DocPlayActionType
  /** Spoken sentence for `speak` actions. */
  text?: string
  /** CSS selector relative to `.doc-article` for spotlight/laser/annotate/click. */
  target?: string
  /** Prompt shown in the HUD while waiting for learner interaction. */
  prompt?: string
  /** Timeout for `wait_for_user` checkpoints (ms). */
  timeoutMs?: number
  /** `question` waits for an answer; `interactive` waits for widget interaction. */
  variant?: 'question' | 'interactive'
  /** Optional duration for `wait` actions (ms). */
  ms?: number
  style?: 'box' | 'underline'
}

export interface DocPlayScriptScene {
  id?: string
  heading?: string
  actions: DocPlayScriptAction[]
}

export interface DocPlayScript {
  version?: number
  scenes: DocPlayScriptScene[]
}

export interface DocSectionNarrationMeta {
  language?: 'auto' | 'en' | 'zh'
  voice?: string
  rate?: number
  pitch?: number
  volume?: number
  style?: string
  intro?: string
  outro?: string
  keyPoints?: string[]
  /** Overrides keyed by heading text (emoji / leading numbering ignored). */
  headings?: Record<string, string>
  autoScroll?: boolean
  showCursor?: boolean
  /** Optional per-section custom storyboard/action timeline. */
  script?: DocPlayScript
  /** How long to wait for learner interaction at checkpoints before auto-demo. */
  checkpointTimeoutMs?: number
}

export const DEFAULT_DOC_PLAY_SETTINGS: DocPlayGlobalSettings = {
  language: 'auto',
  voiceEn: 'en-US-EmmaMultilingualNeural',
  voiceZh: 'zh-CN-XiaoxiaoNeural',
  rate: 1,
  pitch: 1,
  volume: 1,
  style: 'Clear, warm teacher. Explain each idea in short spoken sentences, connect every rule to an exam tip or quick check, and never read page UI or lists verbatim.',
  autoScroll: true,
  showCursor: true
}

interface DocPlayState {
  active: Ref<boolean>
  step: Ref<number>
  total: Ref<number>
  paused: Ref<boolean>
  waiting: Ref<boolean>
  speaking: Ref<boolean>
  caption: Ref<string>
  status: Ref<DocPlayStatus>
  error: Ref<string>
  meta: Ref<Record<string, unknown> | null>
  settings: Ref<DocPlayGlobalSettings | null>
}

interface PlayItem {
  id: string
  el: HTMLElement
  kind: PlayKind
  /** Spoken narration used by TTS (refined by the teacher-narration endpoint when available). */
  text: string
  /** Source text sent to the narration endpoint (headings / prose / spoken math). */
  sourceText: string
  /** Section-specific narration override: never overwritten by the LLM refinement. */
  locked?: boolean
}

interface PlayStep {
  heading: HTMLElement
  items: PlayItem[]
}

interface PlayClip {
  el: HTMLElement
  kind: PlayKind
  text: string
  firstOfEl: boolean
  lastOfEl: boolean
  charStart: number
  charEnd: number
  totalChars: number
}

type RuntimeAction
  = | { type: 'spotlight', el: HTMLElement, kind: PlayKind }
    | { type: 'laser', el: HTMLElement }
    | { type: 'annotate', el: HTMLElement, style: 'box' | 'underline' }
    | { type: 'speak', clip: PlayClip }
    | { type: 'click', el?: HTMLElement, selector?: string }
    | { type: 'wait_for_user', el: HTMLElement, variant: 'question' | 'interactive', prompt: string, timeoutMs: number }
    | { type: 'video', el: HTMLElement }
    | { type: 'wait', ms: number }

const CONTAINER_SELECTOR = '.doc-article'
const MAX_BLOCK_CHARS = 900
const CHUNK_CHARS = 220
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='
const CJK_RE = /[\u3400-\u9fff]/

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function hasCjk(text: string): boolean {
  return CJK_RE.test(text)
}

function cleanSpeech(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

/** Normalise a heading for matching `meta.narration.headings` keys. */
function normalizeHeadingKey(text: string): string {
  return stripHeadingPrefix(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Keep every narration line inside the section's single language. */
function enforceLanguage(text: string, lang: DocLang): string {
  let out = text.replace(/\s+/g, ' ').trim()
  if (lang === 'en') {
    out = out.replace(/[\u3400-\u9fff]+/g, ' ')
  }
  return out
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

function detectDocumentLang(root: HTMLElement): DocLang {
  let cjk = 0
  let latin = 0
  const selector = 'h1, h2, h3, h4, p, li, blockquote, td, th'
  const elements = Array.from(root.querySelectorAll(selector)) as HTMLElement[]
  for (const el of elements) {
    if (el.closest('.mindmap-card, .tiptap-html-block, .doc-embed-question, .doc-embed-quiz, button, iframe')) continue
    const text = el.textContent || ''
    for (const ch of text) {
      if (CJK_RE.test(ch)) cjk++
      else if (/[A-Za-z]/.test(ch)) latin++
    }
  }
  if (!cjk && !latin) return 'zh'
  return cjk >= 12 && cjk / (cjk + latin) >= 0.15 ? 'zh' : 'en'
}

function stripHeadingPrefix(text: string): string {
  let out = cleanSpeech(text)
  out = out.replace(/^[A-Z]{1,2}\d+(?:\.\d+)?\s*[·•\-–—:]\s*/i, '')
  out = out.replace(/^\d+(?:\.\d+)?\s*[·•\-–—:]\s*/, '')
  out = out.replace(/^[^\p{L}\p{N}]+/u, '')
  return out.trim()
}

function splitSentences(text: string): string[] {
  const prepared = text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/([。！？])/g, '$1\n')
    .replace(/([.!?])\s+/g, '$1\n')
  return prepared
    .split('\n')
    .map(part => part.trim())
    .filter(Boolean)
}

function trimSpeech(text: string, max: number): string {
  const value = text.replace(/\s+/g, ' ').trim()
  if (value.length <= max) return value
  const cut = value.slice(0, max)
  const candidates = ['.', '!', '?', '。', '！', '？', ';', '；', ',', '，']
  let idx = -1
  for (const mark of candidates) {
    const hit = cut.lastIndexOf(mark)
    if (hit > idx) idx = hit
  }
  return idx > max * 0.5 ? value.slice(0, idx + 1).trim() : cut.trim()
}

/** Split a narration into TTS-sized chunks at natural punctuation. */
function splitIntoChunks(text: string, max = CHUNK_CHARS): string[] {
  const units = text.match(/[^。！？!?；;，,]+[。！？!?；;，,]*/g) ?? [text]
  const chunks: string[] = []
  let cur = ''
  const push = () => {
    if (cur.trim()) chunks.push(cur.trim())
    cur = ''
  }
  for (const unit of units) {
    if (unit.length > max) {
      push()
      let rest = unit
      while (rest.length > max) {
        let cut = rest.lastIndexOf(' ', max)
        if (cut < max * 0.5) cut = max
        chunks.push(rest.slice(0, cut).trim())
        rest = rest.slice(cut)
      }
      cur = rest
      continue
    }
    if (cur.length + unit.length > max && cur) push()
    cur += unit
  }
  push()
  return chunks
}

// ---------------------------------------------------------------------------
// LaTeX → spoken math (used so narration never reads raw TeX or duplicated KaTeX DOM)
// ---------------------------------------------------------------------------

function readBraceGroup(s: string, start: number): { content: string, end: number } | null {
  if (s[start] !== '{') return null
  let depth = 0
  for (let i = start; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\') {
      i++
      continue
    }
    if (ch === '{') {
      depth++
    } else if (ch === '}') {
      depth--
      if (depth === 0) return { content: s.slice(start + 1, i), end: i + 1 }
    }
  }
  return null
}

function replaceLatexCommand(
  s: string,
  name: string,
  argCount: number,
  handler: (...args: string[]) => string
): string {
  const needle = `\\${name}`
  let out = ''
  let i = 0
  while (i < s.length) {
    if (s.startsWith(needle, i) && !/[A-Za-z]/.test(s[i + needle.length] || '')) {
      let j = i + needle.length
      const args: string[] = []
      let ok = true
      for (let k = 0; k < argCount; k++) {
        while (s[j] === ' ') j++
        if (s[j] === '{') {
          const group = readBraceGroup(s, j)
          if (!group) {
            ok = false
            break
          }
          args.push(group.content)
          j = group.end
        } else if (s[j] === '\\') {
          const match = /^\\(?:[A-Za-z]+|.)/.exec(s.slice(j))
          if (!match) {
            ok = false
            break
          }
          args.push(match[0])
          j += match[0].length
        } else if (j < s.length && s[j] !== '}') {
          args.push(s[j]!)
          j++
        } else {
          ok = false
          break
        }
      }
      if (ok) {
        out += handler(...args)
        i = j
        continue
      }
    }
    out += s[i]
    i++
  }
  return out
}

function ordinalRoot(index: string): string {
  const n = index.trim()
  if (n === '2') return 'square'
  if (n === '3') return 'cube'
  if (n === '4') return 'fourth'
  if (n === '5') return 'fifth'
  return `${n}th`
}

function replaceSqrt(s: string, lang: DocLang): string {
  let out = ''
  let i = 0
  while (i < s.length) {
    if (s.startsWith('\\sqrt', i) && !/[A-Za-z]/.test(s[i + 5] || '')) {
      let j = i + 5
      while (s[j] === ' ') j++
      let index = ''
      if (s[j] === '[') {
        const close = s.indexOf(']', j)
        if (close > 0) {
          index = s.slice(j + 1, close)
          j = close + 1
        }
      }
      while (s[j] === ' ') j++
      let content = ''
      if (s[j] === '{') {
        const group = readBraceGroup(s, j)
        if (group) {
          content = group.content
          j = group.end
        }
      } else if (s[j] === '\\') {
        const match = /^\\(?:[A-Za-z]+|.)/.exec(s.slice(j))
        if (match) {
          content = match[0]
          j += match[0].length
        }
      } else if (j < s.length) {
        content = s[j]!
        j++
      }
      if (content) {
        const inner = latexToSpeech(content, lang)
        if (lang === 'zh') {
          out += index ? `${latexToSpeech(index, lang)} 次方根 ${inner}` : `平方根 ${inner}`
        } else {
          out += index ? `${ordinalRoot(index)} root of ${inner}` : `square root of ${inner}`
        }
        i = j
        continue
      }
    }
    out += s[i]
    i++
  }
  return out
}

function replaceScripts(s: string, lang: DocLang): string {
  let out = ''
  let i = 0
  while (i < s.length) {
    const ch = s[i]
    if (ch === '^' || ch === '_') {
      let j = i + 1
      let content = ''
      if (s[j] === '{') {
        const group = readBraceGroup(s, j)
        if (group) {
          content = group.content
          j = group.end
        }
      } else if (s[j] === '\\') {
        const match = /^\\(?:[A-Za-z]+|.)/.exec(s.slice(j))
        if (match) {
          content = match[0]
          j += match[0].length
        }
      } else if (j < s.length) {
        content = s[j]!
        j++
      }
      if (content) {
        const rawInner = content.replace(/^\\circ$/, 'circ')
        const spoken = latexToSpeech(content, lang).trim()
        if (ch === '^') {
          if (rawInner === 'circ' || content === '°') {
            out += lang === 'zh' ? ' 度 ' : ' degrees '
          } else if (spoken === '2') {
            out += lang === 'zh' ? ' 的平方' : ' squared'
          } else if (spoken === '3') {
            out += lang === 'zh' ? ' 的立方' : ' cubed'
          } else if (spoken === '-1' || spoken === '−1' || spoken === 'minus 1') {
            out += lang === 'zh' ? ' 的负一次方' : ' to the power of minus one'
          } else {
            out += lang === 'zh' ? ` 的 ${spoken} 次方` : ` to the power of ${spoken}`
          }
        } else {
          out += lang === 'zh' ? ` 下标 ${spoken}` : ` sub ${spoken}`
        }
        i = j
        continue
      }
    }
    out += ch
    i++
  }
  return out
}

function latexToSpeech(latex: string, lang: DocLang): string {
  let s = String(latex || '').trim()
  if (!s) return ''
  const zh = lang === 'zh'

  s = s.replace(/\\(?:left|right|displaystyle|textstyle|scriptstyle)\b/g, '')
  s = s.replace(/\\(?:,|;|!|:|quad|qquad| )/g, ' ')
  s = s.replace(/\\%/g, '%')
  s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|mbox|textbf)\s*\{([^{}]*)\}/g, '$1')
  s = replaceLatexCommand(s, 'phantom', 1, () => ' ')

  s = replaceLatexCommand(s, 'frac', 2, (a, b) => {
    const top = latexToSpeech(a, lang)
    const bottom = latexToSpeech(b, lang)
    return zh ? `${bottom} 分之 ${top}` : `${top} over ${bottom}`
  })
  s = replaceSqrt(s, lang)
  s = replaceLatexCommand(s, 'dot', 1, (a) => {
    const inner = latexToSpeech(a, lang)
    return zh ? `${inner} 循环` : `${inner} recurring`
  })
  s = replaceLatexCommand(s, 'ce', 1, a => a)

  const replaceSymbol = (pattern: string, en: string, zhText: string) => {
    const re = new RegExp(pattern, 'g')
    s = s.replace(re, zh ? ` ${zhText} ` : ` ${en} `)
  }
  replaceSymbol('\\\\times(?![A-Za-z])', 'times', '乘')
  replaceSymbol('\\\\cdot(?![A-Za-z])', 'times', '乘')
  replaceSymbol('\\\\div(?![A-Za-z])', 'divided by', '除以')
  replaceSymbol('\\\\pm(?![A-Za-z])', 'plus or minus', '正负')
  replaceSymbol('\\\\mp(?![A-Za-z])', 'minus or plus', '负正')
  replaceSymbol('\\\\leq?(?![A-Za-z])', 'less than or equal to', '小于等于')
  replaceSymbol('\\\\geq?(?![A-Za-z])', 'greater than or equal to', '大于等于')
  replaceSymbol('\\\\neq?(?![A-Za-z])', 'not equal to', '不等于')
  replaceSymbol('\\\\approx(?![A-Za-z])', 'approximately', '约等于')
  replaceSymbol('\\\\(?:dots|ldots|cdots)(?![A-Za-z])', 'and so on', '省略号')
  replaceSymbol('\\\\pi(?![A-Za-z])', 'pi', '派')
  replaceSymbol('\\\\theta(?![A-Za-z])', 'theta', '西塔')
  replaceSymbol('\\\\alpha(?![A-Za-z])', 'alpha', '阿尔法')
  replaceSymbol('\\\\beta(?![A-Za-z])', 'beta', '贝塔')
  replaceSymbol('\\\\gamma(?![A-Za-z])', 'gamma', '伽马')
  replaceSymbol('\\\\infty(?![A-Za-z])', 'infinity', '无穷大')
  replaceSymbol('\\\\angle(?![A-Za-z])', 'angle', '角')
  replaceSymbol('\\\\triangle(?![A-Za-z])', 'triangle', '三角形')
  replaceSymbol('\\\\parallel(?![A-Za-z])', 'parallel to', '平行于')
  replaceSymbol('\\\\perp(?![A-Za-z])', 'perpendicular to', '垂直于')
  replaceSymbol('\\\\(?:rightarrow|to|Rightarrow)(?![A-Za-z])', 'gives', '得到')
  replaceSymbol('\\\\cup(?![A-Za-z])', 'union', '并集')
  replaceSymbol('\\\\cap(?![A-Za-z])', 'intersection', '交集')
  replaceSymbol('\\\\subset(?![A-Za-z])', 'is a subset of', '是子集')
  replaceSymbol('\\\\emptyset(?![A-Za-z])', 'empty set', '空集')
  replaceSymbol('\\\\circ(?![A-Za-z])', 'degrees', '度')
  replaceSymbol('\\\\sum(?![A-Za-z])', 'the sum of', '求和')
  replaceSymbol('\\\\int(?![A-Za-z])', 'the integral of', '积分')

  s = replaceScripts(s, lang)

  s = s.replace(/°/g, zh ? ' 度 ' : ' degrees ')
  s = s.replace(/×/g, zh ? ' 乘 ' : ' times ')
  s = s.replace(/÷/g, zh ? ' 除以 ' : ' divided by ')
  s = s.replace(/±/g, zh ? ' 正负 ' : ' plus or minus ')
  s = s.replace(/≤/g, zh ? ' 小于等于 ' : ' less than or equal to ')
  s = s.replace(/≥/g, zh ? ' 大于等于 ' : ' greater than or equal to ')
  s = s.replace(/≠/g, zh ? ' 不等于 ' : ' not equal to ')
  s = s.replace(/≈/g, zh ? ' 约等于 ' : ' approximately ')
  s = s.replace(/…/g, zh ? ' 省略号 ' : ' and so on ')
  s = s.replace(/−/g, zh ? ' 减 ' : ' minus ')

  if (zh) {
    s = s.replace(/=/g, ' 等于 ')
      .replace(/\+/g, ' 加 ')
      .replace(/-/g, ' 减 ')
      .replace(/\//g, ' 除以 ')
      .replace(/</g, ' 小于 ')
      .replace(/>/g, ' 大于 ')
  } else {
    s = s.replace(/=/g, ' equals ')
      .replace(/\+/g, ' plus ')
      .replace(/-/g, ' minus ')
      .replace(/\//g, ' over ')
      .replace(/</g, ' less than ')
      .replace(/>/g, ' greater than ')
  }

  s = s.replace(/\\[A-Za-z]+/g, ' ')
  s = s.replace(/[{}]/g, '')
  s = s.replace(/\$/g, '')
  s = s.replace(/\s+/g, ' ')
  s = s.replace(/\s+([,.!?;:])/g, '$1')
  return s.trim()
}

// ---------------------------------------------------------------------------
// Doc play engine
// ---------------------------------------------------------------------------

class DocPlayEngine {
  private state: DocPlayState
  private steps: PlayStep[] = []
  private headings: HTMLElement[] = []
  private documentLang: DocLang = 'zh'
  private forcedLang: DocLang | null = null
  private voice = 'zh-CN-XiaoxiaoNeural'
  private voiceOverride = ''
  private rate = 1
  private pitch = 1
  private volume = 1
  private autoScroll = true
  private showCursor = true
  private stylePrompt = ''
  private keyPoints: string[] = []
  private sectionIntro = ''
  private sectionOutro = ''
  private headingOverrides = new Map<string, string>()
  private token = 0
  private currentAudio: HTMLAudioElement | null = null
  private cancelClip: (() => void) | null = null
  private activeHighlight: HTMLElement | null = null
  private activeFocusEl: HTMLElement | null = null
  private currentClipMeta: PlayClip | null = null
  private activeItemProgress = 0
  private cursorEl: HTMLElement | null = null
  private cursorPos = { x: 0, y: 0 }
  private cursorTarget = { x: 0, y: 0 }
  private cursorRaf = 0
  private clickTimer = 0
  private followSuppressUntil = 0
  private scroller: HTMLElement | null = null
  private itemCounter = 0
  private session = 0
  private aiAbort: AbortController | null = null
  private audioUrls = new Map<string, Promise<string>>()
  private resolvedUrls = new Set<string>()
  private disposed = false
  private activeDemo: { el: HTMLElement, iframe: HTMLIFrameElement, kind: PlayKind, token: string } | null = null
  private demoSeq = 0
  private cursorOverride: { iframe?: HTMLIFrameElement, el?: HTMLElement, relX?: number, relY?: number, until: number } | null = null
  private videoWaitEnd: (() => void) | null = null
  private videoWaitCancel: (() => void) | null = null
  private checkpointResolve: ((reason: 'user' | 'continue' | 'timeout') => void) | null = null
  private checkpointCancel: (() => void) | null = null
  private checkpointTimeoutMs = 15000
  private customScript: DocPlayScript | null = null
  private spotlightEl: HTMLElement | null = null
  private annotationEl: HTMLElement | null = null
  private annotationStyle: 'box' | 'underline' = 'underline'
  private spotlightNode: HTMLElement | null = null
  private laserNode: HTMLElement | null = null
  private annotationNode: HTMLElement | null = null

  constructor(state: DocPlayState) {
    this.state = state
    document.addEventListener('fullscreenchange', this.onFullscreenChange)
    document.addEventListener('keydown', this.onKeydown)
    window.addEventListener('message', this.onWindowMessage)
    window.addEventListener('wheel', this.onUserWheel, { passive: true })
    window.addEventListener('touchstart', this.onUserWheel, { passive: true })
  }

  // ---- Fullscreen + play lifecycle ----

  toggle() {
    if (this.state.active.value) this.exit()
    else void this.enter()
  }

  private async enter() {
    if (this.state.active.value) return
    const session = ++this.session
    this.unlockAudio()
    // Must happen inside the click gesture (before the first await).
    this.tryRequestFullscreen()
    this.state.active.value = true
    this.state.paused.value = false
    this.state.error.value = ''
    this.state.status.value = 'loading'
    this.state.caption.value = ''
    this.state.waiting.value = false
    this.activeItemProgress = 0
    this.currentClipMeta = null
    document.documentElement.classList.add('doc-play-mode')
    this.mountOverlays()
    this.applyEmbeddedPlayMode(true)
    this.startCursorLoop()

    await nextTick()
    // Load shared settings (configs) while the layout drops the left directory
    // and header, then resolve the effective section-level overrides.
    await Promise.all([this.loadPlaySettings(), sleep(80)])
    if (!this.state.active.value || session !== this.session) return
    if (this.showCursor) this.mountCursor()
    else this.unmountCursor()
    this.scroller = null
    // Play mode renders the whole section (not the paged subset); wait until the
    // article has swapped to the full content before scanning headings/blocks.
    await nextTick()
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    this.scan()
    if (!this.steps.length) {
      this.state.status.value = 'done'
      this.state.caption.value = this.documentLang === 'zh'
        ? '这一节没有可讲解的内容。'
        : 'There is no narration for this section.'
      return
    }
    const start = Math.min(Math.max(0, this.state.step.value), this.steps.length - 1)
    // Fetch teacher-written narration first for the step we are about to play
    // (a small batch, so a cold start only waits a couple of seconds), then keep
    // refining the rest of the section in the background while audio plays.
    const aiPromise = this.refineNarrationWithAi(session, start).catch(() => {})
    await Promise.race([aiPromise, sleep(3800)])
    if (!this.state.active.value || session !== this.session) return
    void this.runFrom(start)
  }

  exit() {
    if (!this.state.active.value) return
    this.session++
    this.aiAbort?.abort()
    this.aiAbort = null
    this.stopRun()
    this.state.active.value = false
    this.state.paused.value = false
    this.state.waiting.value = false
    this.state.speaking.value = false
    this.state.status.value = 'idle'
    this.state.caption.value = ''
    this.state.error.value = ''
    this.state.step.value = 0
    this.activeItemProgress = 0
    this.currentClipMeta = null
    this.stopItemDemo()
    this.cancelVideoWait()
    this.cancelCheckpoint()
    document.documentElement.classList.remove('doc-play-mode')
    this.applyEmbeddedPlayMode(false)
    this.clearHighlight()
    this.unmountOverlays()
    this.stopCursorLoop()
    this.unmountCursor()
    this.revokeAudio()
    if (document.fullscreenElement) {
      try {
        void document.exitFullscreen?.().catch(() => {})
      } catch {
        // ignore
      }
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.exit()
    document.removeEventListener('fullscreenchange', this.onFullscreenChange)
    document.removeEventListener('keydown', this.onKeydown)
    window.removeEventListener('message', this.onWindowMessage)
    window.removeEventListener('wheel', this.onUserWheel)
    window.removeEventListener('touchstart', this.onUserWheel)
    if (this.clickTimer) clearTimeout(this.clickTimer)
  }

  private onUserWheel = () => {
    if (this.state.active.value) {
      // Let the reader scroll freely for a moment without the teacher cursor snapping back.
      this.followSuppressUntil = performance.now() + 3500
    }
  }

  private onWindowMessage = (e: MessageEvent) => {
    if (!this.state.active.value) return
    const data = e.data as Record<string, unknown> | null
    if (!data || typeof data !== 'object') return
    const active = this.activeDemo
    if (!active || data.token !== active.token) return
    if (data.type === 'html-node-play-focus' || data.type === 'video-node-play-focus') {
      const x = Number(data.x)
      const y = Number(data.y)
      if (Number.isFinite(x) && Number.isFinite(y)) {
        this.cursorOverride = { iframe: active.iframe, relX: x, relY: y, until: performance.now() + 1400 }
      }
      return
    }
    if (data.type === 'html-node-user-interact' && this.checkpointResolve) {
      this.checkpointResolve('user')
      return
    }
    if (data.type === 'video-node-ended') {
      this.videoWaitEnd?.()
    }
  }

  private tryRequestFullscreen() {
    try {
      const el = document.documentElement
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {})
      }
    } catch {
      // ignore (mobile / unsupported)
    }
  }

  private unlockAudio() {
    try {
      const audio = new Audio(SILENT_WAV)
      audio.volume = 0
      void audio.play().catch(() => {})
    } catch {
      // ignore
    }
  }

  private onFullscreenChange = () => {
    // Esc / F11 leaves native fullscreen: sync the play mode off.
    if (!document.fullscreenElement && this.state.active.value) this.exit()
  }

  // ---- Keyboard shortcuts ----

  private onKeydown = (e: KeyboardEvent) => {
    if (!this.state.active.value) return
    const target = e.target as HTMLElement | null
    if (target) {
      const tag = target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      this.exit()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      this.prevStep()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      this.nextStep()
    } else if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault()
      if (this.state.waiting.value) this.continueWait()
      else this.togglePause()
    }
  }

  continueWait() {
    if (!this.state.waiting.value) return
    this.checkpointResolve?.('continue')
  }

  // ---- Step controls (called from TOC / HUD) ----

  togglePause() {
    if (!this.state.active.value) return
    if (this.state.waiting.value) {
      this.continueWait()
      return
    }
    if (this.state.status.value === 'done' || this.state.status.value === 'error') {
      this.goToStep(this.state.step.value, false)
      return
    }
    const willPause = !this.state.paused.value
    this.state.paused.value = willPause
    const demo = this.activeDemo
    if (willPause) {
      this.state.speaking.value = false
      try {
        this.currentAudio?.pause()
      } catch {
        // ignore
      }
      demo?.iframe?.contentWindow?.postMessage({ type: 'doc-play:pause-demo', token: demo.token }, '*')
      return
    }
    if (this.currentAudio) {
      void this.currentAudio.play().catch(() => {})
      demo?.iframe?.contentWindow?.postMessage({ type: 'doc-play:resume-demo', token: demo.token }, '*')
      return
    }
    if (this.state.status.value === 'paused') {
      this.goToStep(this.state.step.value, false)
      return
    }
    demo?.iframe?.contentWindow?.postMessage({ type: 'doc-play:resume-demo', token: demo.token }, '*')
  }

  /** Pause narration while another overlay (e.g. the chat widget) is open. */
  pauseForOverlay(): boolean {
    if (!this.state.active.value || this.state.paused.value) return false
    this.state.paused.value = true
    this.state.speaking.value = false
    try {
      this.currentAudio?.pause()
    } catch {
      // ignore
    }
    const demo = this.activeDemo
    demo?.iframe?.contentWindow?.postMessage({ type: 'doc-play:pause-demo', token: demo.token }, '*')
    return true
  }

  /** Resume narration that was paused for an overlay, without restarting a finished step. */
  resumeFromOverlay(): void {
    if (!this.state.active.value || !this.state.paused.value) return
    this.state.paused.value = false
    const demo = this.activeDemo
    if (this.currentAudio) {
      void this.currentAudio.play().catch(() => {})
      demo?.iframe?.contentWindow?.postMessage({ type: 'doc-play:resume-demo', token: demo.token }, '*')
      return
    }
    if (this.state.status.value === 'paused') {
      this.goToStep(this.state.step.value, false)
      return
    }
    demo?.iframe?.contentWindow?.postMessage({ type: 'doc-play:resume-demo', token: demo.token }, '*')
  }

  goToStep(index: number, keepPaused = false) {
    if (!this.state.active.value || !this.steps.length) return
    const next = Math.max(0, Math.min(this.steps.length - 1, index))
    const pausedNavigation = keepPaused && this.state.paused.value
    this.stopRun()
    this.state.step.value = next
    this.state.paused.value = pausedNavigation
    this.state.error.value = ''
    if (pausedNavigation) {
      this.state.status.value = 'paused'
      const step = this.steps[next]
      if (step) {
        const token = ++this.token
        this.state.caption.value = step.items[0]?.text || ''
        void this.focusElement(step.heading, 'heading', token)
      }
      return
    }
    this.state.status.value = 'loading'
    void this.runFrom(next)
  }

  goToHeading(id: string) {
    const index = this.headings.findIndex(el => el.id === id)
    if (index >= 0) this.goToStep(index, this.state.paused.value)
  }

  nextStep() {
    this.goToStep(this.state.step.value + 1, this.state.paused.value)
  }

  prevStep() {
    this.goToStep(this.state.step.value - 1, this.state.paused.value)
  }

  replayStep() {
    this.goToStep(this.state.step.value, false)
  }

  private stopRun() {
    this.token++
    this.state.speaking.value = false
    const cancel = this.cancelClip
    this.cancelClip = null
    cancel?.()
    this.currentAudio = null
    this.currentClipMeta = null
    this.activeItemProgress = 0
    this.stopItemDemo()
    this.cancelVideoWait()
    this.cancelCheckpoint()
  }

  private cancelCheckpoint() {
    const cancel = this.checkpointCancel
    this.checkpointResolve = null
    this.checkpointCancel = null
    cancel?.()
    this.state.waiting.value = false
  }

  private stopItemDemo() {
    const active = this.activeDemo
    if (active?.iframe?.contentWindow) {
      try {
        active.iframe.contentWindow.postMessage({ type: 'doc-play:stop-demo', token: active.token }, '*')
      } catch {
        // iframe may have been removed
      }
    }
    this.activeDemo = null
    this.cursorOverride = null
  }

  private startItemDemo(el: HTMLElement, kind: PlayKind): void {
    this.stopItemDemo()
    if (kind !== 'html' && kind !== 'video') return
    const iframe = el.querySelector('iframe') as HTMLIFrameElement | null
    if (!iframe || !iframe.contentWindow) return
    const token = `docplay-${++this.demoSeq}`
    this.activeDemo = { el, iframe, kind, token }
    try {
      iframe.contentWindow.postMessage({ type: 'doc-play:start-demo', token }, '*')
    } catch {
      // ignore
    }
  }

  private cancelVideoWait() {
    const cancel = this.videoWaitCancel
    this.videoWaitEnd = null
    this.videoWaitCancel = null
    cancel?.()
  }

  private waitForVideoEnd(token: number): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false
      const done = (ok: boolean) => {
        if (settled) return
        settled = true
        this.videoWaitEnd = null
        this.videoWaitCancel = null
        resolve(ok)
      }
      this.videoWaitEnd = () => done(token === this.token && this.state.active.value)
      this.videoWaitCancel = () => done(false)
    })
  }

  // ---- Shared settings + section personalization ----

  private async loadPlaySettings(): Promise<void> {
    let globalSettings: DocPlayGlobalSettings = { ...DEFAULT_DOC_PLAY_SETTINGS }
    try {
      const res = await fetch('/api/doc-play/settings')
      if (res.ok) {
        const data = await res.json() as Partial<DocPlayGlobalSettings>
        globalSettings = {
          ...DEFAULT_DOC_PLAY_SETTINGS,
          ...data,
          language: data.language === 'en' || data.language === 'zh' ? data.language : 'auto',
          rate: clampNumber(data.rate, DEFAULT_DOC_PLAY_SETTINGS.rate, 0.5, 2),
          pitch: clampNumber(data.pitch, DEFAULT_DOC_PLAY_SETTINGS.pitch, 0, 2),
          volume: clampNumber(data.volume, DEFAULT_DOC_PLAY_SETTINGS.volume, 0, 1),
          autoScroll: data.autoScroll !== false,
          showCursor: data.showCursor !== false
        }
      }
    } catch {
      // Fall back to built-in defaults.
    }
    this.state.settings.value = globalSettings
    this.applyEffectiveSettings(globalSettings)
  }

  private applyEffectiveSettings(globalSettings: DocPlayGlobalSettings): void {
    const rawMeta = this.state.meta.value
    const rawNarration = rawMeta && typeof rawMeta.narration === 'object' && rawMeta.narration
      ? rawMeta.narration as DocSectionNarrationMeta
      : {}
    const language = rawNarration.language && rawNarration.language !== 'auto'
      ? rawNarration.language
      : (globalSettings.language !== 'auto' ? globalSettings.language : null)
    this.forcedLang = language === 'zh' || language === 'en' ? language : null
    this.voiceOverride = typeof rawNarration.voice === 'string' ? rawNarration.voice.trim() : ''
    this.rate = clampNumber(rawNarration.rate, clampNumber(globalSettings.rate, 1, 0.5, 2), 0.5, 2)
    this.pitch = clampNumber(rawNarration.pitch, clampNumber(globalSettings.pitch, 1, 0, 2), 0, 2)
    this.volume = clampNumber(rawNarration.volume, clampNumber(globalSettings.volume, 1, 0, 1), 0, 1)
    this.stylePrompt = typeof rawNarration.style === 'string' && rawNarration.style.trim()
      ? rawNarration.style.trim()
      : globalSettings.style
    this.keyPoints = Array.isArray(rawNarration.keyPoints)
      ? rawNarration.keyPoints
          .filter((item): item is string => typeof item === 'string')
          .map(item => item.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .slice(0, 10)
      : []
    this.sectionIntro = typeof rawNarration.intro === 'string' ? rawNarration.intro.trim() : ''
    this.sectionOutro = typeof rawNarration.outro === 'string' ? rawNarration.outro.trim() : ''
    this.headingOverrides = new Map()
    if (rawNarration.headings && typeof rawNarration.headings === 'object') {
      for (const [key, value] of Object.entries(rawNarration.headings)) {
        if (typeof value === 'string' && value.trim()) {
          this.headingOverrides.set(normalizeHeadingKey(key), value.trim())
        }
      }
    }
    this.autoScroll = (rawNarration.autoScroll ?? globalSettings.autoScroll) !== false
    this.showCursor = (rawNarration.showCursor ?? globalSettings.showCursor) !== false
    this.checkpointTimeoutMs = clampNumber(rawNarration.checkpointTimeoutMs, 15000, 2000, 120000)
    this.customScript = rawNarration.script && Array.isArray(rawNarration.script.scenes) && rawNarration.script.scenes.length
      ? rawNarration.script
      : null
  }

  private applySectionIntroOutro(): void {
    if (!this.steps.length) return
    if (this.sectionIntro) {
      const first = this.steps[0]?.items[0]
      const cleaned = enforceLanguage(this.sectionIntro, this.documentLang)
      if (first && cleaned) {
        first.text = cleaned
        first.locked = true
      }
    }
    if (this.sectionOutro) {
      const lastStep = this.steps[this.steps.length - 1]
      const lastItem = lastStep?.items[lastStep.items.length - 1]
      const cleaned = enforceLanguage(this.sectionOutro, this.documentLang)
      if (lastItem && cleaned && !lastItem.text.includes(cleaned)) {
        lastItem.text = `${lastItem.text} ${cleaned}`.trim()
      }
    }
  }

  // ---- DOM scan: headings + their blocks ----

  private scan() {
    const root = document.querySelector(CONTAINER_SELECTOR) as HTMLElement | null
    this.steps = []
    this.headings = []
    const detectedLang = root ? detectDocumentLang(root) : 'zh'
    this.documentLang = this.forcedLang ?? detectedLang
    const globalSettings = this.state.settings.value ?? DEFAULT_DOC_PLAY_SETTINGS
    const defaultVoice = this.documentLang === 'zh'
      ? (globalSettings.voiceZh || DEFAULT_DOC_PLAY_SETTINGS.voiceZh)
      : (globalSettings.voiceEn || DEFAULT_DOC_PLAY_SETTINGS.voiceEn)
    this.voice = this.voiceOverride || defaultVoice
    this.itemCounter = 0
    if (!root) return

    const headingEls = Array.from(root.querySelectorAll('h1, h2, h3')) as HTMLElement[]
    headingEls.forEach((el, i) => {
      if (!el.id) el.id = `heading-${i + 1}`
    })
    this.headings = headingEls
    const headingIndex = new Map<HTMLElement, number>()
    headingEls.forEach((el, i) => headingIndex.set(el, i))

    const steps: PlayStep[] = headingEls.map((el, i) => ({
      heading: el,
      items: [{
        id: `h-${i}`,
        el,
        kind: 'heading',
        text: this.narrateHeading(el),
        sourceText: cleanSpeech(el.textContent || '')
      }]
    }))
    if (!steps.length) return

    let current = -1
    const pushItem = (el: HTMLElement, kind: PlayKind) => {
      if (current < 0) current = 0
      const target = steps[current]
      if (!target) return
      if (el.getClientRects().length === 0) return
      const index = this.itemCounter
      const text = this.narrateBlock(el, kind, index)
      if (!text) return
      this.itemCounter++
      target.items.push({
        id: `b-${index}`,
        el,
        kind,
        text,
        sourceText: this.sourceTextFor(el, kind)
      })
    }

    const walk = (parent: Element) => {
      for (const child of Array.from(parent.children)) {
        const el = child as HTMLElement
        const headingIdx = headingIndex.get(el)
        if (headingIdx !== undefined) {
          current = headingIdx
          continue
        }
        const tag = el.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'BUTTON' || tag === 'NAV') continue
        if (el.matches('.mindmap-card')) {
          pushItem(el, 'mindmap')
          continue
        }
        if (el.matches('.doc-video-hyperframes')) {
          pushItem(el, 'video')
          continue
        }
        if (el.matches('.tiptap-html-block')) {
          pushItem(el, 'html')
          continue
        }
        if (el.matches('.doc-embed-question, [data-question-code], .doc-embed-quiz')) {
          pushItem(el, 'question')
          continue
        }
        if (el.matches('.tiptap-math-block')) {
          pushItem(el, 'math')
          continue
        }
        if (tag === 'TABLE') {
          pushItem(el, 'table')
          continue
        }
        if (tag === 'IMG' || tag === 'VIDEO' || tag === 'AUDIO' || tag === 'IFRAME' || tag === 'HR') {
          if (tag !== 'HR') pushItem(el, tag === 'IMG' ? 'image' : 'video')
          continue
        }
        if (tag === 'P' || tag === 'LI' || tag === 'PRE' || tag === 'BLOCKQUOTE' || tag === 'FIGCAPTION' || tag === 'SUMMARY') {
          pushItem(el, 'prose')
          continue
        }
        walk(el)
      }
    }
    walk(root)

    for (const step of steps) {
      const key = normalizeHeadingKey(step.heading.textContent || '')
      const custom = this.headingOverrides.get(key)
      const headingItem = step.items[0]
      if (custom && headingItem) {
        const cleaned = enforceLanguage(custom, this.documentLang)
        if (cleaned) {
          headingItem.text = cleaned
          headingItem.locked = true
        }
      }
    }

    this.steps = steps
    this.applySectionIntroOutro()
    this.state.total.value = steps.length
    if (this.state.step.value >= steps.length) this.state.step.value = 0
  }

  // ---- Teacher narration writing (language-consistent, explanation-first) ----

  private sourceTextFor(el: HTMLElement, kind: PlayKind): string {
    if (kind === 'prose') return this.extractSpeechText(el)
    if (kind === 'math') {
      const annotation = el.querySelector('annotation[encoding="application/x-tex"]')
      return latexToSpeech(annotation?.textContent || '', this.documentLang)
    }
    if (kind === 'html') {
      const info = this.extractWidgetIntro(el)
      return [info.title, info.hint].filter(Boolean).join('. ')
    }
    if (kind === 'video') return this.videoName(el)
    return ''
  }

  /** Read the visible title + one-line instruction from an interactive htmlBlock iframe. */
  private extractWidgetIntro(el: HTMLElement): { title: string, hint: string } {
    const iframe = el.querySelector('iframe') as HTMLIFrameElement | null
    const srcdoc = iframe?.getAttribute('srcdoc') || ''
    if (!srcdoc) return { title: '', hint: '' }
    try {
      const doc = new DOMParser().parseFromString(srcdoc, 'text/html')
      const titleEl = doc.querySelector('.gx-h, .tt')
      const hintEl = doc.querySelector('.gx-sub, .hint')
      const title = trimSpeech(cleanSpeech(titleEl?.textContent || ''), 90)
      const hint = trimSpeech(cleanSpeech(hintEl?.textContent || ''), 190)
      return { title, hint }
    } catch {
      return { title: '', hint: '' }
    }
  }

  private videoName(el: HTMLElement): string {
    const iframe = el.querySelector('iframe') as HTMLIFrameElement | null
    const raw = iframe?.getAttribute('title') || ''
    return trimSpeech(cleanSpeech(raw), 120)
  }

  /**
   * Ask the server endpoint to rewrite headings/prose/math into teacher-style
   * narration with the configured model. Any failure leaves the built-in
   * narration untouched.
   */
  private async refineNarrationWithAi(session: number, startStep: number): Promise<void> {
    interface AiBlock { id: string, kind: string, text: string, stepIndex: number }
    const allBlocks: AiBlock[] = []
    this.steps.forEach((step, stepIndex) => {
      for (const item of step.items) {
        if (item.locked) continue
        if (item.kind !== 'heading' && item.kind !== 'prose' && item.kind !== 'math' && item.kind !== 'html' && item.kind !== 'video') continue
        if (!item.sourceText) continue
        allBlocks.push({ id: item.id, kind: item.kind, text: item.sourceText, stepIndex })
      }
    })
    if (!allBlocks.length) return

    const toPayload = (list: AiBlock[]) => list.map(({ id, kind, text }) => ({ id, kind, text }))
    const priority = allBlocks.filter(block => block.stepIndex === startStep)
    const rest = allBlocks.filter(block => block.stepIndex !== startStep)
    const batchSize = 14
    const chunk = (list: AiBlock[]) => {
      const out: AiBlock[][] = []
      for (let i = 0; i < list.length; i += batchSize) out.push(list.slice(i, i + batchSize))
      return out
    }
    const priorityBatches = chunk(priority)
    const restBatches = chunk(rest)

    const titleEl = document.querySelector(`${CONTAINER_SELECTOR} h1`) as HTMLElement | null
    const title = cleanSpeech(titleEl?.textContent || '')

    this.aiAbort?.abort()
    const controller = new AbortController()
    this.aiAbort = controller
    const timeout = setTimeout(() => controller.abort(), 60000)
    const applyNarrations = (narrations: Record<string, string>) => {
      if (session !== this.session || !this.state.active.value) return
      for (const step of this.steps) {
        for (const item of step.items) {
          if (item.locked) continue
          const next = narrations[item.id]
          if (typeof next !== 'string' || !next.trim()) continue
          const cleaned = enforceLanguage(next.trim(), this.documentLang)
          if (cleaned) item.text = cleaned
        }
      }
      this.applySectionIntroOutro()
    }
    const personalization = {
      ...(this.stylePrompt ? { style: this.stylePrompt } : {}),
      ...(this.keyPoints.length ? { keyPoints: this.keyPoints } : {})
    }
    const fetchBatch = async (batch: AiBlock[]) => {
      if (!batch.length) return
      try {
        const res = await fetch('/api/doc-play/narration', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lang: this.documentLang, title, blocks: toPayload(batch), personalization, pagePath: currentPagePath() }),
          signal: controller.signal
        })
        if (!res.ok) return
        const data = await res.json() as { narrations?: Record<string, string> }
        if (data?.narrations) applyNarrations(data.narrations)
      } catch {
        // Keep the built-in narration for this batch.
      }
    }

    const finish = () => {
      clearTimeout(timeout)
      if (this.aiAbort === controller) this.aiAbort = null
    }

    // Priority: the step that is about to play. Return its promise so the caller
    // can start playback as soon as it resolves; refine the rest in background.
    const priorityPromise = Promise.all(priorityBatches.map(batch => fetchBatch(batch))).then(() => {})
    void priorityPromise.finally(() => {
      const restPromise = Promise.all(restBatches.map(batch => fetchBatch(batch)))
      void restPromise.finally(finish)
    })
    return priorityPromise
  }

  private narrateHeading(heading: HTMLElement): string {
    const raw = cleanSpeech(heading.textContent || '')
    const topic = stripHeadingPrefix(raw)
    const lower = raw.toLowerCase()
    const level = Number(heading.tagName[1] || 1)
    const zh = this.documentLang === 'zh'

    if (zh) {
      if (/syllabus|考纲/.test(lower)) return '首先，我们来看本节的教学大纲要求，明确考试需要掌握的内容。'
      if (/learning objectives|学习目标/.test(lower)) return '接下来看学习目标，学习过程中请始终带着这些目标。'
      if (/key terms|关键词|核心术语/.test(lower)) return '现在我们来熟悉本节的关键术语，注意每个术语的准确含义。'
      if (/video overview|视频总览/.test(lower)) return '我们先通过一段简短的视频总览，了解本节的整体内容。'
      if (/video walkthrough|视频讲解|微视频/.test(lower)) return '接下来看一段分步视频讲解，边看边跟着屏幕上的步骤思考。'
      if (/summary and exam practice|总结/.test(lower)) return '最后，我们来总结本节的重点，并做几道考试风格的练习。'
      if (/^worked example|^例题|例题/.test(topic)) return '我们一起来看一道例题。'
      if (/^common mistake|常见错误/.test(topic)) return '注意一个常见错误。'
      if (/^exam tip|考试提示/.test(topic)) return '这里有一个考试小技巧。'
      if (/^interactive|互动/.test(topic)) return '我们来动手试一试屏幕上的互动内容。'
      if (!topic) return level === 1 ? '欢迎来到这一节。' : '我们继续看下一部分。'
      if (hasCjk(topic)) {
        if (level === 1) return `欢迎来到这一节，今天我们学习：${topic}。`
        if (level === 2) return `接下来我们学习：${topic}。我们一步一步来。`
        return `我们再来看：${topic}。`
      }
      return level === 1 ? '欢迎来到这一节。我们先理清本节要解决的问题。' : '接下来我们继续学习下一个要点。'
    }

    if (/syllabus requirements/i.test(lower)) {
      return 'Let\'s begin with the syllabus requirements. These are the exact skills the exam expects you to master.'
    }
    if (/learning objectives/i.test(lower)) {
      return 'Next, let\'s look at the learning objectives. Keep these goals in mind throughout the lesson.'
    }
    if (/key terms/i.test(lower)) {
      return 'Now let\'s review the key terms. Focus on the precise meaning of each one.'
    }
    if (/video overview/i.test(lower)) {
      return 'Let\'s start with a short video overview to see the big picture.'
    }
    if (/video walkthrough|walkthrough/i.test(lower)) {
      return 'Now let\'s watch a step-by-step video walkthrough and follow each step on screen.'
    }
    if (/summary and exam practice/i.test(lower)) {
      return 'Finally, let\'s bring everything together with a summary and some exam-style practice.'
    }
    if (/^worked example/i.test(topic)) {
      return 'Let\'s work through an example together.'
    }
    if (/^common mistake/i.test(topic)) {
      return 'Watch out for a common mistake here.'
    }
    if (/^exam tip/i.test(topic)) {
      return 'Here is an exam tip worth remembering.'
    }
    if (/^interactive/i.test(topic)) {
      return 'Let\'s try the interactive activity on screen.'
    }
    if (!topic) return level === 1 ? 'Welcome to this lesson.' : 'Let\'s move on to the next part.'
    if (!hasCjk(topic)) {
      if (level === 1) return `Welcome to this lesson on ${topic}. Let's build a clear understanding step by step.`
      if (level === 2) return `Now let's move on to ${topic}. Let's break it down step by step.`
      return `Let's take a closer look at ${topic}.`
    }
    return level === 1 ? 'Welcome to this lesson.' : 'Let\'s move on to the next idea.'
  }

  private extractSpeechText(el: HTMLElement): string {
    const parts: string[] = []
    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.textContent || '')
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return
      const element = node as HTMLElement
      const tag = element.tagName.toLowerCase()
      if (tag === 'script' || tag === 'style' || tag === 'button' || tag === 'svg' || tag === 'noscript') return
      if (
        element.classList.contains('katex')
        || element.classList.contains('katex-display')
        || element.classList.contains('tiptap-math-inline')
        || element.classList.contains('tiptap-math-block')
      ) {
        const annotation = element.querySelector('annotation[encoding="application/x-tex"]')
        const tex = annotation?.textContent || ''
        if (tex) {
          const spoken = latexToSpeech(tex, this.documentLang)
          if (spoken) parts.push(` ${spoken} `)
          return
        }
      }
      if (element.classList.contains('katex-mathml') || element.classList.contains('iconify')) return
      if (tag === 'br') {
        parts.push(' ')
        return
      }
      if (tag === 'img') {
        const alt = (element.getAttribute('alt') || '').trim()
        if (alt) parts.push(` ${alt} `)
        return
      }
      for (const child of Array.from(element.childNodes)) walk(child)
    }
    walk(el)
    return cleanSpeech(parts.join(''))
  }

  private pickKeySentences(sentences: string[]): string[] {
    if (sentences.length <= 2) return sentences
    const picked: string[] = [sentences[0]!]
    const middle = sentences.slice(1, -1)
    const key = middle.find(sentence => /\b(remember|notice|important|key|must|always|never|therefore|means|equals|only|simply)\b/i.test(sentence))
    if (key && !picked.includes(key)) picked.push(key)
    const last = sentences[sentences.length - 1]!
    if (picked.length < 2 && last && !picked.includes(last)) picked.push(last)
    return picked
  }

  private narrateProse(el: HTMLElement): string {
    const raw = this.extractSpeechText(el)
    if (!raw) return ''
    const zh = this.documentLang === 'zh'
    const sameLang = zh ? hasCjk(raw) : !hasCjk(raw)
    if (!sameLang) {
      return zh ? '请仔细阅读屏幕上的这段说明。' : 'Read through this note on the screen carefully.'
    }
    if (/watch\s+(?:this|the)\b.*\b(?:video|overview)\b|narration and captions|(?:the\s+)?video covers/i.test(raw)) {
      return zh
        ? '这段视频会快速梳理本节的核心知识点，边看边把重点记下来。'
        : 'This short video gives a quick tour of the key ideas. Watch how the examples connect to the definitions.'
    }

    let remaining = raw
    let lead = ''
    let keep = 2
    const takeLabel = (re: RegExp, enLead: string, zhLead: string, maxSentences: number): boolean => {
      const match = remaining.match(re)
      if (!match) return false
      lead = zh ? zhLead : enLead
      remaining = remaining.slice(match[0].length).trim()
      keep = maxSentences
      return true
    }

    if (
      !takeLabel(/^worked\s+example\s*[:：\-–—]?\s*/i, 'Let\'s work through an example together.', '我们一起来看一道例题。', 3)
      && !takeLabel(/^common\s+mistake\s*[:：\-–—]?\s*/i, 'Watch out for a common mistake.', '注意一个常见错误。', 3)
      && !takeLabel(/^exam\s+tip\s*[:：\-–—]?\s*/i, 'Here\'s an exam tip.', '这里有一个考试小技巧。', 2)
      && !takeLabel(/^exam[-\s]style\s+practice\s*[:：\-–—]?\s*/i, 'Now let\'s try the exam-style practice questions.', '现在来做考试风格的综合练习。', 1)
      && !takeLabel(/^past[-\s]paper\s+practice\s*[:：\-–—]?\s*/i, 'Now let\'s try some past-paper questions.', '现在来做几道历年真题。', 1)
      && !takeLabel(/^(?:practice|practice question)\s*[:：\-–—]?\s*/i, 'Let\'s try a quick practice question.', '我们来做一道小练习。', 2)
      && !takeLabel(/^summary\s*[:：\-–—]?\s*/i, 'Let\'s summarise the key points.', '我们来总结一下关键点。', 2)
    ) {
      // No recognised label: keep prose explanation.
    }

    if (!lead && el.tagName === 'BLOCKQUOTE') {
      lead = zh ? '请记住这个提示。' : 'Keep this tip in mind.'
    }
    if (!remaining) return lead
    if (!lead && el.tagName === 'LI') {
      lead = zh ? '这里有一点需要掌握：' : 'Here is one important point:'
    }

    const sentences = splitSentences(remaining)
    let picked: string[]
    if (lead) {
      picked = sentences.slice(0, Math.max(1, keep))
    } else {
      picked = this.pickKeySentences(sentences)
    }
    let body = picked.join(zh ? '' : ' ')
    body = trimSpeech(body, zh ? 210 : 280)
    if (!body) return lead

    if (lead) {
      if (zh) {
        const joiner = /[：，。]$/.test(lead) ? '' : '：'
        return enforceLanguage(`${lead}${joiner}${body}`, this.documentLang)
      }
      const needsPause = /[.!?:]$/.test(lead) ? ' ' : '. '
      return enforceLanguage(`${lead}${needsPause}${body}`, this.documentLang)
    }

    if (zh) {
      const leadIns = ['这里的核心是：', '我们来理解一下：', '注意看：', '简单来说：', '需要掌握的是：']
      const prefix = leadIns[this.itemCounter % leadIns.length]!
      return enforceLanguage(`${prefix}${body}`, this.documentLang)
    }
    const leadIns = ['Here\'s the key idea.', 'Think of it this way.', 'Notice how this works.', 'Put simply:', 'Here\'s what you need to know.']
    const prefix = leadIns[this.itemCounter % leadIns.length]!
    return enforceLanguage(`${prefix} ${body}`, this.documentLang)
  }

  private extractQuestionNote(el: HTMLElement): string {
    const badge = el.querySelector(':scope > .mb-2 > span')
    if (!badge) return ''
    const spans = Array.from(badge.querySelectorAll(':scope > span')).filter(s => !s.classList.contains('iconify'))
    const note = (spans[0]?.textContent || '').trim()
    return note === 'Practice' || note === '练习' ? '' : note
  }

  private narrateBlock(el: HTMLElement, kind: PlayKind, index: number): string {
    const zh = this.documentLang === 'zh'
    switch (kind) {
      case 'table':
        return zh
          ? '这张表格整理了本节的关键术语，请仔细阅读每个定义，确保能用自己的话解释。'
          : 'This table summarises the key terms. Read each definition carefully and make sure you can explain each one in your own words.'
      case 'question': {
        const note = cleanSpeech(this.extractQuestionNote(el))
        const sameLang = note && (zh ? hasCjk(note) : !hasCjk(note))
        if (zh) {
          const noteText = trimSpeech(note, 110).replace(/[。！？.!?]+$/, '')
          const extra = sameLang ? `题目要求是：${noteText}。` : ''
          return `接下来做一道历年真题。${extra}请先自己读题，在屏幕上作答。`
        }
        const noteText = trimSpeech(note, 130).replace(/[.!?]+$/, '')
        const extra = sameLang ? ` ${noteText}.` : ''
        return `Now let's try a past-paper question.${extra} Read it carefully and have a go on the screen.`
      }
      case 'html': {
        const intro = this.extractWidgetIntro(el)
        if (zh) {
          if (intro.title) {
            const hint = intro.hint ? ` ${intro.hint.replace(/[。.!！?？]+$/, '')}。` : ''
            return `接下来我们动手试一试：${intro.title}。${hint}在屏幕上操作并观察变化，完成后继续。`
          }
          return index % 2 === 0
            ? '请仔细看屏幕上的这个图解，理解其中的关键关系。'
            : '试着操作一下屏幕上的互动图示，观察其中的变化。'
        }
        if (intro.title) {
          const hint = intro.hint ? ` ${intro.hint.replace(/[.!?]+$/, '')}.` : ''
          return `Now let's try the interactive activity: ${intro.title}.${hint} Explore it on screen and watch how the values change, then continue.`
        }
        return index % 2 === 0
          ? 'Take a closer look at this visual guide on screen.'
          : 'Use this interactive diagram to explore the idea hands-on.'
      }
      case 'video': {
        const name = this.videoName(el)
        const isOverview = /overview/i.test(name)
        if (zh) {
          if (name && !isOverview) return `接下来看视频讲解：${name}。请跟着画面一步一步理解。`
          return '接下来看一段简短的视频总览，它会把主要知识点串起来。'
        }
        if (name && !isOverview) return `Now let's watch a short video walkthrough: ${name}. Follow each step on screen.`
        return 'Now let\'s watch a short video overview. It brings the main ideas together.'
      }
      case 'mindmap':
        return zh
          ? '这是本节的知识导图，可以用它梳理各个知识点之间的联系。'
          : 'Here is the knowledge map for this section. Use it to see how the ideas fit together.'
      case 'math': {
        const annotation = el.querySelector('annotation[encoding="application/x-tex"]')
        const latex = annotation?.textContent || ''
        const spoken = latexToSpeech(latex, this.documentLang)
        if (!spoken) return zh ? '请关注屏幕上的这个公式。' : 'Take a look at this formula on screen.'
        return zh
          ? `我们一起来读一下这个规律：${spoken}。`
          : `Let's read this pattern together: ${spoken}.`
      }
      case 'image': {
        const alt = cleanSpeech(el.getAttribute('alt') || '')
        const sameLang = alt && (zh ? hasCjk(alt) : !hasCjk(alt))
        if (zh) return sameLang ? `请看这张图：${alt}。` : '请看屏幕上的这张图。'
        return sameLang ? `Take a look at this diagram: ${alt}.` : 'Take a look at this diagram on screen.'
      }
      case 'prose':
        return this.narrateProse(el)
      default:
        return ''
    }
  }

  // ---- Narration playback ----

  private async runFrom(startIndex: number) {
    this.stopRun()
    const token = ++this.token
    this.state.paused.value = false
    if (!this.steps.length) return

    for (let i = startIndex; i < this.steps.length; i++) {
      if (token !== this.token || !this.state.active.value) return
      this.state.step.value = i
      this.state.status.value = 'loading'
      const completed = await this.playStep(i, token)
      if (!completed || token !== this.token) return
      if (i < this.steps.length - 1) {
        const keep = await this.wait(900, token)
        if (!keep) return
      }
    }
    if (token === this.token) {
      this.state.status.value = 'done'
      this.state.caption.value = this.documentLang === 'zh'
        ? '本节讲解完毕，你可以退出播放继续阅读。'
        : 'That concludes this section. Exit playback to keep reading.'
    }
  }

  /** Compile a step into a sentence-level action timeline and execute it. */
  private async playStep(stepIndex: number, token: number): Promise<boolean> {
    const step = this.steps[stepIndex]
    if (!step) return false
    const actions = this.compileStepActions(step)
    if (!actions.length) return true
    return await this.executeStepActions(actions, token)
  }

  private buildClipsFromText(el: HTMLElement, kind: PlayKind, rawText: string): PlayClip[] {
    const text = trimSpeech(rawText, kind === 'heading' ? 160 : MAX_BLOCK_CHARS)
    if (!text) return []
    const chunks = splitIntoChunks(text, kind === 'heading' ? 140 : CHUNK_CHARS)
    if (!chunks.length) return []
    const lengths = chunks.map(chunk => Math.max(1, chunk.length))
    const totalChars = lengths.reduce((sum, value) => sum + value, 0)
    let acc = 0
    return chunks.map((chunk, idx) => {
      const start = acc
      acc += lengths[idx]!
      return {
        el,
        kind,
        text: chunk,
        firstOfEl: idx === 0,
        lastOfEl: idx === chunks.length - 1,
        charStart: start,
        charEnd: acc,
        totalChars
      }
    })
  }

  private kindOfElement(el: HTMLElement): PlayKind {
    if (/^H[1-6]$/.test(el.tagName)) return 'heading'
    if (el.matches('.tiptap-html-block')) return 'html'
    if (el.matches('.doc-embed-question, [data-question-code], .doc-embed-quiz')) return 'question'
    if (el.matches('.doc-video-hyperframes')) return 'video'
    if (el.matches('.tiptap-math-block')) return 'math'
    if (el.matches('table')) return 'table'
    if (el.matches('.mindmap-card')) return 'mindmap'
    return 'prose'
  }

  private resolvePlayTarget(selector: string | undefined, fallback: HTMLElement): HTMLElement {
    if (!selector) return fallback
    try {
      const root = document.querySelector(CONTAINER_SELECTOR) || document
      const found = root.querySelector(selector) as HTMLElement | null
      if (found) return found
    } catch {
      // invalid selector: use fallback
    }
    return fallback
  }

  private isInteractiveHtml(el: HTMLElement): boolean {
    const iframe = el.querySelector('iframe') as HTMLIFrameElement | null
    const srcdoc = iframe?.getAttribute('srcdoc') || ''
    return /data-gx-widget|gx-predict|class="gx-token|class="gx-btn|class="gx-L|class="gx-R|<button|<input|<details/.test(srcdoc)
  }

  private compileCustomScene(scene: DocPlayScriptScene, step: PlayStep): RuntimeAction[] {
    const actions: RuntimeAction[] = []
    const defaultEl = step.items[0]?.el || step.heading
    for (const item of scene.actions || []) {
      if (!item || typeof item !== 'object') continue
      if (item.type === 'speak') {
        if (!item.text) continue
        const el = this.resolvePlayTarget(item.target, defaultEl)
        const kind = this.kindOfElement(el)
        const clips = this.buildClipsFromText(el, kind, item.text)
        clips.forEach(clip => actions.push({ type: 'speak', clip }))
        continue
      }
      if (item.type === 'spotlight') {
        const el = this.resolvePlayTarget(item.target, defaultEl)
        actions.push({ type: 'spotlight', el, kind: this.kindOfElement(el) })
        continue
      }
      if (item.type === 'laser') {
        actions.push({ type: 'laser', el: this.resolvePlayTarget(item.target, defaultEl) })
        continue
      }
      if (item.type === 'annotate') {
        actions.push({ type: 'annotate', el: this.resolvePlayTarget(item.target, defaultEl), style: item.style || 'box' })
        continue
      }
      if (item.type === 'click') {
        if (item.target) {
          const el = this.resolvePlayTarget(item.target, defaultEl)
          actions.push({ type: 'click', el, selector: item.target })
        }
        continue
      }
      if (item.type === 'wait_for_user') {
        const el = this.resolvePlayTarget(item.target, defaultEl)
        actions.push({
          type: 'wait_for_user',
          el,
          variant: item.variant || (this.kindOfElement(el) === 'question' ? 'question' : 'interactive'),
          prompt: item.prompt || (this.documentLang === 'zh' ? '请在页面上试一试，然后继续。' : 'Try it on screen, then continue when you are ready.'),
          timeoutMs: clampNumber(item.timeoutMs, this.checkpointTimeoutMs, 1000, 120000)
        })
        continue
      }
      if (item.type === 'play_video') {
        const el = this.resolvePlayTarget(item.target, step.items.find(i => i.kind === 'video')?.el || defaultEl)
        actions.push({ type: 'video', el })
        continue
      }
      if (item.type === 'wait') {
        actions.push({ type: 'wait', ms: clampNumber(item.ms, 500, 0, 30000) })
      }
    }
    return actions
  }

  private compileStepActions(step: PlayStep): RuntimeAction[] {
    if (this.customScript) {
      const headingKey = normalizeHeadingKey(step.heading.textContent || '')
      const scene = this.customScript.scenes.find(s => s.heading && normalizeHeadingKey(s.heading) === headingKey)
      if (scene && Array.isArray(scene.actions) && scene.actions.length) {
        const custom = this.compileCustomScene(scene, step)
        if (custom.length) return custom
      }
    }
    const actions: RuntimeAction[] = []
    const zh = this.documentLang === 'zh'
    step.items.forEach((item, itemIndex) => {
      actions.push({ type: 'spotlight', el: item.el, kind: item.kind })
      const clips = this.buildClipsFromText(item.el, item.kind, item.text)
      clips.forEach((clip, clipIndex) => {
        actions.push({ type: 'speak', clip })
        if (clipIndex < clips.length - 1) actions.push({ type: 'wait', ms: 110 })
      })
      if (item.kind === 'question') {
        actions.push({
          type: 'wait_for_user',
          el: item.el,
          variant: 'question',
          prompt: zh ? '先试着自己作答，然后点击继续。' : 'Try the question yourself, then continue when you are ready.',
          timeoutMs: this.checkpointTimeoutMs
        })
      } else if (item.kind === 'html' && this.isInteractiveHtml(item.el)) {
        actions.push({
          type: 'wait_for_user',
          el: item.el,
          variant: 'interactive',
          prompt: zh ? '先在页面上动手试一试，完成后继续。' : 'Try the interactive block on screen, then continue when you are ready.',
          timeoutMs: this.checkpointTimeoutMs
        })
      } else if (item.kind === 'video') {
        actions.push({ type: 'video', el: item.el })
      }
      if (itemIndex < step.items.length - 1) actions.push({ type: 'wait', ms: 520 })
    })
    return actions
  }

  private async executeStepActions(actions: RuntimeAction[], token: number): Promise<boolean> {
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i]!
      if (token !== this.token || !this.state.active.value) return false
      if (action.type === 'spotlight') {
        if (this.activeFocusEl === action.el) {
          this.setSpotlight(action.el, action.kind)
        } else {
          const focused = await this.focusElement(action.el, action.kind, token)
          if (!focused) return false
        }
        continue
      }
      if (action.type === 'laser') {
        this.cursorOverride = { el: action.el, until: performance.now() + 1400 }
        this.pulseCursor()
        continue
      }
      if (action.type === 'annotate') {
        this.setAnnotation(action.el, action.style)
        continue
      }
      if (action.type === 'speak') {
        const clip = action.clip
        if (this.activeFocusEl !== clip.el) {
          const focused = await this.focusElement(clip.el, clip.kind, token)
          if (!focused) return false
        }
        this.currentClipMeta = clip
        this.state.caption.value = clip.text
        const url = await this.fetchAudioUrl(clip.text, token).catch(() => null)
        if (token !== this.token) return false
        if (!url) continue
        for (let j = i + 1; j < actions.length; j++) {
          const next = actions[j]
          if (next?.type === 'speak') {
            void this.fetchAudioUrl(next.clip.text, token).catch(() => {})
            break
          }
        }
        const ready = await this.waitReady(token)
        if (!ready) return false
        const played = await this.playUrl(url, token)
        if (token !== this.token) return false
        if (!played && this.state.status.value === 'error') return false
        continue
      }
      if (action.type === 'click') {
        if (action.el && action.el.isConnected) {
          this.cursorOverride = { el: action.el, until: performance.now() + 1200 }
          this.pulseCursor()
          action.el.click()
        } else if (action.selector && this.activeDemo?.iframe?.contentWindow) {
          this.activeDemo.iframe.contentWindow.postMessage({ type: 'doc-play:click-selector', selector: action.selector, token: this.activeDemo.token }, '*')
        }
        continue
      }
      if (action.type === 'wait_for_user') {
        const keep = await this.runCheckpoint(action, token)
        if (!keep) return false
        continue
      }
      if (action.type === 'video') {
        const ok = await this.playVideoItem(action.el, token)
        if (!ok || token !== this.token) return false
        continue
      }
      if (action.type === 'wait') {
        const keep = await this.wait(action.ms, token)
        if (!keep) return false
      }
    }
    return true
  }

  private questionFeedback(el: HTMLElement, reason: 'user' | 'continue' | 'timeout'): string {
    const zh = this.documentLang === 'zh'
    const text = (el.innerText || '').toLowerCase()
    if (reason === 'timeout') {
      return zh ? '我们先来看屏幕上的答案和解析。' : 'Let\'s look at the answer and explanation on screen.'
    }
    if (/incorrect|not quite|wrong|回答错误|答错/.test(text)) {
      return zh ? '还差一点，我们一起来看解析，找到需要调整的步骤。' : 'Not quite — let\'s read the explanation and find the step to adjust.'
    }
    if (/correct answer|explanation|correct!|正确答案|解析|回答正确|答对/.test(text)) {
      return zh ? '做得很好，请再核对一下解析和步骤。' : 'Well done — check the explanation to confirm your method.'
    }
    return zh ? '完成得不错，我们继续。' : 'Nice work — let us continue.'
  }

  private async speakAdHoc(text: string, token: number): Promise<boolean> {
    const cleaned = enforceLanguage(text, this.documentLang).trim()
    if (!cleaned) return true
    this.currentClipMeta = null
    this.state.caption.value = cleaned
    const url = await this.fetchAudioUrl(cleaned, token).catch(() => null)
    if (token !== this.token) return false
    if (!url) return true
    const ready = await this.waitReady(token)
    if (!ready) return false
    await this.playUrl(url, token)
    return token === this.token && this.state.active.value
  }

  private async runCheckpoint(action: Extract<RuntimeAction, { type: 'wait_for_user' }>, token: number): Promise<boolean> {
    this.state.waiting.value = true
    this.state.status.value = 'waiting'
    this.state.caption.value = action.prompt
    const el = action.el
    const reason = await new Promise<'user' | 'continue' | 'timeout'>((resolve) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | null = null
      const cleanups: Array<() => void> = []
      const done = (value: 'user' | 'continue' | 'timeout') => {
        if (settled) return
        settled = true
        if (timer) clearTimeout(timer)
        cleanups.forEach(fn => fn())
        this.checkpointResolve = null
        this.checkpointCancel = null
        this.state.waiting.value = false
        resolve(value)
      }
      this.checkpointResolve = done
      this.checkpointCancel = () => done('continue')

      if (action.variant === 'question') {
        const buttons = Array.from(el.querySelectorAll('button, [role="button"]')) as HTMLElement[]
        const actionButtons = buttons.filter(btn => /submit|show answer|check|confirm|提交|查看答案|检查|确认/i.test((btn.textContent || '').trim()))
        const targets = actionButtons.length ? actionButtons : [el]
        const onClick = () => done('user')
        targets.forEach(target => target.addEventListener('click', onClick, true))
        cleanups.push(() => targets.forEach(target => target.removeEventListener('click', onClick, true)))
        const onKey = (e: Event) => {
          if (e instanceof KeyboardEvent && e.key === 'Enter') done('user')
        }
        el.addEventListener('keydown', onKey, true)
        cleanups.push(() => el.removeEventListener('keydown', onKey, true))
      } else {
        const iframe = el.querySelector('iframe') as HTMLIFrameElement | null
        if (iframe?.contentWindow) {
          const demoToken = `docplay-${++this.demoSeq}`
          this.activeDemo = { el, iframe, kind: 'html', token: demoToken }
          iframe.contentWindow.postMessage({ type: 'doc-play:arm', token: demoToken }, '*')
          cleanups.push(() => this.stopItemDemo())
        }
      }
      timer = setTimeout(() => done('timeout'), action.timeoutMs)
    })

    if (token !== this.token || !this.state.active.value) return false
    if (this.state.status.value === 'waiting') this.state.status.value = 'speaking'
    if (action.variant === 'question') {
      const feedback = this.questionFeedback(el, reason)
      if (feedback) {
        const keep = await this.speakAdHoc(feedback, token)
        if (!keep) return false
      }
    } else if (reason === 'timeout') {
      this.state.caption.value = this.documentLang === 'zh' ? '我们来看一下它是怎么操作的。' : 'Let me show you how it works.'
      this.startItemDemo(el, 'html')
      const keep = await this.wait(3600, token)
      this.stopItemDemo()
      if (!keep) return false
    }
    return true
  }

  private async playVideoItem(el: HTMLElement, token: number): Promise<boolean> {
    const iframe = el.querySelector('iframe') as HTMLIFrameElement | null
    if (!iframe) return true
    this.startItemDemo(el, 'video')
    const name = this.videoName(el)
    const isOverview = !name || /overview/i.test(name)
    this.state.caption.value = this.documentLang === 'zh'
      ? (isOverview ? '正在播放视频总览…' : `正在播放视频讲解：${name}…`)
      : (isOverview ? 'Playing the video overview…' : `Playing the video walkthrough: ${name}…`)
    const ended = await this.waitForVideoEnd(token)
    if (token !== this.token || !this.state.active.value) return false
    this.stopItemDemo()
    return ended
  }

  private fetchAudioUrl(text: string, token: number): Promise<string> {
    const voice = this.voice
    const key = `${voice}|${this.rate}|${this.pitch}|${this.volume}|${text}`
    let promise = this.audioUrls.get(key)
    if (!promise) {
      promise = fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice, rate: this.rate, pitch: this.pitch, volume: this.volume, pagePath: currentPagePath() })
      }).then(async (res) => {
        if (!res.ok) throw new Error(`TTS ${res.status}`)
        const blob = await res.blob()
        if (token !== this.token) throw new Error('cancelled')
        const url = URL.createObjectURL(blob)
        this.resolvedUrls.add(url)
        return url
      }).catch((err) => {
        this.audioUrls.delete(key)
        throw err
      })
      this.audioUrls.set(key, promise)
    }
    return promise
  }

  private playUrl(url: string, token: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (token !== this.token) {
        resolve(false)
        return
      }
      const audio = new Audio(url)
      audio.preload = 'auto'
      this.currentAudio = audio
      let settled = false
      const finish = (ok: boolean) => {
        if (settled) return
        settled = true
        audio.onended = null
        audio.onerror = null
        audio.onplay = null
        this.cancelClip = null
        if (this.currentAudio === audio) {
          this.currentAudio = null
          this.state.speaking.value = false
        }
        resolve(ok)
      }
      this.cancelClip = () => {
        this.state.speaking.value = false
        try {
          audio.pause()
        } catch {
          // ignore
        }
        finish(false)
      }
      audio.onended = () => finish(true)
      audio.onerror = () => finish(false)
      audio.onplay = () => {
        if (token === this.token) {
          this.state.speaking.value = true
          this.state.status.value = 'speaking'
        }
      }
      audio.play().catch((err: unknown) => {
        const name = (err as { name?: string } | null)?.name
        if (name === 'AbortError') return
        if (this.state.paused.value) return
        this.state.status.value = 'error'
        this.state.error.value = (err as { message?: string } | null)?.message || 'audio play failed'
        this.state.caption.value = this.documentLang === 'zh'
          ? '浏览器阻止了音频播放，请点击“继续”重试。'
          : 'The browser blocked audio playback. Click Resume to try again.'
        finish(false)
      })
    })
  }

  private async waitReady(token: number): Promise<boolean> {
    while (token === this.token && this.state.active.value) {
      if (!this.state.paused.value) return true
      await sleep(100)
    }
    return false
  }

  private async wait(ms: number, token: number): Promise<boolean> {
    let remaining = ms
    if (remaining <= 0) return this.waitReady(token)
    while (remaining > 0) {
      if (token !== this.token || !this.state.active.value) return false
      if (this.state.paused.value) {
        await sleep(100)
        return this.wait(remaining, token)
      }
      const chunk = Math.min(remaining, 80)
      await sleep(chunk)
      remaining -= chunk
    }
    return token === this.token && this.state.active.value
  }

  // ---- Focus highlight + continuous cursor / scroll follow ----

  private async focusElement(el: HTMLElement, kind: PlayKind, token: number): Promise<boolean> {
    this.stopItemDemo()
    if (kind === 'html') {
      const frame = el.querySelector('iframe') as HTMLIFrameElement | null
      try {
        frame?.contentWindow?.postMessage({ type: 'doc-play:mode', enabled: true }, '*')
      } catch {
        // ignore
      }
    }
    const isHeading = kind === 'heading'
    if (this.activeHighlight && this.activeHighlight !== el) {
      this.activeHighlight.classList.remove('doc-play-focus', 'doc-play-focus-heading')
    }
    this.activeHighlight = el
    this.activeFocusEl = el
    this.activeItemProgress = 0
    el.classList.add(isHeading ? 'doc-play-focus-heading' : 'doc-play-focus')

    const keep = await this.alignToElement(el, isHeading, token)
    if (!keep) return false
    this.setSpotlight(el, kind)
    this.pulseCursor()
    return true
  }

  private clearHighlight() {
    if (this.activeHighlight) {
      this.activeHighlight.classList.remove('doc-play-focus', 'doc-play-focus-heading')
    }
    this.activeHighlight = null
    this.activeFocusEl = null
    this.spotlightEl = null
    this.annotationEl = null
    this.hideOverlays()
  }

  private setSpotlight(el: HTMLElement | null, kind?: PlayKind) {
    this.spotlightEl = el
    if (!el) {
      this.annotationEl = null
      return
    }
    if (kind === 'math') this.setAnnotation(el, 'box')
    else if (kind === 'heading') this.setAnnotation(el, 'underline')
    else this.annotationEl = null
  }

  /** Tell htmlBlock iframes to enlarge their embedded typography in teacher play mode. */
  private applyEmbeddedPlayMode(enabled: boolean) {
    const root = document.querySelector(CONTAINER_SELECTOR)
    if (!root) return
    root.querySelectorAll('.tiptap-html-block iframe').forEach((frame) => {
      try {
        const iframe = frame as HTMLIFrameElement
        iframe.contentWindow?.postMessage({ type: 'doc-play:mode', enabled }, '*')
      } catch {
        // iframe not ready / detached
      }
    })
  }

  private setAnnotation(el: HTMLElement | null, style: 'box' | 'underline') {
    this.annotationEl = el
    this.annotationStyle = style
  }

  private mountOverlays() {
    if (this.spotlightNode) return
    const spot = document.createElement('div')
    spot.className = 'doc-play-spotlight'
    spot.setAttribute('aria-hidden', 'true')
    document.body.appendChild(spot)
    this.spotlightNode = spot
    const laser = document.createElement('div')
    laser.className = 'doc-play-laser'
    laser.setAttribute('aria-hidden', 'true')
    document.body.appendChild(laser)
    this.laserNode = laser
    const ann = document.createElement('div')
    ann.className = 'doc-play-annotation'
    ann.setAttribute('aria-hidden', 'true')
    document.body.appendChild(ann)
    this.annotationNode = ann
  }

  private unmountOverlays() {
    this.spotlightNode?.remove()
    this.laserNode?.remove()
    this.annotationNode?.remove()
    this.spotlightNode = null
    this.laserNode = null
    this.annotationNode = null
    this.spotlightEl = null
    this.annotationEl = null
  }

  private hideOverlays() {
    if (this.spotlightNode) this.spotlightNode.style.opacity = '0'
    if (this.laserNode) this.laserNode.style.opacity = '0'
    if (this.annotationNode) this.annotationNode.style.opacity = '0'
  }

  private syncOverlays() {
    const spot = this.spotlightNode
    if (spot) {
      if (this.spotlightEl && this.spotlightEl.isConnected) {
        const rect = this.spotlightEl.getBoundingClientRect()
        const pad = 10
        const left = Math.max(-200, rect.left - pad)
        const top = Math.max(-200, rect.top - pad)
        const width = Math.min(Math.max(24, rect.width + pad * 2), window.innerWidth + 400)
        const height = Math.min(Math.max(24, rect.height + pad * 2), window.innerHeight + 400)
        spot.style.opacity = '1'
        spot.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`
        spot.style.width = `${Math.round(width)}px`
        spot.style.height = `${Math.round(height)}px`
      } else {
        spot.style.opacity = '0'
      }
    }
    const annotation = this.annotationNode
    if (annotation) {
      if (this.annotationEl && this.annotationEl.isConnected) {
        const rect = this.annotationEl.getBoundingClientRect()
        annotation.classList.toggle('is-box', this.annotationStyle === 'box')
        annotation.classList.toggle('is-underline', this.annotationStyle === 'underline')
        annotation.style.opacity = '1'
        if (this.annotationStyle === 'box') {
          const pad = 7
          annotation.style.transform = `translate3d(${Math.round(rect.left - pad)}px, ${Math.round(rect.top - pad)}px, 0)`
          annotation.style.width = `${Math.round(rect.width + pad * 2)}px`
          annotation.style.height = `${Math.round(rect.height + pad * 2)}px`
        } else {
          annotation.style.transform = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.bottom - 3)}px, 0)`
          annotation.style.width = `${Math.round(rect.width)}px`
          annotation.style.height = '6px'
        }
      } else {
        annotation.style.opacity = '0'
      }
    }
    const laser = this.laserNode
    if (laser) {
      laser.style.opacity = this.showCursor ? '1' : '0'
      laser.style.transform = `translate3d(${Math.round(this.cursorPos.x)}px, ${Math.round(this.cursorPos.y)}px, 0)`
    }
  }

  private getScroller(): HTMLElement | null {
    if (this.scroller && this.scroller.isConnected) return this.scroller
    const article = document.querySelector(CONTAINER_SELECTOR) as HTMLElement | null
    let node: HTMLElement | null = article
    while (node) {
      const overflow = getComputedStyle(node).overflowY
      if (/(auto|scroll)/.test(overflow) && node.scrollHeight > node.clientHeight + 4) {
        this.scroller = node
        return node
      }
      node = node.parentElement
    }
    this.scroller = null
    return null
  }

  private getViewBounds(): { top: number, bottom: number } {
    const scroller = this.getScroller()
    if (scroller) {
      const rect = scroller.getBoundingClientRect()
      return { top: rect.top, bottom: rect.bottom }
    }
    return { top: 0, bottom: window.innerHeight }
  }

  private scrollByDelta(delta: number) {
    if (!delta) return
    const scroller = this.getScroller()
    if (scroller) scroller.scrollTop += delta
    else window.scrollBy(0, delta)
  }

  private async alignToElement(el: HTMLElement, isHeading: boolean, token: number): Promise<boolean> {
    if (!this.autoScroll) return true
    const scroller = this.getScroller()
    const bounds = this.getViewBounds()
    const visibleH = bounds.bottom - bounds.top
    const topMargin = 64
    const bottomMargin = 148
    const rect = el.getBoundingClientRect()
    let delta = 0
    if (isHeading) {
      delta = rect.top - (bounds.top + 44)
    } else if (rect.height > visibleH - topMargin - bottomMargin) {
      // A tall block (HTML widget, question, long prose): start from its top edge.
      if (rect.top < bounds.top + topMargin - 12 || rect.top > bounds.top + topMargin + 96) {
        delta = rect.top - (bounds.top + topMargin)
      }
    } else if (rect.top < bounds.top + topMargin || rect.bottom > bounds.bottom - bottomMargin) {
      const comfortable = Math.max(120, visibleH - topMargin - bottomMargin)
      const top = rect.height <= comfortable
        ? bounds.top + topMargin + (comfortable - rect.height) / 2
        : bounds.top + topMargin
      delta = rect.top - top
    }
    if (Math.abs(delta) > 6) {
      this.followSuppressUntil = performance.now() + 430
      if (scroller) scroller.scrollTo({ top: scroller.scrollTop + delta, behavior: 'smooth' })
      else window.scrollTo({ top: window.scrollY + delta, behavior: 'smooth' })
      await sleep(360)
      if (token !== this.token || !this.state.active.value) return false
    }
    return true
  }

  private getClipProgress(): number {
    const audio = this.currentAudio
    if (!audio) return 0
    const duration = audio.duration
    const current = audio.currentTime
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(current)) return 0
    return Math.max(0, Math.min(1, current / duration))
  }

  private startCursorLoop() {
    if (this.cursorRaf) return
    const tick = () => {
      this.cursorRaf = requestAnimationFrame(tick)
      if (!this.state.active.value) return
      this.updateCursorAndScroll()
    }
    this.cursorRaf = requestAnimationFrame(tick)
  }

  private stopCursorLoop() {
    if (this.cursorRaf) cancelAnimationFrame(this.cursorRaf)
    this.cursorRaf = 0
  }

  private updateCursorAndScroll() {
    if (this.state.paused.value) {
      this.hideOverlays()
      return
    }
    const el = this.activeFocusEl
    if (!el) return
    const clip = this.currentClipMeta
    if (clip) {
      const clipProgress = this.getClipProgress()
      const span = Math.max(1, clip.charEnd - clip.charStart)
      const consumed = clip.charStart + clipProgress * span
      this.activeItemProgress = Math.max(0, Math.min(1, consumed / Math.max(1, clip.totalChars)))
    }
    const progress = this.activeItemProgress
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    const horizontalPad = Math.min(36, rect.width * 0.1)
    const usableWidth = Math.max(24, rect.width - horizontalPad * 2)
    const usableHeight = Math.max(8, rect.height - 14)
    let rawX = rect.left + horizontalPad + usableWidth * (0.5 + 0.3 * Math.sin(progress * Math.PI * 4 + 0.5))
    let rawY = rect.top + 7 + usableHeight * progress
    const override = this.cursorOverride
    if (override && performance.now() < override.until) {
      if (override.iframe && override.iframe.isConnected && override.relX !== undefined && override.relY !== undefined) {
        const frameRect = override.iframe.getBoundingClientRect()
        const scaleX = frameRect.width / Math.max(1, override.iframe.clientWidth)
        const scaleY = frameRect.height / Math.max(1, override.iframe.clientHeight)
        rawX = frameRect.left + override.relX * scaleX
        rawY = frameRect.top + override.relY * scaleY
      } else if (override.el && override.el.isConnected) {
        const targetRect = override.el.getBoundingClientRect()
        rawX = targetRect.left + Math.min(targetRect.width * 0.5, 260)
        rawY = targetRect.top + Math.min(Math.max(targetRect.height * 0.5, 18), 64)
      }
    }

    if (this.cursorEl) {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const targetX = Math.max(16, Math.min(vw - 36, rawX))
      const targetY = Math.max(16, Math.min(vh - 36, rawY))
      this.cursorTarget.x = targetX
      this.cursorTarget.y = targetY
      // Smooth the pointer toward the moving reading target.
      this.cursorPos.x += (this.cursorTarget.x - this.cursorPos.x) * 0.12
      this.cursorPos.y += (this.cursorTarget.y - this.cursorPos.y) * 0.12
      this.cursorEl.style.transform = `translate3d(${Math.round(this.cursorPos.x)}px, ${Math.round(this.cursorPos.y)}px, 0)`
    }
    this.syncOverlays()
    if (this.state.waiting.value) return

    if (!this.autoScroll) return
    if (performance.now() < this.followSuppressUntil) return
    const bounds = this.getViewBounds()
    const topMargin = 72
    const bottomMargin = 150
    const bandTop = bounds.top + topMargin
    const bandBottom = bounds.bottom - bottomMargin
    if (rawY > bandBottom) {
      this.scrollByDelta((rawY - bandBottom) * 0.18)
    } else if (rawY < bandTop) {
      this.scrollByDelta((rawY - bandTop) * 0.18)
    }
  }

  private mountCursor() {
    if (this.cursorEl) return
    const el = document.createElement('div')
    el.className = 'doc-play-cursor'
    el.setAttribute('aria-hidden', 'true')
    el.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" xmlns="http://www.w3.org/2000/svg">'
      + '<path d="M4 2.5L19.5 12.2L12.4 13.4L9.1 20.2L4 2.5Z" fill="#ffffff" stroke="#1e293b" stroke-width="1.5" stroke-linejoin="round"/>'
      + '</svg>'
    document.body.appendChild(el)
    this.cursorEl = el
    this.cursorPos.x = Math.round(window.innerWidth * 0.6)
    this.cursorPos.y = Math.round(window.innerHeight * 0.55)
    this.cursorTarget.x = this.cursorPos.x
    this.cursorTarget.y = this.cursorPos.y
    el.style.transform = `translate3d(${this.cursorPos.x}px, ${this.cursorPos.y}px, 0)`
  }

  private unmountCursor() {
    if (this.clickTimer) {
      clearTimeout(this.clickTimer)
      this.clickTimer = 0
    }
    this.cursorEl?.remove()
    this.cursorEl = null
  }

  private pulseCursor() {
    const cursor = this.cursorEl
    if (!cursor) return
    cursor.classList.remove('is-clicking')
    // force reflow so the ripple animation restarts on every click
    void cursor.offsetWidth
    cursor.classList.add('is-clicking')
    if (this.clickTimer) clearTimeout(this.clickTimer)
    this.clickTimer = window.setTimeout(() => {
      if (this.cursorEl) this.cursorEl.classList.remove('is-clicking')
    }, 680)
  }

  private revokeAudio() {
    for (const url of this.resolvedUrls) URL.revokeObjectURL(url)
    this.resolvedUrls.clear()
    this.audioUrls.clear()
  }
}

let engine: DocPlayEngine | null = null

export function useDocPlay() {
  const state: DocPlayState = {
    active: useState<boolean>('doc:play:active', () => false),
    step: useState<number>('doc:play:step', () => 0),
    total: useState<number>('doc:play:total', () => 0),
    paused: useState<boolean>('doc:play:paused', () => false),
    waiting: useState<boolean>('doc:play:waiting', () => false),
    speaking: useState<boolean>('doc:play:speaking', () => false),
    caption: useState<string>('doc:play:caption', () => ''),
    status: useState<DocPlayStatus>('doc:play:status', () => 'idle'),
    error: useState<string>('doc:play:error', () => ''),
    meta: useState<Record<string, unknown> | null>('doc:play:meta', () => null),
    settings: useState<DocPlayGlobalSettings | null>('doc:play:settings', () => null)
  }

  const getEngine = () => {
    if (!import.meta.client) return null
    if (!engine) engine = new DocPlayEngine(state)
    return engine
  }

  const setSectionMeta = (meta: Record<string, unknown> | null | undefined) => {
    state.meta.value = meta && typeof meta === 'object' ? meta : null
  }

  return {
    ...state,
    setSectionMeta,
    togglePlay: () => getEngine()?.toggle(),
    exitPlay: () => getEngine()?.exit(),
    togglePause: () => getEngine()?.togglePause(),
    continueWait: () => getEngine()?.continueWait(),
    pauseNarration: () => getEngine()?.pauseForOverlay() ?? false,
    resumeNarration: () => getEngine()?.resumeFromOverlay(),
    goToStep: (index: number) => getEngine()?.goToStep(index),
    goToHeading: (id: string) => getEngine()?.goToHeading(id),
    nextStep: () => getEngine()?.nextStep(),
    prevStep: () => getEngine()?.prevStep(),
    replayStep: () => getEngine()?.replayStep(),
    dispose: () => {
      engine?.dispose()
      engine = null
    }
  }
}
