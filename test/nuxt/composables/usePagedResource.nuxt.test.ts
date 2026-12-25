import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref, type Ref } from 'vue'
import { clearNuxtData, useNuxtApp } from '#app'
import { usePagedResource } from '../../../app/composables/usePagedResource'
import type { PublicUser } from '../../../app/types/auth'

const { requestFetch, auth } = vi.hoisted(() => ({
  requestFetch: vi.fn(),
  auth: { user: null as unknown as Ref<PublicUser | null> }
}))

mockNuxtImport('useAuth', () => () => auth)
mockNuxtImport('useRequestFetch', () => () => requestFetch)

interface PageData {
  items: Array<{ id: number, name: string }>
  pagination: { page: number, pageSize: number, total: number }
}

const pageData = (name: string, page = 1, pageSize = 10): PageData => ({
  items: [{ id: page, name }],
  pagination: { page, pageSize, total: 50 }
})

const user = (id: number) => ({ id }) as PublicUser
const baseUrl = '/api/dashboard/data/sms_students'
const key = 'sms:crud-list:sms_students'
const wrappers: Array<{ unmount: () => void }> = []

beforeEach(() => {
  clearNuxtData()
  requestFetch.mockReset()
  auth.user = ref<PublicUser | null>(user(1))
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  clearNuxtData()
})

async function mountResource(filters = ref<Record<string, string>>({})) {
  let resource!: ReturnType<typeof usePagedResource<PageData>>
  const wrapper = await mountSuspended(defineComponent({
    setup() {
      resource = usePagedResource<PageData>(key, baseUrl, filters, undefined, undefined, 10, { server: true })
      return () => h('div', resource.data.value?.items.map((item: { id: number, name: string }) => item.name).join('') ?? '')
    }
  }))
  wrappers.push(wrapper)
  return { resource, wrapper }
}

describe('authenticated SSR paged resource', () => {
  it('reuses the SSR rows from the Nuxt payload without a mounted request', async () => {
    const nuxtApp = useNuxtApp()
    const actor = JSON.stringify([1, null, []])
    nuxtApp.payload.data[`${key}:${actor}:${baseUrl}:page=1&pageSize=10`] = {
      actor,
      query: 'page=1&pageSize=10',
      result: pageData('服务端学生列表')
    }
    const wasHydrating = nuxtApp.isHydrating
    nuxtApp.isHydrating = true
    try {
      const { resource, wrapper } = await mountResource()
      expect(wrapper.text()).toBe('服务端学生列表')
      expect(resource.current.value).toBe(true)
      expect(resource.pagination.value).toMatchObject({ page: 1, pageSize: 10, total: 50, totalPages: 5 })
      expect(requestFetch).not.toHaveBeenCalled()
    } finally {
      nuxtApp.isHydrating = wasHydrating
    }
  })

  it('uses the request-scoped fetch for initial data and resets pagination for filters and page size', async () => {
    requestFetch.mockImplementation((url: string) => {
      const query = new URL(url, 'http://school.test').searchParams
      return Promise.resolve(pageData(query.get('q') ?? '全部学生', Number(query.get('page')), Number(query.get('pageSize'))))
    })
    const filters = ref<Record<string, string>>({})
    const { resource } = await mountResource(filters)
    await vi.waitFor(() => expect(resource.data.value?.items[0]?.name).toBe('全部学生'))
    expect(requestFetch).toHaveBeenCalledTimes(1)
    expect(requestFetch).toHaveBeenLastCalledWith(`${baseUrl}?page=1&pageSize=10`, { signal: expect.any(AbortSignal) })

    resource.setPage(3)
    await vi.waitFor(() => expect(resource.pagination.value?.page).toBe(3))
    expect(requestFetch).toHaveBeenLastCalledWith(`${baseUrl}?page=3&pageSize=10`, { signal: expect.any(AbortSignal) })

    filters.value.q = 'Alice'
    expect(resource.page.value).toBe(1)
    await vi.waitFor(() => expect(resource.data.value?.items[0]?.name).toBe('Alice'))
    expect(requestFetch).toHaveBeenLastCalledWith(`${baseUrl}?page=1&pageSize=10&q=Alice`, { signal: expect.any(AbortSignal) })
    expect(requestFetch.mock.calls.some(([url]) => String(url).includes('page=3&pageSize=10&q=Alice'))).toBe(false)

    resource.setPage(4)
    await vi.waitFor(() => expect(resource.pagination.value?.page).toBe(4))
    resource.setPageSize(20)
    expect(resource.page.value).toBe(1)
    await vi.waitFor(() => expect(resource.pagination.value?.pageSize).toBe(20))
    expect(requestFetch).toHaveBeenLastCalledWith(`${baseUrl}?page=1&pageSize=20&q=Alice`, { signal: expect.any(AbortSignal) })
  })

  it('does not expose previous-account rows while fetching the same page for a new account', async () => {
    requestFetch.mockResolvedValueOnce(pageData('账号一的学生'))
    const { resource } = await mountResource()
    await vi.waitFor(() => expect(resource.data.value?.items[0]?.name).toBe('账号一的学生'))

    let resolveNext!: (value: PageData) => void
    requestFetch.mockImplementation(() => new Promise<PageData>((resolve) => {
      resolveNext = resolve
    }))
    auth.user.value = user(2)
    expect(resource.data.value?.items ?? []).toEqual([])
    await vi.waitFor(() => expect(resolveNext).toBeTypeOf('function'))
    resolveNext(pageData('账号二的学生'))
    await vi.waitFor(() => expect(resource.data.value?.items[0]?.name).toBe('账号二的学生'))
    expect(requestFetch).toHaveBeenCalledTimes(2)
  })

  it('keeps stale rows non-actionable until the requested trash view succeeds', async () => {
    requestFetch.mockResolvedValueOnce(pageData('Active'))
    const { resource } = await mountResource()
    await vi.waitFor(() => expect(resource.current.value).toBe(true))
    let resolveTrash!: (result: PageData) => void
    requestFetch.mockImplementationOnce(() => new Promise((resolve) => {
      resolveTrash = resolve
    }))
    resource.setTrashed(true)
    expect(resource.current.value).toBe(false)
    await vi.waitFor(() => expect(resolveTrash).toBeTypeOf('function'))
    resolveTrash(pageData('Trash'))
    await vi.waitFor(() => expect(resource.current.value).toBe(true))
    expect(resource.data.value?.items[0]?.name).toBe('Trash')
    requestFetch.mockRejectedValueOnce(new Error('Timed out'))
    await resource.refresh(true)
    expect(resource.current.value).toBe(false)
    expect(resource.error.value).toBeTruthy()
    expect(resource.data.value?.items[0]?.name).toBe('Trash')
  })
})
