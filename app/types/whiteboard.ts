export type WhiteboardBlockType = 'markdown' | 'katex' | 'svg' | 'html' | 'course-html'

export interface WhiteboardBlock {
  type: WhiteboardBlockType
  content: string
  caption?: string
}

export interface WhiteboardSource {
  /** Source kind contributed by the owning module (e.g. course, item). */
  kind: string
  title: string
  subtitle?: string
  itemId?: number
}

/** One narrated beat of the whiteboard explanation, optionally preceded by a click. */
export interface WhiteboardStep {
  /** CSS selector inside the embedded course interactive widget. */
  click?: string
  /** CSS selector of the region to outline/highlight inside the course widget. */
  focus?: string
  /** Index of the whiteboard block to outline/highlight (non-widget boards). */
  block?: number
  /** Exact spoken line for the digital human. */
  say: string
}

export interface WhiteboardAction {
  id: number
  click?: string
  focus?: string
  block?: number
}

/** Follow-up check question shown after the explanation finishes. */
export interface WhiteboardQuiz {
  question: string
  options: string[]
  answerIndex: number
  explanation?: string
  itemId?: number
}

export interface WhiteboardData {
  title: string
  subtitle?: string
  blocks: WhiteboardBlock[]
  /** Plain-text script the voice avatar follows while explaining the board. */
  narration: string
  /** Synchronized click + speech beats (falls back to narration when absent). */
  steps?: WhiteboardStep[]
  /** Optional check question to close the learning loop. */
  quiz?: WhiteboardQuiz
  /** Whether the step script came from authored course assets or the LLM. */
  scriptSource?: 'authored' | 'generated' | 'none'
  usedCourseMaterial: boolean
  sources: WhiteboardSource[]
  mode?: 'course-widget' | 'course-text' | 'generated'
}

export interface WhiteboardPlayback {
  state: 'idle' | 'playing' | 'paused' | 'done'
  stepIndex: number
  totalSteps: number
  stepText?: string
}

export interface WhiteboardState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  question?: string
  data?: WhiteboardData | null
  error?: string
  action?: WhiteboardAction
  playback?: WhiteboardPlayback
}

/** Something the student did on the whiteboard (clicked a block/widget or drew). */
export interface WhiteboardUserAction {
  id?: string
  at?: number
  type: 'block-click' | 'widget-click' | 'widget-change' | 'draw' | 'draw-clear'
  block?: number
  label?: string
  selector?: string
  detail?: string
  /** Normalised region (0..1) for a drawn stroke inside the board viewport. */
  region?: { x: number, y: number, w: number, h: number }
  /** Current widget state summary captured after a widget interaction. */
  state?: string
}

export interface WhiteboardContextPayload {
  title: string
  subtitle?: string
  question?: string
  mode?: string
  blocks: Array<{ index: number, type: string, caption?: string, text?: string }>
  actions: WhiteboardUserAction[]
}

/**
 * Stable key for the same generated whiteboard content (title + blocks).
 * Shared by the panel and any favorites backend so the same board keeps
 * one favorite entry even when regenerated for a follow-up question.
 */
export function whiteboardFavoriteKey(data: Pick<WhiteboardData, 'title' | 'blocks'>): string {
  const source = `${data.title ?? ''}|${(data.blocks ?? []).map(block => `${block.type}:${block.content}`).join('|')}`
  let hash = 0x811C9DC5
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `wbf-${hash.toString(16).padStart(8, '0')}-${source.length}`
}

/** Summary row of a favorited digital-human whiteboard. */
export interface WhiteboardFavoriteSummary {
  id: string
  key: string
  title: string
  question: string
  mode: string
  sourceTitle: string
  blockCount: number
  stepCount: number
  hasQuiz: boolean
  favoritedAt: string
}

/** Full saved whiteboard snapshot opened from the favorites list. */
export interface WhiteboardFavoriteDetail extends WhiteboardFavoriteSummary {
  data: WhiteboardData
}
