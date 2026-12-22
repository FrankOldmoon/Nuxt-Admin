import type { ReaderChapter } from './useReaderActions'

/**
 * Host-owned extension point for the document reader's question progress.
 *
 * The reader (doc module) owns the chapter / heading structure and renders the
 * completion marks (✓ in the directory and the TOC, the TOC progress bar); a
 * module owns what a question is and how it is graded, and contributes a
 * provider that resolves the reader's status for a set of opaque question
 * codes. Neither module imports the other — they only agree on this contract.
 */

export type ReaderQuestionStatus = 'todo' | 'partial' | 'done'

export interface ReaderQuestionProgress {
  status: ReaderQuestionStatus
  /** Display label (e.g. the question text), when the provider knows one. */
  label?: string
  /** Marks earned / available, when the provider grades by marks. */
  earned?: number
  total?: number
}

export type ReaderProgressFetcher = (url: string, options?: Record<string, unknown>) => Promise<any>

export interface ReaderProgressProvider {
  /** Stable id (registration is idempotent per key). */
  key: string
  /** Resolve the signed-in reader's progress for these question codes. */
  resolve(codes: string[], fetcher?: ReaderProgressFetcher): Promise<Record<string, ReaderQuestionProgress>>
}

const providers = new Map<string, ReaderProgressProvider>()

/** Register a progress provider. Call it from a module plugin. */
export function registerReaderProgressProvider(provider: ReaderProgressProvider) {
  if (!provider?.key || typeof provider.resolve !== 'function') return
  providers.set(provider.key, provider)
}

/** Whether any module can resolve question progress. */
export function hasReaderProgressProvider(): boolean {
  return providers.size > 0
}

/** Depth-first flat list of a chapter tree (parents before children). */
export function flattenReaderChapters(chapters: ReaderChapter[]): ReaderChapter[] {
  const out: ReaderChapter[] = []
  const walk = (list: ReaderChapter[]) => {
    for (const chapter of list) {
      out.push(chapter)
      if (chapter.children?.length) walk(chapter.children)
    }
  }
  walk(chapters ?? [])
  return out
}

/**
 * Whether a node (chapter / heading) counts as completed: it must contain at
 * least one question and every one of them must be answered correctly.
 */
export function readerNodeDone(
  progress: Record<string, ReaderQuestionProgress>,
  codes: string[]
): boolean {
  return codes.length > 0 && codes.every(code => progress[code]?.status === 'done')
}

export function useReaderProgress() {
  const progress = useState<Record<string, ReaderQuestionProgress>>('reader:progress', () => ({}))
  const loading = useState<boolean>('reader:progress:loading', () => false)
  /** Bumped by whoever records an answer, so every consumer refetches. */
  const token = useState<number>('reader:progress:token', () => 0)
  // Guards against a slow response overwriting a newer one.
  let seq = 0

  async function refresh(codes: string[], fetcher?: ReaderProgressFetcher) {
    const list = [...new Set((codes ?? []).filter(Boolean))]
    if (!providers.size || !list.length) {
      progress.value = {}
      return
    }
    const mine = ++seq
    loading.value = true
    try {
      const merged: Record<string, ReaderQuestionProgress> = {}
      for (const provider of providers.values()) {
        const resolved = await provider.resolve(list, fetcher).catch(() => ({}))
        Object.assign(merged, resolved ?? {})
      }
      if (mine === seq) progress.value = merged
    } finally {
      if (mine === seq) loading.value = false
    }
  }

  function bump() {
    token.value++
  }

  return { progress, loading, token, refresh, bump }
}
