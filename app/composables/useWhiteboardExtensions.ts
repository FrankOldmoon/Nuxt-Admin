import type { WhiteboardData } from '~/types/whiteboard'

/**
 * Host-owned whiteboard extension points.
 *
 * The whiteboard panel and realtime voice live in the base app; persistence
 * (favorites) and learning-result sync are contributed by business modules
 * through these registries instead of hardcoded module APIs.
 */
export interface WhiteboardFavoriteInput {
  key: string
  favorited: boolean
  question: string
  data: WhiteboardData
}

export interface WhiteboardFavoritesProvider {
  /** Keys of the current user's favorited boards. */
  list: () => Promise<string[]>
  /** Toggle one board; resolves with the persisted state. */
  setFavorite: (input: WhiteboardFavoriteInput) => Promise<{ favorited: boolean }>
}

export type WhiteboardEventPayload = Record<string, unknown>
export type WhiteboardEventSink = (event: WhiteboardEventPayload) => void | Promise<void>

let favoritesProvider: WhiteboardFavoritesProvider | null = null
const eventSinks: WhiteboardEventSink[] = []

export function registerWhiteboardFavoritesProvider(provider: WhiteboardFavoritesProvider): void {
  favoritesProvider = provider
}

export function getWhiteboardFavoritesProvider(): WhiteboardFavoritesProvider | null {
  return favoritesProvider
}

export function registerWhiteboardEventSink(sink: WhiteboardEventSink): void {
  if (!eventSinks.includes(sink)) eventSinks.push(sink)
}

/** Fan a whiteboard session event out to every registered sink (best effort). */
export async function emitWhiteboardEvent(event: WhiteboardEventPayload): Promise<void> {
  await Promise.all(eventSinks.map(async (sink) => {
    try {
      await sink(event)
    } catch {
      // A disabled or failing module must never break the voice session.
    }
  }))
}
