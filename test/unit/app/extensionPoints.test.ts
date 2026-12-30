import { describe, expect, it, vi } from 'vitest'
import {
  getAppMenuItems,
  registerAppMenuItem
} from '../../../app/composables/useAppMenuExtensions'
import {
  emitWhiteboardEvent,
  getWhiteboardFavoritesProvider,
  registerWhiteboardEventSink,
  registerWhiteboardFavoritesProvider
} from '../../../app/composables/useWhiteboardExtensions'
import {
  getReaderContentNode,
  registerReaderContentNode
} from '../../../app/composables/useReaderContentExtensions'

describe('host frontend extension points', () => {
  it('registers user menu items idempotently, filtered by admin-only', () => {
    registerAppMenuItem({ id: 'ext-user', labelKey: 'ext.user', to: '/ext' })
    registerAppMenuItem({ id: 'ext-admin', labelKey: 'ext.admin', to: '/ext-admin', icon: 'i-lucide-shield', adminOnly: true })
    registerAppMenuItem({ id: 'ext-admin', labelKey: 'ext.admin', to: '/ext-admin', icon: 'i-lucide-shield', adminOnly: true })

    const adminItems = getAppMenuItems({ isAdmin: true })
    expect(adminItems.map(item => item.id)).toEqual(['ext-user', 'ext-admin'])
    const userItems = getAppMenuItems({ isAdmin: false })
    expect(userItems.map(item => item.id)).toEqual(['ext-user'])
  })

  it('stores the whiteboard favorites provider and fans events out to sinks', async () => {
    expect(getWhiteboardFavoritesProvider()).toBeNull()
    const provider = {
      list: vi.fn(async () => ['a']),
      setFavorite: vi.fn(async () => ({ favorited: true }))
    }
    registerWhiteboardFavoritesProvider(provider)
    expect(getWhiteboardFavoritesProvider()).toBe(provider)
    expect(await getWhiteboardFavoritesProvider()!.list()).toEqual(['a'])

    const seen: Record<string, unknown>[] = []
    const failing = vi.fn(async () => { throw new Error('offline') })
    const sink = vi.fn((event: Record<string, unknown>) => { seen.push(event) })
    registerWhiteboardEventSink(sink)
    registerWhiteboardEventSink(sink)
    registerWhiteboardEventSink(failing)
    await emitWhiteboardEvent({ sessionId: 's1' })
    expect(sink).toHaveBeenCalledTimes(1)
    expect(failing).toHaveBeenCalledTimes(1)
    expect(seen).toEqual([{ sessionId: 's1' }])
  })

  it('registers reader content node definitions and extracts question codes', () => {
    expect(getReaderContentNode('unknown-node')).toBeUndefined()
    expect(getReaderContentNode(undefined)).toBeUndefined()

    registerReaderContentNode('ext-wrapper', { wrapper: true })
    expect(getReaderContentNode('ext-wrapper')?.wrapper).toBe(true)

    registerReaderContentNode('ext-question', {
      codes: node => [String(node?.attrs?.code ?? '').trim()].filter(Boolean)
    })
    expect(getReaderContentNode('ext-question')?.codes?.({ attrs: { code: ' q1 ' } })).toEqual(['q1'])
    expect(getReaderContentNode('ext-question')?.codes?.({ attrs: {} })).toEqual([])
  })
})
