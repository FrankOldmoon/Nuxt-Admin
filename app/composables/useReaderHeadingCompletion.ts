import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import type { ReaderQuestionProgress } from './useReaderProgress'

/**
 * TOC heading completion based on reading the blocks under the heading.
 *
 * A heading is complete when:
 * - the heading itself has been encountered in the article body (never via the TOC),
 * - every top-level block below it (until the next heading) has been hovered,
 * - for `igcseQuestion` blocks, the reader only needs to have answered it
 *   (right or wrong); hover alone does not complete a question.
 *
 * Seen blocks are persisted per user on the server so the initial TOC state is
 * rendered during SSR (no client-side flash), and question progress comes from
 * the registered reader-progress provider (also resolved during SSR).
 */
type CompletionBlock =
  | { key: string; kind: 'seen' }
  | { key: string; kind: 'question'; code: string }

interface HeadingCompletionOptions {
  container: () => string
  sectionKey: () => string
  progress: () => Record<string, ReaderQuestionProgress>
  /** Tiptap JSON for the current section (used to render completion in SSR). */
  json?: () => any
  /** Tiptap JSON currently rendered in the article (paged view renders a subset). */
  activeJson?: () => any
  /** 0-based page index while in heading-paged mode, -1 for continuous scroll. */
  pageIndex?: () => number
  /** Section title (mirrors the TOC's level-1 title heading). */
  title?: () => string | null | undefined
  /** Called once when a heading transitions to complete by a user action. */
  onHeadingDone?: (headingId: string) => void
}

function extractNodeText(node: any): string {
  const parts: string[] = []
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return
    if (n.type === 'text' && typeof n.text === 'string') parts.push(n.text)
    if (Array.isArray(n.content)) n.content.forEach(walk)
  }
  walk(node)
  return parts.join(' ').trim()
}

/** Same heading ids / block keys as the client DOM rebuild below. */
function buildSegmentsFromJson(json: any, title: string | null | undefined): Record<string, CompletionBlock[]> {
  const next: Record<string, CompletionBlock[]> = {}
  if (!json || typeof json !== 'object') return next

  // `igcseBlock` wrappers are rendered as nested editors; flatten them so
  // headings inside reusable blocks become real segments and questions land
  // under the heading that visually precedes them.
  const flat: any[] = []
  const collect = (nodes: any) => {
    if (!Array.isArray(nodes)) return
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue
      if (node.type === 'igcseBlock') {
        collect(node.content)
        continue
      }
      flat.push(node)
    }
  }
  collect(json.content)

  const rawHeadings: Array<{ node: any; level: number; text: string; id?: string }> = []
  for (const node of flat) {
    if (node.type === 'heading' && [1, 2, 3].includes(Number(node.attrs?.level))) {
      const text = extractNodeText(node)
      if (text) rawHeadings.push({ node, level: Number(node.attrs.level), text })
    }
  }

  const titleText = String(title ?? '').trim()
  const titleInBody = !!titleText && rawHeadings.some(h => h.level === 1 && h.text === titleText)
  let counter = 0
  const nextHeadingId = () => `heading-${++counter}`

  let currentId = ''
  if (titleText && !titleInBody) {
    currentId = nextHeadingId()
    next[currentId] = [{ key: `h:${currentId}`, kind: 'seen' }]
  }
  for (const heading of rawHeadings) heading.id = nextHeadingId()
  const headingIdByNode = new Map(rawHeadings.map(h => [h.node, h.id]))

  let blockIndex = 0
  for (const node of flat) {
    const headingId = headingIdByNode.get(node)
    if (headingId) {
      currentId = headingId
      blockIndex = 0
      next[currentId] = [{ key: `h:${currentId}`, kind: 'seen' }]
      continue
    }
    if (!currentId) continue
    const isQuestion = node?.type === 'igcseQuestion'
    const code = isQuestion ? String(node?.attrs?.code ?? '').trim() : ''
    if (isQuestion && code) {
      next[currentId]!.push({ key: `q:${code}`, kind: 'question', code })
    } else if (node?.type === 'igcseQuiz') {
      let raw = node?.attrs?.questions ?? node?.attrs?.codes
      if (typeof raw === 'string') {
        try {
          raw = JSON.parse(raw)
        } catch {
          raw = []
        }
      }
      const codes: string[] = Array.isArray(raw)
        ? raw.flatMap((entry: any): string[] => {
            if (typeof entry === 'string') return entry.trim() ? [entry.trim()] : []
            if (entry && typeof entry === 'object') {
              const value = String(entry.code ?? '').trim()
              return value ? [value] : []
            }
            return []
          })
        : []
      if (codes.length) {
        for (const quizCode of codes) {
          next[currentId]!.push({ key: `q:${quizCode}`, kind: 'question', code: quizCode })
        }
      } else {
        next[currentId]!.push({ key: `blk:${currentId}:${blockIndex++}`, kind: 'seen' })
      }
    } else {
      next[currentId]!.push({ key: `blk:${currentId}:${blockIndex++}`, kind: 'seen' })
    }
  }
  return next
}

export function useReaderHeadingCompletion(options: HeadingCompletionOptions) {
  const route = useRoute()
  const { isLoggedIn } = useAuth()
  const requestFetch = useRequestFetch()
  const seen = useState<Record<string, Record<string, true>>>('reader:seen-blocks', () => ({}))
  const notified = useState<Record<string, Record<string, true>>>('reader:heading-notified', () => ({}))
  const segments = shallowRef<Record<string, CompletionBlock[]>>(
    buildSegmentsFromJson(options.json?.(), options.title?.())
  )

  let blockKeyByEl = new WeakMap<Element, string>()
  let root: HTMLElement | null = null
  let observedEditor: HTMLElement | null = null
  let observer: MutationObserver | null = null
  let rafId = 0
  let pagedSeenTimer: ReturnType<typeof setTimeout> | null = null
  let lastPagedSeenIndex = -1

  function mergeSeen(section: string, keys: string[]) {
    if (!section || !keys.length) return
    const bucket = { ...(seen.value[section] ?? {}) }
    let changed = false
    for (const key of keys) {
      if (key && !bucket[key]) {
        bucket[key] = true
        changed = true
      }
    }
    if (changed) seen.value = { ...seen.value, [section]: bucket }
  }

  // Load persisted seen blocks for this section. On the server this runs before
  // rendering and populates `seen` so completed headings are part of the SSR
  // HTML; on the client it re-hydrates when switching sections.
  useAsyncData(
    () => `doc:reader-seen:${options.sectionKey()}`,
    async () => {
      if (!isLoggedIn.value) return [] as string[]
      const docId = Number(route.params.docId)
      const sectionId = Number(route.params.sectionId)
      if (!Number.isSafeInteger(docId) || docId <= 0 || !Number.isSafeInteger(sectionId) || sectionId <= 0) {
        return [] as string[]
      }
      // The layout's SSR bootstrap may have already populated this section.
      const cached = Object.keys(seen.value[options.sectionKey()] ?? {})
      if (cached.length) return cached
      try {
        const res = await requestFetch<{ keys?: string[] }>('/api/doc/reader/seen', {
          query: { docId, sectionId }
        })
        const keys = Array.isArray(res?.keys) ? res.keys : []
        mergeSeen(options.sectionKey(), keys)
        return keys
      } catch {
        return [] as string[]
      }
    },
    { default: () => [] as string[], watch: [() => options.sectionKey()] }
  )

  watch(
    () => [options.json?.(), options.title?.()],
    () => {
      // SSR / section switch: the full JSON is the source of truth for all
      // headings and their blocks/questions.
      segments.value = buildSegmentsFromJson(options.json?.(), options.title?.())
    }
  )

  watch(
    () => [options.activeJson?.(), options.pageIndex?.()],
    () => {
      if (!import.meta.client) return
      nextTick(() => {
        rebuild()
        schedulePagedSeen()
      })
    }
  )

  // ---- Persist newly seen blocks to the server (batched) ----
  let pendingSync: { docId: number; sectionId: number; keys: Set<string> } | null = null
  let syncTimer: ReturnType<typeof setTimeout> | null = null

  async function flushServerSeen(useBeacon = false) {
    if (syncTimer) {
      clearTimeout(syncTimer)
      syncTimer = null
    }
    const batch = pendingSync
    pendingSync = null
    if (!batch || !batch.keys.size) return
    const keys = [...batch.keys]
    if (useBeacon && import.meta.client && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([JSON.stringify({ docId: batch.docId, sectionId: batch.sectionId, keys })], { type: 'application/json' })
      navigator.sendBeacon('/api/doc/reader/seen', blob)
      return
    }
    await cPost('/api/doc/reader/seen', { docId: batch.docId, sectionId: batch.sectionId, keys }).catch(() => {})
  }

  function queueServerSeen(key: string) {
    if (!import.meta.client || !isLoggedIn.value) return
    const docId = Number(route.params.docId)
    const sectionId = Number(route.params.sectionId)
    if (!Number.isSafeInteger(docId) || docId <= 0 || !Number.isSafeInteger(sectionId) || sectionId <= 0) return
    if (!pendingSync || pendingSync.docId !== docId || pendingSync.sectionId !== sectionId) {
      void flushServerSeen()
      pendingSync = { docId, sectionId, keys: new Set() }
    }
    pendingSync.keys.add(key)
    if (syncTimer) clearTimeout(syncTimer)
    syncTimer = setTimeout(() => {
      syncTimer = null
      void flushServerSeen()
    }, 250)
  }

  // One-time migration of the old client-only localStorage seen blocks to the
  // server table, so completions earned before SSR persistence are not lost.
  async function migrateLocalSeen() {
    if (!import.meta.client) return
    try {
      const raw = localStorage.getItem('reader:seen-blocks:v1')
      if (!raw) return
      const parsed = JSON.parse(raw) as Record<string, Record<string, unknown>>
      if (!parsed || typeof parsed !== 'object') {
        localStorage.removeItem('reader:seen-blocks:v1')
        return
      }
      const batches: Array<{ docId: number; sectionId: number; keys: string[] }> = []
      for (const [section, bucket] of Object.entries(parsed)) {
        if (!bucket || typeof bucket !== 'object') continue
        const keys = Object.keys(bucket).filter(key => bucket[key])
        if (!keys.length) continue
        mergeSeen(section, keys)
        const [docPart, sectionPart] = section.split(':')
        const docId = Number(docPart)
        const sectionId = Number(sectionPart)
        if (isLoggedIn.value && Number.isSafeInteger(docId) && docId > 0 && Number.isSafeInteger(sectionId) && sectionId > 0) {
          batches.push({ docId, sectionId, keys })
        }
      }
      if (!batches.length) {
        localStorage.removeItem('reader:seen-blocks:v1')
        return
      }
      const results = await Promise.all(batches.map(batch =>
        cPost('/api/doc/reader/seen', batch).then(() => true).catch(() => false)
      ))
      if (results.every(Boolean)) localStorage.removeItem('reader:seen-blocks:v1')
    } catch {
      // Ignore malformed/blocked localStorage.
    }
  }

  function markSeen(key: string) {
    if (!key) return
    const section = options.sectionKey()
    if (!section) return
    const bucket = seen.value[section]
    if (bucket?.[key]) return
    const before = { ...doneMap.value }
    seen.value = { ...seen.value, [section]: { ...(bucket ?? {}), [key]: true } }
    queueServerSeen(key)
    notifyNewlyDone(before)
  }

  function markCurrentPageSeen(pageIndex: number, allowStale = false) {
    if (pageIndex < 0) return
    // The dwell timer must not credit a page the reader already left; the
    // page-turn / unmount path passes allowStale to credit the page just left.
    if (!allowStale && (options.pageIndex?.() ?? -1) !== pageIndex) return
    const headingId = `heading-${pageIndex + 1}`
    const blocks = segments.value[headingId] ?? []
    const keys = blocks.filter(block => block.kind === 'seen').map(block => block.key)
    if (!keys.length) return
    const section = options.sectionKey()
    if (!section) return
    const bucket = seen.value[section] ?? {}
    const missing = keys.filter(key => !bucket[key])
    if (!missing.length) return
    const before = { ...doneMap.value }
    const nextBucket = { ...bucket }
    for (const key of missing) {
      nextBucket[key] = true
      queueServerSeen(key)
    }
    seen.value = { ...seen.value, [section]: nextBucket }
    notifyNewlyDone(before)
  }

  /** Paged mode: the whole current page is visible, so a short dwell counts as read. */
  function schedulePagedSeen() {
    if (import.meta.server) return
    const pageIndex = options.pageIndex?.() ?? -1
    // Fast page turns would otherwise cancel the 400 ms dwell timer before it
    // ever fires, and the 250 ms sync debounce would keep resetting. Credit the
    // page we are leaving and flush its batch immediately.
    if (lastPagedSeenIndex >= 0 && lastPagedSeenIndex !== pageIndex) {
      markCurrentPageSeen(lastPagedSeenIndex, true)
      void flushServerSeen()
    }
    lastPagedSeenIndex = pageIndex
    if (pagedSeenTimer) {
      clearTimeout(pagedSeenTimer)
      pagedSeenTimer = null
    }
    if (pageIndex < 0) return
    pagedSeenTimer = setTimeout(() => {
      pagedSeenTimer = null
      markCurrentPageSeen(pageIndex)
    }, 400)
  }

  function keyFromEvent(event: Event): string {
    const target = event.target
    if (!(target instanceof Element) || !root || !root.contains(target)) return ''
    let el: Element | null = target
    while (el && el !== root) {
      const key = blockKeyByEl.get(el)
      if (key) return key
      el = el.parentElement
    }
    return ''
  }

  function onHover(event: Event) {
    const key = keyFromEvent(event)
    if (key) markSeen(key)
  }

  function onInteract(event: Event) {
    const key = keyFromEvent(event)
    if (!key || !key.startsWith('blk:')) return
    markSeen(key)
    markSeen(`act:${key}`)
  }

  function findEditor(rootEl: HTMLElement): HTMLElement | null {
    return (rootEl.querySelector('.umo-editor-content .umo-editor') as HTMLElement | null)
      ?? (rootEl.querySelector('.umo-editor') as HTMLElement | null)
  }

  function disconnectObserver() {
    observer?.disconnect()
    observer = null
    observedEditor = null
  }

  function connectObserver(editor: HTMLElement | null) {
    if (!editor) {
      disconnectObserver()
      return
    }
    if (observedEditor === editor && observer) return
    disconnectObserver()
    observedEditor = editor
    observer = new MutationObserver(() => {
      if (rafId) return
      rafId = requestAnimationFrame(() => {
        rafId = 0
        rebuild()
      })
    })
    observer.observe(editor, { childList: true, subtree: true })
  }

  function rebuild() {
    const rootCandidate = document.querySelector(options.container()) as HTMLElement | null
    if (!rootCandidate) {
      root = null
      disconnectObserver()
      return
    }
    root = rootCandidate
    const editor = findEditor(root)
    connectObserver(editor)

    blockKeyByEl = new WeakMap<Element, string>()
    const headingEls = Array.from(root.querySelectorAll('h1, h2, h3')) as HTMLElement[]
    for (const heading of headingEls) {
      if (!heading.id || editor?.contains(heading)) continue
      blockKeyByEl.set(heading, `h:${heading.id}`)
    }
    if (!editor) return

    const pagedIndex = options.pageIndex?.() ?? -1
    const pagedHeadingId = pagedIndex >= 0 ? `heading-${pagedIndex + 1}` : ''
    let currentId = pagedHeadingId
    if (!currentId) {
      for (const heading of headingEls) {
        if (editor.contains(heading) || !heading.id) continue
        if (heading.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING) {
          currentId = heading.id
        }
      }
    }

    // The segment structure always comes from the full section JSON; the DOM
    // walk only maps visible elements to those keys for hover tracking.
    let blockIndex = 0
    const mapBlock = (el: Element) => {
      if (!currentId) return
      blockKeyByEl.set(el, `blk:${currentId}:${blockIndex++}`)
    }

    const walkChildren = (container: Element) => {
      const children = Array.from(container.children) as HTMLElement[]
      for (const child of children) {
        if (child.classList.contains('igclass-block-embed')) {
          const inner = child.querySelector('.umo-editor')
          if (inner) walkChildren(inner)
          else mapBlock(child)
          continue
        }
        if (child.matches('.umo-editor, .umo-editor-content, .umo-editor-render')) {
          walkChildren(child)
          continue
        }
        if (child.hasAttribute('data-question-codes')) continue
        if (child.hasAttribute('data-question-code') || child.classList.contains('doc-embed-question')) continue
        if (/^H[1-3]$/i.test(child.tagName)) {
          // In paged view the page's heading is the segment for that page; Vue may
          // reuse the <h3> element between pages, so never trust a stale DOM id.
          const headingId = pagedHeadingId || child.id
          if (headingId) {
            if (child.id !== headingId) child.id = headingId
            currentId = headingId
            blockIndex = 0
            blockKeyByEl.set(child, `h:${currentId}`)
            continue
          }
        }
        mapBlock(child)
      }
    }
    walkChildren(editor)
  }

  function isQuestionAnswered(code: string): boolean {
    const item = options.progress()?.[code]
    return !!item && item.status !== 'todo'
  }

  function isHeadingDone(headingId: string): boolean {
    const blocks = segments.value[headingId]
    if (!blocks?.length) return false
    const hasQuestion = blocks.some(block => block.kind === 'question')
    const bucket = seen.value[options.sectionKey()] ?? {}
    return blocks.every((block) => {
      if (block.kind === 'question') return isQuestionAnswered(block.code)
      // Headings that carry questions are gated by answering them; the heading's
      // own hover is not required (e.g. in paged view when jumping between pages).
      if (hasQuestion && block.key === `h:${headingId}`) return true
      return !!bucket[block.key]
    })
  }

  const doneMap = computed<Record<string, boolean>>(() => {
    const out: Record<string, boolean> = {}
    for (const headingId of Object.keys(segments.value)) {
      out[headingId] = isHeadingDone(headingId)
    }
    return out
  })

  // ---- Completion toasts: only on real user-driven transitions ----
  function notifyNewlyDone(before: Record<string, boolean>) {
    const next = doneMap.value
    const section = options.sectionKey()
    if (!section) return
    const bucket = notified.value[section] ?? {}
    const newlyDone: string[] = []
    for (const headingId of Object.keys(next)) {
      if (next[headingId] && !before[headingId] && !bucket[headingId]) {
        newlyDone.push(headingId)
      }
    }
    if (!newlyDone.length) return
    notified.value = {
      ...notified.value,
      [section]: { ...bucket, ...Object.fromEntries(newlyDone.map(id => [id, true])) }
    }
    for (const headingId of newlyDone) options.onHeadingDone?.(headingId)
  }

  // Answering a question bumps the progress token; its async refresh updates
  // `progress`, so compare against the baseline captured at the bump once the
  // refresh finishes.
  const { token: progressToken, loading: sharedProgressLoading } = useReaderProgress()
  let answerBaseline: Record<string, boolean> | null = null
  watch(progressToken, () => {
    if (!import.meta.client) return
    answerBaseline = { ...doneMap.value }
  })
  watch(sharedProgressLoading, (loading) => {
    if (!import.meta.client || !answerBaseline || loading) return
    const baseline = answerBaseline
    answerBaseline = null
    notifyNewlyDone(baseline)
  })

  onMounted(() => {
    void migrateLocalSeen()
    document.addEventListener('mouseover', onHover, { passive: true })
    document.addEventListener('touchstart', onHover, { passive: true })
    document.addEventListener('html-node-hover', onHover, { passive: true } as AddEventListenerOptions)
    document.addEventListener('html-node-interact', onInteract, { passive: true } as AddEventListenerOptions)
    window.addEventListener('pagehide', onPageHide)
    nextTick(() => {
      rebuild()
      schedulePagedSeen()
    })
  })

  function onPageHide() {
    void flushServerSeen(true)
  }

  onBeforeUnmount(() => {
    document.removeEventListener('mouseover', onHover)
    document.removeEventListener('touchstart', onHover)
    document.removeEventListener('html-node-hover', onHover)
    document.removeEventListener('html-node-interact', onInteract)
    window.removeEventListener('pagehide', onPageHide)
    markCurrentPageSeen(lastPagedSeenIndex, true)
    lastPagedSeenIndex = -1
    void flushServerSeen(true)
    disconnectObserver()
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
    if (pagedSeenTimer) {
      clearTimeout(pagedSeenTimer)
      pagedSeenTimer = null
    }
  })

  return {
    refresh: rebuild,
    isHeadingDone,
    doneMap
  }
}
