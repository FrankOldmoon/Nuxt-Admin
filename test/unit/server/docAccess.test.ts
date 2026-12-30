import { describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'

const input = { event: {} as H3Event, docId: 1, userId: null, canEdit: false }

async function loadFresh() {
  vi.resetModules()
  return await import('../../../server/utils/docAccess')
}

describe('host doc access extension point', () => {
  it('keeps every chapter open while no resolver is registered', async () => {
    const { resolveDocAccess, isSectionLockedBy, markLockedSections } = await loadFresh()
    expect(await resolveDocAccess(input)).toBeNull()
    expect(isSectionLockedBy(null, 9)).toBe(false)

    const nodes = [{ id: 1, children: [{ id: 2 }] }]
    expect(markLockedSections(nodes, null)).toBe(nodes)
  })

  it('returns the first non-null resolver result', async () => {
    const { registerDocAccessResolver, resolveDocAccess } = await loadFresh()
    registerDocAccessResolver(async () => null)
    registerDocAccessResolver(async () => ({ lockedSectionIds: [3], info: { price: 100 } }))
    registerDocAccessResolver(async () => ({ lockedSectionIds: [99] }))

    const result = await resolveDocAccess(input)
    expect(result).toEqual({ lockedSectionIds: [3], info: { price: 100 } })
  })

  it('fails closed (locks everything) when a resolver throws', async () => {
    const { registerDocAccessResolver, resolveDocAccess } = await loadFresh()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    registerDocAccessResolver(async () => { throw new Error('boom') })

    const result = await resolveDocAccess(input)
    expect(result).toEqual({ lockedSectionIds: [], lockedAll: true, info: null })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('marks locked sections recursively without mutating the input tree', async () => {
    const { markLockedSections, isSectionLockedBy } = await loadFresh()
    const tree = [
      { id: 1, title: 'root', children: [{ id: 2, title: 'a' }, { id: 3, title: 'b' }] },
      { id: 4, title: 'free' }
    ]
    const access = { lockedSectionIds: [2, 4] }
    expect(isSectionLockedBy(access, 2)).toBe(true)
    expect(isSectionLockedBy(access, 3)).toBe(false)

    const marked = markLockedSections(tree, access)
    expect(marked[0]!.locked).toBeUndefined()
    expect(marked[0]!.children![0]!.locked).toBe(true)
    expect(marked[0]!.children![1]!.locked).toBeUndefined()
    expect(marked[1]!.locked).toBe(true)
    expect(tree[0]!.children![0]).not.toHaveProperty('locked')

    const all = markLockedSections(tree, { lockedSectionIds: [], lockedAll: true })
    expect(all[0]!.locked).toBe(true)
    expect(all[0]!.children![1]!.locked).toBe(true)
  })
})
